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

Everything below is **simulated**. No real users, data, APIs, keys or network calls at runtime. Every screen is labelled "Simulated".

## Run it

```
npm install
npm test            # 112 Vitest tests, T-01 to T-15 plus loader checks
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
ui/       Vite + React explorer (phone view, Insights, panels)
tests/    m1 to m7 test files, mapped to T-01 to T-15
```

## How to demo it (about 10 minutes)

1. `npm run dev`, open the page. Persona: **Existing user: ring, motor scores and health record** (George). Track: **Production**.
2. Scenario **Early morning: ring has not synced** (07:30). Home shows the ring prompt (I-01) and the 07:30 reminder (I-05). Open **Held back and blocked**: I-02 and I-06 are held back as `stale_data`, because last night's sleep has not synced. That is the "late sync never reads as no data" rule.
3. Scenario **Late morning: ring synced, short night** (10:15). I-02 (sleep) and I-06 (resting heart rate) appear. Press **Why?** on one: rule id, version, tag, approval, conditions with actual values, inputs with their as-of times, template, sources. "Show audit record" gives the full JSON.
4. Press **+15 min** or **Play**. Watch the cool-downs and the daily cap in **Held back and blocked** and **Sweep trace**.
5. **Insights** tab: steps by hour against the typical amount, sleep, resting heart rate with the typical range, and the Kinesia U hourly bars (dropdown per symptom, tap a bar for the number, one caption line). Motor charts appear only for George and Linda.
6. Switch persona to **Tom** (quiet company), scenario **Afternoon**: no nudges, all held back by `cap`; reminders and ring prompts still arrive.
7. Switch to the **Demo** track (purple banner). I-08, the dose-timing pattern sentence, appears for George only. Switch back to Production: it is gone (`track`).
8. **Rule registry**: un-approve I-03 and see it held back as `not_approved`.
9. **Guardrail tester**: the 23 preloaded cases, all matching. Type your own draft. **Safety reply tester**: the six alarming inputs.
10. New users: **day 0** (only setup prompts; S-01 at 20:30, 12 hours after signup), **day 3** (graduation `none`), **day 14** (graduation `provisional`, 13 worn days, 11 nights).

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
| "medication" source (I-08) | Read as a dose schedule confirmed from the health record. Typed-in medication still enables reminders. This is why I-08 shows for George and not for Linda (T-08). |
| Approvals scope | An approval scoped "demo track only" does not approve the rule in production. |
| Demo-only wording | In the demo track only, a `demo_only` rule's match in `motor_interpretation` is recorded as `waived_demo_only` instead of blocking, so I-08 can be shown. All other categories still block, and production always blocks. |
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
