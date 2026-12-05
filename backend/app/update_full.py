"""Apply a staged FULL update (a new Katuwang.exe), plan "update" S6b.

Windows cannot replace a running exe, so the app writes a small script (updates/apply_update.cmd), starts it detached, and closes itself.
The script: waits for this process to end > moves the old exe to Katuwang.exe.old > copies the new exe in > starts it > asks /api/health until it
answers with the new version (about 40 s) > on any failure puts the old exe back and starts it. `data/` and `updates/` are never touched
(only updates/apply-result.txt and apply.log are written). The result word is read back by `last_apply()` for the status.
Before anything starts, the caller makes a whole-app backup (update_state.post_apply). If the backup fails, nothing starts.

NOT TESTED on Windows: the script itself, file locking of a one-file exe, and how launcher.py starts and closes the app (launcher.py was not seen).
"""
import subprocess
import sys
from pathlib import Path

from . import update_stage

SCRIPT = "apply_update.cmd"
RESULT = "apply-result.txt"
UNSAFE = '%"\r\n'

TEMPLATE = r"""@echo off
setlocal EnableExtensions
set "EXE=@EXE@"
set "NEW=@NEW@"
set "OLD=@EXE@.old"
set "RES=@RES@"
set "LOG=@LOG@"
set "PORT=@PORT@"
set "VER=@VER@"
set "PID=@PID@"
echo %date% %time% waiting for the app to close>>"%LOG%"
set /a n=0
:waitclose
tasklist /fi "PID eq %PID%" 2>nul | find "%PID%" >nul
if errorlevel 1 goto closed
set /a n+=1
if %n% geq 90 goto giveup
timeout /t 1 /nobreak >nul
goto waitclose
:closed
set /a n=0
:moveold
if exist "%OLD%" del /f /q "%OLD%" >nul 2>&1
move /y "%EXE%" "%OLD%" >nul 2>&1
if not errorlevel 1 goto copynew
set /a n+=1
if %n% geq 30 goto giveup
timeout /t 1 /nobreak >nul
goto moveold
:copynew
copy /y "%NEW%" "%EXE%" >nul 2>&1
if errorlevel 1 goto back
echo %date% %time% new program started>>"%LOG%"
start "" "%EXE%"
set /a n=0
:health
timeout /t 1 /nobreak >nul
curl -s --max-time 2 http://127.0.0.1:%PORT%/api/health 2>nul | find "%VER%" >nul
if not errorlevel 1 goto good
set /a n+=1
if %n% lss 40 goto health
taskkill /f /im "@NAME@" >nul 2>&1
timeout /t 2 /nobreak >nul
:back
echo %date% %time% putting the old program back>>"%LOG%"
del /f /q "%EXE%" >nul 2>&1
move /y "%OLD%" "%EXE%" >nul 2>&1
echo rolled_back %VER%>"%RES%"
start "" "%EXE%"
goto end
:good
echo ok %VER%>"%RES%"
echo %date% %time% updated to %VER%>>"%LOG%"
goto end
:giveup
echo %date% %time% could not swap, nothing changed>>"%LOG%"
echo not_applied %VER%>"%RES%"
if exist "%EXE%" start "" "%EXE%"
:end
endlocal
"""


class FullError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def installed_exe():
    """The path of the running Katuwang.exe, or None when running from source (nothing to replace)."""
    return Path(sys.executable).resolve() if getattr(sys, "frozen", False) else None


def staged_exe(folder, version):
    path = update_stage.staged_path(folder, "full", version) / "Katuwang.exe"
    return path if path.is_file() else None


def script_text(exe, new_exe, folder, port, pid, version):
    exe, new_exe, folder = Path(exe), Path(new_exe), Path(folder)
    values = {"EXE": exe, "NEW": new_exe, "RES": folder / RESULT, "LOG": folder / "apply.log", "NAME": exe.name,
              "PORT": int(port), "PID": int(pid), "VER": version}
    text = TEMPLATE
    for key, value in values.items():
        value = str(value)
        if any(ch in value for ch in UNSAFE):
            raise FullError("unsafe_path", "Katuwang cannot update from a folder with a % sign or quote mark in its name.")
        text = text.replace(f"@{key}@", value)
    return text.replace("\n", "\r\n")


def prepare(folder, version, exe, port, pid):
    """Write the script for the staged full update `version` and return its path. Raises FullError."""
    new_exe = staged_exe(folder, version)
    if exe is None:
        raise FullError("not_installed", "A program update can only be applied from the installed Katuwang.exe.")
    if new_exe is None:
        raise FullError("not_ready", "This update is not ready.")
    folder = Path(folder)
    (folder / RESULT).unlink(missing_ok=True)
    path = folder / SCRIPT
    path.write_text(script_text(exe, new_exe, folder, port, pid, version), "ascii", errors="strict")
    return path


def launch(script):
    """Start the script detached from this process, so it outlives the app. Windows only."""
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "DETACHED_PROCESS", 0)
    subprocess.Popen(["cmd.exe", "/c", str(script)], creationflags=flags, close_fds=True, stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def last_apply(folder):
    """{"result": "ok"|"rolled_back"|"not_applied", "version": v} from the last script run, or None."""
    try:
        word, ver = (Path(folder) / RESULT).read_text("ascii").split()[:2]
    except (OSError, ValueError):
        return None
    return {"result": word, "version": ver} if word in ("ok", "rolled_back", "not_applied") else None
