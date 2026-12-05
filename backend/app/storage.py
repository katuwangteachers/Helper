"""Where the data lives, and a read-only health check of every data file (plan "accounts", A9).

Folder rule for the packaged .exe (a portable folder, the .exe itself never holds data):
  1. `data/` next to Katuwang.exe, when it already holds data, or when it is new and the folder can be written to;
  2. the folder of an earlier install (`%LOCALAPPDATA%\\Katuwang`) when that holds data and the portable one does not
     (nothing is moved behind the teacher's back, so nobody opens the app and finds it empty);
  3. `%LOCALAPPDATA%\\Katuwang` when the portable folder cannot be written (for example under Program Files).
A portable folder that holds data but cannot be written is an ERROR, never a silent switch to another folder
(that would show an empty app and split the data in two).
`KATUWANG_DB_PATH` still wins (tests, special setups). From source, the folder is `data/` in the project.
"""

import os
import sqlite3
import sys
import tempfile
from pathlib import Path

from flask import Blueprint, current_app, jsonify

from .appdb import APP_SCHEMA_VERSION, app_db_path, backups_dir, get_app_db
from .yearschema import YEAR_SCHEMA_VERSION

storage = Blueprint("storage", __name__, url_prefix="/api/storage")

DATA_FOLDER = "data"
LEGACY_FILE = "katuwang.sqlite3"
APP_FILE = "app.db"


class StorageError(RuntimeError):
    """Something about the data folder the person can understand and act on."""


def folder_has_data(folder):
    folder = Path(folder)
    return (folder / APP_FILE).is_file() or (folder / LEGACY_FILE).is_file()


def can_write(folder):
    """True when a file can really be created in the folder (made if missing). Looks at the disk, not at permission bits."""
    try:
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".write-test-", delete=True):
            pass
        return True
    except OSError:
        return False


def local_app_folder(env=None, home=None):
    env = os.environ if env is None else env
    base = env.get("LOCALAPPDATA")
    if base:
        return Path(base) / "Katuwang"
    return Path(home or Path.home()) / ".local" / "share" / "Katuwang"


def choose_data_dir(frozen=None, exe_dir=None, env=None, home=None, project_root=None, writable=can_write):
    """Returns (folder, kind, note). kind: override | project | portable | earlier_install | fallback."""
    env = os.environ if env is None else env
    frozen = getattr(sys, "frozen", False) if frozen is None else frozen
    override = env.get("KATUWANG_DB_PATH")
    if override:
        return Path(override).expanduser().resolve().parent, "override", "Set by KATUWANG_DB_PATH."
    if not frozen:
        root = Path(project_root) if project_root else Path(__file__).resolve().parents[2]
        return root / DATA_FOLDER, "project", "The data folder of the project."

    exe_dir = Path(exe_dir) if exe_dir else Path(sys.executable).resolve().parent
    portable = exe_dir / DATA_FOLDER
    local = local_app_folder(env, home)
    if folder_has_data(portable):
        if not writable(portable):
            raise StorageError(
                f"Katuwang cannot write to its data folder ({portable}). Move the whole Katuwang folder to a place you can write to, "
                "such as Documents, and open it again. Your data is safe."
            )
        return portable, "portable", "The data folder next to Katuwang.exe."
    if folder_has_data(local):
        return local, "earlier_install", "Your data is still in the folder an earlier Katuwang used. Copy it into the data folder next to Katuwang.exe to make the app portable."
    if writable(portable):
        return portable, "portable", "The data folder next to Katuwang.exe."
    if writable(local):
        return local, "fallback", "The folder next to Katuwang.exe cannot be written to, so the data is kept in your user folder."
    raise StorageError(f"Katuwang has nowhere to keep its data: neither {portable} nor {local} can be written to. Move the Katuwang folder to Documents and open it again.")


# ---------------------------------------------------------------- health check (reads only)
def open_readonly(path):
    return sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True, timeout=10)


def check_file(path, latest):
    """One data file: can it be opened, is it internally sound, do all links between rows hold, is it too new. Never changes it."""
    problems, version = [], None
    try:
        db = open_readonly(path)
    except (sqlite3.Error, OSError, ValueError):
        return {"ok": False, "version": None, "problems": ["The file cannot be opened."]}
    try:
        try:
            first = db.execute("PRAGMA integrity_check(5)").fetchall()
            if [r[0] for r in first] != ["ok"]:
                problems.append("The file is damaged inside.")
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if version > latest:
                problems.append("It was made by a newer Katuwang.")
            if not problems:
                broken = db.execute("PRAGMA foreign_key_check").fetchmany(5)
                if broken:
                    tables = sorted({str(r[0]) for r in broken})
                    problems.append("Some records point at something that is gone (" + ", ".join(tables) + ").")
        except sqlite3.DatabaseError:
            problems.append("The file is not a readable database.")
    finally:
        db.close()
    return {"ok": not problems, "version": version, "problems": problems}


def year_rows(app_db):
    try:
        return app_db.execute("SELECT id, label, file FROM school_year ORDER BY label, id").fetchall()
    except sqlite3.DatabaseError:
        return []


def check_all():
    from .years import FILE_RE, YearError, year_path, years_dir
    app_path = app_db_path()
    files = [{"name": APP_FILE, "label": None, **(check_file(app_path, APP_SCHEMA_VERSION) if app_path.is_file()
                                                   else {"ok": False, "version": None, "problems": ["The main data file is missing."]})}]
    known = set()
    for row in year_rows(get_app_db()):
        known.add(row["file"])
        try:
            path = year_path(row["file"])
        except YearError:
            files.append({"name": row["file"], "label": row["label"], "ok": False, "version": None, "problems": ["The file name is not valid."]})
            continue
        result = check_file(path, YEAR_SCHEMA_VERSION) if path.is_file() else {"ok": False, "version": None, "problems": ["The file of this school year is missing. Restore it from a backup."]}
        files.append({"name": row["file"], "label": row["label"], **result})
    orphans = sorted(p.name for p in years_dir().iterdir() if FILE_RE.fullmatch(p.name) and p.name not in known)
    return {"ok": all(f["ok"] for f in files), "files": files, "orphans": orphans}


def file_size(path):
    try:
        return Path(path).stat().st_size
    except OSError:
        return 0


@storage.get("")
def info():
    """Where the data is kept (the screens say it; a teacher copying the folder needs to know)."""
    from .years import years_dir
    app_path = app_db_path()
    backups = [p for p in backups_dir().glob("*.db")] if backups_dir().is_dir() else []
    rows = [{"id": r["id"], "label": r["label"], "file": r["file"], "bytes": file_size(years_dir() / r["file"])} for r in year_rows(get_app_db())]
    return jsonify(
        folder=str(app_path.parent), kind=current_app.config.get("STORAGE_KIND", "custom"), note=current_app.config.get("STORAGE_NOTE", ""),
        appBytes=file_size(app_path), years=rows, backups={"count": len(backups), "bytes": sum(file_size(p) for p in backups)},
        sqlite=sqlite3.sqlite_version,
    )


@storage.get("/check")
def check():
    """Health of every data file. Reads only; nothing is changed or repaired."""
    return jsonify(check_all())
