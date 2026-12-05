import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import APP_SCHEMA_VERSION, MIGRATION_1, connect, split_statements
from backend.app.years import YearError, label_problem, open_year, year_path
from backend.app.yearschema import YEAR_SCHEMA_VERSION

from .helpers import make_config, signed_client

BAD_LABELS = [
    "", "2026", "2026-2028", "2027-2026", "26-27", "2026/2027", "1999-2000", "2101-2102", " 2026-2027x", "abcd-efgh",
    "2026-2027'; DROP TABLE school_year;--", "../../etc/passwd", "2026-2027\x00", "２０２６-２０２７",
]


class YearTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.path = self.folder / "t.sqlite3"
        self.app = create_app(make_config(self.path))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    # helpers
    def make(self, label="2026-2027", **extra):
        r = self.c.post("/api/years", json={"label": label, **extra})
        self.assertIn(r.status_code, (200, 201), r.json)
        return r.json

    def appdb(self):
        return connect(self.folder / "app.db")

    def year_file(self, year):
        row = self.appdb().execute("SELECT file FROM school_year WHERE id = ?", (year["id"],)).fetchone()
        return self.folder / "years" / row["file"]

    def fill(self, year, classes):
        """classes: [(grade, section, [(last, first, lrn)])] straight into the year file."""
        db = connect(self.year_file(year))
        for i, (grade, section, kids) in enumerate(classes):
            db.execute("INSERT INTO class(id, grade, section, adviser) VALUES (?, ?, ?, 'Ms. Cruz')", (f"c{i}", grade, section))
            for j, (last, first, lrn) in enumerate(kids):
                db.execute("INSERT INTO learner(id, class_id, last_name, first_name, lrn) VALUES (?, ?, ?, ?, ?)", (f"c{i}l{j}", f"c{i}", last, first, lrn))
        db.execute("INSERT INTO test(id, class_id, updated) VALUES ('t1', 'c0', 'now')")
        db.execute("UPDATE teacher SET teacher_name = 'Maria Cruz', designation = 'Teacher III'")
        db.close()

    # ------------------------------------------------------------ the registry
    def test_empty_list_then_create(self):
        r = self.c.get("/api/years")
        self.assertEqual(r.json, {"years": [], "currentId": None})
        out = self.make()
        self.assertTrue(out["created"])
        self.assertEqual(out["year"]["label"], "2026-2027")
        self.assertEqual(out["year"]["status"], "active")
        self.assertFalse(out["year"]["readOnly"])
        self.assertEqual(out["currentId"], out["year"]["id"])
        self.assertEqual(len(out["years"]), 1)

    def test_create_makes_a_real_file_with_the_schema(self):
        year = self.make()["year"]
        path = self.year_file(year)
        self.assertEqual(path.name, "sy-0001.db")
        self.assertTrue(path.is_file())
        db = connect(path)
        self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], YEAR_SCHEMA_VERSION)
        self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone()[0], 1)
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        self.assertTrue({"teacher", "class", "learner", "test", "score", "ecr_record", "desc_record", "pref"} <= tables)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM teacher").fetchone()[0], 1)
        self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_the_same_label_opens_the_year_it_does_not_make_a_second(self):
        first = self.make()["year"]
        self.make("2027-2028")
        again = self.c.post("/api/years", json={"label": "2026-2027"})
        self.assertEqual(again.status_code, 200)
        self.assertFalse(again.json["created"])
        self.assertEqual(again.json["year"]["id"], first["id"])
        self.assertEqual(again.json["currentId"], first["id"], "opening it makes it the current year")
        self.assertEqual(len(again.json["years"]), 2)
        self.assertEqual(len(list((self.folder / "years").glob("sy-*.db"))), 2)

    def test_bad_labels_are_refused_and_change_nothing(self):
        for label in BAD_LABELS:
            r = self.c.post("/api/years", json={"label": label})
            self.assertEqual(r.status_code, 400, repr(label))
            self.assertEqual(r.json["code"], "bad_label")
        for odd in (None, 5, ["2026-2027"], {"a": 1}):
            self.assertEqual(self.c.post("/api/years", json={"label": odd}).status_code, 400)
        self.assertEqual(self.c.post("/api/years", data="not json", content_type="text/plain").status_code, 400)
        self.assertEqual(self.c.get("/api/years").json["years"], [])
        self.assertFalse(list((self.folder / "years").glob("*")))
        self.assertIsNotNone(self.appdb().execute("SELECT name FROM sqlite_master WHERE name = 'school_year'").fetchone())

    def test_label_problem(self):
        self.assertIsNotNone(label_problem("2026-2027\n"), "no trailing line break")
        self.assertIsNotNone(label_problem(None))
        self.assertIsNone(label_problem("2026-2027"))
        self.assertIsNone(label_problem("2099-2100"))
        for label in BAD_LABELS:
            self.assertIsNotNone(label_problem(label), repr(label))

    def test_file_numbers_are_never_used_twice(self):
        a = self.make("2025-2026")["year"]
        b = self.make("2026-2027")["year"]
        self.assertEqual((self.year_file(a).name, self.year_file(b).name), ("sy-0001.db", "sy-0002.db"))
        self.c.open("/api/years/%d" % b["id"], method="DELETE", json={"confirm": "2026-2027"})
        c = self.make("2027-2028")["year"]
        self.assertEqual(self.year_file(c).name, "sy-0003.db")
        (self.folder / "years" / "sy-0009.db").write_bytes(b"")  # a leftover file with no row
        d = self.make("2028-2029")["year"]
        self.assertEqual(self.year_file(d).name, "sy-0010.db")

    def test_list_is_newest_label_first(self):
        for label in ("2025-2026", "2027-2028", "2026-2027"):
            self.make(label)
        self.assertEqual([y["label"] for y in self.c.get("/api/years").json["years"]], ["2027-2028", "2026-2027", "2025-2026"])

    # ------------------------------------------------------------ current year
    def test_current_year_switches_and_falls_back(self):
        a = self.make("2025-2026")["year"]
        b = self.make("2026-2027")["year"]
        self.assertEqual(self.c.get("/api/years").json["currentId"], b["id"])
        r = self.c.post(f"/api/years/{a['id']}/open")
        self.assertEqual(r.json["currentId"], a["id"])
        self.assertEqual([y["id"] for y in r.json["years"] if y["current"]], [a["id"]])
        self.assertEqual(self.c.post("/api/years/999/open").status_code, 404)
        self.c.open(f"/api/years/{a['id']}", method="DELETE", json={"confirm": "2025-2026"})
        self.assertEqual(self.c.get("/api/years").json["currentId"], b["id"], "the deleted current year falls back to the newest active")

    # ------------------------------------------------------------ archive and read-only
    def test_archived_year_is_read_only_at_the_database_level(self):
        year = self.make()["year"]
        r = self.c.post(f"/api/years/{year['id']}/archive")
        self.assertTrue(r.json["years"][0]["readOnly"])
        with self.app.app_context():
            with self.assertRaises(YearError) as ctx:
                with open_year(year["id"], write=True):
                    pass
            self.assertEqual(ctx.exception.code, "read_only")
            with open_year(year["id"]) as db:  # default for an archived year: read-only
                self.assertEqual(db.execute("SELECT COUNT(*) FROM class").fetchone()[0], 0)
                with self.assertRaises(sqlite3.OperationalError):
                    db.execute("INSERT INTO class(id, grade, section) VALUES ('x', '7', 'A')")
        self.c.post(f"/api/years/{year['id']}/reactivate")
        with self.app.app_context():
            with open_year(year["id"], write=True) as db:
                db.execute("INSERT INTO class(id, grade, section) VALUES ('x', '7', 'A')")
        actions = [r["action"] for r in self.appdb().execute("SELECT action FROM audit WHERE action LIKE 'year_%' ORDER BY id")]
        self.assertEqual(actions, ["year_created", "year_archived", "year_reactivated"])

    def test_archiving_twice_writes_one_audit_line(self):
        year = self.make()["year"]
        self.c.post(f"/api/years/{year['id']}/archive")
        self.c.post(f"/api/years/{year['id']}/archive")
        n = self.appdb().execute("SELECT COUNT(*) FROM audit WHERE action = 'year_archived'").fetchone()[0]
        self.assertEqual(n, 1)

    def test_open_year_default_is_the_current_year_and_no_year_is_an_error(self):
        with self.app.app_context():
            with self.assertRaises(YearError) as ctx:
                with open_year():
                    pass
            self.assertEqual(ctx.exception.code, "no_year")
        year = self.make()["year"]
        self.fill(year, [("7", "Rizal", [])])
        with self.app.app_context():
            with open_year() as db:
                self.assertEqual(db.execute("SELECT section FROM class").fetchone()[0], "Rizal")
                self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone()[0], 1)

    # ------------------------------------------------------------ delete
    def test_delete_needs_the_label_and_takes_a_backup_first(self):
        year = self.make()["year"]
        self.fill(year, [("7", "Rizal", [("Cruz", "Ana", "123456789012")])])
        path = self.year_file(year)
        for confirm in (None, "", "2026", "2026-2027 ", "2025-2026", 5):
            r = self.c.open(f"/api/years/{year['id']}", method="DELETE", json={"confirm": confirm})
            self.assertEqual(r.status_code, 400, repr(confirm))
            self.assertEqual(r.json["code"], "confirm_label")
        self.assertTrue(path.is_file())
        self.assertEqual(self.c.open(f"/api/years/{year['id']}", method="DELETE").status_code, 400)
        r = self.c.open(f"/api/years/{year['id']}", method="DELETE", json={"confirm": "2026-2027"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["years"], [])
        self.assertFalse(path.exists())
        backups = list((self.folder / "backups").glob("sy-0001-deleted-2026-2027-*.db"))
        self.assertEqual(len(backups), 1)
        saved = sqlite3.connect(backups[0])
        self.assertEqual(saved.execute("SELECT last_name FROM learner").fetchone()[0], "Cruz")
        saved.close()
        self.assertEqual(self.c.open("/api/years/%d" % year["id"], method="DELETE", json={"confirm": "2026-2027"}).status_code, 404)
        last = self.appdb().execute("SELECT action, detail FROM audit ORDER BY id DESC LIMIT 1").fetchone()
        self.assertEqual((last["action"], last["detail"]), ("year_deleted", "2026-2027"))

    def test_deleting_the_year_a_new_one_was_carried_from_keeps_the_new_one(self):
        a = self.make("2025-2026")["year"]
        b = self.make("2026-2027", carryFrom=a["id"], carry="classes")["year"]
        self.assertEqual(b["carriedFrom"], a["id"])
        self.c.open(f"/api/years/{a['id']}", method="DELETE", json={"confirm": "2025-2026"})
        self.assertEqual([y["carriedFrom"] for y in self.c.get("/api/years").json["years"]], [None])

    # ------------------------------------------------------------ carry over
    def test_carry_classes_copies_classes_and_teacher_only(self):
        a = self.make("2025-2026")["year"]
        self.fill(a, [("7", "Rizal", [("Cruz", "Ana", "123456789012")]), ("K", "Sampaguita", [])])
        out = self.make("2026-2027", carryFrom=a["id"], carry="classes")
        self.assertEqual(out["carried"], {"classes": 2, "learners": 0})
        db = connect(self.year_file(out["year"]))
        self.assertEqual([tuple(r) for r in db.execute("SELECT grade, section, adviser FROM class ORDER BY grade")], [("7", "Rizal", "Ms. Cruz"), ("K", "Sampaguita", "Ms. Cruz")])
        self.assertEqual(db.execute("SELECT COUNT(*) FROM learner").fetchone()[0], 0)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM test").fetchone()[0], 0, "tests are never carried")
        self.assertEqual(tuple(db.execute("SELECT teacher_name, designation FROM teacher").fetchone()), ("Maria Cruz", "Teacher III"))
        old = connect(self.year_file(a))
        self.assertEqual(old.execute("SELECT COUNT(*) FROM learner").fetchone()[0], 1, "the old year is untouched")
        self.assertNotEqual(db.execute("SELECT id FROM class WHERE grade = '7'").fetchone()[0], "c0", "new ids")

    def test_carry_promote_moves_learners_up_a_grade_and_drops_grade_12(self):
        a = self.make("2025-2026")["year"]
        self.fill(a, [("K", "A", [("Reyes", "Leo", "")]), ("7", "Rizal", [("Cruz", "Ana", "123456789012"), ("Dela Cruz", "Ben", "")]), ("12", "STEM", [("Go", "Eva", "")])])
        src = connect(self.year_file(a)); src.execute("UPDATE learner SET ethnicity = 'IP' WHERE first_name = 'Ana'"); src.commit(); src.close()
        out = self.make("2026-2027", carryFrom=a["id"], carry="promote")
        self.assertEqual(out["carried"], {"classes": 2, "learners": 3})
        db = connect(self.year_file(out["year"]))
        self.assertEqual([tuple(r) for r in db.execute("SELECT grade, section FROM class ORDER BY grade")], [("1", "A"), ("8", "Rizal")])
        self.assertEqual(db.execute("SELECT COUNT(*) FROM learner WHERE last_name = 'Go'").fetchone()[0], 0)
        self.assertEqual(db.execute("SELECT lrn FROM learner WHERE first_name = 'Ana'").fetchone()[0], "123456789012")
        self.assertEqual(db.execute("SELECT ethnicity FROM learner WHERE first_name = 'Ana'").fetchone()[0], "IP", "IP / Non-IP is carried with the learner")
        self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_carry_none_and_bad_requests(self):
        a = self.make("2025-2026")["year"]
        self.fill(a, [("7", "Rizal", [])])
        out = self.make("2026-2027", carryFrom=a["id"], carry="none")
        self.assertIsNone(out["carried"])
        self.assertEqual(connect(self.year_file(out["year"])).execute("SELECT COUNT(*) FROM class").fetchone()[0], 0)
        for body in ({"carry": "everything", "carryFrom": a["id"]}, {"carry": "classes"}, {"carry": "classes", "carryFrom": "1"},
                     {"carry": "classes", "carryFrom": True}, {"carry": "classes", "carryFrom": [1]}):
            r = self.c.post("/api/years", json={"label": "2027-2028", **body})
            self.assertEqual(r.status_code, 400, body)
            self.assertEqual(r.json["code"], "bad_carry")
        self.assertEqual(self.c.post("/api/years", json={"label": "2027-2028", "carry": "classes", "carryFrom": 999}).status_code, 404)
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 2, "no half-made year was left in the list")
        self.assertEqual(len(list((self.folder / "years").glob("sy-????.db"))), 2, "and no file was left behind")

    def test_carry_from_a_missing_file_leaves_nothing_behind(self):
        a = self.make("2025-2026")["year"]
        self.year_file(a).unlink()
        r = self.c.post("/api/years", json={"label": "2026-2027", "carry": "classes", "carryFrom": a["id"]})
        self.assertEqual(r.status_code, 410)
        self.assertEqual(r.json["code"], "year_file_missing")
        self.assertEqual([y["label"] for y in self.c.get("/api/years").json["years"]], ["2025-2026"])
        self.assertFalse(list((self.folder / "years").glob("*")))

    # ------------------------------------------------------------ file safety
    def test_year_path_only_gives_generated_names_inside_the_years_folder(self):
        with self.app.app_context():
            self.assertEqual(year_path("sy-0001.db").parent, (self.folder / "years").resolve())
            for name in ("../app.db", "sy-0001.db/../../app.db", "/etc/passwd", "sy-1.db", "sy-0001.sqlite", "sy-0001.db\x00.txt", "sy-0001.db\n", "SY-0001.db", "", None, 5, "..\\app.db", "sy-0001.db-wal"):
                with self.assertRaises(YearError, msg=repr(name)):
                    year_path(name)

    def test_the_registry_itself_refuses_a_path_as_a_file_name(self):
        db = self.appdb()
        for name in ("../x.db", "sy-1.db", "x.db", "sy-0001.db/../x"):
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO school_year(label, file, created_at) VALUES ('2026-2027', ?, 'now')", (name,))

    def test_damaged_missing_and_newer_year_files_give_a_clear_answer(self):
        year = self.make()["year"]
        path = self.year_file(year)
        db = connect(path)
        db.execute(f"PRAGMA user_version = {YEAR_SCHEMA_VERSION + 1}")
        db.close()
        with self.app.app_context():
            with self.assertRaises(YearError) as ctx:
                with open_year(year["id"]):
                    pass
            self.assertEqual((ctx.exception.code, ctx.exception.status), ("year_too_new", 409))
        db = connect(path)
        db.execute(f"PRAGMA user_version = {YEAR_SCHEMA_VERSION}")
        db.close()
        path.write_bytes(b"this is not a database" * 100)
        for ext in ("-wal", "-shm"):
            (path.parent / (path.name + ext)).unlink(missing_ok=True)
        with self.app.app_context():
            with self.assertRaises(YearError) as ctx:
                with open_year(year["id"]):
                    pass
            self.assertEqual(ctx.exception.code, "year_damaged")
        path.unlink()
        with self.app.app_context():
            with self.assertRaises(YearError) as ctx:
                with open_year(year["id"]):
                    pass
            self.assertEqual((ctx.exception.code, ctx.exception.status), ("year_file_missing", 410))

    # ------------------------------------------------------------ the gate
    def test_every_year_route_needs_a_session_and_the_right_origin(self):
        anon = self.app.test_client()
        for method, url in (("GET", "/api/years"), ("POST", "/api/years"), ("POST", "/api/years/1/open"),
                            ("POST", "/api/years/1/archive"), ("POST", "/api/years/1/reactivate"), ("DELETE", "/api/years/1")):
            self.assertEqual(anon.open(url, method=method, json={}).status_code, 401, (method, url))
        r = self.c.post("/api/years", json={"label": "2026-2027"}, headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.c.get("/api/years").json["years"], [])

    def test_unknown_ids_and_methods(self):
        for url in ("/api/years/0/open", "/api/years/77/archive", "/api/years/77/reactivate"):
            self.assertEqual(self.c.post(url).status_code, 404, url)
        self.assertIn(self.c.post("/api/years/abc/open").status_code, (404, 405))
        self.assertEqual(self.c.put("/api/years", json={}).status_code, 405)


class AppDatabaseUpgradeTests(unittest.TestCase):
    def test_an_app_db_made_by_a_session_before_A4_is_upgraded_with_a_backup_and_keeps_its_data(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            old = connect(folder / "app.db")
            for statement in split_statements(MIGRATION_1):
                old.execute(statement)
            old.execute("INSERT INTO audit(at, action, detail) VALUES ('2026-12-01T00:00:00+00:00', 'login', 'kept')")
            old.execute("INSERT INTO school_year(label, file, created_at) VALUES ('2025-2026', 'sy-0001.db', 'then')")
            old.execute("PRAGMA user_version = 1")
            old.close()
            app = create_app(make_config(folder / "t.sqlite3"))
            db = connect(folder / "app.db")
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], APP_SCHEMA_VERSION)
            self.assertEqual(db.execute("SELECT detail FROM audit WHERE action = 'login'").fetchone()[0], "kept")
            self.assertEqual(db.execute("SELECT label FROM school_year").fetchone()[0], "2025-2026")
            db.execute("INSERT INTO audit(at, action) VALUES ('now', 'year_reactivated')")  # allowed since step 2
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO audit(at, action) VALUES ('now', 'made_up')")
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
            backups = list((folder / "backups").glob("app-before-v2-*.db"))
            self.assertEqual(len(backups), 1)
            saved = sqlite3.connect(backups[0])
            self.assertEqual(saved.execute("PRAGMA user_version").fetchone()[0], 1)
            self.assertEqual(saved.execute("SELECT detail FROM audit WHERE action = 'login'").fetchone()[0], "kept")
            saved.close()
            second = create_app(make_config(folder / "t.sqlite3"))  # opening again changes nothing and makes no second backup
            self.assertEqual(len(list((folder / "backups").glob("*"))), 1)
            self.assertIsNotNone(second)

    def test_a_new_install_makes_no_backup(self):
        with tempfile.TemporaryDirectory() as folder:
            create_app(make_config(Path(folder) / "t.sqlite3"))
            self.assertFalse((Path(folder) / "backups").exists())


if __name__ == "__main__":
    unittest.main()
