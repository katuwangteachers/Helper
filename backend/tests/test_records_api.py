"""A6a: the records API of one school year (teacher, classes, learners, tests, pref). Real app, real year files, signed-in client."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import connect

from .helpers import make_config, signed_client

LRN = "123456789012"
HOSTILE = [
    "x'); DROP TABLE class;--", "' OR 1=1 --", '"; DROP TABLE learner; --', "Robert'); DROP TABLE students;--", "\x00", "a\x00b", "\ud800", "\u202e evil",
    "A" * 100000, "ñ" * 500, "😀" * 300, "<script>alert(1)</script>", "../../etc/passwd", "%s %d {0} ${x}", "\n\r\t", "   ", "",
]
WRONG_TYPES = [None, True, False, 0, 1, -1, 1.5, 1e400, [], [1], {}, {"a": 1}, [[]], "x", ""]


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app = create_app(make_config(self.folder / "t.sqlite3"))
        self.c = signed_client(self.app)
        r = self.c.post("/api/years", json={"label": "2026-2027"})
        self.year = r.json["year"]["id"]
        self.base = f"/api/years/{self.year}"

    def tearDown(self):
        self.temp.cleanup()

    def ok(self, r, status=200):
        self.assertEqual(r.status_code, status, r.get_data(as_text=True)[:300])
        return r.json

    def bad(self, r, status=400):
        self.assertEqual(r.status_code, status, r.get_data(as_text=True)[:300])
        self.assertIn("error", r.json)
        return r.json

    def mkclass(self, grade="7", section="A", **extra):
        return self.ok(self.c.post(f"{self.base}/classes", json={"grade": grade, "section": section, **extra}), 201)

    def mklearner(self, class_id, last="Santos", first="Ana", **extra):
        return self.ok(self.c.post(f"{self.base}/classes/{class_id}/learners", json={"lastName": last, "firstName": first, **extra}), 201)

    def mktest(self, class_id, **extra):
        body = {"classId": class_id, "title": "Quiz 1", "subject": "Math", "term": "1", "parts": [
            {"id": "p1", "type": "mc", "count": 5, "points": 1}, {"id": "p2", "type": "tf", "count": 3, "points": 2.5}], **extra}
        return self.ok(self.c.post(f"{self.base}/tests", json=body), 201)

    def year_file(self):
        row = connect(self.folder / "app.db").execute("SELECT file FROM school_year WHERE id = ?", (self.year,)).fetchone()
        return connect(self.folder / "years" / row["file"])

    def counts(self):
        db = self.year_file()
        names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
        out = {n: db.execute(f"SELECT count(*) FROM {n}").fetchone()[0] for n in names}   # names come from sqlite_master
        db.close()
        return out


class Access(Base):
    def test_every_route_needs_sign_in(self):
        anon = self.app.test_client()
        for method, path in (("get", "/teacher"), ("put", "/teacher"), ("get", "/classes"), ("post", "/classes"), ("get", "/tests"), ("get", "/pref"),
                             ("delete", "/classes/x"), ("put", "/learners/x"), ("put", "/pref/k")):
            r = getattr(anon, method)(self.base + path, json={})
            self.assertEqual(r.status_code, 401, path)

    def test_foreign_origin_is_refused_on_writes(self):
        r = self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "A"}, headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.counts()["class"], 0)

    def test_unknown_year_and_bad_year_numbers(self):
        self.assertEqual(self.c.get("/api/years/999/classes").status_code, 404)
        self.assertEqual(self.c.get("/api/years/abc/classes").status_code, 404)
        self.assertEqual(self.c.get("/api/years/-1/classes").status_code, 404)
        self.assertEqual(self.c.get("/api/years/1;DROP/classes").status_code, 404)

    def test_archived_year_reads_but_does_not_write(self):
        cls = self.mkclass()
        self.ok(self.c.post(f"{self.base}/archive"))
        self.assertEqual(len(self.ok(self.c.get(f"{self.base}/classes"))), 1)
        for r in (self.c.post(f"{self.base}/classes", json={"grade": "8", "section": "B"}), self.c.put(f"{self.base}/classes/{cls['id']}", json={"grade": "7", "section": "Z"}),
                  self.c.delete(f"{self.base}/classes/{cls['id']}"), self.c.put(f"{self.base}/teacher", json={"teacherName": "x"}), self.c.put(f"{self.base}/pref/k", json={"value": 1})):
            self.assertEqual(r.status_code, 409)
            self.assertEqual(r.json["code"], "read_only")
        self.assertEqual(self.counts()["class"], 1)
        self.ok(self.c.post(f"{self.base}/reactivate"))
        self.ok(self.c.delete(f"{self.base}/classes/{cls['id']}"), 204) if False else self.assertEqual(self.c.delete(f"{self.base}/classes/{cls['id']}").status_code, 204)

    def test_years_are_separate(self):
        self.mkclass()
        other = self.ok(self.c.post("/api/years", json={"label": "2027-2028"}), 201)["year"]["id"]
        self.assertEqual(self.ok(self.c.get(f"/api/years/{other}/classes")), [])
        self.assertEqual(len(self.ok(self.c.get(f"{self.base}/classes"))), 1)

    def test_not_json_and_not_an_object(self):
        for body in ("not json", "[1,2]", '"text"', "null", ""):
            r = self.c.post(f"{self.base}/classes", data=body, content_type="application/json")
            self.assertEqual(r.status_code, 400, body)
        r = self.c.post(f"{self.base}/classes", data="grade=7", content_type="application/x-www-form-urlencoded")
        self.assertEqual(r.status_code, 400)


class Teacher(Base):
    def test_round_trip_and_trim(self):
        self.assertEqual(self.ok(self.c.get(f"{self.base}/teacher")), {"teacherName": "", "designation": ""})
        out = self.ok(self.c.put(f"{self.base}/teacher", json={"teacherName": "  Maria   Cruz ", "designation": "Teacher III"}))
        self.assertEqual(out, {"teacherName": "Maria Cruz", "designation": "Teacher III"})
        self.assertEqual(self.ok(self.c.get(f"{self.base}/teacher")), out)

    def test_bad_values(self):
        for bad in (5, ["a"], "x" * 121, "a\x00b"):
            self.bad(self.c.put(f"{self.base}/teacher", json={"teacherName": bad}))


class Classes(Base):
    def test_create_list_edit_delete(self):
        a = self.mkclass("7", " Rizal ", adviser="Ms.  Cruz")
        self.assertEqual((a["section"], a["adviser"]), ("Rizal", "Ms. Cruz"))
        self.mkclass("K", "Sampaguita"); self.mkclass("7", "Bonifacio")
        listed = self.ok(self.c.get(f"{self.base}/classes"))
        self.assertEqual([(c["grade"], c["section"]) for c in listed], [("K", "Sampaguita"), ("7", "Bonifacio"), ("7", "Rizal")])
        out = self.ok(self.c.put(f"{self.base}/classes/{a['id']}", json={"grade": "8", "section": "Rizal", "adviser": ""}))
        self.assertEqual(out["grade"], "8")
        self.assertEqual(self.c.delete(f"{self.base}/classes/{a['id']}").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.base}/classes/{a['id']}").status_code, 404)

    def test_duplicates_ignore_case_spaces_and_non_ascii_capitals(self):
        a = self.mkclass("7", "Ñandú")
        for section in ("ñandú", "  Ñandú ", "ÑANDÚ"):
            j = self.bad(self.c.post(f"{self.base}/classes", json={"grade": "7", "section": section}), 409)
            self.assertEqual(j["error"], "This class already exists.")
        self.mkclass("8", "Ñandú")                                   # another grade is fine
        self.ok(self.c.put(f"{self.base}/classes/{a['id']}", json={"grade": "7", "section": "Ñandú", "adviser": "x"}))   # itself is not a duplicate

    def test_bad_values(self):
        for body in ({"grade": "13", "section": "A"}, {"grade": 7, "section": "A"}, {"grade": "7"}, {"grade": "7", "section": ""}, {"grade": "7", "section": "   "},
                     {"grade": "7", "section": "A" * 61}, {"grade": "7", "section": ["A"]}, {"grade": "7", "section": "A", "adviser": 3}, {}):
            self.bad(self.c.post(f"{self.base}/classes", json=body))
        self.assertEqual(self.counts()["class"], 0)

    def test_client_ids(self):
        self.ok(self.c.post(f"{self.base}/classes", json={"id": "cls_mine-1", "grade": "7", "section": "A"}), 201)
        self.bad(self.c.post(f"{self.base}/classes", json={"id": "cls_mine-1", "grade": "7", "section": "B"}), 409)
        for bad_id in ("../x", "a b", "x" * 101, "a'b", 5, ["a"]):
            self.bad(self.c.post(f"{self.base}/classes", json={"id": bad_id, "grade": "7", "section": "C"}))

    def test_missing_class(self):
        self.assertEqual(self.c.put(f"{self.base}/classes/nope", json={"grade": "7", "section": "A"}).status_code, 404)
        self.assertEqual(self.c.get(f"{self.base}/classes/nope/learners").status_code, 404)
        self.assertIn(self.c.put(f"{self.base}/classes/..%2F..", json={}).status_code, (404, 405))

    def test_delete_takes_everything_under_it(self):
        cls = self.mkclass(); self.mklearner(cls["id"]); self.mktest(cls["id"])
        self.ok(self.c.delete(f"{self.base}/classes/{cls['id']}"), 204) if False else self.assertEqual(self.c.delete(f"{self.base}/classes/{cls['id']}").status_code, 204)
        counts = self.counts()
        for t in ("class", "learner", "test", "test_part"):
            self.assertEqual(counts[t], 0, t)


class Learners(Base):
    def setUp(self):
        super().setUp(); self.cls = self.mkclass()["id"]

    def test_add_edit_delete_and_order(self):
        b = self.mklearner(self.cls, "Reyes", "Ben", middleName=" Dela  Cruz ", lrn=LRN, sex="M")
        self.mklearner(self.cls, "Abad", "Cris")
        self.assertEqual((b["middleName"], b["lrn"], b["sex"]), ("Dela Cruz", LRN, "M"))
        self.assertEqual([l["lastName"] for l in self.ok(self.c.get(f"{self.base}/classes/{self.cls}/learners"))], ["Abad", "Reyes"])
        out = self.ok(self.c.put(f"{self.base}/learners/{b['id']}", json={"lastName": "Reyes", "firstName": "Benito", "lrn": LRN, "sex": "M"}))
        self.assertEqual(out["firstName"], "Benito")
        self.assertEqual(self.c.delete(f"{self.base}/learners/{b['id']}").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.base}/learners/{b['id']}").status_code, 404)

    def test_ethnicity_is_the_ethnic_group_as_written(self):
        a = self.mklearner(self.cls, "Dumagat", "Ana", ethnicity="Ata-Manobo")
        b = self.mklearner(self.cls, "Reyes", "Ben", ethnicity="NIP")   # an older screen: Non-IP is no ethnicity
        c = self.mklearner(self.cls, "Cruz", "Cris")
        self.assertEqual((a["ethnicity"], b["ethnicity"], c["ethnicity"]), ("Ata-Manobo", "", ""))
        out = self.ok(self.c.put(f"{self.base}/learners/{c['id']}", json={"lastName": "Cruz", "firstName": "Cris", "ethnicity": "  Igorot  "}))
        self.assertEqual(out["ethnicity"], "Igorot")
        j = self.bad(self.c.put(f"{self.base}/learners/{c['id']}", json={"lastName": "Cruz", "firstName": "Cris", "ethnicity": "x" * 61}))
        self.assertEqual(j["field"], "ethnicity")
        rows = [{"lastName": "A", "firstName": "a", "ethnicity": "IP"}, {"lastName": "B", "firstName": "b", "ethnicity": 5}]
        self.assertEqual(self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}))["field"], "learners.1.ethnicity")
        listed = self.ok(self.c.get(f"{self.base}/classes/{self.cls}/learners"))
        self.assertEqual({l["lastName"]: l["ethnicity"] for l in listed}, {"Cruz": "Igorot", "Dumagat": "Ata-Manobo", "Reyes": ""})

    def test_bulk_is_all_or_nothing(self):
        rows = [{"lastName": "A", "firstName": "a", "lrn": LRN}, {"lastName": "B", "firstName": "b", "lrn": ""}, {"lastName": "C", "firstName": "c", "lrn": LRN}]
        j = self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}), 409)
        self.assertEqual(j["field"], "learners.2.lrn")
        self.assertEqual(self.counts()["learner"], 0)
        rows[2]["lrn"] = "000000000002"
        out = self.ok(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}), 201)
        self.assertEqual(len(out["learners"]), 3)

    def test_bulk_error_names_the_row(self):
        rows = [{"lastName": "A", "firstName": "a"}, {"lastName": "", "firstName": "b"}]
        j = self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}))
        self.assertEqual(j["field"], "learners.1.lastName")
        self.assertEqual(self.counts()["learner"], 0)

    def test_lrn_rules(self):
        self.mklearner(self.cls, lrn=LRN)
        j = self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"lastName": "B", "firstName": "b", "lrn": LRN}), 409)
        self.assertEqual(j["field"], "lrn")
        for bad in ("123", "12345678901a", "1234567890123", " 123456789012", "١٢٣٤٥٦٧٨٩٠١٢", 123456789012, ["1"]):
            self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"lastName": "B", "firstName": "b", "lrn": bad}))
        other = self.mkclass("8", "B")["id"]
        self.mklearner(other, lrn=LRN)                               # the same LRN in another class is allowed (decision of A1)
        for _ in range(3):
            self.mklearner(self.cls, f"N{_}", "x", lrn="")           # no LRN is not a duplicate

    def test_edit_keeps_own_lrn(self):
        a = self.mklearner(self.cls, lrn=LRN)
        self.ok(self.c.put(f"{self.base}/learners/{a['id']}", json={"lastName": "Santos", "firstName": "Ana", "lrn": LRN}))

    def test_other_bad_values(self):
        for body in ({"lastName": "A"}, {"firstName": "a"}, {"lastName": " ", "firstName": "a"}, {"lastName": "A", "firstName": "a", "sex": "X"},
                     {"lastName": "A", "firstName": "a", "sex": "m"}, {"lastName": "A" * 101, "firstName": "a"}, {"lastName": 5, "firstName": "a"}):
            self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json=body))

    def test_limits(self):
        rows = [{"lastName": f"L{i}", "firstName": "x"} for i in range(501)]
        self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}))
        self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": []}))
        rows = [{"lastName": f"L{i}", "firstName": "x"} for i in range(200)]
        self.ok(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": rows}), 201)
        self.bad(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"lastName": "One", "firstName": "More"}), 409)

    def test_unicode_names(self):
        out = self.mklearner(self.cls, "Dela Peña", "Niño 😀")
        self.assertEqual(self.ok(self.c.get(f"{self.base}/classes/{self.cls}/learners"))[0]["firstName"], "Niño 😀")
        self.assertEqual(out["lastName"], "Dela Peña")


class Tests(Base):
    def setUp(self):
        super().setUp(); self.cls = self.mkclass()["id"]

    def full(self, **extra):
        body = {"classId": self.cls, "title": " Quiz  1 ", "subject": "Math", "term": "2", "tos": "yes", "sets": 2, "parts": [
            {"id": "p1", "type": "mc", "count": 4, "points": 1, "choices": 3, "tagStyle": "letters"},
            {"id": "p2", "type": "pool", "count": 2, "points": 2.5, "poolSize": 5, "useOnce": True}],
            "key": [{"item": 1, "answer": "A"}, {"item": 2, "answer": "C", "special": "bonus"}, {"item": 5, "answer": "", "special": "void"}],
            "setOrders": {"B": {"p1": [3, 2, 1, 0], "p2": [1, 0]}},
            "competencies": [{"id": "k1", "name": "Adds", "code": "M7NS-Ia-1", "level": "Applying", "items": "1-3"}, {"name": "Subtracts"}], **extra}
        return body

    def test_round_trip(self):
        out = self.ok(self.c.post(f"{self.base}/tests", json=self.full()), 201)
        self.assertEqual(out["title"], "Quiz 1")
        got = self.ok(self.c.get(f"{self.base}/tests/{out['id']}"))
        self.assertEqual(got, out)
        self.assertEqual([p["id"] for p in got["parts"]], ["p1", "p2"])
        self.assertEqual(got["parts"][1]["points"], 2.5)
        self.assertIs(got["parts"][1]["useOnce"], True)
        self.assertEqual(got["setOrders"], {"B": {"p1": [3, 2, 1, 0], "p2": [1, 0]}})
        self.assertEqual([(k["item"], k["special"]) for k in got["key"]], [(1, None), (2, "bonus"), (5, "void")])
        self.assertEqual([c["name"] for c in got["competencies"]], ["Adds", "Subtracts"])
        self.assertTrue(got["competencies"][1]["id"].startswith("c_"))

    def test_save_replaces_children_and_keeps_scores(self):
        out = self.ok(self.c.post(f"{self.base}/tests", json=self.full()), 201)
        learner = self.mklearner(self.cls)["id"]
        db = self.year_file()
        db.execute("INSERT INTO score(id, test_id, learner_id, score, total, updated) VALUES ('s1', ?, ?, 3, 6, 'now')", (out["id"], learner)); db.close()
        out["parts"] = [out["parts"][0]]; out["setOrders"] = {"B": {"p1": [0, 1, 2, 3]}}; out["key"] = out["key"][:1]; out["competencies"] = []; out["sets"] = 2
        got = self.ok(self.c.put(f"{self.base}/tests/{out['id']}", json=out))
        self.assertEqual((len(got["parts"]), len(got["key"]), len(got["competencies"])), (1, 1, 0))
        counts = self.counts()
        self.assertEqual((counts["test_part"], counts["test_set_order"], counts["score"]), (1, 1, 1))

    def test_edit_can_move_test_to_another_class_only_without_scores(self):
        out = self.ok(self.c.post(f"{self.base}/tests", json=self.full()), 201)
        other = self.mkclass("8", "B")["id"]
        moved = dict(out, classId=other)
        self.ok(self.c.put(f"{self.base}/tests/{out['id']}", json=moved))
        back = dict(out, classId=self.cls)
        self.ok(self.c.put(f"{self.base}/tests/{out['id']}", json=back))
        learner = self.mklearner(self.cls)["id"]
        db = self.year_file(); db.execute("INSERT INTO score(id, test_id, learner_id, updated) VALUES ('s1', ?, ?, 'now')", (out["id"], learner)); db.close()
        j = self.bad(self.c.put(f"{self.base}/tests/{out['id']}", json=moved), 409)
        self.assertIn("scores", j["error"])
        self.assertEqual(self.ok(self.c.get(f"{self.base}/tests/{out['id']}"))["classId"], self.cls)

    def test_a_failed_save_changes_nothing(self):
        out = self.ok(self.c.post(f"{self.base}/tests", json=self.full()), 201)
        bad = dict(out, title="changed", key=[{"item": 99, "answer": "A"}])
        self.bad(self.c.put(f"{self.base}/tests/{out['id']}", json=bad))
        self.assertEqual(self.ok(self.c.get(f"{self.base}/tests/{out['id']}")), out)

    def test_validation(self):
        base = self.full()
        cases = {
            "term": dict(base, term="4"), "tos": dict(base, tos="maybe"), "sets low": dict(base, sets=0), "sets high": dict(base, sets=5), "sets text": dict(base, sets="2"),
            "no class": {k: v for k, v in base.items() if k != "classId"}, "title type": dict(base, title=["x"]), "title long": dict(base, title="t" * 201),
            "parts not list": dict(base, parts="x"), "too many items": dict(base, parts=[{"id": "p1", "type": "mc", "count": 100, "points": 1}, {"id": "p2", "type": "mc", "count": 1, "points": 1}]),
            "same part id": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1, "points": 1}, {"id": "p1", "type": "mc", "count": 1, "points": 1}]),
            "part type": dict(base, parts=[{"id": "p1", "type": "essay", "count": 1, "points": 1}]),
            "points zero": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1, "points": 0}]),
            "points text": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1, "points": "1"}]),
            "points nan": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1, "points": 101}]),
            "count float": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1.5, "points": 1}]),
            "count bool": dict(base, parts=[{"id": "p1", "type": "mc", "count": True, "points": 1}]),
            "choices": dict(base, parts=[{"id": "p1", "type": "mc", "count": 1, "points": 1, "choices": 5}]),
            "key item": dict(base, key=[{"item": 0, "answer": "A"}]), "key beyond total": dict(base, key=[{"item": 7, "answer": "A"}]),
            "key twice": dict(base, key=[{"item": 1, "answer": "A"}, {"item": 1, "answer": "B"}]), "key special": dict(base, key=[{"item": 1, "answer": "A", "special": "skip"}]),
            "key answer long": dict(base, key=[{"item": 1, "answer": "ABC"}]),
            "shuffle set": dict(base, sets=1), "shuffle part": dict(base, setOrders={"B": {"zz": [0]}}), "shuffle not perm": dict(base, setOrders={"B": {"p1": [0, 0, 1, 2], "p2": [1, 0]}}),
            "shuffle short": dict(base, setOrders={"B": {"p1": [0, 1], "p2": [1, 0]}}), "shuffle text": dict(base, setOrders={"B": {"p1": "0123", "p2": [1, 0]}}),
            "shuffle set A": dict(base, setOrders={"A": {"p1": [0, 1, 2, 3]}}), "level": dict(base, competencies=[{"name": "x", "level": "Guessing"}]),
            "comp items": dict(base, competencies=[{"name": "x", "items": "1," * 101}]), "comp twice": dict(base, competencies=[{"id": "k", "name": "a"}, {"id": "k", "name": "b"}]),
        }
        for name, body in cases.items():
            r = self.c.post(f"{self.base}/tests", json=body)
            self.assertEqual(r.status_code, 400, f"{name}: {r.get_data(as_text=True)[:200]}")
        self.assertEqual(self.counts()["test"], 0)

    def test_class_must_exist_and_ids_cannot_be_stolen(self):
        self.assertEqual(self.c.post(f"{self.base}/tests", json=self.full(classId="nope")).status_code, 404)
        self.ok(self.c.post(f"{self.base}/tests", json=self.full()), 201)
        j = self.bad(self.c.post(f"{self.base}/tests", json=self.full()), 409)         # the same part ids p1/p2 belong to the first test
        self.assertIn("part id", j["error"])
        self.assertEqual(self.counts()["test"], 1)

    def test_list_and_delete(self):
        a = self.mktest(self.cls); other = self.mkclass("8", "B")["id"]
        b = self.ok(self.c.post(f"{self.base}/tests", json={"classId": other, "title": "B", "parts": [{"id": "q1", "type": "tf", "count": 4, "points": 1}]}), 201)
        listed = self.ok(self.c.get(f"{self.base}/tests"))
        self.assertEqual({t["id"]: t["items"] for t in listed}, {a["id"]: 8, b["id"]: 4})
        self.assertEqual([t["id"] for t in self.ok(self.c.get(f"{self.base}/tests?classId={other}"))], [b["id"]])
        self.bad(self.c.get(f"{self.base}/tests?classId=a'b"))
        self.assertEqual(self.c.delete(f"{self.base}/tests/{a['id']}").status_code, 204)
        self.assertEqual(self.c.get(f"{self.base}/tests/{a['id']}").status_code, 404)
        self.assertEqual(self.counts()["test_part"], 1)

    def test_deleting_a_test_unlinks_a_record_column(self):
        t = self.mktest(self.cls)
        db = self.year_file()
        db.execute("INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used) VALUES ('e1', ?, 'Math', '[20,50,30]', '[30,30,40]', '[\"1\"]')", (self.cls,))
        db.execute("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 0, '10', 'Q1', ?)", (t["id"],)); db.close()
        self.assertEqual(self.c.delete(f"{self.base}/tests/{t['id']}").status_code, 204)
        db = self.year_file()
        self.assertEqual(db.execute("SELECT count(*), max(test_id) FROM ecr_column").fetchone()[:], (1, None)); db.close()

    def test_empty_test_is_allowed(self):
        out = self.ok(self.c.post(f"{self.base}/tests", json={"classId": self.cls}), 201)
        self.assertEqual((out["parts"], out["key"], out["term"], out["sets"]), ([], [], "1", 1))


class Pref(Base):
    def test_round_trip(self):
        for key, value in (("lastClass", "cls_1"), ("lastTerm", "2"), ("printed", {"test": "t", "sets": ["A", "B"]}), ("n", 3), ("flag", False), ("none", None)):
            self.ok(self.c.put(f"{self.base}/pref/{key}", json={"value": value}))
        got = self.ok(self.c.get(f"{self.base}/pref"))
        self.assertEqual(got["printed"]["sets"], ["A", "B"])
        self.assertIsNone(got["none"])
        self.ok(self.c.put(f"{self.base}/pref/lastTerm", json={"value": "3"}))
        self.assertEqual(self.ok(self.c.get(f"{self.base}/pref"))["lastTerm"], "3")
        self.assertEqual(self.c.delete(f"{self.base}/pref/lastTerm").status_code, 204)
        self.assertNotIn("lastTerm", self.ok(self.c.get(f"{self.base}/pref")))

    def test_attendance_settings_and_learner_status_keys(self):
        """attset S2: the front end keeps `attSetup` and `attStatus` in the year's pref table; the route takes them as they are sent."""
        setup = {"start": "2026-06-08", "end": "2027-03-31", "term2": "2026-09-14"}
        status = {"lrn_1": {"kind": "out", "date": "2026-12-10", "reason": "Moved to Cebu"}, "lrn_2": {"kind": "in", "date": "2026-07-01", "reason": ""}}
        self.ok(self.c.put(f"{self.base}/pref/attSetup", json={"value": setup}))
        self.ok(self.c.put(f"{self.base}/pref/attStatus", json={"value": status}))
        got = self.ok(self.c.get(f"{self.base}/pref"))
        self.assertEqual((got["attSetup"], got["attStatus"]), (setup, status))
        self.ok(self.c.put(f"{self.base}/pref/attStatus", json={"value": {}}))      # the last status cleared
        self.assertEqual(self.ok(self.c.get(f"{self.base}/pref"))["attStatus"], {})
        self.assertEqual(self.c.delete(f"{self.base}/pref/attSetup").status_code, 204)
        self.assertNotIn("attSetup", self.ok(self.c.get(f"{self.base}/pref")))

    def test_consolidator_report_settings_key(self):
        """consolidator gear: the front end keeps `consolSettings` (subject order, hidden subjects, grade range, component subjects) in the year's pref table.
        The most the front end lets it grow to (40 + 40 names, 6 groups of 10 parts, names cut at 50 characters) must stay under the 10,000-character limit."""
        name = "N" * 50
        biggest = {"order": [name] * 40, "hidden": [name] * 40, "gradeMin": "7", "gradeMax": "10",
                   "groups": [{"id": "g" + str(i), "name": name[:40], "parts": [name] * 10, "keep": True} for i in range(6)]}
        self.ok(self.c.put(f"{self.base}/pref/consolSettings", json={"value": biggest}))
        self.assertEqual(self.ok(self.c.get(f"{self.base}/pref"))["consolSettings"], biggest)
        small = {"order": ["ENGLISH"], "hidden": [], "gradeMin": "", "gradeMax": "9", "groups": [{"id": "g1", "name": "MAPEH", "parts": ["MUSIC AND ARTS", "PHYSICAL EDUCATION AND HEALTH"], "keep": False}]}
        self.ok(self.c.put(f"{self.base}/pref/consolSettings", json={"value": small}))
        self.assertEqual(self.ok(self.c.get(f"{self.base}/pref"))["consolSettings"], small)

    def test_bad_input(self):
        self.bad(self.c.put(f"{self.base}/pref/k", json={}))
        self.bad(self.c.put(f"{self.base}/pref/k", json={"value": "x" * 10001}))
        for key in ("a b", "a'b", "x" * 61, "a;b"):
            self.bad(self.c.put(f"{self.base}/pref/{key}", json={"value": 1}))
        self.assertIn(self.c.put(f"{self.base}/pref/a%2Fb", json={"value": 1}).status_code, (404, 405))
        self.assertEqual(self.counts()["pref"], 0)

    def test_a_stale_class_id_does_not_block_deleting_the_class(self):
        cls = self.mkclass()
        self.ok(self.c.put(f"{self.base}/pref/lastClass", json={"value": cls["id"]}))
        self.assertEqual(self.c.delete(f"{self.base}/classes/{cls['id']}").status_code, 204)
        self.assertEqual(self.ok(self.c.get(f"{self.base}/pref"))["lastClass"], cls["id"])


class Fuzz(Base):
    """Hostile text and wrong types in every field of every route. The answer is 2xx or 4xx, never 5xx, the tables stay, and nothing
    unexpected is stored. The SQL text of a failed rule never appears in an answer."""

    def setUp(self):
        super().setUp(); self.cls = self.mkclass()["id"]; self.learner = self.mklearner(self.cls)["id"]; self.test = self.mktest(self.cls)["id"]
        self.tables = set(self.counts())

    def assert_calm(self, r, label):
        self.assertLess(r.status_code, 500, f"{label}: {r.get_data(as_text=True)[:200]}")
        body = r.get_data(as_text=True)
        for leak in ("Traceback", "sqlite", "CHECK constraint", "SELECT ", "INSERT INTO", ".py", "constraint failed"):
            self.assertNotIn(leak, body, label)

    def test_every_text_field(self):
        routes = [
            ("post", f"{self.base}/classes", lambda v: {"grade": "7", "section": v, "adviser": v}),
            ("put", f"{self.base}/teacher", lambda v: {"teacherName": v, "designation": v}),
            ("post", f"{self.base}/classes/{self.cls}/learners", lambda v: {"lastName": v, "firstName": v, "middleName": v, "lrn": v, "sex": v}),
            ("put", f"{self.base}/learners/{self.learner}", lambda v: {"lastName": v, "firstName": v, "middleName": v, "lrn": v, "sex": v}),
            ("post", f"{self.base}/tests", lambda v: {"classId": self.cls, "title": v, "subject": v, "term": v, "tos": v, "id": v,
                                                      "competencies": [{"id": v, "name": v, "code": v, "level": v, "items": v}]}),
            ("put", f"{self.base}/tests/{self.test}", lambda v: {"classId": self.cls, "title": v, "subject": v, "parts": [{"id": v, "type": v, "tagStyle": v}], "key": [{"item": 1, "answer": v, "special": v}]}),
            ("put", f"{self.base}/pref/lastClass", lambda v: {"value": v}),
        ]
        for method, url, make in routes:
            for v in HOSTILE:
                self.assert_calm(getattr(self.c, method)(url, json=make(v)), f"{method} {url} {v[:20]!r}")

    def test_every_field_with_wrong_types(self):
        routes = [
            ("post", f"{self.base}/classes", ["grade", "section", "adviser", "id"], {"grade": "7", "section": "Z"}),
            ("put", f"{self.base}/teacher", ["teacherName", "designation"], {}),
            ("post", f"{self.base}/classes/{self.cls}/learners", ["lastName", "firstName", "middleName", "lrn", "sex", "id", "learners"], {"lastName": "A", "firstName": "b"}),
            ("post", f"{self.base}/tests", ["classId", "title", "subject", "term", "tos", "sets", "parts", "key", "setOrders", "competencies", "id"], {"classId": self.cls}),
            ("put", f"{self.base}/pref/k", ["value"], {}),
        ]
        for method, url, fields, base in routes:
            for field in fields:
                for v in WRONG_TYPES:
                    body = dict(base); body[field] = v
                    try:
                        r = getattr(self.c, method)(url, data=json.dumps(body), content_type="application/json")
                    except ValueError:
                        continue
                    self.assert_calm(r, f"{method} {url} {field}={v!r}")

    def test_nested_wrong_types(self):
        junk = [None, 1, "x", True, [], {}, [None], [[]], {"a": [1]}, 1e400, -1, 2 ** 70]
        for v in junk:
            for body in ({"classId": self.cls, "parts": [v]}, {"classId": self.cls, "parts": [{"id": "z", "type": "mc", "count": v, "points": v}]},
                         {"classId": self.cls, "key": [v]}, {"classId": self.cls, "setOrders": v}, {"classId": self.cls, "setOrders": {"B": v}},
                         {"classId": self.cls, "sets": 2, "setOrders": {"B": {"p1": v}}}, {"classId": self.cls, "competencies": [v]}):
                self.assert_calm(self.c.post(f"{self.base}/tests", data=json.dumps(body), content_type="application/json"), repr(body)[:80])

    def test_injection_text_is_stored_as_text_and_the_tables_survive(self):
        text = "x'); DROP TABLE class;--"
        self.ok(self.c.put(f"{self.base}/teacher", json={"teacherName": text, "designation": "' OR 1=1 --"}))
        self.mkclass("8", "Z' OR '1'='1"); self.mklearner(self.cls, text, '"; DROP TABLE learner; --')
        self.assertEqual(self.ok(self.c.get(f"{self.base}/teacher"))["teacherName"], text)
        self.assertEqual(set(self.counts()), self.tables)
        names = [l["lastName"] for l in self.ok(self.c.get(f"{self.base}/classes/{self.cls}/learners"))]
        self.assertIn(text, names)

    def test_injection_in_urls(self):
        for part in ("x'%20OR%201=1", "1;DROP%20TABLE%20class", "%00", "..%2F..%2Fapp.db", "%E0%A4%A", "a" * 3000):
            for method, path in (("get", f"/classes/{part}/learners"), ("put", f"/classes/{part}"), ("delete", f"/learners/{part}"), ("get", f"/tests/{part}"),
                                 ("delete", f"/tests/{part}"), ("put", f"/pref/{part}"), ("get", f"/tests?classId={part}")):
                r = getattr(self.c, method)(self.base + path, json={})
                self.assert_calm(r, f"{method} {path[:40]}")
        self.assertEqual(set(self.counts()), self.tables)
        self.assertEqual(self.counts()["class"], 1)

    def test_deeply_nested_and_odd_json(self):
        for body in ("[" * 200000, '{"a":' * 50000, '{"value": ' + "[" * 100000 + "]" * 100000 + "}", '{"value": NaN}', '{"value": Infinity}', '{"grade": "7", "section": "A", "section": "B"}',
                     '{"value": "\\ud800"}', '{"value": {"\\ud800": 1}}'):
            for method, url in (("post", f"{self.base}/classes"), ("put", f"{self.base}/pref/k"), ("put", f"{self.base}/teacher")):
                self.assert_calm(getattr(self.c, method)(url, data=body.encode("utf-8", "surrogatepass"), content_type="application/json"), f"{method} {body[:30]!r}")
        self.assertEqual(self.counts()["pref"], 0)
        bom = self.c.put(f"{self.base}/pref/k", data='\ufeff{"value": 1}'.encode("utf-8"), content_type="application/json")
        self.assert_calm(bom, "bom")      # a byte order mark is read as text, not stored or refused with a crash

    def test_big_body(self):
        r = self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"learners": [{"lastName": "a" * 99, "firstName": "b"}] * 400})
        self.assert_calm(r, "big")


if __name__ == "__main__":
    unittest.main()


class ImportedAnswerSheet(Base):
    """An answer sheet imported from another app is kept with its test and survives a reload (it used to be dropped on save)."""

    def sheet(self, **extra):
        return {"v": 1, "kind": "stamped", "paper": "a4", "name": "Quiz sheet", "bubbles": [{"n": 1, "c": 0, "x": 20.5, "y": 30.1}],
                "anchors": [], "image": "data:image/png;base64," + "A" * 700_000, "pages": 1, "sig": "mc1/4", "made": "2026-12-03T00:00:00Z", "info": None, **extra}

    def setUp(self):
        super().setUp()
        self.cls = self.mkclass()["id"]
        self.test = self.mktest(self.cls)["id"]
        self.url = f"{self.base}/tests/{self.test}"

    def body(self, **extra):
        return {**self.ok(self.c.get(self.url)), **extra}

    def test_saved_and_read_back_even_when_big(self):
        sheet = self.sheet()
        self.assertNotIn("customSheet", self.ok(self.c.get(self.url)))
        self.ok(self.c.put(self.url, json=self.body(customSheet=sheet)))
        self.assertEqual(self.ok(self.c.get(self.url))["customSheet"], sheet)

    def test_an_edit_that_does_not_mention_the_sheet_keeps_it(self):
        self.ok(self.c.put(self.url, json=self.body(customSheet=self.sheet())))
        plain = self.body(title="Renamed")
        plain.pop("customSheet")
        self.ok(self.c.put(self.url, json=plain))
        self.assertEqual(self.ok(self.c.get(self.url))["customSheet"]["name"], "Quiz sheet")

    def test_null_removes_it_and_replacing_works(self):
        self.ok(self.c.put(self.url, json=self.body(customSheet=self.sheet())))
        self.ok(self.c.put(self.url, json=self.body(customSheet=self.sheet(name="Second"))))
        self.assertEqual(self.ok(self.c.get(self.url))["customSheet"]["name"], "Second")
        self.ok(self.c.put(self.url, json=self.body(customSheet=None)))
        self.assertNotIn("customSheet", self.ok(self.c.get(self.url)))

    def test_it_is_not_listed_as_a_scan_and_goes_with_the_test(self):
        self.ok(self.c.put(self.url, json=self.body(customSheet=self.sheet())))
        self.assertEqual(self.ok(self.c.get(f"{self.url}/scans")), [])
        self.ok(self.c.delete(self.url), 204)
        self.assertEqual(self.counts()["scan"], 0)

    def test_bad_sheets_are_refused_with_a_message(self):
        for bad in ("x", 5, [], {}, {"v": 1, "bubbles": [], "image": "data:image/png;base64,AA"}, {"v": 1, "bubbles": [{"n": 1}], "image": "http://x/y.png"},
                    self.sheet(image="data:image/png;base64," + "A" * 6_100_000)):
            self.bad(self.c.put(self.url, json=self.body(customSheet=bad)))
        self.assertNotIn("customSheet", self.ok(self.c.get(self.url)))
