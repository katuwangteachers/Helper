import hashlib
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import connect
from backend.app.storage import StorageError, can_write, choose_data_dir, check_file

from .helpers import make_config, signed_client

ROOT = Path(__file__).resolve().parents[2]


def digest(folder):
    """Every file's bytes, so a test can prove the check changed nothing."""
    # The data files only: SQLite may leave its own -shm side file after a read, which holds no records.
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(Path(folder).rglob("*.db")) if p.is_file()}


class ChooseFolderTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name)
        self.exe, self.local = base / "Katuwang", base / "AppData"
        self.exe.mkdir()
        self.env = {"LOCALAPPDATA": str(self.local)}
        self.local_folder = self.local / "Katuwang"

    def tearDown(self):
        self.temp.cleanup()

    def pick(self, writable=lambda p: True, env=None, frozen=True):
        return choose_data_dir(frozen=frozen, exe_dir=self.exe, env=self.env if env is None else env, home=Path(self.temp.name) / "home",
                               project_root=Path(self.temp.name) / "project", writable=writable)

    def test_from_source_uses_the_project_data_folder(self):
        folder, kind, _ = self.pick(frozen=False)
        self.assertEqual((folder.name, kind), ("data", "project"))
        self.assertEqual(folder.parent.name, "project")

    def test_override_wins_and_uses_its_folder(self):
        target = Path(self.temp.name) / "elsewhere" / "x.sqlite3"
        folder, kind, _ = self.pick(env={"KATUWANG_DB_PATH": str(target)})
        self.assertEqual((folder, kind), (target.parent.resolve(), "override"))

    def test_new_install_is_portable_next_to_the_exe(self):
        folder, kind, _ = self.pick()
        self.assertEqual((folder, kind), (self.exe / "data", "portable"))

    def test_portable_folder_with_data_wins_over_the_earlier_install(self):
        (self.exe / "data").mkdir()
        (self.exe / "data" / "app.db").write_bytes(b"x")
        self.local_folder.mkdir(parents=True)
        (self.local_folder / "app.db").write_bytes(b"y")
        self.assertEqual(self.pick()[1], "portable")

    def test_data_of_an_earlier_install_is_kept_where_it_is(self):
        self.local_folder.mkdir(parents=True)
        (self.local_folder / "katuwang.sqlite3").write_bytes(b"old")
        folder, kind, note = self.pick()
        self.assertEqual((folder, kind), (self.local_folder, "earlier_install"))
        self.assertIn("earlier", note)
        self.assertFalse((self.exe / "data").exists())  # nothing created beside the exe: the app must not look empty

    def test_unwritable_portable_folder_falls_back_when_new(self):
        folder, kind, _ = self.pick(writable=lambda p: Path(p) != self.exe / "data")
        self.assertEqual((folder, kind), (self.local_folder, "fallback"))

    def test_portable_folder_with_data_that_cannot_be_written_is_an_error_not_a_switch(self):
        (self.exe / "data").mkdir()
        (self.exe / "data" / "app.db").write_bytes(b"x")
        with self.assertRaises(StorageError) as ctx:
            self.pick(writable=lambda p: False)
        self.assertIn("Your data is safe", str(ctx.exception))

    def test_nowhere_to_write_is_an_error(self):
        with self.assertRaises(StorageError):
            self.pick(writable=lambda p: False)

    def test_no_localappdata_uses_the_home_folder(self):
        (Path(self.temp.name) / "home" / ".local" / "share" / "Katuwang").mkdir(parents=True)
        (Path(self.temp.name) / "home" / ".local" / "share" / "Katuwang" / "app.db").write_bytes(b"x")
        folder, kind, _ = self.pick(env={})
        self.assertEqual(kind, "earlier_install")
        self.assertEqual(folder.name, "Katuwang")

    def test_can_write_really_writes_and_cleans_up(self):
        folder = Path(self.temp.name) / "new" / "deep"
        self.assertTrue(can_write(folder))
        self.assertEqual(list(folder.iterdir()), [])  # the test file is gone
        blocker = Path(self.temp.name) / "afile"
        blocker.write_text("x")
        self.assertFalse(can_write(blocker / "sub"))  # a file where a folder must go


class HealthCheckTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app = create_app(make_config(self.folder / "t.sqlite3"))
        self.c = signed_client(self.app)
        self.y1 = self.c.post("/api/years", json={"label": "2025-2026"}).json["year"]
        self.y2 = self.c.post("/api/years", json={"label": "2026-2027"}).json["year"]

    def tearDown(self):
        self.temp.cleanup()

    def file_of(self, year):
        row = connect(self.folder / "app.db").execute("SELECT file FROM school_year WHERE id = ?", (year["id"],)).fetchone()
        return self.folder / "years" / row["file"]

    def check(self):
        r = self.c.get("/api/storage/check")
        self.assertEqual(r.status_code, 200, r.json)
        return r.json

    def test_needs_sign_in(self):
        anon = self.app.test_client()
        self.assertEqual(anon.get("/api/storage").status_code, 401)
        self.assertEqual(anon.get("/api/storage/check").status_code, 401)

    def test_a_healthy_folder_is_ok(self):
        out = self.check()
        self.assertTrue(out["ok"], out)
        self.assertEqual([f["name"] for f in out["files"]][0], "app.db")
        self.assertEqual(len(out["files"]), 3)
        self.assertEqual(out["orphans"], [])

    def test_the_check_changes_nothing(self):
        before = digest(self.folder)
        self.assertGreaterEqual(len(before), 3)
        self.check()
        self.assertEqual(digest(self.folder), before)

    def test_a_damaged_year_is_named_and_the_others_stay_ok(self):
        path = self.file_of(self.y1)
        data = bytearray(path.read_bytes())
        for i in range(2000, min(len(data), 6000)):
            data[i] = 0xFF
        path.write_bytes(bytes(data))
        out = self.check()
        self.assertFalse(out["ok"])
        bad = [f for f in out["files"] if not f["ok"]]
        self.assertEqual([f["label"] for f in bad], ["2025-2026"])
        self.assertNotIn("sqlite", " ".join(bad[0]["problems"]).lower())

    def test_a_file_that_is_not_a_database(self):
        self.file_of(self.y1).write_bytes(b"this is not a database" * 100)
        out = self.check()
        self.assertFalse(out["ok"])
        self.assertTrue(any(not f["ok"] and f["label"] == "2025-2026" for f in out["files"]))

    def test_a_missing_year_file_is_reported_with_its_label(self):
        self.file_of(self.y2).unlink()
        out = self.check()
        self.assertFalse(out["ok"])
        bad = [f for f in out["files"] if not f["ok"]]
        self.assertEqual(bad[0]["label"], "2026-2027")
        self.assertIn("missing", bad[0]["problems"][0])

    def test_a_file_in_years_that_no_year_owns_is_listed(self):
        (self.folder / "years" / "sy-0099.db").write_bytes(b"")
        (self.folder / "years" / "notes.txt").write_text("hi")
        out = self.check()
        self.assertEqual(out["orphans"], ["sy-0099.db"])
        self.assertTrue(out["ok"])  # an extra file is a note, not damage

    def test_a_year_from_a_newer_app(self):
        path = self.file_of(self.y1)
        db = sqlite3.connect(path)
        db.execute("PRAGMA user_version = 99")
        db.commit()
        db.close()
        out = self.check()
        bad = [f for f in out["files"] if not f["ok"]]
        self.assertEqual(len(bad), 1)
        self.assertIn("newer", bad[0]["problems"][0])

    def test_records_pointing_at_nothing(self):
        path = self.file_of(self.y1)
        db = sqlite3.connect(path)
        db.execute("PRAGMA foreign_keys = OFF")
        db.execute("INSERT INTO class(id, grade, section, adviser) VALUES ('c1', '7', 'A', '')")
        db.execute("INSERT INTO learner(id, class_id, last_name, first_name, lrn) VALUES ('l1', 'c1', 'Cruz', 'Ana', '')")
        db.execute("DELETE FROM class WHERE id = 'c1'")  # no cascade with foreign keys off: the learner is left pointing at nothing
        db.commit()
        db.close()
        out = self.check()
        bad = [f for f in out["files"] if not f["ok"]]
        self.assertEqual(len(bad), 1)
        self.assertIn("learner", bad[0]["problems"][0])

    def test_check_file_on_a_missing_path(self):
        self.assertFalse(check_file(self.folder / "nope.db", 2)["ok"])

    def test_info_lists_the_folder_the_years_and_the_backups(self):
        out = self.c.get("/api/storage").json
        self.assertEqual(Path(out["folder"]), self.folder)
        self.assertEqual(out["kind"], "custom")
        self.assertEqual([y["label"] for y in out["years"]], ["2025-2026", "2026-2027"])
        self.assertTrue(all(y["bytes"] > 0 for y in out["years"]))
        self.assertGreater(out["appBytes"], 0)
        self.assertIn("count", out["backups"])


class StartupTests(unittest.TestCase):
    def test_a_damaged_main_file_stops_the_start_with_plain_words(self):
        with tempfile.TemporaryDirectory() as t:
            (Path(t) / "app.db").write_bytes(b"not a database at all" * 200)
            with self.assertRaises(RuntimeError) as ctx:
                create_app(make_config(Path(t) / "t.sqlite3"))
            self.assertIn("app.db", str(ctx.exception))
            self.assertEqual((Path(t) / "app.db").read_bytes(), b"not a database at all" * 200)  # untouched

    def test_a_new_folder_starts_fine(self):
        with tempfile.TemporaryDirectory() as t:
            create_app(make_config(Path(t) / "x" / "t.sqlite3"))
            self.assertTrue((Path(t) / "x" / "app.db").is_file())


class ReleaseFolderTests(unittest.TestCase):
    def test_exe_and_data_folder_side_by_side_and_existing_data_untouched(self):
        sys.path.insert(0, str(ROOT))
        try:
            import build_release
        finally:
            sys.path.pop(0)
        with tempfile.TemporaryDirectory() as t:
            exe = Path(t) / "Katuwang.exe"
            exe.write_bytes(b"MZ")
            release = Path(t) / "out" / "Katuwang"
            target = build_release.assemble_release(exe, release)
            self.assertEqual(target, release / "Katuwang.exe")
            self.assertTrue((release / "data" / "README.txt").is_file())
            (release / "data" / "app.db").write_bytes(b"keep me")
            (release / "data" / "README.txt").write_text("my own note")
            build_release.assemble_release(exe, release)  # a second build must not wipe or rewrite data
            self.assertEqual((release / "data" / "app.db").read_bytes(), b"keep me")
            self.assertEqual((release / "data" / "README.txt").read_text(), "my own note")


if __name__ == "__main__":
    unittest.main()
