-- Katuwang app.db (one per installation). DRAFT for A1; becomes migration 1 in A4.
-- Every connection runs: PRAGMA foreign_keys=ON; journal_mode=WAL; synchronous=FULL.
PRAGMA foreign_keys = ON;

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
