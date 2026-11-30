// The how-and-why steps: every rule outcome is explained step by step (docs/01-overview.md).
import { describe, expect, it } from 'vitest';
import { EXISTING, freshData, runDay, session } from './helpers';

const STOP_STEP: Record<string, string> = {
  track: 'allowed', not_approved: 'allowed', stale_data: 'fresh', not_graduated: 'baseline',
  cap: 'rank', cooldown: 'rank', quiet_hours: 'rank', user_paused: 'rank', stopped: 'rank',
};

describe('decision steps', () => {
  it('every sent message passed all eight steps, in order', () => {
    for (const pid of EXISTING) {
      for (const m of runDay(pid, '2026-11-29T00:00', '2026-11-29T23:45').feed()) {
        expect(m.decision.map((s) => s.key)).toEqual(['allowed', 'fresh', 'baseline', 'rule', 'rank', 'phrase', 'check', 'send']);
        for (const s of m.decision) {
          expect(s.status, `${m.ruleId} ${s.key}: ${s.what}`).toBe('pass');
          expect(s.why.length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('a held-back rule stops at the step that matches its reason, and later steps are not reached', () => {
    const reasons = new Set<string>();
    for (const now of ['2026-11-29T07:30', '2026-11-29T14:30', '2026-11-10T14:30']) {
      for (const track of ['production', 'demo'] as const) {
        const r = session('existing_ring_record', track, now).evaluate();
        const r2 = session('existing_all_sources', track, now).evaluate();
        for (const res of [r, r2]) for (const s of res.suppressed) {
          if (s.reason === 'stale_data' && /value/.test(s.detail)) continue; // missing template value: stops at phrase
          const t = res.ruleTrace.find((x) => x.ruleId === s.ruleId)!;
          const stop = t.steps.findIndex((x) => x.status === 'stop');
          expect(t.steps[stop].key, `${s.ruleId} ${s.reason}`).toBe(STOP_STEP[s.reason]);
          for (const later of t.steps.slice(stop + 1)) expect(later.status).toBe('skip');
          reasons.add(s.reason);
        }
      }
    }
    expect([...reasons].sort()).toEqual(expect.arrayContaining(['cap', 'not_graduated', 'stale_data', 'track']));
  });

  it('a blocked message stops at the guardrail step', () => {
    const d = freshData();
    d.rules.find((r) => r.id === 'I-03')!.template += ' It will ease your symptoms.';
    const r = session('existing_all_sources', 'production', '2026-11-29T14:30', d).evaluate();
    const t = r.ruleTrace.find((x) => x.ruleId === 'I-03')!;
    expect(t.steps.find((x) => x.status === 'stop')!.key).toBe('check');
  });

  it('step text never uses the terms that will be reworded', () => {
    const terms = freshData().blockedPatterns.categories.wording_terms.map((p) => new RegExp(p, 'i'));
    const r = session('existing_all_sources').evaluate();
    for (const t of r.ruleTrace) for (const s of t.steps) for (const re of terms) expect(re.test(s.what + s.why)).toBe(false);
  });
});
