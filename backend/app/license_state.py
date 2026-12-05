"""The license of this installation, and what an expired one may do (plan "license" S3 + S4).

Stored in app.db, table `setting`, under two keys that are NOT in appdata.SETTING_KEYS: "license" (the code the teacher pasted) and
"licenseClock" (the latest day this PC has shown). Because they are not in that list, the settings routes refuse them and a backup
restore neither reads nor rewrites them, so restoring an old backup cannot bring back an older license or an earlier "last seen" day.

  GET  /api/license            where the license stands (never returns the code itself)
  POST /api/license/activate   {"code": "KTW1-..."}  checked offline by license_check; a later expiry replaces the stored one
  POST /api/license/trial      start the one-time 7-day Premium trial (stored under the key "trial", also outside settings and backups)
  GET  /api/license/price      total payment for the school-year periods the buyer will use

States: none (no code), active, grace (ended, still fully usable for GRACE_DAYS), expired, invalid (the stored code no longer passes,
for example it was made for another build). T1 (decision F1): none / expired / invalid now mean the FREE tier (see tiers.py), never read-only; nothing is deleted.

Clock guard: the latest day ever seen is kept and never moves back. The license is judged on max(today, that day), so setting the PC
clock back gains nothing. A PC date more than CLOCK_TOLERANCE_DAYS behind it is reported as `clockBack`.

ENFORCE is True in the source since S8b/S8c (the real public key is in license_check). Tests choose their own with app.config["LICENSE_ENFORCE"].
"""
import json
import re
from datetime import date
from functools import lru_cache

from flask import Blueprint, current_app, jsonify, request

from . import license_check as lc
from . import tiers
from .appdb import get_app_db
from .auth import error, get_setting, iso, json_body, now
from .years import YearError, open_year

license_api = Blueprint("license_api", __name__, url_prefix="/api/license")

ENFORCE = True
LICENSE_KEY, CLOCK_KEY, TRIAL_KEY, SHEETS_KEY = "license", "licenseClock", "trial", "sheetCount"
CLOCK_TOLERANCE_DAYS = 1
MAX_CODE_CHARS = 3000


# ---------------------------------------------------------------- small helpers
def enforced():
    return bool(current_app.config.get("LICENSE_ENFORCE", ENFORCE))


def _key_hex():
    return current_app.config.get("LICENSE_PUBLIC_KEY") or ""  # empty = the key built into license_check


def real_today():
    clock = current_app.config.get("LICENSE_TODAY")
    return clock() if clock else now().astimezone().date()


@lru_cache(maxsize=8)
def _read_cached(code, key_hex):
    """The signature check takes a few milliseconds; the same stored code is judged on every change, so remember the answer."""
    try:
        return lc.read(code, bytes.fromhex(key_hex) if key_hex else None), None
    except lc.LicenseError as e:
        return None, (e.code, e.message)


def _put(db, key, value):
    db.execute("INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, json.dumps(value)))


def _last_seen(db):
    record = get_setting(db, CLOCK_KEY, None)
    try:
        return date.fromisoformat(record["lastDay"])
    except (TypeError, KeyError, ValueError):
        return None


def tick(db, today):
    """Remember the latest day this PC has shown (never backwards). Returns the latest day now known."""
    last = _last_seen(db)
    if last is None or today > last:
        _put(db, CLOCK_KEY, {"lastDay": today.isoformat()})
        return today
    return last


def _stored_info(db):
    """(info, problem) of the stored code: info is None with problem None when there is no code, or with (code, message) when it fails."""
    record = get_setting(db, LICENSE_KEY, None)
    if not isinstance(record, dict) or not isinstance(record.get("code"), str):
        return None, None
    info, bad = _read_cached(record["code"], _key_hex())
    return (dict(info) if info else None), bad


def status(db):
    today = real_today()
    effective = tick(db, today)
    info, bad = _stored_info(db)
    if info is not None:
        state, left = lc.state(info, effective)
    else:
        state, left = ("invalid" if bad else "none"), None
    trial = tiers.trial_info(get_setting(db, TRIAL_KEY, None), effective)
    tier, source = tiers.tier_of(enforced(), state, trial["state"])
    features = tiers.features_for(enforced(), source, info)
    return {
        "enforced": enforced(),
        "tier": tier,
        "tierSource": source,
        "features": features,
        "limits": dict(tiers.LIMITS),
        "trial": trial,
        "state": state,
        "daysLeft": left,
        "licensee": info,
        "problem": bad[0] if bad else "",
        "readOnly": False,  # T1: no code / expired means Free now, never read-only (the field stays so the older screens keep working)
        "graceDays": lc.GRACE_DAYS,
        "today": effective.isoformat(),
        "clockBack": (effective - today).days > CLOCK_TOLERANCE_DAYS,
    }


def init_license(app):
    """Call after init_auth (the license routes need a signed-in session). T1: the read-only gate is gone; limits are tier rules in the routes."""
    app.register_blueprint(license_api)
    app.before_request(class_lock_gate)
    app.before_request(consolidator_gate)


# ---------------------------------------------------------------- routes (S3)
@license_api.get("")
def get_license():
    db = get_app_db()
    st = status(db)
    st["usage"] = usage(db)
    return jsonify(st)


@license_api.post("/activate")
def activate():
    db = get_app_db()
    raw = json_body().get("code")
    if not isinstance(raw, str) or not raw.strip() or len(raw) > MAX_CODE_CHARS:
        return error("malformed", "Paste the license code you received.", 400)
    code = "".join(raw.split())
    info, bad = _read_cached(code, _key_hex())
    if bad:
        return error(bad[0], bad[1], 400)
    effective = tick(db, real_today())
    if lc.state(info, effective)[0] == "expired":
        if (effective - real_today()).days > CLOCK_TOLERANCE_DAYS:
            # S7: the code may be fine and the PC clock was set forward once. Say so, and what the seller must do.
            return error("already_ended_clock", f"This code ended on {info['expires']}, but this computer has shown the date {effective.isoformat()}, which is later than today's date on its clock. "
                         f"If the clock was set forward by mistake, Katuwang cannot go back. Ask for a code that ends after {effective.isoformat()}.", 409)
        return error("already_ended", f"This license ended on {info['expires']}. Ask for a new one.", 409)
    current, _ = _stored_info(db)
    if current and current["id"] != info["id"] and info["expires"] <= current["expires"]:
        return error("not_newer", f"This code ends on {info['expires']}, but your current license already runs until {current['expires']}.", 409)
    _put(db, LICENSE_KEY, {"code": code, "activatedAt": iso(now())})
    return jsonify(status(db))


# ---------------------------------------------------------------- Free / Premium (T1)
@license_api.post("/trial")
def start_trial():
    """The one-time 7-day Premium trial. Refused when it was used before or when a working license already makes this Premium."""
    db = get_app_db()
    st = status(db)
    if st["trial"]["state"] != "available":
        return error("trial_used", "The 7-day Premium trial was already used on this computer.", 409)
    if st["state"] in ("active", "grace"):
        return error("already_premium", "This copy already has a Premium license.", 409)
    _put(db, TRIAL_KEY, {"startedOn": tick(db, real_today()).isoformat()})
    return jsonify(status(db)), 201


@license_api.get("/price")
def get_price():
    """Total for the periods the buyer will use: /api/license/price?from=1&to=4&sy=2026-2027&promo=1 (sy defaults to the school year of today; promo=1 for a promo-code buyer)."""
    try:
        first, last = int(request.args.get("from", 1)), int(request.args.get("to", tiers.PERIODS_PER_YEAR))
    except ValueError:
        return error("bad_periods", "Choose periods from 1 to %d." % tiers.PERIODS_PER_YEAR, 400)
    sy = request.args.get("sy") or tiers.school_year_of(real_today())
    cfg = current_app.config
    try:
        return jsonify(tiers.quote(first, last, sy, cfg.get("PRICE_PER_PERIOD"), cfg.get("PRICE_FULL_YEAR", tiers.PRICE_FULL_YEAR),
                                   request.args.get("promo") == "1", cfg.get("PRICE_PROMO", tiers.PRICE_PROMO)))
    except tiers.PriceError as e:
        return error("bad_periods", str(e), 400)


def has_feature(st, name):
    """True when the status `st` (from status()) has the feature open. The one test every limit uses, so a code that lists only some features
    still keeps the limits of the others."""
    return name in (st.get("features") or [])


# ---------------------------------------------------------------- the Free limits (T2, T3)
def limit_response(kind, used):
    """None when one more of `kind` (\"classes\" or \"sheets\") is allowed, else the HTTP 402 answer. Premium and dev builds are never limited.
    Someone who already has more than the limit keeps everything; only ADDING one more is refused (decision F5)."""
    st = status(get_app_db())
    limit = tiers.LIMITS[kind]
    if has_feature(st, tiers.LIMIT_FEATURE[kind]) or used < limit:
        return None
    if kind == "classes":
        text = f"The Free plan has up to {limit} classes in a school year. You can still view, edit and print all your classes. Get Premium to add more."
    else:
        text = f"The Free plan checks up to {limit} answer sheets in each term. You can still view and print your results. Get Premium to check more."
    return jsonify(error=text, code=f"limit_{kind}", limit=limit, used=used, tier=st["tier"]), 402


# ---------------------------------------------------------------- the 100-sheet counter (T3): 100 per TERM of a school year
def _bucket(label, term):
    """The counter is kept per school year AND term of the test being checked ("2026-2027/1"). Counts kept the old way (by year only) are not read."""
    return f"{label}/{term}"


def _sheet_keys(db, label, term="1"):
    record = get_setting(db, SHEETS_KEY, None)
    keys = record.get(_bucket(label, term)) if isinstance(record, dict) else None
    return [k for k in keys if isinstance(k, str)] if isinstance(keys, list) else []


def sheets_used(db, label, term="1"):
    """Checked sheets counted in this term of this school year (by label) while the copy was on Free."""
    return len(_sheet_keys(db, label, term))


def sheet_gate(db, label, term, test_id, learner_id):
    """Before a checked sheet is saved. Returns (response, key): response is the HTTP 402 when this would be a NEW sheet beyond the Free limit,
    else None. key is what record_sheet() must store afterwards, or None when nothing is to be counted (Premium, trial, dev, or already counted)."""
    if not enforced():
        return None, None
    st = status(db)
    if has_feature(st, "unlimited_sheets"):
        return None, None
    key = f"{test_id}:{learner_id}"
    keys = _sheet_keys(db, label, term)
    if key in keys:
        return None, None  # checking the same learner and test again is not a new sheet (F4)
    return limit_response("sheets", len(keys)), key


def record_sheet(db, label, term, key):
    """Remember a counted sheet. Stored in app.db under "sheetCount" (outside the settings and backup lists, like the clock): a backup restore,
    deleting a score, a test, a class or a school year cannot lower it."""
    record = get_setting(db, SHEETS_KEY, None)
    record = dict(record) if isinstance(record, dict) else {}
    keys = _sheet_keys(db, label, term)
    if key not in keys:
        record[_bucket(label, term)] = keys + [key]
        _put(db, SHEETS_KEY, record)


def usage(db):
    """What the open school year has used so far (for the Classes and Check pages, T4)."""
    label, classes = None, None
    try:
        from .years import current_year_id, get_year
        year_id = current_year_id(db)
        label = get_year(db, year_id)["label"] if year_id else None
        if label:
            with open_year(year_id, write=False) as ydb:
                classes = ydb.execute("SELECT count(*) FROM class").fetchone()[0]
    except YearError:
        pass
    label = label or tiers.school_year_of(real_today())
    return {"schoolYear": label, "classes": classes if classes is not None else 0, "sheets": max((sheets_used(db, label, t) for t in tiers.PERIOD_KEYS), default=0),
            "terms": {t: sheets_used(db, label, t) for t in tiers.PERIOD_KEYS}}


# ---------------------------------------------------------------- read-only classes on Free (T2b)
CLASS_PATH = re.compile(r"^/api/years/(\d+)/(classes|learners|tests)(?:/([^/]+))?")
LOCK_TEXT = "This class is read-only on the Free plan: only your first {n} classes can be changed. You can still view, print and delete it. Get Premium to change it."


def locked_class_ids(db, st=None):
    """Ids of the classes that are read-only in this school year: on Free, every class after the first LIMITS['classes'] in the order they were
    made (the table's own row order, which a backup file keeps, so a restore brings the same classes back locked). Empty on Premium, in the
    trial and in dev builds. The answer is worked out from the data each time, never stored, so nothing can be restored over it."""
    st = st or status(get_app_db())
    if has_feature(st, "unlimited_classes"):
        return set()
    ids = [r[0] for r in db.execute("SELECT id FROM class ORDER BY rowid")]
    return set(ids[tiers.LIMITS["classes"]:])


def class_lock_gate():
    """Runs after the sign-in gate. A change to a locked class, or to its learners, tests, scores, scans, records or attendance, is refused
    (HTTP 402 class_locked). Reading is never touched; deleting the class itself stays open so the teacher can make room."""
    path = request.path
    if request.method in ("GET", "HEAD", "OPTIONS") or not enforced():
        return None
    m = CLASS_PATH.match(path)
    if not m:
        return None
    year_id, kind, ident = int(m.group(1)), m.group(2), m.group(3)
    if kind == "classes" and (ident is None or (request.method == "DELETE" and path.rstrip("/") == f"/api/years/{year_id}/classes/{ident}")):
        return None  # adding is T2's limit; deleting a class is always allowed
    try:
        st = status(get_app_db())
        if has_feature(st, "unlimited_classes"):
            return None
        with open_year(year_id, write=False) as db:
            locked = locked_class_ids(db, st)
            if not locked:
                return None
            if kind == "classes":
                class_id = ident
            elif kind == "learners":
                row = db.execute("SELECT class_id FROM learner WHERE id = ?", (ident,)).fetchone()
                class_id = row[0] if row else None
            elif ident is None:  # a new test names its class
                body = request.get_json(silent=True)
                class_id = body.get("classId") if isinstance(body, dict) else None
            else:
                row = db.execute("SELECT class_id FROM test WHERE id = ?", (ident,)).fetchone()
                class_id = row[0] if row else None
    except YearError:
        return None  # the route itself answers with the right error (no such year, archived, damaged)
    if class_id in locked:
        return jsonify(error=LOCK_TEXT.format(n=tiers.LIMITS["classes"]), code="class_locked", classId=class_id, tier="free"), 402
    return None


# ---------------------------------------------------------------- the Consolidator on Free (S4)
CONSOL_PATH = re.compile(r"^/api/years/\d+/pref/(consolFiles|consol_[A-Za-z0-9_]+)$")
CONSOL_TEXT = "The Consolidator is a Premium feature. Open the License page to try Premium free."


def consolidator_gate():
    """Saving anything the Consolidator keeps (its imported files, their reports and its settings, all `pref` keys of the year) is refused
    (HTTP 402 feature_locked) unless the license opens the Consolidator. Reading and deleting stay open, so what was saved earlier can be
    seen and cleared. The random fill has nothing to guard here: it only makes ordinary scores in the screen, so it stays a screen lock."""
    if request.method not in ("PUT", "POST", "PATCH") or not enforced() or not CONSOL_PATH.match(request.path):
        return None
    if has_feature(status(get_app_db()), "consolidator"):
        return None
    return jsonify(error=CONSOL_TEXT, code="feature_locked", feature="consolidator", tier=status(get_app_db())["tier"]), 402
