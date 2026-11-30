# 04 Journeys: new user and existing user

Every user is either new or existing. The difference is whether Essie has a baseline for them.

```mermaid
flowchart LR
  A["Layer 1: Setup. Account, consent, preferences"] --> B["Layer 2: Prompts. Connect the ring, check vitals, add medication"]
  B --> C["Layer 3: Baseline forms. Plain explanations, no typical range yet"]
  C -->|"graduation test"| D["Existing user. Insights and nudges against own baseline"]
```

## New user: what they see and what we know

| Stage | What the user sees | What we know | What Essie does |
| --- | --- | --- | --- |
| 1. Sign up and consent | Account creation, terms and privacy policy, consent to share data with the motion-scoring partner, permissions (notifications, Bluetooth, microphone) | Email, name, date of birth, region and language (to confirm), age, weight, height, consents given, phone type | Nothing health-related. Account and permission messages only. |
| 2. Choose how to start | A first choice of module, a short "what would you like help with?" (proposed), contact level, voice on or off, check-in time | Stated goals, contact level, voice preference, check-in time | Sets tone, caps and quiet hours. Honours "quiet company". |
| 3. Connect the ring | Pairing steps, battery, a "collecting data" status | Ring paired, model, firmware, battery, last sync | Setup prompts only. |
| 4. Add medication (optional) | Name, release type, strength, optional form and dose times | Medication list and schedule as typed by the user | Reminders at the user's own times. No commentary. |
| 5. Link motion scoring (optional, US) | "Activate Kinesia U", confirm or change the email | Match result (matched, not found, not prescribed) and consent | Operational messages only. A match added later arrives by webhook (to confirm). |
| 6. Connect health records (optional) | Offered once in onboarding and kept in settings, never nagged on Home | Authorised record data, read-only | Uses the record once connected. Which uses ship first is to confirm. |
| 7. First days | Today's data with plain explanations of each measure | Days of ring data so far and first logs | Descriptive messages only. No comparison with the typical range until a baseline exists. |

**What we do not know about a new user:** their typical ranges, their routines, how they respond to suggestions, and their care plan unless records are connected.

## Graduation (proposed values in `data/policy.json`)

Do not use one date. Use stages, and let each metric graduate on its own (sleep can be ready while meditation is not).

| Stage | When | What Essie may do |
| --- | --- | --- |
| `none` | From day 1 | Ring status, reminders the user set, setup prompts, descriptive messages, goal-based nudges |
| `provisional` | At least 7 days worn and synced (12 or more worn hours counts as a day) and at least 5 nights of sleep | Baseline-based nudges with softer wording ("so far this week") |
| `full` | At least 14 days worn and synced and at least 10 nights of sleep | Normal baseline wording |

Baseline = rolling 28-day window; centre = median; range = 10th to 90th percentile. All values are starting points to tune in the simulation.

## Second layer: setup prompts

| Prompt (rule) | Trigger | Intent | Stops when | Cap |
| --- | --- | --- | --- | --- |
| Connect your ring (S-01) | Account created, no ring paired 12 hours later | Get data flowing | Ring paired | 3 in the first week |
| Wear it tonight (S-02) | Ring paired, no sleep data last night, evening | Sleep data needs the ring worn overnight | A night of sleep data arrives | 1 a day, up to 3 |
| Charge your ring (I-01) | Battery low, or no recent sync | Operational | Ring charged and synced | 1 a day |
| Take a look at your vitals (S-04) | First sync done, Vitals page not opened | Let the user see their own data | Page opened | 1 |
| Add your medication (S-05) | No medication after 2 days | Enable reminders at the user's own times | Added or declined | 2 |
| Try a first meditation (S-06) | First week, none done | Starts mindfulness data and the before-and-after stress change | One session done | 2 |

## Existing user

We know a baseline per metric, routines, how they responded to earlier suggestions, ring and sync history, motor scores where available (charts only) and health record data where connected.

| Family | Example trigger | Example message | Never says | Tag |
| --- | --- | --- | --- | --- |
| A. Ring and device | No recent sync, battery low | "Your ring hasn't synced since last night. Charge it?" | Anything about health | wellness |
| B. Routines the user set | Reminder time reached, not marked taken | "Time for your 5:30 reminder. Mark it taken?" | Any comment on the dose itself | wellness |
| C. Activity and meditation nudges | A derived metric is below the typical amount | "Around now your typical is about 2,800 steps. Today you are at 1,260. A 10-minute walk?" | That the nudge will improve symptoms or any motor score | wellness |
| D. Vitals awareness | A vital outside the typical range | "Your resting heart rate is above your typical range today (77 bpm; range 66 to 72). If you feel unwell, contact your care team." | What it means medically | wellness, wording reviewed |
| E. Reflection and recap | After an activity, end of day or week | "How did your walk feel?" / "This week: 4 walks, 7h 10m average sleep" | Cause and effect between activities and symptoms | wellness |

**Priority order (proposed):** ring and device, setup, routines the user set, activity and meditation nudges, vitals awareness, recaps. Then apply the daily cap, quiet hours and contact level.

## What each setup has

Not every user has every source. The app and the loop stay the same, and a card carries source labels only for data the user actually has. Missing sources are offered in onboarding and kept in settings; they are not pushed on Home.

| Setup | Example persona file | Sources | Notes |
| --- | --- | --- | --- |
| Ring only | `existing_ring_only` | Ring vitals, derived metrics, user input, time | Wellness member |
| Ring and motor scores | `existing_ring_motor` | Adds motor scores (charts only) and typed-in medication | Needs matching and consent |
| Ring and record | `existing_ring_record` | Adds the health record | In production |
| Ring, motor scores and record | `existing_all_sources` | All sources | In production. Pattern sentences (I-08) stay demo-only. |
