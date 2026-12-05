"""ecrprev S2: attendance marks (SF2) and no-class days. Real app, real year files, signed-in client."""

import unittest

from .test_records_api import Base


class Attendance(Base):
    def setUp(self):
        super().setUp()
        self.cls = self.mkclass()["id"]
        self.ana = self.mklearner(self.cls)["id"]
        self.ben = self.mklearner(self.cls, "Reyes", "Ben")["id"]
        self.url = f"{self.base}/classes/{self.cls}/attendance"

    def mark(self, learner, day, mark):
        return self.c.put(f"{self.url}/mark", json={"learnerId": learner, "day": day, "mark": mark})

    def test_empty_month(self):
        self.assertEqual(self.ok(self.c.get(f"{self.url}?month=2026-12")), {"month": "2026-12", "marks": {}, "off": {}})

    def test_absent_and_late_round_trip(self):
        self.ok(self.mark(self.ana, "2026-12-03", "A"))
        self.ok(self.mark(self.ana, "2026-12-04", "L"))
        self.ok(self.mark(self.ben, "2026-12-03", "L"))
        out = self.ok(self.c.get(f"{self.url}?month=2026-12"))
        self.assertEqual(out["marks"][self.ana], {"2026-12-03": "A", "2026-12-04": "L"})
        self.assertEqual(out["marks"][self.ben], {"2026-12-03": "L"})

    def test_a_mark_is_replaced_and_null_means_present(self):
        self.ok(self.mark(self.ana, "2026-12-03", "A"))
        self.ok(self.mark(self.ana, "2026-12-03", "L"))
        self.assertEqual(self.ok(self.c.get(f"{self.url}?month=2026-12"))["marks"][self.ana], {"2026-12-03": "L"})
        self.ok(self.mark(self.ana, "2026-12-03", None))
        self.assertEqual(self.ok(self.c.get(f"{self.url}?month=2026-12"))["marks"], {})
        self.assertEqual(self.counts()["attendance_mark"], 0)

    def test_months_are_kept_apart(self):
        self.ok(self.mark(self.ana, "2026-11-30", "A"))
        self.ok(self.mark(self.ana, "2026-12-01", "A"))
        self.assertEqual(list(self.ok(self.c.get(f"{self.url}?month=2026-11"))["marks"][self.ana]), ["2026-11-30"])
        self.assertEqual(sum(len(v) for v in self.ok(self.c.get(self.url))["marks"].values()), 2)

    def test_bad_days_and_marks_are_refused(self):
        for day in ("2026-12-05", "2026-12-06", "2026-02-30", "12/03/2026", "", None, 20261203):
            self.bad(self.mark(self.ana, day, "A"))
        for m in ("X", "a", 1, ["A"], True):
            self.bad(self.mark(self.ana, "2026-12-03", m))
        self.bad(self.c.get(f"{self.url}?month=2026-13"))
        self.assertEqual(self.counts()["attendance_mark"], 0)

    def test_a_learner_of_another_class_is_refused(self):
        other = self.mkclass("7", "B")["id"]
        stranger = self.mklearner(other)["id"]
        self.bad(self.mark(stranger, "2026-12-03", "A"), 409)
        self.bad(self.c.put(f"{self.base}/classes/nope/attendance/mark", json={"learnerId": self.ana, "day": "2026-12-03", "mark": "A"}), 404)

    def test_no_class_day_blocks_marks_and_clears_them(self):
        self.ok(self.mark(self.ana, "2026-12-24", "A"))
        out = self.ok(self.c.put(f"{self.url}/off", json={"day": "2026-12-24", "off": True, "note": "Christmas break"}))
        self.assertEqual(out, {"day": "2026-12-24", "off": True, "note": "Christmas break"})
        got = self.ok(self.c.get(f"{self.url}?month=2026-12"))
        self.assertEqual((got["marks"], got["off"]), ({}, {"2026-12-24": "Christmas break"}))
        self.bad(self.mark(self.ana, "2026-12-24", "A"), 409)
        self.ok(self.c.put(f"{self.url}/off", json={"day": "2026-12-24", "off": False}))
        self.assertEqual(self.ok(self.c.get(f"{self.url}?month=2026-12"))["off"], {})
        self.ok(self.mark(self.ana, "2026-12-24", "A"))

    def test_off_day_checks(self):
        for body in ({"day": "2026-12-05", "off": True}, {"day": "2026-12-03", "off": "yes"}, {"day": "2026-12-03"}, {"day": "2026-12-03", "off": True, "note": "x" * 61}):
            self.bad(self.c.put(f"{self.url}/off", json=body))

    def test_deleting_a_learner_or_class_removes_their_attendance(self):
        self.ok(self.mark(self.ana, "2026-12-03", "A"))
        self.ok(self.mark(self.ben, "2026-12-03", "L"))
        self.ok(self.c.put(f"{self.url}/off", json={"day": "2026-12-24", "off": True}))
        db = self.year_file()
        db.execute("DELETE FROM learner WHERE id = ?", (self.ana,)); db.commit()
        self.assertEqual(self.counts()["attendance_mark"], 1)
        db.execute("DELETE FROM class WHERE id = ?", (self.cls,)); db.commit()
        c = self.counts()
        self.assertEqual((c["attendance_mark"], c["attendance_off"]), (0, 0))

    def test_the_year_export_carries_attendance(self):
        self.ok(self.mark(self.ana, "2026-12-03", "A"))
        self.ok(self.c.put(f"{self.url}/off", json={"day": "2026-12-24", "off": True, "note": "Holiday"}))
        cls = self.ok(self.c.get(f"{self.base}/export"))["classes"][0]
        self.assertEqual(cls["attendance"], {"marks": {self.ana: {"2026-12-03": "A"}}, "off": {"2026-12-24": "Holiday"}})

    def test_the_schema_is_version_5(self):
        from backend.app.yearschema import YEAR_SCHEMA_VERSION
        self.assertEqual(YEAR_SCHEMA_VERSION, 5)
        self.assertEqual(self.year_file().execute("PRAGMA user_version").fetchone()[0], 5)


if __name__ == "__main__":
    unittest.main()
