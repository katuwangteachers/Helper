"""Apply a staged WEB update, and take it back (plan "update" S6a). A web update only swaps the files the browser gets; the program (the exe),
the data and the license are not touched, so it needs no restart and no backup, and it works on the next page load.

  updates/active.json   {"web": "<version>"|null, "previous": "<version>"|null, "skip": "<version>"|null}
The server (serve_frontend) asks `web_dist()` which folder to serve: the active staged web folder, or the bundled web app inside the exe.
It falls back to the bundled one at ANY doubt (marker unreadable, folder or index.html missing, staged.json not matching, the exe too old for the
files = needsExe, or the exe itself already newer). So a damaged update can never leave the teacher without an app, and removing the marker (rollback)
is always safe. Keeps the last 2 web versions (active + previous). A rolled-back version is remembered in "skip" so it is not offered again until a
newer release exists. FULL updates (a new exe) are S6b.
"""
import json
import os
import shutil
from pathlib import Path

from . import update_check, update_stage, version

ACTIVE = "active.json"


class ApplyError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def exe_version():
    return version.__version__


def _ver(text):
    try:
        return update_check.parse_version(text)
    except ValueError:
        return None


def read_active(folder):
    try:
        data = json.loads((Path(folder) / ACTIVE).read_text("utf-8"))
    except (OSError, ValueError):
        return {"web": None, "previous": None, "skip": None}
    if not isinstance(data, dict):
        data = {}
    return {key: data.get(key) if _ver(data.get(key)) else None for key in ("web", "previous", "skip")}


def _write_active(folder, data):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / (ACTIVE + ".tmp")
    tmp.write_text(json.dumps(data), "utf-8")
    os.replace(tmp, folder / ACTIVE)


def verified_web(folder, ver, exe=None):
    """The staged web folder for `ver` if it is complete, genuine-looking and allowed to run on this exe; else None."""
    exe = exe or exe_version()
    path = update_stage.staged_path(folder, "web", ver)
    try:
        info = json.loads((path / "staged.json").read_text("utf-8"))
        ok = info.get("kind") == "web" and info.get("version") == ver and (path / "index.html").is_file()
        need = _ver(info.get("needsExe"))
    except (OSError, ValueError, AttributeError):
        return None
    if not ok or need is None or need > _ver(exe) or _ver(ver) <= _ver(exe):
        return None
    return path


def web_dist(folder, bundled, exe=None):
    """The folder to serve the web app from."""
    ver = read_active(folder)["web"]
    found = verified_web(folder, ver, exe) if ver else None
    return found or bundled


def running_version(folder, exe=None):
    """The version the teacher is running: the active web update, or the exe."""
    exe = exe or exe_version()
    ver = read_active(folder)["web"]
    return ver if ver and verified_web(folder, ver, exe) else exe


def prune(folder, keep_versions=()):
    """Remove staged folders nobody needs: everything except the active and previous web versions and `keep_versions` (the ready offer)."""
    folder = Path(folder)
    active = read_active(folder)
    keep = {("web", v) for v in (active["web"], active["previous"]) if v} | {(k, v) for k, v in keep_versions}
    for kind in ("web", "full"):
        for path in (folder / kind).glob("*") if (folder / kind).is_dir() else []:
            if (kind, path.name) not in keep:
                shutil.rmtree(path, ignore_errors=True)


def apply_web(folder, ver, keep_versions=()):
    """Switch to the staged web update `ver`. Returns the new running version. Raises ApplyError."""
    if verified_web(folder, ver) is None:
        raise ApplyError("not_ready", "This update is not ready.")
    if _ver(ver) <= _ver(running_version(folder)):
        raise ApplyError("not_newer", "This copy is already up to date.")
    active = read_active(folder)
    old = active["web"] if active["web"] and verified_web(folder, active["web"]) else None
    _write_active(folder, {"web": ver, "previous": old, "skip": None})
    prune(folder, keep_versions)
    return ver


def rollback(folder, keep_versions=()):
    """Go back to the previous web version, or to the bundled web app. Returns the new running version. Raises ApplyError."""
    active = read_active(folder)
    if not active["web"]:
        raise ApplyError("nothing_to_roll_back", "There is no update to take back.")
    back = active["previous"] if active["previous"] and verified_web(folder, active["previous"]) else None
    _write_active(folder, {"web": back, "previous": None, "skip": active["web"]})
    prune(folder, keep_versions)
    return running_version(folder)


def clear_skip(folder, ver):
    """The teacher chose to load `ver` by hand, so it is no longer 'rolled back and not offered again'."""
    active = read_active(folder)
    if active["skip"] == ver:
        _write_active(folder, {**active, "skip": None})
