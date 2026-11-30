// M5: tracks, tags and approvals (T-08, T-09, T-13).
import { describe, expect, it } from 'vitest';
import { ALL_PERSONAS, freshData, session } from './helpers';
import { buildContext, DataValidationError, emptyOverlay, MotorAccessError, validateBundle } from '../engine';

describe('T-08 tracks', () => {
  it('production never emits demo_only or needs_ruling', () => {
    for (const pid of ALL_PERSONAS) {
      const s0 = session(pid);
      for (const sc of s0.persona.scenarios) {
        const r = session(pid, 'production', sc.now).evaluate();
        for (const x of [...r.messages, ...r.blocked, ...r.charts]) expect(['wellness', 'chart_only']).toContain(x.tag);
        expect(r.suppressed.filter((x) => x.ruleId === 'I-08').map((x) => x.reason)).toEqual(['track']);
      }
    }
  });

  it('I-08 appears in the demo track only for existing_all_sources with a full baseline', () => {
    for (const pid of ALL_PERSONAS) {
      const r = session(pid, 'demo').evaluate();
      expect(r.messages.some((m) => m.ruleId === 'I-08'), pid).toBe(pid === 'existing_all_sources');
    }
    const early = session('existing_all_sources', 'demo', '2026-11-10T14:30').evaluate();
    expect(early.graduation.level).not.toBe('full');
    expect(early.messages.some((m) => m.ruleId === 'I-08')).toBe(false);
    expect(early.suppressed.find((x) => x.ruleId === 'I-08')?.reason).toBe('not_graduated');
  });
});

describe('T-09 motor scores are never an input to a wellness rule', () => {
  it('loading fails if a wellness rule references a motor-score metric', () => {
    const d = freshData();
    const rule = d.rules.find((r) => r.id === 'I-03')!;
    (rule.conditions as { all: unknown[] }).all.push({ metric: 'flagged_days', op: '>=', value: 1 });
    expect(() => validateBundle(d)).toThrow(DataValidationError);
    expect(() => validateBundle(d)).toThrow(/I-03 is tagged wellness/);
  });

  it('loading fails if a motor rule is re-tagged wellness', () => {
    const d = freshData();
    d.rules.find((r) => r.id === 'I-08')!.tag = 'wellness';
    expect(() => validateBundle(d)).toThrow(/motor-score/);
  });

  it('the production metric context refuses motor-score metrics', () => {
    const d = freshData();
    const p = d.personas.existing_all_sources;
    const ctx = buildContext(p, p.default_now, emptyOverlay(), d.policy, 'production');
    expect(() => ctx.get('slowness_high_before_dose_days_ratio')).toThrow(MotorAccessError);
  });
});

describe('T-13 approvals', () => {
  it('un-approving a rule suppresses it with not_approved', () => {
    const s = session('existing_all_sources', 'production', '2026-11-29T14:30');
    expect(s.evaluate().messages.some((m) => m.ruleId === 'I-03')).toBe(true);
    s.setNow('2026-11-29T14:15');
    const r = s.setApproved('I-03', false);
    expect(r.messages.some((m) => m.ruleId === 'I-03')).toBe(false);
    expect(r.suppressed.find((x) => x.ruleId === 'I-03')?.reason).toBe('not_approved');
  });

  it('changing a rule version without a matching approval suppresses it', () => {
    const d = freshData();
    d.rules.find((r) => r.id === 'I-03')!.version = 2;
    const r = session('existing_all_sources', 'production', '2026-11-29T14:30', d).evaluate();
    expect(r.messages.some((m) => m.ruleId === 'I-03')).toBe(false);
    expect(r.suppressed.find((x) => x.ruleId === 'I-03')).toMatchObject({ reason: 'not_approved', ruleVersion: 2 });
  });
});
