"""devlock S7: the signed revocation list. Run from the project root: python -m unittest tools.keygen.test_revocation"""
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_core as core  # noqa: E402

rev = core.revocation
OLD = "KTM-0A1B2-C3D4E-F5061-72839"
NEW = "KTM-AAAAA-BBBBB-CCCCC-DDDDD"
START = date(2026, 12, 5)


class Revocation(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()
        self.pub = bytes.fromhex(self.s.public_hex())
        self.s.issue("Maria Santos", "yearly", START, core.Store.end_for("yearly", START), paid=True, devices=[OLD])

    def test_no_moves_gives_a_signed_empty_list(self):
        path, n = self.s.make_revocation(date(2026, 12, 6))
        self.assertEqual(n, 0)
        self.assertEqual(rev.read(path.read_text(encoding="utf-8"), self.pub), {"updated": "2026-12-06", "entries": []})

    def test_a_move_lists_the_old_code_on_the_old_computer(self):
        self.s.transfer("k001", NEW, date(2026, 12, 20))
        path, n = self.s.make_revocation(date(2026, 12, 21))
        got = rev.read(path.read_text(encoding="utf-8"), self.pub)
        self.assertEqual(n, 1)
        self.assertEqual(got["entries"], [{"id": "k001", "dev": OLD}])
        self.assertTrue(rev.is_revoked(got, "k001", OLD))
        self.assertTrue(rev.is_revoked(got, "k001", "ktm-0a1b2-c3d4e-f5061-72839"))  # typing rules of the Machine ID
        self.assertFalse(rev.is_revoked(got, "k001", NEW))  # the new code and computer stay free
        self.assertFalse(rev.is_revoked(got, "k002", OLD))

    def test_a_changed_entry_or_date_fails_the_signature(self):
        self.s.transfer("k001", NEW, date(2026, 12, 20))
        doc = json.loads(self.s.make_revocation(date(2026, 12, 21))[0].read_text(encoding="utf-8"))
        for change in ({"updated": "2027-01-01"}, {"entries": []}, {"entries": [{"id": "k009", "dev": OLD}]}):
            with self.assertRaises(rev.RevocationError) as cm:
                rev.read(json.dumps({**doc, **change}), self.pub)
            self.assertEqual(cm.exception.code, "bad_signature")

    def test_another_key_or_junk_is_refused(self):
        text = self.s.make_revocation()[0].read_text(encoding="utf-8")
        other = core.Store(tempfile.mkdtemp()); other.make_key()
        with self.assertRaises(rev.RevocationError) as cm:
            rev.read(text, bytes.fromhex(other.public_hex()))
        self.assertEqual(cm.exception.code, "bad_signature")
        for junk in ("", "nope", "[]", json.dumps({"v": 2, "updated": "x", "sig": "x", "entries": []}), json.dumps({"v": 1, "updated": "2026-12-06", "entries": [], "sig": "!!"})):
            with self.assertRaises(rev.RevocationError):
                rev.read(junk, self.pub)

    def test_bad_entries_are_refused(self):
        for bad in ("x", [1], [{"id": "k1"}], [{"id": "k 1", "dev": OLD}], [{"id": "k1", "dev": "KTM-nope"}]):
            with self.assertRaises(rev.RevocationError):
                rev.clean_entries(bad)

    def test_published_entries_stay_when_the_client_line_is_erased(self):
        self.s.transfer("k001", NEW, date(2026, 12, 20))
        self.s.make_revocation(date(2026, 12, 21))
        self.s.erase_client("k001", date(2026, 12, 22))
        path, n = self.s.make_revocation(date(2026, 12, 23))
        self.assertEqual(n, 1)
        self.assertTrue(rev.is_revoked(rev.read(path.read_text(encoding="utf-8"), self.pub), "k001", OLD))

    def test_making_the_list_twice_gives_no_repeats(self):
        self.s.transfer("k001", NEW, date(2026, 12, 20))
        self.s.make_revocation(); path, n = self.s.make_revocation()
        self.assertEqual(n, 1)


if __name__ == "__main__":
    unittest.main()
