# Schema design (A1)

Files: `schema-app.sql` (app.db), `schema-year.sql` (each year database), `check_schema.py` (runs both in SQLite with foreign keys on; 37 checks pass: cascades, unique rules, bad values, path tricks, injection text kept as data).

## 1. Inventory: what the app saves today and where it goes

| Today (store / key) | Shape found in the code | New home |
|---|---|---|
| `profile` id `school` | schoolName, schoolId, division, region/province/city (+codes), barangay, street, address (computed), logo (data URL), schoolYear, teacherName, designation | `school` (app.db): school fields + logo as a checked PNG/JPEG blob. `teacher` (year db): teacherName, designation. `schoolYear` becomes the **current year** choice (`setting.currentYear`). `address` is not stored; it is composed. |
| `classes` | id, schoolYear, grade (K, 1-12), section, adviser | `class` (year db). `schoolYear` is no longer a column: the file *is* the year. |
| `learners` | id, classId, lastName, firstName, middleName, lrn (12 digits or empty), sex (M/F/empty) | `learner` |
| `tests` | id, classId, schoolYear, title, subject, term 1-3, parts[], key[], special{}, tos, sets, setOrders{}, competencies[], updated | `test`, `test_part`, `test_key`, `test_set_order`, `test_competency` |
| `scores` | id `sc_<test>_<learner>`, testId, learnerId, classId, schoolYear, set, score, total, pages{}, answers{}, complete, status, updated | `score`, `score_page`, `score_answer` (`classId` and `schoolYear` are derivable, so dropped) |
| `scans` | store exists in backups; **no screen writes to it today** | `scan` (kept as JSON so a restored row is never lost; A7 checks whether any row exists) |
| `meta` `ecr:<class>:<subject>` | preset, weights[3], split[3], termsUsed, parts[], terms{1..3}{cols{comp:[{hps,title,testId}]}, scores{learner:{"<comp><n>": value}}} | `ecr_record`, `ecr_column`, `ecr_score` |
| `meta` `ecd:<class>:<subject>` | kind desc, termsUsed, terms{comps[{id,name}], marks{learner:{comp:B/D/C}}, next} | `desc_record`, `desc_competency`, `desc_mark` (`next` is recomputed) |
| `meta` competencyBank, mySubjects, passPct, gradeTable, printSettings, reportPaper, trHead | settings that belong to the teacher, not to a year | `setting` (app.db) |
| `meta` lastTerm, ecrLast, printTest, classId | "last used" choices that point at one year's data | `pref` (year db) |
| `meta` theme, sidebar, step, reportTab | screen state of one browser | stays in the browser (`localStorage`), not in any database (phone and PC no longer fight over them) |
| (new) | account, sessions, attempts, years, audit | `account`, `session`, `login_attempt`, `school_year`, `audit` (app.db) |

Everything a record carried today has a column or a row. No `extra` JSON bucket is left; the three JSON columns that remain (`weights`, `split`, `terms_used`, `parts`, `perm`) are small lists that are only ever read as a whole, and are checked with `json_valid`.

## 2. Relations (foreign keys, all `ON DELETE CASCADE` unless noted)

```
app.db
  account (1 row)        session            login_attempt        audit        setting
  school  (1 row)
  school_year ──carried_from──> school_year   (SET NULL)      each row owns one file years/sy-XXXX.db

year db
  teacher (1 row)                                   pref
  class ─┬─< learner ─┬─< score ──< score_page
         │            │       └──< score_answer
         │            ├─< ecr_score
         │            └─< desc_mark
         ├─< test ─┬─< test_part ─< test_set_order
         │         ├─< test_key
         │         ├─< test_competency
         │         ├─< score  (also from learner)
         │         └─< scan
         ├─< ecr_record ─┬─< ecr_column ──test_id──> test   (SET NULL: deleting a test only unlinks the column)
         │               └─< ecr_score
         └─< desc_record ─< desc_competency ─< desc_mark
```
Deleting a class removes its learners, tests, scores, record sheets and marks in one step (today the app does this by hand in `classStore.deleteClass`; that code can shrink). The tests prove it.

## 3. Rules the database enforces (not only the screens)
- `PRAGMA foreign_keys=ON` on **every** connection (today it is never switched on). A test fails the build if it is off.
- `CHECK`: grade, term, sex, part type, points > 0, items 1-100, LRN 12 digits, scores >= 0, valid JSON, file names generated, one account row, a finished setup always has a locked username.
- `UNIQUE`: class (grade + section, any case), LRN per class, one score per learner per test, part position per test, year label and year file.
- Year file name is generated (`sy-0001.db`); the label the teacher types is only data. The folder path is built from the generated name, never from typed text.
- Every SQL statement uses `?` parameters. No table or column name is ever built from request text.

## 4. Things A1 found that change later sessions
1. **Frontend ids** (`cls_...`, `lrn_...`, `tst_...`, `sc_<test>_<learner>`) are kept as text ids so old data, backups and the phone page keep working.
2. **LRN uniqueness** is per class today; I kept that (a learner can be in two classes of one year by mistake, but changing the rule now would reject real data). Say if you want it per year.
3. **Browser-only state** (theme, sidebar, step, report tab) moves to `localStorage`; before this plan it was shared by every device that opened the app.
4. **ECR scores** are typed text ("17,5") parsed by the app; stored as text with a length limit, parsed on read, exactly as today.
5. **`scans`**: nothing writes it, so it is carried over only if a backup contains rows.
6. **Backup file** (`.katuwang` JSON) keeps working for restore. A new per-year backup format is a ZIP-less single JSON per year plus the shared settings (A9).
