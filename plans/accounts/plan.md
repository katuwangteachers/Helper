# Plan: Accounts and school-year databases (plan id "accounts")

## Status of the questions (A1): you said proceed, so the defaults are LOCKED
1. Portable `data/` folder next to the app, not inside the .exe: yes.
2. Recovery code + "reset login on this PC" (3a): yes.
3. Unencrypted files for now (4a): yes.
4. Archived years read-only; carry-over offered when creating a year: yes.
5. App listens on this PC only by default, LAN is a setting: yes.
6. One account only: yes.
Design files: `design/schema.md`, `design/schema-app.sql`, `design/schema-year.sql`, `design/check_schema.py`, `design/SECURITY.md`.

## Goal
1. A sign-in (username + password) in front of the whole app. Factory login `katuwang` / `katuwang`, which must be changed on first open.
2. One database per school year, plus one small app database for settings and the account. Real tables, foreign keys, no generic JSON bucket.
3. Hardened against SQL injection and the other holes in today's API.

## What I found in the code today (why this plan is bigger than a login screen)
- `backend/app/database.py`: one SQLite file. Only `classes` and `learners` are real tables; everything else (tests, scans, scores, profile, meta incl. ECR records) is JSON in one `records` table. No foreign keys, and `PRAGMA foreign_keys` is never switched on.
- `routes.py`: a generic API (`/api/db/<store>`) that lets any caller read, overwrite or **clear any store**, and `/api/db/import` replaces everything. No sign-in at all.
- `run.py` binds `0.0.0.0` (the whole LAN) by default, and the README says the API has no sign-in. Anyone on the school Wi-Fi can read learner names and LRNs today. A login screen alone does not fix this; the server must refuse unsigned requests.
- Learner names and LRNs are personal data of minors (Data Privacy Act of 2012, RA 10173). Worth treating seriously.
- SQL today is safe only because table and column names come from fixed lists; `f"... {key_path} ..."` is the pattern to remove, so a later edit cannot make it injectable.
- Frontend `src/` maps to `frontend/src/` in the Katuwang project (the zip I have has no `frontend/` folder, so frontend sessions need it re-attached together with the backend).

## Decision 1: "store databases inside the app.exe so it grows": NOT recommended, alternative below
Reasons it fails: Windows locks a running .exe so the app cannot write into itself; PyInstaller one-file unpacks to a temp folder on every start, so anything inside is lost or stale; changing the .exe breaks its signature and trips SmartScreen/antivirus; one failed write can destroy the app itself; and you could never update the app without wiping the data.
**Default in this plan:** a portable folder next to the app:
```
Katuwang/
  Katuwang.exe
  data/
    app.db                 settings, account, list of school years
    years/sy-0001.db       one file per school year (file name is a generated id, never typed text)
    backups/
```
Copy the folder = copy everything; the data grows, the .exe does not. Falls back to `%LOCALAPPDATA%\Katuwang` if the folder is not writable (e.g. Program Files). Tell me if you really want a single-file container instead (can be done as one `.katuwang` file per year, still outside the .exe).

## Decision 2: sign-in rules
- Factory login `katuwang` / `katuwang`. The server **refuses everything except the first-run setup** until it is changed (not only the screen: the API enforces it).
- First-run setup asks: new username (must differ from "katuwang"; typed twice, with the warning "cannot be changed later"), new password (min 8, must differ from factory, strength hint), password hint, then shows a **recovery code** once.
- Username is locked after setup (`username_locked` flag, enforced by the server). Password can be changed any time (asks for the current password).
- Password hint: shown on the login screen after a failed try. It is visible to anyone, so setup refuses a hint that contains the password or the username, and says "do not write the password here".
- **Forgotten password (my suggestion, you did not mention it):** a hint alone cannot recover anything. Add a one-time recovery code (16 characters, shown once, "print or write it down"). Using it lets you set a new password and issues a new code. If both are lost: see Decision 3.
- Lock after 5 wrong tries (30 s, then growing), idle auto-lock (default 30 min, adjustable), Log out button.

## Decision 3: if hint and recovery code are both lost (pick one)
a. **Reset login on this PC only**: shown only on 127.0.0.1, asks to type the School ID and school name, keeps all data, logs it in the audit list. Easy, but anyone at the PC with those facts can reset. (Recommended for a school PC; honest about the limit.)
b. No reset at all: data is unreachable. Strongest, but a teacher locked out of a school year is a real risk.

## Decision 4: encryption at rest (optional)
A login protects the app, not the files: someone can copy `data/` and open the SQLite files. Options: (a) leave unencrypted, document it, tell users to use BitLocker/disk password; (b) encrypt the databases with SQLCipher (needs a new dependency, and the password becomes the key, which makes "forgot password" lose data unless the recovery code also unlocks it). Default: (a) now, (b) listed as a later plan.

## Database design
### app.db (one per installation)
| table | purpose |
|---|---|
| `account` | one row: username, `username_locked`, password hash (scrypt, per-user salt, parameters stored), hint, recovery-code hash, `must_change`, created/updated |
| `session` | token hash, created, last seen, expires (token itself only in an HttpOnly cookie) |
| `login_attempt` | time, outcome, from-address (for lockout and the audit list) |
| `setting` | key/value: language, passing mark, grade table, my subjects, competency bank, print/report settings, idle-lock minutes (theme, sidebar and the current step stay in the browser, see schema.md) |
| `school` | the school profile that does not change by year (name, ID, division, address, logo) |
| `school_year` | id, label ("2026-2027", unique), db file id, status (active / archived), created, `carried_from` (FK to another year) |
| `audit` | time, action (login, password change, year created, year deleted, restore, reset), detail |

### years/sy-XXXX.db (one per school year, same schema each)
the final table list and relations are in `design/schema.md`; the tested SQL is `design/schema-year.sql`.
- Every child has a foreign key to its parent with `ON DELETE CASCADE` (delete a class and its learners, records and scores go with it, in one transaction); `PRAGMA foreign_keys=ON` on every connection, tested.
- `CHECK` constraints (grade/term/sex values, scores >= 0, points > 0), `UNIQUE` (LRN per year, class grade+section per year, test part order), `NOT NULL` where the app already requires it, indexes on every foreign key.
- Teacher name/designation for that year live here (per-year), the school itself lives in app.db.
- `PRAGMA user_version` per file + a migration runner; `journal_mode=WAL`, `synchronous=FULL`, `integrity_check` when a year is opened.
- No generic `records`/`extra` JSON columns. First session maps every field the app saves today so nothing is lost.

## API design (replaces the generic `/api/db/<store>`)
- `/api/auth/*` login, logout, setup, change-password, recover, me.
- `/api/years` list/create/archive/delete; `/api/years/<id>/classes`, `/learners`, `/tests`, ... Every route checks session, then the year id, then validates the body against a schema (types, lengths, allowed values) before any SQL.
- All SQL parameterised. Table and column names are written in code, never built from request text. A test feeds `' OR 1=1 --`, `"; DROP TABLE`, long strings, unicode and null bytes into every field and every URL part.
- Delete a year = type the label to confirm, takes a backup first, audit entry.

## "Create database for this school year" (School page)
- Button next to the School Year field: "Create database for 2026-2027". Creates the year file and registers it; if the label already exists it just opens it.
- The app has a **current year** (shown in the top bar with a switcher); every page, report, print and export reads the current year's database. Archived years open **read-only** (suggestion) until you reactivate them.
- On create, offer **carry over** (my suggestion): copy classes (and optionally promote learners to the next grade) from the previous year; tests and scores are not copied.
- Shared across years (app.db): school profile, settings, language. Competency bank: shared by default (tell me if it should be per year).

## Other things you did not mention (suggested, included in sessions below)
- Per-year and whole-app backup using SQLite's online backup (a plain file copy of a WAL database can be corrupt). Backup before every migration and before deleting a year. Existing `.katuwang` JSON backups still restorable.
- LAN: with a login the safest default is to bind `127.0.0.1` and open the LAN only for the phone page (tickets already exist). Option in Settings to allow signing in from other devices.
- Cookie flags `HttpOnly`, `SameSite=Strict`; CSRF check; Host-header check (DNS rebinding); `Content-Security-Policy` and no-sniff headers; request size limits; debug off; errors that never show SQL or file paths; no password or token in logs.
- Phone page keeps its own token but is only usable while a signed-in PC session has it open.
- Restore/import asks for the password again (it replaces data); import validated for size, structure and file type.
- Existing tests (`backend/tests/*`) updated; new pytest suites for auth, schema, injection, migration.

## Sessions (each small, per RULES.md)
- **A1** DONE. Design lock, no feature code: inventory every record shape the app saves (all stores incl. meta), final ERD, threat model in `SECURITY.md`, your answers to Decisions 1 to 4.
- **A2** DONE. Auth backend: `app.db`, `account` + hashing (scrypt from the standard library, no new dependency), sessions, lockout, factory seed, must-change gate, recovery code, audit. pytest.
- **A3** Auth screens: login page with hint, first-run setup (username-lock warning, hint, recovery code), Account page (change password, username shown locked), log out, idle lock, EN/Filipino text.
- **A4** Database manager: data folder, connection per year, `foreign_keys=ON`, migration runner, `school_year` registry, create/open/archive.
- **A5** Year schema: real tables, constraints and indexes; schema tests (FK cascade, CHECK, UNIQUE).
- **A6** API rework on the new schema; validation; remove generic `/db` routes; SQL-injection and fuzz tests.
- **A7** Migration of today's single database (and old browser data) into `app.db` + year databases, with backup first, row-count verification and rollback.
- **A8** Frontend: year switcher, "Create database" button, read-only archived years, carry-over, `db.js` pointed at the current year, all stores moved.
- **A9** Storage and packaging: portable `data/` folder, fallback path, `build_release.py`, online backup/restore, integrity check.
- **A10** Security pass: headers, CSRF, Host check, localhost default + LAN option, upload limits, import checks, dependency audit, checklist run.
- **A11** Clean-up: README, by-eye run, tests, todo.

Note: the depth plan (D6) is still open and independent; it can go before or after this.

## Questions for you (defaults used if you do not answer)
1. Portable `data/` folder instead of writing into the .exe (Decision 1): yes.
2. Recovery code plus "reset on this PC" (Decision 3a): yes.
3. Unencrypted files for now (Decision 4a): yes.
4. Archived years read-only, carry-over offered on create: yes.
5. App listens on this PC only by default; LAN is a setting: yes.
6. One account only for now (no teacher/admin roles). Say if the school needs several people.
