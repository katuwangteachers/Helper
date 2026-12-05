"""Raise the version, commit and push Katuwang to GitHub.

Usage:
    python commit.py "Describe the change"                 patch bump (0.1.0 -> 0.1.1), commit everything, tag, push
    python commit.py "Describe the change" --bump minor    0.1.1 -> 0.2.0   (new feature)
    python commit.py "Describe the change" --bump major    0.2.0 -> 1.0.0   (big release)
    python commit.py "Describe the change" --set 1.0.0     use exactly this version
    python commit.py "Describe the change" --bump none     keep the version (no tag)
    python commit.py "Describe the change" --staged        commit only what you already staged
    python commit.py "Describe the change" --no-push       commit and tag here, push later
    python commit.py "Describe the change" --dry-run       show what would happen, change nothing

The version lives in backend/app/version.py (the app shows it at /api/health). The commit message becomes "v0.1.1: Describe the change"
and the commit gets the tag v0.1.1. If no origin remote is configured, the script asks for its GitHub URL, adds it as origin, and pushes.
Files that hold keys, passwords or the teacher's data are never committed: the script stops and names them.
"""

import argparse
import fnmatch
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VERSION_FILE = ROOT / "backend" / "app" / "version.py"
VERSION_LINE = re.compile(r'^(__version__\s*=\s*")(\d+)\.(\d+)\.(\d+)(")', re.M)
# Never commit these, even if .gitignore is changed by mistake. Matched against each changed path (lower case, forward slashes).
FORBIDDEN = ["*.key", "*.pem", "*/private/*", "private/*", ".env", "*/.env", ".env.*", "*/.env.*", "*.db", "*.db-wal", "*.db-shm", "*.sqlite", "*.sqlite3"]


def read_version(text):
    m = VERSION_LINE.search(text)
    if not m:
        raise ValueError(f'No __version__ = "x.y.z" line found in {VERSION_FILE.relative_to(ROOT)}')
    return tuple(int(m.group(i)) for i in (2, 3, 4))


def bump(version, kind):
    major, minor, patch = version
    if kind == "major":
        return (major + 1, 0, 0)
    if kind == "minor":
        return (major, minor + 1, 0)
    if kind == "patch":
        return (major, minor, patch + 1)
    if kind == "none":
        return version
    raise ValueError(f"Unknown bump: {kind}")


def parse_version(text):
    m = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", text.strip())
    if not m:
        raise ValueError(f"'{text}' is not a version like 1.2.3")
    return tuple(int(x) for x in m.groups())


def with_version(text, version):
    return VERSION_LINE.sub(lambda m: f'{m.group(1)}{version[0]}.{version[1]}.{version[2]}{m.group(5)}', text, count=1)


def forbidden(paths):
    """The paths that must not be committed."""
    bad = []
    for p in paths:
        low = p.replace("\\", "/").lower()
        if any(fnmatch.fnmatch(low, pat) for pat in FORBIDDEN):
            bad.append(p)
    return bad


def git(*args, check=True, capture=True):
    r = subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=capture)
    if check and r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed:\n{(r.stderr or r.stdout).strip()}")
    return r


def fmt(v):
    return ".".join(str(x) for x in v)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("message", help="what changed, in a few words")
    ap.add_argument("--bump", choices=["patch", "minor", "major", "none"], default="patch")
    ap.add_argument("--set", dest="exact", metavar="X.Y.Z", help="use exactly this version")
    ap.add_argument("--staged", action="store_true", help="commit only what is already staged (default: stage everything)")
    ap.add_argument("--no-push", action="store_true", help="do not push")
    ap.add_argument("--dry-run", action="store_true", help="show the plan, change nothing")
    args = ap.parse_args(argv)
    message = args.message.strip()
    if not message:
        print("Write what changed, for example: python commit.py \"Add Dong the clock companion\"")
        return 2

    try:
        if git("rev-parse", "--is-inside-work-tree", check=False).stdout.strip() != "true":
            print("This folder is not a git repository yet. Run once:  git init  then  git remote add origin <your GitHub URL>")
            return 2
        text = VERSION_FILE.read_text(encoding="utf-8")
        old = read_version(text)
        new = parse_version(args.exact) if args.exact else bump(old, args.bump)
        tag = f"v{fmt(new)}"
        tagging = new != old
        if tagging and git("tag", "--list", tag).stdout.strip():
            print(f"The tag {tag} already exists. Pick another version with --set, or use --bump none.")
            return 1
        branch = git("symbolic-ref", "--short", "HEAD").stdout.strip()   # also works before the very first commit
        remote = git("remote", "get-url", "origin", check=False)
        has_remote = remote.returncode == 0
        origin_url = None
        if not has_remote and not args.no_push and not args.dry_run:
            try:
                origin_url = input("No GitHub remote configured. Enter the repository URL for origin: ").strip()
            except EOFError:
                print("No repository URL was provided. Configure origin or rerun with --no-push.")
                return 2
            if not origin_url:
                print("No repository URL was provided. Configure origin or rerun with --no-push.")
                return 2
        if not args.staged and not args.dry_run:
            git("add", "-A")
        if args.staged or not args.dry_run:
            changed = git("diff", "--cached", "--name-only").stdout.splitlines()
        else:   # dry run: look at everything a real run would add (-uall lists the files inside new folders too)
            changed = [l[3:].split(" -> ")[-1].strip('"') for l in git("status", "--porcelain", "-uall").stdout.splitlines()]
        bad = forbidden(changed)
        if bad:
            if not args.dry_run and not args.staged:
                git("reset", "-q")
            print("Stopped. These files must not go to GitHub (keys, passwords or user data):")
            for b in bad:
                print("  ", b)
            print("Add them to .gitignore (or git rm --cached <file> if already tracked), then run again.")
            return 1

        if args.no_push:
            push_status = "no push"
        elif has_remote:
            push_status = "push to " + remote.stdout.strip()
        elif args.dry_run:
            push_status = "prompt for origin URL, then push"
        else:
            push_status = "push to " + origin_url
        print(f"Version {fmt(old)} -> {fmt(new)}   branch {branch}   {push_status}")
        print(f"Message: {tag}: {message}" if tagging else f"Message: {message}")
        if args.dry_run:
            print(f"{len(changed)} changed file(s). Dry run: nothing was changed.")
            return 0
        if not changed:
            print("Nothing is staged. Stage files first, or run without --staged." if args.staged else "Nothing to commit.")
            return 0

        if tagging:
            VERSION_FILE.write_text(with_version(text, new), encoding="utf-8")
            git("add", str(VERSION_FILE.relative_to(ROOT)))
        if not git("diff", "--cached", "--name-only").stdout.strip():
            print("Nothing is staged. Stage files first, or run without --staged.")
            return 0
        r = git("commit", "-m", f"{tag}: {message}" if tagging else message, check=False, capture=False)
        if r.returncode != 0:
            if tagging:
                VERSION_FILE.write_text(text, encoding="utf-8")   # the commit did not happen: put the old version back
                git("reset", "-q", str(VERSION_FILE.relative_to(ROOT)), check=False)
            return r.returncode
        if tagging:
            git("tag", "-a", tag, "-m", f"Katuwang {fmt(new)}")
        if args.no_push:
            print(f"Committed{' ' + tag if tagging else ''}. Not pushed (--no-push).")
            return 0
        if not has_remote:
            git("remote", "add", "origin", origin_url)
        git("push", "-u", "origin", branch, "--follow-tags", capture=False)
        print(f"Pushed {branch}{' and ' + tag if tagging else ''} to origin.")
        return 0
    except (RuntimeError, ValueError, OSError) as e:
        print(e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
