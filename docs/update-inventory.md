# Update inventory (plan "update", S1)
Read from Katuwang.zip (backend/, tools/, docs/), build_release.py, commit.py and vite.config.js on 2026-12-05. Facts are from the code; things I could not see are marked NOT SEEN. S2 corrected S1: the exe is ONE FILE (--onefile), not a folder.

## How Katuwang ships today
- `build_release.py` runs Vite, then PyInstaller `--onefile --noconsole` on `launcher.py`, then assembles `dist/Katuwang/` = `Katuwang.exe` + `README.txt` + `NOTICES.txt` + `data/README.txt`, and zips it as `dist/Katuwang-<version>.zip`. No installer. (`launcher.py` itself was not in the files I got.)
- The Flask backend runs inside the exe. The web app (Vite output) is added to the exe as `frontend_dist` and served by `serve_frontend` (`frontend_dist()` uses `sys._MEIPASS`, the folder a one-file exe unpacks into at each start). So a new web build today means a new exe.
- `commit.py` raises `version.py`, creates and pushes the new `vX.Y.Z` tag, and creates a GitHub Release on the source repo with the commit message as notes. This is not the signed app-update release; that is separately built and published by `tools/publish_release.py` to `update_net.RELEASES_REPO`.
- Data lives in `data/` NEXT TO Katuwang.exe (portable), else `%LOCALAPPDATA%\Katuwang` (storage.py `choose_data_dir`). It holds app.db, the school-year databases and `backups/`. The program folder and the data folder are separate, so an update that replaces program files and never touches `data/` is safe.
- Version: one line, `backend/app/version.py` (`__version__`), read by `commit.py` and shown at `/api/health`. Front end has no version of its own.
- Licenses: Ed25519 signature check in pure Python (`backend/app/ed25519.py`, `license_check.py`, public key in `PUBLIC_KEY_HEX`). I can reuse `ed25519.py` to verify update manifests: no new dependency.
- Already makes one outside call: `sky_moon.py` (urllib, fixed https host, timeout, any failure is silent, `KATUWANG_SKY=off` switch for offline schools). The update check copies this pattern exactly (switch name: `KATUWANG_UPDATE=off`).
- Sign-in gate: every `/api` route needs a session except the `PUBLIC` list (auth.py). New update routes stay behind the gate. The app listens on 0.0.0.0 (phones on Wi-Fi), so routes that change files must also be "this PC only" (the helper `phone.py` uses: `request.remote_addr in LOCAL_ADDRESSES`).
- The browser cannot call GitHub: the page's CSP is `connect-src 'self'` (auth.py). So the SERVER does all downloading; the page only talks to `/api/update/*`.
- Backups: `/api/backup` makes a whole-app backup into `data/backups/`. Apply will call that first.
- Erase (erase.py) wipes year files and backups only; I will keep `updates/` outside what it removes (check in S6).

## What an update has to replace
- Python code (backend) is inside the exe, so any backend change needs a new `Katuwang.exe` (one file). A web-only change needs only new `frontend_dist` files (Vite output incl. `sw.js` with its build id and `NOTICES.txt`).
- Windows cannot overwrite a running exe, and `Katuwang.exe` stays open while the app is open (run.py keeps the server and the window).

## Decision for S1: two kinds of update, one launcher-free mechanism
1. WEB update (small, most releases): download `frontend_dist` zip, verify, unpack to `updates/web/<v>/`. `frontend_dist()` prefers the newest verified folder whose manifest says `needsExe <= this exe's version`, else the bundled one. Takes effect on reload, no restart, no exe replaced, nothing for antivirus to notice. Roll back = delete the folder (the bundled web app is always still there).
2. FULL update (rare, when backend or the exe changes): download a zip holding the new `Katuwang.exe` (+ README/NOTICES), verify, unpack to `updates/full/<v>/`. On "Update now" the app writes a small `apply_update.cmd`, starts it, and exits. The script waits for `Katuwang.exe` to close, renames it to `Katuwang.exe.old`, moves the new exe in, never touches `data/`, starts `Katuwang.exe`, waits for `/api/health` to answer with the new version; if it does not within ~40 s it puts `Katuwang.exe.old` back. It is one file to swap, not a folder. A `.cmd` is used instead of a second exe, so the build does not change and there is no second program to sign.
- Both kinds use the same signed manifest, the same checks and the same Settings > Updates screen.
- Data format changes: the app already has schema versions (`APP_SCHEMA_VERSION`, `YEAR_SCHEMA_VERSION`). A release that raises them must say so in the manifest (`schema`), and the app refuses to roll back across a schema change instead of opening newer data with older code.

## Manifest (latest.json) - final shape
`{ "v": 1, "version", "date", "minVersion", "web": {file,size,sha256,needsExe}, "full": {file,size,sha256}, "schema": {app,year}, "notes_en", "notes_fil", "sig" }` - `sig` is Ed25519 over the other fields (canonical JSON: sorted keys, no spaces, ASCII). S3 added `v` (format number, so a future incompatible manifest is refused politely). At least one of `web` and `full`; file names are plain `.zip` names; sha256 is lowercase hex. Code: `backend/app/update_check.py` (`read` = genuine and well formed, `decide` = none / web / full, and `rollbackSafe` false when a data format rises). `decide` picks web only when the exe is new enough (`needsExe`), the data formats are unchanged, and this copy is not older than `minVersion`; otherwise full, or error `too_old` when there is no full file.

## Keys (important)
- Use a SEPARATE Ed25519 key pair for updates. Do not sign updates with the license key: if one leaks, the other must not fall with it.
- WARNING: Katuwang.zip contains `tools/keygen/private/signing.key`. RELEASE_CHECKLIST says the private key must not leave the seller PC or be shared. If that is your real license key, treat it as exposed and make a new pair before selling (KatuwangKeys, Step 1) and put the new public key in `license_check.py`. I did not copy or use the file.
- The update public key goes in `backend/app/update_check.py` (`UPDATE_PUBLIC_KEY_HEX`, placeholder until you run `python tools/update_keys.py` on your PC), with a release guard in `test_release_ready.py` like the license one (done in S3).

## NOT SEEN (needed later)
- `launcher.py` (what the exe runs first; S6b must know how it starts and whether it can run an update step) and `tools/make_notices.py`.
- The vite config needs NO change for versions: the version comes from the server at run time (`/api/update/status`).
- `docs/` privacy lines were not read yet (S10 will add the update-check line to `docs/sales/website-privacy-line.md`).

## S4: the check (update_net.py, update_state.py)
- Address: `https://github.com/<RELEASES_REPO>/releases/latest/download/latest.json` (`RELEASES_REPO` in update_net.py is `OWNER/katuwang-releases` until you create the repo; with the placeholder nothing is fetched). Redirects only to https on github.com / githubusercontent.com; 6 s timeout; answer capped at 20 KB; only the version number leaves (User-Agent). 404 = nothing published = "current".
- `POST /api/update/check`: `{"auto": true}` is the quiet check (skipped unless auto is on, last answer 20 h ago or more, last attempt 6 h ago or more); otherwise "Check now" (at most once per 10 s). Result words: current, available, offline, refused, too_old, off, unconfigured, wait, skipped. No internet is silent: only the attempt time is stored.
- Stored in `setting` (outside SETTING_KEYS and backups): updateAuto, updateChecked, updateTried, updateAvailable (full decision, for S5), updateError. The page sees `available` without file name or hash.

## S5: download and stage (update_stage.py)
- `POST /api/update/download` (this PC only, 202) starts a background download of the stored offer; the page polls `/status` (states available > downloading > ready, or error with a word). Download address: `https://github.com/<RELEASES_REPO>/releases/download/v<version>/<file>` - the release script (S8) must create the release with tag `v<version>` in the releases repo.
- Folder: `<data folder>/updates/` (beside katuwang.sqlite3). `tmp/<file>.part` while downloading (kept after a dropped connection; resumed with a Range request, restarted if the server ignores it or answers the wrong place), `<kind>/<version>/` when finished, with `staged.json`. erase.py and backups only touch named files, so `updates/` is not touched by either.
- Checks before anything is staged: free space (2.5x size + 50 MB), exact size, sha256, zip guards (no ../, absolute or drive paths, links, duplicates; max 5000 files / 2 GB), web package = index.html and no program files (.exe .dll .bat .cmd .ps1 ...), full package = Katuwang.exe.
- Not done yet (S6): applying, keeping the last 2 versions, and removing staged folders that no offer points to any more.

## S6a: apply a web update (update_apply.py)
- `POST /api/update/apply` (this PC only) writes `updates/active.json` {web, previous, skip}; `serve_frontend` calls `update_apply.web_dist()`, which serves the active staged web folder or, at ANY doubt (marker unreadable, folder or index.html missing, staged.json not matching, `needsExe` above this exe, exe already newer), the bundled web app. The page must reload afterwards (answer has `reload: true`).
- `POST /api/update/rollback` goes back to the previous web version or to the bundled app, and remembers the rolled-back version in `skip` so it is not offered again until a newer release exists.
- Status: `version` is now the RUNNING version (web update on top of the exe counts) and `canRollback` is new. The exe's own version stays `backend/app/version.py` (`update_apply.exe_version()`); `decide()` takes it as `exe` for `needsExe`.
- Keeps the last 2 web versions (active + previous) plus the ready offer; other staged folders are deleted. No backup is made for a web update: data, license and exe are untouched and schemas cannot change in a web update (`decide()` sends those to full).
- Windows: a folder with a file the browser is reading may not delete at once; deletion errors are ignored and retried at the next apply or rollback.

## S6b: apply a full update (update_full.py, update_state.apply_full)
- `POST /api/update/apply` for kind full (this PC only): needs the installed exe (`sys.frozen`), else error `not_installed`. Order: staged exe present > whole-app backup `backups/before-update-<v>-<time>.zip` (error `backup_failed`, nothing started) > write `updates/apply_update.cmd` (CRLF, ASCII; folder names with % or a quote are refused as `unsafe_path`) > start it detached > 1.5 s later close the window so the exe ends. Answer: status + `restart: true`.
- The script: wait for this process id to end (90 s) > move Katuwang.exe to Katuwang.exe.old (30 tries) > copy the staged exe in > start > `curl` /api/health for the new version (40 tries, 1 s) > success writes `ok <v>` to updates/apply-result.txt; any failure kills the new exe, restores the old one, starts it, writes `rolled_back <v>`; if nothing could be swapped it writes `not_applied <v>` and starts the app again. Log: updates/apply.log.
- Status `lastApply` = {result, version} or null. The staged full folder is kept by the existing prune (the ready offer).
- Assumptions (launcher.py NOT SEEN): closing the app window ends run.py and so the exe; the one-file exe's parent process leaves soon after; Windows 10+ has curl.exe. Tested only with fakes for launch and stop.
- Not built: manual rollback of a full update; the automatic put-back is the safety net.

## S7: the screens (front end, plan "update")
- `components/useUpdate.js` (one instance in App) > `UpdateChip.jsx` (top bar, beside the license chip) and `UpdatesCard.jsx` (Settings, after Effects). `SettingsPage` gets the object as the `update` prop.
- `lib/update.js` gained the display rules (no React, tested): `phaseOf`, `actionOf` (download | apply | none), `needsRestart`, `chipPhase`, the word tables `UPDATE_TEXT`, `ERROR_TEXT`, `LAST_APPLY_TEXT`, and `waitForRestart` (waits until /api/health goes away or 6 polls pass, then until it answers; 90 s at most). English text is the lang key; `lang.js` FIL_UPDATE holds the Filipino.
- Quiet check: 4 s after the app opens, `updateCheck(true)` (the server skips it unless due). Silent on any failure.

## S8: the release script (tools/publish_release.py)
- Reads `update.key` (64 hex chars = the 32-byte secret, as the key tool test shows), builds `dist/release/{web-<v>.zip, full-<v>.zip, latest.json}`, signs with `update_check.sign`, and re-reads its own manifest with `update_check.read` before finishing.
- Stops if the key's public half differs from `UPDATE_PUBLIC_KEY_HEX` in the build (installed copies would refuse the release), or on `--publish` with the placeholder repo. `--force` skips both, for a test repo only.
- Web zip = everything in frontend/dist, refused if it holds a program file; `needsExe` defaults to this build's own version. Full zip = only Katuwang.exe. Zip members are sorted with a fixed time, so the same files give the same sha256.
- `--publish`: `gh release create v<version> <files> --repo <RELEASES_REPO> --latest`. The tag v<version> is what the app downloads from (update_net). A test release needs a real x.y.z version higher than the test copy.

## S9: Load update file (offline schools)
- `POST /api/update/load` (update_state.post_load): multipart `files`, one `.json` (the signed notice, 20 KB max) and the zip it names (matched by file name; folders in the name are ignored). Saved under updates/tmp/load/ and always removed. The notice goes through `update_check.read` + `decide` against the RUNNING version, then `update_stage.stage_file` (size, sha256, zip guards, package shape), then the decision is stored as the available update, so the status is `ready` and Update now works as after a download.
- Error codes (409 unless noted): off, refused (bad signature or malformed notice), too_old, current (nothing newer), missing_file (message names the zip), bad_download, bad_package, no_space, stage_failed; bad_files (400), too_large (413), this_pc_only (403).
- launcher.py (seen in S9) is only `from backend.run import main`, with a Windows message box when startup raises. Nothing in it starts or closes the app differently from run.py.

