"""Phone connect (s33): one phone takes the pictures, this PC checks them.

How it works
- The PC window (127.0.0.1) asks for a one-time ticket (QR text) and a 6-digit code. Both last 60 s and work once.
- The phone opens /phone, swaps the ticket or the code for a token, and may then only upload pictures.
- Pictures wait in a temp folder next to the database until the PC takes them (then they are deleted).
- Only ONE phone at a time (s33 decision 6). Nothing goes back to the phone but its language and a "still connected" answer ... and, since picker S22, the Random Picker remote state (phone_remote.py: counts and style names, never item text unless the teacher turned that on for the list).
- Routes marked "this PC only" answer only requests that come from 127.0.0.1 / ::1, even when the LAN guard is switched off.
"""

import hmac
import os
import re
import secrets
import shutil
import sys
import threading
import time
from functools import wraps
from pathlib import Path

from flask import Blueprint, Response, abort, current_app, jsonify, request, send_from_directory

phone = Blueprint("phone", __name__)

TICKET_SECONDS = 60
IDLE_SECONDS = 2 * 60 * 60  # the phone is let go after 2 hours without a photo
MAX_PHOTO_BYTES = 15 * 1024 * 1024
MAX_WAITING = 300  # pictures the PC has not taken yet
WRONG_LIMIT = 5  # wrong codes from one device ...
WRONG_PAUSE = 30  # ... then this many seconds of waiting
LANGS = ("en", "fil")
LOCAL_ADDRESSES = ("127.0.0.1", "::1", "::ffff:127.0.0.1")
PHONE_API = ("/api/phone/join", "/api/phone/me", "/api/phone/photo", "/api/phone/leave", "/api/phone/remote/state", "/api/phone/remote/command")  # what other devices may call (while the link is on)
TOKEN_API = ("/api/phone/me", "/api/phone/photo", "/api/phone/leave", "/api/phone/remote/state", "/api/phone/remote/command")  # these need a valid token anyway, so with the link off they answer 401 (the phone then says "connection lost")

JPEG = b"\xff\xd8\xff"
PNG = b"\x89PNG\r\n\x1a\n"


def phone_page_dir():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "phone_page"
    return Path(__file__).resolve().parent / "phone_page"


def clean_lang(value):
    return value if value in LANGS else "en"


def is_this_pc():
    return request.remote_addr in LOCAL_ADDRESSES


def may_other_devices_use(path):
    """The only addresses a phone (any device that is not this PC) may open."""
    return path == "/phone" or path.startswith("/phone/") or path in PHONE_API


class PhoneLink:
    """All state of the one phone link. Kept in memory; the pictures live in `folder`."""

    def __init__(self, folder, clock=time.monotonic):
        self.folder = Path(folder)
        self.clock = clock
        self.lock = threading.Lock()
        self.lang = "en"
        self.ticket = None  # { code, pin, expires }
        self.session = None  # { token, last_photo }
        self.photos = []  # [{ id, file, size }] in the order they arrived
        self.keys = {}  # photo key sent by the phone -> id (a retry never makes a second copy)
        self.received = 0
        self.wrong = {}  # device address -> [count, blocked_until]
        self.remote = {"state": None, "at": 0.0, "commands": [], "seq": 0}  # picker remote (phone_remote.py); memory only
        self.reset_folder()

    def reset_folder(self):
        shutil.rmtree(self.folder, ignore_errors=True)
        self.folder.mkdir(parents=True, exist_ok=True)
        self.photos, self.keys = [], {}

    # -- helpers (call with the lock held) --
    def clear_remote(self):
        self.remote = {"state": None, "at": 0.0, "commands": [], "seq": 0}

    def expire(self):
        now = self.clock()
        if self.ticket and now >= self.ticket["expires"]:
            self.ticket = None
        if self.session and now - self.session["last_photo"] >= IDLE_SECONDS:
            self.session = None
            self.clear_remote()

    def make_ticket(self):
        self.ticket = {
            "code": secrets.token_urlsafe(16),
            "pin": f"{secrets.randbelow(1_000_000):06d}",
            "expires": self.clock() + TICKET_SECONDS,
        }
        return self.ticket

    def join(self, who, ticket, pin):
        """-> (token, None) or (None, (status, reason))."""
        now = self.clock()
        bad = self.wrong.get(who)
        if bad and now < bad[1]:
            return None, (429, "wait")
        if self.session:
            return None, (409, "taken")
        t = self.ticket
        good = bool(t) and (
            (isinstance(ticket, str) and hmac.compare_digest(ticket.encode(), t["code"].encode()))
            or (isinstance(pin, str) and hmac.compare_digest(pin.strip().encode(), t["pin"].encode()))
        )
        if not good:
            count = (bad[0] if bad and now >= bad[1] else 0) + 1
            self.wrong[who] = [count, now + WRONG_PAUSE if count >= WRONG_LIMIT else 0]
            if count >= WRONG_LIMIT:
                self.wrong[who][0] = 0
            return None, (400, "bad")
        self.wrong.pop(who, None)
        self.ticket = None  # one use
        self.session = {"token": secrets.token_urlsafe(24), "last_photo": now}  # "last_photo" is the last activity: a photo or a remote tap
        self.clear_remote()
        return self.session["token"], None

    def has(self, token):
        return bool(self.session) and bool(token) and hmac.compare_digest(token.encode(), self.session["token"].encode())

    def drop_photo(self, photo):
        try:
            (self.folder / photo["file"]).unlink()
        except OSError:
            pass
        self.photos = [p for p in self.photos if p["id"] != photo["id"]]
        self.keys = {k: v for k, v in self.keys.items() if v != photo["id"]}


def link():
    return current_app.extensions["phone_link"]


def link_is_on():
    """The phone link is ON only while the teacher has opened it: a ticket (QR/code, 60 s) is waiting or a phone is connected (comply F2).
    Otherwise every other device gets the same \"Open this on the computer\" answer, even for the phone page."""
    pl = link()
    with pl.lock:
        pl.expire()
        return bool(pl.ticket or pl.session)


def this_pc_only(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not is_this_pc():
            return jsonify(error="Open this on the computer."), 403
        return view(*args, **kwargs)

    return wrapped


def phone_only(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        text = request.headers.get("Authorization", "")
        token = text[7:] if text.startswith("Bearer ") else ""
        pl = link()
        with pl.lock:
            pl.expire()
            if not pl.has(token):
                return jsonify(error="not connected"), 401
        return view(*args, **kwargs)

    return wrapped


def init_phone(app):
    folder = app.config.get("PHONE_INBOX") or Path(app.config["DATABASE"]).parent / "phone-inbox"
    app.extensions["phone_link"] = PhoneLink(folder, app.config.get("PHONE_CLOCK") or time.monotonic)
    app.register_blueprint(phone)
    from .phone_remote import remote  # picker S22: the two-way remote channel on the same link
    app.register_blueprint(remote)

    @app.before_request
    def only_this_pc_may_open_the_app():
        """Other devices on the Wi-Fi may only use the phone page, and only while the phone link is on (a ticket is waiting or a phone is
        connected; comply F2). Set KATUWANG_LAN_APP=1 to bring back the old open behaviour."""
        if is_this_pc() or os.environ.get("KATUWANG_LAN_APP") == "1":
            return None
        if request.path in TOKEN_API or (may_other_devices_use(request.path) and link_is_on()):
            return None
        if request.path.startswith("/api/"):
            return jsonify(error="Open this on the computer."), 403
        body = (
            "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            "<title>Katuwang</title><body style='font:18px system-ui;margin:12vh 8vw;line-height:1.5'>"
            "<h2>Open this on the computer</h2><p>Buksan ito sa computer.</p>"
            "<p>To send answer sheet photos from this phone, scan the QR code in Katuwang &gt; Check &gt; Connect a phone. The link is off until you open it there, and it turns off again when you disconnect.</p>"
        )
        return Response(body, status=403, mimetype="text/html")


# ---------------------------------------------------------------- this PC only
@phone.post("/api/phone/ticket")
@this_pc_only
def make_ticket():
    body = request.get_json(silent=True) or {}
    pl = link()
    with pl.lock:
        pl.expire()
        if pl.session:
            return jsonify(error="A phone is already connected."), 409
        if "lang" in body:
            pl.lang = clean_lang(body.get("lang"))
        t = pl.make_ticket()
        return jsonify(ticket=t["code"], pin=t["pin"], expiresIn=TICKET_SECONDS)


@phone.get("/api/phone/status")
@this_pc_only
def status():
    pl = link()
    with pl.lock:
        pl.expire()
        return jsonify(connected=bool(pl.session), waiting=len(pl.photos), received=pl.received, lang=pl.lang)


@phone.post("/api/phone/lang")
@this_pc_only
def set_lang():
    pl = link()
    with pl.lock:
        pl.lang = clean_lang((request.get_json(silent=True) or {}).get("lang"))
        return jsonify(lang=pl.lang)


@phone.get("/api/phone/inbox")
@this_pc_only
def inbox():
    pl = link()
    with pl.lock:
        return jsonify([{"id": p["id"], "size": p["size"]} for p in pl.photos])


def find_photo(pl, photo_id):
    return next((p for p in pl.photos if p["id"] == photo_id), None)


@phone.get("/api/phone/photo/<photo_id>")
@this_pc_only
def take_photo(photo_id):
    pl = link()
    with pl.lock:
        photo = find_photo(pl, photo_id)
        if not photo:
            abort(404)
        data = (pl.folder / photo["file"]).read_bytes()
    return Response(data, mimetype="image/png" if data.startswith(PNG) else "image/jpeg")


@phone.delete("/api/phone/photo/<photo_id>")
@this_pc_only
def remove_photo(photo_id):
    pl = link()
    with pl.lock:
        photo = find_photo(pl, photo_id)
        if photo:
            pl.drop_photo(photo)
    return "", 204


@phone.post("/api/phone/disconnect")
@this_pc_only
def disconnect():
    pl = link()
    with pl.lock:
        pl.session = None
        pl.ticket = None
        pl.clear_remote()
    return "", 204


# ---------------------------------------------------------------- the phone
@phone.post("/api/phone/join")
def join():
    body = request.get_json(silent=True) or {}
    pl = link()
    with pl.lock:
        pl.expire()
        token, problem = pl.join(request.remote_addr, body.get("ticket"), body.get("pin"))
        lang = pl.lang
    if problem:
        return jsonify(error=problem[1]), problem[0]
    return jsonify(token=token, lang=lang)


@phone.get("/api/phone/me")
@phone_only
def me():
    pl = link()
    with pl.lock:
        return jsonify(connected=True, lang=pl.lang)


@phone.post("/api/phone/photo")
@phone_only
def receive_photo():
    pl = link()
    if (request.content_length or 0) > MAX_PHOTO_BYTES:
        return jsonify(error="too big"), 413
    data = request.stream.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        return jsonify(error="too big"), 413
    kind = "jpg" if data.startswith(JPEG) else "png" if data.startswith(PNG) else ""
    if not kind:
        return jsonify(error="not a picture"), 415
    key = request.headers.get("X-Photo-Key", "")
    key = key if re.fullmatch(r"[A-Za-z0-9_-]{6,64}", key) else ""
    with pl.lock:
        pl.expire()
        if not pl.session:
            return jsonify(error="not connected"), 401
        if key and key in pl.keys:  # the phone sent it again after a bad connection
            return jsonify(id=pl.keys[key], again=True)
        if len(pl.photos) >= MAX_WAITING:
            return jsonify(error="laptop is behind"), 429
        pl.received += 1
        photo_id = f"p{pl.received}{secrets.token_hex(3)}"
        name = f"{photo_id}.{kind}"
        (pl.folder / name).write_bytes(data)
        pl.photos.append({"id": photo_id, "file": name, "size": len(data)})
        if key:
            pl.keys[key] = photo_id
        pl.session["last_photo"] = pl.clock()
        return jsonify(id=photo_id)


@phone.post("/api/phone/leave")
@phone_only
def leave():
    pl = link()
    with pl.lock:
        pl.session = None
        pl.clear_remote()
    return "", 204


# ---------------------------------------------------------------- the phone page (plain files, no build step)
def page_response(name):
    response = send_from_directory(phone_page_dir(), name)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@phone.get("/phone", strict_slashes=False)
def phone_page():
    return page_response("phone.html")


@phone.get("/phone/<path:name>")
def phone_file(name):
    if name not in ("phone.js", "phone.css"):
        abort(404)
    return page_response(name)
