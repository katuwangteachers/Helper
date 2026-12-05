"""update S3: the update manifest is read and checked offline. Own key pairs are made here; the app's real update key is a placeholder."""
import json
import tempfile
import unittest
from pathlib import Path

from backend.app import ed25519, update_check as uc

SECRET = bytes(range(32))
OTHER = bytes(range(1, 33))
PUB = ed25519.public_key(SECRET)
SHA = "ab" * 32


def fields(**over):
    data = {"v": 1, "version": "0.2.0", "date": "2026-12-20", "minVersion": "0.1.0",
            "web": {"file": "katuwang-web-0.2.0.zip", "size": 1000, "sha256": SHA, "needsExe": "0.1.0"},
            "full": {"file": "katuwang-full-0.2.0.zip", "size": 9000, "sha256": SHA},
            "schema": {"app": 4, "year": 3}, "notes_en": "Fixes.", "notes_fil": "Mga ayos."}
    data.update(over)
    return data


def manifest(secret=SECRET, **over):
    return json.dumps(uc.sign(secret, fields(**over)))


def read(text, key=PUB):
    return uc.read(text, key)


class Read(unittest.TestCase):
    def test_good_manifest(self):
        m = read(manifest())
        self.assertEqual((m["version"], m["minVersion"], m["schema"]), ("0.2.0", "0.1.0", {"app": 4, "year": 3}))
        self.assertEqual(m["web"]["needsExe"], "0.1.0")
        self.assertNotIn("sig", m)

    def test_bytes_are_fine_too(self):
        self.assertEqual(read(manifest().encode())["version"], "0.2.0")

    def test_key_order_and_spaces_do_not_matter(self):
        data = json.loads(manifest())
        text = json.dumps(dict(reversed(list(data.items()))), indent=3)
        self.assertEqual(read(text)["version"], "0.2.0")

    def test_tampered_field_is_refused(self):
        for key, value in (("version", "9.9.9"), ("notes_en", "Free money"), ("schema", {"app": 1, "year": 1})):
            data = json.loads(manifest())
            data[key] = value
            with self.assertRaises(uc.UpdateError) as cm:
                read(json.dumps(data))
            self.assertEqual(cm.exception.code, "bad_signature", key)

    def test_tampered_file_hash_or_name_is_refused(self):
        data = json.loads(manifest())
        data["full"]["sha256"] = "cd" * 32
        with self.assertRaises(uc.UpdateError) as cm:
            read(json.dumps(data))
        self.assertEqual(cm.exception.code, "bad_signature")

    def test_wrong_key_is_refused(self):
        with self.assertRaises(uc.UpdateError) as cm:
            read(manifest(secret=OTHER))
        self.assertEqual(cm.exception.code, "bad_signature")

    def test_placeholder_key_refuses_everything(self):
        self.assertEqual(uc.UPDATE_PUBLIC_KEY_HEX, "00" * 32)
        with self.assertRaises(uc.UpdateError) as cm:
            uc.read(manifest())
        self.assertEqual(cm.exception.code, "bad_signature")

    def test_missing_or_bad_signature_text(self):
        data = json.loads(manifest())
        for sig in (None, "", "short", "!!!!", 5):
            copy = dict(data)
            if sig is None:
                copy.pop("sig")
            else:
                copy["sig"] = sig
            with self.assertRaises(uc.UpdateError) as cm:
                read(json.dumps(copy))
            self.assertEqual(cm.exception.code, "malformed", repr(sig))

    def test_not_json_or_not_an_object(self):
        for text in ("", "hello", "[]", "123", "null", b"\xff\xfe", "x" * 30000):
            with self.assertRaises(uc.UpdateError) as cm:
                read(text)
            self.assertEqual(cm.exception.code, "malformed", repr(text)[:20])

    def test_signed_but_bad_fields(self):
        bad = [
            {"v": 2}, {"v": None}, {"version": "1.4"}, {"version": "1.4.0-beta"}, {"version": "01.2.3"}, {"minVersion": "0.3.0"},
            {"date": "2026-13-40"}, {"date": "20/12/2026"},
            {"web": None, "full": None},
            {"web": {"file": "../evil.zip", "size": 1, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a/b.zip", "size": 1, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a.exe", "size": 1, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a.zip", "size": 0, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a.zip", "size": True, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a.zip", "size": 10 ** 12, "sha256": SHA, "needsExe": "0.1.0"}},
            {"web": {"file": "a.zip", "size": 1, "sha256": "AB" * 32, "needsExe": "0.1.0"}},
            {"web": {"file": "a.zip", "size": 1, "sha256": SHA}},
            {"full": {"file": "a.zip", "size": 1, "sha256": "abc"}},
            {"schema": None}, {"schema": {"app": 4}}, {"schema": {"app": "4", "year": 3}}, {"schema": {"app": -1, "year": 3}},
            {"notes_en": 5}, {"notes_en": "x" * 5000},
        ]
        for over in bad:
            with self.assertRaises(uc.UpdateError, msg=str(over)[:60]) as cm:
                read(manifest(**over))
            self.assertEqual(cm.exception.code, "bad_fields", str(over)[:60])

    def test_web_only_and_full_only_releases_are_fine(self):
        self.assertIsNone(read(manifest(full=None))["full"])
        self.assertIsNone(read(manifest(web=None))["web"])

    def test_notes_are_optional(self):
        data = fields()
        del data["notes_en"], data["notes_fil"]
        m = read(json.dumps(uc.sign(SECRET, data)))
        self.assertEqual((m["notes_en"], m["notes_fil"]), ("", ""))


class Decide(unittest.TestCase):
    def go(self, current="0.1.2", app=4, year=3, **over):
        return uc.decide(read(manifest(**over)), current, app, year)

    def test_same_or_older_release_means_nothing_to_do(self):
        self.assertEqual(self.go(current="0.2.0"), {"kind": "none"})
        self.assertEqual(self.go(current="0.10.0"), {"kind": "none"})

    def test_web_update_when_it_is_enough(self):
        d = self.go()
        self.assertEqual((d["kind"], d["version"], d["file"]["file"], d["rollbackSafe"]), ("web", "0.2.0", "katuwang-web-0.2.0.zip", True))
        self.assertEqual((d["notes_en"], d["notes_fil"], d["date"]), ("Fixes.", "Mga ayos.", "2026-12-20"))

    def test_full_update_when_the_exe_is_too_old_for_the_web_files(self):
        d = self.go(web={"file": "w.zip", "size": 5, "sha256": SHA, "needsExe": "0.1.5"})
        self.assertEqual((d["kind"], d["file"]["file"]), ("full", "katuwang-full-0.2.0.zip"))

    def test_full_update_when_the_data_format_changes_and_it_cannot_roll_back(self):
        d = self.go(schema={"app": 5, "year": 3})
        self.assertEqual((d["kind"], d["rollbackSafe"]), ("full", False))
        d = self.go(schema={"app": 4, "year": 4})
        self.assertEqual((d["kind"], d["rollbackSafe"]), ("full", False))

    def test_lower_schema_in_release_is_not_a_change(self):
        self.assertEqual(self.go(schema={"app": 3, "year": 2})["kind"], "web")

    def test_schema_change_without_a_full_file_is_refused(self):
        with self.assertRaises(uc.UpdateError) as cm:
            self.go(schema={"app": 5, "year": 3}, full=None)
        self.assertEqual(cm.exception.code, "too_old")

    def test_older_than_minversion_needs_the_full_file(self):
        self.assertEqual(self.go(current="0.1.2", minVersion="0.1.5")["kind"], "full")
        with self.assertRaises(uc.UpdateError) as cm:
            self.go(current="0.1.2", minVersion="0.1.5", full=None)
        self.assertEqual(cm.exception.code, "too_old")

    def test_full_only_release(self):
        self.assertEqual(self.go(web=None)["kind"], "full")

    def test_versions_compare_as_numbers_not_text(self):
        self.assertEqual(self.go(current="0.9.9", version="0.10.0", minVersion="0.1.0")["version"], "0.10.0")
        self.assertEqual(self.go(current="0.10.0", version="0.9.0", minVersion="0.1.0"), {"kind": "none"})


class Version(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(uc.parse_version("1.4.0"), (1, 4, 0))
        for bad in ("1.4", "v1.4.0", "1.4.0.1", "1.x.0", "", None, 5, "1.4.0\n", "-1.0.0"):
            with self.assertRaises(ValueError, msg=repr(bad)):
                uc.parse_version(bad)

    def test_the_running_version_is_a_valid_version(self):
        from backend.app.version import __version__
        uc.parse_version(__version__)


class KeyTool(unittest.TestCase):
    def test_makes_a_working_pair_and_never_overwrites(self):
        import sys
        root = Path(__file__).resolve().parents[2]
        sys.path.insert(0, str(root / "tools"))
        import update_keys
        folder = Path(tempfile.mkdtemp())
        secret, pub = update_keys.make_pair(folder)
        self.assertEqual(bytes.fromhex((folder / "update.key").read_text().strip()), secret)
        text = json.dumps(uc.sign(secret, fields()))
        self.assertEqual(uc.read(text, pub)["version"], "0.2.0")
        with self.assertRaises(SystemExit):
            update_keys.make_pair(folder)


if __name__ == "__main__":
    unittest.main()
