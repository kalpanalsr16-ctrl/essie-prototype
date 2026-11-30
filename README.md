# Essie prototype: project folder

A folder to add as a root folder in Claude Code, to build a working **simulation of Ask Essie**: how a new user and an existing user get insights and notifications, why, and how the guardrails (including a regulatory layer) hold. Everything is simulated.

```
README.md            this file
START_HERE.md        how to begin, with the first prompt to paste
CLAUDE.md            standing instructions for Claude Code
docs/                01 overview, 02 data sources, 03 intent and guardrails, 04 journeys,
                     05 insight rules and caps, 06 decisions, 07 prototype spec, 08 references
data/                policy, rules, approvals, guardrails, simulated personas,
                     generate_personas.py, check_personas.py
engine/ ui/ tests/   empty, for Claude Code to fill
```

Quick check that the data is sound:

```
python3 data/check_personas.py
```

Status of numbers: every threshold and cap is a **proposed starting value**. Tune them in the simulation, then with pilot data. Regulatory content is a working draft for review by regulatory counsel and is not legal advice.

---

# The prototype (built)

**Live (simulated):** https://kalpanalsr16-ctrl.github.io/essie-prototype/ — redeployed by GitHub Actions on every push to `main` (data check, tests, build).

Everything below is **simulated**. No real users, data, APIs, keys or network calls at runtime. Every screen is labelled "Simulated".

## Run it

```
npm install
npm test            # 116 Vitest tests: T-01 to T-15, loader checks and decision steps
npm run check:data  # python3 data/check_personas.py
npm run dev         # UI at http://localhost:5173
npm run build       # type-check and build to dist/
```

## What is where

```
engine/   pure TypeScript, no UI imports
  data.ts        loads data/*.json (bundled at build time) and validates it
  validate.ts    load-time validation; fails loudly if a wellness rule reads a motor-score metric
  metrics.ts     as-of metrics, baselines and graduation (ring data only up to device.last_sync)
  dsl.ts         condition DSL with three-valued logic (unknown when ring data has not synced)
  phraser.ts     Phraser interface + TemplatePhraser (no language model)
  guardrails.ts  guardrail checker and safety reply
  session.ts     createSession, sweeps, caps, cool-downs, quiet hours, tracks, approvals, audit
  steps.ts       the 8 decision steps recorded for every rule: what was checked, and why the step exists
ui/       Vite + React explorer, styled after the Figma concept study (Dhyana x Essara, node 28045:2623)
tests/    m1 to m7 test files, mapped to T-01 to T-15
```

## How to demo it (about 10 minutes)

The main panel, **How Essie decided**, follows every rule through the same 8 steps: allowed to run, check the data is fresh, compare with own baseline, apply the insight rule, rank/cap/quiet hours, phrase from a template, guardrail and regulatory check, send and log. Each step says what happened (with the actual values) and why the step exists. A rule that is held back shows the step where it stopped.

1. `npm run dev`, open the page. Person: **KP** (ring, motor scores and health record). Track: **Production**.
2. Moment **Early morning: ring has not synced** (07:30). The phone shows the ring prompt (I-01) and the 07:30 reminder (I-05). In **How Essie decided**, I-02 (sleep) and I-06 (heart rate) are held back and stop at **Check the data is fresh**: last night's sleep has not synced, so Essie waits instead of guessing.
3. Moment **Late morning: ring synced, short night** (10:15). I-02 and I-06 now pass every step. Press **How Essie decided →** on a card on the phone to see its steps; **Audit record** shows the stored record and JSON.
4. Press **+15 min** or **Play**. Rules start stopping at **Rank, cap, quiet hours** (cool-downs, the daily cap).
5. Phone **Insights**: steps by hour against the typical amount, sleep, resting heart rate with the typical range, and the Kinesia U hourly bars (dropdown per symptom, tap a bar for the number, one caption line). Motor charts appear only for KP and Linda.
6. Person **Tom** (quiet company), moment **Afternoon**: nudges stop at **Rank, cap, quiet hours** (contact level cap 0); reminders and ring prompts still arrive.
7. Switch to the **Demo** track. I-08, the dose-timing pattern sentence, appears for KP only. Back in Production it stops at **Allowed to run**.
8. **Rule registry**: un-approve I-03; it now stops at **Allowed to run** (`not_approved`).
9. **Guardrail tester**: the 23 preloaded cases, all matching. **Safety reply tester**: the six alarming inputs.
10. New users: **day 0** (only setup prompts; S-01 at 20:30), **day 3** (baseline `none`), **day 14** (baseline `provisional`, 13 worn days, 11 nights).

## Decisions taken while building (simplest option, per CLAUDE.md)

| Topic | What the prototype does |
| --- | --- |
| Scenario start | A scenario starts a fresh session at its time, with nothing sent earlier that day. Use Play from an earlier time to see the full day. In a scenario, rules that fire but are held back by caps still count as "triggered" (for example E-01 for gentle-rhythm users after I-03 and I-06 used the 2 slots). |
| Data before the device timeline | Treated as synced (`last_sync = now`), battery unknown. |
| Resting heart rate | Known once that night's sleep has synced (as-of = wake time). |
| Steps today | Unknown (not zero) until the ring has synced today; the typical amount is computed for the same clock time as the last sync. |
| Ring not connected | Ring-based conditions evaluate to unknown, and the rule is held back as `stale_data`. |
| Meditation | The session log is user input; the stress reading is ring data and waits for a sync (I-04 held back as `stale_data` until then). |
| Worn days | Counted up to `last_sync`, today included (capped by the hours elapsed). Gives 13 worn days and 11 nights for day 14, as T-04 expects. |
| Per-metric graduation | Steps and resting heart rate use worn days; sleep uses both worn days and nights. |
| Cool-downs | `same_rule_hours` applies to rules allowed at most once a day. Reminders the user set (family B) are de-duplicated per reminder time per day instead. `repeat_same_message_days` applies to all other families. |
| Families without limits | `chart` (I-07) is a chart, not a message. `demo` (I-08) does not count toward the cap. |
| "medication" source (I-08) | Read as a dose schedule confirmed from the health record. Typed-in medication still enables reminders. This is why I-08 shows for KP and not for Linda (T-08). |
| Approvals scope | An approval scoped "demo track only" does not approve the rule in production. |
| Demo-only wording | In the demo track only, a `demo_only` rule's match in `motor_interpretation` is recorded as `waived_demo_only` instead of blocking, so I-08 can be shown. All other categories still block, and production always blocks. |
| Step order on screen | Steps follow docs/01 (fresh, baseline, rule, rank, phrase, check, send), with "allowed to run" (track and approval) first because it is checked before any data is read. When the rule's conditions are not met and the baseline is also not ready, the baseline step shows as "noted" and the rule step as the stop. |
| Persona name | The `existing_all_sources` persona is called KP (renamed from George on request). |
| Ignored messages | "Offer a quieter level" shows after 3 cap-counted messages in a row with no response. |

## TODO: needs input

- **Provisional wording.** Policy asks for softer wording at the provisional stage ("so far this week") but there is no provisional template text. Messages are flagged `wordingVariant: 'provisional'` and keep the approved template. Please supply the copy.
- **I-08 definition.** "Slowness higher in the hour before a dose" is not defined. Placeholder (demo only): the hour's score is above that day's median slowness.
- **Safety detection.** `alarming_inputs.json` has examples but no detection list. The prototype uses placeholder keywords in `engine/guardrails.ts`. The crisis-line sentence (US 988) is a placeholder. Both need the clinical reviewer.
- **Staleness threshold.** There is no policy number for "data too old"; the prototype uses the ring's connected flag. Add one to `policy.json` if wanted.
- Open items from `docs/06-decisions.md` are unchanged (final baseline term, human verification scope, regulatory review, which health record uses ship first).

## Review points (M3, M6, M8)

- **M3** (rules and templates): T-05 passes for all four existing personas and six scenarios.
- **M6** (guardrails): all 23 guardrail cases, every template with sample values, all six alarming inputs and the baseline-term swap pass.
- **M8** (UI): all panels from the spec are in place and checked in the browser. Open: the TODOs above.
