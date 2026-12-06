"""The parts of the app that do not belong to one school year (plan "accounts", A8c part 2): the settings and the school profile, in app.db.

  GET /api/settings                 every saved setting as {key: value}
  PUT/DELETE /api/settings/<key>    one setting; the keys are a fixed list written below, never taken from request text
  GET/PUT /api/school               the school profile (name, School ID, division, place); the logo is a separate file
  GET/PUT/DELETE /api/school/logo   the logo as an image (PNG or JPEG, up to 1 MB), checked by its first bytes, not by what the caller says

The teacher's name and designation belong to a school year: /api/years/<id>/teacher (A6a). Every route needs a session (the gate in auth.py).
"""

import json
import sqlite3

from flask import Blueprint, Response, jsonify, request

from .appdb import get_app_db
from .auth import error, iso, json_body, now
from .validate import Invalid, need_object, plain_json, text

appdata = Blueprint("appdata", __name__, url_prefix="/api")

SETTING_KEYS = ("lang", "passPct", "mySubjects", "gradeTable", "competencyBank", "reportPaper", "trHead", "printSettings", "lastBackup", "testTemplates", "legalAccepted", "pickerLists")
MAX_SETTING_CHARS = 200_000
# Test templates can carry an imported answer sheet (the page picture, up to 6 million characters on the test itself), so that one
# setting may be larger. Every other setting keeps the small limit.
# Random Picker saved lists (plan "picker", S5): up to 30 lists of 500 items of 60 characters each.
SETTING_LIMITS = {"testTemplates": 30_000_000, "pickerLists": 1_000_000}


def setting_limit(key):
    return SETTING_LIMITS.get(key, MAX_SETTING_CHARS)
MAX_LOGO = 1_048_576
LOGO_TYPES = (("image/png", b"\x89PNG\r\n\x1a\n"), ("image/jpeg", b"\xff\xd8\xff"))


@appdata.errorhandler(Invalid)
def _invalid(e):
    body = {"error": e.message, "code": "invalid"}
    if e.field:
        body["field"] = e.field
    return jsonify(body), 400


@appdata.errorhandler(sqlite3.IntegrityError)
def _refused(e):
    return error("refused", "That change breaks a rule of the data and was not saved.", 409)


# ---------------------------------------------------------------- settings
def setting_key(key):
    if key not in SETTING_KEYS:
        raise Invalid("That setting name is not valid.", "key")
    return key


@appdata.get("/settings")
def get_settings():
    rows = get_app_db().execute("SELECT key, value FROM setting WHERE key IN (%s) ORDER BY key" % ",".join("?" * len(SETTING_KEYS)), SETTING_KEYS)   # placeholders only
    return jsonify({r["key"]: json.loads(r["value"]) for r in rows})


@appdata.put("/settings/<key>")
def put_setting(key):
    setting_key(key)
    body = json_body()
    if "value" not in body:
        raise Invalid("Send the value to keep.", "value")
    plain_json(body["value"], "value")
    try:
        encoded = json.dumps(body["value"], ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise Invalid("That value cannot be kept.", "value")
    if len(encoded) > setting_limit(key):
        raise Invalid("That value is too long to keep.", "value")
    get_app_db().execute("INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, encoded))
    return jsonify({"key": key, "value": body["value"]})


@appdata.delete("/settings/<key>")
def delete_setting(key):
    setting_key(key)
    get_app_db().execute("DELETE FROM setting WHERE key = ?", (key,))
    return "", 204


# ---------------------------------------------------------------- the school
FIELDS = (  # JSON name, column, longest
    ("schoolName", "school_name", 200), ("schoolId", "school_id", 40), ("division", "division", 120),
    ("district", "district", 120), ("schoolHead", "school_head", 120),
    ("schoolHeadDesignation", "school_head_designation", 120),
    ("region", "region", 120), ("regionCode", "region_code", 20), ("province", "province", 120), ("provinceCode", "province_code", 20),
    ("city", "city", 120), ("cityCode", "city_code", 20), ("barangay", "barangay", 120), ("street", "street", 200),
)


def school_dict(row):
    if row is None:
        return {**{name: "" for name, _, _ in FIELDS}, "hasLogo": False, "logoType": "", "updated": ""}
    return {**{name: row[col] for name, col, _ in FIELDS}, "hasLogo": row["logo"] is not None, "logoType": row["logo_type"] or "", "updated": row["updated_at"]}


def read_school(db):
    return db.execute("SELECT * FROM school WHERE id = 1").fetchone()


@appdata.get("/school")
def get_school():
    return jsonify(school_dict(read_school(get_app_db())))


@appdata.put("/school")
def put_school():
    body = need_object(request.get_json(silent=True), "The school")
    values = {col: text(body.get(name), name, high, label=name) for name, col, high in FIELDS}
    sid = values["school_id"]
    if sid and not any(ch.isdigit() for ch in sid):
        raise Invalid("The School ID must contain a number.", "schoolId")
    cols = list(values)   # fixed names from FIELDS above, never from the request
    db = get_app_db()
    db.execute(f"INSERT INTO school(id, {', '.join(cols)}, updated_at) VALUES (1, {', '.join('?' * len(cols))}, ?) "
               f"ON CONFLICT(id) DO UPDATE SET {', '.join(c + ' = excluded.' + c for c in cols)}, updated_at = excluded.updated_at",
               (*values.values(), iso(now())))
    return jsonify(school_dict(read_school(db)))


def sniff(data):
    for mime, magic in LOGO_TYPES:
        if data.startswith(magic):
            return mime
    return None


@appdata.get("/school/logo")
def get_logo():
    row = read_school(get_app_db())
    if row is None or row["logo"] is None:
        return error("not_found", "There is no logo.", 404)
    return Response(bytes(row["logo"]), mimetype=row["logo_type"], headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@appdata.put("/school/logo")
def put_logo():
    data = request.get_data(cache=False)
    if not data:
        raise Invalid("Send the picture.", "logo")
    if len(data) > MAX_LOGO:
        raise Invalid("The logo is too big (most 1 MB).", "logo")
    mime = sniff(data)
    if mime is None:
        raise Invalid("The logo must be a PNG or JPEG picture.", "logo")
    db = get_app_db()
    db.execute("INSERT INTO school(id, logo, logo_type, updated_at) VALUES (1, ?, ?, ?) "
               "ON CONFLICT(id) DO UPDATE SET logo = excluded.logo, logo_type = excluded.logo_type, updated_at = excluded.updated_at", (data, mime, iso(now())))
    return jsonify(school_dict(read_school(db)))


@appdata.delete("/school/logo")
def delete_logo():
    get_app_db().execute("UPDATE school SET logo = NULL, logo_type = NULL, updated_at = ? WHERE id = 1", (iso(now()),))
    return "", 204
