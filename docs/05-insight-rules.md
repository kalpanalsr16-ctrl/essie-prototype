# 05 Insight rules, thresholds and caps

Insights come from **rules**, not from the model deciding freely. A rule defines the logic. The model (or a plain template in the first pass) only writes the words inside a fixed template. The same facts always produce the same kind of message and every message can be traced.

The starter catalogue is `data/rules.json`. Thresholds in it are **proposed starting values**.

## Anatomy of a rule

| Field | Meaning |
| --- | --- |
| `id`, `version` | Stable id and a version that changes whenever anything else changes |
| `family` | A ring/device, B routines, C activity nudges, D vitals awareness, E reflection/recap, S setup |
| `kind` | `message`, `chart` or `setup_prompt` |
| `tag` | `wellness`, `chart_only`, `needs_ruling`, `demo_only` |
| `wording_review` | True where the wording is still being reviewed |
| `requires` | Minimum graduation level, sources, and setup state |
| `conditions` | Trigger, written in the small DSL below |
| `template`, `slots` | The sentence with `{slots}`, and how each slot is computed and formatted |
| `never_say` | What this rule must never say (also used by tests) |
| `sources_shown` | The source labels shown under the insight |
| `cap`, `stops_when` | Per-rule caps and the condition that ends it |

### Condition DSL

```json
{ "all": [ {"metric": "steps_so_far_today", "op": "<=", "value": {"ref": "baseline_steps_by_now_median", "mul": 0.6}} ] }
```
- Combine with `all` or `any` (nestable).
- Leaf: `metric`, `op` (`== != > >= < <= between`), `value` (number, boolean, string, `[lo, hi]`, or `{ref, mul?, add?}` pointing to another metric).

### Metrics the engine must implement (as of the simulated `now`)

| Group | Metrics |
| --- | --- |
| Clock | `hour_of_day`, `weekday`, `days_since_signup`, `hours_since_signup` |
| Device | `ring_paired`, `hours_since_last_sync`, `battery_pct`, `first_sync_done` |
| Sleep | `sleep_data_last_night`, `sleep_min_last_night`, `baseline_sleep_min_median`, `avg_sleep_min_7d` |
| Steps | `steps_so_far_today` (interpolate within the hour, only up to `last_sync`), `baseline_steps_by_now_median` |
| Vitals | `resting_hr_today`, `baseline_resting_hr_p10`, `baseline_resting_hr_p90` |
| Meditation | `meditation_sessions_total`, `meditation_completed_minutes_ago`, `last_meditation.*`, `meditation_min_7d` |
| User input | `dose_due_now`, `dose_due_time`, `dose_marked_taken`, `medication_count`, `medication_declined`, `activity_ended_minutes_ago`, `last_activity.*`, `walk_count_7d` |
| Setup | `vitals_page_opened`, `motion_scoring_matched` |
| Demo only | `slowness_high_before_dose_days_ratio`, `flagged_dose_time`, `flagged_days`, `window_days` |
| Policy | `policy.wording.baseline_term` |

Baseline metrics use the rolling window and statistics in `data/policy.json`, computed from data visible before today.

## Starter catalogue

| ID | Insight | Inputs | Tag |
| --- | --- | --- | --- |
| S-01 | Connect your ring | Account, ring status | wellness |
| S-02 | Wear it tonight | Ring status, sleep | wellness |
| S-04 | Take a look at your vitals | Ring status, setup | wellness |
| S-05 | Add your medication | Setup | wellness |
| S-06 | Try a first meditation | Setup, meditation | wellness |
| I-01 | Ring has not synced | Ring status, time | wellness |
| I-02 | Sleep below the typical range, wind-down suggested | Sleep, baseline | wellness, wording reviewed |
| I-03 | Steps behind the typical amount, short walk suggested | Steps, time, baseline | wellness, wording reviewed |
| I-04 | Meditation done: stress before and after, described only | Stress, mindfulness time | wellness (HRV and stress acceptance by regulators still open) |
| I-05 | Routine reminder at the user's set time | User input, time | wellness |
| I-06 | A vital outside the typical range | Vitals, baseline | wellness, wording reviewed |
| I-07 | Motor scores charted by hour, chart only | Motor scores | chart_only |
| I-08 | A sentence linking motor scores to dose timing | Motor scores, dose log | demo_only |
| E-01 | How did the activity feel | Activity log | wellness |
| E-02 | Weekly recap | Activity, sleep, meditation | wellness |

## Graduation thresholds: how to choose them

A graduation threshold is the point at which Essie trusts a user's baseline enough to compare against it. Too early and normal variation gets flagged ("sleep below typical" after two short nights). Too late and the user gets nothing personal while deciding whether the app is worth keeping (earlier research: over half of users stop manual logging within five days). So use stages, not one date (see `04-journeys.md`).

How to pick the numbers: in the prototype, simulate users at 5, 7 and 14 days, count false "below typical" messages and the time to the first useful insight, then check against pilot data.

## Daily caps: how to choose them

A cap limits how many messages Essie **starts** per day. People who get too many switch notifications off at the phone level, which cannot be undone. Starting values (in `data/policy.json`):

| Contact level | Cap on Essie-started messages |
| --- | --- |
| Quiet company | 0 (only reminders the user set, plus ring and charge prompts) |
| A gentle rhythm | 2 a day (one check-in at the chosen time, one nudge) |
| A little more guidance | 3 a day |

- Reminders the user set do not count toward the cap.
- Cool-down: the same message is not repeated within a few days.
- Pause a message for a week after two dismissals.
- After three ignored messages in a row, offer a quieter level.
- Start low; raise only if reply and open rates hold. Evaluate caps on **sending**, not on evaluating, so the 15-minute loop still runs.
