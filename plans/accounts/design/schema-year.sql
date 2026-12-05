-- Katuwang years/sy-XXXX.db (one per school year, identical schema). DRAFT for A1; becomes migration 1 of the year schema in A5.
PRAGMA foreign_keys = ON;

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
