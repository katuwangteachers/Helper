# todo.md (accounts)

## Done
- A2: sign-in backend. New `backend/app/appdb.py` (app.db, migration 1 = the tested draft schema, foreign keys on, WAL, refuses a newer version), new `backend/app/auth.py` (factory seed katuwang/katuwang; setup gate enforced by the server; username chosen once and locked; password change; recovery code; reset on this PC with School ID + school name; scrypt n=2^15 r=8 p=1 from the standard library, 74 ms; sessions as hashed tokens in an HttpOnly SameSite=Strict cookie, 30 min idle / 12 h limit, one session at a time; lockout 5 tries then 30 s, 1 m, 5 m, 15 m shared by login, recovery and reset; Host must be an IP or localhost; foreign Origin refused; audit list with no secrets). `__init__.py` calls `init_auth` after the phone guard. Every `/api` route now needs a session except health, `/api/auth/me|login|recover|reset-login` and the phone's own token routes. README updated. Tests: 63 pass (29 old, updated to sign in, + 34 new: lockout timing, expiry, gate, hint rules, recovery, reset, host/origin, injection text, no secrets in logs).
- A1: design lock (no app code changed). `design/schema.md`: inventory of every store and `meta` key the app saves, mapped to tables, relations, rules. `design/schema-app.sql` and `design/schema-year.sql`: the draft schemas. `design/check_schema.py`: loads both into SQLite with foreign keys on and runs 37 checks (cascades, unique, bad values, path tricks, injection text kept as data); all 37 pass (`python3 -I check_schema.py`). `design/SECURITY.md`: threat model with 16 threats, each mapped to a session. Your six answers locked as the defaults in `plan.md`.
- A0: plan written.

## Next session
- A3: login page, first-run setup screen (username-locked warning, hint, recovery code), Account page (change password), log out, idle lock, English and Filipino text. Needs the frontend (`src.zip`) re-attached. IMPORTANT: install A2 and A3 together; with only A2 the current screens get 401 and show errors.

## Still to check
- Run `python -m pytest backend/tests` on your PC (63 should pass). Python 3.13 here; `hashlib.scrypt` needs the OpenSSL that official Windows Python includes (check once after a PyInstaller build in A9).
- No screens changed yet.

## Decisions made in A2 (tell me if wrong)
- One session at a time: signing in, changing the password or using the recovery code signs every other window out.
- After a failed try the hint is shown whatever username was typed, so nobody can use it to test usernames.
- The pause is for the whole account (one account), so someone who can reach the sign-in page could keep it paused. With the default (this PC only) that means only people at the PC; with the LAN switch on, see A10 (per-address limit).
- Reset on this PC puts back the factory PASSWORD but keeps the username and locks it (it never changes). The reset proof reads the school name and ID from the old `records` store for now; A4/A7 move it to `app.db`.
- Username allowed characters: letters, numbers, dot, dash, underscore, 3 to 40; not case sensitive when signing in.
- Password: 8 to 128 characters, not the factory one, not the username, not a short list of common ones, at least 3 different characters.
- `backend/tests/__init__.py` added so the tests share `helpers.py`.

## Findings from A1 (tell me if wrong)
- Theme, sidebar, step and report tab move to browser storage (they are per device, today they are shared by every device on the network).
- LRN stays unique per class, as the app checks now. Say if you want it per year.
- The `scans` store is written by no screen; kept only so a restored backup row is not lost.
- The schema adds one small `pref` table per year for "last used" choices (last class, term, printed test).
- Not yet done and not in any session: encrypting the data files (needs a decision later, see plan decision 4).
