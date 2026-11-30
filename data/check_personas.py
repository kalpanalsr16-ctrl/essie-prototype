#!/usr/bin/env python3
"""
Sanity checks on the simulated personas. This is NOT the engine.
It only confirms that the data is shaped so the starter rules in data/rules.json
can fire in the scenarios listed in each persona file.

Run:  python3 data/check_personas.py
"""
import datetime as dt
import json
import os
import statistics

HERE = os.path.dirname(os.path.abspath(__file__))
PERS = os.path.join(HERE, "personas")
ok = True


def check(cond, msg):
    global ok
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond:
        ok = False


def pct(vals, p):
    vals = sorted(vals)
    k = (len(vals) - 1) * p
    f = int(k)
    c = min(f + 1, len(vals) - 1)
    return vals[f] + (vals[c] - vals[f]) * (k - f)


def steps_by(day, hour, minute):
    arr = day["steps_by_hour"]
    full = sum(arr[:hour])
    return full + arr[hour] * (minute / 60.0)


def latest_device(p, now):
    best = None
    for e in p["device_timeline"]:
        if e["at"] <= now:
            best = e
    return best


for fn in sorted(os.listdir(PERS)):
    if fn.startswith("_") or not fn.endswith(".json"):
        continue
    p = json.load(open(os.path.join(PERS, fn)))
    print("\n==", p["id"])
    assert p["simulated"] is True
    days = p["history_days"]
    if p["id"].startswith("existing"):
        earlier, last = days[:-1], days[-1]
        sleep_med = statistics.median(d["sleep"]["sleep_min"] for d in earlier if d["sleep"])
        check(last["sleep"]["sleep_min"] <= sleep_med - 60,
              f"short night: {last['sleep']['sleep_min']} min vs median {sleep_med:.0f} (rule I-02 needs 60 min lower)")
        med_steps = statistics.median(steps_by(d, 14, 30) for d in earlier if d["steps_by_hour"])
        today = steps_by(last, 14, 30)
        check(today <= .6 * med_steps, f"steps at 14:30: {today:.0f} vs median {med_steps:.0f} (rule I-03 needs <= 60 %)")
        hr_high = pct([d["vitals"]["resting_hr"] for d in earlier if d["vitals"]], .9)
        check(last["vitals"]["resting_hr"] > hr_high,
              f"resting HR {last['vitals']['resting_hr']} above p90 {hr_high:.1f} (rule I-06)")
        dev = latest_device(p, "2026-11-29T07:30")
        hrs = (dt.datetime.fromisoformat("2026-11-29T07:30") - dt.datetime.fromisoformat(dev["last_sync"])).total_seconds() / 3600
        check(hrs >= 6, f"hours since last sync at 07:30 = {hrs:.1f} (rule I-01 needs >= 6)")
        dev2 = latest_device(p, "2026-11-29T10:15")
        check(dev2["connected"], "ring is synced again by 10:15 so last night's data is visible")
        if p["medication"]:
            times = [t for m in p["medication"] for t in m["dose_times"]]
            check("17:30" in times, "a 17:30 dose exists for the reminder scenario (rule I-05)")
        else:
            print("      (no medication: rule I-05 should not fire)")
        check(any(a["kind"] == "walk" and a["start"] == "15:40" for a in last["activities"]),
              "a logged walk at 15:40 for rule E-01")
        has_motor = last["motor_scores"] is not None
        check(has_motor == (p["setup"]["motion_scoring"]["status"] == "matched"),
              f"motor scores present only when motion scoring is matched (present={has_motor})")
        check(last["weekday"] == "Sunday", "last day is a Sunday for the weekly recap (rule E-02)")
    else:
        worn_days = sum(1 for d in days if d["ring_worn_hours"] >= 12)
        nights = sum(1 for d in days if d["sleep"])
        print(f"      days={len(days)} worn_days(>=12h)={worn_days} sleep_nights={nights}")
        if p["id"] == "new_user_day0":
            check(len(days) == 0 and p["setup"]["ring"]["paired"] is False, "day 0: no data, no ring")
        if p["id"] == "new_user_day3":
            check(worn_days < 7 and nights < 5, "day 3: below the provisional baseline threshold (7 days, 5 nights)")
        if p["id"] == "new_user_day14":
            check(worn_days >= 7 and nights >= 5, "day 14: reaches the provisional threshold")
            check(worn_days < 14 or nights < 10, "day 14: still below the full-baseline threshold (14 days, 10 nights)")

print("\nALL CHECKS PASSED" if ok else "\nSOME CHECKS FAILED")
raise SystemExit(0 if ok else 1)
