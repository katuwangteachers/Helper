# Threat model (A1)

App: local Flask server + browser window on a teacher's or school's Windows PC, data = names, LRNs, sex and grades of minors (Data Privacy Act of 2012, RA 10173: protect against unauthorised access). Phone camera uploads over the school Wi-Fi.

## Who might attack, and what they can do today
| # | Threat | Today | Fix (session) |
|---|---|---|---|
| T1 | Someone on the same Wi-Fi opens `http://<pc>:5000` | App listens on `0.0.0.0`; the data API has no sign-in, so all learner data can be read, changed or cleared | Listen on 127.0.0.1 only; LAN is an opt-in setting; every API route needs a session (A2, A10) |
| T2 | Web page in the teacher's browser calls `127.0.0.1:5000` (CSRF / DNS rebinding) | Nothing stops it | `SameSite=Strict` cookie, `Origin` and `Host` checks, JSON-only bodies (A10) |
| T3 | Guessing the password | n/a | scrypt, 5 tries then a growing pause (30 s, 1 m, 5 m, 15 m), audit entry (A2) |
| T4 | Factory login left unchanged | n/a | Server refuses everything but first-run setup while `must_change=1`; a new username must differ from `katuwang` (A2) |
| T5 | Password hint gives the password away | n/a | Hint refused if it contains the password or username; hint is shown only after a failed try; limit 120 characters; setup text warns (A2, A3) |
| T6 | Recovery code stolen from a printout | n/a | Stored only as a hash; one use; a new code on use; rate-limited like the password (A2) |
| T7 | SQL injection | Names come from fixed lists, so safe today, but `f"... {key_path} ..."` is one edit from unsafe | Parameters only; identifiers written in code; routes validate every body against a schema first; fuzz test with injection strings on every field and URL part (A6) |
| T8 | Path traversal through the year label or a file name | n/a (new feature) | Year file name generated (`sy-0001.db`), label is data; score `file` stored as a base name; backup/import never opens a path from input (A4, A6) |
| T9 | Malicious or huge import / photo | Import accepts any JSON up to the client limit; phone photo limit 15 MB, type-checked | Size and structure limits, schema check of every record before anything is written, restore needs the password (A6, A10) |
| T10 | Someone copies the `data/` folder or the laptop is stolen | Plain SQLite files | **Not solved by a login.** Documented; use BitLocker/Windows device encryption; SQLCipher listed as a later plan (decision 4) |
| T11 | Login session stolen (shared PC) | n/a | Random 256-bit token, only its hash stored, `HttpOnly` cookie, idle lock (default 30 min), absolute lifetime 12 h, logout ends it (A2, A3) |
| T12 | Stored text shown as HTML (XSS) | React escapes text; one `<img src=logo>` | Logo re-validated as real PNG/JPEG and served with its own type and `nosniff`; Content-Security-Policy (A10) |
| T13 | Error pages leak SQL, paths or tokens | Flask default errors | JSON errors with a short code; details only in a local log that never holds passwords, tokens, hints or LRNs (A10) |
| T14 | Data lost by a bad write, power cut, or a bad migration | WAL + `synchronous=FULL` already | Same, plus `integrity_check` on open, backup before migration and before deleting a year, online backup call (A7, A9) |
| T15 | Phone page used as a back door | One phone, ticket and code last 60 s | Kept; the ticket can only be issued from a signed-in PC session; the phone token reaches photo upload only (A10) |
| T16 | Old dependencies | Flask, psutil, PyInstaller | Pin versions, run `pip-audit` when network is allowed (A10) |

## Rules for every session of this plan (added to the checks)
1. No SQL built from text that came from a request, a file or the screen. Identifiers are constants.
2. Every route: session check first, then validation, then SQL.
3. No password, token, hint or LRN in a log, an audit line or an error message.
4. New text shown to the user has an English and a Filipino line.
5. A test for each rule the database or the API enforces, with a bad input that must fail.

## Honest limits
- A login keeps other people on the network and other web pages out. It does not protect the files from someone with the PC and the folder (T10).
- "Reset login on this PC" (decision 3a) is a deliberate way back in for someone physically at the PC who knows the School ID and school name. It is audited. Choosing no reset (3b) removes it and makes a lost password permanent.
