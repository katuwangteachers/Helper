"""update S4: the daily/manual check with a fake server. Nothing here touches the internet."""
import io
import json
import os
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from backend.app import create_app, ed25519, update_check, update_net
from backend.app.appdb import APP_SCHEMA_VERSION
from backend.app.version import __version__
from backend.app.yearschema import YEAR_SCHEMA_VERSION

from .helpers import make_config, signed_client

SECRET = bytes(range(32))
PUB = ed25519.public_key(SECRET)
SHA = "ab" * 32


def manifest(**over):
    data = {"v": 1, "version": "9.0.0", "date": "2026-12-20", "minVersion": "0.1.0",
            "web": {"file": "w.zip", "size": 1234, "sha256": SHA, "needsExe": "0.1.0"},
            "full": {"file": "f.zip", "size": 9999, "sha256": SHA},
            "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION}, "notes_en": "Fixes.", "notes_fil": "Mga ayos."}
    data.update(over)
    return json.dumps(update_check.sign(SECRET, data))


class Check(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3"))
        self.c = signed_client(self.app)
        self.patches = [mock.patch.object(update_check, "UPDATE_PUBLIC_KEY_HEX", PUB.hex()), mock.patch.object(update_net, "configured", return_value=True)]
        for p in self.patches:
            p.start()
        self.fetch = mock.patch.object(update_net, "fetch_text", return_value=manifest())
        self.mock_fetch = self.fetch.start()

    def tearDown(self):
        self.fetch.stop()
        for p in self.patches:
            p.stop()
        self.temp.cleanup()

    def post(self, body=None):
        return self.c.post("/api/update/check", json=body or {})

    def test_needs_a_session(self):
        self.assertEqual(self.app.test_client().post("/api/update/check", json={}).status_code, 401)

    def test_check_now_finds_a_web_update_and_hides_the_file_details(self):
        r = self.post().json
        self.assertEqual((r["result"], r["state"]), ("available", "available"))
        self.assertEqual(r["available"], {"kind": "web", "version": "9.0.0", "date": "2026-12-20", "size": 1234, "notes_en": "Fixes.", "notes_fil": "Mga ayos.", "rollbackSafe": True})
        self.assertIsNotNone(r["lastChecked"])
        self.assertEqual(r["error"], "")
        text = json.dumps(r)
        self.assertNotIn(SHA, text)
        self.assertNotIn("w.zip", text)
        self.assertEqual(self.c.get("/api/update/status").json["available"]["version"], "9.0.0")

    def test_full_update_when_the_data_format_rises(self):
        self.mock_fetch.return_value = manifest(schema={"app": APP_SCHEMA_VERSION + 1, "year": YEAR_SCHEMA_VERSION})
        a = self.post().json["available"]
        self.assertEqual((a["kind"], a["size"], a["rollbackSafe"]), ("full", 9999, False))

    def test_same_or_older_release_is_current(self):
        self.mock_fetch.return_value = manifest(version=__version__)
        r = self.post().json
        self.assertEqual((r["result"], r["state"], r["available"]), ("current", "current", None))
        self.assertIsNotNone(r["lastChecked"])

    def test_an_old_available_is_cleared_when_the_release_is_pulled(self):
        self.post()
        self.mock_fetch.return_value = manifest(version=__version__)
        with mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
            self.assertEqual(self.post().json["available"], None)

    def test_a_kept_update_is_ignored_once_this_copy_has_reached_it(self):
        self.post()
        with mock.patch("backend.app.version.__version__", "9.0.0"):
            self.assertEqual(self.c.get("/api/update/status").json["state"], "current")

    def test_no_internet_is_silent_and_keeps_the_old_answer(self):
        self.post()
        before = self.c.get("/api/update/status").json
        self.mock_fetch.side_effect = OSError("offline")
        with mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
            r = self.post().json
        self.assertEqual(r["result"], "offline")
        for key in ("lastChecked", "available", "error", "state"):
            self.assertEqual(r[key], before[key], key)

    def test_every_kind_of_failure_is_offline_never_a_crash(self):
        for exc in (TimeoutError("slow"), urllib.error.URLError("dns"), ValueError("bad"), UnicodeDecodeError("utf-8", b"", 0, 1, "x"), RuntimeError("x")):
            self.mock_fetch.side_effect = exc
            with mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
                self.assertEqual(self.post().json["result"], "offline", repr(exc))

    def test_no_release_yet_is_just_current(self):
        self.mock_fetch.side_effect = update_net.NoRelease()
        self.assertEqual(self.post().json["result"], "current")

    def test_a_tampered_or_foreign_manifest_is_refused_and_not_offered(self):
        data = json.loads(manifest())
        data["notes_en"] = "Free money"
        self.mock_fetch.return_value = json.dumps(data)
        r = self.post().json
        self.assertEqual((r["result"], r["state"], r["available"], r["error"]), ("refused", "current", None, "bad_signature"))

    def test_refusal_clears_an_earlier_offer(self):
        self.post()
        self.mock_fetch.return_value = "not json"
        with mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
            r = self.post().json
        self.assertEqual((r["result"], r["available"], r["error"]), ("refused", None, "malformed"))

    def test_too_old_copy_is_told_to_get_the_full_download(self):
        self.mock_fetch.return_value = manifest(schema={"app": APP_SCHEMA_VERSION + 1, "year": 1}, full=None)
        r = self.post().json
        self.assertEqual((r["result"], r["error"], r["available"]), ("too_old", "too_old", None))

    def test_success_clears_an_earlier_error(self):
        self.mock_fetch.return_value = "garbage"
        self.post()
        self.mock_fetch.return_value = manifest()
        with mock.patch("backend.app.update_state.WAIT_AFTER", timedelta(0)):
            self.assertEqual(self.post().json["error"], "")

    def test_check_now_twice_quickly_asks_once(self):
        self.post()
        self.assertEqual(self.post().json["result"], "wait")
        self.assertEqual(self.mock_fetch.call_count, 1)

    def test_the_quiet_check_runs_first_time_then_waits_a_day(self):
        self.assertEqual(self.post({"auto": True}).json["result"], "available")
        self.assertEqual(self.post({"auto": True}).json["result"], "skipped")
        self.assertEqual(self.mock_fetch.call_count, 1)

    def test_the_quiet_check_comes_back_after_20_hours_and_6_after_a_failure(self):
        from backend.app import update_state
        from backend.app.appdb import get_app_db
        t0 = datetime(2026, 12, 5, 8, 0, tzinfo=timezone.utc)
        with self.app.app_context():
            db = get_app_db()
            self.assertEqual(update_state.run_check(db, True, now=t0), "available")
            self.assertEqual(update_state.run_check(db, True, now=t0 + timedelta(hours=19)), "skipped")
            self.assertEqual(update_state.run_check(db, True, now=t0 + timedelta(hours=21)), "available")
            self.mock_fetch.side_effect = OSError("offline")
            t1 = t0 + timedelta(hours=60)
            self.assertEqual(update_state.run_check(db, True, now=t1), "offline")
            self.assertEqual(update_state.run_check(db, True, now=t1 + timedelta(hours=5)), "skipped")
            self.assertEqual(update_state.run_check(db, True, now=t1 + timedelta(hours=7)), "offline")

    def test_the_quiet_check_respects_the_auto_switch_but_check_now_does_not(self):
        self.c.put("/api/update/settings", json={"auto": False})
        self.assertEqual(self.post({"auto": True}).json["result"], "skipped")
        self.assertEqual(self.mock_fetch.call_count, 0)
        self.assertEqual(self.post().json["result"], "available")

    def test_switched_off_asks_nobody(self):
        with mock.patch.dict(os.environ, {"KATUWANG_UPDATE": "off"}):
            self.assertEqual(self.post().json["result"], "off")
        self.assertEqual(self.mock_fetch.call_count, 0)

    def test_unconfigured_repository_asks_nobody(self):
        self.patches[1].stop()
        self.fetch.stop()
        with mock.patch.object(update_net, "fetch_text") as f:
            self.assertEqual(self.post().json["result"], "unconfigured")
            self.assertEqual(f.call_count, 0)
        self.fetch.start()
        self.patches[1].start()

    def test_the_new_keys_are_not_settings_and_not_in_backups(self):
        from backend.app.appdata import SETTING_KEYS
        from backend.app.backup import EXTRA_SETTINGS
        from backend.app.update_state import AVAILABLE_KEY, ERROR_KEY, TRIED_KEY
        for key in (TRIED_KEY, AVAILABLE_KEY, ERROR_KEY):
            self.assertNotIn(key, SETTING_KEYS)
            self.assertNotIn(key, EXTRA_SETTINGS)


class Net(unittest.TestCase):
    def test_default_address_is_https_github_and_needs_a_real_owner(self):
        self.assertTrue(update_net.manifest_url().startswith("https://github.com/"))
        self.assertTrue(update_net.manifest_url().endswith("/releases/latest/download/latest.json"))
        self.assertFalse(update_net.configured())
        with mock.patch.object(update_net, "RELEASES_REPO", "teacher/katuwang-releases"):
            self.assertTrue(update_net.configured())
        with mock.patch.object(update_net, "RELEASES_REPO", "bad"):
            self.assertFalse(update_net.configured())

    def test_only_https_github_hosts_are_allowed(self):
        ok = ("https://github.com/a/b", "https://objects.githubusercontent.com/x", "https://release-assets.githubusercontent.com/x")
        bad = ("http://github.com/a", "https://evil.com/github.com", "https://github.com.evil.com/x", "https://notgithub.com/x", "ftp://github.com/x", "file:///etc/passwd", "")
        for url in ok:
            self.assertTrue(update_net._host_ok(url), url)
        for url in bad:
            self.assertFalse(update_net._host_ok(url), url)
        with self.assertRaises(ValueError):
            update_net.fetch_text("https://evil.com/latest.json")

    def test_redirect_to_another_host_is_refused(self):
        h = update_net._SafeRedirect()
        req = mock.Mock()
        with self.assertRaises(urllib.error.URLError):
            h.redirect_request(req, None, 302, "Found", {}, "https://evil.com/x")
        with self.assertRaises(urllib.error.URLError):
            h.redirect_request(req, None, 302, "Found", {}, "http://github.com/x")

    def _opener(self, body=None, error=None):
        opener = mock.Mock()
        if error:
            opener.open.side_effect = error
        else:
            resp = mock.MagicMock()
            resp.__enter__.return_value.read = lambda n: body[:n]
            opener.open.return_value = resp
        return opener

    def test_fetch_sends_only_the_version_and_reads_the_text(self):
        opener = self._opener(b'{"a": 1}')
        with mock.patch("urllib.request.build_opener", return_value=opener):
            self.assertEqual(update_net.fetch_text("https://github.com/a/b/releases/latest/download/latest.json"), '{"a": 1}')
        req = opener.open.call_args[0][0]
        self.assertEqual(dict(req.header_items()), {"User-agent": f"Katuwang-update-check/{__version__}"})
        self.assertIsNone(req.data)
        self.assertEqual(opener.open.call_args[1]["timeout"], update_net.TIMEOUT_S)

    def test_404_is_no_release_other_errors_pass_through_and_big_answers_are_refused(self):
        err404 = urllib.error.HTTPError("u", 404, "nf", {}, io.BytesIO(b""))
        with mock.patch("urllib.request.build_opener", return_value=self._opener(error=err404)):
            with self.assertRaises(update_net.NoRelease):
                update_net.fetch_text("https://github.com/a/b")
        err500 = urllib.error.HTTPError("u", 500, "x", {}, io.BytesIO(b""))
        with mock.patch("urllib.request.build_opener", return_value=self._opener(error=err500)):
            with self.assertRaises(urllib.error.HTTPError):
                update_net.fetch_text("https://github.com/a/b")
        with mock.patch("urllib.request.build_opener", return_value=self._opener(b"x" * 50000)):
            with self.assertRaises(ValueError):
                update_net.fetch_text("https://github.com/a/b")


if __name__ == "__main__":
    unittest.main()
