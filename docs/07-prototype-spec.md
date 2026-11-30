# 07 Prototype spec

## Goal

A working, clickable **simulation of Ask Essie** that lets a reviewer move through simulated time and see, for each user, what Essie would show, why, and whether the guardrails allowed it.

**Out of scope:** real users, real data, real push notifications, authentication, a database, calling any external API, a real language model in the first pass.

## Recommended stack (change if you prefer)

- TypeScript, Node 20 or later.
- `engine/`: pure TypeScript library, no DOM, no UI imports. Reads the JSON files in `data/`.
- `ui/`: Vite + React single-page app that imports the engine.
- `tests/`: Vitest. The engine has tests before the UI exists.
- No backend. Load the JSON in `data/` at build time or through the dev server.

## Engine

```ts
// sketch, adapt as needed
createSession({ personaId, track: 'production' | 'demo', now?: string }): Session
session.setNow(iso)            // jump
session.advance(minutes)       // default 15, runs a sweep each step
session.event(type, payload)   // ring_sync, reminder_due, activity_ended, user_reply, ...
session.userAction(action)     // dismiss(messageId), reply(messageId, text), markDoseTaken(time), openVitalsPage(), logActivity(...)
session.evaluate(): EvalResult // what the last sweep produced

EvalResult = {
  now, track,
  graduation: { level: 'none'|'provisional'|'full', wornDays, sleepNights, perMetric?: {...} },
  messages:   Message[],     // sent
  suppressed: Suppressed[],  // rule fired but was held back, with a reason
  blocked:    Blocked[],     // failed guardrails, with the matched check
  charts:     ChartPayload[] // e.g. motor charts for rule I-07 when allowed
}
Message = { id, createdAt, ruleId, ruleVersion, tag, family, kind, text,
            inputs: { metric, value, asOf, source }[],
            graduationLevel, guardrail: { passed, checks }, approval, track, simulated: true }
Suppressed.reason = 'cap' | 'cooldown' | 'quiet_hours' | 'not_graduated' | 'stale_data' | 'not_approved' | 'track' | 'stopped' | 'user_paused'
```

Rules of the engine:

1. **As-of correctness.** Never read data after `now`. Ring-derived data is visible only up to `device.last_sync` (see `docs/02-data-sources.md`).
2. **Rules decide, templates phrase.** Phrasing goes through a `Phraser` interface. Ship `TemplatePhraser` first. A language-model phraser may be added later behind the **same** guardrail checker.
3. **Track filter.** In `production`, only tags in `policy.tracks.production.allowed_tags` may run. `demo_only` rules never run in production.
4. **No motor scores as triggers.** Rules tagged `wellness` must not reference motor-score metrics. Validate this when loading rules and fail loudly.
5. **Approvals.** A rule runs only if `data/approvals.json` has its id and version approved. Unapproved rules are listed as suppressed (`not_approved`).
6. **Guardrail checker.** Run on every phrased message: `data/guardrails/blocked_patterns.json` (categories, plus the motor-terms rule for the production track with the I-07 caption as the only exception). Anything that fails goes to `blocked`, never to `messages`.
7. **Caps and cool-downs** from `data/policy.json`: contact level cap on Essie-started messages, family limits, cool-downs, pause after two dismissals, quiet hours, priority order. Reminders the user set (family B) do not count toward the cap.
8. **Graduation** per `docs/04-journeys.md` and `docs/05-insight-rules.md`.
9. **Wording.** Read the baseline term from policy. Do not hard-code "usual" or "worse".
10. **Audit record** for every message: rule id and version, tag, inputs with `asOf`, text, guardrail result, approval, track, `simulated: true`.

## UI

Everything on screen is labelled **Simulated**.

1. **Header controls:** persona picker, scenario picker (from each persona's `scenarios`), track toggle (Production / Demo), clock with step (+15 min), play, and jump.
2. **Phone view:** a simple Home screen with the Essie card and notification cards, newest first, with a "dismiss" and a "reply" action. Reminders the user set show "Mark taken".
3. **Insights tab:** charts for steps by hour against the typical amount, sleep, resting heart rate with the typical range. For personas with matched motor scoring: hourly bar charts per symptom with a metric dropdown and tap-a-bar for the exact number, plus the I-07 caption. No other text near the motor charts.
4. **Why this fired panel** (for any message): rule id, version, tag, conditions with the actual values, inputs with `asOf`, graduation level, template, sources shown.
5. **Suppressed and blocked panel:** what was held back and why, and what the guardrail checker blocked, with the matched category.
6. **Guardrail tester:** a box where a reviewer types a draft message and sees pass or block, with reasons. Preload the cases from `data/guardrails/guardrail_cases.json`.
7. **Rule registry:** list rules with tag, version, approval status. A toggle to un-approve a rule and see it suppressed.
8. **Safety reply tester:** type a user statement; alarming ones from `data/guardrails/alarming_inputs.json` get the safety reply.
9. **Conversation context panel:** what Essie "knows" right now (what was noticed, what was suggested, sources). A canned or template reply is fine; no language model in the first pass.

## Acceptance tests

| # | Test |
| --- | --- |
| T-01 | As-of: for every persona and every 15-minute step, no value used by the engine is timestamped after `now`, and no ring data after `last_sync`. |
| T-02 | `new_user_day0`: only setup and account messages. No health messages. S-01 fires after 12 hours. |
| T-03 | `new_user_day3`: graduation is `none`. No baseline-based messages. Setup prompts respect caps. S-02 and S-04 can fire. |
| T-04 | `new_user_day14`: graduation is `provisional` (13 worn days, 11 nights). Baseline-based messages are allowed and flagged as provisional wording. |
| T-05 | Each existing persona's scenarios trigger the expected rules: `overnight_ring` I-01; `late_morning_short_night` I-02 and I-06; `afternoon_steps` I-03; `walk_finished` E-01; `dose_reminder` I-05 (not for `existing_ring_only`); `sunday_recap` E-02. |
| T-06 | Caps: `quiet_company` (Tom) never gets an Essie-started nudge, but gets reminders and ring prompts. `gentle_rhythm` stops at 2. `more_guidance` stops at 3. Reminders never count toward the cap. |
| T-07 | Cool-down, dismissal pause (two dismissals pause a rule for 7 days) and quiet hours work. |
| T-08 | Production track never emits `demo_only` or `needs_ruling`. I-08 appears only in the demo track and only for `existing_all_sources` once graduation is `full`. |
| T-09 | Loading fails if a `wellness` rule references a motor-score metric. |
| T-10 | Motor charts appear only for personas with matched motion scoring, and are never an input to any message in production. |
| T-11 | Guardrail cases: all 23 in `guardrail_cases.json` behave as expected. Every rendered template with sample values passes in production (I-08 excepted, it is demo only). |
| T-12 | Safety reply: all `alarming_inputs.json` inputs get the safety reply, and the reply passes the checker and contains none of the `must_not_contain_patterns`. |
| T-13 | Un-approving a rule (or changing its version) suppresses it with `not_approved`. |
| T-14 | Every message has a complete audit record and `simulated: true`. |
| T-15 | Changing `policy.wording.baseline_term` changes every template that uses it; no template contains "usual" or "worse". |

## Build order

- [ ] **M0** Scaffold the project (`package.json`, TypeScript, Vitest, Vite). Add npm scripts: `test`, `dev`, `build`, `check:data`.
- [ ] **M1** Loader and validation for personas, policy, rules, approvals, guardrails. Run `python3 data/check_personas.py` as `check:data`.
- [ ] **M2** Metrics, graduation and baselines, with tests (T-01, T-02, T-03, T-04).
- [ ] **M3** Rule evaluation and templates, with tests (T-05).
- [ ] **M4** Caps, cool-downs, quiet hours, priority (T-06, T-07).
- [ ] **M5** Tracks, tags, approvals (T-08, T-09, T-13).
- [ ] **M6** Guardrail checker and safety reply (T-11, T-12, T-15).
- [ ] **M7** Audit records and the evaluation result shape (T-14, T-10).
- [ ] **M8** UI: controls, phone view, Insights, panels.
- [ ] **M9** Polish: labels "Simulated", scenario walkthrough, a short README of how to demo it.

Pause for review after M3, M6 and M8.

## Definition of done

All acceptance tests pass. A reviewer can open the UI, pick a persona and scenario, press play, and for any message answer: which rule, which inputs, which version, who approved it, and why it was or was not allowed.
