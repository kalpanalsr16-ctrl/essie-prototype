// Load-time validation. Fails loudly: a bad catalogue must never reach a sweep.
import type { Condition, DataBundle, Leaf, Rule } from './types';
import { KNOWN_METRICS, MOTOR_METRICS, isMotorMetric } from './metricNames';

export class DataValidationError extends Error {
  constructor(public problems: string[]) {
    super('Data validation failed:\n- ' + problems.join('\n- '));
    this.name = 'DataValidationError';
  }
}

const TAGS = ['wellness', 'chart_only', 'needs_ruling', 'demo_only'];
const OPS = ['==', '!=', '>', '>=', '<', '<=', 'between'];
const LEVELS = ['none', 'provisional', 'full'];
const NON_LIMITED_FAMILIES = ['chart', 'demo'];
const MOTOR_SOURCES = ['motor_scores'];

export function leaves(c: Condition): Leaf[] {
  if ('all' in c) return c.all.flatMap(leaves);
  if ('any' in c) return c.any.flatMap(leaves);
  return [c];
}

/** Every metric a rule reads: condition metrics, `ref` targets and slot metrics. */
export function ruleMetrics(rule: Rule): string[] {
  const out = new Set<string>();
  for (const l of leaves(rule.conditions)) {
    out.add(l.metric);
    if (l.value && typeof l.value === 'object' && !Array.isArray(l.value)) out.add(l.value.ref);
  }
  for (const s of Object.values(rule.slots)) out.add(s.metric);
  return [...out];
}

/** Motor scores are display only: a wellness rule may never read them. Throws. */
export function assertNoMotorInputs(rules: Rule[]): void {
  const problems: string[] = [];
  for (const r of rules) {
    if (r.tag !== 'wellness') continue;
    const motor = ruleMetrics(r).filter(isMotorMetric);
    if (motor.length) problems.push(`${r.id} is tagged wellness but references motor-score metric(s): ${motor.join(', ')}`);
    const src = r.requires.sources.filter((s) => MOTOR_SOURCES.includes(s));
    if (src.length) problems.push(`${r.id} is tagged wellness but requires motor-score source(s): ${src.join(', ')}`);
  }
  if (problems.length) throw new DataValidationError(problems);
}

export function validateRules(bundle: Pick<DataBundle, 'rules' | 'policy'>): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const r of bundle.rules) {
    if (ids.has(r.id)) problems.push(`duplicate rule id ${r.id}`);
    ids.add(r.id);
    if (!Number.isInteger(r.version)) problems.push(`${r.id}: version must be an integer`);
    if (!TAGS.includes(r.tag)) problems.push(`${r.id}: unknown tag ${r.tag}`);
    if (!LEVELS.includes(r.requires?.graduation)) problems.push(`${r.id}: unknown graduation ${r.requires?.graduation}`);
    if (!(r.family in bundle.policy.family_limits) && !NON_LIMITED_FAMILIES.includes(r.family))
      problems.push(`${r.id}: unknown family ${r.family}`);
    for (const l of leaves(r.conditions)) {
      if (!OPS.includes(l.op)) problems.push(`${r.id}: unknown op ${l.op}`);
      if (l.op === 'between' && !(Array.isArray(l.value) && l.value.length === 2)) problems.push(`${r.id}: between needs [lo, hi]`);
    }
    for (const m of ruleMetrics(r)) if (!KNOWN_METRICS.has(m)) problems.push(`${r.id}: unknown metric ${m}`);
    const placeholders = [...r.template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    for (const p of placeholders) if (!(p in r.slots)) problems.push(`${r.id}: template placeholder {${p}} has no slot`);
    for (const s of Object.keys(r.slots)) if (!placeholders.includes(s)) problems.push(`${r.id}: slot ${s} is not used in the template`);
  }
  return problems;
}

export function validateBundle(b: DataBundle): void {
  const problems: string[] = [];
  const p = b.policy;
  if (!p?.wording?.baseline_term) problems.push('policy.wording.baseline_term is missing');
  if (!(p?.cadence?.sweep_minutes > 0)) problems.push('policy.cadence.sweep_minutes must be > 0');
  for (const t of ['production', 'demo'] as const) if (!Array.isArray(p?.tracks?.[t]?.allowed_tags)) problems.push(`policy.tracks.${t}.allowed_tags missing`);
  if (p?.tracks?.production?.allowed_tags.some((t) => t === 'demo_only' || t === 'needs_ruling'))
    problems.push('policy.tracks.production may not allow demo_only or needs_ruling');
  for (const lvl of ['quiet_company', 'gentle_rhythm', 'more_guidance'])
    if (typeof p?.contact_levels?.[lvl]?.max_essie_started_per_day !== 'number') problems.push(`policy.contact_levels.${lvl} missing a cap`);

  problems.push(...validateRules(b));

  const ruleIds = new Set(b.rules.map((r) => r.id));
  for (const a of b.approvals) if (!ruleIds.has(a.rule_id)) problems.push(`approval for unknown rule ${a.rule_id}`);

  for (const [cat, pats] of Object.entries(b.blockedPatterns.categories))
    for (const pat of pats) try { new RegExp(pat, 'i'); } catch { problems.push(`guardrail ${cat}: bad regex ${pat}`); }
  for (const pat of [...b.blockedPatterns.motor_terms_in_production.terms, ...b.alarming.must_not_contain_patterns])
    try { new RegExp(pat, 'i'); } catch { problems.push(`bad regex ${pat}`); }

  for (const entry of b.personaIndex) {
    const persona = b.personas[entry.id];
    if (!persona) { problems.push(`persona ${entry.id} listed in _index.json but not loaded`); continue; }
    if (persona.simulated !== true) problems.push(`persona ${entry.id} is not marked simulated`);
  }

  if (problems.length) throw new DataValidationError(problems);
  // Separate, loud check (rule 5 in CLAUDE.md).
  assertNoMotorInputs(b.rules);
}

export { MOTOR_METRICS };
