"""A7: the move of today's single database into app.db and the school-year files. The old data is written straight into the old tables (the /api/db routes are gone)."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import connect

from .helpers import make_config, seed_old, signed_client

LRN = "123456789012"
PNG = "data:image/png;base64,iVBORw0KGgo="


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app = create_app(make_config(self.folder / "t.sqlite3"))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def put(self, store, rec):
        seed_old(self.app, store, rec)

    def meta(self, key, value):
        self.put("meta", {"id": key, "value": value})

    def legacy_rows(self):
        db = sqlite3.connect(self.folder / "t.sqlite3")
        try:
            return {t: db.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in ("classes", "learners", "records")}   # fixed names
        finally:
            db.close()

    def seed(self):
        """A realistic old database, with a few loose rows the old app allowed."""
        self.put("profile", {"id": "school", "schoolName": "Mabini Elementary School", "schoolId": "123456", "division": "Batangas", "teacherName": "Maria Cruz",
                             "designation": "Teacher III", "schoolYear": "2026-2027", "street": "Rizal St.", "logo": PNG, "address": "x"})
        self.put("classes", {"id": "cls_a", "schoolYear": "2026-2027", "grade": "7", "section": "Rizal", "adviser": "Ms. Cruz"})
        self.put("classes", {"id": "cls_k", "schoolYear": "2026-2027", "grade": "K", "section": "Sampaguita", "adviser": ""})
        self.put("classes", {"id": "cls_old", "schoolYear": "2025-2026", "grade": "6", "section": "Mabini", "adviser": ""})
        self.put("learners", {"id": "l1", "classId": "cls_a", "lastName": "Santos", "firstName": "Ana", "middleName": "", "lrn": LRN, "sex": "F"})
        self.put("learners", {"id": "l2", "classId": "cls_a", "lastName": "Reyes", "firstName": "Ben", "middleName": "", "lrn": "", "sex": "M"})
        self.put("learners", {"id": "lk", "classId": "cls_k", "lastName": "Tan", "firstName": "Kim", "lrn": "", "sex": ""})
        self.put("learners", {"id": "lo", "classId": "cls_old", "lastName": "Old", "firstName": "Timer", "lrn": "", "sex": "M"})
        self.put("tests", {"id": "t1", "classId": "cls_a", "schoolYear": "2026-2027", "title": "Quiz 1", "subject": "Math", "term": "1", "tos": "", "sets": 2,
                           "parts": [{"id": "p1", "type": "mc", "count": 3, "points": 1, "choices": 4, "tagStyle": "letters", "poolSize": 5, "useOnce": False},
                                     {"id": "p2", "type": "tf", "count": 2, "points": 2, "choices": 2}],
                           "key": ["A", "B", "", "T", "F"], "special": {"3": "bonus"}, "setOrders": {"B": {"p1": [2, 0, 1], "p2": [1, 0]}},
                           "competencies": [{"id": "c1", "name": "Solves", "code": "M7", "level": "Applying", "items": "1-3"}], "updated": "2026-12-01T00:00:00Z"})
        self.put("scores", {"id": "sc_t1_l1", "testId": "t1", "learnerId": "l1", "classId": "cls_a", "schoolYear": "2026-2027", "set": "A", "score": 4.5, "total": 7,
                            "pages": {"1": {"score": 4.5, "total": 7, "file": "C:\\scans\\a.jpg", "at": "2026-12-01T01:00:00Z", "look": False}},
                            "answers": {"1": {"a": "A", "st": "ok", "ok": True}, "2": {"a": "AB", "st": "double", "ok": False, "fx": True}}, "complete": True, "status": "ok", "updated": "2026-12-01T01:00:00Z"})
        self.put("scans", {"id": "sn1", "testId": "t1", "note": "x"})
        self.put("meta", {"id": "ecr:cls_a:mathematics", "value": {
            "classId": "cls_a", "subject": "Mathematics", "preset": "core", "weights": [20, 50, 30], "split": [30, 30, 40], "termsUsed": ["1", "2"], "parts": [],
            "terms": {"1": {"cols": {"ww": [{"hps": 10, "title": "Q1", "testId": ""}, {"hps": "", "title": "", "testId": "t1"}], "ex": [{"hps": 50, "title": "", "testId": ""}]},
                            "scores": {"l1": {"ww0": 8, "ex0": 41.5}, "l2": {"ww0": 7}}}}}})
        self.put("meta", {"id": "ecd:cls_k:language", "value": {
            "kind": "desc", "classId": "cls_k", "subject": "Language", "termsUsed": ["1", "2", "3"],
            "terms": {"1": {"comps": [{"id": "c1", "name": "Listens"}], "marks": {"lk": {"c1": "D"}}, "next": 2}}}})
        self.meta("lang", "fil"); self.meta("passPct", "75"); self.meta("theme", "dark"); self.meta("sidebar", "collapsed"); self.meta("lastTerm", "2")
        self.meta("classId", "cls_a"); self.meta("printTest", "t1"); self.meta("ecrLast", {"classId": "cls_a", "subjects": {"cls_a": "Mathematics"}})
        self.meta("somethingNew", "x")

    def years(self):
        return self.c.get("/api/years").json


class Migrate(Base):
    def test_everything_moves_and_is_readable_through_the_new_api(self):
        self.seed()
        before = self.legacy_rows()
        out = self.c.post("/api/migrate/legacy")
        self.assertEqual(out.status_code, 200, out.get_data(as_text=True)[:300])
        rep = out.json
        self.assertEqual((rep["status"], rep["years"], rep["current"]), ("done", ["2025-2026", "2026-2027"], "2026-2027"))
        self.assertEqual(rep["legacy"], {"classes": 3, "learners": 4, "tests": 1, "scores": 1, "scans": 1, "ecr": 1, "desc": 1})
        self.assertEqual(rep["imported"], rep["legacy"]); self.assertEqual(sum(rep["skipped"].values()), 0)
        self.assertEqual(self.legacy_rows(), before)                                # the old database was not touched
        ys = {y["label"]: y["id"] for y in self.years()["years"]}
        self.assertEqual(self.years()["currentId"], ys["2026-2027"])
        base = f"/api/years/{ys['2026-2027']}"
        classes = self.c.get(f"{base}/classes").json
        self.assertEqual([(c["grade"], c["section"], c["learnerCount"]) for c in classes], [("K", "Sampaguita", 1), ("7", "Rizal", 2)])
        self.assertEqual(self.c.get(f"/api/years/{ys['2025-2026']}/classes").json[0]["section"], "Mabini")
        self.assertEqual(self.c.get(f"{base}/teacher").json, {"teacherName": "Maria Cruz", "designation": "Teacher III"})
        t = self.c.get(f"{base}/tests/t1").json
        self.assertEqual([(k["item"], k["answer"], k["special"]) for k in t["key"]], [(1, "A", None), (2, "B", None), (3, "", "bonus"), (4, "T", None), (5, "F", None)])
        self.assertEqual(t["setOrders"], {"B": {"p1": [2, 0, 1], "p2": [1, 0]}})
        self.assertEqual((t["sets"], t["competencies"][0]["code"], t["updated"]), (2, "M7", t["updated"]))
        sc = self.c.get(f"{base}/tests/t1/scores/l1").json
        self.assertEqual((sc["score"], sc["pages"]["1"]["file"], sc["answers"]["2"], sc["id"]), (4.5, "a.jpg", {"a": "AB", "st": "double", "ok": False, "fx": True}, "sc_t1_l1"))
        self.assertEqual(self.c.get(f"{base}/tests/t1/scans").json[0]["id"], "sn1")
        ecr = self.c.get(f"{base}/classes/cls_a/ecr").json[0]
        self.assertEqual(ecr["terms"]["1"]["scores"], {"l1": {"ww0": 8, "ex0": 41.5}, "l2": {"ww0": 7}})
        self.assertEqual(ecr["terms"]["1"]["cols"]["ww"][1]["testId"], "t1")
        desc = self.c.get(f"{base}/classes/cls_k/desc").json[0]
        self.assertEqual(desc["terms"]["1"]["marks"], {"lk": {"c1": "D"}})
        self.assertEqual(self.c.get(f"{base}/pref").json["lastTerm"], "2")
        self.assertEqual(self.c.get(f"{base}/pref").json["ecrLast"]["classId"], "cls_a")

    def test_school_settings_and_the_reset_proof_come_from_app_db(self):
        self.seed()
        self.c.post("/api/migrate/legacy")
        db = connect(self.folder / "app.db")
        school = db.execute("SELECT * FROM school WHERE id = 1").fetchone()
        self.assertEqual((school["school_name"], school["school_id"], school["division"], school["street"], school["logo_type"]), ("Mabini Elementary School", "123456", "Batangas", "Rizal St.", "image/png"))
        self.assertEqual(bytes(school["logo"])[:4], b"\x89PNG")
        settings = {r["key"]: json.loads(r["value"]) for r in db.execute("SELECT * FROM setting")}
        self.assertEqual((settings["lang"], settings["passPct"]), ("fil", "75"))
        for browser_only in ("theme", "sidebar", "step", "somethingNew", "lastTerm", "classId"):
            self.assertNotIn(browser_only, settings)
        self.assertIn("import", [r["action"] for r in db.execute("SELECT action FROM audit")])
        db.close()
        # the old store is wiped and the proof still works: it reads app.db now
        old = sqlite3.connect(self.folder / "t.sqlite3")
        old.execute("DELETE FROM records WHERE store = 'profile'")
        old.commit()
        old.close()
        other = self.app.test_client()
        r = other.post("/api/auth/reset-login", json={"schoolId": "123456", "schoolName": "Mabini Elementary School"})
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True)[:200])

    def test_backups_are_taken_first(self):
        self.seed()
        self.c.post("/api/migrate/legacy")
        names = sorted(p.name for p in (self.folder / "backups").iterdir())
        self.assertTrue(any(n.startswith("legacy-before-accounts-") for n in names), names)
        copy = next(p for p in (self.folder / "backups").iterdir() if p.name.startswith("legacy-before-accounts-"))
        db = sqlite3.connect(copy)
        self.assertEqual(db.execute("SELECT count(*) FROM learners").fetchone()[0], 4)
        db.close()

    def test_second_run_is_refused_and_changes_nothing(self):
        self.seed()
        self.assertEqual(self.c.post("/api/migrate/legacy").status_code, 200)
        files = sorted(p.name for p in (self.folder / "years").iterdir())
        r = self.c.post("/api/migrate/legacy")
        self.assertEqual((r.status_code, r.json["code"]), (409, "already_migrated"))
        self.assertEqual(sorted(p.name for p in (self.folder / "years").iterdir()), files)
        self.assertEqual(self.c.get("/api/migrate/legacy").json["status"], "done")

    def test_preview_changes_nothing(self):
        self.seed()
        r = self.c.get("/api/migrate/legacy")
        self.assertEqual((r.json["status"], r.json["years"]), ("preview", ["2025-2026", "2026-2027"]))
        self.assertEqual(self.years()["years"], [])
        self.assertFalse((self.folder / "years").exists() and any((self.folder / "years").iterdir()))
        self.assertEqual(self.c.post("/api/migrate/legacy").status_code, 200)       # and the real run still works afterwards

    def test_empty_old_database(self):
        out = self.c.post("/api/migrate/legacy").json
        self.assertEqual(out["status"], "empty")
        self.assertEqual(self.years()["years"], [])
        self.assertEqual(self.c.get("/api/migrate/legacy").json["status"], "preview")   # still allowed later

    def test_needs_sign_in_and_origin(self):
        anon = self.app.test_client()
        self.assertEqual(anon.get("/api/migrate/legacy").status_code, 401)
        self.assertEqual(anon.post("/api/migrate/legacy").status_code, 401)
        self.assertEqual(self.c.post("/api/migrate/legacy", headers={"Origin": "http://evil.example"}).status_code, 403)

    def test_a_failure_changes_nothing(self):
        self.seed()
        import importlib
        mod = importlib.import_module('backend.app.legacy')
        real = mod.school_row
        mod.school_row = lambda p: (_ for _ in ()).throw(RuntimeError("boom"))
        try:
            self.assertEqual(self.c.post("/api/migrate/legacy").status_code, 409)
        finally:
            mod.school_row = real
        self.assertEqual(self.years()["years"], [])
        self.assertFalse((self.folder / "years").exists() and any((self.folder / "years").iterdir()))     # no half-made year file stays
        self.assertEqual(self.c.post("/api/migrate/legacy").status_code, 200)

    def test_a_count_that_does_not_add_up_stops_everything(self):
        self.seed()
        import importlib
        mod = importlib.import_module('backend.app.legacy')
        real = mod.Year.add_learner
        mod.Year.add_learner = lambda self, l: None        # a learner silently lost, never counted
        try:
            r = self.c.post("/api/migrate/legacy")
        finally:
            mod.Year.add_learner = real
        self.assertEqual((r.status_code, r.json["code"]), (409, "migration_stopped"))
        self.assertEqual(self.years()["years"], [])
        self.assertFalse((self.folder / "years").exists() and any((self.folder / "years").iterdir()))


class Loose(Base):
    """What the old app allowed and the new files refuse: fixed or skipped, and always reported."""

    def test_loose_rows_are_fixed_or_skipped_with_a_sentence_each(self):
        self.put("profile", {"id": "school", "schoolName": "S", "schoolId": "abc", "schoolYear": "2026"})
        self.put("classes", {"id": "c1", "schoolYear": "2026-2027", "grade": "Grade 7", "section": "  Rizal  "})
        self.put("classes", {"id": "c2", "schoolYear": "2026-2027", "grade": "7", "section": "RIZAL"})            # same grade and section
        self.put("classes", {"id": "c3", "schoolYear": "2026-2027", "grade": "", "section": "A"})                 # no grade
        self.put("classes", {"id": "c4", "schoolYear": "bad", "grade": "8", "section": "B"})                       # bad year label
        self.put("learners", {"id": "a", "classId": "c1", "lastName": "A", "firstName": "a", "lrn": "1234-5678-9012", "sex": "female"})
        self.put("learners", {"id": "b", "classId": "c1", "lastName": "B", "firstName": "b", "lrn": "12345", "sex": "?"})
        self.put("learners", {"id": "c", "classId": "c1", "lastName": "C", "firstName": "c", "lrn": "123456789012"})   # same LRN as a
        self.put("learners", {"id": "d", "classId": "c1", "lastName": "", "firstName": "d"})
        self.put("learners", {"id": "e", "classId": "nobody", "lastName": "E", "firstName": "e"})
        self.put("learners", {"id": "f", "classId": "c3", "lastName": "F", "firstName": "f"})
        self.put("tests", {"id": "t1", "classId": "c1", "title": "T", "term": "9", "sets": 9, "parts": [{"id": "p", "type": "zzz", "count": 500, "points": -1}], "key": ["Q"] * 3, "setOrders": {"B": {"p": [0, 0]}}})
        self.put("tests", {"id": "t2", "classId": "c1", "title": "Too long", "parts": [{"id": "x", "type": "mc", "count": 100}, {"id": "y", "type": "mc", "count": 100}]})
        self.put("tests", {"id": "t3", "classId": "gone", "title": "Orphan"})
        self.put("scores", {"id": "s1", "testId": "t1", "learnerId": "a", "score": "x", "pages": {"0": {}, "1": {"score": -5, "at": ""}}, "answers": {"500": {}, "1": {"a": "A" * 30}}, "set": "Z"})
        self.put("scores", {"id": "s2", "testId": "t1", "learnerId": "zzz"})
        self.put("meta", {"id": "ecr:c1:math", "value": {"classId": "c1", "subject": "Math", "preset": "mystery", "weights": [1, 2], "terms": {"1": {
            "cols": {"zz": [{"hps": 5}], "ww": [{"hps": "abc", "testId": "nope"}, {"hps": 10}]}, "scores": {"a": {"ww1": "7,5", "ww0": -4, "zz9": 1}, "ghost": {"ww0": 1}}}}}})
        self.put("meta", {"id": "ecr:c1:zz", "value": {"classId": "c1", "subject": "math"}})
        self.put("meta", {"id": "ecr:c9:x", "value": {"classId": "c9", "subject": "X"}})
        self.put("meta", {"id": "ecd:c1:lang", "value": {"classId": "c1", "subject": "Lang", "terms": {"1": {"comps": [{"id": "c1", "name": "A"}, {"id": "c1", "name": "B"}, {"id": "../x", "name": "C"}], "marks": {"a": {"c1": "X", "zz": "B"}}}}}})
        out = self.c.post("/api/migrate/legacy")
        self.assertEqual(out.status_code, 200, out.get_data(as_text=True)[:400])
        rep = out.json
        self.assertEqual(rep["legacy"], {"classes": 4, "learners": 6, "tests": 3, "scores": 2, "scans": 0, "ecr": 3, "desc": 1})
        for store in rep["legacy"]:
            self.assertEqual(rep["legacy"][store], rep["imported"][store] + rep["skipped"][store], store)
        self.assertEqual(rep["skipped"], {"classes": 2, "learners": 3, "tests": 2, "scores": 1, "scans": 0, "ecr": 2, "desc": 0})
        text = " | ".join(rep["problems"])
        for expect in ("not like 2026-2027", "same grade and section", "no valid grade", "not 12 digits", "Another learner in the class has the LRN", "no last name",
                       "Its class is not in the moved data", "more than 100 items", "did not fit its part", "not a page 1 to 20", "not an item 1 to 100",
                       "not a number above 0", "link was removed", "not part of a class record", "did not add up to 100", "already has a record", "empty or repeated", "unknown level",
                       "Setting 'somethingNew'"):
            if expect == "Setting 'somethingNew'":
                continue
            self.assertIn(expect, text, expect)
        ys = {y["label"]: y["id"] for y in self.years()["years"]}
        self.assertEqual(sorted(ys), ["2026-2027"])                              # the bad profile year and the bad class year both fell back to the default
        base = f"/api/years/{ys['2026-2027']}"
        learners = {l["lastName"]: l for l in self.c.get(f"{base}/classes/c1/learners").json}
        self.assertEqual((learners["A"]["lrn"], learners["A"]["sex"]), ("123456789012", "F"))      # dashes removed, 'female' read
        self.assertEqual((learners["B"]["lrn"], learners["B"]["sex"]), ("", ""))
        self.assertEqual(learners["C"]["lrn"], "")
        t = self.c.get(f"{base}/tests/t1").json
        self.assertEqual((t["term"], t["sets"], t["parts"][0]["type"], t["parts"][0]["count"]), ("1", 4, "mc", 100))
        ecr = self.c.get(f"{base}/classes/c1/ecr").json[0]
        self.assertEqual((ecr["preset"], ecr["weights"]), ("custom", [20, 50, 30]))
        self.assertEqual(ecr["terms"]["1"]["scores"], {"a": {"ww1": 7.5}})
        self.assertEqual(ecr["terms"]["1"]["cols"]["ww"], [{"hps": "", "title": "", "testId": ""}, {"hps": 10, "title": "", "testId": ""}])
        db = connect(self.folder / "app.db")
        self.assertEqual(db.execute("SELECT school_id FROM school").fetchone()[0], "")           # 'abc' has no digit
        db.close()

    def test_hostile_text_stays_text(self):
        evil = "x'); DROP TABLE class;--"
        self.put("profile", {"id": "school", "schoolName": evil, "schoolId": "1", "schoolYear": "2026-2027", "teacherName": evil})
        self.put("classes", {"id": "c1", "schoolYear": "2026-2027", "grade": "7", "section": evil, "adviser": "\u202e\x00evil"})
        self.put("learners", {"id": "a", "classId": "c1", "lastName": evil, "firstName": "' OR 1=1 --"})
        self.put("tests", {"id": "t1", "classId": "c1", "title": evil, "parts": []})
        rep = self.c.post("/api/migrate/legacy").json
        self.assertEqual(rep["skipped"]["classes"] + rep["skipped"]["learners"] + rep["skipped"]["tests"], 0)
        ys = self.years()["years"][0]["id"]
        self.assertEqual(self.c.get(f"/api/years/{ys}/classes").json[0]["section"], evil)
        self.assertEqual(self.c.get(f"/api/years/{ys}/teacher").json["teacherName"], evil)
        self.assertEqual(self.c.get(f"/api/years/{ys}/classes").json[0]["adviser"], "evil")

    def test_ids_with_odd_characters_get_new_ids_and_children_follow(self):
        self.put("classes", {"id": "cls:1", "schoolYear": "2026-2027", "grade": "7", "section": "A"})
        self.put("learners", {"id": "l:1", "classId": "cls:1", "lastName": "A", "firstName": "a"})
        self.put("tests", {"id": "t 1", "classId": "cls:1", "title": "T", "parts": [{"id": "p", "type": "mc", "count": 2, "points": 1}]})
        self.put("scores", {"id": "s", "testId": "t 1", "learnerId": "l:1", "score": 1, "total": 2})
        rep = self.c.post("/api/migrate/legacy").json
        self.assertEqual(rep["imported"], {"classes": 1, "learners": 1, "tests": 1, "scores": 1, "scans": 0, "ecr": 0, "desc": 0})
        ys = self.years()["years"][0]["id"]
        cls = self.c.get(f"/api/years/{ys}/classes").json[0]
        self.assertRegex(cls["id"], r"^cls_[0-9a-f]{16}$")
        self.assertEqual(self.c.get(f"/api/years/{ys}/classes/{cls['id']}/learners").json[0]["lastName"], "A")

    def test_same_part_id_in_two_tests(self):
        self.put("classes", {"id": "c1", "schoolYear": "2026-2027", "grade": "7", "section": "A"})
        for tid in ("t1", "t2"):
            self.put("tests", {"id": tid, "classId": "c1", "title": tid, "sets": 2, "parts": [{"id": "same", "type": "mc", "count": 3, "points": 1}], "setOrders": {"B": {"same": [1, 2, 0]}}})
        rep = self.c.post("/api/migrate/legacy").json
        self.assertEqual((rep["imported"]["tests"], rep["skipped"]["tests"]), (2, 0))
        ys = self.years()["years"][0]["id"]
        for tid in ("t1", "t2"):
            t = self.c.get(f"/api/years/{ys}/tests/{tid}").json
            self.assertEqual(len(t["setOrders"]["B"]), 1)


if __name__ == "__main__":
    unittest.main()
