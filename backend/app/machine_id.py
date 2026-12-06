"""This computer's Machine ID (plan "devlock" S1, section 4.1).

Windows `MachineGuid` (HKLM\\SOFTWARE\\Microsoft\\Cryptography) is hashed with SHA-256 and an app salt; the first 20 hex characters are shown as
KTM-XXXXX-XXXXX-XXXXX-XXXXX. The raw GUID is never shown, stored or sent. If the registry value cannot be read, a second source is used
(C: volume serial + computer name). On a non-Windows machine (development, tests) /etc/machine-id stands in for the GUID.
The ID is worked out from this PC once per run of the app (never read back from the database, so a copied app.db carries nothing).
Known limit: a cloned disk image or a copied VM has the same GUID. Accepted (plan 4.1).
"""
import hashlib
import os
import re
import socket
from functools import lru_cache

SALT = "katuwang-machine-id-v1"
ID_PATTERN = re.compile(r"^KTM-[0-9A-F]{5}-[0-9A-F]{5}-[0-9A-F]{5}-[0-9A-F]{5}$")


def format_id(hex20):
    h = hex20.upper()
    return "KTM-" + "-".join(h[i:i + 5] for i in range(0, 20, 5))


def from_source(label, raw):
    """The Machine ID made from one source text. `label` keeps the two sources from ever producing the same ID by accident."""
    digest = hashlib.sha256(f"{SALT}|{label}|{raw.strip().lower()}".encode("utf-8")).hexdigest()
    return format_id(digest[:20])


def is_valid(text):
    return isinstance(text, str) and bool(ID_PATTERN.match(text))


def normalize(text):
    """What a person typed or pasted -> the canonical form, or None. Case, spaces and a missing "KTM-" are forgiven."""
    if not isinstance(text, str):
        return None
    flat = re.sub(r"[\s-]+", "", text).upper()
    if flat.startswith("KTM"):
        flat = flat[3:]
    if not re.fullmatch(r"[0-9A-F]{20}", flat):
        return None
    return format_id(flat)


def _registry_guid():
    import winreg  # Windows only
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Cryptography", 0, winreg.KEY_READ | getattr(winreg, "KEY_WOW64_64KEY", 0)) as key:
        value, _ = winreg.QueryValueEx(key, "MachineGuid")
    return value if isinstance(value, str) and value.strip() else None


def _volume_serial():
    import ctypes
    serial = ctypes.c_ulong(0)
    ok = ctypes.windll.kernel32.GetVolumeInformationW(ctypes.c_wchar_p("C:\\"), None, 0, ctypes.byref(serial), None, None, None, 0)
    return f"{serial.value:08x}" if ok and serial.value else None


def _linux_machine_id():
    for path in ("/etc/machine-id", "/var/lib/dbus/machine-id"):
        try:
            with open(path, encoding="ascii") as f:
                text = f.read().strip()
            if text:
                return text
        except OSError:
            continue
    return None


@lru_cache(maxsize=1)
def compute():
    """(machine_id, source) or (None, "") when no source works. source is "guid", "volume" or "system" (shown nowhere but the tests)."""
    if os.name == "nt":
        try:
            guid = _registry_guid()
            if guid:
                return from_source("guid", guid), "guid"
        except (OSError, ImportError):
            pass
        try:
            serial = _volume_serial()
            name = (os.environ.get("COMPUTERNAME") or socket.gethostname() or "").strip()
            if serial and name:
                return from_source("volume", f"{serial}|{name}"), "volume"
        except (OSError, AttributeError, ImportError):
            pass
        return None, ""
    found = _linux_machine_id()
    return (from_source("guid", found), "system") if found else (None, "")


def current(config=None):
    """The Machine ID of this PC. `config` (the Flask config) may carry MACHINE_ID for tests: a fixed ID, or "" for "cannot be read"."""
    if config is not None and "MACHINE_ID" in config:
        return config["MACHINE_ID"] or None
    return compute()[0]
