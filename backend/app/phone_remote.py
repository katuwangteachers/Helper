"""Random Picker remote (picker S22): the phone becomes a remote control for the picker page on this PC.

Same phone link, same token, same rules as the photo upload (phone.py). Nothing is saved: all of it lives in memory and is gone when the
phone is let go (Disconnect, Leave, the 2-hour idle timer) or the program closes.

Two sides, two directions
- This PC (the picker page, signed in, 127.0.0.1 only):
    POST /api/phone/remote/publish   the page posts what the phone may see (counts, button states, style names). About every 1.5 s.
    GET  /api/phone/remote/commands  the page reads and CLEARS the taps the phone sent (the same 1.5 s poll).
- The phone (token only):
    GET  /api/phone/remote/state     what the page last published, and whether it is fresh.
    POST /api/phone/remote/command   one tap: a command from the fixed list below.

What the phone may do is only the fixed list in COMMANDS. Numbers are clamped, words must be on a short list, style ids must be in the list
the page itself published. A tap carries no item text. The phone sees counts and style names, never item text; the one exception is the
last result, and only when the page publishes `showResult: true` (the teacher switched "Show the result on my phone" on for a saved or quick
list; the page never does it for a class list).

Idle timer: a remote tap counts like a photo (it keeps the phone connected); reading the state does not, so a phone that is only watching
is still let go after 2 hours.
"""

import json
import re

from flask import Blueprint, jsonify, request

from .phone import link, phone_only, this_pc_only

remote = Blueprint("phone_remote", __name__)

MAX_BODY = 16 * 1024  # bytes the page may publish or the phone may send
FRESH_SECONDS = 5  # a published state older than this is "stale": the picker page is not open (or is hidden); taps are refused
COMMAND_SECONDS = 10  # a tap the page has not taken within this long is dropped (a late tap must not fire by surprise)
MAX_QUEUE = 20  # taps waiting for the page
MAX_ITEMS = 500  # same as the list limit in the picker

SCREENS = ("pick", "groups")
SPEEDS = ("slow", "normal", "fast")
GROUP_MODES = ("size", "number")
ID = re.compile(r"[A-Za-z0-9_-]{1,30}")

# command -> what its value must be ("" = no value)
COMMANDS = {
    "pick": "",
    "putBack": "",
    "startOver": "",
    "preview": "",
    "deal": "",
    "clearGroups": "",
    "toggleRepeats": "",
    "setScreen": "screen",
    "setSpeed": "speed",
    "setSkin": "skin",
    "setGroupSkin": "gskin",
    "setGroupMode": "gmode",
    "setGroupN": "number",
}

FLAGS = ("canPick", "canPutBack", "canStartOver", "canPreview", "canDeal", "canClear", "playing", "repeats", "hasGroups", "showResult")
COUNTS = ("total", "active", "left", "groupN", "groupCount")


def whole(value, low, high):
    """An int from low to high; anything else (text, bool, float, None) gives None."""
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return max(low, min(high, value))


def short(value, limit):
    return value.strip()[:limit] if isinstance(value, str) else ""


def clean_styles(value):
    out = []
    for entry in value[:100] if isinstance(value, list) else []:  # look at 100 entries at most, keep 20 good ones
        if isinstance(entry, dict) and isinstance(entry.get("id"), str) and ID.fullmatch(entry["id"]):
            out.append({"id": entry["id"], "name": short(entry.get("name"), 30) or entry["id"]})
    return out[:20]


def clean_state(body):
    """What the page published, cut down to the fields the phone may see. -> dict, or None when it is not a picker state."""
    if not isinstance(body, dict) or body.get("screen") not in SCREENS:
        return None
    state = {"screen": body["screen"]}
    for key in FLAGS:
        state[key] = body.get(key) is True
    for key in COUNTS:
        state[key] = whole(body.get(key), 0, MAX_ITEMS) or 0
    state["speed"] = body.get("speed") if body.get("speed") in SPEEDS else "normal"
    state["gmode"] = body.get("gmode") if body.get("gmode") in GROUP_MODES else "size"
    state["skins"] = clean_styles(body.get("skins"))
    state["gskins"] = clean_styles(body.get("gskins"))
    for key, listed in (("skin", "skins"), ("gskin", "gskins")):
        value = body.get(key)
        state[key] = value if isinstance(value, str) and any(s["id"] == value for s in state[listed]) else ""
    state["groupWord"] = short(body.get("groupWord"), 20)
    state["summary"] = short(body.get("summary"), 60)  # "4 groups of 5": counts only
    state["result"] = short(body.get("result"), 60) if state["showResult"] else ""
    return state


def clean_command(body, state):
    """-> ({cmd, value}, None) or (None, (status, reason))."""
    if not isinstance(body, dict) or body.get("cmd") not in COMMANDS:
        return None, (400, "bad command")
    cmd, kind, value = body["cmd"], COMMANDS[body["cmd"]], body.get("value")
    if kind == "":
        return {"cmd": cmd, "value": None}, None
    if kind == "number":
        number = whole(value, 1, MAX_ITEMS)
        return ({"cmd": cmd, "value": number}, None) if number is not None else (None, (400, "bad value"))
    allowed = {
        "screen": SCREENS, "speed": SPEEDS, "gmode": GROUP_MODES,
        "skin": [s["id"] for s in state["skins"]], "gskin": [s["id"] for s in state["gskins"]],
    }[kind]
    if not isinstance(value, str) or value not in allowed:
        return None, (400, "bad value")
    return {"cmd": cmd, "value": value}, None


def read_json():
    """-> (dict or None, too_big)."""
    if (request.content_length or 0) > MAX_BODY:
        return None, True
    data = request.get_data()
    if len(data) > MAX_BODY:
        return None, True
    try:
        return json.loads(data.decode("utf-8")) if data else {}, False
    except (ValueError, UnicodeDecodeError):
        return None, False


def fresh_state(pl):
    """The published state if it is recent (call with the lock held)."""
    box = pl.remote
    if box["state"] is not None and pl.clock() - box["at"] < FRESH_SECONDS:
        return box["state"]
    return None


# ---------------------------------------------------------------- this PC only
@remote.post("/api/phone/remote/publish")
@this_pc_only
def publish():
    body, too_big = read_json()
    if too_big:
        return jsonify(error="too big"), 413
    state = clean_state(body)
    if state is None:
        return jsonify(error="not a picker state"), 400
    pl = link()
    with pl.lock:
        pl.expire()
        if not pl.session:  # no phone: nothing is kept
            return jsonify(connected=False)
        pl.remote["state"], pl.remote["at"] = state, pl.clock()
        return jsonify(connected=True, waiting=len(pl.remote["commands"]))


@remote.get("/api/phone/remote/commands")
@this_pc_only
def take_commands():
    pl = link()
    with pl.lock:
        pl.expire()
        now = pl.clock()
        taps = [c for c in pl.remote["commands"] if now - c["at"] < COMMAND_SECONDS]
        pl.remote["commands"] = []
        return jsonify(connected=bool(pl.session), commands=[{"id": c["id"], "cmd": c["cmd"], "value": c["value"]} for c in taps])


# ---------------------------------------------------------------- the phone
@remote.get("/api/phone/remote/state")
@phone_only
def get_state():
    pl = link()
    with pl.lock:
        state = fresh_state(pl)
        return jsonify(fresh=state is not None, state=state, lang=pl.lang)


@remote.post("/api/phone/remote/command")
@phone_only
def send_command():
    body, too_big = read_json()
    if too_big:
        return jsonify(error="too big"), 413
    pl = link()
    with pl.lock:
        pl.expire()
        if not pl.session:
            return jsonify(error="not connected"), 401
        state = fresh_state(pl)
        if state is None:
            return jsonify(error="picker not open"), 409  # the page is not open: a tap would only wait and then fire late
        tap, problem = clean_command(body, state)
        if problem:
            return jsonify(error=problem[1]), problem[0]
        queue = pl.remote["commands"]
        now = pl.clock()
        queue[:] = [c for c in queue if now - c["at"] < COMMAND_SECONDS]
        if len(queue) >= MAX_QUEUE:
            return jsonify(error="computer is behind"), 429
        pl.remote["seq"] += 1
        tap.update(id=pl.remote["seq"], at=now)
        queue.append(tap)
        pl.session["last_photo"] = now  # a tap keeps the phone connected, like a photo
        return jsonify(id=tap["id"])
