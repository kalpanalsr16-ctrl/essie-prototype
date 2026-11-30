// Condition DSL from docs/05-insight-rules.md, with three-valued logic:
// a leaf whose metric is not visible yet evaluates to `null` (unknown), never to false.
import type { Condition, ConditionTrace, Leaf } from './types';
import type { MetricContext } from './metrics';

export interface CondResult { result: boolean | null; trace: ConditionTrace[] }

function expectedValue(leaf: Leaf, ctx: MetricContext): unknown {
  const v = leaf.value;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const base = ctx.get(v.ref).value;
    if (typeof base !== 'number') return null;
    return base * (v.mul ?? 1) + (v.add ?? 0);
  }
  return v;
}

function compare(op: Leaf['op'], a: unknown, b: unknown): boolean | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  switch (op) {
    case '==': return a === b;
    case '!=': return a !== b;
    case '>': return (a as number) > (b as number);
    case '>=': return (a as number) >= (b as number);
    case '<': return (a as number) < (b as number);
    case '<=': return (a as number) <= (b as number);
    case 'between': {
      const [lo, hi] = b as [number, number];
      return (a as number) >= lo && (a as number) <= hi;
    }
  }
}

export function evaluate(c: Condition, ctx: MetricContext): CondResult {
  if ('all' in c || 'any' in c) {
    const parts = ('all' in c ? c.all : c.any).map((x) => evaluate(x, ctx));
    const rs = parts.map((p) => p.result);
    const trace = parts.flatMap((p) => p.trace);
    if ('all' in c) return { result: rs.includes(false) ? false : rs.includes(null) ? null : true, trace };
    return { result: rs.includes(true) ? true : rs.includes(null) ? null : false, trace };
  }
  const actual = ctx.get(c.metric).value;
  const expected = expectedValue(c, ctx);
  const result = compare(c.op, actual, expected);
  return { result, trace: [{ metric: c.metric, op: c.op, expected, actual, result }] };
}
