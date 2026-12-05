"""Make (and optionally publish) a Katuwang update release - plan "update" S8. Run on YOUR PC, after `python build_release.py --release`.

    python tools/publish_release.py --notes-en "What changed" --notes-fil "Ano ang nagbago"            # build only: dist/release/ (nothing is sent anywhere)
    python tools/publish_release.py --notes-en "..." --notes-fil "..." --publish                         # also creates the GitHub Release with the gh tool

Writes, into dist/release/:  web-<v>.zip (frontend/dist = the new web app, for a WEB update), full-<v>.zip (Katuwang.exe, for a FULL update),
latest.json (the signed notice the app reads). The GitHub Release is tagged v<version> in the public releases repo (update_net.RELEASES_REPO),
because that is the address the app downloads from. The private key (update.key, made by tools/update_keys.py) is read here and never leaves
this PC: it is not put in any file that is uploaded.

Before it signs, it checks that the key matches the public key BAKED INTO the build (update_check.UPDATE_PUBLIC_KEY_HEX). If they differ, every
installed copy would refuse the release, so it stops (use --force only for a test repo).
Rule of thumb for --needs-exe: the oldest Katuwang.exe the new web files still work with (default: the version of this build, always safe).
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.app import ed25519, update_check, update_net, version as app_version  # noqa: E402
from backend.app.appdb import APP_SCHEMA_VERSION  # noqa: E402
from backend.app.update_stage import BLOCKED_IN_WEB  # noqa: E402
from backend.app.yearschema import YEAR_SCHEMA_VERSION  # noqa: E402

FIXED_TIME = (2020, 1, 1, 0, 0, 0)  # the same files always give the same zip (and the same sha256)


class ReleaseError(Exception):
    pass


def read_secret(path):
    try:
        secret = bytes.fromhex(Path(path).read_text("ascii").strip())
    except (OSError, ValueError):
        raise ReleaseError(f"Cannot read the update key at {path}. Make one on your PC with: python tools/update_keys.py")
    if len(secret) != 32:
        raise ReleaseError(f"{path} is not an update key (32 bytes expected).")
    return secret


def write_zip(target, members):
    """members: list of (name, bytes). Sorted, fixed time, no extra fields."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in sorted(members):
            info = zipfile.ZipInfo(name, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, data)


def web_members(dist):
    dist = Path(dist)
    if not (dist / "index.html").is_file():
        raise ReleaseError(f"{dist / 'index.html'} is missing. Run the Vite build first (build_release.py does).")
    members = []
    for path in sorted(p for p in dist.rglob("*") if p.is_file()):
        if path.suffix.lower() in BLOCKED_IN_WEB:
            raise ReleaseError(f"A web update cannot hold a program file: {path.relative_to(dist)}")
        members.append((path.relative_to(dist).as_posix(), path.read_bytes()))
    return members


def describe(path, needs_exe=None):
    data = Path(path).read_bytes()
    out = {"file": Path(path).name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    if needs_exe:
        out["needsExe"] = needs_exe
    return out


def build(version, out_dir, secret, dist=None, exe=None, notes_en="", notes_fil="", min_version="0.1.0", needs_exe=None, today=None):
    """Write the zips and the signed latest.json into out_dir. `dist` None = no web update, `exe` None = no full update. Returns (manifest, [paths])."""
    try:
        update_check.parse_version(version)
        update_check.parse_version(min_version)
    except ValueError:
        raise ReleaseError("Versions look like 1.4.0 (three numbers).")
    if dist is None and exe is None:
        raise ReleaseError("Nothing to release: give a web build (dist) or Katuwang.exe.")
    out_dir = Path(out_dir)
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True)
    files, web, full = [], None, None
    if dist is not None:
        path = out_dir / f"web-{version}.zip"
        write_zip(path, web_members(dist))
        web = describe(path, needs_exe or app_version.__version__)
        files.append(path)
    if exe is not None:
        exe = Path(exe)
        if exe.name != "Katuwang.exe" or not exe.is_file():
            raise ReleaseError(f"{exe} is not a Katuwang.exe. Run build_release.py first.")
        path = out_dir / f"full-{version}.zip"
        write_zip(path, [("Katuwang.exe", exe.read_bytes())])
        full = describe(path)
        files.append(path)
    fields = {"v": update_check.FORMAT, "version": version, "date": (today or date.today()).isoformat(), "minVersion": min_version,
              "web": web, "full": full, "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION},
              "notes_en": notes_en.strip(), "notes_fil": notes_fil.strip()}
    manifest = update_check.sign(secret, fields)
    text = json.dumps(manifest, indent=1, ensure_ascii=True)
    (out_dir / "latest.json").write_text(text, "ascii")
    update_check.read(text, ed25519.public_key(secret))  # what we wrote must pass the app's own reader
    return manifest, files + [out_dir / "latest.json"]


def key_problems(secret):
    """Why a release signed with `secret` would be refused by the installed apps (empty = fine)."""
    mine = ed25519.public_key(secret).hex()
    baked = update_check.UPDATE_PUBLIC_KEY_HEX
    if baked == "00" * 32:
        return ["update_check.UPDATE_PUBLIC_KEY_HEX is still the placeholder: no copy would accept this release."]
    if mine != baked:
        return [f"update.key does not match UPDATE_PUBLIC_KEY_HEX in this build (key gives {mine[:12]}..., build has {baked[:12]}...): every copy would refuse the release."]
    return []


def gh_command(repo, version, paths, notes):
    return ["gh", "release", "create", f"v{version}", *map(str, paths), "--repo", repo, "--title", f"Katuwang {version}", "--notes", notes or f"Katuwang {version}", "--latest"]


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--version", default=app_version.__version__)
    p.add_argument("--notes-en", default="")
    p.add_argument("--notes-fil", default="")
    p.add_argument("--min-version", default="0.1.0", help="the oldest version allowed to update straight to this one")
    p.add_argument("--needs-exe", default=None, help="oldest Katuwang.exe the web files work with (default: this build's version)")
    p.add_argument("--key", default=os.environ.get("KATUWANG_UPDATE_KEY", str(ROOT / "update.key")))
    p.add_argument("--dist", default=str(ROOT / "frontend" / "dist"))
    p.add_argument("--exe", default=str(ROOT / "build" / "pyinstaller" / "Katuwang.exe"))
    p.add_argument("--out", default=str(ROOT / "dist" / "release"))
    p.add_argument("--no-web", action="store_true")
    p.add_argument("--no-full", action="store_true")
    p.add_argument("--publish", action="store_true", help="create the GitHub Release with gh (needs gh installed and signed in)")
    p.add_argument("--force", action="store_true", help="skip the key and repo checks (a TEST repo only)")
    a = p.parse_args(argv)
    try:
        secret = read_secret(a.key)
        problems = key_problems(secret)
        if a.publish and not update_net.configured():
            problems.append("update_net.RELEASES_REPO is still OWNER/katuwang-releases.")
        if problems and not a.force:
            raise ReleaseError("Stopped:\n  - " + "\n  - ".join(problems))
        for line in problems:
            print("WARNING (forced):", line)
        manifest, paths = build(a.version, a.out, secret, None if a.no_web else a.dist, None if a.no_full else a.exe,
                                a.notes_en, a.notes_fil, a.min_version, a.needs_exe)
    except ReleaseError as e:
        print(e)
        return 1
    for path in paths:
        print(f"{path}  {path.stat().st_size:,} bytes")
    command = gh_command(update_net.RELEASES_REPO, a.version, paths, a.notes_en)
    if not a.publish:
        print("\nBuilt only. To publish, run it again with --publish, or:\n  " + " ".join(command))
        return 0
    if shutil.which("gh") is None:
        print("The gh tool is not installed. Install it from https://cli.github.com and run `gh auth login`, or upload the files by hand on the Releases page, tagged v" + a.version)
        return 1
    return subprocess.call(command)


if __name__ == "__main__":
    sys.exit(main())
