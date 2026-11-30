# data/

Everything here is **simulated**. Nothing is real patient or user data.

| Path | What it is |
| --- | --- |
| `policy.json` | Cadence, graduation, contact levels and caps, family limits, priority, cool-downs, quiet hours, tracks, approvals, wording. All numbers are proposed starting values. |
| `rules.json` | Starter rule catalogue (setup prompts, insights, chart, demo rule). See `docs/05-insight-rules.md` for the DSL and the metrics to implement. |
| `approvals.json` | Seed registry of approved rule ids and versions. The engine must refuse unapproved rules. |
| `guardrails/blocked_patterns.json` | Starter patterns for the guardrail checker, by category, plus the motor-terms rule for production. |
| `guardrails/guardrail_cases.json` | 23 expected pass or block results. The checker must match all of them. |
| `guardrails/alarming_inputs.json` | User statements that must get the safety reply, and the reply template. |
| `personas/*.json` | Seven simulated personas (see below). `_index.json` lists them. |
| `generate_personas.py` | Deterministic generator for the persona files. Re-run to regenerate. |
| `check_personas.py` | Sanity check that the persona data can trigger the starter rules. Not the engine. |

## Personas

| id | Who | Days | Default now |
| --- | --- | --- | --- |
| `new_user_day0` | Signed up, nothing connected | 0 | 2026-11-02T09:00 |
| `new_user_day3` | Ring paired, baseline not ready | 3 | 2026-11-04T19:30 |
| `new_user_day14` | Provisional baseline | 14 | 2026-11-15T19:30 |
| `existing_ring_only` | Wellness member, no medication | 28 | 2026-11-29T14:30 |
| `existing_ring_motor` | Ring and motor scores, medication typed in, more-guidance contact level | 28 | 2026-11-29T14:30 |
| `existing_ring_record` | Ring and health record, quiet-company contact level | 28 | 2026-11-29T14:30 |
| `existing_all_sources` | Ring, motor scores and health record, gentle rhythm | 28 | 2026-11-29T14:30 |

## Persona file shape

```
simulated, id, label, description
profile            age, weight_kg, height_cm, sex, region, locale, timezone
account_created
consents           terms, privacy, share_with_motion_scoring_partner, notifications_permission, bluetooth, microphone, health_record_authorised
preferences        contact_level (quiet_company | gentle_rhythm | more_guidance), voice, check_in_time, quiet_hours
setup              ring{paired, model, firmware, paired_at}, motion_scoring{status}, health_record{connected, last_refresh}, vitals_page_opened, medication_declined
medication[]       name, release, strength, form, dose_times[], source
health_record      simulated record (null if not connected)
history_days[]     one entry per day (see below)
device_timeline[]  every 30 min over the last two days: at, battery_pct, connected, last_sync
default_now, scenarios[]   id, label, now
```

`history_days[]` entry: `day, date, weekday, ring_worn_hours, sleep{in_bed_min, sleep_min, quality_pct, bedtime, wake}, vitals{resting_hr, hrv_ms, spo2_pct, temp_delta_c}, steps_by_hour[24], derived{calories, distance_km, vo2max, mindfulness_min}, meditation[], activities[], meals[], medication_log[], mood, motor_scores{tremor[24], slowness[24], dyskinesia[24]}`.

Conventions:
- Dates start on 2026-11-02 (Monday). The last day of existing personas, 2026-11-29, is a Sunday.
- A day's `sleep` belongs to the date the person woke up.
- Ring-derived data is visible only up to `device.last_sync` at the simulated time. Existing personas have a ring outage on the last day from 01:30 to 09:45, so last night's sleep and the early-morning data only appear after the ring syncs again.
- Motor scores: scale 0 to 4, hourly, 07:00 to 21:00, `null` otherwise. Only present for personas with matched motion scoring.
- `medication_log[].taken` is `null` for a missed dose. The engine must only reveal `taken` times up to `now`.

## Regenerate and check

```
python3 data/generate_personas.py
python3 data/check_personas.py
```
