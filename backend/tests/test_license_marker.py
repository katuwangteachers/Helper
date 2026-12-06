"""devlock S4 (D6): the 7-day trial and the Free sheet counter are also kept in a marker file outside the data folder, keyed to the Machine ID.
Deleting, replacing or restoring app.db cannot give a second free week or a fresh sheet count on the same PC; a marker from another PC or an edited one is ignored."""
import json
import shutil
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from backend.app import create_app, device_marker as dm

from .helpers import make_config, signed_client
from .test_license_check import PUB

A = "KTM-0A1B2-C3D4E-F5061-72839"
B = "KTM-AAAAA-BBBBB-CCCCC-DDDDD"
DAY = date(2026, 12, 5)
PAGE = {"1": {"score": 3, "total": 5, "file": "scan1.jpg", "at": "2026-12-05T08:00:00"}}


class Pc(unittest.TestCase):
    """One Windows PC: its marker folder and Machine ID stay; app.db is whatever the test puts there."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.marker_dir = self.root / "ProgramData"
        self.machine = A
        self.day = DAY

    def tearDown(self):
        self.temp.cleanup()

    def install(self, name="app", machine=None, marker=True):
        """Open the app on a database file called `name` (a new name is a fresh install). Returns a signed-in client."""
        extra = {"MARKER_DIR": str(self.marker_dir)} if marker else {}
        folder = self.root / name  # app.db sits beside the year files, so each install needs its own folder
        folder.mkdir(exist_ok=True)
        app = create_app(make_config(folder / "t.sqlite3", LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day,
                                     MACHINE_ID=self.machine if machine is None else machine, **extra))
        self.app = app
        return signed_client(app)

    def marker_path(self, machine=None):
        return dm.path_for({"MARKER_DIR": str(self.marker_dir)}, machine or self.machine)

    def status(self, c):
        return c.get("/api/license").json

    def start_trial(self, c):
        return c.post("/api/license/trial")


class Trial(Pc):
    def test_starting_the_trial_writes_the_marker_and_stays_one_click(self):
        c = self.install()
        self.assertEqual(self.status(c)["trial"]["state"], "available")
        self.assertFalse(self.marker_path().exists(), "nothing to remember yet, so no file")
        r = self.start_trial(c)  # no code, no form: just the click
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json["tierSource"], "trial")
        got = dm.read(self.marker_path(), A)
        self.assertEqual(got["trial"], {"startedOn": DAY.isoformat()})

    def test_a_new_app_db_on_the_same_pc_cannot_restart_the_trial(self):
        self.start_trial(self.install("first"))
        self.day = DAY + timedelta(days=10)  # the week is over
        c = self.install("second")  # the teacher deleted app.db
        st = self.status(c)
        self.assertEqual(st["trial"]["state"], "ended")
        self.assertEqual((st["tier"], st["tierSource"]), ("free", "none"))
        r = self.start_trial(c)
        self.assertEqual((r.status_code, r.json["code"]), (409, "trial_used"))

    def test_a_running_trial_comes_back_with_its_days_left(self):
        self.start_trial(self.install("first"))
        self.day = DAY + timedelta(days=2)
        st = self.status(self.install("second"))
        self.assertEqual((st["trial"]["state"], st["trial"]["daysLeft"]), ("active", 5))

    def test_an_older_app_db_copy_put_back_does_not_give_a_new_week(self):
        c = self.install("main")
        old_copy = self.root / "old-copy.db"
        shutil.copy(self.root / "main" / "app.db", old_copy)  # a copy from before the trial
        self.start_trial(c)
        self.day = DAY + timedelta(days=9)
        shutil.copy(old_copy, self.root / "main" / "app.db")  # restored over app.db
        st = self.status(self.install("main"))
        self.assertEqual(st["trial"]["state"], "ended")
        self.assertEqual(self.start_trial(self.install("main")).status_code, 409)

    def test_the_earlier_start_wins_when_the_two_disagree(self):
        c = self.install("main")
        self.start_trial(c)
        # the marker is made to say a later day than app.db: the earlier (app.db) stays
        dm.write(self.marker_path(), A, {"startedOn": (DAY + timedelta(days=3)).isoformat()}, {})
        self.status(c)
        self.assertEqual(dm.read(self.marker_path(), A)["trial"], {"startedOn": DAY.isoformat()})
        # and the other way round: app.db says a later day than the marker, the marker wins
        dm.write(self.marker_path(), A, {"startedOn": (DAY - timedelta(days=30)).isoformat()}, {})
        st = self.status(c)
        self.assertEqual(st["trial"]["state"], "ended")

    def test_an_old_app_db_with_a_trial_writes_the_marker_without_a_click(self):
        # app.db from before this build already holds a used trial; the first status() records it outside
        c = self.install("main", marker=False)
        self.start_trial(c)
        self.assertFalse(self.marker_path().exists())
        c = self.install("main")
        self.status(c)
        self.assertEqual(dm.read(self.marker_path(), A)["trial"], {"startedOn": DAY.isoformat()})


class OtherPcAndDamage(Pc):
    def test_a_marker_copied_from_another_pc_is_ignored(self):
        self.start_trial(self.install("first"))
        shutil.copy(self.marker_path(A), self.marker_path(B))  # the file, renamed as if made for B
        self.assertIsNone(dm.read(self.marker_path(B), B), "the MAC does not match the other Machine ID")
        c = self.install("second", machine=B)
        self.assertEqual(self.status(c)["trial"]["state"], "available")

    def test_an_edited_marker_is_ignored_and_then_replaced(self):
        c = self.install("main")
        self.start_trial(c)
        data = json.loads(self.marker_path().read_text())
        data["trial"] = {"startedOn": "2030-01-01"}
        self.marker_path().write_text(json.dumps(data))
        self.assertIsNone(dm.read(self.marker_path(), A))
        self.status(c)
        self.assertEqual(dm.read(self.marker_path(), A)["trial"], {"startedOn": DAY.isoformat()})

    def test_a_damaged_marker_never_stops_the_app(self):
        c = self.install("main")
        self.start_trial(c)
        for junk in ("", "not json", "[]", '{"v":1}', "\x00\x01"):
            self.marker_path().write_text(junk)
            self.assertEqual(self.status(c)["trial"]["state"], "active")

    def test_a_marker_folder_that_cannot_be_used_changes_nothing(self):
        blocker = self.root / "blocked"
        blocker.write_text("a file where the folder should be")
        self.marker_dir = blocker
        c = self.install("main")
        self.assertEqual(self.start_trial(c).status_code, 201)
        self.assertEqual(self.status(c)["trial"]["state"], "active")

    def test_no_machine_id_means_no_marker(self):
        c = self.install("main", machine="")
        self.assertEqual(self.start_trial(c).status_code, 201)
        self.assertFalse(self.marker_dir.exists())

    def test_a_test_run_without_a_marker_folder_never_touches_the_real_one(self):
        self.assertIsNone(dm.folder({"TESTING": True}, env={"PROGRAMDATA": str(self.root / "real")}))
        self.assertEqual(dm.folder({}, env={"PROGRAMDATA": str(self.root / "real")}), self.root / "real" / "Katuwang")
        self.assertIsNone(dm.folder({}, env={}) if dm.os.name != "nt" else None)
        c = self.install("main", marker=False)
        self.start_trial(c)
        self.assertFalse(self.marker_dir.exists())

    def test_the_file_does_not_hold_the_machine_id(self):
        self.start_trial(self.install("main"))
        self.assertNotIn(A, self.marker_path().read_text())
        self.assertNotIn(A, self.marker_path().name)


class Sheets(Pc):
    def counted(self, db_name):
        """A fresh install with a class and a test; returns (client, base, test id, learner maker)."""
        c = self.install(db_name)
        year = c.post("/api/years", json={"label": "2026-2027"}).json["year"]["id"]
        base = f"/api/years/{year}"
        cls = c.post(f"{base}/classes", json={"grade": "7", "section": "A"}).json["id"]
        test = c.post(f"{base}/tests", json={"classId": cls, "title": "Q", "subject": "Math", "term": "1", "parts": [{"id": "p", "type": "mc", "count": 5, "points": 1}]}).json["id"]

        def check(n):
            lid = c.post(f"{base}/classes/{cls}/learners", json={"lastName": f"L{n}", "firstName": "Ana"}).json["id"]
            return c.put(f"{base}/tests/{test}/scores/{lid}", json={"score": 3, "total": 5, "pages": PAGE})
        return c, check

    def test_the_free_sheet_count_survives_a_new_app_db(self):
        c, check = self.counted("first")
        for n in range(3):
            self.assertIn(check(n).status_code, (200, 201))
        self.assertEqual(self.status(c)["usage"]["sheets"], 3)
        self.assertEqual(len(dm.read(self.marker_path(), A)["sheets"]["2026-2027/1"]), 3)
        c2 = self.install("second")  # app.db deleted
        self.assertEqual(self.status(c2)["usage"]["sheets"], 3)

    def test_an_older_app_db_copy_cannot_lower_the_count(self):
        c, check = self.counted("main")
        old = self.root / "old.db"
        shutil.copy(self.root / "main" / "app.db", old)
        for n in range(4):
            check(n)
        shutil.copy(old, self.root / "main" / "app.db")
        self.assertEqual(self.status(self.install("main"))["usage"]["sheets"], 4)

    def test_counted_sheets_of_both_sides_are_added_not_replaced(self):
        c, check = self.counted("main")
        check(0)
        dm.write(self.marker_path(), A, None, {"2026-2027/1": ["x:1", "x:2"], "2025-2026/2": ["y:1"]})
        usage = self.status(c)["usage"]
        self.assertEqual(usage["sheets"], 3)  # the 1 here + 2 from the marker in term 1 of this year
        self.assertEqual(len(dm.read(self.marker_path(), A)["sheets"]["2026-2027/1"]), 3)

    def test_a_marker_counts_only_for_its_own_pc(self):
        c, check = self.counted("first")
        check(0)
        shutil.copy(self.marker_path(A), self.marker_path(B))
        c2 = self.install("second", machine=B)
        self.assertEqual(self.status(c2)["usage"]["sheets"], 0)


class Pieces(unittest.TestCase):
    def test_clean_and_merge(self):
        self.assertIsNone(dm.clean_trial({"startedOn": "nope"}))
        self.assertIsNone(dm.clean_trial(None))
        self.assertEqual(dm.clean_sheets({"a": ["1", 2, "3"], "b": "no", 5: ["x"]}), {"a": ["1", "3"]})
        self.assertEqual(dm.merge_sheets({"a": ["1", "2"]}, {"a": ["2", "3"], "b": ["9"]}), {"a": ["1", "2", "3"], "b": ["9"]})
        self.assertEqual(dm.earlier_trial({"startedOn": "2026-12-05"}, {"startedOn": "2026-12-01"}), {"startedOn": "2026-12-01"})
        self.assertIsNone(dm.earlier_trial(None, None))

    def test_a_huge_file_is_cut_down(self):
        out = dm.clean_sheets({"a": [str(i) for i in range(dm.MAX_KEYS + 50)], "b": ["x" * 500]})
        self.assertEqual(len(out["a"]), dm.MAX_KEYS)
        self.assertEqual(out["b"], [])


if __name__ == "__main__":
    unittest.main()
