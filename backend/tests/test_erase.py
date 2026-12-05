"""comply C4: "Erase all data on this device" (backend/app/erase.py). Real app, signed-in client."""

import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import connect

from .helpers import TEST_PASSWORD, TEST_USER, make_config, signed_client, seed_old


class EraseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app = create_app(make_config(self.folder / "t.sqlite3"))
        self.c = signed_client(self.app)
        r = self.c.post("/api/years", json={"label": "2026-2027"})
        self.year = r.json["year"]["id"]
        self.base = f"/api/years/{self.year}"
        cls = self.c.post(f"{self.base}/classes", json={"grade": "7", "section": "A"}).json
        self.c.post(f"{self.base}/classes/{cls['id']}/learners", json={"lastName": "Santos", "firstName": "Ana"})
        self.c.put("/api/school", json={"schoolName": "Mabini ES"})
        for key, value in (("lang", "fil"), ("passPct", 75), ("mySubjects", ["Math"]), ("legalAccepted", {"version": "x", "at": "2026-12-05T00:00:00Z", "adult": True})):
            self.c.put(f"/api/settings/{key}", json={"value": value})

    def tearDown(self):
        self.temp.cleanup()

    def files(self, pattern):
        return sorted(p.name for p in self.folder.rglob(pattern))

    def erase(self, **body):
        return self.c.post("/api/erase", json={"password": TEST_PASSWORD, "confirm": "ERASE", **body})

    def test_wrong_password_or_missing_word_changes_nothing(self):
        before = self.files("*.db")
        self.assertEqual(self.erase(password="nope").status_code, 401)
        self.assertEqual(self.erase(confirm="erase").status_code, 400)
        self.assertEqual(self.erase(confirm="").status_code, 400)
        self.assertEqual(self.c.post("/api/erase", json={}).status_code, 400)
        self.assertEqual(self.files("*.db"), before)
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 1)

    def test_needs_a_session(self):
        r = self.app.test_client().post("/api/erase", json={"password": TEST_PASSWORD, "confirm": "ERASE"})
        self.assertEqual(r.status_code, 401)

    def test_erases_school_data_and_keeps_account_language_and_acceptance(self):
        self.c.delete(f"/api/years/{self.year}", json={"confirm": "2026-2027"})   # leaves a copy in backups/
        r2 = self.c.post("/api/years", json={"label": "2027-2028"})
        self.assertIn("sy-", "".join(self.files("sy-*.db")))
        self.assertTrue(self.files("*-deleted-*"), "the year delete should have left a backup copy")
        r = self.erase()
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True))
        self.assertTrue(r.json["ok"]); self.assertEqual(r.json["left"], [])
        self.assertEqual(self.files("sy-*.db*"), [])
        self.assertEqual(self.files("*-deleted-*"), [])
        self.assertEqual(self.c.get("/api/years").json["years"], [])
        settings = self.c.get("/api/settings").json
        self.assertEqual(settings.get("lang"), "fil")
        self.assertEqual(settings["legalAccepted"]["adult"], True)
        self.assertNotIn("passPct", settings); self.assertNotIn("mySubjects", settings)
        self.assertEqual(self.c.get("/api/school").json.get("schoolName", ""), "")
        db = connect(self.folder / "app.db")
        self.assertIn("ALL DATA ERASED", db.execute("SELECT detail FROM audit ORDER BY id DESC LIMIT 1").fetchone()["detail"])
        self.assertNotIn("Santos", (self.folder / "app.db").read_bytes().decode("latin-1"))
        again = self.app.test_client().post("/api/auth/login", json={"username": TEST_USER, "password": TEST_PASSWORD})   # the account is kept
        self.assertEqual(again.status_code, 200)

    def test_the_app_starts_again_after_an_erase(self):
        self.assertEqual(self.erase().status_code, 200)
        r = self.c.post("/api/years", json={"label": "2026-2027"})
        self.assertIn(r.status_code, (200, 201), r.get_data(as_text=True))
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 1)

    def test_old_single_database_is_erased_too(self):
        seed_old(self.app, "classes", {"id": "c1", "grade": "7", "section": "Old"})
        self.assertTrue((self.folder / "t.sqlite3").exists())
        self.assertEqual(self.erase().status_code, 200)
        self.assertFalse((self.folder / "t.sqlite3").exists())

    def test_wrong_tries_count_toward_the_pause(self):
        codes = [self.erase(password="bad").status_code for _ in range(8)]
        self.assertEqual(codes[0], 401)
        self.assertIn(429, codes)


if __name__ == "__main__":
    unittest.main()
