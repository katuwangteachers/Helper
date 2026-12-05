"""license T2b: on Free, the classes after the first 2 are read-only (view, print, delete). A backup restore cannot bring them back editable."""
import io
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from backend.app import create_app

from .helpers import TEST_PASSWORD, make_config, signed_client
from .test_license_check import PUB, make_code

DAY = date(2026, 12, 5)


class ClassLock(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.day = DAY
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3", LICENSE_ENFORCE=False, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day))
        self.c = signed_client(self.app)
        self.year = self.c.post("/api/years", json={"label": "2026-2027"}).json["year"]["id"]
        self.base = f"/api/years/{self.year}"
        self.cls, self.lrn, self.tst = {}, {}, {}
        for s in "ABCD":  # an older build or a trial: 4 classes exist, each with a learner and a test
            self.cls[s] = self.c.post(f"{self.base}/classes", json={"grade": "7", "section": s}).json["id"]
            self.lrn[s] = self.c.post(f"{self.base}/classes/{self.cls[s]}/learners", json={"lastName": f"L{s}", "firstName": "Ana"}).json["id"]
            self.tst[s] = self.c.post(f"{self.base}/tests", json={"classId": self.cls[s], "title": "Q", "subject": "Math", "term": "1",
                                                                   "parts": [{"id": f"p{s}", "type": "mc", "count": 5, "points": 1}]}).json["id"]
        self.enforce(True)

    def tearDown(self):
        self.temp.cleanup()

    def enforce(self, on):
        self.app.config["LICENSE_ENFORCE"] = on

    def flags(self):
        r = self.c.get(f"{self.base}/classes")
        by = {c["section"]: c["locked"] for c in r.json}
        return [by.get(s) for s in "ABCD"]

    def changes(self, s):
        """One change of each kind to the class `s`; returns the status codes."""
        c, b, cid, lid, tid = self.c, self.base, self.cls[s], self.lrn[s], self.tst[s]
        return [
            c.put(f"{b}/classes/{cid}", json={"grade": "7", "section": s, "adviser": "X"}).status_code,
            c.post(f"{b}/classes/{cid}/learners", json={"lastName": "New", "firstName": "One"}).status_code,
            c.put(f"{b}/learners/{lid}", json={"lastName": "Changed", "firstName": "Ana"}).status_code,
            c.post(f"{b}/tests", json={"classId": cid, "title": "T2", "subject": "Math", "term": "1", "parts": [{"id": f"q{s}", "type": "mc", "count": 3, "points": 1}]}).status_code,
            c.put(f"{b}/tests/{tid}", json={"classId": cid, "title": "T3", "subject": "Math", "term": "1", "parts": [{"id": f"p{s}", "type": "mc", "count": 3, "points": 1}]}).status_code,
            c.put(f"{b}/tests/{tid}/scores/{lid}", json={"score": 1}).status_code,
            c.put(f"{b}/tests/{tid}/scans/s1", json={"data": 1}).status_code,
            c.put(f"{b}/classes/{cid}/attendance/mark", json={"learnerId": lid, "day": "2026-12-03", "mark": "A"}).status_code,
            c.post(f"{b}/classes/{cid}/ecr", json={}).status_code,
        ]

    def test_flags_first_two_open_the_rest_locked(self):
        self.assertEqual(self.flags(), [False, False, True, True])

    def test_every_kind_of_change_to_a_locked_class_is_refused_and_reading_is_open(self):
        for s in "CD":
            for status in self.changes(s):
                self.assertEqual(status, 402, s)
            r = self.c.put(f"{self.base}/classes/{self.cls[s]}", json={"grade": "7", "section": s})
            self.assertEqual((r.json["code"], r.json["classId"]), ("class_locked", self.cls[s]))
            self.assertIn("first 2", r.json["error"])
        for url in ("/classes", f"/classes/{self.cls['C']}/learners", "/tests", f"/tests/{self.tst['C']}"):
            self.assertEqual(self.c.get(self.base + url).status_code, 200, url)

    def test_the_first_two_classes_are_not_touched_by_the_lock(self):
        for s in "AB":
            self.assertNotIn(402, self.changes(s), s)

    def test_deleting_a_locked_class_is_allowed_and_deleting_an_open_one_opens_the_next(self):
        self.assertEqual(self.c.delete(f"{self.base}/classes/{self.cls['D']}").status_code, 204)
        self.assertEqual(self.c.delete(f"{self.base}/classes/{self.cls['A']}").status_code, 204)
        by = {c["section"]: c["locked"] for c in self.c.get(f"{self.base}/classes").json}
        self.assertEqual(by, {"B": False, "C": False})  # two left, both open
        self.assertNotIn(402, self.changes("C"))

    def test_the_new_class_goes_to_the_end_and_cannot_jump_the_order(self):
        self.c.delete(f"{self.base}/classes/{self.cls['C']}")
        self.c.delete(f"{self.base}/classes/{self.cls['D']}")
        self.assertEqual(self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "E"}).status_code, 402)  # T2: 2 classes already
        self.c.delete(f"{self.base}/classes/{self.cls['B']}")
        self.assertEqual(self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "E"}).status_code, 201)
        self.assertEqual([c["locked"] for c in self.c.get(f"{self.base}/classes").json], [False, False])

    def test_premium_and_the_trial_open_everything_and_the_end_of_the_trial_locks_again(self):
        self.assertEqual(self.c.post("/api/license/trial").status_code, 201)
        self.assertEqual(self.flags(), [False] * 4)
        self.assertNotIn(402, self.changes("D"))
        self.day = DAY + timedelta(days=8)
        self.assertEqual(self.flags(), [False, False, True, True])
        self.assertEqual(self.changes("D")[0], 402)

    def test_a_paid_license_opens_everything(self):
        self.assertEqual(self.c.post("/api/license/activate", json={"code": make_code(issued=DAY.isoformat(), expires="2027-12-05")}).status_code, 200)
        self.assertEqual(self.flags(), [False] * 4)
        self.assertNotIn(402, self.changes("C"))

    def test_dev_build_is_not_locked(self):
        self.enforce(False)
        self.assertEqual(self.flags(), [False] * 4)
        self.assertNotIn(402, self.changes("D"))

    def test_carry_over_keeps_the_same_classes_first(self):
        new = self.c.post("/api/years", json={"label": "2027-2028", "carryFrom": self.year, "carry": "classes"}).json["year"]["id"]
        r = self.c.get(f"/api/years/{new}/classes")
        self.assertEqual({c["section"]: c["locked"] for c in r.json}, {"A": False, "B": False, "C": True, "D": True})

    # ---- a backup restore must not bring locked classes back editable
    def download(self):
        r = self.c.post("/api/backup")
        data = r.data
        r.close()
        return data

    def restore(self, data):
        return self.c.post("/api/backup/restore", data={"file": (io.BytesIO(data), "b.zip"), "password": TEST_PASSWORD}, content_type="multipart/form-data")

    def test_restoring_a_backup_keeps_the_same_classes_locked(self):
        data = self.download()  # 4 classes
        self.c.delete(f"{self.base}/classes/{self.cls['A']}")
        self.c.delete(f"{self.base}/classes/{self.cls['B']}")
        self.assertEqual(self.flags(), [None, None, False, False])
        r = self.restore(data)
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True)[:300])
        self.assertEqual(self.flags(), [False, False, True, True])
        for s in "CD":
            self.assertEqual(self.changes(s)[0], 402)
        self.assertEqual(self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "E"}).status_code, 402)

    def test_a_backup_made_during_the_trial_is_locked_when_restored_on_free(self):
        self.c.post("/api/license/trial")
        self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "E"})  # a 5th class during the trial
        data = self.download()
        self.day = DAY + timedelta(days=10)  # trial over
        self.assertEqual(self.restore(data).status_code, 200)
        by = {c["section"]: c["locked"] for c in self.c.get(f"{self.base}/classes").json}
        self.assertEqual(by, {"A": False, "B": False, "C": True, "D": True, "E": True})

    def test_restoring_does_not_reset_the_trial(self):
        data = self.download()
        self.c.post("/api/license/trial")
        self.day = DAY + timedelta(days=10)
        self.restore(data)
        st = self.c.get("/api/license").json
        self.assertEqual((st["trial"]["state"], st["tier"]), ("ended", "free"))
        self.assertEqual(self.c.post("/api/license/trial").status_code, 409)


if __name__ == "__main__":
    unittest.main()
