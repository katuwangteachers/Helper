"""accounts A9d: an old-style .katuwang file (one JSON) goes through the same inspect and restore routes."""
import io
import json
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app

from .helpers import TEST_PASSWORD, make_config, signed_client

PNG_URL = "data:image/png;base64,iVBORw0KGgo="  # not a full picture, only its start: judged by the first bytes like the old school page


def old_snapshot(**change):
    data = {
        "profile": [{"id": "school", "schoolName": "Mabini Elementary School", "schoolId": "123456", "division": "Batangas", "teacherName": "Maria Cruz",
                     "designation": "Teacher III", "schoolYear": "2026-2027", "street": "Rizal St."}],
        "classes": [{"id": "cls_a", "schoolYear": "2026-2027", "grade": "7", "section": "Rizal", "adviser": "Ms. Cruz"},
                    {"id": "cls_old", "schoolYear": "2025-2026", "grade": "6", "section": "Mabini", "adviser": ""}],
        "learners": [{"id": "l1", "classId": "cls_a", "lastName": "Santos", "firstName": "Ana", "middleName": "", "lrn": "123456789012", "sex": "F"},
                     {"id": "l2", "classId": "cls_a", "lastName": "Reyes", "firstName": "Ben", "middleName": "", "lrn": "12", "sex": "M"},
                     {"id": "lo", "classId": "cls_old", "lastName": "Old", "firstName": "Timer", "lrn": "", "sex": "M"}],
        "tests": [], "scores": [], "scans": [],
        "meta": [{"id": "lang", "value": "fil"}, {"id": "passPct", "value": "75"}, {"id": "classId", "value": "cls_a"}, {"id": "mystery", "value": "x"}],
    }
    snap = {"app": "katuwang", "version": 1, "savedAt": "2026-11-30T01:02:03.000Z", "data": data}
    snap.update(change)
    return snap


class OldBackup(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app = create_app(make_config(self.folder / "t.sqlite3"))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def send(self, path, snap, password=None, raw=None):
        body = raw if raw is not None else json.dumps(snap).encode()
        form = {"file": (io.BytesIO(body), "old.katuwang")}
        if password is not None:
            form["password"] = password
        return self.c.post(path, data=form, content_type="multipart/form-data")

    def years(self):
        return self.c.get("/api/years").json

    def test_inspect_says_what_is_inside_and_changes_nothing(self):
        r = self.send("/api/backup/inspect", old_snapshot())
        self.assertEqual(r.status_code, 200, r.json)
        j = r.json
        self.assertTrue(j["oldFormat"])
        self.assertEqual(j["school"], "Mabini Elementary School")
        self.assertEqual({y["label"] for y in j["years"]}, {"2025-2026", "2026-2027"})
        by = {y["label"]: y for y in j["years"]}
        self.assertEqual((by["2026-2027"]["classes"], by["2026-2027"]["learners"]), (1, 2))
        self.assertEqual(j["createdAt"], "2026-11-30T01:02:03.000Z")
        self.assertEqual(j["found"]["learners"], 3)
        self.assertTrue(any("LRN" in p for p in j["problems"]))  # the short LRN was fixed and reported
        self.assertEqual(self.years()["years"], [])
        self.assertEqual(list((self.folder / "backups").glob("*")) if (self.folder / "backups").exists() else [], [])

    def test_restore_builds_the_years_and_keeps_this_sign_in(self):
        r = self.send("/api/backup/restore", old_snapshot(), password=TEST_PASSWORD)
        self.assertEqual(r.status_code, 200, r.json)
        self.assertTrue(r.json["oldFormat"])
        state = self.years()
        ids = {y["label"]: y["id"] for y in state["years"]}
        self.assertEqual(set(ids), {"2025-2026", "2026-2027"})
        self.assertEqual(state["currentId"], ids["2026-2027"])
        classes = self.c.get(f"/api/years/{ids['2026-2027']}/classes").json
        self.assertEqual([c["section"] for c in classes], ["Rizal"])
        self.assertEqual(self.c.get("/api/school").json["schoolName"], "Mabini Elementary School")
        self.assertEqual(self.c.get("/api/settings").json["lang"], "fil")
        self.assertTrue((self.folder / "backups" / r.json["safetyCopy"]).exists())
        self.assertEqual(self.c.get("/api/auth/me").json["signedIn"], True)
        self.assertEqual(self.c.get("/api/health").status_code, 200)

    def test_wrong_password_changes_nothing(self):
        r = self.send("/api/backup/restore", old_snapshot(), password="not it")
        self.assertEqual(r.status_code, 401)
        self.assertEqual(r.json["code"], "wrong_password")
        self.assertEqual(self.years()["years"], [])

    def test_a_restored_old_file_can_be_backed_up_and_restored_again(self):
        self.send("/api/backup/restore", old_snapshot(), password=TEST_PASSWORD)
        zipped = self.c.post("/api/backup")
        data = zipped.data
        zipped.close()
        r = self.c.post("/api/backup/inspect", data={"file": (io.BytesIO(data), "b.zip")}, content_type="multipart/form-data")
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("oldFormat", r.json)
        self.assertEqual(len(r.json["years"]), 2)

    def test_refused_files(self):
        cases = [
            (b"not json at all", 400, "not_a_backup"),
            (b"[" * 5000, 400, "not_a_backup"),
            (json.dumps({"app": "other", "data": {}}).encode(), 400, "not_a_backup"),
            (json.dumps({"app": "katuwang", "version": 1, "data": []}).encode(), 400, "not_a_backup"),
            (json.dumps(old_snapshot(version=2)).encode(), 409, "too_new"),
            (json.dumps(old_snapshot(version="1")).encode(), 409, "too_new"),
        ]
        for body, status, code in cases:
            r = self.send("/api/backup/inspect", None, raw=body)
            self.assertEqual((r.status_code, r.json["code"]), (status, code), body[:30])
        bad_rows = old_snapshot()
        bad_rows["data"]["learners"].append("text")
        r = self.send("/api/backup/inspect", bad_rows)
        self.assertEqual((r.status_code, r.json["code"]), (400, "bad_backup"))
        no_id = old_snapshot()
        no_id["data"]["classes"].append({"grade": "7"})
        self.assertEqual(self.send("/api/backup/inspect", no_id).status_code, 400)
        not_list = old_snapshot()
        not_list["data"]["tests"] = {"a": 1}
        self.assertEqual(self.send("/api/backup/inspect", not_list).status_code, 400)
        self.assertEqual(self.years()["years"], [])

    def test_hostile_text_stays_text_and_loose_rows_are_reported(self):
        snap = old_snapshot()
        snap["data"]["classes"].append({"id": "x'; DROP TABLE class;--", "schoolYear": "2026-2027", "grade": "Grade 8", "section": "<script>", "adviser": "\u202e"})
        snap["data"]["learners"].append({"id": "n", "classId": "nope", "lastName": "Orphan", "firstName": "X"})
        snap["data"]["profile"][0]["logo"] = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="
        r = self.send("/api/backup/restore", snap, password=TEST_PASSWORD)
        self.assertEqual(r.status_code, 200, r.json)
        self.assertGreaterEqual(r.json["skipped"]["learners"], 1)
        ids = {y["label"]: y["id"] for y in self.years()["years"]}
        sections = [c["section"] for c in self.c.get(f"/api/years/{ids['2026-2027']}/classes").json]
        self.assertIn("<script>", sections)
        self.assertEqual(self.c.get("/api/school/logo").status_code, 404)  # an SVG logo is not kept

    def test_an_empty_old_file_is_refused_so_it_cannot_erase_everything(self):
        self.send("/api/backup/restore", old_snapshot(), password=TEST_PASSWORD)
        before = self.years()
        for data in ({}, {"classes": [], "learners": []}):
            for path, pw in (("/api/backup/inspect", None), ("/api/backup/restore", TEST_PASSWORD)):
                r = self.send(path, old_snapshot(data=data), password=pw)
                self.assertEqual((r.status_code, r.json["code"]), (400, "empty_backup"), (path, data))
        self.assertEqual(self.years(), before)

    def test_needs_sign_in_and_a_file(self):
        c = self.app.test_client()
        r = c.post("/api/backup/inspect", data={"file": (io.BytesIO(b"{}"), "a.katuwang")}, content_type="multipart/form-data")
        self.assertEqual(r.status_code, 401)
        r = self.c.post("/api/backup/inspect", data={}, content_type="multipart/form-data")
        self.assertEqual(r.status_code, 400)


if __name__ == "__main__":
    unittest.main()
