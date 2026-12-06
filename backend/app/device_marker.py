"""The device marker (plan "devlock" S4, decision D6): the 7-day trial and the Free sheet counter, remembered per computer.

app.db holds the trial ("trial") and the Free sheet counter ("sheetCount"). Deleting or replacing app.db (or restoring an old copy of it) used to
wipe both. So a second small file is kept OUTSIDE the data folder, in `%PROGRAMDATA%\\Katuwang\\`, named from the Machine ID. license_state
rebuilds whatever app.db lost from it, and writes to it whatever app.db knows.

  - The file holds the trial start day and the counted sheet keys, plus a MAC made from the full Machine ID. A marker copied from another
    PC, or edited by hand, fails the MAC and is ignored (and then overwritten from app.db). It is a speed bump against casual reset, not a lock.
  - Everything here fails soft: no folder, no permission, a damaged file, an unreadable Machine ID all mean "no marker" and the app behaves as
    before. Nothing here may ever stop the app from opening or a sheet from being saved.
  - Not stopped (accepted, like the Machine ID itself): someone who deletes the marker AND app.db together, reinstalls Windows (new Machine ID),
    or patches the program.
Pure functions with no Flask and no database, so the tests can use them directly.
"""
import hashlib
import hmac
import json
import os
from datetime import date
from pathlib import Path

SALT = "katuwang-device-marker-v1"
FOLDER = "Katuwang"
VERSION = 1
MAX_BUCKETS, MAX_KEYS, MAX_KEY_CHARS = 200, 5000, 80  # a damaged or hostile file cannot make the app read without end


def folder(config=None, env=None):
    """The folder of the marker, or None when there is none (not Windows, and no test folder). Tests set config["MARKER_DIR"]; without it a test run
    never touches the real ProgramData."""
    config = config or {}
    if config.get("MARKER_DIR"):
        return Path(config["MARKER_DIR"])
    if config.get("TESTING"):
        return None
    env = os.environ if env is None else env
    base = env.get("PROGRAMDATA") or (r"C:\ProgramData" if os.name == "nt" else "")
    return Path(base) / FOLDER if base else None


def path_for(config, machine):
    """The marker file of this Machine ID, or None. The file name is a hash, so the Machine ID itself is not written in the name."""
    where = folder(config)
    if where is None or not machine:
        return None
    return where / ("device-" + hashlib.sha256(f"{SALT}|name|{machine}".encode("utf-8")).hexdigest()[:16] + ".dat")


# ---------------------------------------------------------------- what is kept
def clean_trial(record):
    """{"startedOn": day} when the record holds a real day, else None."""
    try:
        return {"startedOn": date.fromisoformat(record["startedOn"]).isoformat()}
    except (TypeError, KeyError, ValueError):
        return None


def clean_sheets(record):
    """{bucket: [keys]} keeping only buckets that are a list of short texts. Same shape as the "sheetCount" setting."""
    out = {}
    if not isinstance(record, dict):
        return out
    for bucket, keys in record.items():
        if isinstance(bucket, str) and isinstance(keys, list) and len(out) < MAX_BUCKETS:
            out[bucket] = [k for k in keys if isinstance(k, str) and len(k) <= MAX_KEY_CHARS][:MAX_KEYS]
    return out


def earlier_trial(a, b):
    """Of two cleaned trial records (either may be None) the one that started first: the trial can only be used up, never given back."""
    if a and b:
        return a if a["startedOn"] <= b["startedOn"] else b
    return a or b


def merge_sheets(a, b):
    """Union per bucket, the keys of `a` first. A counted sheet stays counted."""
    out = {bucket: list(keys) for bucket, keys in a.items()}
    for bucket, keys in b.items():
        have = out.setdefault(bucket, [])
        seen = set(have)
        have.extend(k for k in keys if k not in seen and not seen.add(k))
    return out


# ---------------------------------------------------------------- the file
def _mac(machine, body):
    text = json.dumps(body, sort_keys=True, separators=(",", ":"))
    return hmac.new(f"{SALT}|mac|{machine}".encode("utf-8"), text.encode("utf-8"), hashlib.sha256).hexdigest()


def read(path, machine):
    """{"trial": cleaned or None, "sheets": cleaned} or None when there is no file, it cannot be read, it is damaged, or it was made for another PC."""
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        body = {"v": data["v"], "trial": data["trial"], "sheets": data["sheets"]}
        if data["v"] != VERSION or not hmac.compare_digest(str(data["mac"]), _mac(machine, body)):
            return None
        return {"trial": clean_trial(data["trial"]), "sheets": clean_sheets(data["sheets"])}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def write(path, machine, trial, sheets):
    """Save the marker (the file is replaced in one step). True when it was written; False when the folder cannot be used."""
    body = {"v": VERSION, "trial": trial, "sheets": sheets}
    try:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        temp = Path(str(path) + ".tmp")
        with open(temp, "w", encoding="utf-8") as f:
            json.dump({**body, "mac": _mac(machine, body)}, f, sort_keys=True, separators=(",", ":"))
        os.replace(temp, path)
        return True
    except OSError:
        return False
