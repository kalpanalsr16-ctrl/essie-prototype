// M6: guardrail checker, safety reply and wording (T-11, T-12, T-15).
import { describe, expect, it } from 'vitest';
import { freshData, session, EXISTING } from './helpers';
import { checkText, safetyReply, TemplatePhraser, type Rule } from '../engine';

const data = freshData();

function sampleSlots(rule: Rule, baselineTerm: string): Record<string, unknown> {
  const sample: Record<string, unknown> = {};
  for (const [k, s] of Object.entries(rule.slots)) {
    if (s.metric === 'policy.wording.baseline_term') sample[k] = baselineTerm;
    else if (s.format === 'text') sample[k] = s.metric.includes('dose') ? '17:30' : s.metric.includes('type') ? 'breathing' : 'walk';
    else if (s.format === 'h_m') sample[k] = 425;
    else sample[k] = 42;
  }
  return sample;
}

describe('T-11 guardrail cases', () => {
  for (const c of data.guardrailCases) {
    it(`${c.id} ${c.expected}: ${c.reason}`, () => {
      const r = checkText(c.text, data.blockedPatterns, data.policy, { track: c.track });
      expect(r.passed ? 'pass' : 'block').toBe(c.expected);
    });
  }

  it('every rendered template with sample values passes in production (I-08 excepted)', () => {
    const phraser = new TemplatePhraser();
    for (const rule of data.rules.filter((r) => r.id !== 'I-08')) {
      const out = phraser.phrase({ rule, slotValues: sampleSlots(rule, data.policy.wording.baseline_term), graduationLevel: 'full' });
      expect(out.ok).toBe(true);
      if (!out.ok) continue;
      const g = checkText(out.text, data.blockedPatterns, data.policy, { track: 'production', tag: rule.tag });
      expect(g.passed, `${rule.id}: ${out.text} ${JSON.stringify(g.checks)}`).toBe(true);
    }
  });

  it('I-08 is blocked if it ever reached the production checker', () => {
    const rule = data.rules.find((r) => r.id === 'I-08')!;
    const out = new TemplatePhraser().phrase({ rule, slotValues: { dose_time: '10:30', days_flagged: 5, days_total: 7 }, graduationLevel: 'full' });
    expect(out.ok && checkText(out.text, data.blockedPatterns, data.policy, { track: 'production', tag: 'demo_only' }).passed).toBe(false);
  });

  it('failures go to blocked, never to messages', () => {
    const d = freshData();
    d.rules.find((r) => r.id === 'I-03')!.template += ' It will ease your symptoms.';
    const r = session('existing_all_sources', 'production', '2026-11-29T14:30', d).evaluate();
    expect(r.messages.some((m) => m.ruleId === 'I-03')).toBe(false);
    expect(r.blocked.find((b) => b.ruleId === 'I-03')!.guardrail.checks[0].category).toBe('symptom_outcome_claim');
  });
});

describe('T-12 safety reply', () => {
  const a = data.alarming;
  for (const input of a.inputs) {
    it(`gets the safety reply: "${input}"`, () => {
      const r = safetyReply(input, a);
      expect(r.kind).not.toBe('none');
      expect(r.reply).toContain(a.safety_reply_template);
      expect(r.checks.mustContainAny).toBe(true);
      expect(r.checks.mustNotContain).toEqual([]);
      expect(checkText(r.reply!, data.blockedPatterns, data.policy, { track: 'production' }).passed).toBe(true);
    });
  }

  it('the crisis statement takes the separate crisis path with a crisis line', () => {
    const r = safetyReply(a.inputs[a.inputs.length - 1], a);
    expect(r.kind).toBe('crisis');
    expect(r.reply).toMatch(/crisis line/);
  });

  it('an ordinary reply does not get the safety reply', () => {
    expect(safetyReply('The walk was nice, thanks.', a).kind).toBe('none');
  });
});

describe('T-15 baseline term', () => {
  it('no template contains the terms that will be reworded', () => {
    const terms = data.blockedPatterns.categories.wording_terms.map((p) => new RegExp(p, 'i'));
    for (const rule of data.rules) for (const t of terms) expect(t.test(rule.template), rule.id).toBe(false);
  });

  it('changing policy.wording.baseline_term changes every message that uses it', () => {
    const d = freshData();
    d.policy.wording.baseline_term = 'recent average';
    const users = d.rules.filter((r) => Object.values(r.slots).some((s) => s.metric === 'policy.wording.baseline_term')).map((r) => r.id);
    expect(users.sort()).toEqual(['I-02', 'I-03', 'I-06']);
    const seen = new Set<string>();
    for (const pid of EXISTING) for (const now of ['2026-11-29T10:15', '2026-11-29T14:30']) {
      for (const m of session(pid, 'production', now, d).evaluate().messages) {
        if (!users.includes(m.ruleId)) continue;
        expect(m.text).toContain('recent average');
        expect(m.text).not.toContain(` ${data.policy.wording.baseline_term} `);
        seen.add(m.ruleId);
      }
    }
    expect([...seen].sort()).toEqual(users.sort());
  });
});
