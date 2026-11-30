# 01 Overview

Ask Essie drives **notifications, insights and conversation** from the data Essara already collects. This folder holds everything needed to build a **working simulation** of it, so the client, the clinical reviewer and engineering can see the logic and test the guardrails before anything is built for real.

Everything here is **simulated**. No real users, no real data, no real APIs.

## How it works

```mermaid
flowchart LR
  subgraph Inputs
    V["Vitals"]
    D["Derived metrics"]
    M["Motor scores (GLNT), display only"]
    H["Health record"]
    U["User input"]
    T["Time"]
    R["Ring status, battery"]
  end
  Inputs --> RUN["Essie run: every 15 minutes and on events"]
  RUN --> S1["1 Check the data is fresh"]
  S1 --> S2["2 Compare with own baseline"]
  S2 --> S3["3 Apply the insight rules"]
  S3 --> S4["4 Rank, cap, quiet hours"]
  S4 --> S5["5 Phrase from a template"]
  S5 --> S6["6 Guardrail and regulatory check"]
  S6 --> S7["7 Send and log"]
  S7 --> O1["Insight: predefined graph + short summary"]
  S7 --> O2["Notification: push text"]
  S7 --> O3["Conversation context: what was noticed, suggested, sources"]
```

1. **Check freshness.** Skip any rule whose data is stale or missing. A late ring sync must never produce a false "you did nothing today".
2. **Compare with the user's own baseline.** Never a population average. A new user has no baseline yet.
3. **Apply the insight rules.** Fixed rules decide whether an insight exists. The model does not decide this.
4. **Rank and cap.** Priority order, daily cap, quiet hours, the user's contact level.
5. **Phrase.** The model (or, in the first pass, a plain template) fills a predefined template with the rule's facts. It cannot add facts or sources.
6. **Check.** Guardrail and regulatory checks. Anything that fails is dropped and logged.
7. **Send and log.** Store rule id, rule version, inputs, text, tag, guardrail result and the user's response.

## The three outputs

| Output | What it is | Rule |
| --- | --- | --- |
| Insight | A predefined graph with a short plain-language summary | Template only; wording filled in |
| Notification | Push text sent from the cloud, even when the app is closed | One observation or one suggested next step, within the daily cap |
| Conversation context | What was noticed, what was suggested, and the sources | Same facts as the insight, with sources attached |

## Cadence

The 15-minute run is a **sweep**. Event triggers (ring sync, reminder due, activity ended, user reply) run immediately. Ring data and motor scores arrive late, so a faster sweep alone cannot react faster than the data.

## What the prototype must prove

1. The logic is traceable: every message can be explained by its inputs and rule.
2. A new user and an existing user are treated differently, and the staging is visible.
3. The caps, cool-downs and quiet hours work.
4. The guardrails and the regulatory layer actually block what they should, and only wellness-tagged rules reach the production track.
5. Motor scores are charted, never used as a trigger or target.
