"""A6b: scores, scans, class records, descriptive records and the year export. Real app, real year files, signed-in client."""

import json
import unittest

from .test_records_api import HOSTILE, WRONG_TYPES, Base

LRN = "123456789012"


def page(score=3, total=5, file="sheet1.jpg", look=False):
    return {"score": score, "total": total, "file": file, "at": "2026-12-02T01:00:00Z", "look": look}


def sheet(**extra):
    return {"set": "A", "score": 3, "total": 5, "complete": True, "status": "ok", "pages": {"1": page()},
            "answers": {"1": {"a": "B", "st": "ok", "ok": True}, "2": {"a": "AC", "st": "double", "ok": False, "fx": True}, "3": {"a": "", "st": "blank", "ok": None}}, **extra}


class Scores(Base):
    def setUp(self):
        super().setUp()
        self.cls = self.mkclass()["id"]
        self.ana = self.mklearner(self.cls)["id"]
        self.ben = self.mklearner(self.cls, "Reyes", "Ben")["id"]
        self.test = self.mktest(self.cls)["id"]
        self.url = f"{self.base}/tests/{self.test}/scores"

    def test_round_trip(self):
        out = self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        self.assertEqual(out["id"], f"sc_{self.test}_{self.ana}")
        self.assertEqual((out["classId"], out["set"], out["score"], out["complete"]), (self.cls, "A", 3, True))
        self.assertEqual(out["pages"]["1"]["file"], "sheet1.jpg")
        self.assertEqual(out["answers"]["2"], {"a": "AC", "st": "double", "ok": False, "fx": True})
        self.assertIsNone(out["answers"]["3"]["ok"])
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{self.ana}")), out)
        self.assertEqual(len(self.ok(self.c.get(self.url))), 1)

    def test_saving_again_replaces_pages_and_answers_and_keeps_the_id(self):
        first = self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        out = self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet(pages={"2": page(4, 5, "p2.jpg")}, answers={"9": {"a": "D", "st": "ok", "ok": True}}, score=4)))
        self.assertEqual(out["id"], first["id"])
        self.assertEqual(list(out["pages"]), ["2"])
        self.assertEqual(list(out["answers"]), ["9"])
        c = self.counts()
        self.assertEqual((c["score"], c["score_page"], c["score_answer"]), (1, 1, 1))

    def test_empty_score_is_kept_as_null(self):
        out = self.ok(self.c.put(f"{self.url}/{self.ana}", json={"score": None, "pages": {"1": page(None)}}), 201)
        self.assertIsNone(out["score"]); self.assertIsNone(out["pages"]["1"]["score"])

    def test_file_name_only_never_a_path(self):
        for given in ("C:\\Users\\Ana\\scans\\a.jpg", "/home/x/a.jpg", "../../etc/passwd"):
            out = self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet(pages={"1": page(file=given)})), 201 if given.startswith("C") else 200)
            self.assertNotIn("/", out["pages"]["1"]["file"]); self.assertNotIn("\\", out["pages"]["1"]["file"])

    def test_learner_of_another_class_is_refused(self):
        other = self.mkclass("8", "B")["id"]
        stranger = self.mklearner(other)["id"]
        j = self.bad(self.c.put(f"{self.url}/{stranger}", json=sheet()), 409)
        self.assertEqual(j["error"], "A score needs a learner and a test of the same class.")
        self.assertEqual(self.counts()["score"], 0)

    def test_unknown_test_and_learner(self):
        self.assertEqual(self.c.put(f"{self.base}/tests/nope/scores/{self.ana}", json=sheet()).status_code, 404)
        self.assertEqual(self.c.put(f"{self.url}/nope", json=sheet()).status_code, 404)
        self.assertEqual(self.c.get(f"{self.url}/{self.ben}").status_code, 404)
        self.assertEqual(self.c.get(f"{self.base}/tests/nope/scores").status_code, 404)

    def test_set_must_exist_in_the_test(self):
        self.bad(self.c.put(f"{self.url}/{self.ana}", json=sheet(set="B")))          # the test has one set
        self.bad(self.c.put(f"{self.url}/{self.ana}", json=sheet(set="E")))

    def test_bad_values(self):
        for body in (sheet(score=-1), sheet(score="3"), sheet(score=True), sheet(total=-1), sheet(complete="yes"), sheet(status="odd"),
                     sheet(pages={"0": page()}), sheet(pages={"21": page()}), sheet(pages={"x": page()}), sheet(pages={"1": page(look="no")}),
                     sheet(pages={"1": {**page(), "at": ""}}), sheet(pages={"1": {**page(), "file": 5}}), sheet(answers={"0": {}}), sheet(answers={"101": {}}),
                     sheet(answers={"1": {"a": "x" * 11}}), sheet(answers={"1": {"ok": "yes"}}), sheet(answers={"1": {"fx": 1}}),
                     sheet(pages=[]), sheet(answers=[]), sheet(pages={str(i): page() for i in range(1, 22)})):
            self.bad(self.c.put(f"{self.url}/{self.ana}", json=body))
        self.assertEqual(self.counts()["score"], 0)

    def test_a_failed_save_changes_nothing(self):
        self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        self.bad(self.c.put(f"{self.url}/{self.ana}", json=sheet(answers={"1": {"a": "A"}, "2": {"a": "x" * 11}})))
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{self.ana}"))["answers"]["1"]["a"], "B")

    def test_delete_and_cascades(self):
        self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        self.ok(self.c.put(f"{self.url}/{self.ben}", json=sheet()), 201)
        self.assertEqual(self.c.delete(f"{self.url}/{self.ana}").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.url}/{self.ana}").status_code, 404)
        self.assertEqual(self.counts()["score_page"], 1)
        self.assertEqual(self.c.delete(f"{self.base}/learners/{self.ben}").status_code, 204)   # deleting the learner takes the score with it
        c = self.counts()
        self.assertEqual((c["score"], c["score_page"], c["score_answer"]), (0, 0, 0))

    def test_deleting_the_test_takes_scores(self):
        self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        self.assertEqual(self.c.delete(f"{self.base}/tests/{self.test}").status_code, 204)
        self.assertEqual(self.counts()["score"], 0)

    def test_long_ids_get_a_made_up_id(self):
        cls = self.ok(self.c.post(f"{self.base}/classes", json={"id": "c" * 100, "grade": "9", "section": "Z"}), 201)["id"]
        lid = self.ok(self.c.post(f"{self.base}/classes/{cls}/learners", json={"id": "l" * 100, "lastName": "A", "firstName": "b"}), 201)["id"]
        tid = self.ok(self.c.post(f"{self.base}/tests", json={"id": "t" * 100, "classId": cls}), 201)["id"]
        out = self.ok(self.c.put(f"{self.base}/tests/{tid}/scores/{lid}", json=sheet()), 201)
        self.assertLessEqual(len(out["id"]), 100)

    def test_tests_of_one_year_do_not_show_in_another(self):
        self.ok(self.c.put(f"{self.url}/{self.ana}", json=sheet()), 201)
        other = self.ok(self.c.post("/api/years", json={"label": "2027-2028"}), 201)["year"]["id"]
        self.assertEqual(self.c.get(f"/api/years/{other}/tests/{self.test}/scores").status_code, 404)


class Scans(Base):
    def setUp(self):
        super().setUp(); self.cls = self.mkclass()["id"]; self.test = self.mktest(self.cls)["id"]
        self.url = f"{self.base}/tests/{self.test}/scans"

    def test_round_trip_and_delete(self):
        out = self.ok(self.c.put(f"{self.url}/s1", json={"data": {"file": "a.jpg", "n": [1, 2], "ok": None}}))
        self.assertEqual(out["data"]["n"], [1, 2])
        self.ok(self.c.put(f"{self.url}/s1", json={"data": "again"}))
        self.assertEqual([s["data"] for s in self.ok(self.c.get(self.url))], ["again"])
        self.assertEqual(self.c.delete(f"{self.url}/s1").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.url}/s1").status_code, 404)

    def test_bad_input(self):
        self.bad(self.c.put(f"{self.url}/s1", json={}))
        self.bad(self.c.put(f"{self.url}/s1", json={"data": "x" * 500_001}))
        self.bad(self.c.put(f"{self.url}/s1", json={"data": "a\x00b"}))
        self.bad(self.c.put(f"{self.url}/a b", json={"data": 1}))
        self.assertEqual(self.counts()["scan"], 0)

    def test_another_tests_scan_id_is_a_conflict(self):
        other = self.mktest(self.cls, parts=[{"id": "q1", "type": "mc", "count": 2, "points": 1}])["id"]
        self.ok(self.c.put(f"{self.url}/s1", json={"data": 1}))
        self.bad(self.c.put(f"{self.base}/tests/{other}/scans/s1", json={"data": 2}), 409)


def ecr_body(learner, test=None, **extra):
    return {"subject": "Mathematics", "preset": "core", "weights": [20, 50, 30], "split": [30, 30, 40], "termsUsed": ["1", "2"], "parts": [],
            "terms": {"1": {"cols": {"ww": [{"hps": 10, "title": "Quiz 1", "testId": ""}, {"hps": "", "title": "", "testId": ""}, {"hps": 20, "title": "", "testId": test or ""}],
                                      "ex": [{"hps": 50, "title": "ST1", "testId": ""}]},
                          "scores": {learner: {"ww0": 8, "ww2": 17.5, "ex0": 41}}}}, **extra}


class ClassRecords(Base):
    def setUp(self):
        super().setUp()
        self.cls = self.mkclass()["id"]; self.ana = self.mklearner(self.cls)["id"]; self.test = self.mktest(self.cls)["id"]
        self.url = f"{self.base}/classes/{self.cls}/ecr"

    def test_round_trip(self):
        out = self.ok(self.c.post(self.url, json=ecr_body(self.ana, self.test)), 201)
        self.assertEqual((out["subject"], out["preset"], out["weights"], out["termsUsed"]), ("Mathematics", "core", [20, 50, 30], ["1", "2"]))
        ww = out["terms"]["1"]["cols"]["ww"]
        self.assertEqual(len(ww), 3)
        self.assertEqual(ww[0], {"hps": 10, "title": "Quiz 1", "testId": ""})
        self.assertEqual(ww[1], {"hps": "", "title": "", "testId": ""})       # an empty gap in the middle stays empty
        self.assertEqual(ww[2]["testId"], self.test)
        self.assertEqual(out["terms"]["1"]["scores"][self.ana], {"ww0": 8, "ww2": 17.5, "ex0": 41})
        self.assertEqual(out["terms"]["2"], {"cols": {}, "scores": {}})
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{out['id']}")), out)
        self.assertEqual(self.ok(self.c.get(self.url)), [out])

    def test_replace_and_cell(self):
        rec = self.ok(self.c.post(self.url, json=ecr_body(self.ana)), 201)
        body = ecr_body(self.ana); body["terms"]["1"]["scores"] = {}
        out = self.ok(self.c.put(f"{self.url}/{rec['id']}", json=body))
        self.assertEqual(out["terms"]["1"]["scores"], {})
        self.assertEqual(self.counts()["ecr_score"], 0)
        cell = self.ok(self.c.put(f"{self.url}/{rec['id']}/cell", json={"term": "1", "learnerId": self.ana, "key": "ww1", "value": 7.256}))
        self.assertEqual(cell["value"], 7.26)
        self.ok(self.c.put(f"{self.url}/{rec['id']}/cell", json={"term": "1", "learnerId": self.ana, "key": "ww1", "value": 9}))
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{rec['id']}"))["terms"]["1"]["scores"][self.ana], {"ww1": 9})
        self.ok(self.c.put(f"{self.url}/{rec['id']}/cell", json={"term": "1", "learnerId": self.ana, "key": "ww1", "value": ""}))
        self.assertEqual(self.counts()["ecr_score"], 0)

    def test_cell_rules(self):
        rec = self.ok(self.c.post(self.url, json=ecr_body(self.ana)), 201)
        cell = f"{self.url}/{rec['id']}/cell"
        for body in ({"term": "4", "learnerId": self.ana, "key": "ww0", "value": 1}, {"term": "1", "learnerId": self.ana, "key": "zz0", "value": 1},
                     {"term": "1", "learnerId": self.ana, "key": "ww", "value": 1}, {"term": "1", "learnerId": self.ana, "key": "ww0", "value": -1},
                     {"term": "1", "learnerId": self.ana, "key": "ww0", "value": "abc"}, {"term": "1", "learnerId": self.ana, "key": "ww0", "value": 1001},
                     {"term": "1", "learnerId": self.ana, "key": "ww0", "value": True}, {"term": "1", "learnerId": self.ana, "key": "ww0", "value": float("inf")}):
            try:
                r = self.c.put(cell, data=json.dumps(body), content_type="application/json")
            except ValueError:
                continue
            self.bad(r)
        stranger = self.mklearner(self.mkclass("8", "B")["id"])["id"]
        self.bad(self.c.put(cell, json={"term": "1", "learnerId": stranger, "key": "ww0", "value": 1}), 409)

    def test_rules(self):
        base = ecr_body(self.ana)
        self.ok(self.c.post(self.url, json=base), 201)
        self.bad(self.c.post(self.url, json={**base, "subject": " MATHEMATICS "}), 409)       # same subject
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "weights": [20, 50, 20]}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "weights": [50, 50]}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "preset": "gmrc"}))   # gmrc needs six weights
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "preset": "nope"}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "split": [30, 30, 30]}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "termsUsed": []}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "termsUsed": ["1", "1"]}))
        self.bad(self.c.post(self.url, json={**base, "subject": "Science", "parts": ["Music", "music"]}))
        self.bad(self.c.post(self.url, json={**base, "subject": ""}))
        gm = {**base, "subject": "GMRC", "preset": "gmrc", "weights": [10, 10, 10, 10, 30, 30]}
        self.ok(self.c.post(self.url, json=gm), 201)
        self.assertEqual(self.counts()["ecr_record"], 2)

    def test_links_and_learners_must_be_of_the_class(self):
        other = self.mkclass("8", "B")["id"]; stranger = self.mklearner(other)["id"]; their_test = self.mktest(other, parts=[{"id": "q1", "type": "mc", "count": 2, "points": 1}])["id"]
        j = self.bad(self.c.post(self.url, json=ecr_body(stranger)), 409)
        self.assertIn("learner", j["error"])
        j = self.bad(self.c.post(self.url, json=ecr_body(self.ana, their_test)), 409)
        self.assertIn("same class", j["error"])
        self.assertEqual(self.counts()["ecr_record"], 0)

    def test_bad_columns(self):
        for terms in ({"1": {"cols": {"zz": []}}}, {"9": {}}, {"1": {"cols": {"ww": [{"hps": 0}]}}}, {"1": {"cols": {"ww": [{"hps": -2}]}}}, {"1": {"cols": {"ww": [{"hps": "x"}]}}},
                      {"1": {"cols": {"ww": [{"hps": 1001}]}}}, {"1": {"cols": {"ww": [1]}}}, {"1": {"cols": {"ww": [{}] * 21}}}, {"1": {"scores": {self.ana: {"ww": 1}}}},
                      {"1": {"scores": {self.ana: {"ww0": "7"}}}}, {"1": {"scores": {self.ana: 5}}}, {"1": {"scores": {"nobody": {"ww0": 1}}}}, {"1": {"scores": []}}, []):
            self.bad(self.c.post(self.url, json={**ecr_body(self.ana), "terms": terms}), 400 if terms != {"1": {"scores": {"nobody": {"ww0": 1}}}} else 409)
        self.assertEqual(self.counts()["ecr_record"], 0)

    def test_a_record_of_another_class_is_not_found_here(self):
        rec = self.ok(self.c.post(self.url, json=ecr_body(self.ana)), 201)
        other = self.mkclass("8", "B")["id"]
        for method in ("get", "delete"):
            self.assertEqual(getattr(self.c, method)(f"{self.base}/classes/{other}/ecr/{rec['id']}").status_code, 404)
        self.assertEqual(self.c.put(f"{self.base}/classes/{other}/ecr/{rec['id']}", json=ecr_body(self.ana)).status_code, 404)

    def test_delete_and_class_delete_cascade(self):
        a = self.ok(self.c.post(self.url, json=ecr_body(self.ana, self.test)), 201)
        self.assertEqual(self.c.delete(f"{self.url}/{a['id']}").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.url}/{a['id']}").status_code, 404)
        self.ok(self.c.post(self.url, json=ecr_body(self.ana)), 201)
        self.assertEqual(self.c.delete(f"{self.base}/classes/{self.cls}").status_code, 204)
        c = self.counts()
        self.assertEqual((c["ecr_record"], c["ecr_column"], c["ecr_score"]), (0, 0, 0))

    def test_deleting_a_test_only_unlinks_the_column(self):
        rec = self.ok(self.c.post(self.url, json=ecr_body(self.ana, self.test)), 201)
        self.c.delete(f"{self.base}/tests/{self.test}")
        out = self.ok(self.c.get(f"{self.url}/{rec['id']}"))
        self.assertEqual(out["terms"]["1"]["cols"]["ww"][2], {"hps": 20, "title": "", "testId": ""})   # the hps typed stays; the link is gone

    def test_learner_delete_takes_their_scores(self):
        self.ok(self.c.post(self.url, json=ecr_body(self.ana)), 201)
        self.c.delete(f"{self.base}/learners/{self.ana}")
        self.assertEqual(self.counts()["ecr_score"], 0)


def desc_body(learner, **extra):
    return {"subject": "Language", "termsUsed": ["1", "2", "3"],
            "terms": {"1": {"comps": [{"id": "c1", "name": "Listens"}, {"id": "c3", "name": "Speaks"}], "marks": {learner: {"c1": "B", "c3": "C"}}}}, **extra}


class DescRecords(Base):
    def setUp(self):
        super().setUp(); self.cls = self.mkclass("K", "Sampaguita")["id"]; self.ana = self.mklearner(self.cls)["id"]
        self.url = f"{self.base}/classes/{self.cls}/desc"

    def test_round_trip(self):
        out = self.ok(self.c.post(self.url, json=desc_body(self.ana)), 201)
        t = out["terms"]["1"]
        self.assertEqual(t["comps"], [{"id": "c1", "name": "Listens"}, {"id": "c3", "name": "Speaks"}])
        self.assertEqual(t["marks"], {self.ana: {"c1": "B", "c3": "C"}})
        self.assertEqual(t["next"], 4)
        self.assertEqual(out["terms"]["2"], {"comps": [], "marks": {}, "next": 1})
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{out['id']}")), out)

    def test_replace_and_mark(self):
        rec = self.ok(self.c.post(self.url, json=desc_body(self.ana)), 201)
        self.ok(self.c.put(f"{self.url}/{rec['id']}/mark", json={"term": "1", "learnerId": self.ana, "compId": "c1", "level": "D"}))
        self.assertEqual(self.ok(self.c.get(f"{self.url}/{rec['id']}"))["terms"]["1"]["marks"][self.ana]["c1"], "D")
        self.ok(self.c.put(f"{self.url}/{rec['id']}/mark", json={"term": "1", "learnerId": self.ana, "compId": "c1", "level": ""}))
        self.assertNotIn("c1", self.ok(self.c.get(f"{self.url}/{rec['id']}"))["terms"]["1"]["marks"][self.ana])
        self.assertEqual(self.c.put(f"{self.url}/{rec['id']}/mark", json={"term": "1", "learnerId": self.ana, "compId": "zz", "level": "B"}).status_code, 404)
        self.bad(self.c.put(f"{self.url}/{rec['id']}/mark", json={"term": "1", "learnerId": self.ana, "compId": "c1", "level": "X"}))
        body = desc_body(self.ana); body["terms"]["1"]["comps"].pop(0); body["terms"]["1"]["marks"] = {}
        out = self.ok(self.c.put(f"{self.url}/{rec['id']}", json=body))
        self.assertEqual(len(out["terms"]["1"]["comps"]), 1)
        self.assertEqual(self.counts()["desc_mark"], 0)

    def test_rules(self):
        self.ok(self.c.post(self.url, json=desc_body(self.ana)), 201)
        self.bad(self.c.post(self.url, json=desc_body(self.ana, subject="LANGUAGE")), 409)
        for i, terms in enumerate(({"1": {"comps": [{"id": "c1", "name": "A"}, {"id": "c1", "name": "B"}]}}, {"1": {"comps": [{"id": "c1", "name": "A"}, {"id": "c2", "name": " a "}]}},
                                   {"1": {"comps": [{"id": "c1", "name": ""}]}}, {"1": {"comps": [{"id": "../x", "name": "A"}]}}, {"1": {"comps": [{"id": "c1", "name": "A"}], "marks": {self.ana: {"c9": "B"}}}},
                                   {"1": {"comps": [{"id": "c1", "name": "A"}], "marks": {self.ana: {"c1": "Z"}}}}, {"1": {"comps": [{"id": f"c{n}", "name": f"n{n}"} for n in range(31)]}}, {"7": {}})):
            self.bad(self.c.post(self.url, json={"subject": f"S{i}", "terms": terms}))
        self.bad(self.c.post(self.url, json={"subject": "S", "terms": {"1": {"comps": [{"id": "c1", "name": "A"}], "marks": {"nobody": {"c1": "B"}}}}}), 409)

    def test_cascades(self):
        rec = self.ok(self.c.post(self.url, json=desc_body(self.ana)), 201)
        self.c.delete(f"{self.base}/learners/{self.ana}")
        self.assertEqual(self.counts()["desc_mark"], 0)
        self.assertEqual(self.counts()["desc_competency"], 2)
        self.assertEqual(self.c.delete(f"{self.url}/{rec['id']}").status_code, 204)
        self.assertEqual(self.counts()["desc_competency"], 0)


class Export(Base):
    def test_whole_year(self):
        cls = self.mkclass()["id"]; ana = self.mklearner(cls, lrn=LRN)["id"]; test = self.mktest(cls)["id"]
        self.ok(self.c.put(f"{self.base}/teacher", json={"teacherName": "Maria Cruz", "designation": "T3"}))
        self.ok(self.c.put(f"{self.base}/tests/{test}/scores/{ana}", json=sheet()), 201)
        self.ok(self.c.put(f"{self.base}/tests/{test}/scans/s1", json={"data": {"a": 1}}))
        self.ok(self.c.post(f"{self.base}/classes/{cls}/ecr", json=ecr_body(ana, test)), 201)
        kc = self.mkclass("K", "Kind")["id"]; kl = self.mklearner(kc)["id"]
        self.ok(self.c.post(f"{self.base}/classes/{kc}/desc", json=desc_body(kl)), 201)
        self.ok(self.c.put(f"{self.base}/pref/lastTerm", json={"value": "2"}))
        r = self.c.get(f"{self.base}/export")
        out = self.ok(r)
        self.assertIn("attachment", r.headers["Content-Disposition"])
        self.assertNotIn("/", r.headers["Content-Disposition"].split("filename=")[1])
        self.assertEqual((out["format"], out["label"], out["teacher"]["teacherName"], out["pref"]), ("katuwang-year", "2026-2027", "Maria Cruz", {"lastTerm": "2"}))
        by = {c["grade"]: c for c in out["classes"]}
        self.assertEqual(by["7"]["learners"][0]["lrn"], LRN)
        self.assertEqual(len(by["7"]["ecr"]), 1); self.assertEqual(len(by["K"]["desc"]), 1)
        t = out["tests"][0]
        self.assertEqual((len(t["scores"]), t["scores"][0]["answers"]["1"]["a"], t["scans"]), (1, "B", [{"id": "s1", "data": {"a": 1}}]))
        self.assertEqual(len(t["parts"]), 2)

    def test_archived_year_exports_and_empty_year(self):
        out = self.ok(self.c.get(f"{self.base}/export"))
        self.assertEqual((out["classes"], out["tests"]), ([], []))
        self.ok(self.c.post(f"{self.base}/archive"))
        self.ok(self.c.get(f"{self.base}/export"))

    def test_needs_sign_in_and_unknown_year(self):
        self.assertEqual(self.app.test_client().get(f"{self.base}/export").status_code, 401)
        self.assertEqual(self.c.get("/api/years/999/export").status_code, 404)


class Access(Base):
    def test_every_new_route_needs_sign_in_and_obeys_archive(self):
        cls = self.mkclass()["id"]; ana = self.mklearner(cls)["id"]; test = self.mktest(cls)["id"]
        routes = [("put", f"/tests/{test}/scores/{ana}", sheet()), ("put", f"/tests/{test}/scans/s", {"data": 1}), ("post", f"/classes/{cls}/ecr", ecr_body(ana)),
                  ("post", f"/classes/{cls}/desc", desc_body(ana))]
        anon = self.app.test_client()
        for method, path, body in routes:
            self.assertEqual(getattr(anon, method)(self.base + path, json=body).status_code, 401, path)
            self.assertEqual(getattr(self.c, method)(self.base + path, json=body, headers={"Origin": "http://evil.example"}).status_code, 403, path)
        for method, path in (("get", f"/tests/{test}/scores"), ("get", f"/tests/{test}/scans"), ("get", f"/classes/{cls}/ecr"), ("get", f"/classes/{cls}/desc")):
            self.assertEqual(getattr(anon, method)(self.base + path).status_code, 401, path)
        self.ok(self.c.post(f"{self.base}/archive"))
        for method, path, body in routes:
            r = getattr(self.c, method)(self.base + path, json=body)
            self.assertEqual((r.status_code, r.json["code"]), (409, "read_only"), path)
        self.assertEqual(self.ok(self.c.get(f"{self.base}/tests/{test}/scores")), [])


class Fuzz(Base):
    def setUp(self):
        super().setUp()
        self.cls = self.mkclass()["id"]; self.ana = self.mklearner(self.cls)["id"]; self.test = self.mktest(self.cls)["id"]
        self.ecr = self.ok(self.c.post(f"{self.base}/classes/{self.cls}/ecr", json=ecr_body(self.ana)), 201)["id"]
        self.desc = self.ok(self.c.post(f"{self.base}/classes/{self.cls}/desc", json=desc_body(self.ana)), 201)["id"]
        self.tables = set(self.counts())

    def assert_calm(self, r, label):
        self.assertLess(r.status_code, 500, f"{label}: {r.get_data(as_text=True)[:200]}")
        body = r.get_data(as_text=True)
        for leak in ("Traceback", "sqlite", "CHECK constraint", "SELECT ", "INSERT INTO", ".py", "constraint failed"):
            self.assertNotIn(leak, body, label)

    def send(self, method, url, body):
        try:
            data = json.dumps(body)
        except ValueError:
            return None
        return getattr(self.c, method)(url, data=data, content_type="application/json")

    def routes(self):
        b = self.base
        return [
            ("put", f"{b}/tests/{self.test}/scores/{self.ana}", lambda v: {"set": v, "score": v, "total": v, "complete": v, "status": v,
                                                                            "pages": {"1": {"score": v, "total": v, "file": v, "at": v, "look": v}}, "answers": {"1": {"a": v, "st": v, "ok": v, "fx": v}}}),
            ("put", f"{b}/tests/{self.test}/scans/{'s1'}", lambda v: {"data": v}),
            ("post", f"{b}/classes/{self.cls}/ecr", lambda v: {"id": v, "subject": v, "preset": v, "weights": v, "split": v, "termsUsed": v, "parts": v, "terms": v}),
            ("put", f"{b}/classes/{self.cls}/ecr/{self.ecr}", lambda v: {"subject": v, "terms": {"1": {"cols": {"ww": [{"hps": v, "title": v, "testId": v}]}, "scores": {self.ana: {"ww0": v}}}}}),
            ("put", f"{b}/classes/{self.cls}/ecr/{self.ecr}/cell", lambda v: {"term": v, "learnerId": v, "key": v, "value": v}),
            ("post", f"{b}/classes/{self.cls}/desc", lambda v: {"id": v, "subject": v, "termsUsed": v, "terms": v}),
            ("put", f"{b}/classes/{self.cls}/desc/{self.desc}", lambda v: {"subject": v, "terms": {"1": {"comps": [{"id": v, "name": v}], "marks": {self.ana: {"c1": v}}}}}),
            ("put", f"{b}/classes/{self.cls}/desc/{self.desc}/mark", lambda v: {"term": v, "learnerId": v, "compId": v, "level": v}),
            ("put", f"{b}/classes/{self.cls}/attendance/mark", lambda v: {"learnerId": v, "day": v, "mark": v}),   # ecrprev S2: attendance
            ("put", f"{b}/classes/{self.cls}/attendance/off", lambda v: {"day": v, "off": v, "note": v}),
        ]

    def test_hostile_text_and_wrong_types_in_every_field(self):
        for method, url, make in self.routes():
            for v in HOSTILE + WRONG_TYPES:
                r = self.send(method, url, make(v))
                if r is not None:
                    self.assert_calm(r, f"{method} {url} {str(v)[:20]!r}")
        self.assertEqual(set(self.counts()), self.tables)

    def test_every_field_alone_with_wrong_types(self):
        good = {"post " + f"{self.base}/classes/{self.cls}/ecr": ecr_body(self.ana, subject="Other"), "post " + f"{self.base}/classes/{self.cls}/desc": desc_body(self.ana, subject="Other"),
                "put " + f"{self.base}/tests/{self.test}/scores/{self.ben}" if False else "put " + f"{self.base}/tests/{self.test}/scores/{self.ana}": sheet()}
        for key, body in good.items():
            method, url = key.split(" ", 1)
            for field in list(body):
                for v in WRONG_TYPES:
                    r = self.send(method, url, {**body, field: v})
                    if r is not None:
                        self.assert_calm(r, f"{key} {field}={v!r}")

    def test_nested_junk(self):
        junk = [None, 1, "x", True, [], {}, [None], [[]], {"a": [1]}, 1e400, -1, 2 ** 70]
        for v in junk:
            for body in ({"subject": "J", "terms": {"1": v}}, {"subject": "J", "terms": {"1": {"cols": v}}}, {"subject": "J", "terms": {"1": {"cols": {"ww": v}}}},
                         {"subject": "J", "terms": {"1": {"cols": {"ww": [v]}}}}, {"subject": "J", "terms": {"1": {"scores": {self.ana: v}}}}, {"subject": "J", "terms": {"1": {"comps": [v]}}},
                         {"subject": "J", "terms": {"1": {"marks": v}}}):
                for kind in ("ecr", "desc"):
                    r = self.send("post", f"{self.base}/classes/{self.cls}/{kind}", body)
                    if r is not None:
                        self.assert_calm(r, f"{kind} {body!r}"[:90])
            for body in ({"pages": v}, {"pages": {"1": v}}, {"answers": v}, {"answers": {"1": v}}):
                r = self.send("put", f"{self.base}/tests/{self.test}/scores/{self.ana}", body)
                if r is not None:
                    self.assert_calm(r, repr(body)[:90])

    def test_injection_text_is_stored_as_text(self):
        evil = "x'); DROP TABLE score;--"
        body = sheet(pages={"1": page(file=evil)}, answers={"1": {"a": "A", "st": evil[:20], "ok": True}})
        self.ok(self.c.put(f"{self.base}/tests/{self.test}/scores/{self.ana}", json=body), 201)
        self.ok(self.c.put(f"{self.base}/tests/{self.test}/scans/s1", json={"data": evil}))
        self.ok(self.c.post(f"{self.base}/classes/{self.cls}/ecr", json=ecr_body(self.ana, subject=evil, parts=[evil])), 201)
        self.ok(self.c.post(f"{self.base}/classes/{self.cls}/desc", json=desc_body(self.ana, subject="' OR 1=1 --")), 201)
        self.assertEqual(self.ok(self.c.get(f"{self.base}/tests/{self.test}/scores/{self.ana}"))["pages"]["1"]["file"], evil)
        self.assertEqual(set(self.counts()), self.tables)
        self.assertEqual(self.ok(self.c.get(f"{self.base}/export"))["tests"][0]["scans"][0]["data"], evil)

    def test_injection_in_urls(self):
        for part in ("x'%20OR%201=1", "1;DROP%20TABLE%20score", "%00", "..%2F..%2Fapp.db", "%E0%A4%A", "a" * 3000):
            for method, path in (("get", f"/tests/{part}/scores"), ("put", f"/tests/{part}/scores/{part}"), ("delete", f"/tests/{self.test}/scores/{part}"),
                                 ("get", f"/tests/{self.test}/scores/{part}"), ("put", f"/tests/{part}/scans/{part}"), ("delete", f"/tests/{self.test}/scans/{part}"),
                                 ("get", f"/classes/{part}/ecr"), ("get", f"/classes/{self.cls}/ecr/{part}"), ("put", f"/classes/{self.cls}/ecr/{part}/cell"),
                                 ("delete", f"/classes/{part}/desc/{part}"), ("put", f"/classes/{self.cls}/desc/{part}/mark")):
                self.assert_calm(getattr(self.c, method)(self.base + path, json={}), f"{method} {path[:50]}")
        self.assertEqual(set(self.counts()), self.tables)
        self.assertEqual(self.counts()["ecr_record"], 1)

    def test_odd_json_and_big_bodies(self):
        for body in ("[" * 200000, '{"a":' * 50000, '{"terms": ' + "[" * 100000 + "}", '{"subject": "A", "subject": "B"}', '{"score": NaN}', '{"data": "\\ud800"}'):
            for method, path in (("put", f"/tests/{self.test}/scores/{self.ana}"), ("put", f"/tests/{self.test}/scans/s9"), ("post", f"/classes/{self.cls}/ecr"),
                                 ("post", f"/classes/{self.cls}/desc"), ("put", f"/classes/{self.cls}/ecr/{self.ecr}/cell")):
                r = getattr(self.c, method)(self.base + path, data=body.encode("utf-8", "surrogatepass"), content_type="application/json")
                self.assert_calm(r, f"{method} {path[:40]} {body[:20]!r}")
        big = {"subject": "Big", "terms": {"1": {"scores": {self.ana: {f"ww{i % 100}": 1 for i in range(5000)}}}}}
        self.assert_calm(self.c.post(f"{self.base}/classes/{self.cls}/ecr", json=big), "big scores")
        self.assertEqual(set(self.counts()), self.tables)

    def test_every_year_route_is_covered(self):
        """A sweep: every route of the year API (records and records_more) is named in a test file of this folder, so a new route cannot slip in unfuzzed."""
        import pathlib
        tests_text = "".join(p.read_text(encoding="utf-8") for p in pathlib.Path(__file__).parent.glob("test_records*.py"))
        missing = []
        for rule in self.app.url_map.iter_rules():
            if not rule.endpoint.startswith(("records.", "records_more.")):
                continue
            tail = rule.rule.split("<int:year_id>/", 1)[1]
            first = tail.split("/")[0]
            segments = [s for s in tail.split("/") if not s.startswith("<")]
            probe = "/" + "/".join(segments[-1:])
            if probe not in tests_text and segments[-1] not in tests_text:
                missing.append(rule.rule)
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
