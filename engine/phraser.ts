// Rules decide, templates phrase. A Phraser only fills a rule's fixed template with the rule's facts.
// A language-model phraser can be added later behind this same interface and the same guardrail checker.
import type { GraduationLevel, Rule } from './types';

export interface PhraseInput {
  rule: Rule;
  slotValues: Record<string, unknown>;
  graduationLevel: GraduationLevel;
}
export type PhraseOutput = { ok: true; text: string } | { ok: false; missing: string[] };

export interface Phraser {
  readonly name: string;
  phrase(input: PhraseInput): PhraseOutput;
}

export function formatValue(value: unknown, format: string): string {
  switch (format) {
    case 'int': return String(Math.round(value as number));
    case 'int_round_10': return (Math.round((value as number) / 10) * 10).toLocaleString('en-US');
    case 'h_m': {
      const total = Math.round(value as number);
      const h = Math.floor(total / 60), m = total % 60;
      return m ? `${h}h ${m}m` : `${h}h`;
    }
    case 'text': return String(value);
    default: throw new Error(`Unknown slot format: ${format}`);
  }
}

export class TemplatePhraser implements Phraser {
  readonly name = 'TemplatePhraser';
  phrase({ rule, slotValues }: PhraseInput): PhraseOutput {
    const missing = Object.keys(rule.slots).filter((k) => slotValues[k] === null || slotValues[k] === undefined);
    if (missing.length) return { ok: false, missing };
    // TODO(needs copy): policy asks for softer wording at the provisional stage ("so far this week"),
    // but no provisional template text exists in data/rules.json. Messages are flagged
    // `wordingVariant: 'provisional'` and keep the approved template until that copy is supplied.
    const text = rule.template.replace(/\{(\w+)\}/g, (_, k: string) => formatValue(slotValues[k], rule.slots[k].format));
    return { ok: true, text };
  }
}
