// M1: loader and validation for the files in data/.
import { describe, expect, it } from 'vitest';
import { DataValidationError, loadData, validateBundle } from '../engine';

describe('M1 loader and validation', () => {
  it('loads every data file and every persona listed in _index.json', () => {
    const d = loadData();
    expect(d.personaIndex).toHaveLength(7);
    expect(Object.keys(d.personas).sort()).toEqual(d.personaIndex.map((p) => p.id).sort());
    expect(d.rules).toHaveLength(15);
    expect(d.guardrailCases).toHaveLength(23);
    for (const p of Object.values(d.personas)) expect(p.simulated).toBe(true);
  });

  it('returns an independent copy each time', () => {
    const a = loadData();
    a.policy.wording.baseline_term = 'changed';
    expect(loadData().policy.wording.baseline_term).not.toBe('changed');
  });

  it('fails loudly on an unknown metric, a missing slot or an approval for an unknown rule', () => {
    const bad1 = loadData();
    (bad1.rules[0].conditions as { all: { metric: string }[] }).all[0].metric = 'no_such_metric';
    expect(() => validateBundle(bad1)).toThrow(DataValidationError);

    const bad2 = loadData();
    bad2.rules.find((r) => r.id === 'I-03')!.template += ' {missing_slot}';
    expect(() => validateBundle(bad2)).toThrow(/missing_slot/);

    const bad3 = loadData();
    bad3.approvals.push({ ...bad3.approvals[0], rule_id: 'X-99' });
    expect(() => validateBundle(bad3)).toThrow(/X-99/);
  });

  it('refuses a production track that allows demo_only', () => {
    const bad = loadData();
    bad.policy.tracks.production.allowed_tags.push('demo_only');
    expect(() => validateBundle(bad)).toThrow(/production/);
  });
});
