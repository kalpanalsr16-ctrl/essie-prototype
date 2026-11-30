# Essie prototype: instructions for Claude Code

You are building a **working simulation of Ask Essie**: a rule-driven engine that decides which insights and notifications a user would get, plus a small UI to explore it. Read `docs/` in order before writing code. The spec is `docs/07-prototype-spec.md`.

## Ground rules

1. **Everything is simulated.** Label every screen "Simulated". Never connect to real users, real health data or external APIs. No API keys. No network calls at runtime.
2. **Rules decide, templates phrase.** First pass: no language model at all, only templates from `data/rules.json`. Put phrasing behind a `Phraser` interface so a model can be added later behind the same guardrail checker.
3. **Do not invent data, rules or numbers.** Use `data/` as given. If something is missing, add a clearly marked TODO and ask. All thresholds are proposed values and live in `data/policy.json` and `data/rules.json`, never hard-coded.
4. **Tracks.** In `production`, only rules tagged `wellness` or `chart_only` may run. `demo_only` and `needs_ruling` rules run only in `demo`.
5. **Motor scores are display only.** They are charted. They are never an input to a production message, trigger or target. Validate at load time that no `wellness` rule references a motor-score metric, and fail loudly.
6. **Approvals.** A rule runs only if its id and version are approved in `data/approvals.json`.
7. **Guardrail checker** runs on every phrased message (`data/guardrails/`). Failures go to `blocked`, never to `messages`.
8. **As-of correctness.** Never read data after the simulated `now`. Ring data only up to `device.last_sync`.
9. **Wording.** Read the baseline term from `policy.wording.baseline_term`. Never write "usual" or "worse" in code, templates, tests or UI copy. Say "regulated motor scores", never "FDA vitals".
10. **Intent.** Do not write comments, test names, rule descriptions or UI copy that describe notifications as aiming to improve Parkinson's symptoms or regulated motor scores. Use the intent statement in `docs/03-intent-and-guardrails.md` as is.
11. **Audit.** Every message carries rule id, rule version, tag, inputs with `asOf`, text, guardrail result, approval, track and `simulated: true`.

## How to work

- Follow the build order in `docs/07-prototype-spec.md` (M0 to M9). Write tests first for the engine. Run them before moving on.
- Keep the engine a pure TypeScript library with no UI imports.
- Pause for review after M3, M6 and M8, with a short summary of what passes and what is open.
- Keep code small and readable. Prefer plain functions and JSON over frameworks.
- When a decision is genuinely open (see `docs/06-decisions.md`), pick the simplest option, note it in the README, and keep going.

## Folder map

```
docs/       what and why (read first)
data/       policy, rules, approvals, guardrails, personas, generators and checks
engine/     create: pure TypeScript engine
ui/         create: Vite + React app
tests/      create: Vitest tests (T-01 to T-15 in docs/07)
```

## Commands to create (package.json)

`test` (Vitest), `dev` (Vite), `build`, `check:data` (runs `python3 data/check_personas.py`).
