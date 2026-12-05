"""The schema of one school-year database (years/sy-XXXX.db). Same tables in every year.

Migration 1 is the draft tested in plans/accounts/design/check_schema.py (37 checks). Kept as a string so the packaged .exe needs no
data files. Later changes are NEW steps (2, 3, ...), never edits of step 1: a year made by an older Katuwang is brought forward on open.
"""

import re

YEAR_SCHEMA_VERSION = 5
MIN_SQLITE = (3, 37, 0)   # STRICT tables (migration 2); the Python 3.13 that build_release.py uses ships 3.45 or newer
YEAR_REBUILD_STEPS = (2, 4)  # steps 2 and 4 rebuild tables, so they run with foreign keys off (see appdb.run_migrations)

YEAR_MIGRATION_1 = """-- Katuwang years/sy-XXXX.db (one per school year, identical schema). Migration 1 of the year schema (A4). A5 tests it and adds later steps as migrations 2, 3...

CREATE TABLE teacher (                        -- per year; exactly one row
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  teacher_name  TEXT NOT NULL DEFAULT '',
  designation   TEXT NOT NULL DEFAULT ''
);

CREATE TABLE class (
  id       TEXT PRIMARY KEY,
  grade    TEXT NOT NULL CHECK (grade IN ('K','1','2','3','4','5','6','7','8','9','10','11','12')),
  section  TEXT NOT NULL CHECK (length(section) BETWEEN 1 AND 60),
  adviser  TEXT NOT NULL DEFAULT '',
  UNIQUE (grade, section COLLATE NOCASE)      -- "This class already exists."
);

CREATE TABLE learner (
  id           TEXT PRIMARY KEY,
  class_id     TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  last_name    TEXT NOT NULL CHECK (length(last_name)  > 0),
  first_name   TEXT NOT NULL CHECK (length(first_name) > 0),
  middle_name  TEXT NOT NULL DEFAULT '',
  lrn          TEXT NOT NULL DEFAULT '' CHECK (lrn = '' OR (length(lrn) = 12 AND lrn NOT GLOB '*[^0-9]*')),
  sex          TEXT NOT NULL DEFAULT '' CHECK (sex IN ('', 'M', 'F'))
);
CREATE INDEX idx_learner_class ON learner(class_id);
CREATE UNIQUE INDEX uq_learner_lrn ON learner(class_id, lrn) WHERE lrn <> '';   -- as the app checks today (same class)

CREATE TABLE test (
  id        TEXT PRIMARY KEY,
  class_id  TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  title     TEXT NOT NULL DEFAULT '',
  subject   TEXT NOT NULL DEFAULT '',
  term      TEXT NOT NULL DEFAULT '1' CHECK (term IN ('1','2','3')),
  tos       TEXT NOT NULL DEFAULT '' CHECK (tos IN ('', 'yes', 'no')),
  sets      INTEGER NOT NULL DEFAULT 1 CHECK (sets BETWEEN 1 AND 4),
  updated   TEXT NOT NULL
);
CREATE INDEX idx_test_class ON test(class_id);

CREATE TABLE test_part (
  id         TEXT PRIMARY KEY,
  test_id    TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  pos        INTEGER NOT NULL CHECK (pos >= 0),
  type       TEXT NOT NULL CHECK (type IN ('mc','tf','pool')),
  count      INTEGER NOT NULL CHECK (count BETWEEN 1 AND 100),
  points     REAL    NOT NULL CHECK (points > 0 AND points <= 100),
  choices    INTEGER NOT NULL DEFAULT 4 CHECK (choices BETWEEN 2 AND 4),
  tag_style  TEXT    NOT NULL DEFAULT 'letters' CHECK (tag_style IN ('letters','numbers')),
  pool_size  INTEGER NOT NULL DEFAULT 5 CHECK (pool_size BETWEEN 2 AND 10),
  use_once   INTEGER NOT NULL DEFAULT 0 CHECK (use_once IN (0, 1)),
  UNIQUE (test_id, pos)
);

CREATE TABLE test_key (                       -- answer key of Set A, one row per item
  test_id  TEXT    NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  item_no  INTEGER NOT NULL CHECK (item_no BETWEEN 1 AND 100),
  answer   TEXT    NOT NULL DEFAULT '' CHECK (length(answer) <= 2),
  special  TEXT    CHECK (special IN ('void', 'bonus') OR special IS NULL),
  PRIMARY KEY (test_id, item_no)
) WITHOUT ROWID;

CREATE TABLE test_set_order (                 -- shuffle of Sets B to D, per part
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  set_no   TEXT NOT NULL CHECK (set_no IN ('B','C','D')),
  part_id  TEXT NOT NULL REFERENCES test_part(id) ON DELETE CASCADE,
  perm     TEXT NOT NULL CHECK (json_valid(perm)),
  PRIMARY KEY (test_id, set_no, part_id)
) WITHOUT ROWID;

CREATE TABLE test_competency (
  id       TEXT PRIMARY KEY,
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  pos      INTEGER NOT NULL CHECK (pos >= 0),
  name     TEXT NOT NULL DEFAULT '',
  code     TEXT NOT NULL DEFAULT '',
  level    TEXT NOT NULL DEFAULT '' CHECK (level IN ('', 'Remembering','Understanding','Applying','Analyzing','Evaluating','Creating')),
  items    TEXT NOT NULL DEFAULT '' CHECK (length(items) <= 200),     -- "1-5, 8" as typed; parsed by the app
  UNIQUE (test_id, pos)
);

CREATE TABLE score (                          -- one row per learner per test (today: id sc_<test>_<learner>)
  id          TEXT PRIMARY KEY,
  test_id     TEXT NOT NULL REFERENCES test(id)    ON DELETE CASCADE,
  learner_id  TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  set_no      TEXT NOT NULL DEFAULT '' CHECK (set_no IN ('', 'A','B','C','D')),
  score       REAL CHECK (score IS NULL OR score >= 0),
  total       REAL NOT NULL DEFAULT 0 CHECK (total >= 0),
  complete    INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0, 1)),
  status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check')),
  updated     TEXT NOT NULL,
  UNIQUE (test_id, learner_id)
);
CREATE INDEX idx_score_learner ON score(learner_id);

CREATE TABLE score_page (
  score_id  TEXT    NOT NULL REFERENCES score(id) ON DELETE CASCADE,
  page      INTEGER NOT NULL CHECK (page >= 1),
  score     REAL CHECK (score IS NULL OR score >= 0),
  total     REAL NOT NULL DEFAULT 0 CHECK (total >= 0),
  file      TEXT NOT NULL DEFAULT '' CHECK (length(file) <= 255),     -- a file NAME only, never a path (server strips it)
  at        TEXT NOT NULL,
  look      INTEGER NOT NULL DEFAULT 0 CHECK (look IN (0, 1)),
  PRIMARY KEY (score_id, page)
) WITHOUT ROWID;

CREATE TABLE score_answer (
  score_id  TEXT    NOT NULL REFERENCES score(id) ON DELETE CASCADE,
  item_no   INTEGER NOT NULL CHECK (item_no BETWEEN 1 AND 100),
  answer    TEXT    NOT NULL DEFAULT '' CHECK (length(answer) <= 10),
  state     TEXT    NOT NULL DEFAULT '' CHECK (length(state) <= 20),
  correct   INTEGER CHECK (correct IN (0, 1) OR correct IS NULL),
  fixed     INTEGER NOT NULL DEFAULT 0 CHECK (fixed IN (0, 1)),
  PRIMARY KEY (score_id, item_no)
) WITHOUT ROWID;

CREATE TABLE scan (                           -- the app has a `scans` store but no screen writes to it yet; kept so no backup row is lost
  id       TEXT PRIMARY KEY,
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  data     TEXT NOT NULL CHECK (json_valid(data))
);
CREATE INDEX idx_scan_test ON scan(test_id);

-- class record (ECR): scored subjects
CREATE TABLE ecr_record (
  id          TEXT PRIMARY KEY,
  class_id    TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL CHECK (length(subject) > 0),
  preset      TEXT NOT NULL DEFAULT 'custom',
  weights     TEXT NOT NULL CHECK (json_valid(weights)),              -- 3 numbers adding to 100 (checked by the app and the API)
  split       TEXT NOT NULL CHECK (json_valid(split)),
  terms_used  TEXT NOT NULL CHECK (json_valid(terms_used)),
  parts       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(parts)),   -- names of the sub-subjects (MAPEH parts)
  UNIQUE (class_id, subject COLLATE NOCASE)
);
CREATE TABLE ecr_column (
  ecr_id    TEXT    NOT NULL REFERENCES ecr_record(id) ON DELETE CASCADE,
  term      TEXT    NOT NULL CHECK (term IN ('1','2','3')),
  comp_key  TEXT    NOT NULL CHECK (length(comp_key) BETWEEN 1 AND 20),
  col_no    INTEGER NOT NULL CHECK (col_no >= 0),
  hps       TEXT    NOT NULL DEFAULT '',                              -- as typed ("" = empty box)
  title     TEXT    NOT NULL DEFAULT '',
  test_id   TEXT    REFERENCES test(id) ON DELETE SET NULL,           -- column linked to a Katuwang test; deleting the test only unlinks it
  PRIMARY KEY (ecr_id, term, comp_key, col_no)
) WITHOUT ROWID;
CREATE TABLE ecr_score (
  ecr_id      TEXT    NOT NULL REFERENCES ecr_record(id) ON DELETE CASCADE,
  term        TEXT    NOT NULL CHECK (term IN ('1','2','3')),
  learner_id  TEXT    NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  comp_key    TEXT    NOT NULL,
  col_no      INTEGER NOT NULL CHECK (col_no >= 0),
  value       TEXT    NOT NULL CHECK (length(value) <= 12),           -- as typed, parsed by the app ("17,5" etc.)
  PRIMARY KEY (ecr_id, term, learner_id, comp_key, col_no)
) WITHOUT ROWID;

-- descriptive record (Kindergarten, Grade 1)
CREATE TABLE desc_record (
  id          TEXT PRIMARY KEY,
  class_id    TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL CHECK (length(subject) > 0),
  terms_used  TEXT NOT NULL CHECK (json_valid(terms_used)),
  UNIQUE (class_id, subject COLLATE NOCASE)
);
CREATE TABLE desc_competency (
  desc_id  TEXT    NOT NULL REFERENCES desc_record(id) ON DELETE CASCADE,
  term     TEXT    NOT NULL CHECK (term IN ('1','2','3')),
  comp_id  TEXT    NOT NULL,
  pos      INTEGER NOT NULL CHECK (pos >= 0),
  name     TEXT    NOT NULL CHECK (length(name) > 0),
  PRIMARY KEY (desc_id, term, comp_id)
) WITHOUT ROWID;
CREATE TABLE desc_mark (
  desc_id     TEXT NOT NULL,
  term        TEXT NOT NULL,
  comp_id     TEXT NOT NULL,
  learner_id  TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  level       TEXT NOT NULL CHECK (level IN ('B','D','C')),            -- Beginning, Developing, Consistent (SCALE in ecrDesc.js)
  PRIMARY KEY (desc_id, term, comp_id, learner_id),
  FOREIGN KEY (desc_id, term, comp_id) REFERENCES desc_competency(desc_id, term, comp_id) ON DELETE CASCADE
) WITHOUT ROWID;

-- "last used" choices that point at this year's data (last class, last term, last printed test, last record sheet)
CREATE TABLE pref (
  key    TEXT PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 60),
  value  TEXT NOT NULL CHECK (json_valid(value))
);
"""



# ---------------------------------------------------------------------------------------------------------------------------
# Migration 2 (A5): what the tests of migration 1 found. Every table is rebuilt (SQLite cannot add a CHECK or STRICT to a table).
#   1. STRICT tables: text such as 'abc' can no longer sit in a number column, and 1.5 can no longer be a position.
#   2. Ids may not be NULL or empty (a TEXT primary key accepts NULL in SQLite unless told not to).
#   3. Names and sections may not be only spaces; a section has no space at either end (the API trims, the file now also insists).
#   4. A list column must hold a list (a JSON number or string used to pass json_valid).
#   5. Rows that belong together must be in the same class: a score of a learner who is in another class than the test, a column
#      linked to a test of another class, a shuffle row pointing at a part of another test were all accepted.
# Not changed on purpose: a score above its total (bonus items), a section that differs only in a non-ASCII capital (NOCASE knows
# ASCII only; A6 compares sections with casefold before the insert).
# ---------------------------------------------------------------------------------------------------------------------------
_BLANKS = "char(32, 9, 10, 13)"   # space, tab, line feed, carriage return
_ID = "TEXT NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 100)"
_T = "TEXT NOT NULL CHECK (term IN ('1','2','3'))"


def _list(column, low=0, high=1000):
    return f"CHECK (json_valid({column}) AND json_type({column}) = 'array' AND json_array_length({column}) BETWEEN {low} AND {high})"


# (name, columns copied from the old table, definition). `{T}` is the name of the table being built.
_TABLES_2 = [
    ("teacher", "id, teacher_name, designation", """CREATE TABLE {T} (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  teacher_name  TEXT NOT NULL DEFAULT '',
  designation   TEXT NOT NULL DEFAULT ''
) STRICT;"""),
    ("class", "id, grade, section, adviser", f"""CREATE TABLE {{T}} (
  id       {_ID},
  grade    TEXT NOT NULL CHECK (grade IN ('K','1','2','3','4','5','6','7','8','9','10','11','12')),
  section  TEXT NOT NULL CHECK (length(section) BETWEEN 1 AND 60 AND section = trim(section, {_BLANKS})),
  adviser  TEXT NOT NULL DEFAULT '',
  UNIQUE (grade, section COLLATE NOCASE)
) STRICT;"""),
    ("learner", "id, class_id, last_name, first_name, middle_name, lrn, sex", f"""CREATE TABLE {{T}} (
  id           {_ID},
  class_id     TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  last_name    TEXT NOT NULL CHECK (trim(last_name, {_BLANKS}) <> ''),
  first_name   TEXT NOT NULL CHECK (trim(first_name, {_BLANKS}) <> ''),
  middle_name  TEXT NOT NULL DEFAULT '',
  lrn          TEXT NOT NULL DEFAULT '' CHECK (lrn = '' OR (length(lrn) = 12 AND lrn NOT GLOB '*[^0-9]*')),
  sex          TEXT NOT NULL DEFAULT '' CHECK (sex IN ('', 'M', 'F'))
) STRICT;"""),
    ("test", "id, class_id, title, subject, term, tos, sets, updated", f"""CREATE TABLE {{T}} (
  id        {_ID},
  class_id  TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  title     TEXT NOT NULL DEFAULT '',
  subject   TEXT NOT NULL DEFAULT '',
  term      TEXT NOT NULL DEFAULT '1' CHECK (term IN ('1','2','3')),
  tos       TEXT NOT NULL DEFAULT '' CHECK (tos IN ('', 'yes', 'no')),
  sets      INTEGER NOT NULL DEFAULT 1 CHECK (sets BETWEEN 1 AND 4),
  updated   TEXT NOT NULL
) STRICT;"""),
    ("test_part", "id, test_id, pos, type, count, points, choices, tag_style, pool_size, use_once", f"""CREATE TABLE {{T}} (
  id         {_ID},
  test_id    TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  pos        INTEGER NOT NULL CHECK (pos >= 0),
  type       TEXT NOT NULL CHECK (type IN ('mc','tf','pool')),
  count      INTEGER NOT NULL CHECK (count BETWEEN 1 AND 100),
  points     REAL    NOT NULL CHECK (points > 0 AND points <= 100),
  choices    INTEGER NOT NULL DEFAULT 4 CHECK (choices BETWEEN 2 AND 4),
  tag_style  TEXT    NOT NULL DEFAULT 'letters' CHECK (tag_style IN ('letters','numbers')),
  pool_size  INTEGER NOT NULL DEFAULT 5 CHECK (pool_size BETWEEN 2 AND 10),
  use_once   INTEGER NOT NULL DEFAULT 0 CHECK (use_once IN (0, 1)),
  UNIQUE (test_id, pos),
  UNIQUE (test_id, id)                       -- lets test_set_order point at "this part of this test"
) STRICT;"""),
    ("test_key", "test_id, item_no, answer, special", """CREATE TABLE {T} (
  test_id  TEXT    NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  item_no  INTEGER NOT NULL CHECK (item_no BETWEEN 1 AND 100),
  answer   TEXT    NOT NULL DEFAULT '' CHECK (length(answer) <= 2),
  special  TEXT    CHECK (special IN ('void', 'bonus') OR special IS NULL),
  PRIMARY KEY (test_id, item_no)
) STRICT, WITHOUT ROWID;"""),
    ("test_set_order", "test_id, set_no, part_id, perm", f"""CREATE TABLE {{T}} (
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  set_no   TEXT NOT NULL CHECK (set_no IN ('B','C','D')),
  part_id  TEXT NOT NULL,
  perm     TEXT NOT NULL {_list('perm', 1, 100)},
  PRIMARY KEY (test_id, set_no, part_id),
  FOREIGN KEY (test_id, part_id) REFERENCES test_part(test_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;"""),
    ("test_competency", "id, test_id, pos, name, code, level, items", f"""CREATE TABLE {{T}} (
  id       {_ID},
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  pos      INTEGER NOT NULL CHECK (pos >= 0),
  name     TEXT NOT NULL DEFAULT '',
  code     TEXT NOT NULL DEFAULT '',
  level    TEXT NOT NULL DEFAULT '' CHECK (level IN ('', 'Remembering','Understanding','Applying','Analyzing','Evaluating','Creating')),
  items    TEXT NOT NULL DEFAULT '' CHECK (length(items) <= 200),
  UNIQUE (test_id, pos)
) STRICT;"""),
    ("score", "id, test_id, learner_id, set_no, score, total, complete, status, updated", f"""CREATE TABLE {{T}} (
  id          {_ID},
  test_id     TEXT NOT NULL REFERENCES test(id)    ON DELETE CASCADE,
  learner_id  TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  set_no      TEXT NOT NULL DEFAULT '' CHECK (set_no IN ('', 'A','B','C','D')),
  score       REAL CHECK (score IS NULL OR score >= 0),
  total       REAL NOT NULL DEFAULT 0 CHECK (total >= 0),
  complete    INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0, 1)),
  status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check')),
  updated     TEXT NOT NULL,
  UNIQUE (test_id, learner_id)
) STRICT;"""),
    ("score_page", "score_id, page, score, total, file, at, look", """CREATE TABLE {T} (
  score_id  TEXT    NOT NULL REFERENCES score(id) ON DELETE CASCADE,
  page      INTEGER NOT NULL CHECK (page >= 1),
  score     REAL CHECK (score IS NULL OR score >= 0),
  total     REAL NOT NULL DEFAULT 0 CHECK (total >= 0),
  file      TEXT NOT NULL DEFAULT '' CHECK (length(file) <= 255),
  at        TEXT NOT NULL,
  look      INTEGER NOT NULL DEFAULT 0 CHECK (look IN (0, 1)),
  PRIMARY KEY (score_id, page)
) STRICT, WITHOUT ROWID;"""),
    ("score_answer", "score_id, item_no, answer, state, correct, fixed", """CREATE TABLE {T} (
  score_id  TEXT    NOT NULL REFERENCES score(id) ON DELETE CASCADE,
  item_no   INTEGER NOT NULL CHECK (item_no BETWEEN 1 AND 100),
  answer    TEXT    NOT NULL DEFAULT '' CHECK (length(answer) <= 10),
  state     TEXT    NOT NULL DEFAULT '' CHECK (length(state) <= 20),
  correct   INTEGER CHECK (correct IN (0, 1) OR correct IS NULL),
  fixed     INTEGER NOT NULL DEFAULT 0 CHECK (fixed IN (0, 1)),
  PRIMARY KEY (score_id, item_no)
) STRICT, WITHOUT ROWID;"""),
    ("scan", "id, test_id, data", f"""CREATE TABLE {{T}} (
  id       {_ID},
  test_id  TEXT NOT NULL REFERENCES test(id) ON DELETE CASCADE,
  data     TEXT NOT NULL CHECK (json_valid(data))
) STRICT;"""),
    ("ecr_record", "id, class_id, subject, preset, weights, split, terms_used, parts", f"""CREATE TABLE {{T}} (
  id          {_ID},
  class_id    TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL CHECK (trim(subject, {_BLANKS}) <> ''),
  preset      TEXT NOT NULL DEFAULT 'custom',
  weights     TEXT NOT NULL {_list('weights', 1, 12)},
  split       TEXT NOT NULL {_list('split', 1, 12)},
  terms_used  TEXT NOT NULL {_list('terms_used', 0, 3)},
  parts       TEXT NOT NULL DEFAULT '[]' {_list('parts', 0, 20)},
  UNIQUE (class_id, subject COLLATE NOCASE)
) STRICT;"""),
    ("ecr_column", "ecr_id, term, comp_key, col_no, hps, title, test_id", f"""CREATE TABLE {{T}} (
  ecr_id    TEXT    NOT NULL REFERENCES ecr_record(id) ON DELETE CASCADE,
  term      {_T},
  comp_key  TEXT    NOT NULL CHECK (length(comp_key) BETWEEN 1 AND 20),
  col_no    INTEGER NOT NULL CHECK (col_no >= 0),
  hps       TEXT    NOT NULL DEFAULT '',
  title     TEXT    NOT NULL DEFAULT '',
  test_id   TEXT    REFERENCES test(id) ON DELETE SET NULL,
  PRIMARY KEY (ecr_id, term, comp_key, col_no)
) STRICT, WITHOUT ROWID;"""),
    ("ecr_score", "ecr_id, term, learner_id, comp_key, col_no, value", f"""CREATE TABLE {{T}} (
  ecr_id      TEXT    NOT NULL REFERENCES ecr_record(id) ON DELETE CASCADE,
  term        {_T},
  learner_id  TEXT    NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  comp_key    TEXT    NOT NULL,
  col_no      INTEGER NOT NULL CHECK (col_no >= 0),
  value       TEXT    NOT NULL CHECK (length(value) <= 12),
  PRIMARY KEY (ecr_id, term, learner_id, comp_key, col_no)
) STRICT, WITHOUT ROWID;"""),
    ("desc_record", "id, class_id, subject, terms_used", f"""CREATE TABLE {{T}} (
  id          {_ID},
  class_id    TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL CHECK (trim(subject, {_BLANKS}) <> ''),
  terms_used  TEXT NOT NULL {_list('terms_used', 0, 3)},
  UNIQUE (class_id, subject COLLATE NOCASE)
) STRICT;"""),
    ("desc_competency", "desc_id, term, comp_id, pos, name", f"""CREATE TABLE {{T}} (
  desc_id  TEXT    NOT NULL REFERENCES desc_record(id) ON DELETE CASCADE,
  term     {_T},
  comp_id  TEXT    NOT NULL,
  pos      INTEGER NOT NULL CHECK (pos >= 0),
  name     TEXT    NOT NULL CHECK (trim(name, {_BLANKS}) <> ''),
  PRIMARY KEY (desc_id, term, comp_id)
) STRICT, WITHOUT ROWID;"""),
    ("desc_mark", "desc_id, term, comp_id, learner_id, level", """CREATE TABLE {T} (
  desc_id     TEXT NOT NULL,
  term        TEXT NOT NULL,
  comp_id     TEXT NOT NULL,
  learner_id  TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  level       TEXT NOT NULL CHECK (level IN ('B','D','C')),
  PRIMARY KEY (desc_id, term, comp_id, learner_id),
  FOREIGN KEY (desc_id, term, comp_id) REFERENCES desc_competency(desc_id, term, comp_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;"""),
    ("pref", "key, value", """CREATE TABLE {T} (
  key    TEXT NOT NULL PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 60),
  value  TEXT NOT NULL CHECK (json_valid(value))
) STRICT;"""),
]

_INDEXES_2 = """CREATE INDEX idx_learner_class ON learner(class_id);
CREATE UNIQUE INDEX uq_learner_lrn ON learner(class_id, lrn) WHERE lrn <> '';
CREATE INDEX idx_test_class ON test(class_id);
CREATE INDEX idx_score_learner ON score(learner_id);
CREATE INDEX idx_scan_test ON scan(test_id);
CREATE INDEX idx_ecr_column_test ON ecr_column(test_id) WHERE test_id IS NOT NULL;
CREATE INDEX idx_ecr_score_learner ON ecr_score(learner_id);
CREATE INDEX idx_desc_mark_learner ON desc_mark(learner_id);
CREATE INDEX idx_ecr_record_class ON ecr_record(class_id);
CREATE INDEX idx_desc_record_class ON desc_record(class_id);"""


def _same_class_triggers():
    """Rows that belong together must be in one class."""
    own = "(SELECT class_id FROM learner WHERE id = NEW.learner_id)"
    pairs = [
        ("score", "test_id", "(SELECT class_id FROM test WHERE id = NEW.test_id)", "A score needs a learner and a test of the same class."),
        ("ecr_score", "ecr_id", "(SELECT class_id FROM ecr_record WHERE id = NEW.ecr_id)", "A class record score needs a learner of the same class as the record."),
        ("desc_mark", "desc_id", "(SELECT class_id FROM desc_record WHERE id = NEW.desc_id)", "A mark needs a learner of the same class as the record."),
    ]
    out = []
    for table, parent, parent_class, message in pairs:
        for when, of in (("INSERT", ""), ("UPDATE", f" OF {parent}, learner_id")):
            out.append(f"CREATE TRIGGER same_class_{table}_{when.lower()} BEFORE {when}{of} ON {table}\n"
                       f"WHEN {parent_class} IS NOT {own}\nBEGIN SELECT RAISE(ABORT, '{message}'); END;")
    link = "(SELECT class_id FROM test WHERE id = NEW.test_id) IS NOT (SELECT class_id FROM ecr_record WHERE id = NEW.ecr_id)"
    for when, of in (("INSERT", ""), ("UPDATE", " OF test_id, ecr_id")):
        out.append(f"CREATE TRIGGER same_class_ecr_column_{when.lower()} BEFORE {when}{of} ON ecr_column\n"
                   f"WHEN NEW.test_id IS NOT NULL AND {link}\nBEGIN SELECT RAISE(ABORT, 'A column can only be linked to a test of the same class.'); END;")
    # moving a learner, test or record to another class would break the rule for rows that already exist
    guards = [
        ("learner", "EXISTS (SELECT 1 FROM score WHERE learner_id = OLD.id) OR EXISTS (SELECT 1 FROM ecr_score WHERE learner_id = OLD.id) OR EXISTS (SELECT 1 FROM desc_mark WHERE learner_id = OLD.id)"),
        ("test", "EXISTS (SELECT 1 FROM score WHERE test_id = OLD.id) OR EXISTS (SELECT 1 FROM ecr_column WHERE test_id = OLD.id)"),
        ("ecr_record", "EXISTS (SELECT 1 FROM ecr_score WHERE ecr_id = OLD.id) OR EXISTS (SELECT 1 FROM ecr_column WHERE ecr_id = OLD.id AND test_id IS NOT NULL)"),
        ("desc_record", "EXISTS (SELECT 1 FROM desc_mark WHERE desc_id = OLD.id)"),
    ]
    for table, exists in guards:
        out.append(f"CREATE TRIGGER keep_class_{table} BEFORE UPDATE OF class_id ON {table}\n"
                   f"WHEN OLD.class_id IS NOT NEW.class_id AND ({exists})\nBEGIN SELECT RAISE(ABORT, 'It has scores or links in its class; they would be left behind.'); END;")
    return "\n".join(out)


def _migration_2():
    parts = ["-- Migration 2 (A5): see the note above. Create new tables, copy, drop the old ones, rename, then indexes and triggers."]
    parts += [t[2].replace("{T}", "new_" + t[0]) for t in _TABLES_2]
    parts += [f"INSERT INTO new_{n} ({cols}) SELECT {cols} FROM {n};" for n, cols, _ in _TABLES_2]
    parts += [f"DROP TABLE {n};" for n, _, _ in reversed(_TABLES_2)]
    parts += [f"ALTER TABLE new_{n} RENAME TO {n};" for n, _, _ in _TABLES_2]
    parts += [_INDEXES_2, _same_class_triggers()]
    return "\n".join(parts)


YEAR_MIGRATION_2 = _migration_2()
# Migration 3: a learner is IP (Indigenous Peoples) or Non-IP ('NIP'); '' = not set yet. A plain ADD COLUMN: every row keeps its data.
YEAR_MIGRATION_3 = """-- Migration 3: learner.ethnicity ('' not set, 'IP', 'NIP').
ALTER TABLE learner ADD COLUMN ethnicity TEXT NOT NULL DEFAULT '' CHECK (ethnicity IN ('', 'IP', 'NIP'));"""

# Migration 4: a learner's ethnicity is the ethnic group as written (e.g. 'Ata-Manobo'), up to 60 characters; '' = none.
# A learner counts as IP when it is filled in. Migration 3 allowed only '', 'IP', 'NIP' (a CHECK that SQLite cannot change),
# so the learner table is rebuilt. 'NIP' becomes '' (not IP); 'IP' is kept as it is (IP, group not written).
# The triggers that mention learner are dropped first (a rename fails while a trigger points at a missing table) and made again after.
_LEARNER_4 = f"""CREATE TABLE new_learner (
  id           {_ID},
  class_id     TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  last_name    TEXT NOT NULL CHECK (trim(last_name, {_BLANKS}) <> ''),
  first_name   TEXT NOT NULL CHECK (trim(first_name, {_BLANKS}) <> ''),
  middle_name  TEXT NOT NULL DEFAULT '',
  lrn          TEXT NOT NULL DEFAULT '' CHECK (lrn = '' OR (length(lrn) = 12 AND lrn NOT GLOB '*[^0-9]*')),
  sex          TEXT NOT NULL DEFAULT '' CHECK (sex IN ('', 'M', 'F')),
  ethnicity    TEXT NOT NULL DEFAULT '' CHECK (length(ethnicity) <= 60)
) STRICT;"""


def _migration_4():
    triggers = _same_class_triggers()
    names = re.findall(r"CREATE TRIGGER (\w+)", triggers)
    cols = "id, class_id, last_name, first_name, middle_name, lrn, sex"
    parts = ["-- Migration 4: learner.ethnicity is free text (the ethnic group). Rebuild the learner table."]
    parts += [f"DROP TRIGGER IF EXISTS {n};" for n in names]
    parts += [_LEARNER_4,
              f"INSERT INTO new_learner ({cols}, ethnicity) SELECT {cols}, CASE WHEN ethnicity = 'NIP' THEN '' ELSE ethnicity END FROM learner;",
              "DROP TABLE learner;",
              "ALTER TABLE new_learner RENAME TO learner;",
              "CREATE INDEX idx_learner_class ON learner(class_id);",
              "CREATE UNIQUE INDEX uq_learner_lrn ON learner(class_id, lrn) WHERE lrn <> '';",
              triggers]
    return "\n".join(parts)


YEAR_MIGRATION_4 = _migration_4()
# Migration 5 (ecrprev): the attendance record (SF2). A mark is kept only for the days a learner was Absent ('A') or came Late ('L'); a school day
# with no mark means present. attendance_off lists the days a class had no class (holiday, typhoon, activity). Plain CREATE TABLEs: no rebuild.
_DAY = "day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]')"
YEAR_MIGRATION_5 = f"""-- Migration 5: attendance_mark and attendance_off.
CREATE TABLE attendance_mark (
  learner_id  TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  {_DAY},
  mark        TEXT NOT NULL CHECK (mark IN ('A', 'L')),
  PRIMARY KEY (learner_id, day)
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_attendance_mark_day ON attendance_mark(day);
CREATE TABLE attendance_off (
  class_id  TEXT NOT NULL REFERENCES class(id) ON DELETE CASCADE,
  {_DAY},
  note      TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 60),
  PRIMARY KEY (class_id, day)
) STRICT, WITHOUT ROWID;"""
YEAR_MIGRATIONS = {1: YEAR_MIGRATION_1, 2: YEAR_MIGRATION_2, 3: YEAR_MIGRATION_3, 4: YEAR_MIGRATION_4, 5: YEAR_MIGRATION_5}
