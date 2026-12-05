"""update S2: GET /api/update/status and PUT /api/update/settings."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from backend.app import create_app
from backend.app.appdata import SETTING_KEYS
from backend.app.backup import EXTRA_SETTINGS
from backend.app.update_state import AUTO_KEY, CHECKED_KEY
from backend.app.version import __version__

from .helpers import make_config, signed_client


class UpdateApi(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name) / "t.sqlite3"
        self.app = create_app(make_config(self.db))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def test_needs_a_session(self):
        for method, url in (("GET", "/api/update/status"), ("PUT", "/api/update/settings")):
            r = self.app.test_client().open(url, method=method, json={"auto": False})
            self.assertEqual((r.status_code, r.json["code"]), (401, "sign_in_required"), url)

    def test_status_has_the_version_and_safe_defaults(self):
        st = self.c.get("/api/update/status").json
        self.assertEqual(st, {"version": __version__, "canRollback": False, "enabled": True, "auto": True, "lastChecked": None, "state": "current", "available": None, "progress": 0, "error": "", "lastApply": None})

    def test_switched_off_by_the_environment_or_the_config(self):
        with mock.patch.dict(os.environ, {"KATUWANG_UPDATE": "off"}):
            self.assertFalse(self.c.get("/api/update/status").json["enabled"])
        with mock.patch.dict(os.environ, {"KATUWANG_UPDATE": " OFF "}):
            self.assertFalse(self.c.get("/api/update/status").json["enabled"])
        with mock.patch.dict(os.environ, {"KATUWANG_UPDATE": "on"}):
            self.assertTrue(self.c.get("/api/update/status").json["enabled"])
        app = create_app(make_config(Path(self.temp.name) / "u.sqlite3", UPDATE_ENABLED=False))
        self.assertFalse(signed_client(app).get("/api/update/status").json["enabled"])

    def test_auto_check_can_be_turned_off_and_on_and_is_kept(self):
        r = self.c.put("/api/update/settings", json={"auto": False})
        self.assertEqual((r.status_code, r.json["auto"]), (200, False))
        self.assertFalse(self.c.get("/api/update/status").json["auto"])
        again = signed_client(create_app(make_config(self.db)))  # a new app on the same files: it was stored
        self.assertFalse(again.get("/api/update/status").json["auto"])
        self.assertTrue(again.put("/api/update/settings", json={"auto": True}).json["auto"])  # (signing in again ended the first session)

    def test_only_a_real_true_or_false_is_accepted(self):
        for body in ({}, {"auto": "no"}, {"auto": 0}, {"auto": None}, {"auto": [False]}):
            r = self.c.put("/api/update/settings", json=body)
            self.assertEqual((r.status_code, r.json["code"]), (400, "invalid"), body)
        self.assertTrue(self.c.get("/api/update/status").json["auto"])
        self.assertEqual(self.c.put("/api/update/settings", data="not json", content_type="text/plain").status_code, 400)

    def test_the_two_keys_are_outside_settings_and_backups(self):
        for key in (AUTO_KEY, CHECKED_KEY):
            self.assertNotIn(key, SETTING_KEYS + EXTRA_SETTINGS)  # so a restored backup cannot rewrite them
            r = self.c.put(f"/api/settings/{key}", json={"value": False})
            self.assertEqual(r.status_code, 400, key)  # and the ordinary settings route refuses them
