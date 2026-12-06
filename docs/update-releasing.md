# Releasing a Katuwang update (plan "update" S8)
Do the one-time setup once. After that, each release is steps A to E.

## One-time setup (on YOUR PC)
1. Make the update key pair: `python tools/update_keys.py`. It writes `update.key` (PRIVATE: keep it offline, make a copy on a USB stick, never send it, never put it in GitHub) and prints the public line.
2. Paste the public line into `backend/app/update_check.py` as `UPDATE_PUBLIC_KEY_HEX`. It must NOT be the license key.
3. On github.com make a PUBLIC repo for releases only, e.g. `katuwang-releases` (it holds built files only; your source code repo stays private). Put `OWNER/katuwang-releases` (your real name) in `backend/app/update_net.py` as `RELEASES_REPO`.
4. Install the GitHub tool from https://cli.github.com and run `gh auth login`.
5. `KATUWANG_RELEASE=1 python -m unittest backend.tests.test_release_ready` must pass (it fails on the placeholder key or repo).

## Each release
A. Set the version in `backend/app/version.py`, then run `python commit.py "what changed"`. The helper reads the version and tags/releases it only if it differs from HEAD. The GitHub Release on the source repo uses the commit message as notes; it does not provide an in-app update. The signed update is published separately in steps C-D. The new version must be higher than every installed copy.
B. `python build_release.py --release` (builds the web app and Katuwang.exe).
C. `python tools/publish_release.py --notes-en "What changed" --notes-fil "Ano ang nagbago"` builds `dist/release/` and sends nothing. Look at the sizes it prints.
D. `python tools/publish_release.py --notes-en "..." --notes-fil "..." --publish` creates the GitHub Release `v<version>` with `web-<v>.zip`, `full-<v>.zip` and `latest.json`.
E. On a test PC with the OLD version: Settings > Updates > Check now > Download > Update now. Then run the by-hand drill in todo.md.

## Which file does a copy take?
- Web files changed only, the data formats unchanged: the app takes `web-<v>.zip` (no restart) if its exe is at least `--needs-exe`.
- Backend, exe or a data format changed: the app takes `full-<v>.zip` (restart, backup first). Use `--no-web` for such a release so no one gets web files that need the new program.
- `--min-version`: copies older than this are told to get a new Katuwang from you (too old to update straight).

## Taking a bad release back
Delete the GitHub Release (or publish a higher version that fixes it). Copies that already updated can use "Go back to the last version" (web) or come back by themselves if the new exe does not start (full).

## Test release
Use a throwaway public repo: set it in `update_net.RELEASES_REPO`, use a test key with `--key` and `--force` and a version higher than your test copy (versions are x.y.z only; a name like `v0.0.1-test` is not allowed). Put the real repo and key back before the real release.
