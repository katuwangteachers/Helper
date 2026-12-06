"""Raise the version, commit, tag and publish a GitHub Release.

Usage:
    python commit.py "Describe the change"                 use version.py; tag/release only if it changed
    python commit.py "Describe the change" --bump patch    explicitly increment patch
    python commit.py "Describe the change" --bump minor    explicitly increment minor
    python commit.py "Describe the change" --bump major    explicitly increment major
    python commit.py "Describe the change" --set 1.0.0     use exactly this version
    python commit.py "Describe the change" --bump none     use version.py as-is (the default)
    python commit.py "Describe the change" --staged        commit only what you already staged
    python commit.py "Describe the change" --no-push       commit and tag locally; do not create a GitHub Release
    python commit.py "Describe the change" --dry-run       show what would happen, change nothing

The version lives in backend/app/version.py (the app shows it at /api/health). By default, this script reads that version without changing it.
If it differs from the version in HEAD, the tag is pushed to origin and published as a GitHub Release with the supplied message as its notes.
Use --bump to explicitly increment the version. Publishing requires the GitHub CLI (`gh`) to be installed and authenticated.
If no origin remote is configured, the script asks for its GitHub URL and adds it as origin.
This source-code release is separate from the signed app-update release. Files that hold keys, passwords or the teacher's data are never committed.
"""

import argparse
import fnmatch
import re
import shutil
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
        details = r.stderr or r.stdout
        if not details:
            details = f"exit code {r.returncode} (command output was shown above)"
        raise RuntimeError(f"git {' '.join(args)} failed:\n{details.strip()}")
    return r


def gh(*args):
    r = subprocess.run(["gh", *args], cwd=ROOT, text=True, capture_output=True)
    if r.returncode != 0:
        details = r.stderr or r.stdout or f"exit code {r.returncode}"
        raise RuntimeError(f"gh {' '.join(args)} failed:\n{details.strip()}")
    return r


def ensure_github_cli():
    if shutil.which("gh") is None:
        raise RuntimeError("Publishing a GitHub Release requires the GitHub CLI. Install it, then run `gh auth login`.")
    gh("auth", "status")


def create_github_release(tag, message):
    result = gh("release", "create", tag, "--title", f"Katuwang {tag[1:]}", "--notes", message, "--verify-tag")
    print(result.stdout.strip() or f"Created GitHub Release {tag}.")


def fmt(v):
    return ".".join(str(x) for x in v)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("message", help="what changed, in a few words")
    ap.add_argument("--bump", choices=["patch", "minor", "major", "none"], default="none", help="explicitly increment the version (default: keep version.py unchanged)")
    ap.add_argument("--set", dest="exact", metavar="X.Y.Z", help="use exactly this version instead of version.py")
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
        current = read_version(text)
        version_path = VERSION_FILE.relative_to(ROOT).as_posix()
        committed_text = git("show", f"HEAD:{version_path}", check=False)
        previous = read_version(committed_text.stdout) if committed_text.returncode == 0 else None
        if args.exact:
            new = parse_version(args.exact)
        elif args.bump != "none":
            new = bump(current, args.bump)
        else:
            new = current
        if previous is not None and new < previous:
            print(f"Version {fmt(new)} is lower than the committed version {fmt(previous)}.")
            return 1
        tag = f"v{fmt(new)}"
        tagging = previous is None or new != previous
        version_changed = new != current
        if tagging and git("tag", "--list", tag).stdout.strip():
            print(f"The tag {tag} already exists. Choose a version that has not been tagged yet.")
            return 1
        branch = git("symbolic-ref", "--short", "HEAD").stdout.strip()   # also works before the very first commit
        remote = git("remote", "get-url", "origin", check=False)
        has_remote = remote.returncode == 0
        if tagging and not args.no_push and not args.dry_run:
            ensure_github_cli()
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
            if tagging:
                push_status += " and create GitHub Release"
        elif args.dry_run:
            push_status = "prompt for origin URL, then push" + (" and create GitHub Release" if tagging else "")
        else:
            push_status = "push to " + origin_url + (" and create GitHub Release" if tagging else "")
        old_label = fmt(previous) if previous is not None else "none"
        print(f"Version {old_label} -> {fmt(new)}   branch {branch}   {push_status}")
        print(f"Message: {tag}: {message}" if tagging else f"Message: {message}")
        if args.dry_run:
            print(f"{len(changed)} changed file(s). Dry run: nothing was changed.")
            return 0
        if not changed:
            print("Nothing is staged. Stage files first, or run without --staged." if args.staged else "Nothing to commit.")
            return 0

        if version_changed:
            VERSION_FILE.write_text(with_version(text, new), encoding="utf-8")
        if tagging or version_changed:
            git("add", version_path)
        if not git("diff", "--cached", "--name-only").stdout.strip():
            print("Nothing is staged. Stage files first, or run without --staged.")
            return 0
        r = git("commit", "-m", f"{tag}: {message}" if tagging else message, check=False, capture=False)
        if r.returncode != 0:
            if version_changed:
                VERSION_FILE.write_text(text, encoding="utf-8")
            if tagging or version_changed:
                git("reset", "-q", version_path, check=False)
            return r.returncode
        if tagging:
            git("tag", "-a", tag, "-m", f"Katuwang {fmt(new)}")
        if args.no_push:
            print(f"Committed{' ' + tag if tagging else ''}. Not pushed (--no-push).")
            return 0
        if not has_remote:
            git("remote", "add", "origin", origin_url)
        push_args = ["push", "-u", "origin", branch]
        if tagging:
            push_args.append(tag)
        git(*push_args, capture=False)
        print(f"Pushed {branch}{' and ' + tag if tagging else ''} to origin.")
        if tagging:
            create_github_release(tag, message)
        return 0
    except (RuntimeError, ValueError, OSError) as e:
        print(e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
