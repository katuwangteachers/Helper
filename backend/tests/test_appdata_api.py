"""A8c part 2: the settings and the school profile in app.db. Real app, signed-in client."""

import json
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdata import SETTING_KEYS
from backend.app.appdb import MIGRATION_1, MIGRATION_2, connect, migrate, run_migrations

from .helpers import make_config, signed_client

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
HOSTILE = ["x'); DROP TABLE school;--", "' OR 1=1 --", "\x00", "a\x00b", "\ud800", "\u202e evil", "A" * 100000, "<script>alert(1)</script>", "\n\r\t", "%s %d {0}"]
WRONG_TYPES = [True, 0, 1.5, [], {}, ["x"], {"a": 1}]


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "app.db"   # app.db sits beside the old database file
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3"))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def tables_ok(self):
        db = connect(self.path)
        try:
            return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")} >= {"school", "setting", "account", "school_year"}
        finally:
            db.close()


class SettingsTests(Base):
    def test_test_templates_may_carry_an_answer_sheet_picture_but_other_settings_stay_small(self):
        sheet = {"v": 1, "bubbles": [[1, 2]], "image": "data:image/png;base64," + "A" * 900_000}
        tpl = [{"id": "tpl_1", "name": "Essential Answer Sheet 50 items", "parts": [{"type": "mc", "count": 50}], "customSheet": sheet}]
        r = self.c.put("/api/settings/testTemplates", json={"value": tpl})
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True)[:200])
        self.assertEqual(self.c.get("/api/settings").json["testTemplates"][0]["customSheet"]["image"], sheet["image"])
        self.assertEqual(self.c.put("/api/settings/reportPaper", json={"value": "A" * 300_000}).status_code, 400)   # the usual limit still holds
        self.assertEqual(self.c.put("/api/settings/testTemplates", json={"value": "A" * 31_000_000}).status_code, 400)

    def test_every_route_needs_sign_in_and_the_right_origin(self):
        anon = self.app.test_client()
        for method, url in (("get", "/api/settings"), ("put", "/api/settings/lang"), ("delete", "/api/settings/lang"), ("get", "/api/school"), ("put", "/api/school"),
                            ("get", "/api/school/logo"), ("put", "/api/school/logo"), ("delete", "/api/school/logo")):
            self.assertEqual(getattr(anon, method)(url).status_code, 401, f"{method} {url}")
        r = self.c.put("/api/settings/lang", json={"value": "fil"}, headers={"Origin": "http://evil.example"})
        self.assertGreaterEqual(r.status_code, 400)
        self.assertEqual(self.c.get("/api/settings").json, {})

    def test_save_read_replace_remove(self):
        self.assertEqual(self.c.get("/api/settings").json, {})
        self.assertEqual(self.c.put("/api/settings/passPct", json={"value": "75"}).status_code, 200)
        self.assertEqual(self.c.put("/api/settings/competencyBank", json={"value": [{"name": "Counts", "code": "M1"}]}).status_code, 200)
        self.assertEqual(self.c.put("/api/settings/passPct", json={"value": "80"}).status_code, 200)
        self.assertEqual(self.c.get("/api/settings").json, {"passPct": "80", "competencyBank": [{"name": "Counts", "code": "M1"}]})
        self.assertEqual(self.c.delete("/api/settings/passPct").status_code, 204)
        self.assertEqual(list(self.c.get("/api/settings").json), ["competencyBank"])

    def test_test_templates_are_kept_as_a_setting(self):   # s12: Test page templates
        tpl = [{"id": "tpl_1", "name": "Term exam", "parts": [{"id": "p1", "type": "mc", "count": 10}], "sets": 1, "competencies": []}]
        self.assertEqual(self.c.put("/api/settings/testTemplates", json={"value": tpl}).status_code, 200)
        self.assertEqual(self.c.get("/api/settings").json, {"testTemplates": tpl})

    def test_only_the_listed_keys(self):
        for key in ("idleMinutes", "currentYear", "legacyMigrated", "nope", "lang ", "lang'--", "..", "%00"):
            r = self.c.put(f"/api/settings/{key}", json={"value": 1})
            self.assertIn(r.status_code, (400, 404), key)
            self.assertIn(self.c.delete(f"/api/settings/{key}").status_code, (400, 404), key)
        db = connect(self.path)
        try:
            self.assertEqual(db.execute("SELECT count(*) FROM setting WHERE key = 'nope'").fetchone()[0], 0)
        finally:
            db.close()
        self.assertEqual(self.c.get("/api/auth/me").json["idleMinutes"], 30)   # the sign-in settings are untouched and not readable here

    def test_settings_list_hides_the_other_keys(self):
        self.c.put("/api/settings/lang", json={"value": "en"})
        self.assertEqual(set(self.c.get("/api/settings").json) - set(SETTING_KEYS), set())

    def test_legal_acceptance_is_kept_as_a_setting(self):   # comply C3: version and date of the Terms/Privacy acceptance
        value = {"version": "2026-12-05", "at": "2026-12-05T01:02:03.000Z", "adult": True}
        self.assertIn("legalAccepted", SETTING_KEYS)
        self.assertEqual(self.c.put("/api/settings/legalAccepted", json={"value": value}).status_code, 200)
        self.assertEqual(self.c.get("/api/settings").json["legalAccepted"], value)
        self.assertEqual(self.c.put("/api/settings/legalAccepted", json={"value": "A" * 250_000}).status_code, 400)

    def test_bad_values(self):
        self.assertEqual(self.c.put("/api/settings/lang", json={}).status_code, 400)
        self.assertEqual(self.c.put("/api/settings/lang", data="not json", content_type="application/json").status_code, 400)
        self.assertEqual(self.c.put("/api/settings/lang", json={"value": "A" * 250_000}).status_code, 400)
        for bad in ("\x00", "a\x00b", "\ud800"):
            self.assertEqual(self.c.put("/api/settings/lang", json={"value": bad}).status_code, 400, repr(bad))
        deep = v = []
        for _ in range(30):
            nxt = []
            v.append(nxt)
            v = nxt
        self.assertEqual(self.c.put("/api/settings/lang", json={"value": deep}).status_code, 400)
        self.assertEqual(self.c.get("/api/settings").json, {})

    def test_hostile_text_is_kept_as_text(self):
        text = "x'); DROP TABLE setting;--"
        self.assertEqual(self.c.put("/api/settings/trHead", json={"value": text}).status_code, 200)
        self.assertEqual(self.c.get("/api/settings").json["trHead"], text)
        self.assertTrue(self.tables_ok())


class SchoolTests(Base):
    def test_empty_then_saved(self):
        r = self.c.get("/api/school").json
        self.assertEqual((r["schoolName"], r["hasLogo"]), ("", False))
        body = {"schoolName": "  Rizal   Elementary School ", "schoolId": "123456", "division": "Division of Laguna", "region": "Region IV-A (CALABARZON)", "regionCode": "040000000",
                "province": "Laguna", "provinceCode": "043400000", "city": "Calamba", "cityCode": "043404000", "barangay": "Real", "street": "Main St."}
        r = self.c.put("/api/school", json=body)
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True))
        got = self.c.get("/api/school").json
        self.assertEqual(got["schoolName"], "Rizal Elementary School")   # white space squeezed like every other text
        self.assertEqual({k: got[k] for k in body if k != "schoolName"}, {k: v for k, v in body.items() if k != "schoolName"})
        self.assertTrue(got["updated"])

    def test_district_and_school_head(self):
        r = self.c.get("/api/school").json
        self.assertEqual((r["district"], r["schoolHead"], r["schoolHeadDesignation"]), ("", "", ""))
        r = self.c.put("/api/school", json={"schoolName": "X", "district": "  Calamba   North ", "schoolHead": " Juan  Dela Cruz ", "schoolHeadDesignation": " Principal  II "})
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True))
        got = self.c.get("/api/school").json
        self.assertEqual((got["district"], got["schoolHead"], got["schoolHeadDesignation"]), ("Calamba North", "Juan Dela Cruz", "Principal II"))
        for field in ("district", "schoolHead", "schoolHeadDesignation"):
            self.assertEqual(self.c.put("/api/school", json={field: "x" * 121}).status_code, 400, field)
            for bad in WRONG_TYPES:
                self.assertEqual(self.c.put("/api/school", json={field: bad}).status_code, 400, (field, bad))

    def test_an_older_app_file_gets_the_new_columns_and_keeps_its_school(self):
        path = Path(tempfile.mkdtemp()) / "old-app.db"
        db = connect(path)
        try:
            run_migrations(db, {1: MIGRATION_1, 2: MIGRATION_2}, 2)
            db.execute("INSERT INTO school(id, school_name, school_id, division, updated_at) VALUES (1, 'Rizal ES', '123456', 'Laguna', 'x')")
            migrate(db)
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 4)
            row = db.execute("SELECT school_name, school_id, division, district, school_head, school_head_designation FROM school").fetchone()
        finally:
            db.close()
        self.assertEqual(tuple(row), ("Rizal ES", "123456", "Laguna", "", "", ""))

    def test_school_id_must_hold_a_number(self):
        self.assertEqual(self.c.put("/api/school", json={"schoolName": "X", "schoolId": "abc"}).status_code, 400)
        self.assertEqual(self.c.put("/api/school", json={"schoolName": "X", "schoolId": ""}).status_code, 200)
        self.assertEqual(self.c.put("/api/school", json={"schoolName": "X", "schoolId": "ID-1234"}).status_code, 200)

    def test_the_reset_proof_reads_the_saved_school(self):
        self.c.put("/api/school", json={"schoolName": "Rizal ES", "schoolId": "123456"})
        db = connect(self.path)
        try:
            row = db.execute("SELECT school_name, school_id FROM school WHERE id = 1").fetchone()
        finally:
            db.close()
        self.assertEqual((row[0], row[1]), ("Rizal ES", "123456"))

    def test_hostile_and_wrong_values(self):
        for bad in HOSTILE[2:]:
            for field in ("schoolName", "division", "street", "barangay", "city"):
                r = self.c.put("/api/school", json={field: bad})
                self.assertIn(r.status_code, (200, 400), (field, repr(bad)[:30]))
                self.assertNotEqual(r.status_code, 500)
        for bad in WRONG_TYPES:
            for field in ("schoolName", "schoolId", "regionCode", "street"):
                self.assertEqual(self.c.put("/api/school", json={field: bad}).status_code, 400, (field, bad))
        for bad in (None, [], "x", 5):
            self.assertEqual(self.c.put("/api/school", data=json.dumps(bad), content_type="application/json").status_code, 400)
        injected = "x'); DROP TABLE school;--"
        self.assertEqual(self.c.put("/api/school", json={"schoolName": injected}).status_code, 200)
        self.assertEqual(self.c.get("/api/school").json["schoolName"], injected)
        self.assertTrue(self.tables_ok())

    def test_logo_round_trip_and_checks(self):
        self.assertEqual(self.c.get("/api/school/logo").status_code, 404)
        r = self.c.put("/api/school/logo", data=PNG, content_type="image/png")
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json["hasLogo"], r.json["logoType"]), (True, "image/png"))
        got = self.c.get("/api/school/logo")
        self.assertEqual((got.status_code, got.data, got.mimetype), (200, PNG, "image/png"))
        self.assertEqual(got.headers["X-Content-Type-Options"], "nosniff")
        self.c.put("/api/school/logo", data=JPEG, content_type="text/html")   # the picture decides, not the caller's label
        self.assertEqual(self.c.get("/api/school/logo").mimetype, "image/jpeg")
        self.c.put("/api/school", json={"schoolName": "Kept"})   # saving the profile keeps the logo
        self.assertTrue(self.c.get("/api/school").json["hasLogo"])
        self.assertEqual(self.c.delete("/api/school/logo").status_code, 204)
        self.assertEqual(self.c.get("/api/school/logo").status_code, 404)
        self.assertEqual(self.c.get("/api/school").json["schoolName"], "Kept")

    def test_logo_refusals(self):
        for data in (b"", b"GIF89a....", b"<svg onload=alert(1)>", b"<html></html>", b"\x89PNG", PNG + b"\x00" * 1_048_576):
            r = self.c.put("/api/school/logo", data=data, content_type="image/png")
            self.assertEqual(r.status_code, 400, data[:12])
        self.assertEqual(self.c.get("/api/school/logo").status_code, 404)

    def test_a_logo_alone_creates_the_row_and_the_name_can_come_later(self):
        self.c.put("/api/school/logo", data=PNG, content_type="image/png")
        self.assertEqual(self.c.get("/api/school").json["schoolName"], "")
        self.c.put("/api/school", json={"schoolName": "Later"})
        self.assertEqual(self.c.get("/api/school").json["hasLogo"], True)

    def test_the_logo_never_appears_in_the_json(self):
        self.c.put("/api/school/logo", data=PNG, content_type="image/png")
        self.assertNotIn("logo\"", json.dumps(self.c.get("/api/school").json).replace("hasLogo", "").replace("logoType", ""))


if __name__ == "__main__":
    unittest.main()
