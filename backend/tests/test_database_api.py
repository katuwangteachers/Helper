"""The OLD single database. Its generic /api/db routes are gone (accounts A8c part 3); the tables are still read by the move of old data
(legacy.py) and opened and upgraded at start-up. These tests keep that reading side honest."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from .helpers import make_config, old_records, seed_old, signed_client


class OldDatabaseTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.path = Path(self.temp_dir.name) / "test.sqlite3"
        self.app = create_app(make_config(self.path))
        self.client = signed_client(self.app)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_the_generic_database_routes_are_gone(self):
        seed_old(self.app, "classes", {"id": "c1", "schoolYear": "2026-2027", "grade": "8", "section": "Molave"})
        for method, path in (("get", "/api/db/classes"), ("get", "/api/db/classes/c1"), ("put", "/api/db/classes/c1"), ("delete", "/api/db/classes"),
                             ("delete", "/api/db/classes/c1"), ("post", "/api/db/import"), ("post", "/api/db/migrate"),
                             ("get", "/api/db/learners/by-index/byClass"), ("get", "/api/db/meta/theme")):
            r = getattr(self.client, method)(path, json={})
            self.assertIn(r.status_code, (404, 405), path)
        self.assertEqual(len(old_records(self.app, "classes")), 1)  # nothing was reachable, so nothing changed

    def test_classes_and_learners_have_real_columns_and_lose_nothing(self):
        cls = {"id": "c1", "schoolYear": "2026-2027", "grade": "8", "section": "Molave", "adviser": "", "sample": True}
        lrn = {"id": "l1", "classId": "c1", "lastName": "NU\u00d1EZ", "firstName": "SOPHIA LEXI", "middleName": "",
               "lrn": "109522180035", "sex": "F", "sample": True, "note": {"a": [1, 2]}, "age": 13}
        seed_old(self.app, "classes", cls)
        seed_old(self.app, "learners", lrn)
        self.assertEqual(old_records(self.app, "learners"), [lrn])
        self.assertEqual(old_records(self.app, "classes"), [cls])
        db = sqlite3.connect(self.path)
        row = db.execute("SELECT last_name, first_name, lrn, sex, class_id FROM learners").fetchone()
        self.assertEqual(row, ("NU\u00d1EZ", "SOPHIA LEXI", "109522180035", "F", "c1"))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM records WHERE store IN ('classes','learners')").fetchone()[0], 0)
        db.close()

    def test_old_database_survives_app_restart(self):
        seed_old(self.app, "meta", {"id": "theme", "value": "dark"})
        second = create_app(make_config(self.path))
        self.assertEqual(old_records(second, "meta"), [{"id": "theme", "value": "dark"}])

    def test_version_1_database_is_upgraded_without_losing_data(self):
        path = Path(self.temp_dir.name) / "old.sqlite3"
        db = sqlite3.connect(path)
        db.execute("CREATE TABLE records (store TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK (json_valid(data)), PRIMARY KEY (store, id))")
        old = [
            ("classes", {"id": "c1", "schoolYear": "2026-2027", "grade": "8", "section": "Molave", "adviser": "Ana"}),
            ("learners", {"id": "l1", "classId": "c1", "lastName": "ABANILLA", "firstName": "RAINDYLL MAR", "middleName": "PRIAS", "lrn": "109522180001", "sex": "M"}),
            ("profile", {"id": "school", "schoolName": "Sta. Ines"}),
        ]
        for store, rec in old:
            db.execute("INSERT INTO records VALUES (?, ?, ?)", (store, rec["id"], json.dumps(rec)))
        db.execute("PRAGMA user_version = 1")
        db.commit()
        db.close()
        app = create_app(make_config(path))
        self.assertEqual(old_records(app, "learners"), [old[1][1]])
        self.assertEqual(old_records(app, "classes"), [old[0][1]])
        self.assertEqual(old_records(app, "profile")[0]["schoolName"], "Sta. Ines")
        app = create_app(make_config(path))  # starting again does not duplicate or break anything
        self.assertEqual(len(old_records(app, "learners")), 1)
