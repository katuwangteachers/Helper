# Release checklist (plan "license" S8b / S8c; plan "devlock" S9 items marked D)

Do these in order. Stop at the first item that fails.

## A. Before the build
1. Your key exists and is backed up in TWO places (KatuwangKeys: Step 1 -> Back up private key).
2. Copy the PUBLIC key (Step 1 -> Copy public key) into `backend/app/license_check.py` `PUBLIC_KEY_HEX`. Never the private key.
3. Set `ENFORCE = True` in `backend/app/license_state.py` (release build only; dev copies keep False).
4. Run the guard: `KATUWANG_RELEASE=1 python -m unittest backend.tests.test_release_ready` -> 3 tests pass.
5. Run the whole backend suite and the front-end tests. Only the known old failures may remain.
6. Make one test code with KatuwangKeys for each of: School year, Terms, Promo, Trial. Keep them for step C. (D) Each needs the Machine ID of the test PC (it is on the License page, "Copy request"); the window refuses to make a code without one. Make one more code for a SECOND Machine ID (a second PC or a VM) for step C.
6b. (D) Put your GitHub name in `RELEASES_REPO` (`backend/app/update_net.py`). Katuwang asks for `revoked.json` at the top of the `main` branch of that repo; while the placeholder `OWNER` is there, the moved-license check asks nothing (and nobody is ever stopped).
6c. (D) KatuwangKeys -> My clients -> "Make revoked.json" once (even with no moves), upload `KatuwangKeys_data/revocation/revoked.json` to that branch. Open the raw address in a browser: it must show the JSON. After every later move, make it again and upload again.

## B. The build
7. `python build_release.py --release` -> `dist/Katuwang/`. With `--release` the build STOPS while the public key is the placeholder or ENFORCE is False (without the flag these are only warnings).
8. `dist/Katuwang/` must NOT contain: KatuwangKeys, `private`, `clients.csv`, any `.lic`, `signing.key`, `private.key` (the build stops by itself if it finds them; check by eye too).
9. `python build_release.py --keys-only` -> `dist/KatuwangKeys/` (beside, never inside, `dist/Katuwang/`). The build now bundles `tiers.py` with `ed25519.py` and `license_check.py` for it (done in S8b).
10b. (comply C12) The build makes `NOTICES.txt` (react, pdf.js, Flask ... license texts) into the app and copies it beside `Katuwang.exe`. If a part's notice is missing it prints NOT FOUND; with `--release` the build stops, otherwise it only warns. `dist/Katuwang/NOTICES.txt` must exist and say nothing like NOT FOUND.

## C. Test the real Katuwang.exe on a clean Windows PC (no earlier app.db)
10. First start: sign in -> the "Welcome to Katuwang" screen shows the Free vs Premium table, "Try Premium free for 7 days" and "Continue with Free".
11. Continue with Free: top bar says Free. Add 2 classes; the 3rd Add is disabled. Consolidator shows the lock card. Builder "Fill ... at random" is locked.
12. Paste a wrong code -> a plain error. Paste the School year test code -> Premium emblem, "{n} day(s) left", all limits gone, the Consolidator opens.
13. Paste a code that ends earlier or on the same day -> refused (`not_newer`). Paste the Terms code on a fresh copy -> works, shows "Covers: School year ..., terms ...".
14. Trial: on a fresh copy press the 7-day trial -> Premium; the button is gone afterwards. Set the PC clock forward 8 days -> back to Free, nothing deleted.
15. Clock back: set the clock to yesterday after using the app -> the License page shows the clock note; the days left do not grow.
16. Check 100 scanned sheets on Free (or lower `LIMITS["sheets"]` in a test copy): the 101st is refused with a plain message; results and printing still open.
17. Backup, delete a class, restore the backup: counters and the lock do not reset.
17a. (D) Wrong computer: copy `app.db` of the test PC to the second PC (or paste the School year code made for PC 1 on PC 2) -> Free, "This license is not for this computer", nothing deleted, the request card shows PC 2's Machine ID. A code made for PC 2 then works there.
17c. (D) Move: in KatuwangKeys make "Move to a new computer" for PC 1's client with PC 2's Machine ID (same end date, "Moved" on the old line). A second move in the same term is refused. Paste the new code on PC 2: Premium. Make revoked.json again, upload, open Katuwang online on PC 1: it drops to Free with "This license was moved to another computer." PC 2 stays Premium. Offline PC 1 keeps the message.
17d. (D) Trial: on a PC that used the trial, delete `app.db` -> the trial is still used (marker in `%PROGRAMDATA%\Katuwang`). Release file: Save on PC 1, Load on PC 2 -> trial and Free count carry over.
17e. (D) Sheets and reports: print a sheet and a report with a Premium code: "Licensed to: <name>" under the footer / signature; scan the printed sheet with Check: it reads as before. Free copy: no line.
17b. About -> "Open-source notices" opens the license texts in a new tab (works in the built exe; in `dev.py` it shows the app instead because the dev server has no such file).
18. Antivirus: both exes open without a warning on the seller PC and a client PC.

## D. Ship
19. Zip only `dist/Katuwang/`. Never zip `dist/KatuwangKeys/` or `tools/`.
19b. (D) Privacy and Terms say the app asks GitHub once a day for `revoked.json` and that `KATUWANG_UPDATE=off` turns it off (policy v0.4, texts of 2026-12-08). If you change either behaviour, change the text first.
20. Keep the private key and `KatuwangKeys_data/` off any machine you share.
