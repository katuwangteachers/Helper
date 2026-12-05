"""update S6a: applying a staged web update, serving it, and taking it back."""
import hashlib
import json
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest import mock

from backend.app import create_app, update_apply as ua, update_full, update_check, update_net, update_stage as us
from backend.app.appdb import APP_SCHEMA_VERSION
from backend.app.version import __version__
from backend.app.yearschema import YEAR_SCHEMA_VERSION

from .helpers import make_config, signed_client
from .test_update_stage import PUB, SECRET, FakeServer, decision, make_zip

EXE = "0.1.2"


def web_zip(text):
    return make_zip({"index.html": f"<html>{text}</html>", "sw.js": "//sw"})


class Files(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name) / "updates"
        self.bundled = Path(self.temp.name) / "bundled"
        self.bundled.mkdir()

    def tearDown(self):
        self.temp.cleanup()

    def stage(self, ver, need="0.1.0", text=None):
        data = web_zip(text or ver)
        d = decision(data, version=ver)
        d["file"]["needsExe"] = need
        with mock.patch.object(us.update_net, "open_download", FakeServer(data)):
            us.run_download(self.folder, d)
        return d

    def test_nothing_applied_serves_the_bundled_app(self):
        self.assertEqual(ua.web_dist(self.folder, self.bundled, EXE), self.bundled)
        self.assertEqual(ua.running_version(self.folder, EXE), EXE)
        self.assertEqual(ua.read_active(self.folder), {"web": None, "previous": None, "skip": None})

    def test_apply_serves_the_staged_folder_and_changes_the_running_version(self):
        self.stage("0.2.0")
        with mock.patch.object(ua.version, "__version__", EXE):
            self.assertEqual(ua.apply_web(self.folder, "0.2.0"), "0.2.0")
            self.assertEqual(ua.web_dist(self.folder, self.bundled), self.folder / "web" / "0.2.0")
            self.assertEqual(ua.running_version(self.folder), "0.2.0")

    def test_apply_refuses_what_is_not_staged_or_not_newer(self):
        with mock.patch.object(ua.version, "__version__", EXE):
            with self.assertRaises(ua.ApplyError) as cm:
                ua.apply_web(self.folder, "0.2.0")
            self.assertEqual(cm.exception.code, "not_ready")
            self.stage("0.1.1")
            with self.assertRaises(ua.ApplyError) as cm:
                ua.apply_web(self.folder, "0.1.1")
            self.assertEqual(cm.exception.code, "not_ready")  # not newer than the exe: never eligible

    def test_apply_twice_with_a_second_version_keeps_the_first_as_previous(self):
        self.stage("0.2.0")
        with mock.patch.object(ua.version, "__version__", EXE):
            ua.apply_web(self.folder, "0.2.0")
            self.stage("0.3.0")
            ua.apply_web(self.folder, "0.3.0")
            self.assertEqual(ua.read_active(self.folder), {"web": "0.3.0", "previous": "0.2.0", "skip": None})
            with self.assertRaises(ua.ApplyError) as cm:
                ua.apply_web(self.folder, "0.2.0")
            self.assertEqual(cm.exception.code, "not_newer")

    def test_only_the_last_two_web_versions_are_kept(self):
        with mock.patch.object(ua.version, "__version__", EXE):
            for v in ("0.2.0", "0.3.0", "0.4.0"):
                self.stage(v)
                ua.apply_web(self.folder, v)
        self.assertEqual(sorted(p.name for p in (self.folder / "web").iterdir()), ["0.3.0", "0.4.0"])

    def test_the_ready_offer_survives_pruning(self):
        self.stage("0.2.0")
        self.stage("0.3.0")
        with mock.patch.object(ua.version, "__version__", EXE):
            ua.apply_web(self.folder, "0.2.0", {("web", "0.3.0")})
        self.assertTrue((self.folder / "web" / "0.3.0").is_dir())

    def test_rollback_goes_to_the_previous_then_to_the_bundled_app_and_remembers_the_skip(self):
        self.stage("0.2.0")
        with mock.patch.object(ua.version, "__version__", EXE):
            ua.apply_web(self.folder, "0.2.0")
            self.stage("0.3.0")
            ua.apply_web(self.folder, "0.3.0")
            self.assertEqual(ua.rollback(self.folder), "0.2.0")
            self.assertEqual(ua.read_active(self.folder), {"web": "0.2.0", "previous": None, "skip": "0.3.0"})
            self.assertEqual(ua.rollback(self.folder), EXE)
            self.assertEqual(ua.web_dist(self.folder, self.bundled), self.bundled)
            with self.assertRaises(ua.ApplyError) as cm:
                ua.rollback(self.folder)
            self.assertEqual(cm.exception.code, "nothing_to_roll_back")

    def test_any_damage_falls_back_to_the_bundled_app(self):
        self.stage("0.2.0")
        with mock.patch.object(ua.version, "__version__", EXE):
            ua.apply_web(self.folder, "0.2.0")
            staged = self.folder / "web" / "0.2.0"
            (staged / "index.html").unlink()
            self.assertEqual(ua.web_dist(self.folder, self.bundled), self.bundled)
            self.assertEqual(ua.running_version(self.folder), EXE)
            (staged / "index.html").write_text("x")
            self.assertEqual(ua.web_dist(self.folder, self.bundled), staged)
            (staged / "staged.json").write_text("not json")
            self.assertEqual(ua.web_dist(self.folder, self.bundled), self.bundled)
            (staged / "staged.json").write_text(json.dumps({"kind": "web", "version": "0.9.9", "needsExe": "0.1.0"}))
            self.assertEqual(ua.web_dist(self.folder, self.bundled), self.bundled)

    def test_a_damaged_or_hostile_marker_is_ignored(self):
        self.folder.mkdir(parents=True)
        for text in ("", "not json", "[]", '{"web": "../../etc"}', '{"web": 5}', '{"web": "1.2"}'):
            (self.folder / "active.json").write_text(text)
            self.assertEqual(ua.web_dist(self.folder, self.bundled, EXE), self.bundled, text)

    def test_web_files_that_need_a_newer_exe_are_never_served(self):
        self.stage("0.2.0", need="0.1.5")
        self.folder.joinpath("active.json").write_text(json.dumps({"web": "0.2.0"}))
        self.assertEqual(ua.web_dist(self.folder, self.bundled, EXE), self.bundled)
        self.assertEqual(ua.web_dist(self.folder, self.bundled, "0.1.5"), self.folder / "web" / "0.2.0")

    def test_a_newer_exe_makes_an_old_web_update_obsolete(self):
        self.stage("0.2.0")
        self.folder.joinpath("active.json").write_text(json.dumps({"web": "0.2.0"}))
        self.assertEqual(ua.web_dist(self.folder, self.bundled, "0.2.0"), self.bundled)
        self.assertEqual(ua.web_dist(self.folder, self.bundled, "0.3.0"), self.bundled)

    def test_decide_uses_the_exe_for_needsexe_and_the_running_version_for_the_rest(self):
        fields = {"v": 1, "version": "0.3.0", "date": "2026-12-20", "minVersion": "0.1.0",
                  "web": {"file": "w.zip", "size": 5, "sha256": "ab" * 32, "needsExe": "0.1.5"},
                  "full": {"file": "f.zip", "size": 5, "sha256": "ab" * 32}, "schema": {"app": 4, "year": 3}, "notes_en": "", "notes_fil": ""}
        m = update_check.read(json.dumps(update_check.sign(SECRET, fields)), PUB)
        self.assertEqual(update_check.decide(m, "0.2.0", 4, 3, "0.1.2")["kind"], "full")   # exe too old for the web files
        self.assertEqual(update_check.decide(m, "0.2.0", 4, 3, "0.1.5")["kind"], "web")
        self.assertEqual(update_check.decide(m, "0.3.0", 4, 3, "0.1.5"), {"kind": "none"})


class Api(unittest.TestCase):
    def setUp(self):
        us.reset()
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "bundled").mkdir()
        (self.root / "bundled" / "index.html").write_text("<html>bundled</html>")
        self.app = create_app(make_config(self.root / "t.sqlite3", UPDATE_SYNC=True))
        self.c = signed_client(self.app)
        self.patches = [mock.patch.object(update_check, "UPDATE_PUBLIC_KEY_HEX", PUB.hex()), mock.patch.object(update_net, "configured", return_value=True),
                        mock.patch("backend.app.frontend_dist", return_value=self.root / "bundled"),
                        mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0))]
        for p in self.patches:
            p.start()
        self.data = web_zip("new")
        self.server = FakeServer(self.data)
        self.net = mock.patch.object(update_net, "open_download", self.server)
        self.net.start()

    def tearDown(self):
        us.reset()
        self.net.stop()
        for p in self.patches:
            p.stop()
        self.temp.cleanup()

    def offer(self, data=None, version="9.0.0", **over):
        data = data or self.data
        fields = {"v": 1, "version": version, "date": "2026-12-20", "minVersion": "0.1.0",
                  "web": {"file": f"web-{version}.zip", "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "needsExe": "0.1.0"},
                  "full": None, "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION}, "notes_en": "n", "notes_fil": "m"}
        fields.update(over)
        self.server.data = data
        with mock.patch.object(update_net, "fetch_text", return_value=json.dumps(update_check.sign(SECRET, fields))):
            return self.c.post("/api/update/check", json={}).json

    def page(self):
        return self.text("/")

    def text(self, url):
        r = self.c.get(url)
        try:
            return r.get_data(as_text=True)
        finally:
            r.close()

    def test_needs_a_session_and_this_pc(self):
        for url in ("/api/update/apply", "/api/update/rollback"):
            self.assertEqual(self.app.test_client().post(url).status_code, 401)
            self.assertEqual(self.c.post(url, environ_overrides={"REMOTE_ADDR": "192.168.1.20"}).status_code, 403)

    def test_not_ready_cannot_be_applied(self):
        self.assertEqual(self.c.post("/api/update/apply").json["code"], "not_ready")
        self.offer()
        r = self.c.post("/api/update/apply")
        self.assertEqual((r.status_code, r.json["code"]), (409, "not_ready"))
        self.assertIn("bundled", self.page())

    def test_the_whole_story_check_download_apply_serve_rollback(self):
        self.assertIn("bundled", self.page())
        self.offer()
        self.c.post("/api/update/download")
        self.assertEqual(self.c.get("/api/update/status").json["state"], "ready")
        self.assertIn("bundled", self.page())  # downloaded is not applied
        r = self.c.post("/api/update/apply")
        self.assertEqual((r.status_code, r.json["reload"]), (200, True))
        self.assertEqual((r.json["version"], r.json["state"], r.json["canRollback"], r.json["available"]), ("9.0.0", "current", True, None))
        self.assertIn("<html>new</html>", self.page())
        self.assertEqual(self.text("/sw.js"), "//sw")
        self.assertEqual(self.text("/some/deep/route"), "<html>new</html>")  # the app's own routes still get index.html
        r = self.c.post("/api/update/rollback")
        self.assertEqual((r.status_code, r.json["version"], r.json["canRollback"]), (200, __version__, False))
        self.assertIn("bundled", self.page())

    def test_a_rolled_back_release_is_not_offered_again_but_a_newer_one_is(self):
        self.offer()
        self.c.post("/api/update/download")
        self.c.post("/api/update/apply")
        self.c.post("/api/update/rollback")
        self.assertEqual(self.c.get("/api/update/status").json["state"], "current")
        self.assertEqual(self.offer()["state"], "current")
        st = self.offer(web_zip("newer"), version="9.1.0")
        self.assertEqual((st["state"], st["available"]["version"]), ("available", "9.1.0"))

    def test_the_check_after_an_apply_says_up_to_date(self):
        self.offer()
        self.c.post("/api/update/download")
        self.c.post("/api/update/apply")
        st = self.offer()
        self.assertEqual((st["result"], st["state"], st["version"]), ("current", "current", "9.0.0"))

    def test_rollback_with_nothing_applied(self):
        r = self.c.post("/api/update/rollback")
        self.assertEqual((r.status_code, r.json["code"]), (409, "nothing_to_roll_back"))

    def offer_full(self, version="9.0.0"):
        full = make_zip({"Katuwang.exe": b"MZ-new"})
        fields = {"v": 1, "version": version, "date": "2026-12-20", "minVersion": "0.1.0", "web": None,
                  "full": {"file": f"full-{version}.zip", "size": len(full), "sha256": hashlib.sha256(full).hexdigest()},
                  "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION}, "notes_en": "", "notes_fil": ""}
        self.server.data = full
        with mock.patch.object(update_net, "fetch_text", return_value=json.dumps(update_check.sign(SECRET, fields))):
            self.c.post("/api/update/check", json={})
        self.c.post("/api/update/download")
        self.assertEqual(self.c.get("/api/update/status").json["state"], "ready")

    def fake_exe(self):
        exe = self.root / "program" / "Katuwang.exe"
        exe.parent.mkdir()
        exe.write_bytes(b"MZ-old")
        return exe

    def test_a_full_update_needs_the_installed_exe(self):
        self.offer_full()
        r = self.c.post("/api/update/apply")  # running from source: nothing to replace
        self.assertEqual((r.status_code, r.json["code"]), (409, "not_installed"))
        self.assertIn("bundled", self.page())

    def test_a_full_update_backs_up_writes_the_script_launches_and_stops(self):
        self.offer_full()
        exe, launched, stopped = self.fake_exe(), [], []
        self.app.config.update(UPDATE_EXE=exe, UPDATE_LAUNCH=launched.append, UPDATE_STOP=lambda: stopped.append(1))
        r = self.c.post("/api/update/apply")
        self.assertEqual((r.status_code, r.json["restart"]), (200, True))
        self.assertEqual(len(launched), 1)
        text = launched[0].read_bytes().decode("ascii")
        self.assertTrue(launched[0].name == "apply_update.cmd" and "\r\n" in text)
        for must in (str(exe), "Katuwang.exe.old", 'set "VER=9.0.0"', "/api/health", "taskkill", "apply-result.txt"):
            self.assertIn(must, text)
        self.assertNotIn("@", text.replace("@echo", ""))  # every placeholder was filled
        backups = list((self.root / "backups").glob("before-update-9.0.0-*.zip"))
        self.assertEqual(len(backups), 1)
        self.assertGreater(backups[0].stat().st_size, 0)
        self.assertEqual(exe.read_bytes(), b"MZ-old")  # the app itself never touches the exe; the script does
        import time
        time.sleep(1.8)
        self.assertEqual(stopped, [1])

    def test_a_failed_backup_starts_nothing(self):
        self.offer_full()
        launched = []
        self.app.config.update(UPDATE_EXE=self.fake_exe(), UPDATE_LAUNCH=launched.append, UPDATE_STOP=lambda: launched.append("stop"))
        with mock.patch("backend.app.backup.make_backup_file", side_effect=OSError("disk full")):
            r = self.c.post("/api/update/apply")
        self.assertEqual((r.status_code, r.json["code"]), (409, "backup_failed"))
        self.assertEqual(launched, [])
        self.assertFalse((self.root / "updates" / "apply_update.cmd").exists())

    def test_a_folder_name_the_script_cannot_hold_is_refused(self):
        with self.assertRaises(update_full.FullError) as caught:
            update_full.script_text("C:/100%/Katuwang.exe", "C:/n.exe", "C:/u", 5000, 1, "9.0.0")
        self.assertEqual(caught.exception.code, "unsafe_path")

    def test_last_apply_reads_the_script_result(self):
        folder = self.root / "updates"
        folder.mkdir(exist_ok=True)
        self.assertIsNone(self.c.get("/api/update/status").json["lastApply"])
        for word in ("ok", "rolled_back", "not_applied"):
            (folder / "apply-result.txt").write_text(f"{word} 9.0.0\r\n")
            self.assertEqual(self.c.get("/api/update/status").json["lastApply"], {"result": word, "version": "9.0.0"})
        (folder / "apply-result.txt").write_text("hacked 9.0.0")
        self.assertIsNone(self.c.get("/api/update/status").json["lastApply"])

    def test_switched_off_applies_nothing(self):
        self.offer()
        self.c.post("/api/update/download")
        with mock.patch.dict("os.environ", {"KATUWANG_UPDATE": "off"}):
            self.assertEqual(self.c.post("/api/update/apply").status_code, 409)
        self.assertIn("bundled", self.page())

    def test_the_marker_does_not_survive_in_settings_or_backups(self):
        self.assertFalse(hasattr(ua, "ACTIVE") and ua.ACTIVE == "katuwang.sqlite3")
        self.offer()
        self.c.post("/api/update/download")
        self.c.post("/api/update/apply")
        self.assertTrue((self.root / "updates" / "active.json").is_file())


if __name__ == "__main__":
    unittest.main()
