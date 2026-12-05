# Compliance audit (plan "comply", C1) - read-only

Not legal advice. This lists facts found in the code so the legal texts (C2/C3) match what the app really does.
Read: src.zip (front end) and Katuwang.zip (backend, key tool). Date of reading: 2026-12-05.

## What this audit could NOT see (please send for C11)
- `package.json` / `package-lock.json` (no exact npm versions), `vite.config`, the build/run script, `index.html`, `icon.svg` and the `templates/` and `public/` folders are not in the zips.
- The real default host/port of the server (C0 found 0.0.0.0; the start script is not in the zips).
- So: front-end CSP could not be tested against a build. A policy is proposed (section E) but NOT applied.

## A. Data inventory (item 7: only what is needed)
| Data | Where (file/table) | Why it is needed | Optional? | Verdict |
|---|---|---|---|---|
| Learner last, first, middle name | year db `learner` | rosters, sheets, class record, SF2 | middle name optional | keep |
| LRN (12 digits) | `learner.lrn` | printed on DepEd forms | optional ('' allowed) | keep, mark optional in the form text |
| Sex M/F | `learner.sex` | SF2/SF9-type forms | optional ('' allowed) | keep |
| Scores, answers, class record, attendance marks | year db `score*`, `ecr_*`, `desc_*`, `attendance_*` | the product itself | - | keep |
| Answer-sheet pictures | year db `scan` (imported sheets only); `score_page.file` is a file NAME only | reading/re-checking | - | keep; tell users a picture may show handwriting/names |
| Teacher name, designation | year db `teacher` | printed headers | yes | keep |
| School name, ID, division, address, logo | app.db `school` | printed headers | yes | keep |
| Class grade, section, adviser | year db `class` | the product | adviser optional | keep |
| Account: username, scrypt hash, salt, hint (<=120), recovery hash, failed count, lock time | app.db `account` | sign-in | hint optional | keep. Hint is shown after a failed try (by design); `hint_problem` refuses a hint that contains the password |
| Sessions (SHA-256 of token, times) | app.db `session` | sign-in | - | keep; token itself is never stored |
| Login attempts: time, ok, **remote IP** | app.db `login_attempt` | lock-out after failures | - | keep; list is capped (KEEP_ATTEMPTS) so it does not grow. IP is personal data: say so in the privacy text |
| Audit list: time, action, detail<=300 | app.db `audit` | owner can see sign-ins/backups | - | keep; details hold no password/hint/token/names (checked every `audit()` call) |
| License: client **name**, plan, dates, features, key id | inside the signed code; shown on License page | proof of license | name needed for the code | keep; the code travels by message, so avoid putting more than a name in it |
| Seller side: `private/clients.csv` (name, contact, plan, dates, paid, promo, note, price) | key tool on YOUR computer | sales records, promo count | contact/note optional | personal data of buyers: needs notice (C2), safe place, backup, deletion on request (C10) |
| Settings, language, theme, clock/calm choice | app.db `setting`; browser localStorage | comfort | - | keep |
Nothing found that is collected "just in case". No analytics, no telemetry, no crash reporting, no advertising code.

## B. Network and tracking (items 4, 5, 8)
- Front end: all `fetch()` calls go to the app's own `/api/...`, `/index.html`, bundled template files, or blob/data URLs. No external URL is requested. External-looking URLs in the code are XML namespaces, `localhost`/private-IP examples and test fixtures only.
- No web fonts (system font stack in `--sans`), no CDN, no map/analytics script.
- Service worker (`sw.js`) caches the app shell in the browser's Cache Storage; it contacts only the app's own server.
- Browser storage used: one session cookie (HttpOnly, SameSite=Strict, strictly necessary); localStorage keys for display choices only (calm/motion, 24-hour login clock, theme/sidebar/language-type prefs); Cache Storage (app shell). No `sessionStorage`, no IndexedDB, no other cookie.
- Result for the texts: no consent banner is needed for the app; a short "what we store on this device" notice is enough (C2). Sales site: depends on what you add (C10).

## C. Where the data can travel (matters for "stays on this device")
- Backups (`.katuwang`) are made by the user and may be copied anywhere by the user.
- The server listens on all network interfaces by default, so a phone on the same Wi-Fi can open the phone page (`/phone`, protected by a 6-digit PIN that the app shows). Data only leaves the PC to a device the teacher pairs. The texts must say this, and tell users to use a network they trust.
- Nothing is sent to you (the seller) or to any third party.

## D. Security headers now (backend `auth.py`, `phone.py`)
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`. Passwords scrypt-hashed; constant answer for wrong user/password; lock-out after failures.

## E. CSP proposal (C1b: built in, OFF by default; see the end of this section)
`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
Why these: React sets inline `style` attributes; pictures are data: and blob: URLs; pdf.js runs a worker (`pdf.worker.min.mjs`); the camera needs no CSP entry. To apply: add to `auth.py` line ~152, then open every page once (Check, Print, Results, Builder, phone page, PDF import) and watch the console for violations. Do it with your build, in C1b or C11.

C1b result: `auth.py` has `FULL_CSP` (the policy above) and the switch `KATUWANG_CSP`: not set = as before; `report` = also sends it as `Content-Security-Policy-Report-Only` (the browser console lists what it would block, nothing breaks); `enforce` = sends it as the real policy. Tested on the server side (test_headers.py). NOT tested in a browser: no build was possible here (no network for `npm ci`), and `index.html` is not in the zips. A by-eye check of what could trip the policy, from reading `src`: (1) pdf.js sets its worker from `pdf.worker.min.mjs?url`, a file of the app (`worker-src 'self'`, fine; if Vite turned it into a data: URL the console will say so); (2) pdf.js may try to build fonts with `new Function` and falls back by itself if that is blocked (`script-src` has no `unsafe-eval`; the console may show one notice); (3) no `eval`, `new Function`, `importScripts`, `document.write` or `javascript:` in `src` itself; (4) `index.html` must have no inline `<script>` (e.g. a theme-before-paint snippet): this is the most likely thing to fail, and I could not see the file.

## F. Findings (what to do, and in which session)
| # | Finding | Action | Session |
|---|---|---|---|
| F1 | Learner data = minors' data (name, LRN, sex) | Texts say the teacher/school must be allowed to process it; acceptance box; Data Privacy Act duties to be checked with a lawyer/NPC | C2, C3 |
| F2 | Server on all interfaces, phone page by PIN | DONE S11: phone link on only while a ticket waits or a phone is connected; see docs/phone-link-note.md (privacy line to correct) | C2, C3, S11 |
| F3 | CSP has no script/img/connect limits | C1b: the full policy is ready behind a switch (`KATUWANG_CSP=report` then `enforce`); turn it on only after the by-eye run in todo.md | C1b / C11 |
| F4 | Two trials: the app's own trial is **7 days** (`tiers.TRIAL_DAYS`), the key tool's "Trial" code is **14 days** (`keys_core.end_for`, label "Trial (14 days)") | Decide the one truth; every page, post and button must say the same | C9 |
| F5 | Stale comment in `keys_core.py` (`periods = 91 days per term`); the code really uses `tiers.DAYS_PER_PERIOD` = 121 | Fix the comment at the next edit of that file | C9 |
| F6 | `deped_logo.png` and `deped_seal.png` are printed on the ECR and the attendance sheet; source/permission unknown | Decide: written permission, or replace with a plain "Department of Education" text header; add the disclaimer | C5 |
| F7 | Copy says "All-in-one digital companion that simplifies ..."; settings cite "DepEd Order 15, s. 2026"; SF2/ECR formats follow DepEd forms | Review wording, add "independent tool, not made or endorsed by DepEd; check outputs before submitting" | C5 |
| F8 | Excel templates (`ECR`, `FINAL`, `gmrcECR`, `sshsECR`, `sshsFINAL`, `ECRALL`, `SF2`) are bundled; `gmrc`/`sshs` look school-specific; origin unknown and the folder is not in the zips | You confirm who made each file and that sharing is allowed | C1b / C5 |
| F9 | Buyer records in `private/clients.csv` | Notice + safe place + deletion route | C2, C10 |
| F10 | `devtoolsGuard.js` blocks right-click (outside text fields), F12, view-source | Deterrent only; check it does not hurt keyboard/assistive-tech use | C8 |
| F11 | `Modal`: aria-modal and Esc, no focus trap (C0) | Fix | C8 |
| F12 | Alt text: decorative `alt=""` on logos/seals; informative images have text (CornerDialog, ImportSheetDialog, SchoolPage) | Full pass | C6 |
| F13 | Icon provenance unknown (see assets.md) | You confirm | C1b |
| F14 | No `package.json` in the zips | DONE in C1b: received; `third-party.md` now has exact npm versions. Python versions still need a `pip freeze` from the build machine | C1b |
