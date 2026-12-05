"""sky S8: today's moon anchor from the US Naval Observatory, fetched by THIS backend, never by the browser.

GET /api/sky/moon?date=YYYY-MM-DD  ->  always HTTP 200 JSON:
  { "ok": true,  "anchor": { "phase": "Full Moon", "at": "2026-12-24T01:28:00Z" } }
  { "ok": false }                       (no internet, bad answer, switched off: the screen draws its own calculated moon)
Only the date and the fixed, rounded default place (Manila) leave the computer. No school, account or learner data.
Switched off for strictly offline schools with the environment variable KATUWANG_SKY=off.

Registered in app/__init__.py; the route is public like /api/health ("/api/sky/moon" is in PUBLIC in auth.py) because the sign-in page needs it.
The cache is a folder "sky-cache" beside the app database; it holds only moon-YYYY-MM-DD.json files (a phase name and a time).
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from pathlib import Path

from flask import Blueprint, current_app, jsonify, request

bp = Blueprint("sky_moon", __name__)

SOURCE = "https://aa.usno.navy.mil/api/rstt/oneday"
COORDS = "14.6,121.0"        # the default place, rounded; the same one lib/sky.js uses
TZ_HOURS = 8
TIMEOUT_S = 4
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_PHASES = {"new moon", "first quarter", "full moon", "last quarter"}


def _enabled():
    return os.environ.get("KATUWANG_SKY", "").strip().lower() != "off"


def _cache_dir():
    """A small folder beside the app database (so a portable install keeps it with its data). KATUWANG_SKY_CACHE wins (tests)."""
    env = os.environ.get("KATUWANG_SKY_CACHE")
    if env:
        return env
    try:
        return str(Path(current_app.config["DATABASE"]).parent / "sky-cache")
    except (KeyError, RuntimeError):
        return os.path.join(".", "sky-cache")


def _cache_path(day):
    return os.path.join(_cache_dir(), f"moon-{day}.json")


def _read_cache(day):
    try:
        with open(_cache_path(day), "r", encoding="utf-8") as f:
            v = json.load(f)
        return v if isinstance(v, dict) and "phase" in v and "at" in v else None
    except (OSError, ValueError):
        return None


def _write_cache(day, anchor):
    try:
        os.makedirs(_cache_dir(), exist_ok=True)
        tmp = _cache_path(day) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(anchor, f)
        os.replace(tmp, _cache_path(day))
    except OSError:
        pass  # the cache is a convenience, never an error


def _fetch_raw(day):
    """One small request. Separate so tests can replace it. Raises on any failure."""
    q = urllib.parse.urlencode({"date": day, "coords": COORDS, "tz": TZ_HOURS})
    req = urllib.request.Request(f"{SOURCE}?{q}", headers={"User-Agent": "Katuwang-moon-check"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:  # noqa: S310 - fixed https host above
        return json.loads(r.read(200_000).decode("utf-8"))


def parse_anchor(body):
    """USNO oneday answer -> {'phase', 'at'} (UTC) or None. Reads only 'closestphase' {phase, year, month, day, time 'HH:MM' in the asked zone}."""
    try:
        data = body.get("properties", {}).get("data", body.get("properties", body))
        cp = data.get("closestphase") or body.get("closestphase")
        phase = str(cp["phase"]).strip()
        if phase.lower() not in _PHASES:
            return None
        hh, mm = str(cp["time"]).strip().split(":")[:2]
        local = datetime(int(cp["year"]), int(cp["month"]), int(cp["day"]), int(hh), int(mm))
        at = (local - timedelta(hours=TZ_HOURS)).replace(tzinfo=timezone.utc)
        return {"phase": phase, "at": at.strftime("%Y-%m-%dT%H:%M:%SZ")}
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def moon_anchor(day, fetch=None):
    """The anchor for a day: cache first, then one request. None on any trouble."""
    cached = _read_cache(day)
    if cached:
        return cached
    try:
        anchor = parse_anchor((fetch or _fetch_raw)(day))
    except Exception:  # noqa: BLE001 - offline, timeout, bad JSON, anything: never an error to the screen
        return None
    if anchor:
        _write_cache(day, anchor)
    return anchor


def _plausible(day):
    """Only today's Manila day, or a day or two either side, so the route cannot be used to ask for arbitrary pages."""
    if not _DATE.match(day or ""):
        return False
    try:
        d = datetime.strptime(day, "%Y-%m-%d").date()
    except ValueError:
        return False
    today = (datetime.now(timezone.utc) + timedelta(hours=TZ_HOURS)).date()
    return abs((d - today).days) <= 2


@bp.get("/api/sky/moon")
def sky_moon():
    resp = None
    if _enabled():
        day = request.args.get("date", "")
        if _plausible(day):
            anchor = moon_anchor(day)
            if anchor:
                resp = jsonify({"ok": True, "anchor": anchor})
    resp = resp or jsonify({"ok": False})
    resp.headers["Cache-Control"] = "no-store"
    return resp
