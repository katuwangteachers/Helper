"""Reads and checks an update manifest (latest.json), with no internet (plan "update" S3).

The manifest is JSON text with a signature in the field "sig" (URL-safe base64 of an Ed25519 signature, 64 bytes). The signature is made
over the OTHER fields in canonical form (sorted keys, no spaces, plain ASCII), so the app can rebuild the same bytes and nothing is trusted
before the check. It uses its OWN key pair (UPDATE_PUBLIC_KEY_HEX below), never the license key: if one leaks, the other does not fall.

  {"v": 1, "version": "0.2.0", "date": "2026-12-20", "minVersion": "0.1.0",
   "web":  {"file": "katuwang-web-0.2.0.zip",  "size": 123, "sha256": "<64 hex>", "needsExe": "0.1.0"},     (optional)
   "full": {"file": "katuwang-full-0.2.0.zip", "size": 123, "sha256": "<64 hex>"},                           (optional)
   "schema": {"app": 4, "year": 3}, "notes_en": "...", "notes_fil": "...", "sig": "..."}

At least one of "web" and "full" must be there. `read()` answers "is this manifest genuine and well formed". `decide()` answers "what should
THIS copy do with it": nothing, a web update, or a full update. Nothing here touches the database, the disk or the network.
"""
import base64
import json
import re
from datetime import date

from . import ed25519

# The update PUBLIC key (64 hex characters). Make the pair on the seller PC with `python tools/update_keys.py`, put the public line here.
# The private key never goes into the app, the repo or GitHub. With the placeholder every manifest is refused (the safe way to fail).
UPDATE_PUBLIC_KEY_HEX = "00" * 32

FORMAT = 1
MAX_FILE_BYTES = 1_500_000_000  # a sanity cap, far above a real exe
MAX_NOTES = 4000

_VERSION = re.compile(r"^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_SHA = re.compile(r"^[0-9a-f]{64}$")
_FILE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.zip$")


class UpdateError(Exception):
    """`code` is a short fixed word the screens can translate: malformed, bad_signature, bad_fields, too_old."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def parse_version(text):
    """'1.4.0' -> (1, 4, 0). Only plain three-number versions are accepted (no 'beta', no '1.4'). Raises ValueError."""
    match = _VERSION.fullmatch(text) if isinstance(text, str) else None
    if not match:
        raise ValueError("not a version")
    return tuple(int(part) for part in match.groups())


def _b64decode(text):
    if not isinstance(text, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", text):
        raise ValueError("not base64url")
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def b64encode(data):
    """Used by the release script (S8) and the tests."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def canonical(fields):
    """The exact bytes that are signed: every field except "sig"."""
    body = {key: value for key, value in fields.items() if key != "sig"}
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("ascii")


def sign(secret, fields):
    """Add "sig" to a copy of `fields`. Release script (S8) and tests only; the app never holds the secret."""
    out = {key: value for key, value in fields.items() if key != "sig"}
    out["sig"] = b64encode(ed25519.sign(secret, canonical(out)))
    return out


def _fail(field, what):
    raise UpdateError("bad_fields", f"{field} {what}.")


def _version(data, field):
    try:
        return parse_version(data.get(field))
    except ValueError:
        _fail(field, "must be a version like 1.4.0")


def _file(entry, field, needs_exe):
    if not isinstance(entry, dict):
        _fail(field, "must be an object")
    name, size, sha = entry.get("file"), entry.get("size"), entry.get("sha256")
    if not isinstance(name, str) or not _FILE.fullmatch(name) or ".." in name:
        _fail(field + ".file", "must be a plain .zip file name")
    if isinstance(size, bool) or not isinstance(size, int) or not 1 <= size <= MAX_FILE_BYTES:
        _fail(field + ".size", "must be a whole number of bytes")
    if not isinstance(sha, str) or not _SHA.fullmatch(sha):
        _fail(field + ".sha256", "must be 64 lowercase hex characters")
    out = {"file": name, "size": size, "sha256": sha}
    if needs_exe:
        out["needsExe"] = ".".join(map(str, _version(entry, "needsExe")))
    return out


def _check_fields(data):
    if data.get("v") != FORMAT:
        raise UpdateError("bad_fields", "This update is from a newer kind of release.")
    out = {"version": ".".join(map(str, _version(data, "version"))), "minVersion": ".".join(map(str, _version(data, "minVersion")))}
    if _version(data, "minVersion") > _version(data, "version"):
        _fail("minVersion", "cannot be newer than version")
    day = data.get("date")
    if not isinstance(day, str) or not _DATE.fullmatch(day):
        _fail("date", "must be a date like 2026-12-31")
    try:
        date.fromisoformat(day)
    except ValueError:
        _fail("date", "is not a real date")
    out["date"] = day
    web, full = data.get("web"), data.get("full")
    if web is None and full is None:
        _fail("web or full", "is missing: the release has no file")
    out["web"] = _file(web, "web", True) if web is not None else None
    out["full"] = _file(full, "full", False) if full is not None else None
    schema = data.get("schema")
    if not isinstance(schema, dict):
        _fail("schema", "must be an object")
    numbers = []
    for key in ("app", "year"):
        value = schema.get(key)
        if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 10_000:
            _fail("schema." + key, "must be a whole number")
        numbers.append(value)
    out["schema"] = {"app": numbers[0], "year": numbers[1]}
    for key in ("notes_en", "notes_fil"):
        text = data.get(key, "")
        if not isinstance(text, str) or len(text) > MAX_NOTES:
            _fail(key, "must be text of reasonable length")
        out[key] = text
    return out


def read(text, public_key=None):
    """Check manifest `text` (str or bytes) and return its clean contents as a dict (signature dropped). Raises UpdateError."""
    key = public_key if public_key is not None else bytes.fromhex(UPDATE_PUBLIC_KEY_HEX)
    if isinstance(text, (bytes, bytearray)):
        try:
            text = bytes(text).decode("utf-8")
        except UnicodeDecodeError:
            raise UpdateError("malformed", "This is not an update notice.")
    if not isinstance(text, str) or len(text) > 20_000:
        raise UpdateError("malformed", "This is not an update notice.")
    try:
        data = json.loads(text)
        signature = _b64decode(data.get("sig")) if isinstance(data, dict) else b""
    except ValueError:
        raise UpdateError("malformed", "This is not an update notice.")
    if not isinstance(data, dict) or len(signature) != 64:
        raise UpdateError("malformed", "This is not an update notice.")
    if key == bytes(32) or not ed25519.verify(key, canonical(data), signature):
        raise UpdateError("bad_signature", "This update was not issued by Katuwang, or it was changed.")
    return _check_fields(data)


def decide(manifest, current, app_schema, year_schema, exe=None):
    """What this copy should do with a checked `manifest` (from read()). Returns a dict:
        {"kind": "none"}                                 already up to date, or the release is older
        {"kind": "web"|"full", "version", "file": {...}, "rollbackSafe": bool, "notes_en", "notes_fil", "date"}
    `current` = the version running now; `exe` = the version of the program (Katuwang.exe) when a web update is already on top of it (default: same).
    "web" is chosen only when it is enough: this exe is new enough (needsExe) and the data format is the one this exe already knows.
    Otherwise "full". `rollbackSafe` is False when the release raises a data format, so the app refuses to go back across it.
    Raises UpdateError("too_old") when this copy is older than minVersion and the release has no full file to jump with."""
    now, new = parse_version(current), parse_version(manifest["version"])
    exe_now = parse_version(exe) if exe else now  # `current` is what is running (maybe a web update); `exe` is the program itself
    if new <= now:
        return {"kind": "none"}
    schema = manifest["schema"]
    schema_up = schema["app"] > app_schema or schema["year"] > year_schema
    web = manifest["web"]
    use_web = web is not None and not schema_up and parse_version(web["needsExe"]) <= exe_now and now >= parse_version(manifest["minVersion"])
    if use_web:
        kind, entry = "web", web
    elif manifest["full"] is not None:
        kind, entry = "full", manifest["full"]
    else:
        raise UpdateError("too_old", "This version of Katuwang is too old for this update. Ask for the full download.")
    return {"kind": kind, "version": manifest["version"], "file": entry, "rollbackSafe": not schema_up,
            "notes_en": manifest["notes_en"], "notes_fil": manifest["notes_fil"], "date": manifest["date"]}
