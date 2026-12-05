"""Online updates, where the feature stands and the check (plan "update" S2, S4). Nothing is installed yet (S6).

Stored in app.db, table `setting`, under keys that are NOT in appdata.SETTING_KEYS or backup.EXTRA_SETTINGS: "updateAuto" (check by itself,
default on), "updateChecked" (when the last check got an answer), "updateTried" (when the last attempt started, answered or not),
"updateAvailable" (the decision from update_check.decide, kept for S5) and "updateError" (a short word if the last manifest was refused).
Because they are not in those lists, the settings routes refuse them and a backup restore neither reads nor rewrites them (same rule as the license keys).

  GET  /api/update/status     {version (the one running: a web update on top of the exe counts), canRollback, enabled, auto, lastChecked, state, available, progress, error}
  PUT  /api/update/settings   {"auto": true|false}
  POST /api/update/download  starts the download of the available update (this PC only; 202; progress by polling /status)
  POST /api/update/apply     switches to a ready WEB update (this PC only; the page then reloads) | POST /api/update/rollback takes it back
  POST /api/update/load       multipart `files` = latest.json + the zip it names (this PC only): the offline way in; answers the status (state ready)
  POST /api/update/check      {"auto": true} = the quiet check the page makes after opening: does nothing unless auto is on and a check is due
                              (answered 20 hours ago or more, last attempt 6 hours ago or more). {} or {"auto": false} = "Check now": always asks.
                              Answers the status plus "result": current | available | offline | refused | too_old | off | unconfigured | wait | skipped.

`available` shown to the page: {kind: "web"|"full", version, date, size, notes_en, notes_fil, rollbackSafe}. The file name and hash stay on the server.
`enabled` is False when KATUWANG_UPDATE=off or app.config["UPDATE_ENABLED"] is False (tests). A failed request (no internet) is silent: nothing
is stored but the attempt time; only "Check now" tells the teacher it could not reach the server. Every route needs a session (the gate in auth.py).
States: current, available, downloading (progress 0-99), ready (progress 100: checked and unpacked in updates/, not applied), error (error = a word from
update_stage: no_space, download_failed, bad_download, bad_package, stage_failed). S6 applies a ready update.
"""
import json
import os
from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, jsonify, request

import shutil
import threading
from pathlib import Path

from . import update_apply, update_check, update_full, update_net, update_stage

from .appdb import get_app_db
from .appdb import APP_SCHEMA_VERSION
from .phone import LOCAL_ADDRESSES
from .auth import error, get_setting, json_body
from .yearschema import YEAR_SCHEMA_VERSION

update_api = Blueprint("update_api", __name__, url_prefix="/api/update")

AUTO_KEY, CHECKED_KEY, TRIED_KEY, AVAILABLE_KEY, ERROR_KEY = "updateAuto", "updateChecked", "updateTried", "updateAvailable", "updateError"
DUE_AFTER, RETRY_AFTER, WAIT_AFTER = timedelta(hours=20), timedelta(hours=6), timedelta(seconds=10)


def enabled():
    configured = current_app.config.get("UPDATE_ENABLED")
    if configured is not None:
        return bool(configured)
    return os.environ.get("KATUWANG_UPDATE", "").strip().lower() != "off"


def _put(db, key, value):
    db.execute("INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, json.dumps(value)))


def _now():
    return datetime.now(timezone.utc)


def _when(db, key):
    text = get_setting(db, key, None)
    try:
        return datetime.fromisoformat(text) if isinstance(text, str) else None
    except ValueError:
        return None


def _stored_available(db):
    """The kept decision, unless this copy has meanwhile reached that version (then it is stale and ignored)."""
    found = get_setting(db, AVAILABLE_KEY, None)
    try:
        if isinstance(found, dict) and update_check.parse_version(found["version"]) > update_check.parse_version(running(stage_folder())) \
                and found["version"] != update_apply.read_active(stage_folder())["skip"]:
            return found
    except (KeyError, ValueError):
        pass
    return None


def _public(found):
    if not found:
        return None
    return {"kind": found["kind"], "version": found["version"], "date": found["date"], "size": found["file"]["size"],
            "notes_en": found["notes_en"], "notes_fil": found["notes_fil"], "rollbackSafe": found["rollbackSafe"]}


def stage_folder():
    return update_stage.updates_dir(current_app.config["DATABASE"])


def running(folder):
    return update_apply.running_version(folder)


def status(db):
    checked = get_setting(db, CHECKED_KEY, None)
    found = _stored_available(db)
    err = get_setting(db, ERROR_KEY, "")
    state, progress = ("available" if found else "current"), 0
    job = update_stage.snapshot()
    mine = bool(found) and job["version"] == found["version"]
    if found and update_stage.is_ready(stage_folder(), found):
        state, progress, err = "ready", 100, ""
    elif mine and job["state"] == "downloading":
        state, progress = "downloading", min(99, int(job["done"] * 100 / job["total"])) if job["total"] else 0
    elif mine and job["state"] == "error":
        state, err = "error", job["error"]
    active = update_apply.read_active(stage_folder())
    return {
        "version": running(stage_folder()),
        "canRollback": bool(active["web"]) and update_apply.running_version(stage_folder()) == active["web"],
        "enabled": enabled(),
        "auto": get_setting(db, AUTO_KEY, True) is not False,
        "lastChecked": checked if isinstance(checked, str) else None,
        "state": state,
        "available": _public(found),
        "progress": progress,
        "error": err if isinstance(err, str) else "",
        "lastApply": update_full.last_apply(stage_folder()),
    }


def run_check(db, auto, fetch=None, now=None):
    """One check. Returns the `result` word (see the module text). `fetch` and `now` are for tests."""
    if not enabled():
        return "off"
    if not update_net.configured() and fetch is None:
        return "unconfigured"
    now = now or _now()
    tried, checked = _when(db, TRIED_KEY), _when(db, CHECKED_KEY)
    if auto:
        if get_setting(db, AUTO_KEY, True) is False or (checked and now - checked < DUE_AFTER) or (tried and now - tried < RETRY_AFTER):
            return "skipped"
    elif tried and now - tried < WAIT_AFTER:
        return "wait"
    _put(db, TRIED_KEY, now.isoformat())
    try:
        text = (fetch or update_net.fetch_text)()
    except update_net.NoRelease:
        text = None
    except Exception:  # noqa: BLE001 - offline, timeout, blocked, anything: silent, the app keeps working
        return "offline"
    found, code = None, ""
    if text is not None:
        try:
            decision = update_check.decide(update_check.read(text), running(stage_folder()), APP_SCHEMA_VERSION, YEAR_SCHEMA_VERSION, update_apply.exe_version())
            found = decision if decision["kind"] != "none" else None
        except update_check.UpdateError as e:
            code = e.code
    _put(db, CHECKED_KEY, now.isoformat())
    _put(db, AVAILABLE_KEY, found)
    _put(db, ERROR_KEY, code)
    if code == "too_old":
        return "too_old"
    if code:
        return "refused"
    return "available" if found else "current"


@update_api.get("/status")
def get_status():
    return jsonify(status(get_app_db()))


@update_api.put("/settings")
def put_settings():
    auto = json_body().get("auto")
    if not isinstance(auto, bool):
        return error("invalid", "Choose on or off.", 400)
    db = get_app_db()
    _put(db, AUTO_KEY, auto)
    return jsonify(status(db))


@update_api.post("/download")
def post_download():
    """Start fetching the available update (this PC only: it writes files). Answers the status at once; the page polls /status for progress."""
    if request.remote_addr not in LOCAL_ADDRESSES:
        return error("this_pc_only", "Update Katuwang from the computer it is installed on.", 403)
    db = get_app_db()
    found = _stored_available(db)
    if not enabled() or not found:
        return error("nothing_to_download", "There is no update to download.", 409)
    if not update_stage.is_ready(stage_folder(), found):
        update_stage.start(stage_folder(), found, sync=bool(current_app.config.get("UPDATE_SYNC")))
    return jsonify(status(db)), 202


def _stop_app():
    """Close the window so run.py ends and the exe exits; the script is waiting for that."""
    from . import chromeless
    chromeless.close_window()


def apply_full(db, found):
    """FULL update: backup first, then write and start the swap script, then close the app after the answer is sent. Nothing changes if any step fails."""
    from .backup import make_backup_file
    exe = current_app.config.get("UPDATE_EXE") or update_full.installed_exe()
    try:
        if update_full.staged_exe(stage_folder(), found["version"]) is None:
            raise update_full.FullError("not_ready", "This update is not ready.")
        if exe is None:
            raise update_full.FullError("not_installed", "A program update can only be applied from the installed Katuwang.exe.")
        try:
            make_backup_file("before-update-" + found["version"])
        except Exception:
            return error("backup_failed", "Katuwang could not save a copy of your data first, so nothing was changed.", 409)
        script = update_full.prepare(stage_folder(), found["version"], exe, int(request.environ.get("SERVER_PORT", "5000")), os.getpid())
        (current_app.config.get("UPDATE_LAUNCH") or update_full.launch)(script)
    except update_full.FullError as e:
        return error(e.code, e.message, 409)
    stop = current_app.config.get("UPDATE_STOP") or _stop_app
    timer = threading.Timer(1.5, stop)
    timer.daemon = True
    timer.start()
    return jsonify({**status(db), "restart": True})


@update_api.post("/apply")
def post_apply():
    """Switch to the downloaded WEB update (this PC only). The page reloads afterwards. A FULL update (new exe) backs up, starts the swap script and closes the app (apply_full)."""
    if request.remote_addr not in LOCAL_ADDRESSES:
        return error("this_pc_only", "Update Katuwang from the computer it is installed on.", 403)
    db = get_app_db()
    found = _stored_available(db)
    if not enabled() or not found or not update_stage.is_ready(stage_folder(), found):
        return error("not_ready", "There is no downloaded update to start.", 409)
    if found["kind"] != "web":
        return apply_full(db, found)
    try:
        update_apply.apply_web(stage_folder(), found["version"], {(found["kind"], found["version"])})
    except update_apply.ApplyError as e:
        return error(e.code, e.message, 409)
    return jsonify({**status(db), "reload": True})


@update_api.post("/rollback")
def post_rollback():
    """Take the last web update back (this PC only). The page reloads afterwards."""
    if request.remote_addr not in LOCAL_ADDRESSES:
        return error("this_pc_only", "Update Katuwang from the computer it is installed on.", 403)
    db = get_app_db()
    try:
        update_apply.rollback(stage_folder())
    except update_apply.ApplyError as e:
        return error(e.code, e.message, 409)
    return jsonify({**status(db), "reload": True})


MAX_LOAD_FILES, MAX_LOAD_BYTES, MAX_MANIFEST = 4, 800_000_000, 20_000


@update_api.post("/load")
def post_load():
    """S9, offline schools: the teacher picks the release files they were given (latest.json and the zip it names) instead of downloading.
    Same checks as the online way (signature, version rules, size, sha256, package shape). On success the update is `ready`, exactly as after a download."""
    if request.remote_addr not in LOCAL_ADDRESSES:
        return error("this_pc_only", "Update Katuwang from the computer it is installed on.", 403)
    if not enabled():
        return error("off", "Updates are switched off on this computer.", 409)
    files = request.files.getlist("files")
    if not 1 <= len(files) <= MAX_LOAD_FILES:
        return error("bad_files", "Choose latest.json and the zip file that goes with it.", 400)
    if (request.content_length or 0) > MAX_LOAD_BYTES:
        return error("too_large", "These files are too big to be a Katuwang update.", 413)
    db = get_app_db()
    folder = stage_folder()
    work = folder / "tmp" / "load"
    shutil.rmtree(work, ignore_errors=True)
    try:
        work.mkdir(parents=True)
        saved = []
        for i, f in enumerate(files):
            name = (f.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
            path = work / f"{i}.upload"
            f.save(path)
            saved.append((name, path))
        notices = [(n, p) for n, p in saved if n.lower().endswith(".json")]
        if len(notices) != 1 or notices[0][1].stat().st_size > MAX_MANIFEST:
            return error("bad_files", "Choose latest.json and the zip file that goes with it.", 400)
        try:
            decision = update_check.decide(update_check.read(notices[0][1].read_bytes()), running(folder), APP_SCHEMA_VERSION, YEAR_SCHEMA_VERSION, update_apply.exe_version())
        except update_check.UpdateError as e:
            return error("too_old" if e.code == "too_old" else "refused", e.message, 409)
        if decision["kind"] == "none":
            return error("current", "This copy is already up to date.", 409)
        wanted = decision["file"]["file"]
        match = [p for n, p in saved if n == wanted]
        if not match:
            return error("missing_file", f"Also choose the file {wanted}.", 409)
        try:
            update_stage.stage_file(folder, decision, match[0])
        except update_stage.StageError as e:
            return error(e.code, e.message, 409)
        update_apply.clear_skip(folder, decision["version"])
        _put(db, AVAILABLE_KEY, decision)
        _put(db, ERROR_KEY, "")
        update_stage.reset()
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return jsonify(status(db))


@update_api.post("/check")
def post_check():
    db = get_app_db()
    result = run_check(db, json_body().get("auto") is True)
    return jsonify({**status(db), "result": result})
