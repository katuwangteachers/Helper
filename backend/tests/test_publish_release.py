"""update S8: tools/publish_release.py makes a release the app accepts, end to end (build > read > download > stage > apply)."""
import hashlib
import json
import os
import sys
import tempfile
import unittest
import zipfile
from datetime import date
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import publish_release as pr  # noqa: E402

from backend.app import ed25519, update_apply, update_check, update_stage as us  # noqa: E402

from .test_update_stage import FakeServer  # noqa: E402

SECRET = bytes(range(1, 33))


class Publish(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.dist = self.root / "dist"
        (self.dist / "assets").mkdir(parents=True)
        (self.dist / "index.html").write_text("<html>new</html>")
        (self.dist / "sw.js").write_text("//sw")
        (self.dist / "assets" / "app.js").write_text("console.log(1)")
        self.exe = self.root / "Katuwang.exe"
        self.exe.write_bytes(b"MZ-new-exe")
        self.out = self.root / "release"

    def tearDown(self):
        self.temp.cleanup()

    def make(self, **over):
        args = dict(version="9.0.0", out_dir=self.out, secret=SECRET, dist=self.dist, exe=self.exe, notes_en="Fixes", notes_fil="Ayos", today=date(2026, 12, 20))
        args.update(over)
        return pr.build(**args)

    def test_the_app_accepts_what_the_script_wrote(self):
        manifest, paths = self.make()
        self.assertEqual([p.name for p in paths], ["web-9.0.0.zip", "full-9.0.0.zip", "latest.json"])
        got = update_check.read((self.out / "latest.json").read_text(), ed25519.public_key(SECRET))
        self.assertEqual((got["version"], got["date"], got["minVersion"], got["notes_fil"]), ("9.0.0", "2026-12-20", "0.1.0", "Ayos"))
        for kind in ("web", "full"):
            data = (self.out / got[kind]["file"]).read_bytes()
            self.assertEqual((got[kind]["size"], got[kind]["sha256"]), (len(data), hashlib.sha256(data).hexdigest()))
        self.assertEqual(got["web"]["needsExe"], pr.app_version.__version__)

    def test_a_wrong_key_or_a_changed_file_is_refused(self):
        self.make()
        text = (self.out / "latest.json").read_text()
        with self.assertRaises(update_check.UpdateError):
            update_check.read(text, ed25519.public_key(bytes(range(2, 34))))
        with self.assertRaises(update_check.UpdateError):
            update_check.read(text.replace('"9.0.0"', '"9.0.1"', 1), ed25519.public_key(SECRET))

    def test_the_zips_hold_the_right_things_and_are_always_the_same(self):
        self.make()
        with zipfile.ZipFile(self.out / "web-9.0.0.zip") as z:
            self.assertEqual(sorted(z.namelist()), ["assets/app.js", "index.html", "sw.js"])
        with zipfile.ZipFile(self.out / "full-9.0.0.zip") as z:
            self.assertEqual(z.namelist(), ["Katuwang.exe"])
        first = [hashlib.sha256((self.out / n).read_bytes()).hexdigest() for n in ("web-9.0.0.zip", "full-9.0.0.zip")]
        self.make()
        self.assertEqual(first, [hashlib.sha256((self.out / n).read_bytes()).hexdigest() for n in ("web-9.0.0.zip", "full-9.0.0.zip")])

    def test_web_only_and_full_only(self):
        manifest, paths = self.make(exe=None)
        self.assertEqual((manifest["full"], [p.name for p in paths]), (None, ["web-9.0.0.zip", "latest.json"]))
        manifest, paths = self.make(dist=None)
        self.assertEqual((manifest["web"], [p.name for p in paths]), (None, ["full-9.0.0.zip", "latest.json"]))
        with self.assertRaises(pr.ReleaseError):
            self.make(dist=None, exe=None)

    def test_it_refuses_bad_input(self):
        (self.dist / "Katuwang.exe").write_bytes(b"MZ")
        with self.assertRaises(pr.ReleaseError):
            self.make()  # a program file inside the web files
        (self.dist / "Katuwang.exe").unlink()
        (self.dist / "index.html").unlink()
        with self.assertRaises(pr.ReleaseError):
            self.make()
        (self.dist / "index.html").write_text("x")
        for bad in ("1.2", "v1.2.3", "1.2.3-test"):
            with self.assertRaises(pr.ReleaseError):
                self.make(version=bad)
        with self.assertRaises(pr.ReleaseError):
            self.make(exe=self.root / "other.exe")

    def test_key_checks(self):
        self.assertIn("placeholder", pr.key_problems(SECRET)[0])
        with mock.patch.object(update_check, "UPDATE_PUBLIC_KEY_HEX", "11" * 32):
            self.assertIn("refuse", pr.key_problems(SECRET)[0])
        with mock.patch.object(update_check, "UPDATE_PUBLIC_KEY_HEX", ed25519.public_key(SECRET).hex()):
            self.assertEqual(pr.key_problems(SECRET), [])

    def test_read_secret(self):
        key = self.root / "update.key"
        key.write_text(SECRET.hex() + "\n")
        self.assertEqual(pr.read_secret(key), SECRET)
        key.write_text("nonsense")
        with self.assertRaises(pr.ReleaseError):
            pr.read_secret(key)
        with self.assertRaises(pr.ReleaseError):
            pr.read_secret(self.root / "missing.key")

    def test_the_gh_command_tags_v_version_in_the_releases_repo(self):
        cmd = pr.gh_command("me/katuwang-releases", "9.0.0", [Path("a.zip"), Path("latest.json")], "Fixes")
        self.assertEqual(cmd[:4], ["gh", "release", "create", "v9.0.0"])
        self.assertIn("--latest", cmd)
        self.assertEqual(cmd[cmd.index("--repo") + 1], "me/katuwang-releases")

    def test_end_to_end_the_built_web_zip_is_staged_and_applied_by_the_real_code(self):
        manifest, _ = self.make(exe=None, needs_exe="0.1.0")
        got = update_check.read((self.out / "latest.json").read_text(), ed25519.public_key(SECRET))
        decision = update_check.decide(got, "0.1.2", got["schema"]["app"], got["schema"]["year"], "0.1.2")
        self.assertEqual(decision["kind"], "web")
        data = (self.out / "web-9.0.0.zip").read_bytes()
        folder = self.root / "updates"
        with mock.patch.object(us.update_net, "open_download", FakeServer(data)):
            us.run_download(folder, decision)
        self.assertTrue(us.is_ready(folder, decision))
        update_apply.apply_web(folder, "9.0.0")
        self.assertEqual(update_apply.running_version(folder, "0.1.2"), "9.0.0")
        self.assertEqual((update_apply.web_dist(folder, self.root / "bundled", "0.1.2") / "index.html").read_text(), "<html>new</html>")

    def test_end_to_end_the_built_full_zip_is_staged(self):
        self.make(dist=None)
        got = update_check.read((self.out / "latest.json").read_text(), ed25519.public_key(SECRET))
        decision = update_check.decide(got, "0.1.2", got["schema"]["app"], got["schema"]["year"], "0.1.2")
        self.assertEqual(decision["kind"], "full")
        with mock.patch.object(us.update_net, "open_download", FakeServer((self.out / "full-9.0.0.zip").read_bytes())):
            us.run_download(self.root / "updates", decision)
        self.assertEqual((us.staged_path(self.root / "updates", "full", "9.0.0") / "Katuwang.exe").read_bytes(), b"MZ-new-exe")

    def test_the_command_line_stops_on_the_placeholder_key_and_builds_with_force(self):
        key = self.root / "update.key"
        key.write_text(SECRET.hex())
        common = ["--key", str(key), "--dist", str(self.dist), "--exe", str(self.exe), "--out", str(self.out), "--version", "9.0.0"]
        with mock.patch("builtins.print"):
            self.assertEqual(pr.main(common), 1)
            self.assertFalse(self.out.exists())
            self.assertEqual(pr.main(common + ["--force"]), 0)
        self.assertTrue((self.out / "latest.json").is_file())


if __name__ == "__main__":
    unittest.main()
