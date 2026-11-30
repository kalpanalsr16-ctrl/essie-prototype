// M3: rule evaluation and templates (T-05).
import { describe, expect, it } from 'vitest';
import { EXISTING, fired, session, triggered } from './helpers';

const EXPECTED: Record<string, string[]> = {
  overnight_ring: ['I-01'],
  late_morning_short_night: ['I-02', 'I-06'],
  afternoon_steps: ['I-03'],
  walk_finished: ['E-01'],
  dose_reminder: ['I-05'],
  sunday_recap: ['E-02'],
};

describe('T-05 scenarios trigger the expected rules', () => {
  for (const pid of EXISTING) {
    const scenarios = session(pid).persona.scenarios;
    for (const sc of scenarios) {
      const expected = EXPECTED[sc.id].filter((id) => !(id === 'I-05' && pid === 'existing_ring_only'));
      it(`${pid} / ${sc.id}: ${expected.join(', ') || 'none'}`, () => {
        const r = session(pid, 'production', sc.now).evaluate();
        // Triggered = sent, or held back only by caps, cool-downs or quiet hours (e.g. quiet_company).
        for (const id of expected) expect(triggered(r, id), `${id} at ${sc.now}`).toBe(true);
      });
    }
  }

  it('I-05 never fires for existing_ring_only (no medication set)', () => {
    const r = session('existing_ring_only', 'production', '2026-11-29T17:30').evaluate();
    expect(triggered(r, 'I-05')).toBe(false);
    expect(r.ruleTrace.find((t) => t.ruleId === 'I-05')!.status).toBe('not_applicable');
  });

  it('templates are filled with the rule facts', () => {
    const r = session('existing_ring_motor', 'production', '2026-11-29T10:15').evaluate();
    expect(fired(r, 'I-02')).toBe(true);
    expect(r.messages.find((m) => m.ruleId === 'I-02')!.text).toBe(
      'You slept 5h 51m. Your typical is about 7h 6m. Want to try a short wind-down tonight?');
    const r2 = session('existing_all_sources', 'production', '2026-11-29T07:30').evaluate();
    expect(r2.messages.find((m) => m.ruleId === 'I-01')!.text).toBe('Your ring hasn\'t synced for 6 hours. Charge it and open the app?');
  });

  it('a meditation whose stress reading has not synced is held back as stale_data', () => {
    const r = session('existing_all_sources', 'production', '2026-11-29T08:00').evaluate();
    expect(r.suppressed.find((x) => x.ruleId === 'I-04')?.reason).toBe('stale_data');
  });
});
