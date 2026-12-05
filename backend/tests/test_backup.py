import hashlib
import io
import json
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from backend.app import create_app
import importlib
from backend.app.appdb import connect

backup_module = importlib.import_module("backend.app.backup")  # `backend.app.backup` the name is also the blueprint

from .helpers import TEST_PASSWORD, make_config, signed_client

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40


def make_app(t):
    app = create_app(make_config(Path(t) / "t.sqlite3"))
    return app, signed_client(app)


def fill(c, folder, label, classes=1, learners=2):
    year = c.post("/api/years", json={"label": label}).json["year"]
    for i in range(classes):
        cid = c.post(f"/api/years/{year['id']}/classes", json={"grade": "7", "section": f"S{i}"}).json["id"]
        for j in range(learners):
            r = c.post(f"/api/years/{year['id']}/classes/{cid}/learners", json={"lastName": f"L{i}{j}", "firstName": "Ana", "lrn": f"{i}{j}".ljust(12, "1")})
            assert r.status_code in (200, 201), r.json
    return year


def rezip(data, change):
    """Return a copy of a backup zip with `change(members: dict)` applied."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        members = {i.filename: z.read(i) for i in z.infolist()}
    change(members)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for k, v in members.items():
            z.writestr(k, v)
    return out.getvalue()


def with_manifest(members, **edit):
    m = json.loads(members["manifest.json"])
    m.update(edit)
    members["manifest.json"] = json.dumps(m).encode()


def fix_hashes(members):
    m = json.loads(members["manifest.json"])
    m["files"] = {k: {"sha256": hashlib.sha256(members[k]).hexdigest(), "bytes": len(members[k])} for k in members if k != "manifest.json"}
    members["manifest.json"] = json.dumps(m).encode()


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.app, self.c = make_app(self.temp.name)
        self.y1 = fill(self.c, self.folder, "2025-2026")
        self.y2 = fill(self.c, self.folder, "2026-2027", classes=2)
        self.c.put("/api/school", json={"schoolName": "Rizal Elementary", "schoolId": "123456"})
        self.c.put("/api/school/logo", data=PNG, content_type="image/png")
        self.assertEqual(self.c.put("/api/settings/passPct", json={"value": 75}).status_code, 200)
        self.c.post(f"/api/years/{self.y1['id']}/archive")

    def tearDown(self):
        self.temp.cleanup()

    def download(self):
        r = self.c.post("/api/backup")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.mimetype, "application/zip")
        data = r.data
        r.close()  # a real server closes the response, which closes the temporary file
        return data

    def upload(self, path, data, password=None, client=None):
        form = {"file": (io.BytesIO(data), "b.zip")}
        if password is not None:
            form["password"] = password
        return (client or self.c).post(path, data=form, content_type="multipart/form-data")

    def c2get(self, c2, ids):
        return c2.get(f"/api/years/{ids['2026-2027']}/classes").json

    def restore(self, data, password=TEST_PASSWORD):
        return self.upload("/api/backup/restore", data, password)

    # ---- the file
    def test_file_has_manifest_app_and_every_year_and_no_account(self):
        data = self.download()
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertEqual(sorted(z.namelist()), ["app.json", "manifest.json", "years/sy-0001.db", "years/sy-0002.db"])
            blob = b"".join(z.read(n) for n in ("app.json", "manifest.json"))
        for secret in (b"pw_hash", b"recovery", b"token", b"hint", TEST_PASSWORD.encode()):
            self.assertNotIn(secret, blob)
        m = json.loads(zipfile.ZipFile(io.BytesIO(data)).read("manifest.json"))
        self.assertEqual([(y["label"], y["classes"], y["learners"]) for y in m["years"]], [("2026-2027", 2, 4), ("2025-2026", 1, 2)])
        self.assertEqual(m["school"], "Rizal Elementary")

    def test_needs_sign_in_and_records_the_backup(self):
        anon = self.app.test_client()
        for path in ("/api/backup", "/api/backup/inspect", "/api/backup/restore"):
            self.assertEqual(anon.post(path).status_code, 401)
        self.download()
        db = connect(self.folder / "app.db")
        self.assertEqual(db.execute("SELECT count(*) FROM audit WHERE action = 'backup'").fetchone()[0], 1)
        self.assertIsNotNone(db.execute("SELECT 1 FROM setting WHERE key = 'lastBackup'").fetchone())

    def test_backup_changes_no_data_file(self):
        before = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.folder / "years").glob("*.db")}
        self.download()
        after = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.folder / "years").glob("*.db")}
        self.assertEqual(before, after)

    def test_a_missing_year_file_stops_the_backup_with_a_message(self):
        (self.folder / "years" / "sy-0001.db").unlink()
        r = self.c.post("/api/backup")
        self.assertEqual(r.status_code, 409)
        self.assertIn("2025-2026", r.json["error"])

    # ---- inspect
    def test_inspect_describes_the_file_and_changes_nothing(self):
        data = self.download()
        before = (self.folder / "app.db").read_bytes()
        r = self.upload("/api/backup/inspect", data)
        self.assertEqual(r.status_code, 200, r.json)
        self.assertEqual(r.json["school"], "Rizal Elementary")
        self.assertEqual([(y["label"], y["status"], y["learners"]) for y in r.json["years"]], [("2026-2027", "active", 4), ("2025-2026", "archived", 2)])
        self.assertTrue(r.json["hasLogo"])
        self.assertEqual((self.folder / "app.db").read_bytes(), before)

    # ---- restore round trip
    def test_restore_on_a_fresh_install_brings_everything_back(self):
        data = self.download()
        with tempfile.TemporaryDirectory() as t2:
            app2, c2 = make_app(t2)
            r = self.upload("/api/backup/restore", data, TEST_PASSWORD, c2)
            self.assertEqual(r.status_code, 200, r.json)
            years = c2.get("/api/years").json["years"]
            self.assertEqual([(y["label"], y["status"]) for y in years], [("2026-2027", "active"), ("2025-2026", "archived")])
            ids = {y["label"]: y["id"] for y in years}
            self.assertEqual(len(c2.get(f"/api/years/{ids['2026-2027']}/classes").json), 2)
            self.assertEqual(c2.get("/api/school").json["schoolName"], "Rizal Elementary")
            self.assertEqual(c2.get("/api/school/logo").data, PNG)
            self.assertEqual(c2.get("/api/settings").json["passPct"], 75)
            self.assertTrue(c2.get("/api/storage/check").json["ok"])
            self.assertEqual(c2.get("/api/auth/me").json.get("username"), "mrs.reyes")  # THIS computer's sign-in is kept
            self.assertEqual(c2.post("/api/years", json={"label": "2027-2028"}).json["year"]["id"], max(ids.values()) + 1)

    def test_restore_replaces_what_is_there_and_keeps_a_safety_copy(self):
        data = self.download()
        self.c.post("/api/years", json={"label": "2027-2028"})
        self.c.put("/api/school", json={"schoolName": "Other School", "schoolId": "9"})
        r = self.restore(data)
        self.assertEqual(r.status_code, 200, r.json)
        labels = [y["label"] for y in self.c.get("/api/years").json["years"]]
        self.assertEqual(labels, ["2026-2027", "2025-2026"])
        self.assertEqual(self.c.get("/api/school").json["schoolName"], "Rizal Elementary")
        safety = self.folder / "backups" / r.json["safetyCopy"]
        with zipfile.ZipFile(safety) as z:  # the safety copy holds the 3 years that were there before
            self.assertEqual(len(json.loads(z.read("manifest.json"))["years"]), 3)
        self.assertEqual(list((self.folder / "years").glob(".replaced-*")), [])
        self.assertEqual(sorted(p.name for p in (self.folder / "years").iterdir() if p.name.startswith("sy-")), ["sy-0001.db", "sy-0002.db"])
        self.assertTrue(self.c.get("/api/storage/check").json["ok"])
        self.assertEqual(connect(self.folder / "app.db").execute("SELECT count(*) FROM audit WHERE action = 'restore'").fetchone()[0], 1)

    def test_the_safety_copy_can_itself_be_restored(self):
        data = self.download()
        self.c.post("/api/years", json={"label": "2027-2028"})
        r = self.restore(data)
        back = (self.folder / "backups" / r.json["safetyCopy"]).read_bytes()
        self.assertEqual(self.restore(back).status_code, 200)
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 3)

    def test_a_left_over_wal_file_does_not_follow_a_year_file_name(self):
        data = self.download()
        (self.folder / "years" / "sy-0001.db-wal").write_bytes(b"stale wal bytes" * 50)
        self.assertEqual(self.restore(data).status_code, 200)
        self.assertFalse((self.folder / "years" / "sy-0001.db-wal").exists())
        self.assertTrue(self.c.get("/api/storage/check").json["ok"])

    # ---- the password
    def test_wrong_or_missing_password_changes_nothing(self):
        data = self.download()
        self.c.post("/api/years", json={"label": "2027-2028"})
        for pw in ("nope", "", None):
            r = self.restore(data, pw)
            self.assertEqual(r.status_code, 401)
            self.assertEqual(r.json["code"], "wrong_password")
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 3)

    def test_wrong_passwords_lock_like_the_sign_in(self):
        data = self.download()
        for _ in range(5):
            self.restore(data, "nope")
        r = self.restore(data, TEST_PASSWORD)
        self.assertEqual(r.status_code, 429)
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 2)

    # ---- bad files: nothing changes, a readable message
    def state(self):
        """What a refused file must leave alone: the year files (bytes), the list of years, the school, the settings."""
        files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.folder / "years").iterdir()}
        return files, self.c.get("/api/years").json["years"], self.c.get("/api/school").json, self.c.get("/api/settings").json

    def assert_refused(self, data, status=None, text=None):
        before = self.state()
        for path, pw in (("/api/backup/inspect", None), ("/api/backup/restore", TEST_PASSWORD)):
            r = self.upload(path, data, pw)
            self.assertGreaterEqual(r.status_code, 400, path)
            self.assertLess(r.status_code, 500, (path, r.status_code, r.data[:200]))
            self.assertIn("error", r.json)
            self.assertNotIn("Traceback", r.get_data(as_text=True))
            if status:
                self.assertEqual(r.status_code, status)
            if text:
                self.assertIn(text, r.json["error"])
        self.assertEqual(before, self.state())
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 2)

    def test_garbage_and_wrong_kinds_of_file(self):
        for junk in (b"", b"hello", b"{}", b'{"app":"katuwang","version":1,"data":{}}', b"PK\x03\x04" + b"x" * 100, b"\x00" * 5000):
            self.assert_refused(junk)

    def test_no_file_at_all(self):
        r = self.c.post("/api/backup/inspect", data={}, content_type="multipart/form-data")
        self.assertEqual((r.status_code, r.json["code"]), (400, "no_file"))

    def test_a_cut_off_file(self):
        data = self.download()
        self.assert_refused(data[: len(data) // 2])

    def test_a_flipped_byte_inside_a_year_is_caught_by_the_checksum(self):
        def hit(m):
            b = bytearray(m["years/sy-0002.db"])
            b[len(b) // 2] ^= 0xFF
            m["years/sy-0002.db"] = bytes(b)
        self.assert_refused(rezip(self.download(), hit), text="checksum")

    def test_a_changed_year_with_a_matching_checksum_is_still_checked_inside(self):
        def hit(m):
            m["years/sy-0002.db"] = b"SQLite format 3\x00" + b"\xff" * 5000
            fix_hashes(m)
        self.assert_refused(rezip(self.download(), hit))

    def test_a_database_that_is_not_a_school_year(self):
        def swap(m):
            buf = Path(self.temp.name) / "other.db"
            db = sqlite3.connect(buf)
            db.execute("CREATE TABLE secrets(x)")
            db.execute("PRAGMA user_version = 2")
            db.commit()
            db.close()
            m["years/sy-0002.db"] = buf.read_bytes()
            fix_hashes(m)
        self.assert_refused(rezip(self.download(), swap), text="not a Katuwang school year")

    def test_extra_missing_and_odd_members(self):
        data = self.download()
        self.assert_refused(rezip(data, lambda m: m.update({"years/../../evil.db": b"x"})))
        self.assert_refused(rezip(data, lambda m: m.update({"/abs.db": b"x"})))
        self.assert_refused(rezip(data, lambda m: m.update({"notes.txt": b"x"})))
        self.assert_refused(rezip(data, lambda m: m.pop("app.json")))
        self.assert_refused(rezip(data, lambda m: m.pop("manifest.json")))
        self.assert_refused(rezip(data, lambda m: (m.pop("years/sy-0001.db"), fix_hashes(m))))
        self.assert_refused(rezip(data, lambda m: (m.update({"years/sy-0009.db": m["years/sy-0001.db"]}), fix_hashes(m))))

    def test_a_newer_backup(self):
        self.assert_refused(rezip(self.download(), lambda m: with_manifest(m, version=99)), 409, "newer")
        self.assert_refused(rezip(self.download(), lambda m: with_manifest(m, yearSchema=99)), 409, "newer")

    def test_hostile_values_in_app_json(self):
        def edit(change):
            def go(m):
                a = json.loads(m["app.json"])
                change(a)
                m["app.json"] = json.dumps(a).encode()
                fix_hashes(m)
            return go
        data = self.download()
        cases = [
            lambda a: a["years"][0].update(file="../x.db"),
            lambda a: a["years"][0].update(label="2026-2028"),
            lambda a: a["years"][0].update(label="x'; DROP TABLE school_year;--"),
            lambda a: a["years"][0].update(id="1; DROP"),
            lambda a: a["years"][0].update(id=True),
            lambda a: a["years"][1].update(id=a["years"][0]["id"]),
            lambda a: a["years"][1].update(label=a["years"][0]["label"]),
            lambda a: a["years"][0].update(status="deleted"),
            lambda a: a["years"][0].pop("status"),
            lambda a: a["years"][0].update(createdAt="yesterday"),
            lambda a: a["settings"].update(idleMinutes=1),
            lambda a: a["settings"].update(**{"lang\x00": 1}),
            lambda a: a["settings"].update(lang="x" * 300_000),
            lambda a: a["school"].update(schoolName="x" * 500),
            lambda a: a["school"].update(schoolName="line\nbreak"),
            lambda a: a["school"].update(schoolId="abc"),
            lambda a: a["school"].update(logo="!!!not base64"),
            lambda a: a["school"].update(logo=base64_of(b"<svg onload=alert(1)>")),
            lambda a: a["school"].update(logo=base64_of(b"\x89PNG\r\n\x1a\n" + b"0" * 1_100_000)),
            lambda a: a.update(extra=1),
            lambda a: a.update(years="all"),
            lambda a: a.update(school=[]),
        ]
        for i, change in enumerate(cases):
            with self.subTest(i=i):
                self.assert_refused(rezip(data, edit(change)))

    def test_a_zip_bomb_is_refused_before_it_is_unpacked(self):
        def bomb(m):
            m["years/sy-0002.db"] = b"\x00" * (60 * 1024 * 1024)
            fix_hashes(m)
        self.assert_refused(rezip(self.download(), bomb), 413)

    def test_an_encrypted_member_is_refused(self):
        data = bytearray(self.download())
        for marker, offset in ((b"PK\x03\x04", 6), (b"PK\x01\x02", 8)):  # local header and central directory: flag bit 0 = encrypted
            i = data.find(marker)
            data[i + offset] |= 1
        self.assert_refused(bytes(data))

    def test_a_link_to_a_year_not_in_the_file_is_dropped_not_refused(self):
        def edit(m):
            a = json.loads(m["app.json"])
            a["years"][0]["carriedFrom"] = 777
            m["app.json"] = json.dumps(a).encode()
            fix_hashes(m)
        self.assertEqual(self.restore(rezip(self.download(), edit)).status_code, 200)

    # ---- failure half way: the old data comes back
    def test_a_failure_while_swapping_puts_the_old_files_back(self):
        data = self.download()
        self.c.post("/api/years", json={"label": "2027-2028"})
        before = {p.name: p.read_bytes() for p in (self.folder / "years").glob("sy-*.db")}
        real = backup_module.audit
        def boom(db, action, detail=""):
            if action == "restore":
                raise RuntimeError("disk full")
            return real(db, action, detail)
        with mock.patch.object(backup_module, "audit", boom):
            self.app.config["PROPAGATE_EXCEPTIONS"] = False
            r = self.restore(data)
        self.assertEqual(r.status_code, 500)
        after = {p.name: p.read_bytes() for p in (self.folder / "years").glob("sy-*.db")}
        self.assertEqual(sorted(before), sorted(after))
        self.assertEqual([y["label"] for y in self.c.get("/api/years").json["years"]], ["2027-2028", "2026-2027", "2025-2026"])
        self.assertEqual(list((self.folder / "years").glob(".replaced-*")), [])
        self.assertTrue(self.c.get("/api/storage/check").json["ok"])

    def test_no_safety_copy_means_no_change(self):
        data = self.download()
        self.c.post("/api/years", json={"label": "2027-2028"})
        with mock.patch.object(backup_module, "build_backup_zip", side_effect=backup_module.BackupError("year_file_missing", "x", 409)):
            r = self.restore(data)
        self.assertEqual((r.status_code, r.json["code"]), (409, "safety_failed"))
        self.assertEqual(len(self.c.get("/api/years").json["years"]), 3)
        self.assertEqual(list((self.folder / "backups").glob("before-restore-*")), [])

    def test_restore_is_refused_during_first_time_setup(self):
        with tempfile.TemporaryDirectory() as t2:
            app2 = create_app(make_config(Path(t2) / "t.sqlite3"))
            c2 = app2.test_client()
            c2.post("/api/auth/login", json={"username": "katuwang", "password": "katuwang"})
            r = self.upload("/api/backup/restore", self.download(), "katuwang", c2)
            self.assertEqual(r.status_code, 403)


def base64_of(b):
    import base64
    return base64.b64encode(b).decode()


if __name__ == "__main__":
    unittest.main()
