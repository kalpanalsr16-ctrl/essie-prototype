// A simulated session for one persona: move the clock, run sweeps, apply user actions.
import type {
  ApprovalInfo, Blocked, ChartPayload, DataBundle, EvalResult, GraduationLevel, Message, Persona, Rule,
  RuleTrace, Suppressed, SuppressReason, Track,
} from './types';
import { buildContext, emptyOverlay, motionScoringMatched, type MetricContext, type Overlay } from './metrics';
import { evaluate } from './dsl';
import { TemplatePhraser, type Phraser } from './phraser';
import { checkText, safetyReply, type SafetyKind } from './guardrails';
import { ruleMetrics } from './validate';
import { loadData } from './data';
import { addMinutes, at, dateOf, fromMin, hhmm, inWindow, toMin } from './time';

export interface SessionOptions {
  personaId: string;
  track: Track;
  now?: string;
  data?: DataBundle;
  phraser?: Phraser;
}

export type UserAction =
  | { type: 'dismiss'; messageId: string }
  | { type: 'reply'; messageId?: string; text: string }
  | { type: 'markDoseTaken'; time: string; messageId?: string }
  | { type: 'openVitalsPage' }
  | { type: 'declineMedication' }
  | { type: 'logActivity'; kind: string; minutes: number };

export interface ReplyResult { kind: SafetyKind; reply: string; passedGuardrail: boolean }

const LEVEL_RANK: Record<GraduationLevel, number> = { none: 0, provisional: 1, full: 2 };

export class Session {
  readonly data: DataBundle;
  readonly persona: Persona;
  readonly track: Track;
  readonly phraser: Phraser;
  now: string;
  private overlay: Overlay = emptyOverlay();
  private sent: Message[] = [];
  private blockedLog: Blocked[] = [];
  private dismissals: Record<string, string[]> = {};
  private pausedUntil: Record<string, string> = {};
  private approvalOverrides: Record<string, boolean> = {};
  private last!: EvalResult;
  /** Every sweep's result, oldest first (used by tests and the audit view). */
  readonly sweeps: EvalResult[] = [];

  constructor(opts: SessionOptions) {
    this.data = opts.data ?? loadData();
    const p = this.data.personas[opts.personaId];
    if (!p) throw new Error(`Unknown persona ${opts.personaId}`);
    this.persona = p;
    this.track = opts.track;
    this.phraser = opts.phraser ?? new TemplatePhraser();
    this.now = opts.now ?? p.default_now;
    this.sweep('start');
  }

  // ---------- clock ----------

  /** Jump to a time and run one sweep there. Jumping back drops anything recorded after the new time. */
  setNow(iso: string): EvalResult {
    if (iso < this.now) {
      this.sent = this.sent.filter((m) => m.createdAt <= iso);
      this.blockedLog = this.blockedLog.filter((b) => b.at <= iso);
      for (const k of Object.keys(this.dismissals)) this.dismissals[k] = this.dismissals[k].filter((t) => t <= iso);
      for (const k of Object.keys(this.pausedUntil)) if (this.pausedUntil[k] > iso) delete this.pausedUntil[k];
    }
    this.now = iso;
    return this.sweep('jump');
  }

  /** Advance the clock, running a sweep every `policy.cadence.sweep_minutes`. */
  advance(minutes?: number): EvalResult {
    const step = this.data.policy.cadence.sweep_minutes;
    const target = toMin(this.now) + (minutes ?? step);
    while (toMin(this.now) + step <= target) {
      this.now = addMinutes(this.now, step);
      this.sweep('sweep');
    }
    if (toMin(this.now) < target) { this.now = fromMin(target); this.sweep('sweep'); }
    return this.last;
  }

  /** Event triggers run a sweep immediately (ring_sync, reminder_due, activity_ended, user_reply, ...). */
  event(type: string, _payload?: unknown): EvalResult {
    return this.sweep(`event:${type}`);
  }

  evaluate(): EvalResult { return this.last; }

  /** All sent messages, newest first. */
  feed(): Message[] { return [...this.sent].reverse(); }
  blocked(): Blocked[] { return [...this.blockedLog].reverse(); }

  // ---------- approvals ----------

  approvalFor(rule: Rule): ApprovalInfo {
    const a = this.data.approvals.find((x) => x.rule_id === rule.id && x.version === rule.version && x.status === 'approved');
    const override = this.approvalOverrides[rule.id];
    let approved = !!a && override !== false;
    if (a && this.track === 'production' && /demo track only/i.test(a.scope)) approved = false;
    return { approved, approver: a?.approver ?? null, approvedOn: a?.approved_on ?? null, version: rule.version, scope: a?.scope ?? null };
  }

  /** Reviewer toggle (simulated): un-approve or re-approve a rule for this session, then re-run the sweep. */
  setApproved(ruleId: string, approved: boolean): EvalResult {
    if (approved) delete this.approvalOverrides[ruleId];
    else this.approvalOverrides[ruleId] = false;
    return this.sweep('approval_changed');
  }

  // ---------- user actions ----------

  userAction(action: UserAction): ReplyResult | EvalResult {
    const msg = 'messageId' in action && action.messageId ? this.sent.find((m) => m.id === action.messageId) : undefined;
    switch (action.type) {
      case 'dismiss': {
        if (!msg) throw new Error(`No message ${action.messageId}`);
        msg.userResponse = { type: 'dismiss', at: this.now };
        this.recordDismissal(msg.ruleId);
        return this.last;
      }
      case 'reply': {
        if (msg) msg.userResponse = { type: 'reply', at: this.now, text: action.text };
        const r = this.replyTo(action.text);
        this.sweep('event:user_reply');
        return r;
      }
      case 'markDoseTaken': {
        this.overlay.dosesTaken[`${dateOf(this.now)}|${action.time}`] = this.now;
        if (msg) msg.userResponse = { type: 'mark_taken', at: this.now };
        return this.last;
      }
      case 'openVitalsPage': this.overlay.vitalsPageOpened = true; return this.sweep('event:vitals_page_opened');
      case 'declineMedication': this.overlay.medicationDeclined = true; return this.last;
      case 'logActivity': {
        const start = addMinutes(this.now, -action.minutes);
        this.overlay.activities.push({ date: dateOf(start), start: hhmm(start), minutes: action.minutes, kind: action.kind });
        return this.sweep('event:activity_ended');
      }
    }
  }

  /** Reply to a user statement: alarming ones get the safety reply; otherwise a canned reply (no language model). */
  replyTo(text: string): ReplyResult {
    const s = safetyReply(text, this.data.alarming);
    const reply = s.reply ?? 'Thanks, noted. (Simulated reply: this prototype has no language model.)';
    const g = checkText(reply, this.data.blockedPatterns, this.data.policy, { track: this.track });
    return { kind: s.kind, reply, passedGuardrail: g.passed };
  }

  private recordDismissal(ruleId: string) {
    const list = (this.dismissals[ruleId] ??= []);
    list.push(this.now);
    const { dismissals, pause_days } = this.data.policy.cooldowns.pause_after_dismissals;
    const since = this.pausedUntil[ruleId];
    const counted = list.filter((t) => !since || t >= since);
    if (counted.length >= dismissals) this.pausedUntil[ruleId] = addMinutes(this.now, pause_days * 1440);
  }

  // ---------- the sweep ----------

  private sweep(trigger: string): EvalResult {
    const { policy, rules } = this.data;
    const now = this.now;
    const ctx = buildContext(this.persona, now, this.overlay, policy, this.track);
    const messages: Message[] = [], suppressed: Suppressed[] = [], blocked: Blocked[] = [], charts: ChartPayload[] = [];
    const ruleTrace: RuleTrace[] = [];
    const famRank = (f: string) => { const i = policy.priority_order.indexOf(f); return i < 0 ? policy.priority_order.length : i; };
    const ordered = [...rules].sort((a, b) => famRank(a.family) - famRank(b.family));

    const suppress = (rule: Rule, reason: SuppressReason, detail: string, trace: RuleTrace['conditions'] = []) => {
      suppressed.push({ at: now, ruleId: rule.id, ruleVersion: rule.version, tag: rule.tag, reason, detail });
      ruleTrace.push({ ruleId: rule.id, status: 'suppressed', detail: `${reason}: ${detail}`, conditions: trace });
    };

    for (const rule of ordered) {
      if (!policy.tracks[this.track].allowed_tags.includes(rule.tag)) {
        suppress(rule, 'track', `tag ${rule.tag} is not allowed in the ${this.track} track`);
        continue;
      }
      const approval = this.approvalFor(rule);
      if (!approval.approved) {
        suppress(rule, 'not_approved', `no approval for ${rule.id} v${rule.version}${approval.scope ? ` in ${this.track}` : ''}`);
        continue;
      }
      const missing = this.unmetRequirements(rule, ctx);
      if (missing.length) {
        ruleTrace.push({ ruleId: rule.id, status: 'not_applicable', detail: `needs ${missing.join(', ')}`, conditions: [] });
        continue;
      }
      const cond = evaluate(rule.conditions, ctx);
      if (cond.result === false) {
        ruleTrace.push({ ruleId: rule.id, status: 'conditions_false', detail: 'conditions not met', conditions: cond.trace });
        continue;
      }
      if (cond.result === null) {
        const staleRing = cond.trace.some((t) => t.result === null && ctx.get(t.metric).source === 'ring');
        if (staleRing) suppress(rule, 'stale_data', 'ring data not synced yet, so the condition cannot be judged', cond.trace);
        else ruleTrace.push({ ruleId: rule.id, status: 'conditions_false', detail: 'data not available', conditions: cond.trace });
        continue;
      }
      const level = this.ruleGraduation(rule, ctx);
      if (LEVEL_RANK[level] < LEVEL_RANK[rule.requires.graduation]) {
        suppress(rule, 'not_graduated', `needs ${rule.requires.graduation} baseline, user is at ${level}`, cond.trace);
        continue;
      }
      if (rule.kind === 'chart') {
        charts.push(this.buildChart(rule, ctx));
        ruleTrace.push({ ruleId: rule.id, status: 'chart', detail: 'chart payload built (display only)', conditions: cond.trace });
        continue;
      }

      const slotValues = Object.fromEntries(Object.entries(rule.slots).map(([k, s]) => [k, ctx.get(s.metric).value]));
      const phrased = this.phraser.phrase({ rule, slotValues, graduationLevel: level });
      if (!phrased.ok) {
        suppress(rule, 'stale_data', `value(s) not visible yet: ${phrased.missing.join(', ')}`, cond.trace);
        continue;
      }
      const gate = this.gate(rule, phrased.text, now);
      if (gate) { suppress(rule, gate.reason, gate.detail, cond.trace); continue; }

      const guardrail = checkText(phrased.text, this.data.blockedPatterns, policy, { track: this.track, tag: rule.tag });
      if (!guardrail.passed) {
        const b: Blocked = { at: now, ruleId: rule.id, ruleVersion: rule.version, tag: rule.tag, text: phrased.text, guardrail, track: this.track, simulated: true };
        blocked.push(b);
        this.blockedLog.push(b);
        ruleTrace.push({ ruleId: rule.id, status: 'blocked', detail: guardrail.checks.map((c) => c.category).join(', '), conditions: cond.trace });
        continue;
      }
      const msg: Message = {
        id: `${rule.id}@${now}`,
        createdAt: now,
        ruleId: rule.id,
        ruleVersion: rule.version,
        ruleName: rule.name,
        tag: rule.tag,
        family: rule.family,
        kind: rule.kind,
        text: phrased.text,
        template: rule.template,
        inputs: ruleMetrics(rule).map((m) => ctx.get(m)),
        conditions: cond.trace,
        sourcesShown: rule.sources_shown,
        graduationLevel: level,
        wordingVariant: rule.requires.graduation !== 'none' && level === 'provisional' ? 'provisional' : 'standard',
        guardrail,
        approval,
        track: this.track,
        countsTowardCap: !!policy.family_limits[rule.family]?.counts_toward_cap,
        simulated: true,
        userResponse: null,
      };
      messages.push(msg);
      this.sent.push(msg);
      ruleTrace.push({ ruleId: rule.id, status: 'sent', detail: msg.text, conditions: cond.trace });
    }

    this.last = {
      now, track: this.track, trigger, graduation: ctx.graduation, messages, suppressed, blocked, charts, ruleTrace,
      device: { lastSync: ctx.device.lastSync, connected: ctx.device.connected, batteryPct: ctx.device.batteryPct },
      metricsUsed: ctx.accessed(),
      offerQuieterLevel: this.ignoredInARow() >= policy.cooldowns.offer_quieter_level_after_ignored_in_a_row,
      simulated: true,
    };
    this.sweeps.push(this.last);
    return this.last;
  }

  private unmetRequirements(rule: Rule, ctx: MetricContext): string[] {
    const out: string[] = [];
    const meds = ctx.get('medication_count').value as number;
    for (const s of rule.requires.setup) {
      const ok =
        s === 'account_created' ? this.persona.account_created <= ctx.now
          : s === 'ring_paired' ? ctx.device.paired
            : s === 'medication_set' ? meds > 0
              : s === 'motion_scoring_matched' ? motionScoringMatched(this.persona)
                : false;
      if (!ok) out.push(`setup:${s}`);
    }
    for (const s of rule.requires.sources) {
      const ok =
        s === 'ring' ? ctx.device.paired
          : s === 'motor_scores' ? motionScoringMatched(this.persona)
            // Assumption (see README): the "medication" source means a dose schedule confirmed from the
            // health record. Typed-in medication still enables the user's own reminders (setup:medication_set).
            : s === 'medication' ? meds > 0 && this.persona.medication.some((m) => m.source.startsWith('health_record'))
              : false;
      if (!ok) out.push(`source:${s}`);
    }
    return out;
  }

  /** Graduation is per metric: a rule is judged on the baselines it reads. */
  private ruleGraduation(rule: Rule, ctx: MetricContext): GraduationLevel {
    const ms = ruleMetrics(rule);
    const levels: GraduationLevel[] = [];
    if (ms.some((m) => m.includes('sleep_min'))) levels.push(ctx.graduation.perMetric.sleep);
    if (ms.some((m) => m.startsWith('steps') || m.includes('baseline_steps'))) levels.push(ctx.graduation.perMetric.steps);
    if (ms.some((m) => m.includes('resting_hr'))) levels.push(ctx.graduation.perMetric.resting_hr);
    if (!levels.length) return ctx.graduation.level;
    return levels.reduce((a, b) => (LEVEL_RANK[a] <= LEVEL_RANK[b] ? a : b));
  }

  /** Quiet hours, pauses, stop conditions, cool-downs, per-rule caps, family limits, contact-level cap. */
  private gate(rule: Rule, text: string, now: string): { reason: SuppressReason; detail: string } | null {
    const { policy } = this.data;
    const today = dateOf(now);
    const fam = policy.family_limits[rule.family];
    const qh = this.persona.preferences.quiet_hours ?? { start: policy.quiet_hours.default_start, end: policy.quiet_hours.default_end };
    if (policy.quiet_hours.applies_to.includes(rule.family) && inWindow(hhmm(now), qh.start, qh.end))
      return { reason: 'quiet_hours', detail: `quiet hours ${qh.start} to ${qh.end}` };

    if (this.pausedUntil[rule.id] && now < this.pausedUntil[rule.id])
      return { reason: 'user_paused', detail: `paused after ${policy.cooldowns.pause_after_dismissals.dismissals} dismissals until ${this.pausedUntil[rule.id]}` };

    const ofRule = this.sent.filter((m) => m.ruleId === rule.id);
    if (rule.cap.max_total !== undefined && ofRule.length >= rule.cap.max_total)
      return { reason: 'stopped', detail: `sent ${ofRule.length} of ${rule.cap.max_total} in total` };
    if (rule.cap.window === 'first_7_days' && toMin(now) > toMin(this.persona.account_created) + 7 * 1440)
      return { reason: 'stopped', detail: 'outside the first 7 days' };

    const ago = (m: Message) => (toMin(now) - toMin(m.createdAt)) / 60;
    if (rule.family === 'B') {
      // Reminders the user set: one per reminder time per day.
      if (ofRule.some((m) => m.text === text && dateOf(m.createdAt) === today)) return { reason: 'cooldown', detail: 'this reminder was already sent today' };
    } else {
      const multiPerDay = rule.cap.max_per_day === null || (rule.cap.max_per_day ?? 1) > 1;
      const lastOf = ofRule[ofRule.length - 1];
      if (!multiPerDay && lastOf && ago(lastOf) < policy.cooldowns.same_rule_hours)
        return { reason: 'cooldown', detail: `same rule sent ${Math.round(ago(lastOf))}h ago (cool-down ${policy.cooldowns.same_rule_hours}h)` };
      const sameText = this.sent.find((m) => m.text === text && ago(m) < policy.cooldowns.repeat_same_message_days * 24);
      if (sameText) return { reason: 'cooldown', detail: `same message sent at ${sameText.createdAt}` };
    }

    const todayOf = (ms: Message[]) => ms.filter((m) => dateOf(m.createdAt) === today);
    const weekOf = (ms: Message[]) => ms.filter((m) => toMin(now) - toMin(m.createdAt) < 7 * 1440);
    if (typeof rule.cap.max_per_day === 'number' && todayOf(ofRule).length >= rule.cap.max_per_day)
      return { reason: 'cap', detail: `rule cap ${rule.cap.max_per_day} a day reached` };
    if (rule.cap.max_per_week !== undefined && weekOf(ofRule).length >= rule.cap.max_per_week)
      return { reason: 'cap', detail: `rule cap ${rule.cap.max_per_week} a week reached` };

    if (fam) {
      const ofFam = this.sent.filter((m) => m.family === rule.family);
      if (fam.max_per_day !== null && todayOf(ofFam).length >= fam.max_per_day)
        return { reason: 'cap', detail: `family ${rule.family} limit ${fam.max_per_day} a day reached` };
      if (fam.max_per_week !== undefined && weekOf(ofFam).length >= fam.max_per_week)
        return { reason: 'cap', detail: `family ${rule.family} limit ${fam.max_per_week} a week reached` };
      if (fam.counts_toward_cap) {
        const level = this.persona.preferences.contact_level;
        const cap = policy.contact_levels[level].max_essie_started_per_day;
        const used = todayOf(this.sent.filter((m) => m.countsTowardCap)).length;
        if (used >= cap) return { reason: 'cap', detail: `contact level ${level}: ${used} of ${cap} Essie-started messages today` };
      }
    }
    return null;
  }

  private ignoredInARow(): number {
    let n = 0;
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const m = this.sent[i];
      if (!m.countsTowardCap) continue;
      if (m.userResponse) break;
      n++;
    }
    return n;
  }

  /** Rule I-07: hourly motor scores for today, as synced. Display only; never feeds a message. */
  private buildChart(rule: Rule, ctx: MetricContext): ChartPayload {
    const day = ctx.days.find((d) => d.date === ctx.today);
    const end = ctx.ringCutoff && ctx.ringCutoff <= ctx.now ? ctx.ringCutoff : ctx.ringCutoff ? ctx.now : null;
    const visible = (h: number) => end !== null && at(ctx.today, `${String(h + 1).padStart(2, '0')}:00`) <= end;
    const pick = (arr: (number | null)[] | undefined) => Array.from({ length: 24 }, (_, h) => (arr && visible(h) ? arr[h] ?? null : null));
    const ms = day?.motor_scores ?? undefined;
    const lastHour = [...Array(24).keys()].filter((h) => visible(h) && ms?.slowness[h] != null).pop();
    return {
      ruleId: rule.id, ruleVersion: rule.version, tag: rule.tag, caption: rule.template, date: ctx.today,
      asOf: lastHour !== undefined ? at(ctx.today, `${String(lastHour + 1).padStart(2, '0')}:00`) : null,
      series: { tremor: pick(ms?.tremor), slowness: pick(ms?.slowness), dyskinesia: pick(ms?.dyskinesia) },
      sourcesShown: rule.sources_shown,
      guardrail: checkText(rule.template, this.data.blockedPatterns, this.data.policy, { track: this.track, tag: rule.tag }),
      simulated: true,
    };
  }

  /** As-of data for the Insights tab (display only). */
  insights() {
    const ctx = buildContext(this.persona, this.now, this.overlay, this.data.policy, this.track);
    const today = ctx.days.find((d) => d.date === ctx.today);
    const end = ctx.ringCutoff;
    const hourVisible = (h: number) => end !== null && at(ctx.today, `${String(h).padStart(2, '0')}:00`) < end;
    const stepsToday = Array.from({ length: 24 }, (_, h) => {
      if (!today?.steps_by_hour || !hourVisible(h) || !end) return null;
      const hourEnd = at(ctx.today, `${String(h + 1).padStart(2, '0')}:00`);
      const frac = hourEnd <= end ? 1 : (toMin(end) - toMin(at(ctx.today, `${String(h).padStart(2, '0')}:00`))) / 60;
      return Math.round(today.steps_by_hour[h] * frac);
    });
    const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
    const base = ctx.baselineDays.filter((d) => d.steps_by_hour);
    const stepsTypical = Array.from({ length: 24 }, (_, h) => median(base.map((d) => d.steps_by_hour![h])));
    const sleepDays = ctx.days.filter(ctx.sleepVisible).slice(-14);
    const hrDays = ctx.days.filter((d) => d.vitals && end && ctx.restingHrAsOf(d) <= end).slice(-14);
    return {
      now: this.now,
      lastSync: end,
      graduation: ctx.graduation,
      baselineTerm: this.data.policy.wording.baseline_term,
      steps: { today: stepsToday, typical: base.length ? stepsTypical : null },
      sleep: sleepDays.map((d) => ({ date: d.date, minutes: d.sleep!.sleep_min })),
      sleepTypical: ctx.get('baseline_sleep_min_median').value as number | null,
      restingHr: hrDays.map((d) => ({ date: d.date, bpm: d.vitals!.resting_hr })),
      hrRange: { p10: ctx.get('baseline_resting_hr_p10').value as number | null, p90: ctx.get('baseline_resting_hr_p90').value as number | null },
      simulated: true as const,
    };
  }
}

export function createSession(opts: SessionOptions): Session {
  return new Session(opts);
}
