"""School years (plan "accounts", A4): the registry in app.db, one database file per school year, and the routes to manage them.

- app.db `school_year` lists the years. The FILE NAME of a year is generated here (sy-0001.db), never typed text, so no request can
  reach another path. It is checked again against the years folder every time a file is opened.
- Every connection to a year switches foreign keys on, brings the file to the newest schema (a copy is taken first if it has to change)
  and runs an integrity check. Archived years open read-only at the SQLite level, not just in the screens.
- "Current year" is a setting in app.db. Every other session (A6, A8) reads the current year's file through `open_year`.
- Creating a label that already exists just opens it. Deleting asks for the label and takes a backup first.
"""

import re
import secrets
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from flask import Blueprint, current_app, jsonify

from .appdb import app_db_path, backup_database, backups_dir, connect, get_app_db, run_migrations
from .auth import audit, error, get_setting, iso, json_body, now, text_of
from .yearschema import MIN_SQLITE, YEAR_MIGRATIONS, YEAR_REBUILD_STEPS, YEAR_SCHEMA_VERSION

years = Blueprint("years", __name__, url_prefix="/api/years")

LABEL_RE = re.compile(r"([0-9]{4})-([0-9]{4})")  # [0-9], not \d: \d also matches digits of other scripts
FILE_RE = re.compile(r"sy-[0-9]{4}\.db")
CARRY_MODES = ("none", "classes", "promote")
GRADES = ["K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]
MAX_YEARS = 9999


class YearError(Exception):
    """Something about a year the person can understand. `code` and `status` go to the screen."""

    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


# ---------------------------------------------------------------- folders and names
def years_dir():
    configured = current_app.config.get("YEARS_DIR")
    folder = Path(configured) if configured else app_db_path().parent / "years"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def year_path(file_name):
    """The full path of a year file. Refuses anything that is not a generated name inside the years folder."""
    if not isinstance(file_name, str) or not FILE_RE.fullmatch(file_name):
        raise YearError("bad_file", "That school year file name is not valid.", 400)
    folder = years_dir().resolve()
    path = (folder / file_name).resolve()
    if path.parent != folder:
        raise YearError("bad_file", "That school year file name is not valid.", 400)
    return path


def label_problem(label):
    m = LABEL_RE.fullmatch(label) if isinstance(label, str) else None
    if not m:
        return "Write the school year like 2026-2027."
    start, end = int(m.group(1)), int(m.group(2))
    if end != start + 1 or not 2000 <= start <= 2100:
        return "A school year runs from one year to the next, for example 2026-2027."
    return None


def next_file_name(db):
    """The next sy-NNNN.db: above every number a row, a file on disk or an earlier year ever used, so a name is never used twice."""
    used = {int(r["file"][3:7]) for r in db.execute("SELECT file FROM school_year")}
    used |= {int(p.name[3:7]) for p in years_dir().glob("sy-[0-9][0-9][0-9][0-9].db")}
    counter = get_setting(db, "yearFileCounter", 0)  # the highest number ever handed out, so a deleted year's number is not reused
    n = max(max(used, default=0), counter if isinstance(counter, int) else 0) + 1
    if n > MAX_YEARS:
        raise YearError("too_many_years", "There are too many school years.", 409)
    db.execute("INSERT INTO setting(key, value) VALUES ('yearFileCounter', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (str(n),))
    return f"sy-{n:04d}.db"


# ---------------------------------------------------------------- the registry
def year_dict(row, current_id):
    return {
        "id": row["id"], "label": row["label"], "status": row["status"], "readOnly": row["status"] == "archived",
        "carriedFrom": row["carried_from"], "createdAt": row["created_at"], "current": row["id"] == current_id,
    }


def list_years(db):
    return db.execute("SELECT * FROM school_year ORDER BY label DESC, id DESC").fetchall()


def get_year(db, year_id):
    row = db.execute("SELECT * FROM school_year WHERE id = ?", (year_id,)).fetchone() if isinstance(year_id, int) else None
    if row is None:
        raise YearError("no_such_year", "That school year does not exist.", 404)
    return row


def current_year_id(db):
    """The year every screen works in. If the saved one is gone, the newest active year (or the newest year) takes over."""
    saved = get_setting(db, "currentYear", None)
    if isinstance(saved, int) and db.execute("SELECT 1 FROM school_year WHERE id = ?", (saved,)).fetchone():
        return saved
    row = db.execute("SELECT id FROM school_year ORDER BY (status = 'active') DESC, label DESC, id DESC LIMIT 1").fetchone()
    return row["id"] if row else None


def set_current(db, year_id):
    db.execute("INSERT INTO setting(key, value) VALUES ('currentYear', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (str(int(year_id)),))


# ---------------------------------------------------------------- opening a year database
def need_modern_sqlite():
    if sqlite3.sqlite_version_info < MIN_SQLITE:
        raise YearError("sqlite_too_old", f"This computer's SQLite is version {sqlite3.sqlite_version}; Katuwang needs 3.37 or newer.", 500)


def open_year_file(path, write=True):
    """Open one year file: foreign keys on, newest schema, integrity checked. `write=False` opens it read-only at the SQLite level."""
    path = Path(path)
    need_modern_sqlite()
    if not path.is_file():
        raise YearError("year_file_missing", "The file of this school year is missing. Restore it from a backup.", 410)
    db = connect(path)
    try:
        try:
            ok = db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        except sqlite3.DatabaseError:  # not a database at all (cut off, overwritten)
            ok = False
        if not ok:
            raise YearError("year_damaged", "The data of this school year is damaged. Restore it from a backup.", 500)
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version > YEAR_SCHEMA_VERSION:
            raise YearError("year_too_new", "This school year was made by a newer Katuwang. Update the app before opening it.", 409)
        if version < YEAR_SCHEMA_VERSION:
            def before(old):
                stamp = iso(now()).replace(":", "").replace("-", "")[:15]
                backup_database(db, backups_dir() / f"{path.stem}-before-v{old + 1}-{stamp}.db")
            run_migrations(db, YEAR_MIGRATIONS, YEAR_SCHEMA_VERSION, "This school year", before, YEAR_REBUILD_STEPS)
        if not write:
            db.close()
            db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True, timeout=30, isolation_level=None)
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("PRAGMA query_only = ON")
        return db
    except Exception:
        try:
            db.close()
        except sqlite3.Error:
            pass
        raise


@contextmanager
def open_year(year_id=None, write=None):
    """`with open_year() as db:` the current year's database (or the year with this id). Archived years are read-only; asking to
    write to one raises YearError(read_only). The connection is closed on exit."""
    app_db = get_app_db()
    if year_id is None:
        year_id = current_year_id(app_db)
        if year_id is None:
            raise YearError("no_year", "There is no school year yet. Create one on the School page.", 409)
    row = get_year(app_db, year_id)
    archived = row["status"] == "archived"
    if write and archived:
        raise YearError("read_only", f"School year {row['label']} is archived. Reactivate it to change it.", 409)
    db = open_year_file(year_path(row["file"]), write=not archived if write is None else write)
    try:
        yield db
    finally:
        db.close()


# ---------------------------------------------------------------- create, archive, delete
def create_year_file(path):
    need_modern_sqlite()
    db = connect(path)
    try:
        run_migrations(db, YEAR_MIGRATIONS, YEAR_SCHEMA_VERSION, "This school year", None, YEAR_REBUILD_STEPS)
        db.execute("INSERT INTO teacher(id) VALUES (1)")
    finally:
        db.close()


def sibling_files(path):
    return [path.with_name(path.name + suffix) for suffix in ("", "-wal", "-shm")]


def promote_grade(grade):
    i = GRADES.index(grade)
    return GRADES[i + 1] if i + 1 < len(GRADES) else None  # Grade 12 leaves the school: not carried


def carry_over(source, target, mode):
    """Copy from the previous year into the new one. 'classes': the classes and the teacher, same grade. 'promote': also the learners,
    each class one grade up (Grade 12 is not carried). Classes are copied in the order they were made, so the same ones stay the first (Free: only the first 2 can be changed). Tests, scores and records are never copied. New ids, so nothing points back."""
    if mode == "none":
        return {"classes": 0, "learners": 0}
    teacher = source.execute("SELECT teacher_name, designation FROM teacher WHERE id = 1").fetchone()
    if teacher:
        target.execute("UPDATE teacher SET teacher_name = ?, designation = ? WHERE id = 1", (teacher["teacher_name"], teacher["designation"]))
    classes = learners = 0
    for c in source.execute("SELECT * FROM class ORDER BY rowid").fetchall():
        grade = promote_grade(c["grade"]) if mode == "promote" else c["grade"]
        if grade is None:
            continue
        new_id = "cls_" + secrets.token_hex(8)
        target.execute("INSERT INTO class(id, grade, section, adviser) VALUES (?, ?, ?, ?)", (new_id, grade, c["section"], c["adviser"]))
        classes += 1
        if mode == "promote":
            for l in source.execute("SELECT * FROM learner WHERE class_id = ?", (c["id"],)).fetchall():
                target.execute(
                    "INSERT INTO learner(id, class_id, last_name, first_name, middle_name, lrn, sex, ethnicity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    ("lrn_" + secrets.token_hex(8), new_id, l["last_name"], l["first_name"], l["middle_name"], l["lrn"], l["sex"], l["ethnicity"]))
                learners += 1
    return {"classes": classes, "learners": learners}


def create_year(app_db, label, carry_from=None, carry_mode="none"):
    """Make the database for a school year, or open it if the label already exists. Returns (row, created, carried)."""
    problem = label_problem(label)
    if problem:
        raise YearError("bad_label", problem, 400)
    existing = app_db.execute("SELECT * FROM school_year WHERE label = ?", (label,)).fetchone()
    if existing:
        return existing, False, None
    if carry_mode not in CARRY_MODES:
        raise YearError("bad_carry", "Choose what to carry over from the last school year.", 400)
    source_row = get_year(app_db, carry_from) if carry_mode != "none" else None
    file_name = next_file_name(app_db)
    path = year_path(file_name)
    created = False
    try:
        create_year_file(path)
        created = True
        carried = None
        if source_row is not None:
            target = connect(path)
            try:
                with open_year(source_row["id"], write=False) as source:
                    target.execute("BEGIN IMMEDIATE")
                    try:
                        carried = carry_over(source, target, carry_mode)
                        target.execute("COMMIT")
                    except Exception:
                        target.execute("ROLLBACK")
                        raise
            finally:
                target.close()
        app_db.execute("BEGIN IMMEDIATE")
        try:
            app_db.execute(
                "INSERT INTO school_year(label, file, status, carried_from, created_at) VALUES (?, ?, 'active', ?, ?)",
                (label, file_name, source_row["id"] if source_row is not None else None, iso(now())))
            row = app_db.execute("SELECT * FROM school_year WHERE label = ?", (label,)).fetchone()
            audit(app_db, "year_created", label)
            app_db.execute("COMMIT")
        except Exception:
            app_db.execute("ROLLBACK")
            raise
    except Exception:
        if created:
            for p in sibling_files(path):
                p.unlink(missing_ok=True)  # a half-made year must not stay behind
        raise
    return row, True, carried


def set_status(app_db, year_id, status):
    row = get_year(app_db, year_id)
    if row["status"] == status:
        return row
    app_db.execute("BEGIN IMMEDIATE")
    try:
        app_db.execute("UPDATE school_year SET status = ? WHERE id = ?", (status, year_id))
        audit(app_db, "year_archived" if status == "archived" else "year_reactivated", row["label"])
        app_db.execute("COMMIT")
    except Exception:
        app_db.execute("ROLLBACK")
        raise
    return get_year(app_db, year_id)


def delete_year(app_db, year_id, confirm):
    row = get_year(app_db, year_id)
    if confirm != row["label"]:
        raise YearError("confirm_label", "Type the school year exactly as shown to delete it.", 400)
    path = year_path(row["file"])
    if path.is_file():  # the backup comes first: if it fails, nothing is deleted
        source = connect(path)
        try:
            stamp = iso(now()).replace(":", "").replace("-", "")[:15]
            backup_database(source, backups_dir() / f"{path.stem}-deleted-{row['label']}-{stamp}.db")
        finally:
            source.close()
    app_db.execute("BEGIN IMMEDIATE")
    try:
        app_db.execute("DELETE FROM school_year WHERE id = ?", (year_id,))
        audit(app_db, "year_deleted", row["label"])
        app_db.execute("COMMIT")
    except Exception:
        app_db.execute("ROLLBACK")
        raise
    for p in sibling_files(path):
        p.unlink(missing_ok=True)


# ---------------------------------------------------------------- routes
def answer(db):
    current = current_year_id(db)
    return {"years": [year_dict(r, current) for r in list_years(db)], "currentId": current}


@years.errorhandler(YearError)
def year_error(e):
    return error(e.code, e.message, e.status)


@years.errorhandler(RuntimeError)
def runtime_error(e):
    return error("year_too_new", str(e), 409)


@years.get("")
def list_route():
    return jsonify(answer(get_app_db()))


@years.post("")
def create_route():
    """{label, carryFrom?: id, carry?: 'none'|'classes'|'promote'}. Opens the year if the label exists. The new year becomes the current one."""
    db = get_app_db()
    body = json_body()
    label = text_of(body.get("label"), 20).strip()
    carry_from, carry = body.get("carryFrom"), body.get("carry", "none")
    if carry not in CARRY_MODES:
        raise YearError("bad_carry", "Choose what to carry over from the last school year.", 400)
    if carry != "none" and (isinstance(carry_from, bool) or not isinstance(carry_from, int)):
        raise YearError("bad_carry", "Choose which school year to carry over from.", 400)
    row, created, carried = create_year(db, label, carry_from, carry)
    set_current(db, row["id"])
    out = answer(db)
    out.update(year=year_dict(row, row["id"]), created=created, carried=carried)
    return jsonify(out), 201 if created else 200


@years.post("/<int:year_id>/open")
def open_route(year_id):
    db = get_app_db()
    get_year(db, year_id)
    set_current(db, year_id)
    return jsonify(answer(db))


@years.post("/<int:year_id>/archive")
def archive_route(year_id):
    db = get_app_db()
    set_status(db, year_id, "archived")
    return jsonify(answer(db))


@years.post("/<int:year_id>/reactivate")
def reactivate_route(year_id):
    db = get_app_db()
    set_status(db, year_id, "active")
    return jsonify(answer(db))


@years.delete("/<int:year_id>")
def delete_route(year_id):
    db = get_app_db()
    delete_year(db, year_id, text_of(json_body().get("confirm"), 20))
    return jsonify(answer(db))
