"""Signed revocation list (plan "devlock" S7). The FORMAT, the signing and the checking live here, so the key tool (writes it) and the app (S8, reads it)
use the same code and cannot drift. Nothing here touches the network, the database or Flask.

revoked.json:
  {"v": 1, "updated": "2026-12-06", "entries": [{"id": "k001", "dev": "KTM-XXXXX-XXXXX-XXXXX-XXXXX"}], "sig": "<base64url Ed25519>"}
An entry means: license `id` on computer `dev` was moved to another computer and must stop working there. The signature is over the canonical text of
{"v", "updated", "entries"} (sorted keys, no spaces), made with the seller's private key; the app checks it with the public key it already holds.
"""
import json
import re
from datetime import date

from . import ed25519, license_check as lc, machine_id

VERSION = 1
MAX_ENTRIES = 5000
_ID = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


class RevocationError(Exception):
    """`code`: malformed, bad_signature, bad_fields."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def _body(updated, entries):
    return json.dumps({"v": VERSION, "updated": updated, "entries": entries}, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def clean_entries(entries):
    """A list of {"id", "dev"} with valid, unique values, in a fixed order. Raises RevocationError on anything else."""
    if not isinstance(entries, list) or len(entries) > MAX_ENTRIES:
        raise RevocationError("bad_fields", "entries must be a list (at most %d)." % MAX_ENTRIES)
    out, seen = [], set()
    for e in entries:
        if not isinstance(e, dict):
            raise RevocationError("bad_fields", "An entry must be an object.")
        key_id, dev = e.get("id"), machine_id.normalize(e.get("dev") or "") if isinstance(e.get("dev"), str) else None
        if not isinstance(key_id, str) or not _ID.match(key_id) or dev is None:
            raise RevocationError("bad_fields", "An entry needs a license id and a Machine ID.")
        if (key_id, dev) not in seen:
            seen.add((key_id, dev))
            out.append({"id": key_id, "dev": dev})
    return sorted(out, key=lambda e: (e["id"], e["dev"]))


def sign(secret, entries, today=None):
    """The text of revoked.json for `entries`, signed with the 32-byte `secret` (key tool and tests only)."""
    updated = (today or date.today()).isoformat()
    clean = clean_entries(entries)
    sig = lc.b64encode(ed25519.sign(secret, _body(updated, clean)))
    return json.dumps({"v": VERSION, "updated": updated, "entries": clean, "sig": sig}, indent=2, ensure_ascii=False) + "\n"


def read(text, public_key=None):
    """Check a revoked.json text and return {"updated", "entries"}. Raises RevocationError; a list with a wrong signature is never returned."""
    try:
        doc = json.loads(text)
    except (ValueError, TypeError):
        raise RevocationError("malformed", "This is not a revocation list.")
    if not isinstance(doc, dict) or doc.get("v") != VERSION or not isinstance(doc.get("sig"), str) or not isinstance(doc.get("updated"), str):
        raise RevocationError("malformed", "This is not a revocation list.")
    try:
        sig = lc._b64decode(doc["sig"])
        pub = public_key if public_key is not None else bytes.fromhex(lc.PUBLIC_KEY_HEX)
    except ValueError:
        raise RevocationError("malformed", "This is not a revocation list.")
    entries = clean_entries(doc.get("entries"))
    if not ed25519.verify(pub, _body(doc["updated"], entries), sig):
        raise RevocationError("bad_signature", "The revocation list is not signed by the seller.")
    return {"updated": doc["updated"], "entries": entries}


def is_revoked(listing, key_id, machine):
    """True when `key_id` on `machine` is in a checked list (the dict that read() returns)."""
    dev = machine_id.normalize(machine or "") if isinstance(machine, str) else None
    return bool(listing and dev and any(e["id"] == key_id and e["dev"] == dev for e in listing["entries"]))
