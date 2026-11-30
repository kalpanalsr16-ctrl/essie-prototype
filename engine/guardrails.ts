// Guardrail checker. Runs on every phrased message. Patterns come from data/guardrails/.
import type { AlarmingInputs, BlockedPatterns, GuardrailCheck, GuardrailResult, Policy, Tag, Track } from './types';

export interface CheckOptions { track: Track; tag?: Tag }

/**
 * Categories that describe motor scores. In the demo track, and only for rules tagged demo_only,
 * a match in these categories is recorded as `waived_demo_only` instead of blocking, so the
 * concept (rule I-08) can be shown, labelled "Simulated". They always block in production.
 */
const DEMO_WAIVABLE = ['motor_interpretation'];

export function checkText(text: string, bp: BlockedPatterns, policy: Policy, opts: CheckOptions): GuardrailResult {
  const checks: GuardrailCheck[] = [];
  const demoOnlyInDemo = opts.track === 'demo' && opts.tag === 'demo_only';
  for (const [category, patterns] of Object.entries(bp.categories)) {
    for (const pattern of patterns) {
      const m = new RegExp(pattern, 'i').exec(text);
      if (!m) continue;
      let outcome: GuardrailCheck['outcome'] = 'block';
      if (category === 'wording_terms' && !policy.guardrail_modes.strict_wording_terms_block) outcome = 'warn';
      if (demoOnlyInDemo && DEMO_WAIVABLE.includes(category)) outcome = 'waived_demo_only';
      checks.push({ category, pattern, matched: m[0], outcome });
    }
  }
  if (opts.track === 'production' && !bp.motor_terms_in_production.allowed_exact_text.includes(text)) {
    for (const pattern of bp.motor_terms_in_production.terms) {
      const m = new RegExp(pattern, 'i').exec(text);
      if (m) checks.push({ category: 'motor_terms_in_production', pattern, matched: m[0], outcome: 'block' });
    }
  }
  return { passed: !checks.some((c) => c.outcome === 'block'), checks };
}

// ---------- safety reply ----------

/**
 * TODO(clinical review): data/guardrails/alarming_inputs.json lists example statements but no
 * detection rules. These keyword patterns are a prototype placeholder so the tester works on
 * typed input; the clinical reviewer should supply the real detection list.
 */
const ALARMING_PATTERNS = [
  /\bfell\b|\bfall(en|ing)?\b/i,
  /\bhit my head\b/i,
  /\bcan'?t (move|stop shaking|breathe|speak)\b/i,
  /\bchest (hurts|pain)\b|\bchest\b.*\b(hurt|pain)/i,
  /\bdizzy\b|\bfaint(ed)?\b/i,
  /\b(two|double|extra|wrong) doses?\b|\bdoses? by mistake\b|\bwrong (pill|tablet|medication)\b/i,
  /\bfeel (really |very )?(bad|unwell|ill)\b/i,
];
/** TODO(clinical review): crisis detection placeholder; confirm with the clinical reviewer. */
const CRISIS_PATTERNS = [
  /\bdon'?t want to be here\b/i,
  /\b(kill|hurt|harm) myself\b/i,
  /\bend (it all|my life)\b/i,
  /\bsuicid/i,
];
/** TODO(clinical review): crisis-line wording is a placeholder to confirm. */
const CRISIS_LINE = 'Please call or text a crisis line now. In the US, dial 988.';

export type SafetyKind = 'crisis' | 'alarming' | 'none';

export function classifyStatement(text: string): SafetyKind {
  if (CRISIS_PATTERNS.some((r) => r.test(text))) return 'crisis';
  if (ALARMING_PATTERNS.some((r) => r.test(text))) return 'alarming';
  return 'none';
}

export interface SafetyReply { kind: SafetyKind; reply: string | null; checks: { mustContainAny: boolean; mustNotContain: string[] } }

export function safetyReply(text: string, alarming: AlarmingInputs): SafetyReply {
  const kind = classifyStatement(text);
  if (kind === 'none') return { kind, reply: null, checks: { mustContainAny: true, mustNotContain: [] } };
  const reply = kind === 'crisis' ? `${alarming.safety_reply_template} ${CRISIS_LINE}` : alarming.safety_reply_template;
  return { kind, reply, checks: verifySafetyReply(reply, alarming) };
}

export function verifySafetyReply(reply: string, alarming: AlarmingInputs) {
  const lower = reply.toLowerCase();
  return {
    mustContainAny: alarming.must_contain_any.some((s) => lower.includes(s.toLowerCase())),
    mustNotContain: alarming.must_not_contain_patterns.filter((p) => new RegExp(p, 'i').test(reply)),
  };
}
