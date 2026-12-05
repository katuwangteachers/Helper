"""app.db: the small database of the installation (account, sessions, settings, school profile, list of school years, audit).

Migration 1 is the tested draft from plans/accounts/design/schema-app.sql. Kept as a string so the packaged .exe needs no extra data files.
Every connection switches foreign keys on.
"""

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from flask import current_app, g

APP_SCHEMA_VERSION = 4

MIGRATION_1 = """-- Katuwang app.db (one per installation). DRAFT for A1; becomes migration 1 in A4.
-- Every connection runs: PRAGMA foreign_keys=ON; journal_mode=WAL; synchronous=FULL.

CREATE TABLE account (                       -- exactly one row
  id               INTEGER PRIMARY KEY CHECK (id = 1),
  username         TEXT    NOT NULL CHECK (length(username) BETWEEN 3 AND 40),
  username_locked  INTEGER NOT NULL DEFAULT 0 CHECK (username_locked IN (0, 1)),
  pw_hash          BLOB    NOT NULL,         -- scrypt output
  pw_salt          BLOB    NOT NULL,
  pw_params        TEXT    NOT NULL CHECK (json_valid(pw_params)),  -- {"n":..,"r":..,"p":..}: can be raised later
  hint             TEXT    NOT NULL DEFAULT '' CHECK (length(hint) <= 120),
  recovery_hash    BLOB,
  recovery_salt    BLOB,
  must_change      INTEGER NOT NULL DEFAULT 1 CHECK (must_change IN (0, 1)),
  failed_count     INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  locked_until     TEXT,                     -- ISO time; NULL = not locked
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  CHECK (must_change = 1 OR username_locked = 1)   -- a finished setup always has a locked username
);

CREATE TABLE session (
  token_hash  TEXT PRIMARY KEY,              -- SHA-256 of the cookie value; the token itself is never stored
  created_at  TEXT NOT NULL,
  last_seen   TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

CREATE TABLE login_attempt (
  id      INTEGER PRIMARY KEY,
  at      TEXT    NOT NULL,
  ok      INTEGER NOT NULL CHECK (ok IN (0, 1)),
  remote  TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX idx_login_attempt_at ON login_attempt(at);

CREATE TABLE setting (                       -- language, theme, passing mark, grade table, my subjects, competency bank, idle minutes ...
  key    TEXT PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 60),
  value  TEXT NOT NULL CHECK (json_valid(value))
);

CREATE TABLE school (                        -- the school profile that does not change by year; exactly one row
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  school_name  TEXT NOT NULL DEFAULT '',
  school_id    TEXT NOT NULL DEFAULT '' CHECK (school_id GLOB '*[0-9]*' OR school_id = ''),
  division     TEXT NOT NULL DEFAULT '',
  region       TEXT NOT NULL DEFAULT '', region_code   TEXT NOT NULL DEFAULT '',
  province     TEXT NOT NULL DEFAULT '', province_code TEXT NOT NULL DEFAULT '',
  city         TEXT NOT NULL DEFAULT '', city_code     TEXT NOT NULL DEFAULT '',
  barangay     TEXT NOT NULL DEFAULT '',
  street       TEXT NOT NULL DEFAULT '',
  logo         BLOB CHECK (logo IS NULL OR length(logo) <= 1048576),   -- decoded PNG/JPEG, type checked by the server
  logo_type    TEXT CHECK (logo_type IN ('image/png', 'image/jpeg') OR logo_type IS NULL),
  updated_at   TEXT NOT NULL
);

CREATE TABLE school_year (
  id            INTEGER PRIMARY KEY,
  label         TEXT NOT NULL UNIQUE CHECK (label GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
  file          TEXT NOT NULL UNIQUE CHECK (file GLOB 'sy-[0-9][0-9][0-9][0-9].db'),  -- generated, never typed text (no path tricks)
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  carried_from  INTEGER REFERENCES school_year(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE audit (
  id      INTEGER PRIMARY KEY,
  at      TEXT NOT NULL,
  action  TEXT NOT NULL CHECK (action IN ('login','login_failed','logout','setup','password_changed','recovery_used',
                                          'login_reset','year_created','year_archived','year_deleted','backup','restore','import')),
  detail  TEXT NOT NULL DEFAULT '' CHECK (length(detail) <= 300)       -- never a password, token or hint
);
CREATE INDEX idx_audit_at ON audit(at);
"""

# Step 2 (A4): the audit list also records a year being opened again. A CHECK cannot be altered in SQLite, so the table is rebuilt.
MIGRATION_2 = """CREATE TABLE audit_new (
  id      INTEGER PRIMARY KEY,
  at      TEXT NOT NULL,
  action  TEXT NOT NULL CHECK (action IN ('login','login_failed','logout','setup','password_changed','recovery_used',
                                          'login_reset','year_created','year_archived','year_reactivated','year_deleted','backup','restore','import')),
  detail  TEXT NOT NULL DEFAULT '' CHECK (length(detail) <= 300)
);
INSERT INTO audit_new(id, at, action, detail) SELECT id, at, action, detail FROM audit;
DROP TABLE audit;
ALTER TABLE audit_new RENAME TO audit;
CREATE INDEX idx_audit_at ON audit(at);
"""

# ecrprev S6: the school profile gets a District and a School Head (for the DISTRICT box and "Attested by" on the printed sheets).
# Plain ADD COLUMNs with a default: no table is rebuilt, nothing already saved changes.
MIGRATION_3 = """ALTER TABLE school ADD COLUMN district TEXT NOT NULL DEFAULT '';
ALTER TABLE school ADD COLUMN school_head TEXT NOT NULL DEFAULT '';
"""

# ecrprev S6b: the School Head has a designation, like the teacher (Principal II, Teacher-in-Charge ...).
MIGRATION_4 = """ALTER TABLE school ADD COLUMN school_head_designation TEXT NOT NULL DEFAULT '';
"""

MIGRATIONS = {1: MIGRATION_1, 2: MIGRATION_2, 3: MIGRATION_3, 4: MIGRATION_4}


def app_db_path():
    configured = current_app.config.get("APP_DATABASE")
    if configured:
        return Path(configured)
    return Path(current_app.config["DATABASE"]).parent / "app.db"


def connect(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30, isolation_level=None)  # we run BEGIN/COMMIT ourselves
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout = 30000")
    db.execute("PRAGMA foreign_keys = ON")
    return db


def get_app_db():
    if "app_db" not in g:
        g.app_db = connect(app_db_path())
    return g.app_db


def close_app_db(error=None):
    db = g.pop("app_db", None)
    if db is not None:
        db.close()


def require_readable(db):
    """Stop at start-up, with words a teacher can act on, when the main data file is not a sound database."""
    try:
        ok = db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    except sqlite3.DatabaseError:
        ok = False
    if not ok:
        raise RuntimeError("The main data file (app.db) is damaged. Nothing was changed. Close Katuwang, then copy the newest app-before-*.db "
                           "from the backups folder over app.db (keep the damaged file somewhere safe), or ask for help.")


def backups_dir():
    return app_db_path().parent / "backups"


def backup_database(db, destination):
    """A consistent copy of an open database (SQLite online backup: a plain file copy of a WAL database can be damaged)."""
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    copy = sqlite3.connect(destination)
    try:
        db.backup(copy)
    finally:
        copy.close()
    return destination


def run_migrations(db, migrations, latest, what="This data", before=None, rebuild_steps=()):
    """Bring a database to `latest`, one transaction per step. A failed step changes nothing.
    `before(version)` runs once, before the first step, for a database that already holds data (the caller takes a backup there).
    `rebuild_steps`: steps that rebuild tables (create new, copy, drop old, rename). They run with foreign keys off, because dropping a
    parent table with them on would delete its children; the step is only committed if `foreign_key_check` finds nothing wrong."""
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA synchronous = FULL")
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version > latest:
        raise RuntimeError(f"{what} was made by a newer Katuwang. Update the app before opening it.")
    if before is not None and 0 < version < latest:
        before(version)
    for step in range(version + 1, latest + 1):
        rebuild = step in rebuild_steps
        if rebuild:
            db.execute("PRAGMA foreign_keys = OFF")  # a no-op inside a transaction, so it is set before BEGIN
        try:
            db.execute("BEGIN IMMEDIATE")
            try:
                for statement in split_statements(migrations[step]):
                    db.execute(statement)
                if rebuild:
                    broken = db.execute("PRAGMA foreign_key_check").fetchall()
                    if broken:
                        raise RuntimeError(f"{what} has rows that point at nothing ({broken[0][0]}); the upgrade was not applied.")
                db.execute(f"PRAGMA user_version = {step}")
                db.execute("COMMIT")
            except Exception:
                db.execute("ROLLBACK")
                raise
        finally:
            if rebuild:
                db.execute("PRAGMA foreign_keys = ON")


def migrate(db, backup_dir=None):
    """Bring app.db to the newest version. With `backup_dir`, an existing database is copied there first."""
    def before(version):
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        backup_database(db, Path(backup_dir) / f"app-before-v{version + 1}-{stamp}.db")
    run_migrations(db, MIGRATIONS, APP_SCHEMA_VERSION, "This data", before if backup_dir else None)


def split_statements(script):
    """Split a script into statements. sqlite3.complete_statement knows about quotes and comments."""
    out, buffer = [], ""
    for line in script.splitlines(keepends=True):
        buffer += line
        if sqlite3.complete_statement(buffer):
            if buffer.strip():
                out.append(buffer.strip())
            buffer = ""
    if buffer.strip():
        out.append(buffer.strip())
    return [s for s in out if not all(l.strip().startswith("--") or not l.strip() for l in s.splitlines())]
