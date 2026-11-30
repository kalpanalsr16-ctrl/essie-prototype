// M4: caps, cool-downs, quiet hours and priority (T-06, T-07).
import { describe, expect, it } from 'vitest';
import { runDay, session } from './helpers';

const fullDay = (pid: string) => runDay(pid, '2026-11-29T00:00', '2026-11-29T23:45');

describe('T-06 contact-level caps', () => {
  it('quiet_company (Tom) never gets an Essie-started nudge but gets reminders and ring prompts', () => {
    const s = fullDay('existing_ring_record');
    const msgs = s.feed();
    expect(msgs.filter((m) => m.countsTowardCap)).toEqual([]);
    expect(msgs.some((m) => m.ruleId === 'I-05')).toBe(true);
    expect(msgs.some((m) => m.ruleId === 'I-01')).toBe(true);
    expect(s.sweeps.some((r) => r.suppressed.some((x) => x.reason === 'cap' && /quiet_company/.test(x.detail)))).toBe(true);
  });

  for (const [pid, cap] of [['existing_ring_only', 2], ['existing_all_sources', 2], ['existing_ring_motor', 3]] as const) {
    it(`${pid} stops at ${cap} Essie-started messages a day`, () => {
      const msgs = fullDay(pid).feed();
      expect(msgs.filter((m) => m.countsTowardCap)).toHaveLength(cap);
    });
  }

  it('reminders the user set never count toward the cap', () => {
    const msgs = fullDay('existing_all_sources').feed();
    const reminders = msgs.filter((m) => m.ruleId === 'I-05');
    expect(reminders.length).toBeGreaterThanOrEqual(3);
    for (const m of reminders) expect(m.countsTowardCap).toBe(false);
  });

  it('caps hold across two days, per calendar day', () => {
    const s = runDay('existing_ring_motor', '2026-11-28T00:00', '2026-11-29T23:45');
    const perDay: Record<string, number> = {};
    for (const m of s.feed().filter((m) => m.countsTowardCap)) perDay[m.createdAt.slice(0, 10)] = (perDay[m.createdAt.slice(0, 10)] ?? 0) + 1;
    for (const n of Object.values(perDay)) expect(n).toBeLessThanOrEqual(3);
  });

  it('priority order: ring and device first, then setup, routines, nudges, vitals, recaps', () => {
    const r = session('existing_all_sources', 'production', '2026-11-29T07:30').evaluate();
    expect(r.messages.map((m) => m.family)).toEqual(['A', 'B']);
  });
});

describe('T-07 cool-down, dismissal pause and quiet hours', () => {
  it('the same rule is not repeated inside the cool-down', () => {
    const s = session('existing_all_sources', 'production', '2026-11-29T07:30');
    expect(s.evaluate().messages.some((m) => m.ruleId === 'I-01')).toBe(true);
    const r = s.advance();
    expect(r.suppressed.find((x) => x.ruleId === 'I-01')?.reason).toBe('cooldown');
  });

  it('two dismissals pause a rule for 7 days', () => {
    const s = session('new_user_day0', 'production', '2026-11-02T20:30');
    const first = s.evaluate().messages.find((m) => m.ruleId === 'S-01')!;
    s.userAction({ type: 'dismiss', messageId: first.id });
    // The 3-day same-message cool-down decides when S-01 can come back.
    while (s.now < '2026-11-09T08:30' && s.feed().filter((m) => m.ruleId === 'S-01').length < 2) s.advance();
    const second = s.feed().find((m) => m.ruleId === 'S-01' && m.id !== first.id)!;
    expect(second).toBeDefined();
    s.userAction({ type: 'dismiss', messageId: second.id });
    while (s.now < '2026-11-09T08:30') s.advance();
    const later = s.sweeps.filter((r) => r.now > second.createdAt);
    expect(later.some((r) => r.suppressed.some((x) => x.ruleId === 'S-01' && x.reason === 'user_paused'))).toBe(true);
    expect(s.feed().filter((m) => m.ruleId === 'S-01')).toHaveLength(2);
  });

  it('quiet hours hold back setup prompts and nudges', () => {
    const r = session('new_user_day0', 'production', '2026-11-02T22:00').evaluate();
    expect(r.suppressed.find((x) => x.ruleId === 'S-01')?.reason).toBe('quiet_hours');
  });

  it('quiet hours do not apply to reminders the user set', () => {
    const r = session('existing_ring_motor', 'production', '2026-11-29T21:30').evaluate();
    expect(r.messages.some((m) => m.ruleId === 'I-05')).toBe(true);
  });

  it('marking a reminder taken stops it', () => {
    const s = session('existing_ring_motor', 'production', '2026-11-29T17:30');
    expect(s.evaluate().messages.some((m) => m.ruleId === 'I-05')).toBe(true);
    s.userAction({ type: 'markDoseTaken', time: '17:30' });
    const r = s.event('reminder_due');
    expect(r.messages.some((m) => m.ruleId === 'I-05')).toBe(false);
  });

  it('offers a quieter level after three ignored messages in a row', () => {
    const s = runDay('existing_ring_motor', '2026-11-29T00:00', '2026-11-29T23:45');
    expect(s.evaluate().offerQuieterLevel).toBe(true);
  });
});
