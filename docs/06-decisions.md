# 06 Decisions and open questions

## Decided

| Topic | Decision |
| --- | --- |
| Vitals awareness (family D) | Allowed in production. Wording to be reviewed: terms such as "usual" and "worse" will be reworded. |
| Motor scores in production | Charts only, as in the design: per-symptom screens (tremor, slowness, dyskinesia, all), hourly bar charts, a metric dropdown, tap a bar for the exact number, one instruction line. No interpretive sentence. Never a trigger or target for messages. |
| Approvals | The Essara team approves rules and templates. Generated insights get a quick human verification. |
| Health record | A production feature, not demo-only. |
| Markets | US: every feature is available, including Parkinson's. India: wellness only. India is deferred. |
| Onboarding data | Collects age, weight and height. |

## Open

| Question | Notes |
| --- | --- |
| What else does onboarding collect: date of birth (used for GLNT matching), region, language? | |
| Graduation thresholds and daily caps | Proposed values in `data/policy.json`; tune with the simulation. |
| Who gives the regulatory review, with what scope and by when? | An internal approval is a good control but is not a regulatory review. Written review is a release gate for the health record and motor-score features in the US. |
| Scope of human verification | Every message, a sample, or new and changed rules only. |
| Which uses of the health record ship first? | Calibrate, prefill and guard are lower risk. Explain and share (visit notes to a clinician, schedule-change messages) stay on the demo track until decided. |
| The replacement for "usual" | Placeholder: "typical". Alternatives: "recent average", "your last 7 days". |
| Users whose GLNT record is added later, or who use a different email in each system | Options: identity map so emails can differ; ask at activation if the clinic email is the same; retry the lookup on a schedule or by webhook and ask the user before linking; route date-of-birth or name mismatches to support, never auto-link. |
