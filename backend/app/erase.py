"""comply C4 (item 20): "Erase all data on this device".

  POST /api/erase    {"password": "...", "confirm": "ERASE"}

Removes everything the teacher entered, on this computer only:
  - every school-year database file (classes, learners, tests, answer-sheet pictures, scores, class records), also stray `sy-*.db` files;
  - the old single database (katuwang.sqlite3) if it is still there;
  - the files in the backups folder (the copies the app made itself, for example before deleting a school year);
  - the school profile and logo, and the saved settings (subjects, grade table, competency bank, templates, last backup date ...).
It keeps what the program needs to run and what is not school data: the account (username, password hash), the license and trial,
the language, the Terms/Privacy acceptance, the idle time and the sign-in history. A new empty school year is made when the app is opened again.

The password is checked like in "change password" (a wrong try counts toward the sign-in pause). A backup is NOT made here: the screen offers
one first, and the teacher keeps that file. Files are deleted, not overwritten: a file-recovery tool could still find parts of them
until the disk reuses the space (said in the pop-up and the privacy policy).
"""

import re
from pathlib import Path

from flask import Blueprint, current_app, jsonify

from .appdata import SETTING_KEYS
from .appdb import backups_dir, get_app_db
from .auth import account_row, audit, check_secret, error, json_body, locked_seconds, record_failure, text_of, too_many
from .years import sibling_files, year_path, years_dir

import json

erase = Blueprint("erase", __name__, url_prefix="/api/erase")

KEEP_SETTINGS = ("lang", "legalAccepted")   # the other keys of SETTING_KEYS are school content and go
YEAR_FILE = re.compile(r"^sy-\d{4}\.db$")
BACKUP_SUFFIXES = (".db", ".db-wal", ".db-shm", ".katuwang", ".zip", ".sqlite3")
CONFIRM_WORD = "ERASE"


def year_files(db):
    names = {r["file"] for r in db.execute("SELECT file FROM school_year")}
    names |= {p.name for p in years_dir().glob("sy-*.db") if YEAR_FILE.match(p.name)}   # files no row points to
    return [year_path(n) for n in sorted(names) if YEAR_FILE.match(n)]


def backup_files():
    folder = backups_dir()
    if not folder.is_dir():
        return []
    return [p for p in folder.iterdir() if p.is_file() and p.name.endswith(BACKUP_SUFFIXES)]


def wipe(paths):
    """Delete every path that exists. Returns (deleted count, names that could not be deleted)."""
    done, left = 0, []
    for p in paths:
        if not p.exists():
            continue
        try:
            p.unlink()
            done += 1
        except OSError:
            left.append(p.name)
    return done, left


@erase.post("")
def erase_everything():
    db = get_app_db()
    row = account_row(db)
    if row["must_change"]:
        return error("setup_required", "Finish the first-time setup first.", 403)
    if locked_seconds(row):
        return too_many(row)
    body = json_body()
    if body.get("confirm") != CONFIRM_WORD:
        return error("confirm_word", f"Type {CONFIRM_WORD} to confirm.", 400)
    if not check_secret(text_of(body.get("password"), 300), row["pw_hash"], row["pw_salt"], json.loads(row["pw_params"])):
        pause = record_failure(db)
        out = {"error": "The password is not right.", "code": "wrong_password"}
        if pause:
            out["retryAfter"] = pause
        return jsonify(out), 401

    years = year_files(db)
    year_count = db.execute("SELECT COUNT(*) FROM school_year").fetchone()[0]
    drop = [k for k in SETTING_KEYS if k not in KEEP_SETTINGS]
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute("UPDATE account SET failed_count = 0, locked_until = NULL WHERE id = 1")
        db.execute("DELETE FROM school_year")
        db.execute("DELETE FROM setting WHERE key IN (%s)" % ",".join("?" * len(drop)), drop)   # placeholders only
        db.execute("DELETE FROM school")   # the profile row is made again by the next save
        audit(db, "year_deleted", f"ALL DATA ERASED ({year_count} school years)")   # the audit list allows only fixed actions; no schema change needed
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise

    paths = [p2 for p in years for p2 in sibling_files(p)]
    legacy = Path(current_app.config["DATABASE"])
    paths += sibling_files(legacy)
    paths += backup_files()
    done, left = wipe(paths)
    try:
        db.execute("VACUUM")   # so the removed rows (names, logo picture) do not stay inside app.db
    except Exception:
        pass
    return jsonify(ok=True, years=year_count, files=done, left=left)
