"""Download an update, check it, and unpack it beside the running app WITHOUT touching anything live (plan "update" S5).

Folder (next to the school data, so a portable install keeps it; erase.py and backups never touch it):
  updates/tmp/<file>.part              a download in progress (kept after a broken connection, so the next try resumes)
  updates/<kind>/<version>/            a finished, checked update: its files + staged.json {kind, version, sha256, size, needsExe (web only), stagedAt}
  updates/<kind>/<version>.tmp/        unpacking in progress (removed at the next start of a download)
<kind> is "web" or "full". A folder with a staged.json exists ONLY after size, sha256 and the package shape were all checked.
The checks: exact size and sha256 from the signed manifest (a mismatch deletes the file); the zip is unpacked with path and size guards
(no ../, no absolute paths, no links, caps on files and bytes); a web package must have index.html and no program files; a full package must
have Katuwang.exe. Nothing here applies the update: S6a (web) and S6b (full) do.

Error words (screens translate them): no_space, download_failed, bad_download, bad_package, stage_failed.
"""
import hashlib
import json
import os
import shutil
import threading
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

from . import update_net

CHUNK = 64 * 1024
MAX_ENTRIES = 5000
MAX_UNPACKED = 2_000_000_000
BLOCKED_IN_WEB = {".exe", ".dll", ".bat", ".cmd", ".ps1", ".vbs", ".msi", ".scr", ".com", ".lnk", ".sys"}
FREE_FACTOR, FREE_EXTRA = 2.5, 50_000_000  # the zip, the unpacked copy, and some room

_lock = threading.Lock()
_job = {"version": None, "state": "idle", "done": 0, "total": 0, "error": ""}


class StageError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def updates_dir(database_path):
    return Path(database_path).parent / "updates"


def staged_path(folder, kind, version):
    return Path(folder) / kind / version


def is_ready(folder, decision):
    """True when a finished, checked copy of exactly this decision is on disk."""
    try:
        info = json.loads((staged_path(folder, decision["kind"], decision["version"]) / "staged.json").read_text("utf-8"))
        return info.get("sha256") == decision["file"]["sha256"] and info.get("version") == decision["version"] and info.get("kind") == decision["kind"]
    except (OSError, ValueError, KeyError, AttributeError):
        return False


def snapshot():
    with _lock:
        return dict(_job)


def _set(**fields):
    with _lock:
        _job.update(fields)


def reset():
    """Tests only."""
    _set(version=None, state="idle", done=0, total=0, error="")


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(CHUNK), b""):
            h.update(block)
    return h.hexdigest()


def _download(part, url, size, progress):
    part.parent.mkdir(parents=True, exist_ok=True)
    have = part.stat().st_size if part.exists() else 0
    if have > size:
        part.unlink()
        have = 0
    try:
        if have < size:
            with update_net.open_download(url, have) as stream:
                if stream.status == 206 and stream.start == have:
                    mode = "ab"
                elif stream.status == 200:
                    mode, have = "wb", 0  # the server sent the whole file: start over
                else:
                    raise OSError("unexpected answer")
                with open(part, mode) as out:
                    while True:
                        block = stream.read(CHUNK)
                        if not block:
                            break
                        have += len(block)
                        if have > size:
                            break
                        out.write(block)
                        progress(have)
    except StageError:
        raise
    except Exception as e:  # noqa: BLE001 - offline, timeout, reset, disk error: keep the .part, the next try resumes
        raise StageError("download_failed", "The download stopped. Try again.") from e
    if have != size:
        if have > size:
            part.unlink(missing_ok=True)
            raise StageError("bad_download", "The downloaded file is not the right one.")
        raise StageError("download_failed", "The download stopped. Try again.")
    progress(size)


def _safe_name(name):
    if not name or "\\" in name or name.startswith("/") or "\x00" in name:
        return None
    path = PurePosixPath(name)
    if path.is_absolute() or any(p in ("", ".", "..") or ":" in p for p in path.parts):
        return None
    return path


def _unpack(zip_path, target, kind):
    try:
        with zipfile.ZipFile(zip_path) as z:
            infos = z.infolist()
            if not infos or len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNPACKED:
                raise StageError("bad_package", "The update file is not valid.")
            names, files = set(), []
            for info in infos:
                rel = _safe_name(info.filename.rstrip("/"))
                if rel is None or (info.external_attr >> 16) & 0o170000 == 0o120000:
                    raise StageError("bad_package", "The update file is not valid.")
                key = str(rel).lower()
                if key in names:
                    raise StageError("bad_package", "The update file is not valid.")
                names.add(key)
                if info.is_dir():
                    continue
                if kind == "web" and rel.suffix.lower() in BLOCKED_IN_WEB:
                    raise StageError("bad_package", "The update file is not valid.")
                files.append((info, rel))
            need = "index.html" if kind == "web" else "Katuwang.exe"
            if need not in {str(r) for _, r in files}:
                raise StageError("bad_package", "The update file is not valid.")
            target.mkdir(parents=True)
            for info, rel in files:
                dest = target.joinpath(*rel.parts)
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(info) as src, open(dest, "wb") as out:
                    shutil.copyfileobj(src, out, CHUNK)
    except zipfile.BadZipFile as e:
        raise StageError("bad_package", "The update file is not valid.") from e


def _finish(root, decision, part):
    """The part every way in shares (download, or a file the teacher loaded): check sha256, unpack into <kind>/<version>/, write staged.json,
    remove the file. `part` must already be the exact size. Raises StageError / OSError."""
    kind, version, file = decision["kind"], decision["version"], decision["file"]
    if _sha256(part) != file["sha256"]:
        part.unlink(missing_ok=True)
        raise StageError("bad_download", "The downloaded file is not the right one.")
    final = staged_path(root, kind, version)
    work = final.with_name(version + ".tmp")
    final.parent.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(work, ignore_errors=True)
    try:
        _unpack(part, work, kind)
        (work / "staged.json").write_text(json.dumps({"kind": kind, "version": version, "sha256": file["sha256"], "size": file["size"],
                                                      "needsExe": file.get("needsExe"), "stagedAt": datetime.now(timezone.utc).isoformat()}), "utf-8")
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        part.unlink(missing_ok=True)  # the file checked out but cannot be used: fetch it fresh next time
        raise
    if final.exists():
        shutil.rmtree(final)
    os.replace(work, final)
    part.unlink(missing_ok=True)
    return final


def stage_file(folder, decision, path):
    """S9: stage an update the teacher LOADED from a file (USB, Messenger) instead of downloading it. Same checks as a download: exact size
    from the signed notice, sha256, zip guards, package shape. `path` is a finished file; it is moved into updates/tmp and consumed. Raises StageError."""
    root, file = Path(folder), decision["file"]
    if is_ready(root, decision):
        Path(path).unlink(missing_ok=True)
        return staged_path(root, decision["kind"], decision["version"])
    try:
        root.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(root).free < file["size"] * FREE_FACTOR + FREE_EXTRA:
            raise StageError("no_space", "There is not enough free space on this computer.")
        for old in root.glob("*/*.tmp"):
            shutil.rmtree(old, ignore_errors=True)
        if Path(path).stat().st_size != file["size"]:
            Path(path).unlink(missing_ok=True)
            raise StageError("bad_download", "The file is not the right one.")
        return _finish(root, decision, Path(path))
    except OSError as e:
        raise StageError("stage_failed", "The update could not be saved on this computer.") from e


def run_download(folder, decision, progress=None):
    """Download, verify and unpack `decision` (from update_check.decide) into `folder`. Raises StageError. Returns the staged folder.
    A finished copy that is already on disk is left alone."""
    kind, version, file = decision["kind"], decision["version"], decision["file"]
    root = Path(folder)
    if is_ready(root, decision):
        return staged_path(root, kind, version)
    progress = progress or (lambda done: None)
    try:
        root.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(root).free < file["size"] * FREE_FACTOR + FREE_EXTRA:
            raise StageError("no_space", "There is not enough free space on this computer.")
        for old in root.glob("*/*.tmp"):
            shutil.rmtree(old, ignore_errors=True)
        part = root / "tmp" / (file["file"] + ".part")
        _download(part, update_net.download_url(version, file["file"]), file["size"], progress)
        return _finish(root, decision, part)
    except OSError as e:
        raise StageError("stage_failed", "The update could not be saved on this computer.") from e


def start(folder, decision, sync=False):
    """Begin a download, in the background unless `sync`. Returns False when one is already running."""
    with _lock:
        if _job["state"] == "downloading":
            return False
        _job.update(version=decision["version"], state="downloading", done=0, total=decision["file"]["size"], error="")

    def work():
        try:
            run_download(folder, decision, lambda done: _set(done=done))
            _set(state="idle", error="")
        except StageError as e:
            _set(state="error", error=e.code)
        except Exception:  # noqa: BLE001 - a thread must never die silently with the state stuck on "downloading"
            _set(state="error", error="stage_failed")

    if sync:
        work()
    else:
        threading.Thread(target=work, name="katuwang-update-download", daemon=True).start()
    return True
