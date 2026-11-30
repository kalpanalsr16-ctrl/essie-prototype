# 02 Data sources

Essie reads seven inputs. An eighth source, account and profile data, sits behind them and sets eligibility and consent.

| Source | What it contains | Comes from | Notes and caveats |
| --- | --- | --- | --- |
| Vitals | Heart rate, blood oxygen, HRV, temperature, steps, in-bed duration, time spent meditating | The ring | Arrive when the ring syncs to the phone. A ring that disconnects overnight leaves gaps, for example missing sleep data. |
| Derived metrics | Sleep time, sleep quality, calories, distance, VO2 max, mindfulness time, stress | Worked out from ring data | Calories, distance and VO2 max depend on height, weight and age, which onboarding collects. Stress is the change before and after a meditation session, not continuous. |
| User input | Medications, medication taken time, meal timing, meal composition, kinds of activity, meditation types done; also mood, energy, journal entries and voice logs | The user, in the app | Medication entry holds name, release type, strength and an optional form. Manual logging drops off quickly, so voice logging and Essie prompts matter. |
| Regulated motor scores | Tremor, slowness, dyskinesia (scale 0 to 4) | Kinesia U, scored by GLNT from the ring's accelerometer data | Return in two-minute and hourly form, typically within seconds to a few minutes, longer at the top of the hour. Needs patient matching and consent. **Displayed only, as hourly charts per symptom.** |
| Health record | Conditions, prescriptions and dose schedule, allergies, lab results, clinic vitals, visits and notes, procedures, care plan | Hospital systems through a patient-authorised connection such as MyChart | Read-only, refreshed when the hospital allows, every fact keeps its source and date. **In production.** Which of its uses ship first is to confirm. |
| Time | Clock, time zone, chosen check-in time, quiet hours | Phone and preferences | Drives timing and caps. |
| Ring and device status | Connected or not, battery, last sync, firmware, phone type | Ring and app | Source of operational prompts such as "charge your ring". |
| Account and profile | Email, name, date of birth, region, consents, preferences, age, weight, height | Signup and settings | Email, name and date of birth are also what GLNT uses to match the patient. Date of birth, region and language: to confirm whether onboarding collects them. |

## What each group of data is for

| Group | Examples | Question it helps answer | Role in notifications |
| --- | --- | --- | --- |
| Vitals | Heart rate, blood oxygen, HRV, steps | Is my overall wellness moving against my typical? | Context and awareness against the user's own baseline |
| Derived metrics | Sleep, calories, VO2 max, stress | Should I do a little more or less of some activity? | The main thing nudges point to |
| User input | Medications, meals, activity, meditation | What do I do at what times? | The main lever: routines, reminders and logging |
| Regulated motor scores | Tremor, slowness, dyskinesia | Are my Parkinson's symptoms changing? | Shown as measured. **Not a trigger or a target.** Essie does not answer this question. Kinesia U and the user's clinician do. |

## Data availability rule (important for the engine)

- **Ring-derived data** (steps, sleep, vitals, motor scores) is visible only up to `device.last_sync` at the simulated time. Use `device_timeline` in each persona file. For days before the timeline starts, assume everything is synced.
- **User-logged data** (activities, meals, medication taken, mood) is visible up to `now`.
- Steps accrue evenly within an hour.
- A sleep record belongs to the date the person woke up and is visible once `last_sync` is later than the wake time.

## Terminology

Use **"regulated motor scores"** in documents, code and copy. Never "FDA vitals". The label itself must not suggest the product is built around a regulated outcome.
