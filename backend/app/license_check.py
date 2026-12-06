"""Reads and checks a Katuwang license code, with no internet (plan "license" S1).

A code looks like  KTW1-<payload>.<signature>  where both parts are URL-safe base64.
- payload: JSON text with the licensee and the dates. The signature is made over those exact bytes, so nothing is re-written before checking.
- signature: Ed25519 by the private key that only the seller has (tools/keygen, S2). The app holds only the public key below.

This file only answers "is this code genuine, and what does it say". Whether today is inside the dates, and the clock roll-back guard, are
`state()` here and the stored state in S3. Nothing here touches the database or the network.
"""
import base64
import json
import re
from datetime import date, timedelta

from . import ed25519, machine_id, tiers

PREFIX = "KTW1-"
GRACE_DAYS = 7  # decision D4 (plan "license"): after the expiry date the app is still fully usable this long

# The seller's PUBLIC key (64 hex characters), put in at S8b (2026-12-05). The matching private key stays with the seller.
# With the placeholder every code is refused, which is the safe way to fail.
PUBLIC_KEY_HEX = "f2aa071c3678bf533eadbd6cd3cca0325a913d628ee125c0f8929b3757f5dda3"

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_ID = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
MAX_DEVICES = 1  # devlock D2 (decided): a paid code works on exactly one computer. "dev" stays a list so a later plan can allow more
PLANS = ("trial", "monthly", "yearly", "school", "periods")  # T7: "yearly" = a full school year (365 days), "periods" = some terms of one


class LicenseError(Exception):
    """`code` is a short fixed word the screens can translate: malformed, bad_signature, bad_fields."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def _b64decode(text):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", text):
        raise ValueError("not base64url")
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def b64encode(data):
    """Used by the key tool (S2) and the tests."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _day(text, field):
    if not isinstance(text, str) or not _DATE.match(text):
        raise LicenseError("bad_fields", f"{field} must be a date like 2027-12-31.")
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise LicenseError("bad_fields", f"{field} is not a real date.")


def read(code, public_key=None):
    """Check `code` and return its contents as a dict: id, name, plan, issued, expires (dates as ISO text).
    Also dev (a list of Machine IDs) when the code is bound to a computer. Raises LicenseError. Spaces and line breaks (from pasting) are ignored."""
    key = public_key if public_key is not None else bytes.fromhex(PUBLIC_KEY_HEX)
    text = "".join(str(code or "").split())
    if not text.startswith(PREFIX) or text.count(".") != 1:
        raise LicenseError("malformed", "This is not a Katuwang license code.")
    body, sig_text = text[len(PREFIX):].split(".")
    try:
        payload, signature = _b64decode(body), _b64decode(sig_text)
    except ValueError:
        raise LicenseError("malformed", "This is not a Katuwang license code.")
    if len(payload) > 2000 or len(signature) != 64:
        raise LicenseError("malformed", "This is not a Katuwang license code.")
    if not ed25519.verify(key, payload, signature):
        raise LicenseError("bad_signature", "This code was not issued by Katuwang, or it was changed.")
    try:
        data = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise LicenseError("bad_fields", "The code could not be read.")
    if not isinstance(data, dict) or data.get("v") != 1:
        raise LicenseError("bad_fields", "This code is from a different version of Katuwang.")
    key_id, name, plan = data.get("id"), data.get("name"), data.get("plan")
    if not isinstance(key_id, str) or not _ID.match(key_id):
        raise LicenseError("bad_fields", "The code has no valid id.")
    if not isinstance(name, str) or not name.strip() or len(name) > 120:
        raise LicenseError("bad_fields", "The code has no valid name.")
    if plan not in PLANS:
        raise LicenseError("bad_fields", "The code has an unknown plan.")
    issued, expires = _day(data.get("issued"), "issued"), _day(data.get("expires"), "expires")
    if expires < issued:
        raise LicenseError("bad_fields", "The code expires before it was issued.")
    out = {"id": key_id, "name": name.strip(), "plan": plan, "issued": issued.isoformat(), "expires": expires.isoformat()}
    # T7, all optional so older codes keep working: the school year bought, the periods bought ("1-3"; codes made when the year had four terms say up to 4 and still read), and the promo flag
    sy, periods, promo = data.get("sy"), data.get("periods"), data.get("promo")
    if sy is not None:
        if not isinstance(sy, str) or not re.fullmatch(r"\d{4}-\d{4}", sy):
            raise LicenseError("bad_fields", "The code has an invalid school year.")
        out["sy"] = sy
    if periods is not None:
        if not isinstance(periods, str) or not re.fullmatch(r"[1-4]-[1-4]", periods) or periods[0] > periods[2]:
            raise LicenseError("bad_fields", "The code has invalid periods.")
        out["periods"] = periods
    if promo is not None:
        if promo is not True:
            raise LicenseError("bad_fields", "The code has an invalid promo flag.")
        out["promo"] = True
    # plan "features", optional: the features this code opens (see tiers.FEATURES). Names this build does not know are ignored, so a newer
    # keys tool can add one without older apps refusing the code. No "feat" at all = every feature (codes made before this).
    feat = data.get("feat")
    if feat is not None:
        if not isinstance(feat, list) or not all(isinstance(f, str) for f in feat) or len(feat) > 40:
            raise LicenseError("bad_fields", "The code has an invalid feature list.")
        out["feat"] = [f for f in tiers.FEATURES if f in feat]
    # plan "devlock", optional: the Machine IDs this code works on (exactly MAX_DEVICES = 1 for now, each KTM-XXXXX-XXXXX-XXXXX-XXXXX). No "dev" = an unbound code
    # (every code made before devlock; the app now refuses them, D4). The field is inside the signed payload, so it cannot be changed or added without breaking the signature.
    dev = data.get("dev")
    if dev is not None:
        if not isinstance(dev, list) or not 1 <= len(dev) <= MAX_DEVICES or not all(machine_id.is_valid(d) for d in dev) or len(set(dev)) != len(dev):
            raise LicenseError("bad_fields", "The code has an invalid device list.")
        out["dev"] = list(dev)
    return out


def state(info, today, grace_days=GRACE_DAYS):
    """Where `info` (from read) stands on the day `today` (a date): "active", "grace" (expired, still usable) or "expired".
    Also returns the days left until the expiry date (negative once past)."""
    expires = date.fromisoformat(info["expires"])
    left = (expires - today).days
    if left >= 0:
        return "active", left
    if today <= expires + timedelta(days=grace_days):
        return "grace", left
    return "expired", left
