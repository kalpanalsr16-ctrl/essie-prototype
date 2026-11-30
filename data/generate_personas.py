#!/usr/bin/env python3
"""
Generates SIMULATED persona files for the Essie prototype.

- Deterministic: the same seed always gives the same files.
- Nothing here is real patient data. Every file carries "simulated": true.
- Run:  python3 data/generate_personas.py
- Output: data/personas/*.json and data/personas/_index.json

Conventions (also described in data/README.md):
- Dates are 2026-11-02 (Monday) onward. Existing personas have 28 days, so the
  last day is 2026-11-29 (a Sunday).
- A day's "sleep" belongs to the date the person woke up.
- Ring-derived data is only visible to Essie up to device.last_sync at the
  simulated time (see device_timeline).
- Motor scores are on a 0 to 4 scale, hourly, 07:00 to 21:00 (null otherwise).
"""
import datetime as dt
import json
import os
import random
import statistics

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "personas")
os.makedirs(OUT, exist_ok=True)

START = dt.date(2026, 11, 2)  # Monday
WAKING_WEIGHTS = {7: .04, 8: .07, 9: .08, 10: .08, 11: .08, 12: .09, 13: .07,
                  14: .08, 15: .08, 16: .09, 17: .08, 18: .07, 19: .05, 20: .03, 21: .01}
MEAL_LUNCH = ["chicken and rice", "lentil soup and bread", "vegetable pasta", "fish and potatoes", "egg salad sandwich"]
MEAL_DINNER = ["vegetable curry", "grilled fish and greens", "pasta and salad", "bean stew", "chicken and vegetables"]
MEAL_BREAKFAST = ["oats and fruit", "toast and egg", "yoghurt and nuts", "porridge"]
MEDITATION_TYPES = ["breathing", "body scan", "guided calm"]


def hm(mins):
    mins %= 1440
    return f"{mins // 60:02d}:{mins % 60:02d}"


def tomin(s):
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def clip(x, lo, hi):
    return max(lo, min(hi, x))


# --------------------------------------------------------------------------
# Persona parameters
# --------------------------------------------------------------------------
P_GEORGE = dict(
    key="george", name="George", age=68, weight_kg=78, height_cm=176, sex="male",
    steps_mean=5200, rest_hr=70, hrv=39, vo2=31, meditation_prob=.7, walk_prob=.55,
    contact="gentle_rhythm", motor=True, record=True, pt=True,
    glnt_status="matched",
    meds=[{"name": "Carbidopa-levodopa 25/100", "release": "immediate", "strength": "25/100 mg",
           "form": "tablet", "dose_times": ["07:30", "10:30", "14:00", "17:30", "21:00"],
           "source": "health_record_confirmed_by_user"}],
)
P_LINDA = dict(
    key="linda", name="Linda", age=63, weight_kg=64, height_cm=163, sex="female",
    steps_mean=4500, rest_hr=68, hrv=36, vo2=27, meditation_prob=.4, walk_prob=.4,
    contact="more_guidance", motor=True, record=False, pt=False,
    glnt_status="matched",
    meds=[{"name": "Carbidopa-levodopa 25/100", "release": "immediate", "strength": "25/100 mg",
           "form": "tablet", "dose_times": ["08:00", "12:30", "17:30", "21:30"],
           "source": "typed_by_user"}],
)
P_TOM = dict(
    key="tom", name="Tom", age=71, weight_kg=85, height_cm=180, sex="male",
    steps_mean=6000, rest_hr=72, hrv=33, vo2=29, meditation_prob=.2, walk_prob=.5,
    contact="quiet_company", motor=False, record=True, pt=False,
    glnt_status="not_covered",
    meds=[{"name": "Carbidopa-levodopa 25/100", "release": "immediate", "strength": "25/100 mg",
           "form": "tablet", "dose_times": ["07:30", "12:00", "17:30"],
           "source": "health_record_confirmed_by_user"}],
)
P_ANA = dict(
    key="ana", name="Ana", age=41, weight_kg=62, height_cm=168, sex="female",
    steps_mean=8200, rest_hr=62, hrv=52, vo2=38, meditation_prob=.5, walk_prob=.6,
    contact="gentle_rhythm", motor=False, record=False, pt=False,
    glnt_status="not_applicable",
    meds=[],
)
P_NEW = dict(
    key="newuser", name="New user", age=55, weight_kg=70, height_cm=170, sex="unspecified",
    steps_mean=6500, rest_hr=66, hrv=42, vo2=33, meditation_prob=.2, walk_prob=.4,
    contact="gentle_rhythm", motor=False, record=False, pt=False,
    glnt_status="not_linked",
    meds=[],
)


# --------------------------------------------------------------------------
# Day builder
# --------------------------------------------------------------------------
def allocate_steps(rng, total, weights):
    raw = {h: weights[h] * rng.uniform(.75, 1.25) for h in weights}
    s = sum(raw.values())
    arr = [0] * 24
    for h, v in raw.items():
        arr[h] = int(round(total * v / s))
    return arr


def build_day(rng, idx, date, P, o):
    """o = options dict: worn_hours, sleep (True/False), walk, meditate (bool|None)"""
    weekend = date.weekday() >= 5
    worn = o.get("worn_hours")
    if worn is None:
        worn = round(clip(rng.gauss(18, 2), 12, 23), 1)

    # Steps
    steps = None
    walk_entries = []
    if worn > 0:
        base_total = rng.gauss(P["steps_mean"], 900) * (0.9 if weekend else 1.0)
        walk = o.get("walk")
        if walk is None:
            walk = rng.random() < P["walk_prob"]
        walk_steps = 0
        if walk:
            minutes = rng.choice([10, 12, 15, 20, 25])
            start = rng.choice(["12:30", "17:00"])
            walk_entries.append({"start": start, "minutes": minutes, "kind": "walk"})
            walk_steps = minutes * 100
        steps = allocate_steps(rng, max(1500, base_total - walk_steps), WAKING_WEIGHTS)
        for w in walk_entries:
            h = int(w["start"].split(":")[0])
            steps[h] += w["minutes"] * 100
        if o.get("partial_day_from"):  # ring only worn from this hour (new users on day 1)
            for h in range(0, o["partial_day_from"]):
                steps[h] = 0

    # Activities (other)
    activities = list(walk_entries)
    if P["pt"] and date.weekday() in (0, 3):
        activities.append({"start": "10:00", "minutes": 30, "kind": "physical therapy"})

    # Sleep
    sleep = None
    if o.get("sleep", True) and worn >= 6:
        sleep_min = int(clip(rng.gauss(420, 35), 330, 510))
        in_bed = sleep_min + int(rng.uniform(35, 55))
        bed = int(clip(rng.gauss(22 * 60 + 30, 30), 21 * 60, 24 * 60 + 30))
        wake = (bed + in_bed) % 1440
        sleep = {"in_bed_min": in_bed, "sleep_min": sleep_min,
                 "quality_pct": int(clip(rng.gauss(76, 6), 55, 92)),
                 "bedtime": hm(bed), "wake": hm(wake)}

    # Vitals
    vitals = None
    if worn >= 6:
        vitals = {"resting_hr": int(round(rng.gauss(P["rest_hr"], 1.8))),
                  "hrv_ms": int(round(rng.gauss(P["hrv"], 3))),
                  "spo2_pct": int(clip(round(rng.gauss(97, .8)), 94, 99)),
                  "temp_delta_c": round(rng.gauss(0, .15), 1)}

    # Meditation
    meditation = []
    med_flag = o.get("meditate")
    if med_flag is None:
        med_flag = rng.random() < P["meditation_prob"]
    if med_flag:
        before = int(rng.gauss(52, 5))
        meditation.append({"start": rng.choice(["07:40", "21:10"]), "minutes": rng.choice([5, 10, 12]),
                           "type": rng.choice(MEDITATION_TYPES),
                           "stress_before": before, "stress_after": before - rng.randint(4, 14)})

    # Meals
    meals = [
        {"time": hm(tomin("07:30") + rng.randint(-20, 50)), "kind": "breakfast", "composition": rng.choice(MEAL_BREAKFAST)},
        {"time": hm(tomin("12:15") + rng.randint(-15, 60)), "kind": "lunch", "composition": rng.choice(MEAL_LUNCH)},
        {"time": hm(tomin("18:30") + rng.randint(-20, 60)), "kind": "dinner", "composition": rng.choice(MEAL_DINNER)},
    ]

    # Medication taken log
    meds_log = []
    for m in P["meds"] if o.get("medication", True) else []:
        for t in m["dose_times"]:
            taken = None if rng.random() < .04 else hm(tomin(t) + rng.randint(0, 18))
            meds_log.append({"name": m["name"], "scheduled": t, "taken": taken})

    # Motor scores (hourly, 07..21)
    motor = None
    if P["motor"] and worn >= 6:
        tremor, slowness, dysk = [None] * 24, [None] * 24, [None] * 24
        pattern_day = rng.random() < .6
        dose_hours = [int(t.split(":")[0]) for m in P["meds"] for t in m["dose_times"]]
        for h in range(7, 22):
            tremor[h] = clip(rng.gauss(1.0, .25), 0, 4)
            slowness[h] = clip(rng.gauss(1.4, .25), 0, 4)
            dysk[h] = clip(rng.gauss(.6, .2), 0, 4)
        if pattern_day:
            for dh in dose_hours:
                if 7 <= dh - 1 <= 21:
                    slowness[dh - 1] = clip(slowness[dh - 1] + .9, 0, 4)
        for dh in dose_hours:
            if rng.random() < .4 and 7 <= dh + 1 <= 21:
                dysk[dh + 1] = clip(dysk[dh + 1] + .8, 0, 4)
        r = lambda arr: [None if v is None else round(v, 1) for v in arr]
        motor = {"scale": "0-4", "tremor": r(tremor), "slowness": r(slowness), "dyskinesia": r(dysk)}

    day_steps = sum(steps) if steps else 0
    derived = None
    if worn >= 6:
        derived = {"calories": int(1450 + day_steps * .045 + P["weight_kg"] * 1.5),
                   "distance_km": round(day_steps * .00075, 2),
                   "vo2max": round(P["vo2"] + rng.gauss(0, .3), 1),
                   "mindfulness_min": sum(m["minutes"] for m in meditation)}

    return {
        "day": idx, "date": date.isoformat(), "weekday": date.strftime("%A"),
        "ring_worn_hours": worn,
        "sleep": sleep, "vitals": vitals, "steps_by_hour": steps, "derived": derived,
        "meditation": meditation, "activities": activities, "meals": meals,
        "medication_log": meds_log,
        "mood": {"mood": rng.choice(["good", "okay", "good", "low"]), "energy": rng.randint(2, 5)},
        "motor_scores": motor,
    }


# --------------------------------------------------------------------------
# Device timeline (every 30 min, last two days)
# --------------------------------------------------------------------------
def device_timeline(end_date, outage, paired_from=None):
    out = []
    d27 = end_date - dt.timedelta(days=1)
    base = dt.datetime.combine(d27, dt.time(7, 0))
    end = dt.datetime.combine(end_date, dt.time(23, 59))
    out_start = dt.datetime.combine(end_date, dt.time(1, 30))
    out_end = dt.datetime.combine(end_date, dt.time(9, 45))
    t = base
    while t <= end:
        in_outage = outage and out_start < t < out_end
        if in_outage:
            last_sync = out_start
        else:
            last_sync = t - dt.timedelta(minutes=15)
        h = (t - base).total_seconds() / 3600
        if outage:
            if t < out_end:
                batt = 100 - 3.3 * h
            else:
                hrs_after = (t - out_end).total_seconds() / 3600
                batt11 = 100 - 3.3 * ((out_end - base).total_seconds() / 3600)
                batt = min(100, batt11 + 32 * hrs_after)
                if batt >= 100:
                    t100 = out_end + dt.timedelta(hours=(100 - batt11) / 32)
                    batt = 100 - 3.3 * ((t - t100).total_seconds() / 3600)
        else:
            batt = 88 - 1.5 * ((t.hour + t.minute / 60) % 24) / 2
        if paired_from and t < paired_from:
            t += dt.timedelta(minutes=30)
            continue
        out.append({"at": t.strftime("%Y-%m-%dT%H:%M"), "battery_pct": int(clip(round(batt), 3, 100)),
                    "connected": not in_outage, "last_sync": last_sync.strftime("%Y-%m-%dT%H:%M")})
        t += dt.timedelta(minutes=30)
    return out


# --------------------------------------------------------------------------
# Persona builders
# --------------------------------------------------------------------------
def health_record(P, rng):
    return {
        "simulated": True,
        "source": "simulated hospital record (read-only)",
        "conditions": [{"name": "Parkinson's disease", "since": "2019"}],
        "prescriptions": [{"name": m["name"], "dose_times": m["dose_times"], "schedule_changed_on": "2026-11-12"} for m in P["meds"]],
        "allergies": ["penicillin"],
        "lab_results": [{"name": "HbA1c", "value": "5.6 %", "date": "2026-09-14"}],
        "clinic_vitals": {"blood_pressure": "128/78", "weight_kg": P["weight_kg"], "measured": "2026-10-20"},
        "visits": [{"date": "2026-10-20", "type": "neurology review", "summary": "Routine review"}],
        "care_plan": ["20-minute walk daily", "Breathing practice before bed"],
        "last_refresh": "2026-11-29T06:10",
    }


def existing_persona(P, pid, label, desc, seed):
    rng = random.Random(seed)
    days = []
    for i in range(1, 29):
        d = START + dt.timedelta(days=i - 1)
        days.append(build_day(rng, i, d, P, {}))
    last = days[-1]
    earlier = days[:-1]

    # Make the last day (Sunday 2026-11-29) a good demonstration day.
    sleep_med = statistics.median(x["sleep"]["sleep_min"] for x in earlier if x["sleep"])
    wake_min = tomin("06:25")
    last_sleep = int(round(sleep_med - 75))
    in_bed = last_sleep + 45
    last["sleep"] = {"in_bed_min": in_bed, "sleep_min": last_sleep, "quality_pct": 58,
                     "bedtime": hm(wake_min - in_bed), "wake": hm(wake_min)}
    hr_high = max(x["vitals"]["resting_hr"] for x in earlier if x["vitals"])
    last["vitals"]["resting_hr"] = hr_high + 4
    # steps: about half the typical amount up to 14:30, then normal
    for h in range(0, 15):
        last["steps_by_hour"][h] = int(last["steps_by_hour"][h] * .5)
    last["activities"] = [a for a in last["activities"] if a["kind"] != "walk"]
    last["activities"].append({"start": "15:40", "minutes": 15, "kind": "walk"})
    last["meditation"] = [{"start": "07:40", "minutes": 10, "type": "breathing", "stress_before": 52, "stress_after": 41}]
    last["derived"]["mindfulness_min"] = 10
    # doses after the clock should not be pre-filled as taken: engine reveals only up to "now"

    now = "2026-11-29T14:30"
    scenarios = [
        {"id": "overnight_ring", "label": "Early morning: ring has not synced", "now": "2026-11-29T07:30"},
        {"id": "late_morning_short_night", "label": "Late morning: ring synced, short night", "now": "2026-11-29T10:15"},
        {"id": "afternoon_steps", "label": "Afternoon: fewer steps than typical", "now": "2026-11-29T14:30"},
        {"id": "walk_finished", "label": "Just after a logged walk", "now": "2026-11-29T16:10"},
        {"id": "dose_reminder", "label": "Reminder time (if medication is set)", "now": "2026-11-29T17:30"},
        {"id": "sunday_recap", "label": "Sunday evening recap", "now": "2026-11-29T18:30"},
    ]
    persona = {
        "simulated": True, "id": pid, "label": label, "description": desc,
        "profile": {"display_name": P["name"], "age": P["age"], "weight_kg": P["weight_kg"], "height_cm": P["height_cm"],
                    "sex": P["sex"], "region": "US", "locale": "en-US", "timezone": "America/New_York"},
        "account_created": "2026-11-02T08:10",
        "consents": {"terms": True, "privacy": True, "share_with_motion_scoring_partner": P["glnt_status"] == "matched",
                     "notifications_permission": True, "bluetooth": True, "microphone": True,
                     "health_record_authorised": P["record"]},
        "preferences": {"contact_level": P["contact"], "voice": True, "check_in_time": "19:00",
                        "quiet_hours": {"start": "21:30", "end": "07:00"}},
        "setup": {"ring": {"paired": True, "model": "Essara Ring (simulated)", "firmware": "1.0.0-sim", "paired_at": "2026-11-02T08:40"},
                  "motion_scoring": {"status": P["glnt_status"]},
                  "health_record": {"connected": P["record"], "last_refresh": "2026-11-29T06:10" if P["record"] else None},
                  "vitals_page_opened": True, "medication_declined": False},
        "medication": P["meds"],
        "health_record": health_record(P, rng) if P["record"] else None,
        "history_days": days,
        "device_timeline": device_timeline(dt.date(2026, 11, 29), outage=True),
        "default_now": now,
        "scenarios": scenarios,
    }
    return persona


def new_user_persona(pid, label, desc, seed, n_days, now, ring_paired_at, overrides, meds=None, med_added_day=None):
    rng = random.Random(seed)
    P = dict(P_NEW)
    P["meds"] = meds or []
    days = []
    for i in range(1, n_days + 1):
        d = START + dt.timedelta(days=i - 1)
        o = dict(overrides.get(i, {}))
        if i == 1 and ring_paired_at:
            o.setdefault("worn_hours", 3.5)
            o.setdefault("sleep", False)
            o.setdefault("partial_day_from", 19)
        if med_added_day and i < med_added_day:
            o["medication"] = False
        days.append(build_day(rng, i, d, P, o))
    end_date = START + dt.timedelta(days=max(n_days, 1) - 1)
    persona = {
        "simulated": True, "id": pid, "label": label, "description": desc,
        "profile": {"display_name": "New user", "age": P["age"], "weight_kg": P["weight_kg"], "height_cm": P["height_cm"],
                    "sex": P["sex"], "region": "US", "locale": "en-US", "timezone": "America/New_York"},
        "account_created": "2026-11-02T08:30",
        "consents": {"terms": True, "privacy": True, "share_with_motion_scoring_partner": False,
                     "notifications_permission": True, "bluetooth": ring_paired_at is not None, "microphone": True,
                     "health_record_authorised": False},
        "preferences": {"contact_level": "gentle_rhythm", "voice": True, "check_in_time": "19:00",
                        "quiet_hours": {"start": "21:30", "end": "07:00"}},
        "setup": {"ring": ({"paired": True, "model": "Essara Ring (simulated)", "firmware": "1.0.0-sim", "paired_at": ring_paired_at}
                           if ring_paired_at else {"paired": False}),
                  "motion_scoring": {"status": "not_linked"},
                  "health_record": {"connected": False, "last_refresh": None},
                  "vitals_page_opened": bool(overrides.get("vitals_page_opened", False)),
                  "medication_declined": False},
        "medication": meds or [],
        "medication_added_on": (START + dt.timedelta(days=med_added_day - 1)).isoformat() if med_added_day else None,
        "health_record": None,
        "history_days": days,
        "device_timeline": (device_timeline(end_date, outage=False,
                                            paired_from=dt.datetime.fromisoformat(ring_paired_at)) if ring_paired_at else []),
        "default_now": now,
        "scenarios": [{"id": "default", "label": label, "now": now}],
    }
    return persona


def main():
    personas = []
    personas.append(existing_persona(P_GEORGE, "existing_all_sources", "Existing user: ring, motor scores and health record",
                                     "Parkinson's, motion scoring matched, health record connected, five daily doses. Gentle rhythm contact level.", 101))
    personas.append(existing_persona(P_LINDA, "existing_ring_motor", "Existing user: ring and motor scores",
                                     "Parkinson's, motion scoring matched, no health record. Medication typed in by the user. More-guidance contact level.", 102))
    personas.append(existing_persona(P_TOM, "existing_ring_record", "Existing user: ring and health record",
                                     "Parkinson's but motion scoring not covered. Health record connected. Quiet-company contact level (no Essie-started nudges).", 103))
    personas.append(existing_persona(P_ANA, "existing_ring_only", "Existing user: ring only (wellness member)",
                                     "No Parkinson's diagnosis. Ring, derived metrics and user input only. No medication.", 104))

    personas.append(new_user_persona(
        "new_user_day0", "New user, day 0: signed up, nothing connected", "Account, consents and preferences done. No ring paired. No data yet.",
        201, 0, "2026-11-02T09:00", None, {}))
    personas.append(new_user_persona(
        "new_user_day3", "New user, day 3: ring paired, baseline not ready",
        "Ring paired on the evening of day 1. One night of sleep so far. Vitals page not opened. No medication, no meditation.",
        202, 3, "2026-11-04T19:30", "2026-11-02T19:10",
        {2: {"sleep": False, "meditate": False}, 3: {"meditate": False}, 1: {"meditate": False}}))
    example_med = [{"name": "Example tablet", "release": "immediate", "strength": "10 mg", "form": "tablet",
                    "dose_times": ["08:00", "20:00"], "source": "typed_by_user"}]
    personas.append(new_user_persona(
        "new_user_day14", "New user, day 14: provisional baseline",
        "Ring paired on day 1. Two nights of missing sleep data. A few meditation sessions. Medication added on day 2.",
        203, 14, "2026-11-15T19:30", "2026-11-02T19:10",
        {5: {"sleep": False}, 9: {"sleep": False}, "vitals_page_opened": True},
        meds=example_med, med_added_day=2))

    index = []
    for p in personas:
        path = os.path.join(OUT, f"{p['id']}.json")
        with open(path, "w") as f:
            json.dump(p, f, indent=1)
        index.append({"id": p["id"], "label": p["label"], "file": f"{p['id']}.json", "days": len(p["history_days"]),
                      "default_now": p["default_now"]})
    with open(os.path.join(OUT, "_index.json"), "w") as f:
        json.dump({"simulated": True, "personas": index}, f, indent=1)
    print("Wrote", len(personas), "personas to", OUT)


if __name__ == "__main__":
    main()
