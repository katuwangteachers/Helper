"""The rest of the records API of one school year (plan "accounts", A6b): scores, scans, class records (ECR), descriptive records and
the whole-year export. Same rules as records.py: every request is checked by validate.py before any SQL, SQL uses `?` only (table names
are written here, never taken from a request), a write is one transaction, an archived year can be read but not written.

Routes, all under /api/years/<year id>/:
  GET    tests/<test>/scores                         every saved sheet record of a test (with pages and answers)
  GET/PUT/DELETE tests/<test>/scores/<learner>       one record; PUT replaces it (pages, answers) in one transaction
  GET    tests/<test>/scans, PUT/DELETE tests/<test>/scans/<scan id>
  GET/POST classes/<class>/ecr, GET/PUT/DELETE classes/<class>/ecr/<id>, PUT classes/<class>/ecr/<id>/cell     class record
  GET/POST classes/<class>/desc, GET/PUT/DELETE classes/<class>/desc/<id>, PUT classes/<class>/desc/<id>/mark  descriptive record
  GET    classes/<class>/attendance?month=YYYY-MM    marks and no-class days of one month (SF2)
  PUT    classes/<class>/attendance/mark, /off       one mark (A absent, L late, null present); one no-class day
  GET    export                                      the whole year as one JSON file (A9 backup, A7 checks)
"""

import datetime
import json
import re
import sqlite3

from flask import Blueprint, jsonify, request

from .appdb import get_app_db
from .auth import iso, now
from .records import (
    Conflict, NotFound, _conflict, _invalid, _not_found, _refused, _year_error, body_of, exists, given_id, new_id,
    SHEET_PREFIX, read_test, reading, teacher_dict, writing, class_dict, learner_dict, MAX_ITEMS,
)
from .validate import Invalid, casefolded, need_list, need_object, number, one_of, plain_json, record_id, text
from .license_state import record_sheet, sheet_gate
from .years import YearError, get_year

records_more = Blueprint("records_more", __name__, url_prefix="/api/years/<int:year_id>")
for _exc, _fn in ((Invalid, _invalid), (NotFound, _not_found), (Conflict, _conflict), (YearError, _year_error)):
    records_more.register_error_handler(_exc, _fn)
records_more.register_error_handler(sqlite3.IntegrityError, _refused)

MAX_PAGES = 20
MAX_SCANS_PER_TEST = 500
MAX_SCAN_CHARS = 500_000
MAX_RECORDS_PER_CLASS = 40
MAX_COMPETENCIES = 30
BIG = 100_000          # no score is larger than this
ECR_BIG = 1000         # no class-record score or highest possible score is larger than this
ECR_PRESETS = ("core", "skills", "gmrc", "shs-core", "shs-field", "shs-sports", "shs-research", "shs-techpro", "shs-immersion", "custom")
ECR_COMPS = ("ww", "pt", "ex", "wwc", "wwa", "ptc", "pta", "ptb")
CELL_RE = re.compile(r"([a-z]{2,3})(\d{1,2})")
TERMS = ("1", "2", "3")
LEVEL_CODES = ("B", "D", "C")
MAX_COLS = 20


def _num_out(value):
    """A number as the screen keeps it: 18 stays 18, 17.5 stays 17.5."""
    return int(value) if float(value).is_integer() else float(value)


def _num_text(value, field, low, high, label, exclusive_low=False):
    """Checks a number and gives the text kept in the file ('18', '17.5': at most two decimals, as the screen rounds)."""
    v = round(number(value, field, low, high, label, exclusive_low=exclusive_low), 2)
    if exclusive_low and v == low:
        raise Invalid(f"{label} must be a number from {low} to {high}.", field)
    return str(_num_out(v))


def _text_num(stored):
    return "" if stored == "" else _num_out(float(stored))


def _learner_ids(db, class_id):
    return {r[0] for r in db.execute("SELECT id FROM learner WHERE class_id = ?", (class_id,))}


# ================================================================ scores
def clean_score(body, test, learner):
    letter = one_of(body.get("set", ""), "set", ("", "A", "B", "C", "D"), "Set")
    if letter and "ABCD".index(letter) >= test["sets"]:
        raise Invalid("This test does not have that set.", "set")
    score = body.get("score")
    score = None if score is None else number(score, "score", 0, BIG, "Score")
    total = number(body.get("total", 0), "total", 0, BIG, "Total")
    complete = body.get("complete", False)
    if not isinstance(complete, bool):
        raise Invalid("Complete must be true or false.", "complete")
    status = one_of(body.get("status", "ok"), "status", ("ok", "check"), "Status")
    pages = []
    raw_pages = need_object(body.get("pages", {}), "The pages")
    if len(raw_pages) > MAX_PAGES:
        raise Invalid(f"There are too many pages (most {MAX_PAGES}).", "pages")
    for key, p in raw_pages.items():
        f = f"pages.{key}."
        if not (isinstance(key, str) and key.isascii() and key.isdigit() and 1 <= int(key) <= MAX_PAGES):
            raise Invalid(f"A page number must be from 1 to {MAX_PAGES}.", "pages")
        p = need_object(p, "A page")
        psc = p.get("score")
        file = p.get("file", "")
        if file is not None and not isinstance(file, str):
            raise Invalid("The file name must be text.", f + "file")
        name = re.split(r"[\\/]", file or "")[-1]                       # a file NAME only, never a folder path
        look = p.get("look", False)
        if not isinstance(look, bool):
            raise Invalid("Look must be true or false.", f + "look")
        pages.append((int(key), None if psc is None else number(psc, f + "score", 0, BIG, "Page score"),
                      number(p.get("total", 0), f + "total", 0, BIG, "Page total"), text(name, f + "file", 255, label="File name"),
                      text(p.get("at"), f + "at", 40, required=True, label="Time"), int(look)))
    answers = []
    raw_answers = need_object(body.get("answers", {}), "The answers")
    if len(raw_answers) > MAX_ITEMS:
        raise Invalid(f"There are too many answers (most {MAX_ITEMS}).", "answers")
    for key, a in raw_answers.items():
        f = f"answers.{key}."
        if not (isinstance(key, str) and key.isascii() and key.isdigit() and 1 <= int(key) <= MAX_ITEMS):
            raise Invalid(f"An item number must be from 1 to {MAX_ITEMS}.", "answers")
        a = need_object(a, "An answer")
        ok = a.get("ok")
        if ok is not None and not isinstance(ok, bool):
            raise Invalid("Correct must be true, false or empty.", f + "ok")
        fixed = a.get("fx", False)
        if not isinstance(fixed, bool):
            raise Invalid("Fixed must be true or false.", f + "fx")
        answers.append((int(key), text(a.get("a", ""), f + "a", 10, label="Answer"), text(a.get("st", ""), f + "st", 20, label="State"),
                        None if ok is None else int(ok), int(fixed)))
    return {"set": letter, "score": score, "total": total, "complete": int(complete), "status": status, "pages": pages, "answers": answers}


def read_scores(db, rows):
    """Score records with their pages and answers (three queries for a whole test, not three per learner)."""
    ids = [r["id"] for r in rows]
    pages, answers = {i: {} for i in ids}, {i: {} for i in ids}
    if ids:
        marks = ",".join("?" * len(ids))   # only "?" characters are put in the statement, the ids travel as values
        for p in db.execute(f"SELECT * FROM score_page WHERE score_id IN ({marks}) ORDER BY page", ids):
            pages[p["score_id"]][str(p["page"])] = {"score": p["score"], "total": p["total"], "file": p["file"], "at": p["at"], "look": bool(p["look"])}
        for a in db.execute(f"SELECT * FROM score_answer WHERE score_id IN ({marks}) ORDER BY item_no", ids):
            entry = {"a": a["answer"], "st": a["state"], "ok": None if a["correct"] is None else bool(a["correct"])}
            if a["fixed"]:
                entry["fx"] = True
            answers[a["score_id"]][str(a["item_no"])] = entry
    classes = {r["id"]: r["class_id"] for r in db.execute("SELECT id, class_id FROM learner")} if rows else {}
    return [{"id": r["id"], "testId": r["test_id"], "learnerId": r["learner_id"], "classId": classes.get(r["learner_id"], ""), "set": r["set_no"],
             "score": r["score"], "total": r["total"], "complete": bool(r["complete"]), "status": r["status"], "updated": r["updated"],
             "pages": pages[r["id"]], "answers": answers[r["id"]]} for r in rows]


@records_more.get("/tests/<test_id>/scores")
def list_scores(year_id, test_id):
    with reading(year_id) as db:
        exists(db, "test", record_id(test_id), "test")
        return jsonify(read_scores(db, db.execute("SELECT * FROM score WHERE test_id = ? ORDER BY learner_id", (test_id,)).fetchall()))


@records_more.get("/tests/<test_id>/scores/<learner_id>")
def get_score(year_id, test_id, learner_id):
    with reading(year_id) as db:
        record_id(test_id); record_id(learner_id)
        row = db.execute("SELECT * FROM score WHERE test_id = ? AND learner_id = ?", (test_id, learner_id)).fetchone()
        if row is None:
            raise NotFound("score")
        return jsonify(read_scores(db, [row])[0])


@records_more.put("/tests/<test_id>/scores/<learner_id>")
def put_score(year_id, test_id, learner_id):
    """Saves (or replaces) the record of one learner for one test. The server stamps `updated`; pages and answers are replaced."""
    body = body_of()
    record_id(test_id); record_id(learner_id)
    with writing(year_id) as db:
        test = exists(db, "test", test_id, "test")
        learner = exists(db, "learner", learner_id, "learner")
        if learner["class_id"] != test["class_id"]:
            raise Conflict("A score needs a learner and a test of the same class.", "learnerId")
        s = clean_score(body, test, learner)
        counted = None
        if s["pages"]:  # a sheet checked by scan or photo has pages; typed and imported scores have none and are never counted (T3, F4)
            adb = get_app_db()
            blocked, counted = sheet_gate(adb, get_year(adb, year_id)["label"], test["term"], test_id, learner_id)
            if blocked:
                return blocked
        old = db.execute("SELECT id FROM score WHERE test_id = ? AND learner_id = ?", (test_id, learner_id)).fetchone()
        if not old and db.execute("SELECT count(*) FROM score WHERE test_id = ?", (test_id,)).fetchone()[0] >= 500:
            raise Conflict("This test has too many saved sheets.")
        stamp = iso(now())
        if old:
            sid = old["id"]
            db.execute("UPDATE score SET set_no = ?, score = ?, total = ?, complete = ?, status = ?, updated = ? WHERE id = ?",
                       (s["set"], s["score"], s["total"], s["complete"], s["status"], stamp, sid))
            db.execute("DELETE FROM score_page WHERE score_id = ?", (sid,))
            db.execute("DELETE FROM score_answer WHERE score_id = ?", (sid,))
        else:
            sid = f"sc_{test_id}_{learner_id}"
            if len(sid) > 100 or db.execute("SELECT 1 FROM score WHERE id = ?", (sid,)).fetchone():
                sid = new_id("sc")
            db.execute("INSERT INTO score(id, test_id, learner_id, set_no, score, total, complete, status, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                       (sid, test_id, learner_id, s["set"], s["score"], s["total"], s["complete"], s["status"], stamp))
        for page, score, total, file, at, look in s["pages"]:
            db.execute("INSERT INTO score_page(score_id, page, score, total, file, at, look) VALUES (?, ?, ?, ?, ?, ?, ?)", (sid, page, score, total, file, at, look))
        for item, answer, state, correct, fixed in s["answers"]:
            db.execute("INSERT INTO score_answer(score_id, item_no, answer, state, correct, fixed) VALUES (?, ?, ?, ?, ?, ?)", (sid, item, answer, state, correct, fixed))
        out = read_scores(db, [db.execute("SELECT * FROM score WHERE id = ?", (sid,)).fetchone()])[0]
    if counted:  # only after the sheet was really saved
        adb = get_app_db()
        record_sheet(adb, get_year(adb, year_id)["label"], test["term"], counted)
    return jsonify(out), (200 if old else 201)


@records_more.delete("/tests/<test_id>/scores/<learner_id>")
def delete_score(year_id, test_id, learner_id):
    record_id(test_id); record_id(learner_id)
    with writing(year_id) as db:
        row = db.execute("SELECT id FROM score WHERE test_id = ? AND learner_id = ?", (test_id, learner_id)).fetchone()
        if row is None:
            raise NotFound("score")
        db.execute("DELETE FROM score WHERE id = ?", (row["id"],))
    return "", 204


# ================================================================ scans (no screen writes them yet; kept so a restored row is not lost)
@records_more.get("/tests/<test_id>/scans")
def list_scans(year_id, test_id):
    with reading(year_id) as db:
        exists(db, "test", record_id(test_id), "test")
        return jsonify([{"id": r["id"], "testId": r["test_id"], "data": json.loads(r["data"])}
                        for r in db.execute("SELECT * FROM scan WHERE test_id = ? AND id NOT LIKE ? ORDER BY id", (test_id, SHEET_PREFIX + "%"))])   # the imported answer sheet travels with the test, not as a scan


@records_more.put("/tests/<test_id>/scans/<scan_id>")
def put_scan(year_id, test_id, scan_id):
    body = body_of()
    record_id(test_id); record_id(scan_id)
    if "data" not in body:
        raise Invalid("Send the data to keep.", "data")
    plain_json(body["data"], "data")
    try:
        encoded = json.dumps(body["data"], ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise Invalid("That data cannot be kept.", "data")
    if len(encoded) > MAX_SCAN_CHARS:
        raise Invalid("That data is too long to keep.", "data")
    with writing(year_id) as db:
        exists(db, "test", test_id, "test")
        old = db.execute("SELECT test_id FROM scan WHERE id = ?", (scan_id,)).fetchone()
        if old and old["test_id"] != test_id:
            raise Conflict("That id is already used.", "id")
        if not old and db.execute("SELECT count(*) FROM scan WHERE test_id = ?", (test_id,)).fetchone()[0] >= MAX_SCANS_PER_TEST:
            raise Conflict("This test has too many saved scans.")
        db.execute("INSERT INTO scan(id, test_id, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", (scan_id, test_id, encoded))
    return jsonify({"id": scan_id, "testId": test_id, "data": body["data"]})


@records_more.delete("/tests/<test_id>/scans/<scan_id>")
def delete_scan(year_id, test_id, scan_id):
    record_id(test_id); record_id(scan_id)
    with writing(year_id) as db:
        if db.execute("SELECT 1 FROM scan WHERE id = ? AND test_id = ?", (scan_id, test_id)).fetchone() is None:
            raise NotFound("scan")
        db.execute("DELETE FROM scan WHERE id = ?", (scan_id,))
    return "", 204


# ================================================================ class records (ECR)
# {id, classId, subject, preset, weights, split, termsUsed, parts, terms: {"1": {cols: {"ww": [{hps, title, testId}]}, scores: {learnerId: {"ww0": 17.5}}}}}
# `hps` is a number or "" (empty box); `testId` is a test of the same class or "". Empty columns are not kept.
def clean_numbers(value, field, count, label):
    items = need_list(value, field, 12)
    if len(items) != count:
        raise Invalid(f"{label} needs {count} numbers.", field)
    out = [number(v, field, 0, 100, label) for v in items]
    if abs(sum(out) - 100) > 0.001:
        raise Invalid(f"{label} must add up to 100.", field)
    return [_num_out(v) for v in out]


def clean_ecr(body, db, class_id, own_id=None):
    subject = text(body.get("subject"), "subject", 100, required=True, label="Subject")
    key = casefolded(subject)
    for other in db.execute("SELECT id, subject FROM ecr_record WHERE class_id = ?", (class_id,)):
        if other["id"] != own_id and casefolded(other["subject"]) == key:
            raise Conflict("This class already has a record for that subject.", "subject")
    preset = one_of(body.get("preset", "custom"), "preset", ECR_PRESETS, "Preset")
    used = need_list(body.get("termsUsed", list(TERMS)), "termsUsed", 3)
    if not used or any(not isinstance(t, str) or t not in TERMS for t in used) or len(set(used)) != len(used):
        raise Invalid("Terms used must be a list of terms 1, 2 or 3.", "termsUsed")
    parts, seen = [], set()
    for i, p in enumerate(need_list(body.get("parts", []), "parts", 20)):
        name = text(p, f"parts.{i}", 60, required=True, label="Part")
        if casefolded(name) in seen:
            raise Invalid("Two parts have the same name.", f"parts.{i}")
        seen.add(casefolded(name)); parts.append(name)
    learners = _learner_ids(db, class_id)
    tests = {r["id"] for r in db.execute("SELECT id FROM test WHERE class_id = ?", (class_id,))}
    columns, cells = [], []
    terms = need_object(body.get("terms", {}), "The terms")
    for term, sheet in terms.items():
        if term not in TERMS:
            raise Invalid("A term must be 1, 2 or 3.", "terms")
        f = f"terms.{term}."
        sheet = need_object(sheet, "A term")
        for comp, cols in need_object(sheet.get("cols", {}), "The columns").items():
            if comp not in ECR_COMPS:
                raise Invalid("That column group is not part of a class record.", f + "cols")
            for i, c in enumerate(need_list(cols, f + f"cols.{comp}", MAX_COLS)):
                g = f + f"cols.{comp}.{i}."
                c = need_object(c, "A column")
                hps = c.get("hps", "")
                hps = "" if hps in ("", None) and not isinstance(hps, bool) else _num_text(hps, g + "hps", 0, ECR_BIG, "Highest possible score", exclusive_low=True)
                title = text(c.get("title"), g + "title", 100, label="Column title")
                test_id = c.get("testId", "")
                test_id = None if test_id in ("", None) and not isinstance(test_id, bool) else record_id(test_id, g + "testId")
                if test_id is not None and test_id not in tests:
                    raise Conflict("A column can only be linked to a test of the same class.", g + "testId")
                if hps or title or test_id:
                    columns.append((term, comp, i, hps, title, test_id))
        for learner_id, mine in need_object(sheet.get("scores", {}), "The scores").items():
            g = f + f"scores.{learner_id[:40]}."
            if learner_id not in learners:
                raise Conflict("A score belongs to a learner who is not in this class.", f + "scores")
            if not isinstance(mine, dict):
                raise Invalid("The scores of a learner must be an object.", g)
            if len(mine) > 100:
                raise Invalid("There are too many scores for one learner.", g)
            for cell, value in mine.items():
                m = CELL_RE.fullmatch(cell) if isinstance(cell, str) else None
                if not m or m.group(1) not in ECR_COMPS:
                    raise Invalid("A score must sit in a known column.", g)
                cells.append((term, learner_id, m.group(1), int(m.group(2)), _num_text(value, g + cell, 0, ECR_BIG, "Score")))
    if len({(c[0], c[1], c[2]) for c in columns}) != len(columns) or len({(c[0], c[1], c[2], c[3]) for c in cells}) != len(cells):
        raise Invalid("A column is written twice.", "terms")
    weights = clean_numbers(body.get("weights", [20, 50, 30] if preset != "gmrc" else [10, 10, 10, 10, 30, 30]), "weights", 6 if preset == "gmrc" else 3, "Weights")
    split = clean_numbers(body.get("split", [30, 30, 40]), "split", 3, "Split")
    return {"subject": subject, "preset": preset, "weights": weights, "split": split, "termsUsed": [t for t in TERMS if t in used], "parts": parts,
            "columns": columns, "cells": cells}


def read_ecr(db, row):
    terms = {t: {"cols": {}, "scores": {}} for t in TERMS}
    for c in db.execute("SELECT * FROM ecr_column WHERE ecr_id = ? ORDER BY term, comp_key, col_no", (row["id"],)):
        arr = terms[c["term"]]["cols"].setdefault(c["comp_key"], [])
        while len(arr) <= c["col_no"]:
            arr.append({"hps": "", "title": "", "testId": ""})
        arr[c["col_no"]] = {"hps": _text_num(c["hps"]), "title": c["title"], "testId": c["test_id"] or ""}
    for s in db.execute("SELECT * FROM ecr_score WHERE ecr_id = ? ORDER BY term, learner_id, comp_key, col_no", (row["id"],)):
        terms[s["term"]]["scores"].setdefault(s["learner_id"], {})[f"{s['comp_key']}{s['col_no']}"] = _text_num(s["value"])
    return {"id": row["id"], "classId": row["class_id"], "subject": row["subject"], "preset": row["preset"], "weights": json.loads(row["weights"]),
            "split": json.loads(row["split"]), "termsUsed": json.loads(row["terms_used"]), "parts": json.loads(row["parts"]), "terms": terms}


def store_ecr(db, ecr_id, class_id, e, new):
    fields = (e["subject"], e["preset"], json.dumps(e["weights"]), json.dumps(e["split"]), json.dumps(e["termsUsed"]), json.dumps(e["parts"], ensure_ascii=False))
    if new:
        db.execute("INSERT INTO ecr_record(id, class_id, subject, preset, weights, split, terms_used, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (ecr_id, class_id, *fields))
    else:
        db.execute("UPDATE ecr_record SET subject = ?, preset = ?, weights = ?, split = ?, terms_used = ?, parts = ? WHERE id = ?", (*fields, ecr_id))
        db.execute("DELETE FROM ecr_score WHERE ecr_id = ?", (ecr_id,))
        db.execute("DELETE FROM ecr_column WHERE ecr_id = ?", (ecr_id,))
    for term, comp, col_no, hps, title, test_id in e["columns"]:
        db.execute("INSERT INTO ecr_column(ecr_id, term, comp_key, col_no, hps, title, test_id) VALUES (?, ?, ?, ?, ?, ?, ?)", (ecr_id, term, comp, col_no, hps, title, test_id))
    for term, learner_id, comp, col_no, value in e["cells"]:
        db.execute("INSERT INTO ecr_score(ecr_id, term, learner_id, comp_key, col_no, value) VALUES (?, ?, ?, ?, ?, ?)", (ecr_id, term, learner_id, comp, col_no, value))


def class_record(db, table, class_id, record_key, what):
    """The row of a record that belongs to the class in the URL (a record of another class is 'not found' here)."""
    exists(db, "class", record_id(class_id), "class")
    row = db.execute(f"SELECT * FROM {table} WHERE id = ? AND class_id = ?", (record_id(record_key), class_id)).fetchone()   # `table` is our own name
    if row is None:
        raise NotFound(what)
    return row


@records_more.get("/classes/<class_id>/ecr")
def list_ecr(year_id, class_id):
    with reading(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        rows = db.execute("SELECT * FROM ecr_record WHERE class_id = ?", (class_id,)).fetchall()
        rows.sort(key=lambda r: casefolded(r["subject"]))
        return jsonify([read_ecr(db, r) for r in rows])


@records_more.get("/classes/<class_id>/ecr/<ecr_id>")
def get_ecr(year_id, class_id, ecr_id):
    with reading(year_id) as db:
        return jsonify(read_ecr(db, class_record(db, "ecr_record", class_id, ecr_id, "class record")))


@records_more.post("/classes/<class_id>/ecr")
def add_ecr(year_id, class_id):
    body = body_of()
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        if db.execute("SELECT count(*) FROM ecr_record WHERE class_id = ?", (class_id,)).fetchone()[0] >= MAX_RECORDS_PER_CLASS:
            raise Conflict("This class has too many class records.")
        e = clean_ecr(body, db, class_id)
        ecr_id = given_id(body, "ecr", db, "ecr_record")
        store_ecr(db, ecr_id, class_id, e, new=True)
        return jsonify(read_ecr(db, db.execute("SELECT * FROM ecr_record WHERE id = ?", (ecr_id,)).fetchone())), 201


@records_more.put("/classes/<class_id>/ecr/<ecr_id>")
def edit_ecr(year_id, class_id, ecr_id):
    body = body_of()
    with writing(year_id) as db:
        class_record(db, "ecr_record", class_id, ecr_id, "class record")
        store_ecr(db, ecr_id, class_id, clean_ecr(body, db, class_id, ecr_id), new=False)
        return jsonify(read_ecr(db, db.execute("SELECT * FROM ecr_record WHERE id = ?", (ecr_id,)).fetchone()))


@records_more.delete("/classes/<class_id>/ecr/<ecr_id>")
def remove_ecr(year_id, class_id, ecr_id):
    with writing(year_id) as db:
        class_record(db, "ecr_record", class_id, ecr_id, "class record")
        db.execute("DELETE FROM ecr_record WHERE id = ?", (ecr_id,))
    return "", 204


@records_more.put("/classes/<class_id>/ecr/<ecr_id>/cell")
def put_ecr_cell(year_id, class_id, ecr_id):
    """One typed score: {term, learnerId, key: "ww0", value: 17.5}. value null or "" empties the box."""
    body = body_of()
    term = one_of(body.get("term"), "term", TERMS, "Term")
    learner_id = record_id(body.get("learnerId"), "learnerId")
    key = body.get("key")
    m = CELL_RE.fullmatch(key) if isinstance(key, str) else None
    if not m or m.group(1) not in ECR_COMPS:
        raise Invalid("A score must sit in a known column.", "key")
    value = body.get("value")
    empty = value is None or value == ""
    stored = None if empty else _num_text(value, "value", 0, ECR_BIG, "Score")
    with writing(year_id) as db:
        class_record(db, "ecr_record", class_id, ecr_id, "class record")
        if learner_id not in _learner_ids(db, class_id):
            raise Conflict("A score belongs to a learner who is not in this class.", "learnerId")
        where = (ecr_id, term, learner_id, m.group(1), int(m.group(2)))
        if stored is None:
            db.execute("DELETE FROM ecr_score WHERE ecr_id = ? AND term = ? AND learner_id = ? AND comp_key = ? AND col_no = ?", where)
        else:
            db.execute("INSERT INTO ecr_score(ecr_id, term, learner_id, comp_key, col_no, value) VALUES (?, ?, ?, ?, ?, ?) "
                       "ON CONFLICT(ecr_id, term, learner_id, comp_key, col_no) DO UPDATE SET value = excluded.value", (*where, stored))
    return jsonify({"term": term, "learnerId": learner_id, "key": key, "value": None if stored is None else _text_num(stored)})


# ================================================================ descriptive records (Kindergarten, Grade 1)
# {id, classId, subject, termsUsed, terms: {"1": {comps: [{id, name}], marks: {learnerId: {compId: "B"}}, next}}}
def clean_desc(body, db, class_id, own_id=None):
    subject = text(body.get("subject"), "subject", 100, required=True, label="Subject")
    key = casefolded(subject)
    for other in db.execute("SELECT id, subject FROM desc_record WHERE class_id = ?", (class_id,)):
        if other["id"] != own_id and casefolded(other["subject"]) == key:
            raise Conflict("This class already has a record for that subject.", "subject")
    used = need_list(body.get("termsUsed", list(TERMS)), "termsUsed", 3)
    if not used or any(not isinstance(t, str) or t not in TERMS for t in used) or len(set(used)) != len(used):
        raise Invalid("Terms used must be a list of terms 1, 2 or 3.", "termsUsed")
    learners = _learner_ids(db, class_id)
    comps, marks = [], []
    for term, sheet in need_object(body.get("terms", {}), "The terms").items():
        if term not in TERMS:
            raise Invalid("A term must be 1, 2 or 3.", "terms")
        f = f"terms.{term}."
        sheet = need_object(sheet, "A term")
        ids, names = set(), set()
        for i, c in enumerate(need_list(sheet.get("comps", []), f + "comps", MAX_COMPETENCIES)):
            g = f + f"comps.{i}."
            c = need_object(c, "A competency")
            cid = record_id(c.get("id"), g + "id")
            name = text(c.get("name"), g + "name", 300, required=True, label="Competency")
            if cid in ids:
                raise Invalid("Two competencies have the same id.", g + "id")
            if casefolded(name) in names:
                raise Invalid("This term already has that competency.", g + "name")
            ids.add(cid); names.add(casefolded(name)); comps.append((term, cid, i, name))
        for learner_id, mine in need_object(sheet.get("marks", {}), "The marks").items():
            if learner_id not in learners:
                raise Conflict("A mark belongs to a learner who is not in this class.", f + "marks")
            for cid, code in need_object(mine, "The marks of a learner").items():
                if cid not in ids:
                    raise Invalid("A mark belongs to a competency that this term does not have.", f + "marks")
                marks.append((term, cid, learner_id, one_of(code, f + "marks", LEVEL_CODES, "Level")))
    return {"subject": subject, "termsUsed": [t for t in TERMS if t in used], "comps": comps, "marks": marks}


def read_desc(db, row):
    terms = {t: {"comps": [], "marks": {}, "next": 1} for t in TERMS}
    for c in db.execute("SELECT * FROM desc_competency WHERE desc_id = ? ORDER BY term, pos", (row["id"],)):
        t = terms[c["term"]]
        t["comps"].append({"id": c["comp_id"], "name": c["name"]})
        m = re.fullmatch(r"c(\d+)", c["comp_id"])
        t["next"] = max(t["next"], (int(m.group(1)) + 1) if m else 1, len(t["comps"]) + 1)
    for m in db.execute("SELECT * FROM desc_mark WHERE desc_id = ? ORDER BY term, learner_id, comp_id", (row["id"],)):
        terms[m["term"]]["marks"].setdefault(m["learner_id"], {})[m["comp_id"]] = m["level"]
    return {"id": row["id"], "classId": row["class_id"], "subject": row["subject"], "termsUsed": json.loads(row["terms_used"]), "terms": terms}


def store_desc(db, desc_id, class_id, d, new):
    if new:
        db.execute("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES (?, ?, ?, ?)", (desc_id, class_id, d["subject"], json.dumps(d["termsUsed"])))
    else:
        db.execute("UPDATE desc_record SET subject = ?, terms_used = ? WHERE id = ?", (d["subject"], json.dumps(d["termsUsed"]), desc_id))
        db.execute("DELETE FROM desc_mark WHERE desc_id = ?", (desc_id,))
        db.execute("DELETE FROM desc_competency WHERE desc_id = ?", (desc_id,))
    for term, cid, pos, name in d["comps"]:
        db.execute("INSERT INTO desc_competency(desc_id, term, comp_id, pos, name) VALUES (?, ?, ?, ?, ?)", (desc_id, term, cid, pos, name))
    for term, cid, learner_id, level in d["marks"]:
        db.execute("INSERT INTO desc_mark(desc_id, term, comp_id, learner_id, level) VALUES (?, ?, ?, ?, ?)", (desc_id, term, cid, learner_id, level))


@records_more.get("/classes/<class_id>/desc")
def list_desc(year_id, class_id):
    with reading(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        rows = db.execute("SELECT * FROM desc_record WHERE class_id = ?", (class_id,)).fetchall()
        rows.sort(key=lambda r: casefolded(r["subject"]))
        return jsonify([read_desc(db, r) for r in rows])


@records_more.get("/classes/<class_id>/desc/<desc_id>")
def get_desc(year_id, class_id, desc_id):
    with reading(year_id) as db:
        return jsonify(read_desc(db, class_record(db, "desc_record", class_id, desc_id, "descriptive record")))


@records_more.post("/classes/<class_id>/desc")
def add_desc(year_id, class_id):
    body = body_of()
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        if db.execute("SELECT count(*) FROM desc_record WHERE class_id = ?", (class_id,)).fetchone()[0] >= MAX_RECORDS_PER_CLASS:
            raise Conflict("This class has too many descriptive records.")
        d = clean_desc(body, db, class_id)
        desc_id = given_id(body, "ecd", db, "desc_record")
        store_desc(db, desc_id, class_id, d, new=True)
        return jsonify(read_desc(db, db.execute("SELECT * FROM desc_record WHERE id = ?", (desc_id,)).fetchone())), 201


@records_more.put("/classes/<class_id>/desc/<desc_id>")
def edit_desc(year_id, class_id, desc_id):
    body = body_of()
    with writing(year_id) as db:
        class_record(db, "desc_record", class_id, desc_id, "descriptive record")
        store_desc(db, desc_id, class_id, clean_desc(body, db, class_id, desc_id), new=False)
        return jsonify(read_desc(db, db.execute("SELECT * FROM desc_record WHERE id = ?", (desc_id,)).fetchone()))


@records_more.delete("/classes/<class_id>/desc/<desc_id>")
def remove_desc(year_id, class_id, desc_id):
    with writing(year_id) as db:
        class_record(db, "desc_record", class_id, desc_id, "descriptive record")
        db.execute("DELETE FROM desc_record WHERE id = ?", (desc_id,))
    return "", 204


@records_more.put("/classes/<class_id>/desc/<desc_id>/mark")
def put_desc_mark(year_id, class_id, desc_id):
    """One tap: {term, learnerId, compId, level: "B" | "D" | "C" | ""}. "" clears the mark."""
    body = body_of()
    term = one_of(body.get("term"), "term", TERMS, "Term")
    learner_id = record_id(body.get("learnerId"), "learnerId")
    comp_id = record_id(body.get("compId"), "compId")
    level = body.get("level")
    if level not in ("", None):
        level = one_of(level, "level", LEVEL_CODES, "Level")
    with writing(year_id) as db:
        class_record(db, "desc_record", class_id, desc_id, "descriptive record")
        if learner_id not in _learner_ids(db, class_id):
            raise Conflict("A mark belongs to a learner who is not in this class.", "learnerId")
        if db.execute("SELECT 1 FROM desc_competency WHERE desc_id = ? AND term = ? AND comp_id = ?", (desc_id, term, comp_id)).fetchone() is None:
            raise NotFound("competency")
        if level in ("", None):
            db.execute("DELETE FROM desc_mark WHERE desc_id = ? AND term = ? AND comp_id = ? AND learner_id = ?", (desc_id, term, comp_id, learner_id))
        else:
            db.execute("INSERT INTO desc_mark(desc_id, term, comp_id, learner_id, level) VALUES (?, ?, ?, ?, ?) "
                       "ON CONFLICT(desc_id, term, comp_id, learner_id) DO UPDATE SET level = excluded.level", (desc_id, term, comp_id, learner_id, level))
    return jsonify({"term": term, "learnerId": learner_id, "compId": comp_id, "level": level or ""})


# ================================================================ attendance (SF2)
MONTH_RE = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
ATT_MARKS = ("A", "L")


def _school_day(value, field="day"):
    """'2026-12-03': a real date, Monday to Friday (the SF2 has five columns a week)."""
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise Invalid("The day must look like 2026-12-03.", field)
    try:
        d = datetime.date.fromisoformat(value)
    except ValueError:
        raise Invalid("That day is not on the calendar.", field)
    if d.weekday() > 4:
        raise Invalid("Attendance is kept for Monday to Friday only.", field)
    return value


def read_attendance(db, class_id, month=None):
    """{marks: {learnerId: {day: 'A' | 'L'}}, off: {day: note}} of a class, for one month ('YYYY-MM') or for the whole year."""
    like = (month + "-%",) if month else ("%",)
    marks = {}
    for r in db.execute("SELECT m.learner_id, m.day, m.mark FROM attendance_mark m JOIN learner l ON l.id = m.learner_id "
                        "WHERE l.class_id = ? AND m.day LIKE ? ORDER BY m.day, m.learner_id", (class_id, *like)):
        marks.setdefault(r["learner_id"], {})[r["day"]] = r["mark"]
    off = {r["day"]: r["note"] for r in db.execute("SELECT day, note FROM attendance_off WHERE class_id = ? AND day LIKE ? ORDER BY day", (class_id, *like))}
    return {"marks": marks, "off": off}


@records_more.get("/classes/<class_id>/attendance")
def get_attendance(year_id, class_id):
    month = request.args.get("month", "")
    if month and not MONTH_RE.fullmatch(month):
        raise Invalid("The month must look like 2026-12.", "month")
    with reading(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        return jsonify({"month": month, **read_attendance(db, class_id, month or None)})


@records_more.put("/classes/<class_id>/attendance/mark")
def put_attendance_mark(year_id, class_id):
    """One tap: {learnerId, day, mark: 'A' | 'L' | null}. null (or '') means present: the mark is removed."""
    body = body_of()
    learner_id = record_id(body.get("learnerId"), "learnerId")
    day = _school_day(body.get("day"))
    mark = body.get("mark")
    mark = None if mark is None or mark == "" else one_of(mark, "mark", ATT_MARKS, "Mark")
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        if learner_id not in _learner_ids(db, class_id):
            raise Conflict("A mark belongs to a learner who is not in this class.", "learnerId")
        if mark is None:
            db.execute("DELETE FROM attendance_mark WHERE learner_id = ? AND day = ?", (learner_id, day))
        else:
            if db.execute("SELECT 1 FROM attendance_off WHERE class_id = ? AND day = ?", (class_id, day)).fetchone():
                raise Conflict("That day is marked as no class. Turn it back into a school day first.", "day")
            db.execute("INSERT INTO attendance_mark(learner_id, day, mark) VALUES (?, ?, ?) ON CONFLICT(learner_id, day) DO UPDATE SET mark = excluded.mark", (learner_id, day, mark))
    return jsonify({"learnerId": learner_id, "day": day, "mark": mark})


@records_more.put("/classes/<class_id>/attendance/off")
def put_attendance_off(year_id, class_id):
    """A no-class day: {day, off: true, note: 'Holiday'}. off false turns it back into a school day. Marks already on that day are removed."""
    body = body_of()
    day = _school_day(body.get("day"))
    if not isinstance(body.get("off"), bool):
        raise Invalid("Say whether the day is a no-class day.", "off")
    note = text(body.get("note"), "note", 60, label="Note")
    with writing(year_id) as db:
        exists(db, "class", record_id(class_id), "class")
        if body["off"]:
            db.execute("DELETE FROM attendance_mark WHERE day = ? AND learner_id IN (SELECT id FROM learner WHERE class_id = ?)", (day, class_id))
            db.execute("INSERT INTO attendance_off(class_id, day, note) VALUES (?, ?, ?) ON CONFLICT(class_id, day) DO UPDATE SET note = excluded.note", (class_id, day, note))
        else:
            db.execute("DELETE FROM attendance_off WHERE class_id = ? AND day = ?", (class_id, day))
    return jsonify({"day": day, "off": body["off"], "note": note if body["off"] else ""})


# ================================================================ whole-year export
@records_more.get("/export")
def export_year(year_id):
    """The whole year as one JSON document: teacher, classes with learners and class records, tests with scores and scans, saved choices.
    Read in one transaction, so it is a consistent snapshot. Works for an archived year."""
    with reading(year_id) as db:
        label = get_year(get_app_db(), year_id)["label"]
        db.execute("BEGIN")
        try:
            classes = []
            for c in db.execute("SELECT * FROM class ORDER BY grade, section, id").fetchall():
                classes.append({
                    **class_dict(c),
                    "learners": [learner_dict(l) for l in db.execute("SELECT * FROM learner WHERE class_id = ? ORDER BY id", (c["id"],))],
                    "ecr": [read_ecr(db, r) for r in db.execute("SELECT * FROM ecr_record WHERE class_id = ? ORDER BY id", (c["id"],))],
                    "desc": [read_desc(db, r) for r in db.execute("SELECT * FROM desc_record WHERE class_id = ? ORDER BY id", (c["id"],))],
                    "attendance": read_attendance(db, c["id"]),
                })
            tests = []
            for t in db.execute("SELECT * FROM test ORDER BY id").fetchall():
                tests.append({
                    **read_test(db, t),
                    "scores": read_scores(db, db.execute("SELECT * FROM score WHERE test_id = ? ORDER BY learner_id", (t["id"],)).fetchall()),
                    "scans": [{"id": s["id"], "data": json.loads(s["data"])} for s in db.execute("SELECT * FROM scan WHERE test_id = ? ORDER BY id", (t["id"],))],
                })
            out = {
                "format": "katuwang-year", "version": 1, "label": label, "exportedAt": iso(now()),
                "teacher": teacher_dict(db.execute("SELECT * FROM teacher WHERE id = 1").fetchone()),
                "classes": classes, "tests": tests,
                "pref": {r["key"]: json.loads(r["value"]) for r in db.execute("SELECT * FROM pref ORDER BY key")},
            }
        finally:
            db.execute("COMMIT")
    resp = jsonify(out)
    resp.headers["Content-Disposition"] = f'attachment; filename="katuwang-{label}.json"'
    return resp
