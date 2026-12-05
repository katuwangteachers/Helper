"""update S9: loading an update from files (offline schools)."""
import io
import json
import unittest
from pathlib import Path
from unittest import mock

from backend.app import ed25519, update_apply, update_check
from backend.app.appdb import APP_SCHEMA_VERSION
from backend.app.yearschema import YEAR_SCHEMA_VERSION

from .test_update_apply import Api, PUB, SECRET, web_zip
from .test_update_stage import make_zip
import hashlib


def notice(zip_bytes, version="9.0.0", kind="web", name=None, **over):
    entry = {"file": name or f"{kind}-{version}.zip", "size": len(zip_bytes), "sha256": hashlib.sha256(zip_bytes).hexdigest()}
    fields = {"v": 1, "version": version, "date": "2026-12-20", "minVersion": "0.1.0", "web": None, "full": None,
              "schema": {"app": APP_SCHEMA_VERSION, "year": YEAR_SCHEMA_VERSION}, "notes_en": "n", "notes_fil": "m"}
    fields[kind] = {**entry, "needsExe": "0.1.0"} if kind == "web" else entry
    fields.update(over)
    return json.dumps(update_check.sign(SECRET, fields)).encode("ascii")


class Load(Api):
    def post(self, *pairs, **kw):
        data = {"files": [(io.BytesIO(body), name) for name, body in pairs]}
        return self.c.post("/api/update/load", data=data, content_type="multipart/form-data", **kw)

    def test_a_good_pair_becomes_ready_then_applies_like_a_download(self):
        z = web_zip("offline")
        r = self.post(("latest.json", notice(z)), ("web-9.0.0.zip", z))
        self.assertEqual((r.status_code, r.json["state"], r.json["progress"], r.json["available"]["version"]), (200, "ready", 100, "9.0.0"))
        self.assertIn("bundled", self.page())
        self.assertEqual(self.c.post("/api/update/apply").json["version"], "9.0.0")
        self.assertIn("<html>offline</html>", self.page())
        self.assertFalse((self.root / "updates" / "tmp" / "load").exists())

    def test_a_path_in_the_name_and_the_order_do_not_matter(self):
        z = web_zip("x")
        r = self.post(("USB/stick/web-9.0.0.zip", z), ("E:/latest.json", notice(z)))
        self.assertEqual((r.status_code, r.json["state"]), (200, "ready"))

    def test_a_full_update_loads_too(self):
        z = make_zip({"Katuwang.exe": b"MZ"})
        r = self.post(("latest.json", notice(z, kind="full")), ("full-9.0.0.zip", z))
        self.assertEqual((r.status_code, r.json["available"]["kind"], r.json["state"]), (200, "full", "ready"))

    def test_needs_a_session_this_pc_and_a_switch_that_is_on(self):
        self.assertEqual(self.app.test_client().post("/api/update/load").status_code, 401)
        self.assertEqual(self.post(("a.json", b"{}"), environ_overrides={"REMOTE_ADDR": "192.168.1.20"}).status_code, 403)
        with mock.patch.dict("os.environ", {"KATUWANG_UPDATE": "off"}):
            self.assertEqual(self.post(("a.json", b"{}")).json["code"], "off")

    def test_wrong_choices_are_explained(self):
        z = web_zip("x")
        self.assertEqual(self.c.post("/api/update/load", data={}, content_type="multipart/form-data").json["code"], "bad_files")
        self.assertEqual(self.post(("web-9.0.0.zip", z)).json["code"], "bad_files")  # no notice
        self.assertEqual(self.post(("a.json", notice(z)), ("b.json", notice(z))).json["code"], "bad_files")  # two notices
        r = self.post(("latest.json", notice(z)))
        self.assertEqual((r.status_code, r.json["code"]), (409, "missing_file"))
        self.assertIn("web-9.0.0.zip", r.json["error"])
        self.assertEqual(self.post(("latest.json", notice(z)), ("web-1.0.0.zip", z)).json["code"], "missing_file")

    def test_a_notice_that_was_changed_or_signed_by_someone_else_is_refused(self):
        z = web_zip("x")
        good = notice(z)
        self.assertEqual(self.post(("latest.json", good.replace(b"9.0.0", b"9.0.1")), ("web-9.0.0.zip", z)).json["code"], "refused")
        fields = json.loads(good)
        other = update_check.sign(bytes(range(7, 39)), {k: v for k, v in fields.items() if k != "sig"})
        self.assertEqual(self.post(("latest.json", json.dumps(other).encode()), ("web-9.0.0.zip", z)).json["code"], "refused")
        self.assertEqual(self.post(("latest.json", b"not json"), ("web-9.0.0.zip", z)).json["code"], "refused")
        self.assertEqual(self.c.get("/api/update/status").json["state"], "current")

    def test_a_zip_that_does_not_match_is_thrown_away(self):
        z = web_zip("x")
        bad = web_zip("y")
        r = self.post(("latest.json", notice(z)), ("web-9.0.0.zip", bad))
        self.assertEqual((r.status_code, r.json["code"]), (409, "bad_download"))
        same_size = bytearray(z)
        same_size[-5] ^= 1
        self.assertEqual(self.post(("latest.json", notice(z)), ("web-9.0.0.zip", bytes(same_size))).json["code"], "bad_download")
        self.assertFalse((self.root / "updates" / "web" / "9.0.0").exists())

    def test_a_zip_with_a_program_inside_a_web_update_is_refused(self):
        z = make_zip({"index.html": "x", "evil.exe": b"MZ"})
        self.assertEqual(self.post(("latest.json", notice(z)), ("web-9.0.0.zip", z)).json["code"], "bad_package")

    def test_an_old_or_same_version_says_up_to_date(self):
        z = web_zip("x")
        r = self.post(("latest.json", notice(z, version="0.1.2")), ("web-0.1.2.zip", z))
        self.assertEqual((r.status_code, r.json["code"]), (409, "current"))

    def test_a_rolled_back_release_can_be_loaded_by_hand(self):
        z = web_zip("x")
        self.post(("latest.json", notice(z)), ("web-9.0.0.zip", z))
        self.c.post("/api/update/apply")
        self.c.post("/api/update/rollback")
        self.assertEqual(update_apply.read_active(self.root / "updates")["skip"], "9.0.0")
        r = self.post(("latest.json", notice(z)), ("web-9.0.0.zip", z))
        self.assertEqual((r.status_code, r.json["state"]), (200, "ready"))

    def test_too_old_a_copy_without_a_full_file(self):
        z = web_zip("x")
        r = self.post(("latest.json", notice(z, minVersion="9.0.0")), ("web-9.0.0.zip", z))
        self.assertEqual((r.status_code, r.json["code"]), (409, "too_old"))


del Api  # the base class is not a test here
if __name__ == "__main__":
    unittest.main()
