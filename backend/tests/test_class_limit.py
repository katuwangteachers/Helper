"""license T2: the Free plan allows 2 classes in a school year; Premium, the trial and dev builds do not."""
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from backend.app import create_app

from .helpers import make_config, signed_client
from .test_license_check import PUB, make_code

DAY = date(2026, 12, 5)


class ClassLimit(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.day = DAY
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3", LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day))
        self.c = signed_client(self.app)
        self.year = self.c.post("/api/years", json={"label": "2026-2027"}).json["year"]["id"]
        self.base = f"/api/years/{self.year}"

    def tearDown(self):
        self.temp.cleanup()

    def add(self, section, grade="7"):
        return self.c.post(f"{self.base}/classes", json={"grade": grade, "section": section})

    def count(self):
        return len(self.c.get(f"{self.base}/classes").json)

    def test_free_gets_two_and_the_third_is_refused_in_plain_words(self):
        self.assertEqual([self.add("A").status_code, self.add("B").status_code], [201, 201])
        r = self.add("C")
        self.assertEqual((r.status_code, r.json["code"], r.json["limit"], r.json["used"]), (402, "limit_classes", 2, 2))
        self.assertIn("2 classes", r.json["error"])
        self.assertEqual(self.count(), 2)

    def test_a_bad_class_still_gets_its_own_error_first(self):
        self.add("A"); self.add("B")
        r = self.add("A")  # a duplicate, not a limit problem
        self.assertEqual(r.status_code, 409)

    def test_editing_and_deleting_stay_open_and_deleting_makes_room(self):
        a, b = self.add("A").json["id"], self.add("B").json["id"]
        self.assertEqual(self.c.put(f"{self.base}/classes/{a}", json={"grade": "7", "section": "A1"}).status_code, 200)
        self.assertEqual(self.c.delete(f"{self.base}/classes/{b}").status_code, 204)
        self.assertEqual(self.add("C").status_code, 201)

    def test_two_classes_per_school_year_not_in_total(self):
        self.add("A"); self.add("B")
        other = self.c.post("/api/years", json={"label": "2027-2028"}).json["year"]["id"]
        r = self.c.post(f"/api/years/{other}/classes", json={"grade": "7", "section": "A"})
        self.assertEqual(r.status_code, 201)

    def test_someone_with_more_keeps_them_but_cannot_add(self):
        self.app.config["LICENSE_ENFORCE"] = False  # an older build, no limits: 3 classes exist
        for s in "ABC":
            self.assertEqual(self.add(s).status_code, 201)
        self.app.config["LICENSE_ENFORCE"] = True
        self.assertEqual(self.count(), 3)
        self.assertEqual(self.add("D").status_code, 402)
        self.assertEqual(self.c.get(f"{self.base}/classes").status_code, 200)

    def test_premium_license_trial_and_dev_build_are_not_limited(self):
        self.assertEqual(self.c.post("/api/license/activate", json={"code": make_code(issued=DAY.isoformat(), expires="2027-12-05")}).status_code, 200)
        for s in "ABCD":
            self.assertEqual(self.add(s).status_code, 201, s)

    def test_trial_lifts_the_limit_for_its_days_only(self):
        self.add("A"); self.add("B")
        self.assertEqual(self.add("C").status_code, 402)
        self.assertEqual(self.c.post("/api/license/trial").status_code, 201)
        self.assertEqual(self.add("C").status_code, 201)
        self.day = DAY + timedelta(days=8)  # the trial ended: the 3 classes stay, no 4th
        self.assertEqual(self.count(), 3)
        self.assertEqual(self.add("D").status_code, 402)

    def test_dev_build_not_enforced(self):
        self.app.config["LICENSE_ENFORCE"] = False
        for s in "ABC":
            self.assertEqual(self.add(s).status_code, 201)


if __name__ == "__main__":
    unittest.main()
