// Loads the JSON in data/ (bundled at build time; no network at runtime) and validates it.
import policy from '../data/policy.json';
import rulesFile from '../data/rules.json';
import approvalsFile from '../data/approvals.json';
import blockedPatterns from '../data/guardrails/blocked_patterns.json';
import alarming from '../data/guardrails/alarming_inputs.json';
import guardrailCases from '../data/guardrails/guardrail_cases.json';
import personaIndex from '../data/personas/_index.json';
import p1 from '../data/personas/new_user_day0.json';
import p2 from '../data/personas/new_user_day3.json';
import p3 from '../data/personas/new_user_day14.json';
import p4 from '../data/personas/existing_ring_only.json';
import p5 from '../data/personas/existing_ring_motor.json';
import p6 from '../data/personas/existing_ring_record.json';
import p7 from '../data/personas/existing_all_sources.json';
import type { DataBundle, Persona } from './types';
import { validateBundle } from './validate';

const personaList = [p1, p2, p3, p4, p5, p6, p7] as unknown as Persona[];

/** A fresh deep copy of the data bundle, so a session or test can change it without side effects. */
export function loadData(): DataBundle {
  const bundle: DataBundle = structuredClone({
    policy: policy as unknown as DataBundle['policy'],
    rules: rulesFile.rules as unknown as DataBundle['rules'],
    approvals: approvalsFile.approvals as DataBundle['approvals'],
    blockedPatterns: blockedPatterns as DataBundle['blockedPatterns'],
    alarming: alarming as DataBundle['alarming'],
    guardrailCases: guardrailCases.cases as DataBundle['guardrailCases'],
    personas: Object.fromEntries(personaList.map((p) => [p.id, p])),
    personaIndex: personaIndex.personas.map((p) => ({ id: p.id, label: p.label })),
  });
  validateBundle(bundle);
  return bundle;
}
