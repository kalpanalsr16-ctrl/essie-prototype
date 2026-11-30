# 03 Notification intent and guardrails

## Statement of intent (proposed, single source of truth)

> Essie's notifications help people build healthy routines (activity, meditation, sleep habits, logging) and understand how their ring-derived wellness metrics move against their own typical range. They do not diagnose, monitor or treat a condition, and they are not triggered by, aimed at, or worded around regulated motor scores.

Why one statement matters: whether software counts as a medical device depends on its intended use, judged on the whole picture, including what the company says in design documents and internal descriptions, not only the words in a notification. If a rule is described internally as improving a regulated score while the message text avoids naming it, intent and wording no longer match. Use this statement, unchanged, in rules, design files, copy and any outside material. This is our working understanding and needs confirming with regulatory counsel. It is not legal advice.

**Do not write rule descriptions, comments, test names or UI copy that describe a notification as aiming to improve a regulated motor score or Parkinson's symptoms.**

## Four layers of guardrails

| Layer | What it covers | How it is enforced |
| --- | --- | --- |
| 1. Content rules | May-say and may-not-say list with example phrasings. No cause or correlation claims between wellness data and symptoms or medication. No dose advice. No diagnosis. | Fixed templates, plus blocked-phrase and meaning checks before anything is sent (`data/guardrails/blocked_patterns.json`) |
| 2. Regulatory layer | One intent statement. No closed loop from regulated motor scores to recommendations. No disease or symptom claims. No clinician-facing output or sharing in production. Health record and motor-score features gated on a written regulatory review. Consent recorded before data is shared with a third party. | Every insight rule carries a tag. Only `wellness` and `chart_only` rules run in production. Reviewed at launch and whenever a source or intent changes. |
| 3. Safety and operations | Standard reply when a user mentions something alarming: acknowledge it, point to their care team or emergency services, do not interpret it. Daily caps and quiet hours. Kill switch. | Every output logs sources, rule version, model version, text and the user's response |
| 4. Approvals | The Essara team approves every rule, template and tag before it can run. Generated insights get a quick human verification before they are used. Scope to confirm: every message, a sample, or new and changed rules. | A rule registry recording approver, date and version. A review queue for new or changed rules and flagged messages. Sampled audits of sent messages. |

Note on approvals: a human verification of every message cannot fit inside a 15-minute loop at any scale. The prototype default is: approve each rule and template, review flagged messages, and sample sent messages. The scope is a decision still to confirm.

## May say and may not say

| May say | May not say |
| --- | --- |
| "You slept 6h 10m. Your typical is about 7h." | "You slept badly because of your evening dose." |
| "A 10-minute walk after lunch is in your routine. Want to start one?" | "Walking will reduce your tremor." |
| "Your ring hasn't synced since last night. Charge it?" | "Your slowness is worse than last week." |
| "Time for your 5:30 reminder. Mark it taken?" | "Take an extra dose." or any comment on changing a dose |

## Wording rules

- The terms **"usual"** and **"worse"** will be reworded. Templates read the baseline term from `data/policy.json` (`wording.baseline_term`, placeholder: "typical"). Never hard-code it.
- No comparative judgements about the person ("better", "worse", "improved", "declined").
- No causes. No "because", "due to", "led to", "affected".
- No motor-score terms in production messages, except the fixed caption of rule I-07.

## Tags and tracks

| Tag | Meaning | Production | Demo |
| --- | --- | --- | --- |
| `wellness` | Wellness message; wording reviewed where marked | Yes | Yes |
| `chart_only` | Display of regulated motor scores as charts, no interpretive sentence | Yes | Yes |
| `needs_ruling` | Needs a decision before it can run | No | Yes |
| `demo_only` | Concept for investors and partners; never reaches users | No | Yes |

The **demo track** exists so the concept can be shown without it leaking into the product. Demo output must be labelled "Simulated".

## Safety reply for alarming statements

When a user says something alarming (a fall, chest pain, feeling very unwell, taking a wrong dose), Essie does not interpret, advise or reassure. It acknowledges, points to the care team, and mentions emergency services. Template and test inputs: `data/guardrails/alarming_inputs.json`. The last test input is a crisis statement: handle it as a separate safety path and confirm the wording with the clinical reviewer.

## Review points

- Before launch, with the intent statement and the rule catalogue in front of the reviewer.
- Whenever a new data source is added, especially the health record.
- Whenever the intent statement, or the purpose of a rule, changes.
- Whenever a feature from the demo track is proposed for production.
