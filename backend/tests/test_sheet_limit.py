"""license T3: the Free plan checks up to 100 answer sheets in each TERM of a school year. Re-checking is free, deleting does not refund,
a backup restore does not roll the counter back; typed scores do not count; Premium, the trial and dev builds are not limited."""
import io
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from backend.app import create_app
from backend.app import tiers

from .helpers import TEST_PASSWORD, make_config, signed_client
from .test_license_check import PUB, make_code

DAY = date(2026, 12, 5)
PAGE = {"1": {"score": 3, "total": 5, "file": "scan1.jpg", "at": "2026-12-05T08:00:00"}}


class SheetLimit(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.day = DAY
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3", LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day))
        self.c = signed_client(self.app)
        self.year = self.c.post("/api/years", json={"label": "2026-2027"}).json["year"]["id"]
        self.base = f"/api/years/{self.year}"
        self.cls = self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "A"}).json["id"]
        self.test = self.c.post(f"{self.base}/tests", json={"classId": self.cls, "title": "Q", "subject": "Math", "term": "1",
                                                              "parts": [{"id": "p", "type": "mc", "count": 5, "points": 1}]}).json["id"]
        self.learners = []
        self.limit = tiers.LIMITS["sheets"]
        tiers.LIMITS["sheets"] = 5  # a small limit keeps most tests quick; one test below uses the real 100

    def tearDown(self):
        tiers.LIMITS["sheets"] = self.limit
        self.temp.cleanup()

    def learner(self, n):
        while len(self.learners) < n:
            self.learners.append(self.c.post(f"{self.base}/classes/{self.cls}/learners", json={"lastName": f"L{len(self.learners)}", "firstName": "Ana"}).json["id"])
        return self.learners[n - 1]

    def check(self, n, pages=PAGE, test=None):
        return self.c.put(f"{self.base}/tests/{test or self.test}/scores/{self.learner(n)}", json={"score": 3, "total": 5, "pages": pages})

    def used(self):
        return self.c.get("/api/license").json["usage"]["sheets"]

    def test_the_sixth_new_sheet_is_refused_in_plain_words(self):
        self.assertEqual([self.check(n).status_code for n in range(1, 6)], [201] * 5)
        r = self.check(6)
        self.assertEqual((r.status_code, r.json["code"], r.json["limit"], r.json["used"]), (402, "limit_sheets", 5, 5))
        self.assertIn("answer sheets", r.json["error"])
        self.assertEqual(self.used(), 5)
        self.assertEqual(len(self.c.get(f"{self.base}/tests/{self.test}/scores").json), 5)  # nothing saved for the 6th

    def test_the_real_limit_is_100(self):
        tiers.LIMITS["sheets"] = self.limit
        self.assertEqual(self.limit, 100)
        self.learner(101)
        for n in range(1, 101):
            self.assertEqual(self.check(n).status_code, 201, n)
        self.assertEqual(self.check(101).status_code, 402)
        self.assertEqual(self.used(), 100)

    def test_checking_the_same_learner_and_test_again_does_not_count_and_still_works_at_the_limit(self):
        for n in range(1, 6):
            self.check(n)
        r = self.check(3)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.used(), 5)

    def test_typed_scores_do_not_count(self):
        for n in range(1, 9):
            r = self.c.put(f"{self.base}/tests/{self.test}/scores/{self.learner(n)}", json={"score": 3, "total": 5})
            self.assertEqual(r.status_code, 201)
        self.assertEqual(self.used(), 0)
        self.assertEqual(self.check(1).status_code, 200)  # replacing a typed score by a scan is a new checked sheet
        self.assertEqual(self.used(), 1)

    def test_a_refused_save_that_is_invalid_does_not_count(self):
        r = self.check(1, pages={"1": {"score": 3, "total": 5, "file": "x.jpg"}})  # no time: invalid
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.used(), 0)

    def test_deleting_does_not_refund(self):
        for n in range(1, 6):
            self.check(n)
        self.assertEqual(self.c.delete(f"{self.base}/tests/{self.test}/scores/{self.learner(1)}").status_code, 204)
        self.assertEqual(self.used(), 5)
        self.assertEqual(self.check(6).status_code, 402)
        self.c.delete(f"{self.base}/tests/{self.test}")
        self.c.delete(f"{self.base}/classes/{self.cls}")
        self.assertEqual(self.used(), 5)

    def test_viewing_printing_and_typing_stay_open_at_the_limit(self):
        for n in range(1, 6):
            self.check(n)
        self.assertEqual(self.c.get(f"{self.base}/tests/{self.test}/scores").status_code, 200)
        self.assertEqual(self.c.put(f"{self.base}/tests/{self.test}/scores/{self.learner(6)}", json={"score": 2, "total": 5}).status_code, 201)

    def test_each_term_counts_on_its_own(self):
        for n in range(1, 6):
            self.check(n)
        self.assertEqual(self.check(6).status_code, 402)
        t2 = self.c.post(f"{self.base}/tests", json={"classId": self.cls, "title": "Q2", "subject": "Math", "term": "2",
                                                      "parts": [{"id": "p2", "type": "mc", "count": 5, "points": 1}]}).json["id"]
        for n in range(1, 6):  # a fresh allowance in the 2nd term
            self.assertEqual(self.check(n, test=t2).status_code, 201)
        self.assertEqual(self.check(6, test=t2).status_code, 402)
        self.assertEqual(self.check(3, test=t2).status_code, 200)  # re-checking is still free
        u = self.c.get("/api/license").json["usage"]
        self.assertEqual(u["terms"], {"1": 5, "2": 5, "3": 0})
        t3 = self.c.post(f"{self.base}/tests", json={"classId": self.cls, "title": "Q3", "subject": "Math", "term": "3",
                                                      "parts": [{"id": "p3", "type": "mc", "count": 5, "points": 1}]}).json["id"]
        self.assertEqual(self.check(1, test=t3).status_code, 201)

    def test_each_school_year_counts_on_its_own(self):
        for n in range(1, 6):
            self.check(n)
        y2 = self.c.post("/api/years", json={"label": "2027-2028"}).json["year"]["id"]
        b2 = f"/api/years/{y2}"
        cls = self.c.post(f"{b2}/classes", json={"grade": "7", "section": "A"}).json["id"]
        lrn = self.c.post(f"{b2}/classes/{cls}/learners", json={"lastName": "N", "firstName": "Ana"}).json["id"]
        tst = self.c.post(f"{b2}/tests", json={"classId": cls, "title": "Q", "subject": "Math", "term": "1", "parts": [{"id": "p", "type": "mc", "count": 5, "points": 1}]}).json["id"]
        self.assertEqual(self.c.put(f"{b2}/tests/{tst}/scores/{lrn}", json={"score": 1, "total": 5, "pages": PAGE}).status_code, 201)

    def test_premium_trial_and_dev_are_not_limited(self):
        for n in range(1, 6):
            self.check(n)
        self.assertEqual(self.check(6).status_code, 402)
        self.c.post("/api/license/trial")
        self.assertEqual(self.check(6).status_code, 201)
        self.assertEqual(self.check(7).status_code, 201)
        self.assertEqual(self.used(), 5)  # sheets checked in the trial are not counted against Free
        self.day = DAY + timedelta(days=10)  # trial over
        self.assertEqual(self.check(8).status_code, 402)
        self.assertEqual(self.c.post("/api/license/activate", json={"code": make_code(issued=self.day.isoformat(), expires=(self.day + timedelta(days=365)).isoformat())}).status_code, 200)
        self.assertEqual(self.check(8).status_code, 201)
        self.app.config["LICENSE_ENFORCE"] = False
        self.assertEqual(self.check(9).status_code, 201)

    def test_usage_in_the_license_reply(self):
        self.check(1)
        u = self.c.get("/api/license").json["usage"]
        self.assertEqual(u, {"schoolYear": "2026-2027", "classes": 1, "sheets": 1, "terms": {"1": 1, "2": 0, "3": 0}})

    def test_a_backup_restore_does_not_roll_the_counter_back(self):
        for n in range(1, 4):
            self.check(n)
        r = self.c.post("/api/backup")
        data = r.data
        r.close()
        for n in range(4, 6):
            self.check(n)
        res = self.c.post("/api/backup/restore", data={"file": (io.BytesIO(data), "b.zip"), "password": TEST_PASSWORD}, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 200, res.get_data(as_text=True)[:300])
        self.assertEqual(self.used(), 5)
        self.assertEqual(self.check(6).status_code, 402)
        self.assertEqual(self.check(2).status_code, 200)  # a sheet already counted is still free to re-check


if __name__ == "__main__":
    unittest.main()
