// M7: audit records and the evaluation result shape (T-14, T-10).
import { describe, expect, it } from 'vitest';
import { ALL_PERSONAS, EXISTING, runDay, session } from './helpers';
import { isMotorMetric } from '../engine';

describe('T-14 audit record', () => {
  it('every message has a complete audit record and simulated: true', () => {
    let count = 0;
    for (const pid of EXISTING) for (const track of ['production', 'demo'] as const) {
      const s = runDay(pid, '2026-11-29T00:00', '2026-11-29T23:45', track);
      for (const m of s.feed()) {
        count++;
        expect(m.simulated).toBe(true);
        expect(m.ruleId).toBeTruthy();
        expect(Number.isInteger(m.ruleVersion)).toBe(true);
        expect(m.tag).toBeTruthy();
        expect(m.text).toBeTruthy();
        expect(m.track).toBe(track);
        expect(m.guardrail.passed).toBe(true);
        expect(m.approval).toMatchObject({ approved: true, version: m.ruleVersion });
        expect(m.approval.approver).toBeTruthy();
        expect(m.inputs.length).toBeGreaterThan(0);
        for (const i of m.inputs) {
          expect(i).toHaveProperty('asOf');
          expect(i).toHaveProperty('source');
          if (i.source !== 'policy') expect(i.asOf).toBeTruthy();
        }
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  it('the evaluation result carries now, track, graduation and all four lists', () => {
    const r = session('existing_all_sources').evaluate();
    expect(r).toMatchObject({ now: '2026-11-29T14:30', track: 'production', simulated: true });
    for (const k of ['messages', 'suppressed', 'blocked', 'charts'] as const) expect(Array.isArray(r[k])).toBe(true);
    expect(r.graduation.level).toBe('full');
  });
});

describe('T-10 motor charts', () => {
  it('appear only for personas with matched motion scoring', () => {
    for (const pid of ALL_PERSONAS) for (const track of ['production', 'demo'] as const) {
      const r = session(pid, track).evaluate();
      const matched = ['existing_ring_motor', 'existing_all_sources'].includes(pid);
      expect(r.charts.length > 0, `${pid} ${track}`).toBe(matched);
      for (const c of r.charts) {
        expect(c.ruleId).toBe('I-07');
        expect(c.guardrail.passed).toBe(true);
      }
    }
  });

  it('are never an input to any message in production', () => {
    for (const pid of EXISTING) {
      const s = runDay(pid, '2026-11-28T00:00', '2026-11-29T23:45', 'production');
      for (const r of s.sweeps) {
        expect(r.metricsUsed.filter((m) => isMotorMetric(m.metric) || m.source === 'motor_scores')).toEqual([]);
        for (const m of r.messages) for (const i of m.inputs) expect(isMotorMetric(i.metric)).toBe(false);
      }
    }
  });
});
