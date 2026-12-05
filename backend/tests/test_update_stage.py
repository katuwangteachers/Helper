"""update S5: download, verify and stage an update. A fake server serves the zip; nothing touches the internet."""
import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from datetime import timedelta
from pathlib import Path
from unittest import mock

from backend.app import create_app, ed25519, update_check, update_net, update_stage as us
from backend.app.appdb import APP_SCHEMA_VERSION
from backend.app.yearschema import YEAR_SCHEMA_VERSION

from .helpers import make_config, signed_client

SECRET = bytes(range(32))
PUB = ed25519.public_key(SECRET)


def make_zip(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return buf.getvalue()


WEB = make_zip({"index.html": "<html>new</html>", "assets/app.js": "console.log(1)", "sw.js": "//sw", "NOTICES.txt": "n"})
FULL = make_zip({"Katuwang.exe": b"MZ" + b"\0" * 500, "README.txt": "r"})


def decision(data, kind="web", version="9.0.0", **over):
    d = {"kind": kind, "version": version, "file": {"file": f"{kind}-{version}.zip", "size": len(data), "sha256": hashlib.sha256(data).hexdigest()},
         "rollbackSafe": True, "notes_en": "n", "notes_fil": "m", "date": "2026-12-20"}
    d.update(over)
    return d


class FakeServer:
    """Serves `data`. `cut` = stop after that many bytes with an error (a dropped connection). `ranges` False = ignores Range (always 200)."""

    def __init__(self, data, cut=None, ranges=True, bad_range=False):
        self.data, self.cut, self.ranges, self.bad_range, self.calls = data, cut, ranges, bad_range, []

    def __call__(self, url, offset=0):
        self.calls.append((url, offset))
        outer = self
        use = offset if outer.ranges and offset else 0
        body = outer.data[use:]
        start = use + (1 if outer.bad_range else 0)
        pos = {"n": 0}

        class Resp:
            status = 206 if use else 200

            def read(self, n):
                if outer.cut is not None and pos["n"] >= outer.cut:
                    raise OSError("connection dropped")
                end = pos["n"] + n if outer.cut is None else min(pos["n"] + n, outer.cut)
                chunk = body[pos["n"]:end]
                pos["n"] = end
                return chunk

            def __enter__(self):
                return self

            def __exit__(self, *a):
                pass

        r = Resp()
        r.start = start
        return r


class Stage(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name) / "updates"

    def tearDown(self):
        self.temp.cleanup()

    def run_it(self, data, server=None, **over):
        server = server or FakeServer(data)
        with mock.patch.object(update_net, "open_download", server):
            return us.run_download(self.folder, decision(data, **over)), server

    def fails(self, data, code, server=None, **over):
        with self.assertRaises(us.StageError) as cm:
            self.run_it(data, server, **over)
        self.assertEqual(cm.exception.code, code)

    def test_good_web_update_is_staged_and_marked(self):
        final, server = self.run_it(WEB)
        self.assertEqual(final, self.folder / "web" / "9.0.0")
        self.assertEqual((final / "index.html").read_text(), "<html>new</html>")
        self.assertEqual((final / "assets" / "app.js").read_text(), "console.log(1)")
        info = json.loads((final / "staged.json").read_text())
        self.assertEqual((info["kind"], info["version"], info["sha256"]), ("web", "9.0.0", hashlib.sha256(WEB).hexdigest()))
        self.assertTrue(us.is_ready(self.folder, decision(WEB)))
        self.assertEqual(server.calls, [("https://github.com/OWNER/katuwang-releases/releases/download/v9.0.0/web-9.0.0.zip", 0)])
        self.assertEqual(list((self.folder / "tmp").glob("*")), [])
        self.assertEqual(list(self.folder.glob("web/*.tmp")), [])

    def test_good_full_update_needs_the_exe(self):
        final, _ = self.run_it(FULL, kind="full")
        self.assertTrue((final / "Katuwang.exe").is_file())
        self.assertTrue(us.is_ready(self.folder, decision(FULL, kind="full")))

    def test_progress_runs_up_to_the_size(self):
        seen = []
        with mock.patch.object(update_net, "open_download", FakeServer(WEB)):
            us.run_download(self.folder, decision(WEB), seen.append)
        self.assertEqual(seen[-1], len(WEB))
        self.assertEqual(seen, sorted(seen))

    def test_already_staged_makes_no_request(self):
        self.run_it(WEB)
        server = FakeServer(WEB)
        with mock.patch.object(update_net, "open_download", server):
            us.run_download(self.folder, decision(WEB))
        self.assertEqual(server.calls, [])

    def test_wrong_hash_is_deleted_and_refused(self):
        bad = decision(WEB)
        bad["file"]["sha256"] = "cd" * 32
        with mock.patch.object(update_net, "open_download", FakeServer(WEB)):
            with self.assertRaises(us.StageError) as cm:
                us.run_download(self.folder, bad)
        self.assertEqual(cm.exception.code, "bad_download")
        self.assertEqual(list((self.folder / "tmp").glob("*")), [])
        self.assertFalse((self.folder / "web" / "9.0.0").exists())

    def test_server_sends_more_than_the_size_is_refused(self):
        d = decision(WEB)
        d["file"]["size"] = len(WEB) - 10
        with mock.patch.object(update_net, "open_download", FakeServer(WEB)):
            with self.assertRaises(us.StageError) as cm:
                us.run_download(self.folder, d)
        self.assertEqual(cm.exception.code, "bad_download")
        self.assertEqual(list((self.folder / "tmp").glob("*")), [])

    def test_dropped_connection_keeps_the_part_and_the_next_try_resumes(self):
        self.fails(WEB, "download_failed", FakeServer(WEB, cut=40))
        part = self.folder / "tmp" / "web-9.0.0.zip.part"
        self.assertEqual(part.stat().st_size, 40)
        final, server = self.run_it(WEB)
        self.assertEqual(server.calls[0][1], 40)
        self.assertTrue(us.is_ready(self.folder, decision(WEB)))

    def test_server_that_ignores_range_restarts_cleanly(self):
        self.fails(WEB, "download_failed", FakeServer(WEB, cut=40))
        self.run_it(WEB, FakeServer(WEB, ranges=False))
        self.assertTrue(us.is_ready(self.folder, decision(WEB)))

    def test_server_that_answers_the_wrong_place_is_not_trusted(self):
        self.fails(WEB, "download_failed", FakeServer(WEB, cut=40))
        self.fails(WEB, "download_failed", FakeServer(WEB, bad_range=True))
        self.assertFalse(us.is_ready(self.folder, decision(WEB)))

    def test_a_part_that_is_too_long_is_thrown_away(self):
        (self.folder / "tmp").mkdir(parents=True)
        (self.folder / "tmp" / "web-9.0.0.zip.part").write_bytes(b"x" * (len(WEB) + 5))
        final, server = self.run_it(WEB)
        self.assertEqual(server.calls[0][1], 0)
        self.assertTrue(us.is_ready(self.folder, decision(WEB)))

    def test_not_enough_disk_space(self):
        with mock.patch("shutil.disk_usage", return_value=mock.Mock(free=1000)):
            self.fails(WEB, "no_space")

    def test_a_web_package_without_index_or_with_program_files_is_refused(self):
        self.fails(make_zip({"other.html": "x"}), "bad_package")
        self.fails(make_zip({"index.html": "x", "evil.exe": "MZ"}), "bad_package")
        self.fails(make_zip({"index.html": "x", "sub/run.CMD": "x"}), "bad_package")

    def test_a_full_package_without_the_exe_is_refused(self):
        self.fails(make_zip({"index.html": "x"}), "bad_package", kind="full")

    def test_unsafe_zip_paths_are_refused(self):
        for name in ("../evil.txt", "/abs.txt", "a/../../b.txt", "C:/x.txt", "a\\b.txt"):
            self.fails(make_zip({"index.html": "x", name: "x"}), "bad_package")
        self.assertFalse((Path(self.temp.name) / "evil.txt").exists())

    def test_symlink_and_duplicate_entries_are_refused(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("index.html", "x")
            info = zipfile.ZipInfo("link")
            info.external_attr = 0o120777 << 16
            z.writestr(info, "/etc/passwd")
        self.fails(buf.getvalue(), "bad_package")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("index.html", "x")
            z.writestr("INDEX.html", "y")
        self.fails(buf.getvalue(), "bad_package")

    def test_not_a_zip_and_too_many_entries_and_too_big(self):
        self.fails(b"this is not a zip file at all", "bad_package")
        with mock.patch.object(us, "MAX_ENTRIES", 2):
            self.fails(WEB, "bad_package")
        with mock.patch.object(us, "MAX_UNPACKED", 10):
            self.fails(WEB, "bad_package")

    def test_a_bad_package_leaves_nothing_behind_and_is_fetched_fresh_next_time(self):
        self.fails(make_zip({"other.html": "x"}), "bad_package")
        self.assertEqual(list(self.folder.glob("*/*.tmp")), [])
        self.assertEqual(list((self.folder / "tmp").glob("*")), [])
        self.assertFalse((self.folder / "web" / "9.0.0").exists())

    def test_a_leftover_half_unpacked_folder_is_cleaned_at_the_next_try(self):
        stale = self.folder / "web" / "9.0.0.tmp"
        stale.mkdir(parents=True)
        (stale / "junk").write_text("x")
        self.run_it(WEB)
        self.assertFalse(stale.exists())

    def test_is_ready_needs_the_same_hash(self):
        self.run_it(WEB)
        other = decision(WEB)
        other["file"]["sha256"] = "ee" * 32
        self.assertFalse(us.is_ready(self.folder, other))
        self.assertFalse(us.is_ready(self.folder, decision(WEB, version="9.0.1")))
        self.assertFalse(us.is_ready(self.folder, {}))


class Api(unittest.TestCase):
    def setUp(self):
        us.reset()
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3", UPDATE_SYNC=True))
        self.c = signed_client(self.app)
        self.patches = [mock.patch.object(update_check, "UPDATE_PUBLIC_KEY_HEX", PUB.hex()), mock.patch.object(update_net, "configured", return_value=True)]
        for p in self.patches:
            p.start()
        self.server = FakeServer(WEB)
        self.net = mock.patch.object(update_net, "open_download", self.server)
        self.net.start()

    def tearDown(self):
        us.reset()
        self.net.stop()
        for p in self.patches:
            p.stop()
        self.temp.cleanup()

    def offer(self, data=WEB, **over):
        fields = {"v": 1, "version": "9.0.0", "date": "2026-12-20", "minVersion": "0.1.0",
                  "web": {"file": "web-9.0.0.zip", "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "needsExe": "0.1.0"},
                  "full": None, "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION}, "notes_en": "n", "notes_fil": "m"}
        fields.update(over)
        with mock.patch.object(update_net, "fetch_text", return_value=json.dumps(update_check.sign(SECRET, fields))), \
                mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
            return self.c.post("/api/update/check", json={}).json

    def test_needs_a_session_and_the_pc_itself(self):
        self.assertEqual(self.app.test_client().post("/api/update/download").status_code, 401)
        self.offer()
        r = self.c.post("/api/update/download", environ_overrides={"REMOTE_ADDR": "192.168.1.20"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.server.calls, [])

    def test_nothing_to_download(self):
        r = self.c.post("/api/update/download")
        self.assertEqual((r.status_code, r.json["code"]), (409, "nothing_to_download"))

    def test_switched_off_downloads_nothing(self):
        self.offer()
        with mock.patch.dict("os.environ", {"KATUWANG_UPDATE": "off"}):
            self.assertEqual(self.c.post("/api/update/download").status_code, 409)
        self.assertEqual(self.server.calls, [])

    def test_download_then_ready(self):
        self.assertEqual(self.offer()["state"], "available")
        r = self.c.post("/api/update/download")
        self.assertEqual(r.status_code, 202)
        st = self.c.get("/api/update/status").json
        self.assertEqual((st["state"], st["progress"], st["error"]), ("ready", 100, ""))
        self.assertTrue((Path(self.temp.name) / "updates" / "web" / "9.0.0" / "index.html").is_file())
        self.assertNotIn("sha256", json.dumps(st))

    def test_ready_again_makes_no_second_download(self):
        self.offer()
        self.c.post("/api/update/download")
        self.c.post("/api/update/download")
        self.assertEqual(len(self.server.calls), 1)

    def test_a_broken_file_shows_an_error_and_a_retry_works(self):
        data = make_zip({"index.html": "other"})
        self.offer(data)
        self.c.post("/api/update/download")  # server still serves WEB: size differs from the offer -> bad download
        st = self.c.get("/api/update/status").json
        self.assertEqual((st["state"], st["error"]), ("error", "bad_download"))
        self.server.data = data
        self.c.post("/api/update/download")
        st = self.c.get("/api/update/status").json
        self.assertEqual((st["state"], st["error"]), ("ready", ""))

    def test_a_dropped_connection_then_resume(self):
        self.offer()
        self.server.cut = 30
        self.c.post("/api/update/download")
        st = self.c.get("/api/update/status").json
        self.assertEqual((st["state"], st["error"]), ("error", "download_failed"))
        self.server.cut = None
        self.c.post("/api/update/download")
        self.assertEqual(self.c.get("/api/update/status").json["state"], "ready")
        self.assertEqual(self.server.calls[-1][1], 30)

    def test_progress_while_downloading(self):
        self.offer()
        us._set(version="9.0.0", state="downloading", done=100, total=200)
        st = self.c.get("/api/update/status").json
        self.assertEqual((st["state"], st["progress"]), ("downloading", 50))

    def test_a_second_download_while_one_runs_does_not_start_another(self):
        self.offer()
        us._set(version="9.0.0", state="downloading", done=1, total=10)
        self.c.post("/api/update/download")
        self.assertEqual(self.server.calls, [])

    def test_an_error_for_an_older_offer_is_not_shown_for_a_newer_one(self):
        us._set(version="8.0.0", state="error", error="bad_download")
        st = self.offer()
        self.assertEqual((st["state"], st["error"]), ("available", ""))

    def test_a_newer_release_replaces_a_staged_older_one_in_the_status(self):
        self.offer()
        self.c.post("/api/update/download")
        data = make_zip({"index.html": "newer"})
        st = self.offer(data, version="9.1.0", web={"file": "web-9.1.0.zip", "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "needsExe": "0.1.0"})
        self.assertEqual((st["state"], st["available"]["version"]), ("available", "9.1.0"))

    def test_erase_only_deletes_named_files_so_the_updates_folder_is_safe(self):
        import sys
        erase = sys.modules["backend.app.erase"]
        self.assertFalse(any("updates".endswith(x) for x in erase.BACKUP_SUFFIXES))


if __name__ == "__main__":
    unittest.main()
