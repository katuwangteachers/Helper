"""A7: move the data of today's single database (stores: profile, classes, learners, tests, scores, scans, meta) into app.db and one
database file per school year.

Rules of this migration (plan "accounts"):
  * The old database is only READ. Nothing is deleted from it; a consistent copy is taken first (backups/legacy-before-accounts-*.db),
    and a copy of app.db too. The old /api/db routes are gone (A8c part 3); this file is now the only reader of the old tables.
  * Nothing is dropped silently. A row that cannot be kept as it is (an LRN with letters, a class with no grade, a score whose learner is
    gone) is fixed or skipped AND listed in the report with a plain sentence. Rows left behind stay in the backup copy.
  * Every year file is built in full, checked (row counts against what was read, foreign_key_check, integrity_check), and only then is
    anything registered in app.db, in one transaction. A failure at any point removes the new files and changes nothing.
  * `GET /api/migrate/legacy` is a dry run (same code, files built in a temporary folder, thrown away). `POST` does it once; a second
    call is refused (409), so data typed after the move is never overwritten.
  * The browser's old IndexedDB data is no longer merged into the old database (the /api/db/migrate call is gone, A8c part 3).
"""

import base64
import json
import math
import re
import secrets
import sqlite3
import tempfile
import unicodedata
from datetime import datetime
from pathlib import Path

from flask import Blueprint, current_app, jsonify

from .appdb import backup_database, backups_dir, connect, get_app_db
from .auth import audit, error, get_setting, iso, now
from .database import list_records
from .years import GRADES, YearError, create_year_file, label_problem, next_file_name, sibling_files, year_path

legacy_api = Blueprint("legacy", __name__, url_prefix="/api/migrate")

ID_RE = re.compile(r"[A-Za-z0-9_\-]{1,100}")
BIDI = set("‪‫‬‭‮⁦⁧⁨⁩")
TERMS = ("1", "2", "3")
LEVELS = ("Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating")
ECR_COMPS = ("ww", "pt", "ex", "wwc", "wwa", "ptc", "pta", "ptb")
LEVEL_CODES = ("B", "D", "C")
BIG, ECR_BIG = 100_000, 1000
# preset id -> (weights, split)  (frontend lib/ecr.js PRESETS)
PRESETS = {
    "core": ([20, 50, 30], [30, 30, 40]), "skills": ([20, 60, 20], [30, 30, 40]), "gmrc": ([10, 10, 10, 10, 30, 30], [30, 30, 40]),
    "shs-core": ([20, 50, 30], [30, 30, 40]), "shs-field": ([15, 70, 15], [0, 0, 100]), "shs-sports": ([20, 60, 20], [30, 30, 40]),
    "shs-research": ([40, 60, 0], [30, 30, 40]), "shs-techpro": ([15, 65, 20], [30, 30, 40]), "shs-immersion": ([20, 80, 0], [30, 30, 40]),
}
APP_SETTINGS = ("lang", "passPct", "mySubjects", "gradeTable", "competencyBank", "reportPaper", "trHead", "printSettings", "lastBackup", "testTemplates")
YEAR_PREFS = ("lastTerm", "printTest", "classId", "ecrLast")
BROWSER_ONLY = ("theme", "sidebar", "step", "reportTab")     # per device now: they stay in the browser (design/schema.md)
STORES = ("classes", "learners", "tests", "scores", "scans", "ecr", "desc")
TABLE_OF = {"classes": "class", "learners": "learner", "tests": "test", "scores": "score", "scans": "scan", "ecr": "ecr_record", "desc": "desc_record"}
MAX_REPORTED = 300


class Report:
    def __init__(self):
        self.problems, self.dropped_problems = [], 0
        self.legacy = {s: 0 for s in STORES}
        self.imported = {s: 0 for s in STORES}
        self.skipped = {s: 0 for s in STORES}
        self.notes = []

    def problem(self, where, what):
        if len(self.problems) < MAX_REPORTED:
            self.problems.append(f"{where}: {what}")
        else:
            self.dropped_problems += 1

    def skip(self, store, where, what):
        self.skipped[store] += 1
        self.problem(where, what + " It was not moved (it stays in the backup copy).")

    def as_dict(self):
        return {"legacy": self.legacy, "imported": self.imported, "skipped": self.skipped, "problems": self.problems,
                "moreProblems": self.dropped_problems, "notes": self.notes}


# ---------------------------------------------------------------- small cleaners (quiet: legacy data is loose)
def tidy(value, high=1000):
    if value is None or isinstance(value, (dict, list, bool)):
        return ""
    s = re.sub(r"\s+", " ", str(value))
    s = "".join(ch for ch in s if unicodedata.category(ch) not in ("Cc", "Cs", "Co", "Cn") and ch not in BIDI).strip()
    return s[:high].strip()


def num(value, low=0, high=BIG, exclusive_low=False):
    if isinstance(value, bool):
        return None
    if isinstance(value, str):
        value = value.strip().replace(",", ".")
        if not re.fullmatch(r"\d+(\.\d+)?", value):
            return None
        value = float(value)
    if not isinstance(value, (int, float)) or not math.isfinite(value) or value < low or value > high or (exclusive_low and value == low):
        return None
    return float(value)


def whole(value, low, high, default):
    """A whole number, clamped into range as the screens' own cleaners do; the default when it is not a number at all."""
    n = num(value, -1e12, 1e12)
    return min(high, max(low, int(round(n)))) if n is not None else default


def clean_id(value):
    return value if isinstance(value, str) and ID_RE.fullmatch(value) else None


def make_id(prefix):
    return f"{prefix}_{secrets.token_hex(8)}"


def casefold(s):
    return unicodedata.normalize("NFC", s).casefold()


def grade_of(value):
    s = tidy(value, 40).lower()
    if s in ("k", "kinder", "kindergarten"):
        return "K"
    m = re.fullmatch(r"(?:grade\s*)?(\d{1,2})", s)
    return m.group(1) if m and m.group(1) in GRADES else None


def sex_of(value):
    t = tidy(value, 20).lower()
    return "M" if t in ("m", "male", "boy", "lalaki") else "F" if t in ("f", "female", "girl", "babae") else ""


def default_label():
    d = now()
    start = d.year if d.month >= 6 else d.year - 1
    return f"{start}-{start + 1}"


# ---------------------------------------------------------------- read the old database (read only)
def read_legacy(path):
    path = Path(path)
    if not path.exists():
        return {s: [] for s in ("classes", "learners", "tests", "scores", "scans", "meta", "profile")}
    db = sqlite3.connect(path, timeout=30)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA query_only = ON")
        have = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        out = {}
        for store in ("classes", "learners", "tests", "scores", "scans", "meta", "profile"):
            ok = ("classes" in have) if store == "classes" else ("learners" in have) if store == "learners" else ("records" in have)
            out[store] = list_records(db, store) if ok else []
        return out
    finally:
        db.close()


# ---------------------------------------------------------------- converting one school year
class Year:
    """Writes one year file. Every record is written inside its own SAVEPOINT: if the file refuses it, that record is skipped and reported."""

    def __init__(self, db, rep):
        self.db, self.rep = db, rep
        self.class_ids, self.class_of_learner, self.learner_ids = {}, {}, {}
        self.test_ids, self.test_class, self.test_sets = {}, {}, {}
        self.used = {"part": set(), "competency": set(), "ecr": set(), "desc": set(), "score": set()}

    def unit(self, store, where, work):
        """Runs `work` as one unit; a refusal by the file turns into a reported skip. Returns the work's result or None."""
        self.db.execute("SAVEPOINT unit")
        try:
            result = work()
            self.db.execute("RELEASE unit")
            return result
        except (sqlite3.Error, ValueError) as e:
            self.db.execute("ROLLBACK TO unit")
            self.db.execute("RELEASE unit")
            reason = str(e) if getattr(e, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_TRIGGER" or isinstance(e, ValueError) else "the file's own rules refused it"
            self.rep.skip(store, where, f"Not accepted ({reason}).")
            return None

    def claim(self, kind, wanted, prefix):
        pick = clean_id(wanted)
        if not pick or pick in self.used[kind]:
            pick = make_id(prefix)
        self.used[kind].add(pick)
        return pick

    # ---- classes and learners
    def add_class(self, c, seen):
        where = f"Class {tidy(c.get('section'), 30) or c.get('id')}"
        grade = grade_of(c.get("grade"))
        section = tidy(c.get("section"), 60)
        if grade is None:
            return self.rep.skip("classes", where, "It has no valid grade level.")
        if not section:
            return self.rep.skip("classes", where, "It has no section name.")
        key = (grade, casefold(section))
        if key in seen:
            return self.rep.skip("classes", where, "Another class of this year has the same grade and section.")
        cid = clean_id(c.get("id")) or make_id("cls")
        if cid in self.class_ids.values():
            cid = make_id("cls")

        def work():
            self.db.execute("INSERT INTO class(id, grade, section, adviser) VALUES (?, ?, ?, ?)", (cid, grade, section, tidy(c.get("adviser"), 120)))
            return cid
        if self.unit("classes", where, work):
            seen.add(key)
            self.class_ids[c["id"]] = cid
            self.rep.imported["classes"] += 1

    def add_learner(self, l):
        who = f"Learner {tidy(l.get('lastName'), 30)}, {tidy(l.get('firstName'), 30)}"
        cid = self.class_ids.get(l.get("classId"))
        if cid is None:
            return None     # counted by the caller (class missing or in another year)
        last, first = tidy(l.get("lastName"), 100), tidy(l.get("firstName"), 100)
        if not last or not first:
            return self.rep.skip("learners", who, "It has no last name or no first name.")
        raw = re.sub(r"\D", "", str(l.get("lrn") or "")) if isinstance(l.get("lrn"), (str, int)) and not isinstance(l.get("lrn"), bool) else ""
        lrn = raw
        if lrn and not (len(lrn) == 12 and lrn.isascii()):
            self.rep.problem(who, f"The LRN '{tidy(l.get('lrn'), 20)}' is not 12 digits; it was left empty and the learner was kept.")
            lrn = ""
        if lrn and self.db.execute("SELECT 1 FROM learner WHERE class_id = ? AND lrn = ?", (cid, lrn)).fetchone():
            self.rep.problem(who, f"Another learner in the class has the LRN {lrn}; it was left empty here and the learner was kept.")
            lrn = ""
        lid = clean_id(l.get("id")) or make_id("lrn")
        if self.db.execute("SELECT 1 FROM learner WHERE id = ?", (lid,)).fetchone():
            lid = make_id("lrn")

        def work():
            self.db.execute("INSERT INTO learner(id, class_id, last_name, first_name, middle_name, lrn, sex) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (lid, cid, last, first, tidy(l.get("middleName"), 100), lrn, sex_of(l.get("sex"))))
            return lid
        if self.unit("learners", who, work):
            self.learner_ids[l["id"]] = lid
            self.class_of_learner[lid] = cid
            self.rep.imported["learners"] += 1

    # ---- tests
    def add_test(self, t):
        where = f"Test '{tidy(t.get('title'), 40) or t.get('id')}'"
        cid = self.class_ids.get(t.get("classId"))
        if cid is None:
            return None
        parts, part_map = [], {}
        for p in (t.get("parts") if isinstance(t.get("parts"), list) else []):
            if not isinstance(p, dict):
                continue
            ptype = p.get("type") if p.get("type") in ("mc", "tf", "pool") else "mc"
            pid = self.claim("part", p.get("id"), "p")
            count = whole(p.get("count"), 1, 100, 1)
            pts = num(p.get("points"), 0, 100, exclusive_low=True) or 1.0
            use_once = bool(p.get("useOnce"))
            pool = max(2, min(count, 10)) if use_once else whole(p.get("poolSize"), 2, 10, 5)
            if isinstance(p.get("id"), str):
                part_map[p["id"]] = (pid, count)
            parts.append((pid, ptype, count, pts, whole(p.get("choices"), 2, 4, 4), "numbers" if p.get("tagStyle") == "numbers" else "letters", pool, int(use_once)))
        total = sum(p[2] for p in parts)
        if total > 100:
            return self.rep.skip("tests", where, "It has more than 100 items.")
        key = t.get("key") if isinstance(t.get("key"), list) else []
        special = t.get("special") if isinstance(t.get("special"), dict) else {}
        key_rows = []
        for n in range(1, total + 1):
            answer = tidy(key[n - 1], 2) if n - 1 < len(key) and isinstance(key[n - 1], str) else ""
            sp = special.get(str(n))
            sp = sp if sp in ("void", "bonus") else None
            if answer or sp:
                key_rows.append((n, answer, sp))
        sets = whole(t.get("sets"), 1, 4, 1)
        orders = []
        raw_orders = t.get("setOrders") if isinstance(t.get("setOrders"), dict) else {}
        for letter in "BCD"[: max(sets - 1, 0)]:
            per = raw_orders.get(letter) if isinstance(raw_orders.get(letter), dict) else {}
            for old_pid, perm in per.items():
                if old_pid not in part_map:
                    self.rep.problem(where, f"A shuffle for Set {letter} belongs to a part that no longer exists; it was dropped.")
                    continue
                pid, count = part_map[old_pid]
                if isinstance(perm, list) and len(perm) == count and all(isinstance(x, int) and not isinstance(x, bool) for x in perm) and sorted(perm) == list(range(count)):
                    orders.append((letter, pid, json.dumps(perm)))
                else:
                    self.rep.problem(where, f"The shuffle of Set {letter} did not fit its part any more; it was dropped (make a new one in the test).")
        comps = []
        for c in (t.get("competencies") if isinstance(t.get("competencies"), list) else []):
            if not isinstance(c, dict):
                continue
            name, code, items = tidy(c.get("name"), 300), tidy(c.get("code"), 40), tidy(c.get("items"), 200)
            if not (name or code or items):
                continue
            comps.append((self.claim("competency", c.get("id"), "c"), name, code, c.get("level") if c.get("level") in LEVELS else "", items))
        tid = clean_id(t.get("id")) or make_id("tst")
        if self.db.execute("SELECT 1 FROM test WHERE id = ?", (tid,)).fetchone():
            tid = make_id("tst")
        term = str(t.get("term")) if str(t.get("term")) in TERMS else "1"
        updated = tidy(t.get("updated"), 40) or iso(now())

        def work():
            self.db.execute("INSERT INTO test(id, class_id, title, subject, term, tos, sets, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                            (tid, cid, tidy(t.get("title"), 200), tidy(t.get("subject"), 100), term, t.get("tos") if t.get("tos") in ("yes", "no") else "", sets, updated))
            for pos, p in enumerate(parts):
                self.db.execute("INSERT INTO test_part(id, test_id, pos, type, count, points, choices, tag_style, pool_size, use_once) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (p[0], tid, pos, *p[1:]))
            for n, answer, sp in key_rows:
                self.db.execute("INSERT INTO test_key(test_id, item_no, answer, special) VALUES (?, ?, ?, ?)", (tid, n, answer, sp))
            for letter, pid, perm in orders:
                self.db.execute("INSERT INTO test_set_order(test_id, set_no, part_id, perm) VALUES (?, ?, ?, ?)", (tid, letter, pid, perm))
            for pos, (cid2, name, code, level, items) in enumerate(comps):
                self.db.execute("INSERT INTO test_competency(id, test_id, pos, name, code, level, items) VALUES (?, ?, ?, ?, ?, ?, ?)", (cid2, tid, pos, name, code, level, items))
            return tid
        if self.unit("tests", where, work):
            self.test_ids[t["id"]] = tid
            self.test_class[tid] = cid
            self.test_sets[tid] = sets
            self.rep.imported["tests"] += 1

    # ---- scores and scans
    def add_score(self, s):
        where = f"Saved sheet {tidy(s.get('id'), 60)}"
        tid, lid = self.test_ids.get(s.get("testId")), self.learner_ids.get(s.get("learnerId"))
        if tid is None or lid is None:
            return None     # build() already counted it
        if self.test_class[tid] != self.class_of_learner[lid]:
            return self.rep.skip("scores", where, "Its learner and its test are in different classes.")
        letter = s.get("set") if s.get("set") in ("A", "B", "C", "D") and "ABCD".index(s.get("set")) < self.test_sets[tid] else ""
        score = num(s.get("score"))
        pages = []
        for k, p in (s.get("pages") if isinstance(s.get("pages"), dict) else {}).items():
            if not (isinstance(k, str) and k.isascii() and k.isdigit() and 1 <= int(k) <= 20 and isinstance(p, dict)):
                self.rep.problem(where, f"A page entry '{tidy(k, 10)}' is not a page 1 to 20; it was dropped.")
                continue
            pages.append((int(k), num(p.get("score")), num(p.get("total")) or 0.0, tidy(re.split(r"[\\/]", str(p.get("file") or ""))[-1], 255), tidy(p.get("at"), 40) or iso(now()), int(bool(p.get("look")))))
        answers = []
        for k, a in (s.get("answers") if isinstance(s.get("answers"), dict) else {}).items():
            if not (isinstance(k, str) and k.isascii() and k.isdigit() and 1 <= int(k) <= 100 and isinstance(a, dict)):
                self.rep.problem(where, f"An answer entry '{tidy(k, 10)}' is not an item 1 to 100; it was dropped.")
                continue
            ok = a.get("ok")
            answers.append((int(k), tidy(a.get("a"), 10), tidy(a.get("st"), 20), None if not isinstance(ok, bool) else int(ok), int(bool(a.get("fx")))))
        sid = clean_id(s.get("id"))
        if not sid or sid in self.used["score"]:
            sid = make_id("sc")
        self.used["score"].add(sid)

        def work():
            self.db.execute("INSERT INTO score(id, test_id, learner_id, set_no, score, total, complete, status, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (sid, tid, lid, letter, score, num(s.get("total")) or 0.0, int(bool(s.get("complete"))), "check" if s.get("status") == "check" else "ok", tidy(s.get("updated"), 40) or iso(now())))
            for p in pages:
                self.db.execute("INSERT INTO score_page(score_id, page, score, total, file, at, look) VALUES (?, ?, ?, ?, ?, ?, ?)", (sid, *p))
            for a in answers:
                self.db.execute("INSERT INTO score_answer(score_id, item_no, answer, state, correct, fixed) VALUES (?, ?, ?, ?, ?, ?)", (sid, *a))
            return sid
        if self.unit("scores", where, work):
            self.rep.imported["scores"] += 1

    def add_scan(self, s):
        where = f"Scan {tidy(s.get('id'), 60)}"
        tid = self.test_ids.get(s.get("testId"))
        if tid is None:
            return None
        sid = clean_id(s.get("id"))
        if not sid:
            return self.rep.skip("scans", where, "Its id is not usable.")
        try:
            data = json.dumps(s, ensure_ascii=False, allow_nan=False)
        except (TypeError, ValueError):
            return self.rep.skip("scans", where, "Its data cannot be kept.")
        if len(data) > 500_000:
            return self.rep.skip("scans", where, "Its data is too long.")

        def work():
            self.db.execute("INSERT INTO scan(id, test_id, data) VALUES (?, ?, ?)", (sid, tid, data))
            return sid
        if self.unit("scans", where, work):
            self.rep.imported["scans"] += 1

    # ---- class records (ecr:<class>:<subject> in meta)
    def add_ecr(self, rec, old_id):
        subject = tidy(rec.get("subject"), 100)
        where = f"Class record '{subject or old_id}'"
        cid = self.class_ids.get(rec.get("classId"))
        if cid is None:
            return None
        if not subject:
            return self.rep.skip("ecr", where, "It has no subject.")
        if any(casefold(r[0]) == casefold(subject) for r in self.db.execute("SELECT subject FROM ecr_record WHERE class_id = ?", (cid,))):
            return self.rep.skip("ecr", where, "The class already has a record for this subject.")
        preset = rec.get("preset") if rec.get("preset") in PRESETS or rec.get("preset") == "custom" else "custom"
        if preset in PRESETS:
            weights, split = PRESETS[preset]
        else:
            weights, split = self._numbers(rec.get("weights"), 3, where, "weights", [20, 50, 30]), self._numbers(rec.get("split"), 3, where, "split", [30, 30, 40])
        used = [t for t in TERMS if not isinstance(rec.get("termsUsed"), list) or t in rec["termsUsed"]] or list(TERMS)
        parts, seen = [], set()
        for p in (rec.get("parts") if isinstance(rec.get("parts"), list) else [])[:20]:
            name = tidy(p, 60)
            if name and casefold(name) not in seen:
                seen.add(casefold(name)); parts.append(name)
        tests_here = {tid for tid, c in self.test_class.items() if c == cid}
        columns, cells = [], []
        for term, sheet in (rec.get("terms") if isinstance(rec.get("terms"), dict) else {}).items():
            if term not in TERMS or not isinstance(sheet, dict):
                continue
            for comp, cols in (sheet.get("cols") if isinstance(sheet.get("cols"), dict) else {}).items():
                if comp not in ECR_COMPS or not isinstance(cols, list):
                    self.rep.problem(where, f"A column group '{tidy(comp, 12)}' is not part of a class record; it was dropped.")
                    continue
                for i, c in enumerate(cols[:20]):
                    c = c if isinstance(c, dict) else {}
                    hps_raw = c.get("hps")
                    hps = num(hps_raw, 0, ECR_BIG, exclusive_low=True)
                    if hps_raw not in ("", None) and hps is None:
                        self.rep.problem(where, f"The highest possible score '{tidy(hps_raw, 12)}' of a column is not a number above 0; it was left empty.")
                    link = self.test_ids.get(c.get("testId")) if c.get("testId") else None
                    if c.get("testId") and link not in tests_here:
                        self.rep.problem(where, "A column was linked to a test that is gone or in another class; the link was removed.")
                        link = None
                    title = tidy(c.get("title"), 100)
                    if hps is not None or title or link:
                        columns.append((term, comp, i, "" if hps is None else str(int(hps) if hps == int(hps) else round(hps, 2)), title, link))
            for old_lid, mine in (sheet.get("scores") if isinstance(sheet.get("scores"), dict) else {}).items():
                lid = self.learner_ids.get(old_lid)
                if lid is None or self.class_of_learner[lid] != cid or not isinstance(mine, dict):
                    self.rep.problem(where, "Scores of a learner who is not in this class were not moved.")
                    continue
                for cell, value in mine.items():
                    m = re.fullmatch(r"([a-z]{2,3})(\d{1,2})", cell) if isinstance(cell, str) else None
                    v = num(value, 0, ECR_BIG)
                    if not m or m.group(1) not in ECR_COMPS or v is None:
                        self.rep.problem(where, f"A score '{tidy(value, 12)}' in '{tidy(cell, 12)}' is not usable; it was dropped.")
                        continue
                    v = round(v, 2)
                    cells.append((term, lid, m.group(1), int(m.group(2)), str(int(v) if v == int(v) else v)))
        eid = self.claim("ecr", None, "ecr")

        def work():
            self.db.execute("INSERT INTO ecr_record(id, class_id, subject, preset, weights, split, terms_used, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                            (eid, cid, subject, preset, json.dumps(weights), json.dumps(split), json.dumps(used), json.dumps(parts, ensure_ascii=False)))
            for col in columns:
                self.db.execute("INSERT OR REPLACE INTO ecr_column(ecr_id, term, comp_key, col_no, hps, title, test_id) VALUES (?, ?, ?, ?, ?, ?, ?)", (eid, *col))
            for cell in cells:
                self.db.execute("INSERT OR REPLACE INTO ecr_score(ecr_id, term, learner_id, comp_key, col_no, value) VALUES (?, ?, ?, ?, ?, ?)", (eid, *cell))
            return eid
        if self.unit("ecr", where, work):
            self.rep.imported["ecr"] += 1

    def _numbers(self, value, count, where, what, default):
        if value is None:
            return default
        ok = isinstance(value, list) and len(value) == count and all(num(v, 0, 100) is not None for v in value) and abs(sum(num(v) for v in value) - 100) <= 0.001
        if not ok:
            self.rep.problem(where, f"The {what} did not add up to 100; the usual ones were used.")
            return default
        return [int(num(v)) if num(v) == int(num(v)) else num(v) for v in value]

    # ---- descriptive records (ecd:<class>:<subject> in meta)
    def add_desc(self, rec, old_id):
        subject = tidy(rec.get("subject"), 100)
        where = f"Descriptive record '{subject or old_id}'"
        cid = self.class_ids.get(rec.get("classId"))
        if cid is None:
            return None
        if not subject:
            return self.rep.skip("desc", where, "It has no subject.")
        if any(casefold(r[0]) == casefold(subject) for r in self.db.execute("SELECT subject FROM desc_record WHERE class_id = ?", (cid,))):
            return self.rep.skip("desc", where, "The class already has a record for this subject.")
        used = [t for t in TERMS if not isinstance(rec.get("termsUsed"), list) or t in rec["termsUsed"]] or list(TERMS)
        comps, marks = [], []
        for term, sheet in (rec.get("terms") if isinstance(rec.get("terms"), dict) else {}).items():
            if term not in TERMS or not isinstance(sheet, dict):
                continue
            ids, names = set(), set()
            for c in (sheet.get("comps") if isinstance(sheet.get("comps"), list) else [])[:30]:
                c = c if isinstance(c, dict) else {}
                cid2, name = clean_id(c.get("id")), tidy(c.get("name"), 300)
                if not cid2 or not name or cid2 in ids or casefold(name) in names:
                    self.rep.problem(where, f"A competency '{name[:30]}' in term {term} is empty or repeated; it was dropped.")
                    continue
                ids.add(cid2); names.add(casefold(name)); comps.append((term, cid2, len(ids) - 1, name))
            for old_lid, mine in (sheet.get("marks") if isinstance(sheet.get("marks"), dict) else {}).items():
                lid = self.learner_ids.get(old_lid)
                if lid is None or self.class_of_learner[lid] != cid or not isinstance(mine, dict):
                    self.rep.problem(where, "Marks of a learner who is not in this class were not moved.")
                    continue
                for comp_id, code in mine.items():
                    if comp_id in ids and code in LEVEL_CODES:
                        marks.append((term, comp_id, lid, code))
                    else:
                        self.rep.problem(where, "A mark for a missing competency or with an unknown level was dropped.")
        did = self.claim("desc", None, "ecd")

        def work():
            self.db.execute("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES (?, ?, ?, ?)", (did, cid, subject, json.dumps(used)))
            for term, comp_id, pos, name in comps:
                self.db.execute("INSERT INTO desc_competency(desc_id, term, comp_id, pos, name) VALUES (?, ?, ?, ?, ?)", (did, term, comp_id, pos, name))
            for term, comp_id, lid, code in marks:
                self.db.execute("INSERT INTO desc_mark(desc_id, term, comp_id, learner_id, level) VALUES (?, ?, ?, ?, ?)", (did, term, comp_id, lid, code))
            return did
        if self.unit("desc", where, work):
            self.rep.imported["desc"] += 1


# ---------------------------------------------------------------- the whole conversion
def school_row(profile):
    """The fields of app.db `school` from the old profile; a logo data URL becomes bytes (PNG or JPEG, up to 1 MB)."""
    p = profile if isinstance(profile, dict) else {}
    sid = tidy(p.get("schoolId"), 40)
    row = {"school_name": tidy(p.get("schoolName"), 200), "school_id": sid if re.search(r"[0-9]", sid) else "", "division": tidy(p.get("division"), 120),
           "district": tidy(p.get("district"), 120), "school_head": tidy(p.get("schoolHead"), 120),
           "school_head_designation": tidy(p.get("schoolHeadDesignation"), 120),
           "region": tidy(p.get("region"), 120), "region_code": tidy(p.get("regionCode"), 20), "province": tidy(p.get("province"), 120),
           "province_code": tidy(p.get("provinceCode"), 20), "city": tidy(p.get("city"), 120), "city_code": tidy(p.get("cityCode"), 20),
           "barangay": tidy(p.get("barangay"), 120), "street": tidy(p.get("street") or ("" if "street" in p else p.get("address")), 200), "logo": None, "logo_type": None}
    m = re.fullmatch(r"data:(image/png|image/jpeg);base64,([A-Za-z0-9+/=\s]+)", str(p.get("logo") or ""))
    if m:
        try:
            blob = base64.b64decode(m.group(2), validate=False)
            if 0 < len(blob) <= 1_048_576:
                row["logo"], row["logo_type"] = blob, m.group(1)
        except ValueError:
            pass
    return row


def build(data, make_year_file, rep):
    """Builds every year file. `make_year_file(label)` returns (path). Returns {label: path}, the school row, settings, current label.
    Raises if a count does not match; the caller removes the files then."""
    profile = next((p for p in data["profile"] if isinstance(p, dict) and p.get("id") == "school"), {})
    for p in data["profile"]:
        if isinstance(p, dict) and p.get("id") != "school":
            rep.notes.append(f"A profile entry '{tidy(p.get('id'), 30)}' is not used by Katuwang any more and was not moved.")
    meta = {m["id"]: m.get("value") for m in data["meta"] if isinstance(m, dict) and isinstance(m.get("id"), str)}
    ecr_rows = [(k, v) for k, v in meta.items() if k.startswith("ecr:")]
    desc_rows = [(k, v) for k, v in meta.items() if k.startswith("ecd:")]
    rep.legacy.update(classes=len(data["classes"]), learners=len(data["learners"]), tests=len(data["tests"]), scores=len(data["scores"]),
                      scans=len(data["scans"]), ecr=len(ecr_rows), desc=len(desc_rows))

    fallback = tidy(profile.get("schoolYear"), 9)
    if label_problem(fallback):
        fallback = default_label()
    teacher = (tidy(profile.get("teacherName"), 120), tidy(profile.get("designation"), 120))

    classes_by_label = {}
    for c in data["classes"]:
        if not isinstance(c, dict) or not isinstance(c.get("id"), str):
            rep.skip("classes", "A class entry", "It has no id.")
            continue
        label = tidy(c.get("schoolYear"), 9)
        if label_problem(label):
            rep.problem(f"Class {tidy(c.get('section'), 30)}", f"Its school year '{tidy(c.get('schoolYear'), 12)}' is not like 2026-2027; it was put in {fallback}.")
            label = fallback
        classes_by_label.setdefault(label, []).append(c)
    labels = set(classes_by_label)
    if label_problem(tidy(profile.get("schoolYear"), 9)) is None:
        labels.add(tidy(profile.get("schoolYear"), 9))
    if not labels and (data["learners"] or data["tests"] or ecr_rows):
        labels.add(fallback)

    years, class_label, state = {}, {}, {}
    old_class_year = {}
    for label in sorted(labels):
        path = make_year_file(label)
        db = connect(path)
        years[label] = (path, db)
        db.execute("BEGIN IMMEDIATE")
        db.execute("UPDATE teacher SET teacher_name = ?, designation = ? WHERE id = 1", teacher)
        y = Year(db, rep)
        state[label] = y
        seen = set()
        for c in classes_by_label.get(label, []):
            y.add_class(c, seen)
            old_class_year[c["id"]] = label
    try:
        learner_year = {}
        for l in data["learners"]:
            label = old_class_year.get(l.get("classId")) if isinstance(l, dict) else None
            if label is None or l.get("classId") not in state[label].class_ids:
                rep.skip("learners", f"Learner {tidy((l or {}).get('lastName') if isinstance(l, dict) else '', 30)}", "Its class is not in the moved data.")
                continue
            state[label].add_learner(l)
            learner_year[l["id"]] = label
        test_year = {}
        for t in data["tests"]:
            label = old_class_year.get(t.get("classId")) if isinstance(t, dict) else None
            if label is None or t.get("classId") not in state[label].class_ids:
                rep.skip("tests", f"Test {tidy((t or {}).get('title') if isinstance(t, dict) else '', 30)}", "Its class is not in the moved data.")
                continue
            state[label].add_test(t)
            test_year[t["id"]] = label
        for s in data["scores"]:
            label = test_year.get(s.get("testId")) if isinstance(s, dict) else None
            if label is None or learner_year.get(s.get("learnerId")) != label:
                rep.skip("scores", f"Saved sheet {tidy((s or {}).get('id') if isinstance(s, dict) else '', 40)}", "Its test or its learner is not in the moved data, or they are in different years.")
                continue
            state[label].add_score(s)
        for s in data["scans"]:
            label = test_year.get(s.get("testId")) if isinstance(s, dict) else None
            if label is None:
                rep.skip("scans", f"Scan {tidy((s or {}).get('id') if isinstance(s, dict) else '', 40)}", "Its test is not in the moved data.")
                continue
            state[label].add_scan(s)
        for kind, rows, adder in (("ecr", ecr_rows, "add_ecr"), ("desc", desc_rows, "add_desc")):
            for old_id, rec in rows:
                label = old_class_year.get(rec.get("classId")) if isinstance(rec, dict) else None
                if label is None or rec.get("classId") not in state[label].class_ids:
                    rep.skip(kind, f"Record {tidy(old_id, 50)}", "Its class is not in the moved data.")
                    continue
                getattr(state[label], adder)(rec, old_id)

        current = tidy(profile.get("schoolYear"), 9)
        current = current if current in labels else (max(labels) if labels else "")
        settings, prefs = {}, {}
        maps_class = {old: new for y in state.values() for old, new in y.class_ids.items()}
        maps_test = {old: new for y in state.values() for old, new in y.test_ids.items()}
        for key, value in meta.items():
            if key.startswith(("ecr:", "ecd:")):
                continue
            if key in APP_SETTINGS:
                settings[key] = value
            elif key in YEAR_PREFS:
                if key == "classId":
                    value = maps_class.get(value)
                elif key == "printTest":
                    value = maps_test.get(value)
                elif key == "ecrLast" and isinstance(value, dict):
                    value = {**value, "classId": maps_class.get(value.get("classId"), "")}
                if value is not None:
                    prefs[key] = value
            elif key in BROWSER_ONLY:
                rep.notes.append(f"'{key}' is kept in each browser now, not in the database.")
            else:
                rep.problem(f"Setting '{tidy(key, 40)}'", "It is not used by this version of Katuwang and was not moved (it stays in the backup copy).")
        if current and prefs:
            for key, value in prefs.items():
                try:
                    encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
                except (TypeError, ValueError):
                    continue
                if 1 <= len(key) <= 60 and len(encoded) <= 10_000:
                    state[current].db.execute("INSERT INTO pref(key, value) VALUES (?, ?)", (key, encoded))
        for label, (path, db) in years.items():
            db.execute("COMMIT")
            problems = db.execute("PRAGMA foreign_key_check").fetchall()
            if problems or db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise RuntimeError(f"The new file for {label} did not pass its own check; nothing was changed.")
        # the numbers must agree: what was read = what was moved + what was skipped, and the files hold exactly what was moved
        for store in STORES:
            if rep.legacy[store] != rep.imported[store] + rep.skipped[store]:
                raise RuntimeError(f"The count of {store} does not add up ({rep.legacy[store]} read, {rep.imported[store]} moved, {rep.skipped[store]} skipped); nothing was changed.")
            held = sum(db.execute(f"SELECT count(*) FROM {TABLE_OF[store]}").fetchone()[0] for _, db in years.values())   # table names are the fixed ones above
            if held != rep.imported[store]:
                raise RuntimeError(f"The new files hold {held} {store}, expected {rep.imported[store]}; nothing was changed.")
    finally:
        for _, db in years.values():
            try:
                if db.in_transaction:
                    db.execute("ROLLBACK")
            except sqlite3.Error:
                pass
            db.close()
    return {label: p for label, (p, _) in years.items()}, school_row(profile), settings, current


# ---------------------------------------------------------------- run it
def legacy_path():
    return Path(current_app.config["DATABASE"])


def already_done(app_db):
    return get_setting(app_db, "legacyMigrated", None)


def preview():
    """A dry run: everything is built in a temporary folder and thrown away. Returns the report."""
    data = read_legacy(legacy_path())
    rep = Report()
    with tempfile.TemporaryDirectory() as folder:
        counter = iter(range(1, 10000))

        def make(label):
            p = Path(folder) / f"sy-{next(counter):04d}.db"
            create_year_file(p)
            return p
        files, school, settings, current = build(data, make, rep)
        return {"years": sorted(files), "current": current, "school": bool(school["school_name"]), "settings": sorted(settings), **rep.as_dict()}


def run():
    app_db = get_app_db()
    if already_done(app_db):
        raise YearError("already_migrated", "The old data was already moved. Nothing was changed.", 409)
    data = read_legacy(legacy_path())
    rep = Report()
    created = []
    stamp = now().strftime("%Y%m%d-%H%M%S")
    folder = backups_dir()
    if legacy_path().exists():
        src = sqlite3.connect(legacy_path())
        try:
            backup_database(src, folder / f"legacy-before-accounts-{stamp}.db")
        finally:
            src.close()
    backup_database(app_db, folder / f"app-before-legacy-{stamp}.db")
    names = {}
    try:
        app_db.execute("BEGIN IMMEDIATE")
        try:
            def make(label):
                file_name = next_file_name(app_db)
                path = year_path(file_name)
                create_year_file(path)
                created.append(path)
                names[label] = file_name
                return path
            files, school, settings, current = build(data, make, rep)
            empty = not files and not school["school_name"] and not settings
            if empty:
                app_db.execute("ROLLBACK")
                return {"status": "empty", **rep.as_dict()}
            ids = {}
            for label in sorted(files):
                app_db.execute("INSERT INTO school_year(label, file, status, carried_from, created_at) VALUES (?, ?, 'active', NULL, ?)", (label, names[label], iso(now())))
                ids[label] = app_db.execute("SELECT id FROM school_year WHERE label = ?", (label,)).fetchone()[0]
            cols = list(school)
            app_db.execute(f"INSERT INTO school(id, {', '.join(cols)}, updated_at) VALUES (1, {', '.join('?' * len(cols))}, ?) "
                           f"ON CONFLICT(id) DO UPDATE SET {', '.join(f'{c} = excluded.{c}' for c in cols)}, updated_at = excluded.updated_at",
                           (*school.values(), iso(now())))    # column names are the fixed keys of school_row()
            for key, value in settings.items():
                try:
                    encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
                except (TypeError, ValueError):
                    rep.problem(f"Setting '{key}'", "Its value cannot be kept; it was not moved.")
                    continue
                if len(encoded) <= 200_000:
                    app_db.execute("INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, encoded))
            if current:
                app_db.execute("INSERT INTO setting(key, value) VALUES ('currentYear', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (str(ids[current]),))
            summary = {"at": iso(now()), "years": sorted(files), "imported": rep.imported, "skipped": rep.skipped}
            app_db.execute("INSERT INTO setting(key, value) VALUES ('legacyMigrated', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(summary),))
            audit(app_db, "import", f"Old data moved into {len(files)} school year(s)")
            app_db.execute("COMMIT")
        except BaseException:
            if app_db.in_transaction:
                app_db.execute("ROLLBACK")
            raise
    except BaseException:
        for p in created:
            for f in sibling_files(p):
                f.unlink(missing_ok=True)       # a half-made year must not stay behind
        raise
    return {"status": "done", "years": sorted(files), "current": current, **rep.as_dict(), "backup": f"legacy-before-accounts-{stamp}.db"}


@legacy_api.errorhandler(YearError)
def _year_error(e):
    return error(e.code, e.message, e.status)


@legacy_api.errorhandler(RuntimeError)
def _runtime_error(e):
    return error("migration_stopped", str(e), 409)


@legacy_api.get("/legacy")
def preview_route():
    done = already_done(get_app_db())
    if done:
        return jsonify({"status": "done", **done})
    return jsonify({"status": "preview", **preview()})


@legacy_api.post("/legacy")
def run_route():
    return jsonify(run())
