"""The records API of one school year (plan "accounts", A6a): teacher, classes, learners, tests and the "last used" choices.

Every route is /api/years/<year id>/... and works on THAT year's file only. Reading an archived year works; writing to one is refused
by `open_year` (409 read_only). Every request is checked by validate.py before any SQL runs; the SQL is written in this file and uses
only `?` placeholders, so request text is never part of a statement. A write is one transaction: it all happens or none of it does.

Scores, class records, descriptive records and scans follow in A6b. The old generic /api/db routes are gone (A8c part 3).
"""

import json
import secrets
import sqlite3
from contextlib import contextmanager

from flask import Blueprint, jsonify, request

from .auth import error, iso, json_body, now
from .license_state import limit_response, locked_class_ids
from .validate import (
    Invalid, casefolded, need_list, need_object, number, one_of, plain_json, record_id, text, whole,
)
from .years import GRADES, YearError, open_year

records = Blueprint("records", __name__, url_prefix="/api/years/<int:year_id>")

MAX_LEARNERS_PER_CLASS = 200
MAX_UPLOAD_LEARNERS = 500
MAX_TESTS_PER_YEAR = 2000
MAX_ITEMS = 100
MAX_SHEET_CHARS = 6_000_000   # an imported answer sheet: the page picture (PNG data URL) and its bubbles
SHEET_PREFIX = "sheet_"       # an imported sheet is kept as one row of `scan` with this id prefix (no schema change)
SET_LETTERS = ["A", "B", "C", "D"]
LEVELS = ["", "Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating"]
PREF_KEY_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")


class NotFound(Exception):
    def __init__(self, what):
        super().__init__(what)
        self.what = what


class Conflict(Exception):
    def __init__(self, message, field=""):
        super().__init__(message)
        self.message, self.field = message, field


# ---------------------------------------------------------------- errors, never SQL or paths
@records.errorhandler(Invalid)
def _invalid(e):
    body = {"error": e.message, "code": "invalid"}
    if e.field:
        body["field"] = e.field
    return jsonify(body), 400


@records.errorhandler(NotFound)
def _not_found(e):
    return error("not_found", f"That {e.what} does not exist.", 404)


@records.errorhandler(Conflict)
def _conflict(e):
    body = {"error": e.message, "code": "conflict"}
    if e.field:
        body["field"] = e.field
    return jsonify(body), 409


@records.errorhandler(YearError)
def _year_error(e):
    return error(e.code, e.message, e.status)


@records.errorhandler(sqlite3.IntegrityError)
def _refused(e):
    # Messages written by our own triggers are readable; CHECK and UNIQUE messages contain SQL text and are not shown.
    if getattr(e, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_TRIGGER":
        return error("refused", str(e), 409)
    return error("refused", "That change breaks a rule of the data and was not saved.", 409)


# ---------------------------------------------------------------- helpers
@contextmanager
def reading(year_id):
    with open_year(year_id, write=False) as db:
        yield db


@contextmanager
def writing(year_id):
    with open_year(year_id, write=True) as db:
        db.execute("BEGIN IMMEDIATE")
        try:
            yield db
            db.execute("COMMIT")
        except BaseException:
            try:
                db.execute("ROLLBACK")
            except sqlite3.Error:
                pass
            raise


def new_id(prefix):
    return f"{prefix}_{secrets.token_hex(8)}"


def given_id(body, prefix, db, table):
    """The id for a new row: the one the screen made (checked), or a new one. An id that exists is a conflict, not an overwrite."""
    wanted = body.get("id")
    if wanted in (None, ""):
        return new_id(prefix)
    wanted = record_id(wanted)
    if db.execute(f"SELECT 1 FROM {table} WHERE id = ?", (wanted,)).fetchone():   # `table` is one of our own names, never request text
        raise Conflict("That id is already used.", "id")
    return wanted


def exists(db, table, row_id, what):
    row = db.execute(f"SELECT * FROM {table} WHERE id = ?", (row_id,)).fetchone()
    if row is None:
        raise NotFound(what)
    return row


def body_of():
    return need_object(request.get_json(silent=True), "The request")


# ---------------------------------------------------------------- teacher
def teacher_dict(row):
    return {"teacherName": row["teacher_name"], "designation": row["designation"]}


@records.get("/teacher")
def get_teacher(year_id):
    with reading(year_id) as db:
        return jsonify(teacher_dict(db.execute("SELECT * FROM teacher WHERE id = 1").fetchone()))


@records.put("/teacher")
def put_teacher(year_id):
    body = body_of()
    name = text(body.get("teacherName"), "teacherName", 120, label="Teacher name")
    designation = text(body.get("designation"), "designation", 120, label="Designation")
    with writing(year_id) as db:
        db.execute("UPDATE teacher SET teacher_name = ?, designation = ? WHERE id = 1", (name, designation))
        return jsonify(teacher_dict(db.execute("SELECT * FROM teacher WHERE id = 1").fetchone()))


# ---------------------------------------------------------------- classes
def class_dict(row, learners=None, locked=False):
    out = {"id": row["id"], "grade": row["grade"], "section": row["section"], "adviser": row["adviser"], "locked": locked}
    if learners is not None:
        out["learnerCount"] = learners
    return out


def clean_class(body, db, own_id=None):
    grade = one_of(body.get("grade"), "grade", GRADES, "Grade level")
    section = text(body.get("section"), "section", 60, required=True, label="Section")
    adviser = text(body.get("adviser"), "adviser", 120, label="Adviser")
    key = casefolded(section)
    for other in db.execute("SELECT id, section FROM class WHERE grade = ?", (grade,)):   # casefold, not just ASCII case (the file's own rule is ASCII only)
        if other["id"] != own_id and casefolded(other["section"]) == key:
            raise Conflict("This class already exists.", "section")
    return grade, section, adviser


@records.get("/classes")
def list_classes(year_id):
    with reading(year_id) as db:
        rows = db.execute("SELECT c.*, (SELECT count(*) FROM learner l WHERE l.class_id = c.id) AS n FROM class c").fetchall()
        order = {g: i for i, g in enumerate(GRADES)}
        rows.sort(key=lambda r: (order[r["grade"]], casefolded(r["section"])))
        locked = locked_class_ids(db)  # Free: classes after the first 2 are read-only (T2b)
        return jsonify([class_dict(r, r["n"], r["id"] in locked) for r in rows])


@records.post("/classes")
def add_class(year_id):
    body = body_of()
    with writing(year_id) as db:
        grade, section, adviser = clean_class(body, db)
        blocked = limit_response("classes", db.execute("SELECT count(*) FROM class").fetchone()[0])  # Free: 2 classes in a school year (T2)
        if blocked:
            return blocked
        row_id = given_id(body, "cls", db, "class")
        db.execute("INSERT INTO class(id, grade, section, adviser) VALUES (?, ?, ?, ?)", (row_id, grade, section, adviser))
        return jsonify(class_dict(exists(db, "class", row_id, "class"), 0)), 201


@records.put("/classes/<class_id>")
def edit_class(year_id, class_id):
    body = body_of()
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        grade, section, adviser = clean_class(body, db, class_id)
        db.execute("UPDATE class SET grade = ?, section = ?, adviser = ? WHERE id = ?", (grade, section, adviser, class_id))
        return jsonify(class_dict(exists(db, "class", class_id, "class")))


@records.delete("/classes/<class_id>")
def remove_class(year_id, class_id):
    """Takes the learners, tests, scores, scans and records of the class with it (foreign keys, one transaction)."""
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        db.execute("DELETE FROM class WHERE id = ?", (class_id,))
    return "", 204


# ---------------------------------------------------------------- learners
def learner_dict(row):
    return {"id": row["id"], "classId": row["class_id"], "lastName": row["last_name"], "firstName": row["first_name"],
            "middleName": row["middle_name"], "lrn": row["lrn"], "sex": row["sex"], "ethnicity": row["ethnicity"]}


def clean_learner(item, field):
    item = need_object(item, "A learner")
    prefix = field + "." if field else ""
    lrn = item.get("lrn", "")
    if lrn is None:
        lrn = ""
    if not isinstance(lrn, str) or (lrn != "" and not (len(lrn) == 12 and lrn.isascii() and lrn.isdigit())):
        raise Invalid("The LRN must be 12 digits, or empty.", prefix + "lrn")
    sex = item.get("sex", "")
    ethnicity = text(item.get("ethnicity"), prefix + "ethnicity", 60, label="Ethnicity")
    if ethnicity.upper() in ("NIP", "NON-IP"):   # an older screen: Non-IP is simply no ethnicity
        ethnicity = ""
    return {
        "last": text(item.get("lastName"), prefix + "lastName", 100, required=True, label="Last name"),
        "first": text(item.get("firstName"), prefix + "firstName", 100, required=True, label="First name"),
        "middle": text(item.get("middleName"), prefix + "middleName", 100, label="Middle name"),
        "lrn": lrn,
        "sex": one_of("" if sex is None else sex, prefix + "sex", ("", "M", "F"), "Sex"),
        "ethnicity": ethnicity,
    }


def check_lrn_free(db, class_id, lrn, own_id, field):
    if lrn and db.execute("SELECT 1 FROM learner WHERE class_id = ? AND lrn = ? AND id IS NOT ?", (class_id, lrn, own_id)).fetchone():
        raise Conflict("Another learner in this class has this LRN.", field)


@records.get("/classes/<class_id>/learners")
def list_learners(year_id, class_id):
    with reading(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        rows = db.execute("SELECT * FROM learner WHERE class_id = ?", (class_id,)).fetchall()
        rows.sort(key=lambda r: (casefolded(r["last_name"]), casefolded(r["first_name"]), casefolded(r["middle_name"])))
        return jsonify([learner_dict(r) for r in rows])


@records.post("/classes/<class_id>/learners")
def add_learners(year_id, class_id):
    """One learner (the object itself) or many ({"learners": [...]}) in one go: all are saved or none. Returns the saved learners."""
    body = body_of()
    many = "learners" in body
    items = need_list(body["learners"], "learners", MAX_UPLOAD_LEARNERS) if many else [body]
    if many and not items:
        raise Invalid("There are no learners to add.", "learners")
    clean = [clean_learner(item, f"learners.{i}" if many else "") for i, item in enumerate(items)]
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        if db.execute("SELECT count(*) FROM learner WHERE class_id = ?", (class_id,)).fetchone()[0] + len(clean) > MAX_LEARNERS_PER_CLASS:
            raise Conflict(f"A class can have at most {MAX_LEARNERS_PER_CLASS} learners.")
        seen, saved = set(), []
        for i, (item, c) in enumerate(zip(items, clean)):
            field = f"learners.{i}.lrn" if many else "lrn"
            if c["lrn"] and c["lrn"] in seen:
                raise Conflict("This LRN is written twice in the list.", field)
            seen.add(c["lrn"])
            check_lrn_free(db, class_id, c["lrn"], None, field)
            row_id = given_id(item, "lrn", db, "learner")
            db.execute("INSERT INTO learner(id, class_id, last_name, first_name, middle_name, lrn, sex, ethnicity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                       (row_id, class_id, c["last"], c["first"], c["middle"], c["lrn"], c["sex"], c["ethnicity"]))
            saved.append(learner_dict(exists(db, "learner", row_id, "learner")))
        return jsonify({"learners": saved} if many else saved[0]), 201


@records.put("/learners/<learner_id>")
def edit_learner(year_id, learner_id):
    body = body_of()
    c = clean_learner(body, "")
    with writing(year_id) as db:
        row = exists(db, "learner", record_id(learner_id), "learner")
        check_lrn_free(db, row["class_id"], c["lrn"], learner_id, "lrn")
        db.execute("UPDATE learner SET last_name = ?, first_name = ?, middle_name = ?, lrn = ?, sex = ?, ethnicity = ? WHERE id = ?",
                   (c["last"], c["first"], c["middle"], c["lrn"], c["sex"], c["ethnicity"], learner_id))
        return jsonify(learner_dict(exists(db, "learner", learner_id, "learner")))


@records.delete("/learners/<learner_id>")
def remove_learner(year_id, learner_id):
    with writing(year_id) as db:
        exists(db, "learner", record_id(learner_id), "learner")
        db.execute("DELETE FROM learner WHERE id = ?", (learner_id,))
    return "", 204


# ---------------------------------------------------------------- tests
# A test is saved and read as ONE object: {id, classId, title, subject, term, tos, sets, updated,
#   parts: [{id, type, count, points, choices, tagStyle, poolSize, useOnce}],
#   key: [{item, answer, special}],                       (Set A; special is "void", "bonus" or null)
#   setOrders: {"B": {"<part id>": [permutation of 0..count-1]}},
#   competencies: [{id, name, code, level, items}]}
# Saving replaces the parts, key, shuffles and competencies of that test in one transaction. Scores are not touched.
KEEP = object()   # "the request did not mention the answer sheet"


def clean_part(p, i):
    f = f"parts.{i}."
    p = need_object(p, "A part")
    out = {
        "id": record_id(p.get("id"), f + "id") if p.get("id") not in (None, "") else new_id("p"),
        "type": one_of(p.get("type"), f + "type", ("mc", "tf", "pool"), "Part type"),
        "count": whole(p.get("count"), f + "count", 1, MAX_ITEMS, "Number of items"),
        "points": number(p.get("points"), f + "points", 0, 100, "Points per item", exclusive_low=True),
        "choices": whole(p.get("choices", 4), f + "choices", 2, 4, "Choices"),
        "tagStyle": one_of(p.get("tagStyle", "letters"), f + "tagStyle", ("letters", "numbers"), "Tag style"),
        "poolSize": whole(p.get("poolSize", 5), f + "poolSize", 2, 10, "Pool size"),
        "useOnce": p.get("useOnce", False),
    }
    if not isinstance(out["useOnce"], bool):
        raise Invalid("Use each word once must be true or false.", f + "useOnce")
    return out


def clean_key(items, total):
    out, seen = [], set()
    for i, k in enumerate(need_list(items, "key", MAX_ITEMS)):
        f = f"key.{i}."
        k = need_object(k, "A key entry")
        n = whole(k.get("item"), f + "item", 1, total, "Item number")
        if n in seen:
            raise Invalid("An item has two answers in the key.", f + "item")
        seen.add(n)
        special = k.get("special")
        if special is not None:
            special = one_of(special, f + "special", ("void", "bonus"), "Special mark")
        out.append((n, text(k.get("answer", ""), f + "answer", 2, label="Answer"), special))
    return out


def clean_orders(orders, parts, sets):
    out = []
    counts = {p["id"]: p["count"] for p in parts}
    for letter, per_part in need_object(orders, "The shuffles").items():
        if letter not in SET_LETTERS[1:sets]:
            raise Invalid("A shuffle belongs to a set that this test does not have.", "setOrders")
        for part_id, perm in need_object(per_part, "The shuffles of a set").items():
            if part_id not in counts:
                raise Invalid("A shuffle belongs to a part that this test does not have.", "setOrders")
            ok = isinstance(perm, list) and len(perm) == counts[part_id] and all(isinstance(x, int) and not isinstance(x, bool) for x in perm) \
                and sorted(perm) == list(range(counts[part_id]))
            if not ok:
                raise Invalid("A shuffle must use each item of its part once.", "setOrders")
            out.append((letter, part_id, json.dumps(perm)))
    return out


def clean_competencies(items):
    out, seen = [], set()
    for i, c in enumerate(need_list(items, "competencies", 60)):
        f = f"competencies.{i}."
        c = need_object(c, "A competency")
        cid = record_id(c.get("id"), f + "id") if c.get("id") not in (None, "") else new_id("c")
        if cid in seen:
            raise Invalid("Two competencies have the same id.", f + "id")
        seen.add(cid)
        out.append((cid, text(c.get("name"), f + "name", 300, label="Competency"), text(c.get("code"), f + "code", 40, label="Code"),
                    one_of(c.get("level", ""), f + "level", LEVELS, "Level"), text(c.get("items"), f + "items", 200, label="Items")))
    return out


def clean_sheet(value):
    """An answer sheet imported from another app: None (remove it), or {v: 1, bubbles: [...], image: "data:image/png;base64,...", ...}.
    Returns (encoded JSON text, value) or None."""
    if value is None:
        return None
    value = need_object(value, "The answer sheet")
    bubbles = value.get("bubbles")
    image = value.get("image")
    if value.get("v") != 1 or not isinstance(bubbles, list) or not bubbles or len(bubbles) > 4000:
        raise Invalid("That answer sheet is not valid.", "customSheet")
    if not isinstance(image, str) or not image.startswith(("data:image/png;base64,", "data:image/jpeg;base64,")):
        raise Invalid("The picture of the answer sheet is not valid.", "customSheet")
    plain_json(value, "customSheet")
    try:
        encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise Invalid("That answer sheet cannot be kept.", "customSheet")
    if len(encoded) > MAX_SHEET_CHARS:
        raise Invalid("The answer sheet picture is too large to keep. Use a smaller picture or a lower-resolution scan.", "customSheet")
    return encoded


def clean_test(body):
    term = body.get("term", "1")
    sets = body.get("sets", 1)
    parts = [clean_part(p, i) for i, p in enumerate(need_list(body.get("parts", []), "parts", 30))]
    if len({p["id"] for p in parts}) != len(parts):
        raise Invalid("Two parts have the same id.", "parts")
    total = sum(p["count"] for p in parts)
    if total > MAX_ITEMS:
        raise Invalid(f"A test can have at most {MAX_ITEMS} items.", "parts")
    sets = whole(sets, "sets", 1, 4, "Number of sets")
    return {
        "classId": record_id(body.get("classId"), "classId"),
        "title": text(body.get("title"), "title", 200, label="Title"),
        "subject": text(body.get("subject"), "subject", 100, label="Subject"),
        "term": one_of(term, "term", ("1", "2", "3"), "Term"),
        "tos": one_of(body.get("tos", ""), "tos", ("", "yes", "no"), "Table of specifications"),
        "sets": sets, "parts": parts, "total": total,
        "key": clean_key(body.get("key", []), max(total, 1)),
        "orders": clean_orders(body.get("setOrders", {}), parts, sets),
        "competencies": clean_competencies(body.get("competencies", [])),
        # absent: leave the saved sheet alone (an older screen or a backup); null: remove it; an object: keep it
        "sheet": clean_sheet(body["customSheet"]) if "customSheet" in body else KEEP,
    }


def read_test(db, row):
    parts = db.execute("SELECT * FROM test_part WHERE test_id = ? ORDER BY pos", (row["id"],)).fetchall()
    orders = {}
    for o in db.execute("SELECT * FROM test_set_order WHERE test_id = ? ORDER BY set_no", (row["id"],)):
        orders.setdefault(o["set_no"], {})[o["part_id"]] = json.loads(o["perm"])
    sheet = db.execute("SELECT data FROM scan WHERE id = ? AND test_id = ?", (SHEET_PREFIX + row["id"], row["id"])).fetchone()
    out = {
        "id": row["id"], "classId": row["class_id"], "title": row["title"], "subject": row["subject"], "term": row["term"], "tos": row["tos"],
        "sets": row["sets"], "updated": row["updated"],
        "parts": [{"id": p["id"], "type": p["type"], "count": p["count"], "points": p["points"], "choices": p["choices"], "tagStyle": p["tag_style"],
                   "poolSize": p["pool_size"], "useOnce": bool(p["use_once"])} for p in parts],
        "key": [{"item": k["item_no"], "answer": k["answer"], "special": k["special"]}
                for k in db.execute("SELECT * FROM test_key WHERE test_id = ? ORDER BY item_no", (row["id"],))],
        "setOrders": orders,
        "competencies": [{"id": c["id"], "name": c["name"], "code": c["code"], "level": c["level"], "items": c["items"]}
                         for c in db.execute("SELECT * FROM test_competency WHERE test_id = ? ORDER BY pos", (row["id"],))],
    }
    if sheet:
        out["customSheet"] = json.loads(sheet["data"])
    return out


def store_test(db, test_id, t):
    stamp = iso(now())
    if db.execute("SELECT 1 FROM test WHERE id = ?", (test_id,)).fetchone():
        db.execute("UPDATE test SET class_id = ?, title = ?, subject = ?, term = ?, tos = ?, sets = ?, updated = ? WHERE id = ?",
                   (t["classId"], t["title"], t["subject"], t["term"], t["tos"], t["sets"], stamp, test_id))
        for table in ("test_set_order", "test_part", "test_key", "test_competency"):   # our own table names
            db.execute(f"DELETE FROM {table} WHERE test_id = ?", (test_id,))
    else:
        db.execute("INSERT INTO test(id, class_id, title, subject, term, tos, sets, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                   (test_id, t["classId"], t["title"], t["subject"], t["term"], t["tos"], t["sets"], stamp))
    for pos, p in enumerate(t["parts"]):
        clash = db.execute("SELECT test_id FROM test_part WHERE id = ?", (p["id"],)).fetchone()
        if clash:
            raise Conflict("A part id is already used by another test.", "parts")
        db.execute("INSERT INTO test_part(id, test_id, pos, type, count, points, choices, tag_style, pool_size, use_once) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                   (p["id"], test_id, pos, p["type"], p["count"], p["points"], p["choices"], p["tagStyle"], p["poolSize"], int(p["useOnce"])))
    for n, answer, special in t["key"]:
        db.execute("INSERT INTO test_key(test_id, item_no, answer, special) VALUES (?, ?, ?, ?)", (test_id, n, answer, special))
    for letter, part_id, perm in t["orders"]:
        db.execute("INSERT INTO test_set_order(test_id, set_no, part_id, perm) VALUES (?, ?, ?, ?)", (test_id, letter, part_id, perm))
    for pos, (cid, name, code, level, items) in enumerate(t["competencies"]):
        if db.execute("SELECT 1 FROM test_competency WHERE id = ?", (cid,)).fetchone():
            raise Conflict("A competency id is already used by another test.", "competencies")
        db.execute("INSERT INTO test_competency(id, test_id, pos, name, code, level, items) VALUES (?, ?, ?, ?, ?, ?, ?)", (cid, test_id, pos, name, code, level, items))
    sheet_id = SHEET_PREFIX + test_id
    if t["sheet"] is None:
        db.execute("DELETE FROM scan WHERE id = ? AND test_id = ?", (sheet_id, test_id))
    elif t["sheet"] is not KEEP:
        if len(sheet_id) > 100:
            raise Invalid("The id of this test is too long to keep an answer sheet.", "customSheet")
        db.execute("INSERT INTO scan(id, test_id, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", (sheet_id, test_id, t["sheet"]))


@records.get("/tests")
def list_tests(year_id):
    """The tests of the year, one summary each (no parts or key); `?classId=` narrows it. Newest first."""
    class_id = request.args.get("classId")
    if class_id is not None:
        record_id(class_id, "classId")
    with reading(year_id) as db:
        sql = "SELECT t.*, (SELECT coalesce(sum(count), 0) FROM test_part p WHERE p.test_id = t.id) AS items FROM test t"
        rows = db.execute(sql + (" WHERE class_id = ?" if class_id else ""), (class_id,) if class_id else ()).fetchall()
        rows.sort(key=lambda r: (r["updated"], r["id"]), reverse=True)
        return jsonify([{"id": r["id"], "classId": r["class_id"], "title": r["title"], "subject": r["subject"], "term": r["term"],
                         "sets": r["sets"], "items": r["items"], "updated": r["updated"]} for r in rows])


@records.get("/tests/<test_id>")
def get_test(year_id, test_id):
    with reading(year_id) as db:
        return jsonify(read_test(db, exists(db, "test", record_id(test_id), "test")))


@records.post("/tests")
def add_test(year_id):
    body = body_of()
    t = clean_test(body)
    with writing(year_id) as db:
        exists(db, "class", t["classId"], "class")
        if db.execute("SELECT count(*) FROM test").fetchone()[0] >= MAX_TESTS_PER_YEAR:
            raise Conflict("This school year has too many tests.")
        test_id = given_id(body, "tst", db, "test")
        store_test(db, test_id, t)
        return jsonify(read_test(db, exists(db, "test", test_id, "test"))), 201


@records.put("/tests/<test_id>")
def edit_test(year_id, test_id):
    body = body_of()
    t = clean_test(body)
    with writing(year_id) as db:
        exists(db, "test", record_id(test_id), "test")
        exists(db, "class", t["classId"], "class")
        store_test(db, test_id, t)
        return jsonify(read_test(db, exists(db, "test", test_id, "test")))


@records.delete("/tests/<test_id>")
def remove_test(year_id, test_id):
    """Takes the parts, key, shuffles, scores and scans with it; a class-record column linked to it is only unlinked."""
    with writing(year_id) as db:
        exists(db, "test", record_id(test_id), "test")
        db.execute("DELETE FROM test WHERE id = ?", (test_id,))
    return "", 204


# ---------------------------------------------------------------- pref ("last used" choices)
def clean_pref_key(key):
    if not (1 <= len(key) <= 60 and set(key) <= PREF_KEY_CHARS):
        raise Invalid("That setting name is not valid.", "key")
    return key


@records.get("/pref")
def get_prefs(year_id):
    with reading(year_id) as db:
        return jsonify({r["key"]: json.loads(r["value"]) for r in db.execute("SELECT * FROM pref ORDER BY key")})


@records.put("/pref/<key>")
def put_pref(year_id, key):
    clean_pref_key(key)
    body = body_of()
    if "value" not in body:
        raise Invalid("Send the value to keep.", "value")
    plain_json(body["value"], "value")
    try:
        encoded = json.dumps(body["value"], ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise Invalid("That value cannot be kept.", "value")
    if len(encoded) > 10_000:
        raise Invalid("That value is too long to keep.", "value")
    with writing(year_id) as db:
        if not db.execute("SELECT 1 FROM pref WHERE key = ?", (key,)).fetchone() and db.execute("SELECT count(*) FROM pref").fetchone()[0] >= 200:
            raise Conflict("Too many saved settings.")
        db.execute("INSERT INTO pref(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, encoded))
    return jsonify({"key": key, "value": body["value"]})


@records.delete("/pref/<key>")
def delete_pref(year_id, key):
    clean_pref_key(key)
    with writing(year_id) as db:
        db.execute("DELETE FROM pref WHERE key = ?", (key,))
    return "", 204
