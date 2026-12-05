"""Sign-in (plan "accounts", A2).

One account. Factory login katuwang / katuwang must be replaced on first use; until then the server answers nothing else.
- The username is chosen once, at setup, and is locked after that. The password can change any time.
- Passwords and the recovery code are stored as scrypt hashes (standard library). Session tokens are random, and only their SHA-256
  is stored; the browser keeps the token in an HttpOnly, SameSite=Strict cookie.
- Wrong password, wrong recovery code and wrong reset proof all count towards one lockout: 5 tries, then a pause of 30 s, 1 m, 5 m, 15 m.
- Every /api route needs a session, except the few listed in PUBLIC and the phone's own token routes.
- Host must be an IP address or "localhost" (stops DNS rebinding); a state-changing request with an Origin from another site is refused.
- No password, hint, token or recovery code is ever written to the audit list or to an error message.
"""

import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from flask import Blueprint, current_app, g, jsonify, request

from .appdb import close_app_db, connect, get_app_db, app_db_path, migrate, require_readable
from .phone import PHONE_API, is_this_pc

auth = Blueprint("auth", __name__, url_prefix="/api/auth")

FACTORY_USERNAME = "katuwang"
FACTORY_PASSWORD = "katuwang"
COOKIE = "katuwang_session"
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,40}$")
MIN_PASSWORD, MAX_PASSWORD, MAX_HINT = 8, 128, 120
WEAK = {"password", "12345678", "123456789", "qwertyui", "iloveyou", "katuwang1", "katuwang123", "password1", "11111111", "00000000"}
RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I
DEFAULT_IDLE_MINUTES = 30
MAX_SESSION_HOURS = 12
FREE_TRIES = 5
PAUSES = {5: 30, 6: 60, 7: 300}  # seconds; 8 and more: 900
LONGEST_PAUSE = 900
KEEP_ATTEMPTS = 500
KEEP_AUDIT = 2000

# open without a session (the sign-in screen needs these). Everything else under /api needs one.
PUBLIC = {"/api/health", "/api/auth/me", "/api/auth/login", "/api/auth/recover", "/api/auth/reset-login", "/api/sky/moon"}
# allowed while the factory login is still in place (setup not finished)
SETUP_ONLY = {"/api/auth/me", "/api/auth/setup", "/api/auth/logout"}


# ---------------------------------------------------------------- small helpers
def now():
    clock = current_app.config.get("AUTH_NOW")
    return clock() if clock else datetime.now(timezone.utc)


def iso(moment):
    return moment.astimezone(timezone.utc).isoformat(timespec="seconds")


def parse(text):
    return datetime.fromisoformat(text) if text else None


def error(code, message, status):
    return jsonify(error=message, code=code), status


def scrypt_params():
    return {
        "n": int(current_app.config.get("AUTH_SCRYPT_N", 2 ** 15)),
        "r": 8,
        "p": 1,
    }


def norm(text):
    return unicodedata.normalize("NFKC", str(text))


def hash_secret(secret, salt=None, params=None):
    salt = salt or secrets.token_bytes(16)
    params = params or scrypt_params()
    digest = hashlib.scrypt(norm(secret).encode(), salt=salt, n=params["n"], r=params["r"], p=params["p"],
                            maxmem=256 * 1024 * 1024, dklen=32)
    return digest, salt, params


def check_secret(secret, digest, salt, params):
    if not digest or not salt:
        return False
    try:
        candidate, _, _ = hash_secret(secret, salt, params)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(candidate, digest)


def audit(db, action, detail=""):
    db.execute("INSERT INTO audit(at, action, detail) VALUES (?, ?, ?)", (iso(now()), action, detail[:300]))
    db.execute("DELETE FROM audit WHERE id <= (SELECT MAX(id) FROM audit) - ?", (KEEP_AUDIT,))


def note_attempt(db, ok):
    db.execute("INSERT INTO login_attempt(at, ok, remote) VALUES (?, ?, ?)", (iso(now()), 1 if ok else 0, request.remote_addr or ""))
    db.execute("DELETE FROM login_attempt WHERE id <= (SELECT MAX(id) FROM login_attempt) - ?", (KEEP_ATTEMPTS,))


def get_setting(db, key, default):
    row = db.execute("SELECT value FROM setting WHERE key = ?", (key,)).fetchone()
    return json.loads(row["value"]) if row else default


def idle_minutes(db):
    value = get_setting(db, "idleMinutes", DEFAULT_IDLE_MINUTES)
    return value if isinstance(value, int) and 1 <= value <= 480 else DEFAULT_IDLE_MINUTES


def account_row(db):
    return db.execute("SELECT * FROM account WHERE id = 1").fetchone()


# ---------------------------------------------------------------- setup of app.db and the factory account
def init_auth(app):
    app.teardown_appcontext(close_app_db)
    with app.app_context():
        db = connect(app_db_path())
        try:
            require_readable(db)  # accounts A9: a damaged main file gives a plain message, not a SQLite error
            migrate(db, backup_dir=app_db_path().parent / "backups")
            if account_row(db) is None:
                digest, salt, params = hash_secret(FACTORY_PASSWORD)
                stamp = iso(now())
                db.execute(
                    "INSERT INTO account(id, username, username_locked, pw_hash, pw_salt, pw_params, must_change, created_at, updated_at) "
                    "VALUES (1, ?, 0, ?, ?, ?, 1, ?, ?)",
                    (FACTORY_USERNAME, digest, salt, json.dumps(params), stamp, stamp),
                )
        finally:
            db.close()
    app.register_blueprint(auth)
    app.before_request(gate)
    app.after_request(add_headers)


# comply C1b: the complete policy (audit section E). React sets inline style attributes; pictures are data: and blob: URLs; pdf.js runs a
# worker from the app's own files; fetch() goes to the app's own /api only.
FULL_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; "
            "worker-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")


def add_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    # accounts A10: nobody may show Katuwang inside another page (clickjacking), add a <base>, post a form elsewhere or load a plug-in.
    # A full script policy is NOT set yet: it must be tried in a real browser first (see todo.md).
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'")
    # comply C1b: the full policy can be tried before it is enforced. Set KATUWANG_CSP=report to send it as Report-Only (the browser
    # console lists what it WOULD block, nothing breaks), and KATUWANG_CSP=enforce once every page ran clean. Anything else: not sent.
    mode = os.environ.get("KATUWANG_CSP", "").strip().lower()
    if mode == "report":
        response.headers.setdefault("Content-Security-Policy-Report-Only", FULL_CSP)
    elif mode == "enforce":
        response.headers["Content-Security-Policy"] = FULL_CSP
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# ---------------------------------------------------------------- the gate in front of every request
def host_is_safe(host_header):
    """An IP address or localhost only. A name that points to 127.0.0.1 from the internet (DNS rebinding) is refused."""
    host = (host_header or "").strip()
    if host.startswith("["):
        host = host[1:host.find("]")] if "]" in host else host
    elif host.count(":") == 1:
        host = host.rsplit(":", 1)[0]
    if host.lower() == "localhost":
        return True
    extra = current_app.config.get("ALLOWED_HOSTS") or ()
    if host.lower() in extra:
        return True
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def gate():
    if not host_is_safe(request.host):
        return error("bad_host", "Open Katuwang with its address, for example http://127.0.0.1:5000.", 400)
    path = request.path
    if not path.startswith("/api/"):
        return None
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("Origin")
        if origin and urlsplit(origin).netloc != request.host:
            return error("bad_origin", "This request came from another site.", 403)
    if path in PUBLIC or path in PHONE_API:
        return None
    if path.startswith("/api/phone/") and not is_this_pc():
        return None  # the "this PC only" phone routes refuse other devices themselves (403); a phone has nothing else to ask for
    session = current_session()
    if session is None:
        return error("sign_in_required", "Sign in first.", 401)
    g.session = session
    if account_row(get_app_db())["must_change"] and path not in SETUP_ONLY:
        return error("setup_required", "Finish the first-time setup first.", 403)
    return None


def current_session():
    token = request.cookies.get(COOKIE, "")
    if not token or len(token) > 100:
        return None
    db = get_app_db()
    key = hashlib.sha256(token.encode()).hexdigest()
    row = db.execute("SELECT * FROM session WHERE token_hash = ?", (key,)).fetchone()
    if row is None:
        return None
    moment = now()
    idle = timedelta(minutes=idle_minutes(db))
    if parse(row["expires_at"]) <= moment or parse(row["last_seen"]) + idle <= moment:
        db.execute("DELETE FROM session WHERE token_hash = ?", (key,))
        return None
    db.execute("UPDATE session SET last_seen = ? WHERE token_hash = ?", (iso(moment), key))
    db.execute("DELETE FROM session WHERE expires_at <= ?", (iso(moment),))
    return {"key": key}


def start_session(db, response):
    """Drop every older session (a new sign-in, password or recovery ends the others) and hand out a new cookie."""
    db.execute("DELETE FROM session")
    token = secrets.token_urlsafe(32)
    moment = now()
    db.execute(
        "INSERT INTO session(token_hash, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?)",
        (hashlib.sha256(token.encode()).hexdigest(), iso(moment), iso(moment), iso(moment + timedelta(hours=MAX_SESSION_HOURS))),
    )
    response.set_cookie(COOKIE, token, httponly=True, samesite="Strict", path="/", secure=bool(current_app.config.get("AUTH_SECURE_COOKIE")))
    return response


# ---------------------------------------------------------------- lockout shared by every way of proving who you are
def locked_seconds(row):
    until = parse(row["locked_until"])
    if until is None:
        return 0
    left = (until - now()).total_seconds()
    return int(left) + 1 if left > 0 else 0


def too_many(row):
    wait = locked_seconds(row)
    body = {"error": "Too many wrong tries. Wait a little, then try again.", "code": "locked", "retryAfter": wait}
    return jsonify(body), 429, {"Retry-After": str(wait)}


def record_failure(db):
    row = account_row(db)
    count = row["failed_count"] + 1
    pause = 0
    if count >= FREE_TRIES:
        pause = PAUSES.get(count, LONGEST_PAUSE)
    until = iso(now() + timedelta(seconds=pause)) if pause else None
    db.execute("UPDATE account SET failed_count = ?, locked_until = ? WHERE id = 1", (count, until))
    note_attempt(db, False)
    audit(db, "login_failed", f"try {count}")
    return pause


def record_success(db):
    db.execute("UPDATE account SET failed_count = 0, locked_until = NULL WHERE id = 1")
    note_attempt(db, True)


def failed_response(db, message="Wrong username or password."):
    """The same answer for a wrong username and a wrong password. The hint (if the owner set one) is shown after a failed try."""
    pause = record_failure(db)
    row = account_row(db)
    body = {"error": message, "code": "wrong_credentials"}
    if not row["must_change"] and row["hint"]:
        body["hint"] = row["hint"]
    if pause:
        body["retryAfter"] = pause
    return jsonify(body), 401


# ---------------------------------------------------------------- rules for new secrets
def password_problem(password, username, factory_ok=False):
    if not isinstance(password, str) or not (MIN_PASSWORD <= len(password) <= MAX_PASSWORD):
        return "weak_password", f"Use {MIN_PASSWORD} to {MAX_PASSWORD} characters for the password."
    low = password.lower()
    if not factory_ok and low == FACTORY_PASSWORD:
        return "weak_password", "Choose a password other than the factory one."
    if low == str(username).lower() or low in WEAK:
        return "weak_password", "That password is too easy to guess."
    if len(set(password)) < 3:
        return "weak_password", "That password is too easy to guess."
    return None


def hint_problem(hint, password, username):
    if hint is None:
        hint = ""
    if not isinstance(hint, str) or len(hint.strip()) > MAX_HINT:
        return "bad_hint", f"The hint can be up to {MAX_HINT} characters."
    h = hint.strip().lower()
    if h and (password.lower() in h or str(username).lower() in h):
        return "bad_hint", "The hint must not contain the password or the username. Anyone can read it."
    return None


def new_recovery_code():
    raw = "".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(16))
    return raw, "-".join(raw[i:i + 4] for i in range(0, 16, 4))


def clean_recovery(text):
    return re.sub(r"[^A-Z0-9]", "", str(text or "").upper())


def json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


def text_of(value, limit):
    return value if isinstance(value, str) and len(value) <= limit else ""


def write_password(db, password, hint, username=None):
    """Store a new password (and hint, and username at setup) and a fresh recovery code. Returns the code to show once."""
    digest, salt, params = hash_secret(password)
    raw, shown = new_recovery_code()
    r_digest, r_salt, _ = hash_secret(raw)
    fields = {
        "pw_hash": digest, "pw_salt": salt, "pw_params": json.dumps(params), "hint": (hint or "").strip(),
        "recovery_hash": r_digest, "recovery_salt": r_salt, "must_change": 0, "failed_count": 0, "locked_until": None,
        "updated_at": iso(now()),
    }
    if username is not None:
        fields["username"] = username
        fields["username_locked"] = 1
    sets = ", ".join(f"{k} = ?" for k in fields)
    db.execute(f"UPDATE account SET {sets} WHERE id = 1", list(fields.values()))  # column names are written above, never from a request
    return shown


# ---------------------------------------------------------------- routes
@auth.get("/me")
def me():
    db = get_app_db()
    row = account_row(db)
    session = current_session()
    if session is None:
        return jsonify(signedIn=False)
    return jsonify(
        signedIn=True, username=row["username"], usernameLocked=bool(row["username_locked"]),
        mustChange=bool(row["must_change"]), idleMinutes=idle_minutes(db),
    )


@auth.post("/login")
def login():
    db = get_app_db()
    row = account_row(db)
    if locked_seconds(row):
        return too_many(row)
    body = json_body()
    username, password = text_of(body.get("username"), 100).strip(), text_of(body.get("password"), 300)
    params = json.loads(row["pw_params"])
    password_ok = check_secret(password, row["pw_hash"], row["pw_salt"], params)  # always computed: same time for a wrong username
    name_ok = hmac.compare_digest(username.casefold().encode(), row["username"].casefold().encode())
    if not (password_ok and name_ok):
        return failed_response(db)
    record_success(db)
    audit(db, "login")
    if params != scrypt_params():  # the cost was raised since this hash was made: store it again
        digest, salt, new_params = hash_secret(password)
        db.execute("UPDATE account SET pw_hash = ?, pw_salt = ?, pw_params = ? WHERE id = 1", (digest, salt, json.dumps(new_params)))
    response = jsonify(signedIn=True, username=row["username"], mustChange=bool(row["must_change"]),
                       usernameLocked=bool(row["username_locked"]), idleMinutes=idle_minutes(db))
    return start_session(db, response)


@auth.post("/logout")
def logout():
    db = get_app_db()
    db.execute("DELETE FROM session WHERE token_hash = ?", (g.session["key"],))
    audit(db, "logout")
    response = jsonify(signedIn=False)
    response.delete_cookie(COOKIE, path="/")
    return response


@auth.post("/setup")
def setup():
    """First-time setup (also after a login reset): new password, a hint, and (once only) the username. Shows the recovery code once."""
    db = get_app_db()
    row = account_row(db)
    if not row["must_change"]:
        return error("already_set_up", "Setup is already done.", 409)
    body = json_body()
    password, hint = text_of(body.get("password"), 300), body.get("hint", "")
    username = None
    if not row["username_locked"]:
        username = text_of(body.get("username"), 100).strip()
        if not USERNAME_RE.match(username):
            return error("bad_username", "Use 3 to 40 letters, numbers, dots, dashes or underscores for the username.", 400)
        if username.casefold() == FACTORY_USERNAME:
            return error("bad_username", "Choose a username other than the factory one.", 400)
        if body.get("usernameAgain") != username:
            return error("username_mismatch", "Type the username twice. It cannot be changed later.", 400)
    effective_name = username if username is not None else row["username"]
    if body.get("passwordAgain") != password:
        return error("password_mismatch", "The two passwords are not the same.", 400)
    problem = password_problem(password, effective_name)
    if problem:
        return error(problem[0], problem[1], 400)
    problem = hint_problem(hint, password, effective_name)
    if problem:
        return error(problem[0], problem[1], 400)
    db.execute("BEGIN IMMEDIATE")
    try:
        code = write_password(db, password, hint, username)
        audit(db, "setup", "username chosen" if username is not None else "password chosen")
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    response = jsonify(signedIn=True, username=effective_name, mustChange=False, usernameLocked=True, recoveryCode=code)
    return start_session(db, response)


@auth.post("/password")
def change_password():
    db = get_app_db()
    row = account_row(db)
    if row["must_change"]:
        return error("setup_required", "Finish the first-time setup first.", 403)
    if locked_seconds(row):
        return too_many(row)
    body = json_body()
    current, password = text_of(body.get("current"), 300), text_of(body.get("password"), 300)
    params = json.loads(row["pw_params"])
    if not check_secret(current, row["pw_hash"], row["pw_salt"], params):
        pause = record_failure(db)
        out = {"error": "The current password is not right.", "code": "wrong_current"}
        if pause:
            out["retryAfter"] = pause
        return jsonify(out), 401
    if body.get("passwordAgain") != password:
        return error("password_mismatch", "The two passwords are not the same.", 400)
    problem = password_problem(password, row["username"]) or hint_problem(body.get("hint", row["hint"]), password, row["username"])
    if problem:
        return error(problem[0], problem[1], 400)
    hint = body["hint"] if "hint" in body else row["hint"]
    db.execute("BEGIN IMMEDIATE")
    try:
        code = write_password(db, password, hint)
        audit(db, "password_changed")
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    response = jsonify(ok=True, recoveryCode=code)  # a new password makes a new recovery code
    return start_session(db, response)


@auth.post("/recover")
def recover():
    """Forgot the password: the recovery code from setup sets a new one."""
    db = get_app_db()
    row = account_row(db)
    if row["must_change"]:
        return error("setup_required", "Sign in with the factory login first.", 403)
    if locked_seconds(row):
        return too_many(row)
    body = json_body()
    code = clean_recovery(text_of(body.get("recoveryCode"), 60))
    password = text_of(body.get("password"), 300)
    params = json.loads(row["pw_params"])
    if len(code) != 16 or not check_secret(code, row["recovery_hash"], row["recovery_salt"], params):
        return failed_response(db, "That recovery code is not right.")
    if body.get("passwordAgain") != password:
        return error("password_mismatch", "The two passwords are not the same.", 400)
    problem = password_problem(password, row["username"]) or hint_problem(body.get("hint", ""), password, row["username"])
    if problem:
        return error(problem[0], problem[1], 400)
    db.execute("BEGIN IMMEDIATE")
    try:
        new_code = write_password(db, password, body.get("hint", row["hint"]))
        audit(db, "recovery_used")
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    response = jsonify(signedIn=True, username=row["username"], recoveryCode=new_code)
    return start_session(db, response)


def school_proof_source(db):
    """The saved school name and School ID, for the reset proof: app.db `school` (A7 fills it); until the old data is moved, the old record store."""
    row = db.execute("SELECT school_name, school_id FROM school WHERE id = 1").fetchone()
    if row and (row["school_name"].strip() or row["school_id"].strip()):
        return row["school_name"].strip(), row["school_id"].strip()
    from .database import get_db
    row = get_db().execute("SELECT data FROM records WHERE store = 'profile' AND id = 'school'").fetchone()
    data = json.loads(row["data"]) if row else {}
    return str(data.get("schoolName", "")).strip(), str(data.get("schoolId", "")).strip()


@auth.post("/reset-login")
def reset_login():
    """Lost the password and the recovery code. This PC only. Proves who you are with the School ID and the school name, keeps all data
    and the username (it never changes), and puts the factory password back so the setup screen runs again."""
    if not is_this_pc():
        return error("this_pc_only", "Do this on the computer where Katuwang is installed.", 403)
    db = get_app_db()
    row = account_row(db)
    if locked_seconds(row):
        return too_many(row)
    body = json_body()
    given_id, given_name = text_of(body.get("schoolId"), 100).strip(), text_of(body.get("schoolName"), 200).strip()
    saved_name, saved_id = school_proof_source(db)
    if not saved_name or not saved_id:
        return error("no_school_profile", "There is no school profile saved yet, so the reset cannot be checked.", 409)
    same = (hmac.compare_digest(given_id.casefold().encode(), saved_id.casefold().encode())
            & hmac.compare_digest(" ".join(given_name.split()).casefold().encode(), " ".join(saved_name.split()).casefold().encode()))
    if not same:
        return failed_response(db, "The School ID and school name do not match what is saved.")
    digest, salt, params = hash_secret(FACTORY_PASSWORD)
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute(
            "UPDATE account SET pw_hash = ?, pw_salt = ?, pw_params = ?, hint = '', recovery_hash = NULL, recovery_salt = NULL, "
            "must_change = 1, username_locked = 1, failed_count = 0, locked_until = NULL, updated_at = ? WHERE id = 1",
            (digest, salt, json.dumps(params), iso(now())),
        )
        db.execute("DELETE FROM session")
        audit(db, "login_reset")
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    return jsonify(ok=True, username=row["username"])
