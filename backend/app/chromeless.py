"""Launch the site in a dedicated Chrome/Edge app window and watch its lifetime."""

import atexit
import os
import shutil
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

import psutil


_state = {"process": None, "profile": None}


def _browser_candidates():
    for name in ("msedge", "chrome", "brave"):
        found = shutil.which(name)
        if found:
            yield Path(found)

    roots = (
        os.environ.get("ProgramFiles"),
        os.environ.get("ProgramFiles(x86)"),
        os.environ.get("LOCALAPPDATA"),
    )
    relative_paths = (
        ("Microsoft", "Edge", "Application", "msedge.exe"),
        ("Google", "Chrome", "Application", "chrome.exe"),
        ("BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
    )
    for root in roots:
        if root:
            for relative_path in relative_paths:
                yield Path(root, *relative_path)


def find_browser():
    return next((str(path) for path in _browser_candidates() if path.is_file()), None)


def _profile_path():
    local_app_data = os.environ.get("LOCALAPPDATA")
    base = Path(local_app_data) if local_app_data else Path.home() / ".local" / "share"
    return base / "Katuwang" / "window-profile"


def open_window(url, required=False):
    browser = find_browser()
    if browser:
        profile = _profile_path()
        profile.mkdir(parents=True, exist_ok=True)
        command = [
            browser,
            f"--app={url}",
            f"--user-data-dir={profile}",
            "--start-maximized",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-session-crashed-bubble",
            "--disable-background-mode",
        ]
        try:
            process = subprocess.Popen(
                command,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError as error:
            if required:
                raise RuntimeError(f"Could not open the app window with {browser}: {error}") from error
        else:
            _state.update(process=process, profile=profile)
            atexit.register(close_window)
            return True

    if required:
        raise RuntimeError("Microsoft Edge, Google Chrome, or Brave is required to open the app window.")
    return bool(webbrowser.open(url))


def _profile_processes():
    profile = _state["profile"]
    if not profile:
        return []
    expected = os.path.normcase(os.path.normpath(str(profile)))
    matches = []
    for process in psutil.process_iter(["cmdline"]):
        try:
            command_line = process.info.get("cmdline") or ()
            for argument in command_line:
                if argument.startswith("--user-data-dir="):
                    actual = argument.split("=", 1)[1].strip('"')
                    if os.path.normcase(os.path.normpath(actual)) == expected:
                        matches.append(process)
                    break
        except psutil.Error:
            continue
    return matches


def window_is_open():
    process = _state["process"]
    if process is not None and process.poll() is None:
        return True
    return bool(_profile_processes())


def watch(interval=1.0, grace=3.0):
    started = time.monotonic()
    while True:
        time.sleep(interval)
        if window_is_open():
            continue
        if time.monotonic() - started >= grace:
            return


def close_window():
    process = _state["process"]
    if process is not None and process.poll() is None:
        try:
            process.terminate()
        except OSError:
            pass
    for other in _profile_processes():
        try:
            other.terminate()
        except psutil.Error:
            continue
