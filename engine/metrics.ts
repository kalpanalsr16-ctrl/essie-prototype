// As-of metrics. Every value is computed from data visible at the simulated `now`:
// user-logged data up to `now`, ring-derived data up to `device.last_sync` (docs/02-data-sources.md).
import type { GraduationInfo, GraduationLevel, HistoryDay, MetricValue, Persona, Policy, Source, Track } from './types';
import { addDays, at, dateOf, fromMin, hhmm, isoMin, minutesOfDay, toMin, weekdayOf } from './time';
import { isMotorMetric } from './metricNames';

/** Session-side changes made by the simulated user (actions in the UI or tests). */
export interface Overlay {
  vitalsPageOpened: boolean | null;
  medicationDeclined: boolean | null;
  dosesTaken: Record<string, string>; // "YYYY-MM-DD|HH:MM" scheduled -> taken at (iso)
  activities: { date: string; start: string; minutes: number; kind: string }[];
}

export const emptyOverlay = (): Overlay => ({ vitalsPageOpened: null, medicationDeclined: null, dosesTaken: {}, activities: [] });

export interface DeviceState { paired: boolean; lastSync: string | null; connected: boolean | null; batteryPct: number | null; asOf: string | null }

export class MotorAccessError extends Error {}

// ---------- helpers ----------

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Linear-interpolated percentile, p in [0, 1] (same method as data/check_personas.py). */
export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const k = (s.length - 1) * p;
  const f = Math.floor(k), c = Math.min(f + 1, s.length - 1);
  return s[f] + (s[c] - s[f]) * (k - f);
}

/** Steps up to a clock time within a day, assuming steps accrue evenly within the hour. */
export function stepsUpTo(day: HistoryDay, time: string): number {
  if (!day.steps_by_hour) return 0;
  const mins = minutesOfDay(time);
  const h = Math.floor(mins / 60);
  let sum = 0;
  for (let i = 0; i < h && i < 24; i++) sum += day.steps_by_hour[i];
  if (h < 24) sum += day.steps_by_hour[h] * ((mins % 60) / 60);
  return sum;
}

export function deviceAt(p: Persona, now: string): DeviceState {
  const ring = p.setup.ring;
  const paired = !!ring.paired && (!ring.paired_at || ring.paired_at <= now);
  if (!paired) return { paired: false, lastSync: null, connected: null, batteryPct: null, asOf: now };
  let entry = null;
  for (const e of p.device_timeline) if (e.at <= now) entry = e;
  if (!entry) {
    // Before the timeline starts: assume everything is synced (docs/02). Battery is unknown.
    return { paired: true, lastSync: now, connected: true, batteryPct: null, asOf: now };
  }
  return { paired: true, lastSync: isoMin(entry.last_sync, now), connected: entry.connected, batteryPct: entry.battery_pct, asOf: entry.at };
}

// ---------- context ----------

export interface MetricContext {
  now: string;
  today: string;
  track: Track;
  device: DeviceState;
  graduation: GraduationInfo;
  get(name: string): MetricValue;
  accessed(): MetricValue[];
  /** Days visible at `now` (date <= today). */
  days: HistoryDay[];
  ringCutoff: string | null;
  baselineDays: HistoryDay[];
  sleepVisible(d: HistoryDay): boolean;
  restingHrAsOf(d: HistoryDay): string;
}

export function buildContext(p: Persona, now: string, overlay: Overlay, policy: Policy, track: Track): MetricContext {
  const today = dateOf(now);
  const device = deviceAt(p, now);
  const cutoff = device.lastSync; // ring data visible up to here
  const days = p.history_days.filter((d) => d.date <= today);
  const windowStart = addDays(today, -policy.graduation.baseline_window_days);
  const baselineDays = days.filter((d) => d.date < today && d.date >= windowStart);
  const todayRec = days.find((d) => d.date === today) ?? null;

  const ringSeen = (iso: string) => cutoff !== null && iso <= cutoff && iso <= now;
  const sleepAsOf = (d: HistoryDay) => (d.sleep ? at(d.date, d.sleep.wake) : null);
  // "visible once last_sync is later than the wake time"
  const sleepVisible = (d: HistoryDay) => !!d.sleep && cutoff !== null && at(d.date, d.sleep.wake) < cutoff && at(d.date, d.sleep.wake) <= now;
  const restingHrAsOf = (d: HistoryDay) => sleepAsOf(d) ?? at(d.date, '23:59');
  const ringEnd = cutoff ? isoMin(cutoff, now) : null;

  // Visible worn hours for a day, capped by how much of that day is visible.
  const visibleWornHours = (d: HistoryDay) => {
    if (!ringEnd) return 0;
    const span = (toMin(ringEnd) - toMin(at(d.date, '00:00'))) / 60;
    return Math.max(0, Math.min(d.ring_worn_hours, span));
  };

  // ----- graduation -----
  const g = policy.graduation;
  const wornDays = days.filter((d) => visibleWornHours(d) >= g.min_worn_hours_per_day).length;
  const sleepNights = days.filter(sleepVisible).length;
  const overall: GraduationLevel =
    wornDays >= g.full.min_days_worn_and_synced && sleepNights >= g.full.min_nights_sleep ? 'full'
      : wornDays >= g.provisional.min_days_worn_and_synced && sleepNights >= g.provisional.min_nights_sleep ? 'provisional' : 'none';
  // Sleep needs both nights and worn days (the policy thresholds as written); steps and heart rate need worn days.
  const sleepLevel: GraduationLevel = overall;
  const dayLevel: GraduationLevel =
    wornDays >= g.full.min_days_worn_and_synced ? 'full' : wornDays >= g.provisional.min_days_worn_and_synced ? 'provisional' : 'none';
  const graduation: GraduationInfo = { level: overall, wornDays, sleepNights, perMetric: { sleep: sleepLevel, steps: dayLevel, resting_hr: dayLevel } };

  // ----- user-logged events (visible up to now) -----
  const medsVisible = p.medication_added_on && p.medication_added_on > today ? [] : p.medication;
  const meditations = days
    .flatMap((d) => d.meditation.map((m) => ({ ...m, date: d.date, end: fromMin(toMin(at(d.date, m.start)) + m.minutes) })))
    .filter((m) => m.end <= now);
  const activities = [
    ...days.flatMap((d) => d.activities.map((a) => ({ ...a, date: d.date }))),
    ...overlay.activities.filter((a) => a.date <= today),
  ]
    .map((a) => ({ ...a, end: fromMin(toMin(at(a.date, a.start)) + a.minutes) }))
    .filter((a) => a.end <= now)
    .sort((a, b) => (a.end < b.end ? -1 : 1));
  const sevenDaysAgo = fromMin(toMin(now) - 7 * 1440);
  const last7Dates = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, -i)));

  const sweep = policy.cadence.sweep_minutes;
  const doseTimes = [...new Set(medsVisible.flatMap((m) => m.dose_times))].sort();
  const dueDose = [...doseTimes].reverse().find((t) => {
    const start = at(today, t);
    return start <= now && toMin(now) < toMin(start) + sweep;
  }) ?? null;
  const doseTakenAt = (date: string, time: string): string | null => {
    const o = overlay.dosesTaken[`${date}|${time}`];
    if (o && o <= now) return o;
    const rec = days.find((d) => d.date === date)?.medication_log.find((l) => l.scheduled === time && l.taken);
    const taken = rec?.taken ? at(date, rec.taken) : null;
    return taken && taken <= now ? taken : null;
  };

  // ----- metric table -----
  type Calc = () => { value: unknown; asOf: string | null };
  const SRC: Record<string, Source> = {};
  const T: Record<string, Calc> = {};
  const def = (name: string, source: Source, calc: Calc) => { SRC[name] = source; T[name] = calc; };
  const signup = p.account_created;

  def('hour_of_day', 'clock', () => ({ value: Number(hhmm(now).slice(0, 2)), asOf: now }));
  def('weekday', 'clock', () => ({ value: weekdayOf(today), asOf: now }));
  def('hours_since_signup', 'clock', () => ({ value: (toMin(now) - toMin(signup)) / 60, asOf: now }));
  def('days_since_signup', 'clock', () => ({ value: Math.floor((toMin(now) - toMin(signup)) / 1440), asOf: now }));

  def('ring_paired', 'device', () => ({ value: device.paired, asOf: now }));
  def('first_sync_done', 'device', () => ({ value: device.paired && cutoff !== null, asOf: device.asOf }));
  def('hours_since_last_sync', 'device', () => ({ value: cutoff ? (toMin(now) - toMin(cutoff)) / 60 : null, asOf: device.asOf }));
  def('battery_pct', 'device', () => ({ value: device.batteryPct, asOf: device.asOf }));

  // Sleep
  def('sleep_data_last_night', 'ring', () => {
    if (todayRec && sleepVisible(todayRec)) return { value: true, asOf: sleepAsOf(todayRec) };
    if (!device.paired) return { value: false, asOf: now };
    // Ring not connected: we cannot tell yet (a late sync must not read as "no data").
    return device.connected === false ? { value: null, asOf: ringEnd } : { value: false, asOf: ringEnd };
  });
  def('sleep_min_last_night', 'ring', () =>
    todayRec && sleepVisible(todayRec) ? { value: todayRec.sleep!.sleep_min, asOf: sleepAsOf(todayRec) } : { value: null, asOf: ringEnd });
  def('baseline_sleep_min_median', 'ring', () => {
    const ds = baselineDays.filter(sleepVisible);
    return { value: median(ds.map((d) => d.sleep!.sleep_min)), asOf: ds.length ? sleepAsOf(ds[ds.length - 1]) : null };
  });
  def('avg_sleep_min_7d', 'ring', () => {
    const ds = days.filter((d) => last7Dates.has(d.date) && sleepVisible(d));
    return { value: ds.length ? ds.reduce((s, d) => s + d.sleep!.sleep_min, 0) / ds.length : null, asOf: ds.length ? sleepAsOf(ds[ds.length - 1]) : null };
  });

  // Steps: compare like with like, both up to the time of the last sync today.
  // Before today's first sync, today's steps are unknown (null), never zero.
  const syncedToday = !!ringEnd && dateOf(ringEnd) === today;
  const stepsTime = syncedToday ? hhmm(ringEnd!) : '00:00';
  def('steps_so_far_today', 'ring', () => {
    if (!device.paired || device.connected === false || !todayRec || !syncedToday) return { value: null, asOf: ringEnd };
    return { value: stepsUpTo(todayRec, stepsTime), asOf: at(today, stepsTime) };
  });
  def('baseline_steps_by_now_median', 'ring', () => {
    if (!syncedToday) return { value: null, asOf: ringEnd };
    const ds = baselineDays.filter((d) => d.steps_by_hour && ringSeen(at(d.date, '23:59')));
    const last = ds[ds.length - 1];
    return { value: median(ds.map((d) => stepsUpTo(d, stepsTime))), asOf: last ? at(last.date, stepsTime) : null };
  });

  // Vitals (resting heart rate is taken as known once the night's data has synced)
  const hrDays = baselineDays.filter((d) => d.vitals && ringSeen(restingHrAsOf(d)));
  const hrAsOf = hrDays.length ? restingHrAsOf(hrDays[hrDays.length - 1]) : null;
  def('resting_hr_today', 'ring', () =>
    todayRec?.vitals && ringSeen(restingHrAsOf(todayRec)) ? { value: todayRec.vitals.resting_hr, asOf: restingHrAsOf(todayRec) } : { value: null, asOf: ringEnd });
  def('baseline_resting_hr_p10', 'ring', () => ({ value: percentile(hrDays.map((d) => d.vitals!.resting_hr), 0.1), asOf: hrAsOf }));
  def('baseline_resting_hr_p90', 'ring', () => ({ value: percentile(hrDays.map((d) => d.vitals!.resting_hr), 0.9), asOf: hrAsOf }));

  // Meditation: the session log is user input; the stress reading comes from the ring.
  const lastMed = meditations[meditations.length - 1] ?? null;
  def('meditation_sessions_total', 'user_input', () => ({ value: meditations.length, asOf: lastMed?.end ?? now }));
  def('meditation_completed_minutes_ago', 'user_input', () => ({ value: lastMed ? (toMin(now) - toMin(lastMed.end)) : null, asOf: lastMed?.end ?? now }));
  def('meditation_min_7d', 'user_input', () => {
    const ms = meditations.filter((m) => m.end > sevenDaysAgo);
    return { value: ms.reduce((s, m) => s + m.minutes, 0), asOf: ms.length ? ms[ms.length - 1].end : now };
  });
  def('last_meditation.minutes', 'user_input', () => ({ value: lastMed?.minutes ?? null, asOf: lastMed?.end ?? null }));
  def('last_meditation.type', 'user_input', () => ({ value: lastMed?.type ?? null, asOf: lastMed?.end ?? null }));
  def('last_meditation.stress_before', 'ring', () =>
    lastMed && ringSeen(lastMed.end) ? { value: lastMed.stress_before, asOf: lastMed.end } : { value: null, asOf: ringEnd });
  def('last_meditation.stress_after', 'ring', () =>
    lastMed && ringSeen(lastMed.end) ? { value: lastMed.stress_after, asOf: lastMed.end } : { value: null, asOf: ringEnd });

  // User input
  const lastAct = activities[activities.length - 1] ?? null;
  def('activity_ended_minutes_ago', 'user_input', () => ({ value: lastAct ? toMin(now) - toMin(lastAct.end) : null, asOf: lastAct?.end ?? now }));
  def('last_activity.kind', 'user_input', () => ({ value: lastAct?.kind ?? null, asOf: lastAct?.end ?? null }));
  def('last_activity.minutes', 'user_input', () => ({ value: lastAct?.minutes ?? null, asOf: lastAct?.end ?? null }));
  def('walk_count_7d', 'user_input', () => {
    const ws = activities.filter((a) => a.kind === 'walk' && a.end > sevenDaysAgo);
    return { value: ws.length, asOf: ws.length ? ws[ws.length - 1].end : now };
  });
  def('medication_count', 'user_input', () => ({ value: medsVisible.length, asOf: now }));
  def('medication_declined', 'user_input', () => ({ value: overlay.medicationDeclined ?? p.setup.medication_declined, asOf: now }));
  def('dose_due_now', 'user_input', () => ({ value: dueDose !== null, asOf: now }));
  def('dose_due_time', 'user_input', () => ({ value: dueDose, asOf: now }));
  def('dose_marked_taken', 'user_input', () => {
    if (!dueDose) return { value: null, asOf: now };
    const t = doseTakenAt(today, dueDose);
    return { value: t !== null, asOf: t ?? now };
  });

  // Setup
  def('vitals_page_opened', 'setup', () => ({ value: overlay.vitalsPageOpened ?? p.setup.vitals_page_opened, asOf: now }));
  def('motion_scoring_matched', 'setup', () => ({ value: motionScoringMatched(p), asOf: now }));
  def('policy.wording.baseline_term', 'policy', () => ({ value: policy.wording.baseline_term, asOf: null }));

  // Demo only: dose-timing pattern in motor scores (rule I-08). Never reachable in production.
  const pattern = () => demoSlownessPattern(p, baselineDays, doseTimes, ringSeen);
  def('slowness_high_before_dose_days_ratio', 'motor_scores', () => ({ value: pattern().ratio, asOf: pattern().asOf }));
  def('flagged_dose_time', 'motor_scores', () => ({ value: pattern().doseTime, asOf: pattern().asOf }));
  def('flagged_days', 'motor_scores', () => ({ value: pattern().flagged, asOf: pattern().asOf }));
  def('window_days', 'motor_scores', () => ({ value: pattern().windowDays, asOf: pattern().asOf }));

  const memo = new Map<string, MetricValue>();
  return {
    now, today, track, device, graduation, days, ringCutoff: cutoff, baselineDays, sleepVisible, restingHrAsOf,
    get(name) {
      if (track === 'production' && isMotorMetric(name))
        throw new MotorAccessError(`Motor-score metric "${name}" requested in the production track. Motor scores are display only.`);
      const hit = memo.get(name);
      if (hit) return hit;
      const calc = T[name];
      if (!calc) throw new Error(`Unknown metric: ${name}`);
      const r = calc();
      const mv: MetricValue = { metric: name, value: r.value, asOf: r.asOf, source: SRC[name] };
      memo.set(name, mv);
      return mv;
    },
    accessed: () => [...memo.values()],
  };
}

export function motionScoringMatched(p: Persona): boolean {
  return p.setup.motion_scoring.status === 'matched' && p.consents.share_with_motion_scoring_partner === true;
}

/**
 * TODO(needs ruling): docs do not define "slowness higher in the hour before a dose".
 * Prototype definition, demo track only: on a day, the hourly slowness score in the hour
 * before the dose is above that day's median slowness. Ratio = flagged days / days with scores.
 */
function demoSlownessPattern(p: Persona, baselineDays: HistoryDay[], doseTimes: string[], ringSeen: (iso: string) => boolean) {
  const ds = baselineDays.filter((d) => d.motor_scores && ringSeen(at(d.date, '23:59')));
  let best = { ratio: 0, doseTime: null as string | null, flagged: 0, windowDays: ds.length, asOf: ds.length ? at(ds[ds.length - 1].date, '23:59') : null };
  if (!motionScoringMatched(p)) return best;
  for (const t of doseTimes) {
    const h = Math.floor((minutesOfDay(t) - 60) / 60);
    if (h < 0) continue;
    let flagged = 0;
    for (const d of ds) {
      const s = d.motor_scores!.slowness;
      const v = s[h];
      const m = median(s.filter((x): x is number => x !== null));
      if (v !== null && v !== undefined && m !== null && v > m) flagged++;
    }
    const ratio = ds.length ? flagged / ds.length : 0;
    if (ratio > best.ratio) best = { ...best, ratio, doseTime: t, flagged };
  }
  return best;
}
