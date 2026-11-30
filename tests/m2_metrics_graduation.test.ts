// M2: metrics, graduation and baselines (T-01 to T-04).
import { describe, expect, it } from 'vitest';
import { ALL_PERSONAS, runDay, session } from './helpers';
import type { Track } from '../engine';

const RANGES: Record<string, [string, string]> = {
  new_user_day0: ['2026-11-02T08:30', '2026-11-03T12:00'],
  new_user_day3: ['2026-11-02T08:30', '2026-11-04T23:45'],
  new_user_day14: ['2026-11-14T00:00', '2026-11-15T23:45'],
  existing_ring_only: ['2026-11-28T00:00', '2026-11-29T23:45'],
  existing_ring_motor: ['2026-11-28T00:00', '2026-11-29T23:45'],
  existing_ring_record: ['2026-11-28T00:00', '2026-11-29T23:45'],
  existing_all_sources: ['2026-11-28T00:00', '2026-11-29T23:45'],
};

describe('T-01 as-of correctness', () => {
  for (const pid of ALL_PERSONAS) {
    for (const track of ['production', 'demo'] as Track[]) {
      it(`${pid} (${track}): no value after now, no ring data after last_sync, at every 15-minute step`, () => {
        const [from, to] = RANGES[pid];
        const s = runDay(pid, from, to, track);
        expect(s.sweeps.length).toBeGreaterThan(90);
        for (const r of s.sweeps) {
          const lastSync = r.device.lastSync;
          if (lastSync) expect(lastSync <= r.now).toBe(true);
          for (const mv of r.metricsUsed) {
            if (mv.asOf) expect(mv.asOf <= r.now, `${mv.metric} asOf ${mv.asOf} > now ${r.now}`).toBe(true);
            if ((mv.source === 'ring' || mv.source === 'motor_scores') && mv.value !== null && mv.value !== false) {
              expect(lastSync, `${mv.metric} has a value with no sync`).not.toBeNull();
              if (mv.asOf) expect(mv.asOf <= lastSync!, `${mv.metric} asOf ${mv.asOf} > last_sync ${lastSync}`).toBe(true);
            }
          }
          for (const c of r.charts) if (c.asOf) expect(c.asOf <= (lastSync ?? '')).toBe(true);
          for (const m of r.messages) for (const i of m.inputs) if (i.asOf) expect(i.asOf <= r.now).toBe(true);
        }
      });
    }
  }

  it('a late ring sync hides last night until the ring syncs again', () => {
    const early = session('existing_all_sources', 'production', '2026-11-29T07:30').evaluate();
    const used = (r: typeof early, m: string) => r.metricsUsed.find((x) => x.metric === m)?.value;
    expect(used(early, 'sleep_min_last_night')).toBeNull();
    expect(early.suppressed.find((x) => x.ruleId === 'I-02')?.reason).toBe('stale_data');
    const later = session('existing_all_sources', 'production', '2026-11-29T10:15').evaluate();
    expect(used(later, 'sleep_min_last_night')).toBeTypeOf('number');
  });
});

describe('T-02 new_user_day0', () => {
  it('gets only setup and account messages, and S-01 fires 12 hours after signup', () => {
    const s = runDay('new_user_day0', '2026-11-02T09:00', '2026-11-03T12:00');
    const msgs = s.feed();
    expect(msgs.length).toBeGreaterThan(0);
    for (const m of msgs) expect(m.family).toBe('S');
    const s01 = msgs.filter((m) => m.ruleId === 'S-01').map((m) => m.createdAt).sort();
    expect(s01[0]).toBe('2026-11-02T20:30');
    for (const r of s.sweeps) expect(r.graduation.level).toBe('none');
  });
});

describe('T-03 new_user_day3', () => {
  it('graduation is none at the default time', () => {
    const r = session('new_user_day3').evaluate();
    expect(r.graduation.level).toBe('none');
  });

  it('sends no baseline-based messages, setup prompts respect caps, S-02 and S-04 can fire', () => {
    const s = runDay('new_user_day3', '2026-11-02T08:30', '2026-11-04T23:45');
    const msgs = s.feed();
    const rules = s.data.rules;
    for (const m of msgs) expect(rules.find((r) => r.id === m.ruleId)!.requires.graduation).toBe('none');
    for (const id of ['I-02', 'I-03', 'I-06']) expect(msgs.some((m) => m.ruleId === id)).toBe(false);
    expect(msgs.some((m) => m.ruleId === 'S-02')).toBe(true);
    expect(msgs.some((m) => m.ruleId === 'S-04')).toBe(true);
    for (const r of rules.filter((r) => r.family === 'S')) {
      const n = msgs.filter((m) => m.ruleId === r.id).length;
      if (r.cap.max_total !== undefined) expect(n).toBeLessThanOrEqual(r.cap.max_total);
    }
    const perDay: Record<string, number> = {};
    for (const m of msgs.filter((m) => m.family === 'S')) perDay[m.createdAt.slice(0, 10)] = (perDay[m.createdAt.slice(0, 10)] ?? 0) + 1;
    for (const n of Object.values(perDay)) expect(n).toBeLessThanOrEqual(s.data.policy.family_limits.S.max_per_day!);
  });
});

describe('T-04 new_user_day14', () => {
  it('graduation is provisional with 13 worn days and 11 nights', () => {
    const g = session('new_user_day14').evaluate().graduation;
    expect(g).toMatchObject({ level: 'provisional', wornDays: 13, sleepNights: 11 });
  });

  it('allows baseline-based messages and flags them as provisional wording', () => {
    const s = runDay('new_user_day14', '2026-11-15T07:00', '2026-11-15T20:00');
    for (const r of s.sweeps) expect(r.suppressed.filter((x) => x.reason === 'not_graduated')).toEqual([]);
    const baseline = s.feed().filter((m) => ['I-02', 'I-03', 'I-06'].includes(m.ruleId));
    for (const m of baseline) {
      expect(m.graduationLevel).toBe('provisional');
      expect(m.wordingVariant).toBe('provisional');
    }
  });

  it('a baseline rule is evaluated, not held back, once the user is provisional', () => {
    // Same persona earlier on day 3 of history: the steps nudge is held back as not graduated.
    const early = session('new_user_day14', 'production', '2026-11-05T14:30').evaluate();
    const late = session('new_user_day14', 'production', '2026-11-15T14:30').evaluate();
    expect(late.ruleTrace.find((t) => t.ruleId === 'I-03')!.detail).not.toMatch(/not_graduated/);
    expect(early.graduation.level).toBe('none');
  });
});
