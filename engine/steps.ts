// The steps of an Essie run (docs/01-overview.md), recorded per rule so every outcome can be explained:
// what was checked at each step, and why the step exists.
import type { ConditionTrace, DecisionStep, StepKey } from './types';

export const STEP_ORDER: StepKey[] = ['allowed', 'fresh', 'baseline', 'rule', 'rank', 'phrase', 'check', 'send'];

export const STEP_META: Record<StepKey, { title: string; why: string }> = {
  allowed: {
    title: 'Allowed to run',
    why: 'Only wellness and chart_only rules run in production, and only rule versions the Essara team approved run at all.',
  },
  fresh: {
    title: 'Check the data is fresh',
    why: 'Ring data arrives late. A late sync must never read as "you did nothing today", so Essie waits instead of guessing.',
  },
  baseline: {
    title: 'Compare with own baseline',
    why: "Comparisons use the person's own baseline, never a population average. A new user has no baseline yet.",
  },
  rule: {
    title: 'Apply the insight rule',
    why: 'Fixed rules decide whether an insight exists. A model never decides this.',
  },
  rank: {
    title: 'Rank, cap, quiet hours',
    why: 'Priority order, daily cap, cool-downs, quiet hours and contact level. Too many messages and people switch notifications off for good.',
  },
  phrase: {
    title: 'Phrase from a template',
    why: "An approved template is filled with the rule's facts. It cannot add facts or sources.",
  },
  check: {
    title: 'Guardrail and regulatory check',
    why: 'No causes, no dose advice, no diagnosis, no motor-score terms in production. Anything that fails is dropped and logged, never sent.',
  },
  send: {
    title: 'Send and log',
    why: 'Every message is stored with its rule, version, inputs, text, tag and check result, so it can always be traced.',
  },
};

export class StepLog {
  private steps = new Map<StepKey, DecisionStep>();
  add(key: StepKey, status: DecisionStep['status'], what: string): this {
    this.steps.set(key, { key, title: STEP_META[key].title, status, what, why: STEP_META[key].why });
    return this;
  }
  /** All steps in order; anything after the first stop, or never recorded, is "not reached". */
  list(): DecisionStep[] {
    let stopped = false;
    return STEP_ORDER.map((key) => {
      const s = this.steps.get(key);
      if (stopped || !s) return { key, title: STEP_META[key].title, status: 'skip' as const, what: 'Not reached.', why: STEP_META[key].why };
      if (s.status === 'stop') stopped = true;
      return s;
    });
  }
}

export function fmt(v: unknown): string {
  if (v === null || v === undefined) return 'not available yet';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
  if (Array.isArray(v)) return `${v[0]} to ${v[1]}`;
  return String(v);
}

export function describeConditions(trace: ConditionTrace[]): string {
  return trace
    .map((c) => `${c.metric} = ${fmt(c.actual)} (needs ${c.op} ${fmt(c.expected)}) ${c.result === true ? '✓' : c.result === false ? '✗' : '?'}`)
    .join('; ');
}
