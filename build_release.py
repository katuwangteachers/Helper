#!/usr/bin/env python3
"""Build a standalone app executable, package it, and optionally launch it."""

import argparse
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from commit import VERSION_FILE, read_version


ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT / "frontend"
FRONTEND_DIST = FRONTEND_DIR / "dist"
DIST_DIR = ROOT / "dist"
RELEASE_DIR = DIST_DIR / "Katuwang"  # accounts A9: the folder you copy or zip: Katuwang.exe + data/
APP_VERSION = ".".join(map(str, read_version(VERSION_FILE.read_text(encoding="utf-8"))))
RELEASE_ZIP = DIST_DIR / f"Katuwang-{APP_VERSION}.zip"
QUICK_START = ROOT / "docs" / "QUICK_START.txt"
PYI_DIST = ROOT / "build" / "pyinstaller"
KEYS_NAME = "KatuwangKeys"  # license S8: YOUR tool for making license codes. Built into dist/KatuwangKeys/, a sibling of dist/Katuwang/, never inside it.
KEYS_DIR = DIST_DIR / KEYS_NAME
KEYS_SCRIPT = ROOT / "tools" / "keygen" / "keys_app.py"
NOTICES_NAME = "NOTICES.txt"  # comply C12: open-source license texts; made into frontend/dist (so the app serves it at /NOTICES.txt, About links to it) and copied beside Katuwang.exe
NOTICES_SCRIPT = ROOT / "tools" / "make_notices.py"
APP_NAME = "Katuwang"
DATA_NOTE = """This folder holds ALL your Katuwang records (one file per school year).

- To move Katuwang to another computer, copy the whole Katuwang folder (Katuwang.exe and this data folder).
- To back up, copy this data folder while Katuwang is closed (or use Backup inside the app).
- Do not edit or rename the files in here.
"""


def project_python():
    if os.name == "nt":
        return ROOT / ".venv" / "Scripts" / "python.exe"
    return ROOT / ".venv" / "bin" / "python"


def ensure_build_environment():
    python = project_python()
    if not python.is_file():
        print("[setup] Creating project Python environment...")
        subprocess.run([sys.executable, "-m", "venv", str(ROOT / ".venv")], check=True)
    has_build_dependencies = subprocess.run(
        [str(python), "-c", "import flask, psutil, PyInstaller"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if has_build_dependencies.returncode != 0:
        print("[setup] Installing build dependencies...")
        subprocess.run(
            [
                str(python),
                "-m",
                "pip",
                "install",
                "-r",
                str(ROOT / "requirements-build.txt"),
            ],
            check=True,
        )
    return str(python)


def npm_executable():
    npm = shutil.which("npm")
    if npm:
        return npm
    if os.name == "nt":
        for directory in (
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "nodejs",
            Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "nodejs",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "nodejs",
        ):
            candidate = directory / "npm.cmd"
            if candidate.is_file():
                return str(candidate)
    return None


def npm_command(npm, *args):
    if os.name == "nt":
        npm_dir = Path(npm).resolve().parent
        node = npm_dir / "node.exe"
        npm_cli = npm_dir / "node_modules" / "npm" / "bin" / "npm-cli.js"
        if node.is_file() and npm_cli.is_file():
            return [str(node), str(npm_cli), *args]
    return [npm, *args]


def run(command, cwd=ROOT):
    print(f"\n$ {subprocess.list2cmdline([str(part) for part in command])}")
    subprocess.run(command, cwd=cwd, check=True)


def commit_changes(python, message):
    script = ROOT / "commit.py"
    if not script.is_file():
        raise RuntimeError(f"The commit helper is missing: {script}")
    run([python, str(script), message, "--no-push"])


def report_step(number, total, description):
    print(f"\n[{number}/{total}] {description}", flush=True)


def build_frontend():
    npm = npm_executable()
    if not npm:
        raise RuntimeError("npm was not found. Install Node.js from https://nodejs.org.")
    if not (FRONTEND_DIR / "node_modules").is_dir():
        run(npm_command(npm, "ci"), cwd=FRONTEND_DIR)
    run(npm_command(npm, "run", "build"), cwd=FRONTEND_DIR)
    if not (FRONTEND_DIST / "index.html").is_file():
        raise RuntimeError(f"Vite build output is missing: {FRONTEND_DIST / 'index.html'}")


def icon_args():
    icon = ROOT / "assets" / "katuwang.ico"
    return ["--icon", str(icon)] if icon.is_file() else []


def build_executable(python):
    command = [
        python,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--noconsole",
        "--name",
        APP_NAME,
        *icon_args(),
        "--add-data",
        f"{FRONTEND_DIST}{os.pathsep}frontend_dist",
        "--add-data",
        f"{ROOT / 'backend' / 'app' / 'phone_page'}{os.pathsep}phone_page",  # s33: the phone page (plain files)
        "--distpath",
        str(PYI_DIST),
        "--workpath",
        str(ROOT / "build"),
        "--specpath",
        str(ROOT / "build"),
        str(ROOT / "launcher.py"),
    ]
    run(command)
    executable = PYI_DIST / f"{APP_NAME}{'.exe' if os.name == 'nt' else ''}"
    if not executable.is_file():
        raise RuntimeError(f"PyInstaller did not create the expected executable: {executable}")
    return executable


def build_keys_executable(python):
    """The seller's window tool (license S8). It signs with ed25519.py, checks with license_check.py, prices with tiers.py and reads the moved-license list with revocation.py, copied in as plain files.
    Every kt_lic module that keys_core.py imports must be copied here (tools/keygen/test_keys_build.py checks it)."""
    if not KEYS_SCRIPT.is_file():
        raise RuntimeError(f"The license tool is missing: {KEYS_SCRIPT}")
    lib = ROOT / "backend" / "app"
    for needed in ("ed25519.py", "license_check.py", "tiers.py", "machine_id.py", "revocation.py"):
        if not (lib / needed).is_file():
            raise RuntimeError(f"The license tool needs {lib / needed}, which is missing.")
    command = [
        python, "-m", "PyInstaller", "--noconfirm", "--clean", "--onefile", "--noconsole",
        "--name", KEYS_NAME,
        *icon_args(),
        "--paths", str(KEYS_SCRIPT.parent),
        "--add-data", f"{lib / 'ed25519.py'}{os.pathsep}kt_lic",
        "--add-data", f"{lib / 'license_check.py'}{os.pathsep}kt_lic",
        "--add-data", f"{lib / 'tiers.py'}{os.pathsep}kt_lic",  # T7: the keys tool uses the same prices and days as the app
        "--add-data", f"{lib / 'machine_id.py'}{os.pathsep}kt_lic",  # devlock: license_check imports it (the Machine ID format)
        "--add-data", f"{lib / 'revocation.py'}{os.pathsep}kt_lic",  # devlock S7: keys_core imports it (the moved-license list); without it the tool stops at start
        "--distpath", str(ROOT / "build" / "pyinstaller_keys"),
        "--workpath", str(ROOT / "build" / "keys"),
        "--specpath", str(ROOT / "build" / "keys"),
        str(KEYS_SCRIPT),
    ]
    run(command)
    built = ROOT / "build" / "pyinstaller_keys" / f"{KEYS_NAME}{'.exe' if os.name == 'nt' else ''}"
    if not built.is_file():
        raise RuntimeError(f"PyInstaller did not create the license tool: {built}")
    KEYS_DIR.mkdir(parents=True, exist_ok=True)
    target = KEYS_DIR / built.name
    shutil.copy2(built, target)  # KatuwangKeys_data (your private key and client list) is made next to it on first use and is never touched here
    return target


def build_notices(python, strict=False, runner=subprocess.run):
    """comply C12 (item 8): write NOTICES.txt into the Vite output BEFORE PyInstaller packs it. make_notices.py exits 1 and names every part whose
    license text it could not find. strict (--release): that stops the build. Otherwise it is only a warning. Returns True when the file is complete."""
    out = FRONTEND_DIST / NOTICES_NAME
    command = [str(python), str(NOTICES_SCRIPT), "--node-modules", str(FRONTEND_DIR / "node_modules"), "--out", str(out)]
    print(f"\n$ {subprocess.list2cmdline(command)}")
    code = runner(command, cwd=ROOT).returncode
    if code != 0:
        message = f"{NOTICES_NAME} is not complete (see the NOT FOUND line above)."
        if strict:
            raise RuntimeError(message + " A release build needs every notice. Fix it, then build again.")
        print(f"[notices] warning: {message}")
    return code == 0


def copy_notices(release_dir):
    """Put the same NOTICES.txt beside Katuwang.exe, where a buyer looking in the folder will find it."""
    source = FRONTEND_DIST / NOTICES_NAME
    if source.is_file():
        shutil.copy2(source, Path(release_dir) / NOTICES_NAME)
        return True
    return False


def copy_quick_start(release_dir):
    """Include the Windows setup instructions beside Katuwang.exe."""
    if not QUICK_START.is_file():
        raise RuntimeError(f"The quick-start guide is missing: {QUICK_START}")
    target = Path(release_dir) / "README.txt"
    shutil.copy2(QUICK_START, target)
    return target


def create_release_zip(release_dir=RELEASE_DIR, zip_path=RELEASE_ZIP):
    """Create a clean-install archive without carrying any records from the release folder."""
    release_dir, zip_path = Path(release_dir), Path(zip_path)
    if not release_dir.is_dir():
        raise RuntimeError(f"The release folder is missing: {release_dir}")
    required = (
        release_dir / f"{APP_NAME}{'.exe' if os.name == 'nt' else ''}",
        release_dir / "README.txt",
        release_dir / "data" / "README.txt",
    )
    missing = [path for path in required if not path.is_file()]
    if missing:
        raise RuntimeError("The release folder is missing required files: " + ", ".join(map(str, missing)))
    files = [*required, release_dir / NOTICES_NAME]
    files = [path for path in files if path.is_file()]
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, (Path(release_dir.name) / path.relative_to(release_dir)).as_posix())
    return zip_path


def check_release_clean(release_dir=RELEASE_DIR):
    """Stop the build if anything of the seller's tool or its private files is inside the folder that goes to clients."""
    release_dir = Path(release_dir)
    for path in release_dir.rglob("*"):
        low = path.name.lower()
        if low.startswith("katuwangkeys") or low in ("private.key", "clients.csv") or low.endswith(".lic") or low == "private":
            raise RuntimeError(f"{path} must not be in the client folder. Remove it, then build again.")


def license_problems(app_dir=ROOT / "backend" / "app"):
    """What is not ready for a RELEASE build (license S8b): the placeholder public key, enforcement off. Read from the source text, nothing is imported."""
    import re
    problems = []
    check = (Path(app_dir) / "license_check.py").read_text(encoding="utf-8")
    m = re.search(r'^PUBLIC_KEY_HEX\s*=\s*"([0-9a-fA-F]*)"', check, re.M)
    if not m or not re.fullmatch(r"[0-9a-f]{64}", m.group(1)) or m.group(1) == "00" * 32:
        problems.append("license_check.PUBLIC_KEY_HEX is still the placeholder (every code would be refused).")
    state = (Path(app_dir) / "license_state.py").read_text(encoding="utf-8")
    if not re.search(r"^ENFORCE\s*=\s*True\b", state, re.M):
        problems.append("license_state.ENFORCE is False (every copy would work as Premium).")
    return problems


def assemble_release(executable, release_dir=RELEASE_DIR):
    """Put the app and an empty data folder side by side. A data folder that is already there is NEVER touched or emptied."""
    executable, release_dir = Path(executable), Path(release_dir)
    release_dir.mkdir(parents=True, exist_ok=True)
    target = release_dir / executable.name
    shutil.copy2(executable, target)
    data = release_dir / "data"
    data.mkdir(exist_ok=True)
    note = data / "README.txt"
    if not note.exists():
        note.write_text(DATA_NOTE, encoding="utf-8")
    return target


def require_port_available(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        try:
            server.bind(("127.0.0.1", port))
        except OSError:
            raise RuntimeError(
                f"Port {port} is already in use. Stop the other app or choose another port with --port."
            )


def wait_for_api(process, port):
    url = f"http://127.0.0.1:{port}/api/health"
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError("The executable exited before its Flask API became ready.")
        try:
            with urllib.request.urlopen(url, timeout=1):
                return
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.25)
    raise RuntimeError(f"The app did not become ready at {url}.")


def launch(executable, port):
    require_port_available(port)
    env = os.environ.copy()
    env.update({"APP_HOST": "0.0.0.0", "APP_PORT": str(port)})
    process = subprocess.Popen([str(executable)], cwd=Path(executable).parent, env=env)
    try:
        wait_for_api(process, port)
    except Exception:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=5)
        raise
    url = f"http://127.0.0.1:{port}"
    print(f"\nApp window is running. Local URL: {url}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=int(os.environ.get("APP_PORT", "5000")))
    parser.add_argument(
        "--no-launch",
        action="store_true",
        help="build the executable without starting it or opening a browser",
    )
    parser.add_argument("--no-keys", action="store_true", help="do not build KatuwangKeys.exe (your license tool)")
    parser.add_argument("--keys-only", action="store_true", help="build only KatuwangKeys.exe")
    parser.add_argument("--release", action="store_true", help="stop unless the real public key is in and ENFORCE is True (without it these are only warnings)")
    parser.add_argument(
        "--commit",
        action="store_true",
        help="make a local versioned commit after all requested build steps succeed (never pushes)",
    )
    parser.add_argument(
        "--commit-message",
        default="Build Windows distributable",
        help="message for the local commit (used only with --commit)",
    )
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")

    if args.keys_only:
        total = 1 + int(args.commit)
        report_step(1, total, "Building the license tool")
        python = ensure_build_environment()
        keys = build_keys_executable(python)
        print(f"\nLicense tool created: {keys}  (keep this folder to yourself; do not give it to clients)")
        if args.commit:
            report_step(2, total, "Creating a local commit")
            commit_changes(python, args.commit_message)
        return
    problems = license_problems()
    for text in problems:
        print(f"[license] {'ERROR' if args.release else 'warning'}: {text}")
    if problems and args.release:
        raise RuntimeError("This is not a release build yet. Fix the items above (tools/RELEASE_CHECKLIST.md, part A).")
    steps = [
        "Building the frontend",
        "Preparing the Python build environment",
        "Generating third-party notices",
        "Building the executable and clean-install ZIP",
    ]
    if not args.no_keys:
        steps.append("Building the license tool")
    if not args.no_launch:
        steps.append("Starting Katuwang")
    if args.commit:
        steps.append("Creating a local commit")
    total = len(steps)
    step = 1
    report_step(step, total, steps[step - 1])
    build_frontend()
    step += 1
    report_step(step, total, steps[step - 1])
    python = ensure_build_environment()
    step += 1
    report_step(step, total, steps[step - 1])
    build_notices(python, strict=args.release)
    step += 1
    report_step(step, total, steps[step - 1])
    executable = assemble_release(build_executable(python))
    copy_notices(executable.parent)
    copy_quick_start(executable.parent)
    check_release_clean(executable.parent)
    archive = create_release_zip(executable.parent)
    print(f"\nRelease folder created: {executable.parent}")
    print(f"Release ZIP created: {archive}")
    print("The ZIP contains a clean data folder; any existing records in the release folder are not included.")
    if not args.no_keys:
        step += 1
        report_step(step, total, steps[step - 1])
        keys = build_keys_executable(python)
        print(f"License tool created: {keys}  (your own tool, beside the Katuwang folder, NOT inside it)")
    print("Copy the whole release folder to preserve its records; use the ZIP for a clean install.")
    if not args.no_launch:
        step += 1
        report_step(step, total, steps[step - 1])
        launch(executable, args.port)
    if args.commit:
        step += 1
        report_step(step, total, steps[step - 1])
        commit_changes(python, args.commit_message)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
