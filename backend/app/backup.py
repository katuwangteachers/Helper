"""Whole-app backup and restore (plan "accounts", A9b).

  POST /api/backup           the backup file (a .zip) of everything: the school, the settings and EVERY school year
  POST /api/backup/inspect   look inside a backup file (what years, how many classes ...) and check it. Changes nothing.
  POST /api/backup/restore   replace everything with a backup file. Asks for the password again.

The file: `manifest.json` (what is inside, SHA-256 of every file), `app.json` (school with its logo, settings, the list of years)
and `years/sy-NNNN.db` (one consistent SQLite copy per year). It holds NO account, password, recovery code, session or audit list:
a restore keeps THIS computer's sign-in. The file is not encrypted (plan decision 4a): keep it as private as the learner list.
The checksums catch a damaged or cut-off file, not a file that someone rebuilt on purpose.

Restore order: password, then check the whole file in a staging folder (nothing real is touched), then a safety backup of what is
there now (`backups/before-restore-<time>.zip`), then swap the year files and the app.db rows. If a step fails, the old files go back.
"""

import base64
import binascii
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from flask import Blueprint, jsonify, request, send_file

from .appdata import FIELDS, LOGO_TYPES, MAX_LOGO, SETTING_KEYS, setting_limit
from .legacy import STORES as LEGACY_STORES, Report, build as build_legacy
from .appdb import APP_SCHEMA_VERSION, app_db_path, backup_database, backups_dir, get_app_db
from .auth import account_row, audit, check_secret, error, iso, locked_seconds, now, record_failure, text_of, too_many
from .storage import check_file
from .years import FILE_RE, MAX_YEARS, YearError, create_year_file, label_problem, list_years, need_modern_sqlite, year_path, years_dir
from .yearschema import YEAR_SCHEMA_VERSION

backup = Blueprint("backup", __name__, url_prefix="/api/backup")

FORMAT, FORMAT_VERSION = "katuwang-backup", 2
MAX_UPLOAD = 400 * 1024 * 1024        # the whole file
MAX_MEMBER = 300 * 1024 * 1024        # one year file, unpacked
MAX_UNPACKED = 1024 * 1024 * 1024     # everything, unpacked (a zip bomb stops here)
MAX_YEAR_COUNT = 60
SMALL_JSON = 8 * 1024 * 1024
RATIO = 200                           # a member that unpacks to more than 200 times its packed size is refused
EXTRA_SETTINGS = ("currentYear", "yearFileCounter")
YEAR_TABLES = ("class", "learner", "test")  # a year file must hold at least these
MEMBER_RE = re.compile(r"manifest\.json|app\.json|years/sy-[0-9]{4}\.db")


class BackupError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


@backup.errorhandler(BackupError)
def _bad(e):
    return jsonify(error=e.message, code=e.code), e.status


def stamp():
    return iso(now()).replace(":", "").replace("-", "")[:15]


# ================================================================ making a backup
def app_part(db):
    row = db.execute("SELECT * FROM school WHERE id = 1").fetchone()
    school = {name: (row[col] if row else "") for name, col, _ in FIELDS}
    school["logo"] = base64.b64encode(row["logo"]).decode("ascii") if row and row["logo"] is not None else None
    school["logoType"] = row["logo_type"] if row and row["logo"] is not None else None
    settings = {}
    for key in (*SETTING_KEYS, *EXTRA_SETTINGS):
        r = db.execute("SELECT value FROM setting WHERE key = ?", (key,)).fetchone()
        if r:
            settings[key] = json.loads(r["value"])
    years = [{"id": r["id"], "label": r["label"], "file": r["file"], "status": r["status"], "carriedFrom": r["carried_from"], "createdAt": r["created_at"]}
             for r in list_years(db)]
    return {"school": school, "settings": settings, "years": years}


def year_counts(path):
    db = sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True, timeout=10)
    try:  # table names are the fixed YEAR_TABLES, never request text
        return {t: db.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0] for t in YEAR_TABLES}
    finally:
        db.close()


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build_backup_zip(db, target, work):
    """Writes the backup zip to the open binary file `target`. `work` is a scratch folder. Returns the manifest."""
    need_modern_sqlite()
    app = app_part(db)
    files, summary = {}, []
    members = []  # (name, path)
    app_json = Path(work) / "app.json"
    app_json.write_text(json.dumps(app, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    members.append(("app.json", app_json))
    for year in app["years"]:
        source = year_path(year["file"])
        if not source.is_file():
            raise BackupError("year_file_missing", f"The file of school year {year['label']} is missing, so a complete backup cannot be made. Restore it from an older backup first.", 409)
        copy = Path(work) / year["file"]
        src = sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True, timeout=30)
        try:
            backup_database(src, copy)  # the online backup: a plain copy of a database in use can be damaged
        finally:
            src.close()
        counts = year_counts(copy)
        summary.append({"label": year["label"], "status": year["status"], "classes": counts["class"], "learners": counts["learner"], "tests": counts["test"]})
        members.append((f"years/{year['file']}", copy))
    for name, path in members:
        files[name] = {"sha256": sha256_of(path), "bytes": path.stat().st_size}
    manifest = {"format": FORMAT, "version": FORMAT_VERSION, "createdAt": iso(now()), "appSchema": APP_SCHEMA_VERSION,
                "yearSchema": YEAR_SCHEMA_VERSION, "school": app["school"]["schoolName"], "years": summary, "files": files}
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=1))
        for name, path in members:
            z.write(path, name)
    return manifest


# ================================================================ reading and checking a backup file
def clean_member_name(info):
    n = info.filename
    if not MEMBER_RE.fullmatch(n) or info.is_dir() or (info.flag_bits & 0x1):
        raise BackupError("bad_backup", "This is not a Katuwang backup file, or it was changed.")
    return n


def unpack(upload, folder):
    """Check a zip and write its three kinds of file into `folder`. Returns {member name: path}. Nothing leaves `folder`."""
    try:
        z = zipfile.ZipFile(upload)
    except (zipfile.BadZipFile, OSError, ValueError):
        raise BackupError("not_a_backup", "This is not a Katuwang backup file.")
    with z:
        infos = z.infolist()
        if not 2 <= len(infos) <= MAX_YEAR_COUNT + 2:
            raise BackupError("bad_backup", "This is not a Katuwang backup file.")
        names = [clean_member_name(i) for i in infos]
        if len(set(names)) != len(names) or "manifest.json" not in names or "app.json" not in names:
            raise BackupError("bad_backup", "This is not a Katuwang backup file, or part of it is missing.")
        total = 0
        for i in infos:
            cap = SMALL_JSON if i.filename.endswith(".json") else MAX_MEMBER
            total += i.file_size
            if i.file_size > cap or total > MAX_UNPACKED or (i.compress_size and i.file_size / i.compress_size > RATIO and i.file_size > 1 << 20):
                raise BackupError("too_big", "This backup file is too large to be a Katuwang backup.", 413)
        out = {}
        for i in infos:
            path = Path(folder) / i.filename.replace("/", "__")  # flat names: a member can never choose a folder
            written = 0
            try:
                with z.open(i) as src, open(path, "wb") as dst:
                    while True:
                        chunk = src.read(1 << 20)
                        if not chunk:
                            break
                        written += len(chunk)
                        if written > i.file_size:
                            raise BackupError("bad_backup", "This backup file is damaged.")
                        dst.write(chunk)
            except (zipfile.BadZipFile, RuntimeError, OSError, EOFError):
                raise BackupError("damaged", "This backup file is damaged (it may have been cut off while it was copied). Try the copy again, or another backup.")
            out[i.filename] = path
        return out


def read_json(path, what):
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise BackupError("bad_backup", f"The {what} in this backup is damaged.")
    if not isinstance(value, dict):
        raise BackupError("bad_backup", f"The {what} in this backup is damaged.")
    return value


def plain_text(value, field, high):
    if not isinstance(value, str) or len(value) > high or any(ord(c) < 32 or 0xD800 <= ord(c) <= 0xDFFF or 0x202A <= ord(c) <= 0x202E for c in value):
        raise BackupError("bad_backup", f"The backup holds a value that is not allowed ({field}).")
    return value


def check_app_part(app):
    """Validate app.json strictly (it comes from a file, so nothing is trusted). Returns a clean copy."""
    if set(app) != {"school", "settings", "years"}:
        raise BackupError("bad_backup", "The data in this backup is damaged.")
    school, settings, years = app["school"], app["settings"], app["years"]
    if not isinstance(school, dict) or not isinstance(settings, dict) or not isinstance(years, list):
        raise BackupError("bad_backup", "The data in this backup is damaged.")
    clean_school = {name: plain_text(school.get(name, ""), name, high) for name, _, high in FIELDS}
    sid = clean_school["schoolId"]
    if sid and not any(c.isdigit() for c in sid):
        raise BackupError("bad_backup", "The School ID in this backup is not valid.")
    logo, logo_type = school.get("logo"), None
    if logo is not None:
        try:
            logo = base64.b64decode(logo, validate=True) if isinstance(logo, str) else None
        except (binascii.Error, ValueError):
            logo = None
        if not logo or len(logo) > MAX_LOGO:
            raise BackupError("bad_backup", "The school logo in this backup is not valid.")
        logo_type = next((t for t, magic in LOGO_TYPES if logo.startswith(magic)), None)
        if logo_type is None:
            raise BackupError("bad_backup", "The school logo in this backup is not a PNG or JPEG picture.")
    clean_settings = {}
    for key, value in settings.items():
        if key not in SETTING_KEYS and key not in EXTRA_SETTINGS:
            raise BackupError("bad_backup", "The settings in this backup are not valid.")
        encoded = json.dumps(value, ensure_ascii=False)
        if len(encoded) > setting_limit(key):
            raise BackupError("bad_backup", "A setting in this backup is too large.")
        clean_settings[key] = encoded
    if len(years) > MAX_YEAR_COUNT:
        raise BackupError("bad_backup", "This backup holds too many school years.")
    clean_years, ids, labels, files = [], set(), set(), set()
    for y in years:
        if not isinstance(y, dict) or set(y) != {"id", "label", "file", "status", "carriedFrom", "createdAt"}:
            raise BackupError("bad_backup", "The list of school years in this backup is damaged.")
        yid, label, file, status = y["id"], y["label"], y["file"], y["status"]
        if type(yid) is not int or not 1 <= yid <= 10**9 or yid in ids:
            raise BackupError("bad_backup", "The list of school years in this backup is damaged.")
        if not isinstance(label, str) or label_problem(label) or label in labels:
            raise BackupError("bad_backup", "The list of school years in this backup is damaged.")
        if not isinstance(file, str) or not FILE_RE.fullmatch(file) or file in files or status not in ("active", "archived"):
            raise BackupError("bad_backup", "The list of school years in this backup is damaged.")
        created = plain_text(y["createdAt"], "createdAt", 40)
        try:
            datetime.fromisoformat(created)
        except ValueError:
            raise BackupError("bad_backup", "The list of school years in this backup is damaged.")
        ids.add(yid), labels.add(label), files.add(file)
        clean_years.append({"id": yid, "label": label, "file": file, "status": status, "carriedFrom": y["carriedFrom"], "createdAt": created})
    for y in clean_years:
        c = y["carriedFrom"]
        if c is not None and (type(c) is not int or c not in ids or c == y["id"]):
            y["carriedFrom"] = None  # a link to a year that is not in the file is dropped, not a reason to refuse
    return {"school": clean_school, "logo": logo, "logoType": logo_type, "settings": clean_settings, "years": clean_years}


def stage_years(app, paths):
    """Check every year file ({file name: path}): SQLite checks, schema version, the three tables. Returns {file name: path}."""
    staged = {}
    for y in app["years"]:
        path = paths[y["file"]]
        result = check_file(path, YEAR_SCHEMA_VERSION)
        if not result["ok"]:
            raise BackupError("year_damaged", f"The data of school year {y['label']} in this backup is damaged: {result['problems'][0]}")
        db = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
        try:
            names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            version = db.execute("PRAGMA user_version").fetchone()[0]
        finally:
            db.close()
        if not set(YEAR_TABLES) <= names or version < 1:
            raise BackupError("year_damaged", f"The file of school year {y['label']} in this backup is not a Katuwang school year.")
        staged[y["file"]] = path
    return staged


def open_backup(upload, work):
    """Unpack, verify checksums and check every part. Returns (manifest, clean app part, {year file name: staged path})."""
    members = unpack(upload, work)
    manifest = read_json(members["manifest.json"], "list of contents")
    if manifest.get("format") != FORMAT:
        raise BackupError("not_a_backup", "This is not a Katuwang backup file.")
    version = manifest.get("version")
    if type(version) is not int or version < 1:
        raise BackupError("bad_backup", "This backup file is damaged.")
    if version > FORMAT_VERSION or (manifest.get("yearSchema") or 0) > YEAR_SCHEMA_VERSION or (manifest.get("appSchema") or 0) > APP_SCHEMA_VERSION:
        raise BackupError("too_new", "This backup was made by a newer Katuwang. Update the app, then try again.", 409)
    listed = manifest.get("files")
    if not isinstance(listed, dict) or set(listed) != set(members) - {"manifest.json"}:
        raise BackupError("bad_backup", "The contents of this backup do not match its list. It may have been changed or cut off.")
    for name, info in listed.items():
        if not isinstance(info, dict) or sha256_of(members[name]) != info.get("sha256"):
            raise BackupError("checksum", "This backup file is damaged: a part of it does not match its checksum. Try another copy.")
    app = check_app_part(read_json(members["app.json"], "school data"))
    wanted = {f"years/{y['file']}" for y in app["years"]}
    if wanted != set(listed) - {"app.json"}:
        raise BackupError("bad_backup", "The school years listed in this backup do not match the files in it.")
    staged = stage_years(app, {y["file"]: members[f"years/{y['file']}"] for y in app["years"]})
    return manifest, app, staged


def old_part(report):
    """For an old-style file: say so, and what the move fixed or left out (the A7 report)."""
    return {} if report is None else {"oldFormat": True, "problems": report["problems"], "moreProblems": report["moreProblems"], "found": report["legacy"], "moved": report["imported"], "skipped": report["skipped"]}


def describe(manifest, app, staged):
    years = []
    for y in app["years"]:
        c = year_counts(staged[y["file"]])
        years.append({"label": y["label"], "status": y["status"], "classes": c["class"], "learners": c["learner"], "tests": c["test"]})
    return {"createdAt": manifest.get("createdAt", ""), "school": app["school"]["schoolName"], "schoolId": app["school"]["schoolId"], "years": years, "hasLogo": app["logo"] is not None}


# ================================================================ an old-style backup (.katuwang, one JSON file)
MAX_LEGACY = 200 * 1024 * 1024
OLD_STORES = ("classes", "learners", "tests", "scores", "scans", "meta", "profile")


def read_old_file(upload):
    """The old file is plain JSON { app: 'katuwang', version, savedAt, data: { store: [rows] } }. Checked like the screens used to."""
    raw = upload.read(MAX_LEGACY + 1)
    if len(raw) > MAX_LEGACY:
        raise BackupError("too_big", "This file is too large to be a Katuwang backup.", 413)
    try:
        snap = json.loads(raw.decode("utf-8-sig"))
    except (ValueError, RecursionError):
        snap = None
    if not isinstance(snap, dict) or snap.get("app") != "katuwang" or not isinstance(snap.get("data"), dict):
        raise BackupError("not_a_backup", "This is not a Katuwang backup file.")
    version = snap.get("version")
    if version is not None and (type(version) is not int or version > 1):
        raise BackupError("too_new", "This backup was made by a newer Katuwang. Update the app, then try again.", 409)
    data = {}
    for store in OLD_STORES:
        rows = snap["data"].get(store, [])
        if not isinstance(rows, list) or any(not isinstance(r, dict) or not isinstance(r.get("id"), str) or not r["id"] for r in rows):
            raise BackupError("bad_backup", "This backup file is damaged.")
        data[store] = rows
    saved = snap.get("savedAt")
    return data, (saved if isinstance(saved, str) and len(saved) <= 40 else "")


def open_legacy(upload, work):
    """Old file -> the same pieces open_backup returns, by running the A7 move into year files in `work`. Returns (manifest, app, staged, report)."""
    data, saved = read_old_file(upload)
    rep = Report()
    counter = iter(range(1, MAX_YEAR_COUNT + 2))
    names = {}

    def make(label):
        name = f"sy-{next(counter):04d}.db"
        path = Path(work) / name
        create_year_file(path)
        names[label] = name
        return path

    try:
        files, school, settings, current = build_legacy(data, make, rep)
    except RuntimeError as e:
        raise BackupError("bad_backup", str(e))
    if not files and not school.get("school_name") and not settings:
        raise BackupError("empty_backup", "This backup has nothing in it, so restoring it would only erase your data.")
    when = iso(now())
    labels = sorted(files)
    years = [{"id": i + 1, "label": label, "file": names[label], "status": "active", "carriedFrom": None, "createdAt": when} for i, label in enumerate(labels)]
    logo = school.get("logo")
    app_json = {
        "school": {**{name: school.get(col, "") for name, col, _ in FIELDS},
                   "logo": base64.b64encode(logo).decode("ascii") if logo else None, "logoType": school.get("logo_type") if logo else None},
        "settings": {**settings, **({"currentYear": labels.index(current) + 1} if current in labels else {})},
        "years": years,
    }
    app = check_app_part(app_json)  # the same strict check as for a file
    staged = stage_years(app, {y["file"]: files[y["label"]] for y in app["years"]})
    return {"createdAt": saved}, app, staged, rep.as_dict()


def open_any(upload, work):
    """A new .zip backup or an old .katuwang file. Returns (manifest, app, staged, old-file report or None)."""
    head = upload.read(2)
    upload.seek(0)
    if head == b"PK":
        return (*open_backup(upload, work), None)
    return open_legacy(upload, work)


# ================================================================ routes
def uploaded_file():
    if (request.content_length or 0) > MAX_UPLOAD:
        raise BackupError("too_big", "This file is too large to be a Katuwang backup.", 413)
    f = request.files.get("file")
    if f is None:
        raise BackupError("no_file", "Choose a backup file first.")
    return f.stream


def make_backup_file(name):
    """The same whole-app backup as /api/backup, saved as backups/<name>-<time>.zip (the update makes one before it replaces the program). Returns the path."""
    db = get_app_db()
    folder = backups_dir()
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"{name}-{stamp()}.zip"
    try:
        with open(target, "wb") as out, tempfile.TemporaryDirectory(prefix="katuwang-backup-") as work:
            build_backup_zip(db, out, work)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return target


@backup.post("")
def make_backup():
    db = get_app_db()
    target = tempfile.TemporaryFile()  # anonymous: gone as soon as it is closed
    try:
        with tempfile.TemporaryDirectory(prefix="katuwang-backup-") as work:
            manifest = build_backup_zip(db, target, work)
        audit(db, "backup", f"{len(manifest['years'])} school years")
        db.execute("INSERT INTO setting(key, value) VALUES ('lastBackup', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(manifest["createdAt"]),))
        target.seek(0)
        name = "katuwang-backup-" + now().astimezone().strftime("%Y-%m-%d-%H%M") + ".zip"
        response = send_file(target, mimetype="application/zip", as_attachment=True, download_name=name)
        response.headers["Cache-Control"] = "no-store"
        response.call_on_close(target.close)
        return response
    except Exception:
        target.close()
        raise


@backup.post("/inspect")
def inspect():
    stream = uploaded_file()
    with tempfile.TemporaryDirectory(prefix="katuwang-inspect-") as work:
        manifest, app, staged, report = open_any(stream, work)
        return jsonify(ok=True, **describe(manifest, app, staged), **old_part(report))


def swap_in(db, app, staged):
    """Replace the year files and the app.db rows. On any failure the old files go back and the rows roll back."""
    folder = years_dir()
    trash = Path(tempfile.mkdtemp(prefix=".replaced-", dir=folder))
    placed, moved = [], []
    try:
        for old in sorted(folder.glob("sy-[0-9][0-9][0-9][0-9].db*")):  # includes -wal and -shm: a leftover one would damage the new file
            shutil.move(str(old), str(trash / old.name))
            moved.append(old.name)
        for name, path in staged.items():
            shutil.copyfile(path, folder / name)
            placed.append(name)
        db.execute("BEGIN IMMEDIATE")
        try:
            top = max((int(y["file"][3:7]) for y in app["years"]), default=0)
            row = db.execute("SELECT value FROM setting WHERE key = 'yearFileCounter'").fetchone()
            old_counter = json.loads(row["value"]) if row else 0
            counter = max(top, old_counter if isinstance(old_counter, int) else 0)  # a number is never handed out twice
            db.execute("DELETE FROM school_year")
            for y in app["years"]:
                db.execute("INSERT INTO school_year(id, label, file, status, carried_from, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
                           (y["id"], y["label"], y["file"], y["status"], y["createdAt"]))
            for y in app["years"]:
                if y["carriedFrom"] is not None:
                    db.execute("UPDATE school_year SET carried_from = ? WHERE id = ?", (y["carriedFrom"], y["id"]))
            s, ph = app["school"], ", ".join("?" * len(FIELDS))
            cols = [col for _, col, _ in FIELDS]
            db.execute(f"INSERT INTO school(id, {', '.join(cols)}, logo, logo_type, updated_at) VALUES (1, {ph}, ?, ?, ?) "  # column names come from FIELDS above
                       f"ON CONFLICT(id) DO UPDATE SET {', '.join(c + ' = excluded.' + c for c in cols)}, logo = excluded.logo, logo_type = excluded.logo_type, updated_at = excluded.updated_at",
                       (*[s[name] for name, _, _ in FIELDS], app["logo"], app["logoType"], iso(now())))
            for key in (*SETTING_KEYS, *EXTRA_SETTINGS):
                db.execute("DELETE FROM setting WHERE key = ?", (key,))
            for key, value in app["settings"].items():
                if key == "yearFileCounter":
                    continue
                if key == "currentYear" and json.loads(value) not in {y["id"] for y in app["years"]}:
                    continue
                db.execute("INSERT INTO setting(key, value) VALUES (?, ?)", (key, value))
            db.execute("INSERT INTO setting(key, value) VALUES ('yearFileCounter', ?)", (str(counter),))
            audit(db, "restore", f"{len(app['years'])} school years")
            db.execute("COMMIT")
        except Exception:
            db.execute("ROLLBACK")
            raise
    except Exception:
        for name in placed:
            (folder / name).unlink(missing_ok=True)
            for ext in ("-wal", "-shm"):
                (folder / (name + ext)).unlink(missing_ok=True)
        for name in moved:
            shutil.move(str(trash / name), str(folder / name))
        shutil.rmtree(trash, ignore_errors=True)
        raise
    shutil.rmtree(trash, ignore_errors=True)  # the safety backup holds all of it


@backup.post("/restore")
def restore():
    db = get_app_db()
    row = account_row(db)
    if row["must_change"]:
        return error("setup_required", "Finish the first-time setup first.", 403)
    if locked_seconds(row):
        return too_many(row)
    stream = uploaded_file()
    password = text_of(request.form.get("password"), 300)
    if not check_secret(password, row["pw_hash"], row["pw_salt"], json.loads(row["pw_params"])):
        pause = record_failure(db)
        out = {"error": "The password is not right.", "code": "wrong_password"}
        if pause:
            out["retryAfter"] = pause
        return jsonify(out), 401
    db.execute("UPDATE account SET failed_count = 0, locked_until = NULL WHERE id = 1")
    with tempfile.TemporaryDirectory(prefix="katuwang-restore-") as work:
        manifest, app, staged, report = open_any(stream, work)  # a bad file stops here, nothing real has been touched
        safety = backups_dir() / f"before-restore-{stamp()}.zip"
        safety.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="katuwang-safety-") as safety_work, open(safety, "wb") as f:
            try:
                build_backup_zip(db, f, safety_work)
            except BackupError:
                f.close()
                safety.unlink(missing_ok=True)
                raise BackupError("safety_failed", "Katuwang could not make a safety copy of what you have now, so nothing was changed. Run the health check first.", 409)
        swap_in(db, app, staged)
        return jsonify(ok=True, safetyCopy=safety.name, **describe(manifest, app, staged), **old_part(report))
