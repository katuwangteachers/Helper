"""comply C13: consent and erasure columns of the client sheet. Run:  python -m unittest tools.keygen.test_client_privacy"""
import csv
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_core as core  # noqa: E402


class ClientPrivacy(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()

    def sell(self, name="Maria Santos", start=date(2026, 12, 5), promo_ok=False, contact="0917 000 0000"):
        _, fname = self.s.issue(name, "yearly", start, core.Store.end_for("yearly", start), contact=contact, paid=True, promo_ok=promo_ok, note="friend of Ana")
        return self.s.clients()[-1], fname

    def test_new_columns_at_the_end_and_filled(self):
        self.assertEqual(core.COLUMNS[-11:-4], ["promo_ok_date", "testimonial_ok", "erase_requested", "erased_on", "keep_until", "pay_ref", "receipt"])
        r, _ = self.sell(promo_ok=True)
        self.assertEqual((r["promo_ok"], r["promo_ok_date"], r["testimonial_ok"], r["keep_until"]), ("Y", "2026-12-05", "N", r["expires"]))
        r2, _ = self.sell("Jose", promo_ok=False)
        self.assertEqual(r2["promo_ok_date"], "")

    def test_promo_yes_keeps_the_day_and_no_clears_it(self):
        r, _ = self.sell()
        row = self.s.set_promo_ok(r["key_id"], True, date(2026, 12, 9))
        self.assertEqual((row["promo_ok"], row["promo_ok_date"]), ("Y", "2026-12-09"))
        self.assertEqual([x["key_id"] for x in self.s.promo_list()], [r["key_id"]])
        row = self.s.set_promo_ok(r["key_id"], False)
        self.assertEqual((row["promo_ok"], row["promo_ok_date"]), ("N", ""))
        self.assertEqual(self.s.promo_list(), [])

    def test_erase_clears_personal_data_keeps_sales_figures_and_deletes_the_code_file(self):
        r, fname = self.sell(promo_ok=True)
        self.s.set_testimonial_ok(r["key_id"], True)
        self.assertTrue((self.s.licenses / fname).is_file())
        row = self.s.erase_client(r["key_id"], date(2027, 1, 2))
        self.assertEqual((row["name"], row["contact"], row["note"], row["file"]), (core.ERASED_NAME, "", "", ""))
        self.assertEqual((row["promo_ok"], row["testimonial_ok"], row["erased_on"], row["erase_requested"]), ("N", "N", "2027-01-02", "2027-01-02"))
        self.assertEqual((row["plan"], row["price"], row["paid"], row["expires"], row["key_id"]), ("yearly", r["price"], "Y", r["expires"], r["key_id"]))
        self.assertFalse((self.s.licenses / fname).exists())
        self.assertEqual(self.s.code_of(row), "")
        self.assertEqual(self.s.promo_list(), [])
        with self.assertRaises(ValueError):
            self.s.erase_client(r["key_id"])
        with self.assertRaises(ValueError):
            self.s.erase_client("k999")

    def test_erase_keeps_an_earlier_request_date(self):
        r, _ = self.sell()
        self.s._update(r["key_id"], {"erase_requested": "2026-12-20"})
        self.assertEqual(self.s.erase_client(r["key_id"], date(2027, 1, 2))["erase_requested"], "2026-12-20")

    def test_due_for_erasure_lists_ended_unerased_records(self):
        a, _ = self.sell("Old", start=date(2025, 1, 1))
        b, _ = self.sell("Current", start=date(2026, 12, 5))
        c, _ = self.sell("Done", start=date(2025, 1, 1))
        self.s.erase_client(c["key_id"])
        due = [x["key_id"] for x in self.s.due_for_erasure(date(2026, 12, 6))]
        self.assertEqual(due, [a["key_id"]])

    def test_an_old_sheet_without_the_new_columns_still_opens_and_saves(self):
        r, _ = self.sell()
        old = ["name", "contact", "plan", "issued", "expires", "key_id", "paid", "promo_ok", "note", "file"]
        rows = self.s.clients()
        with self.s.csv_file.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=old, extrasaction="ignore"); w.writeheader(); w.writerows(rows)
        self.assertFalse(self.s.is_erased(self.s.clients()[0]))
        self.s.set_testimonial_ok(r["key_id"], True)
        self.assertEqual(self.s.clients()[0]["testimonial_ok"], "Y")

    def test_unknown_columns_from_a_newer_sheet_are_never_dropped(self):
        r, _ = self.sell()
        rows = self.s.clients()
        rows[0]["pay_ref"] = "GCash 123"; rows[0]["receipt"] = "KT-k001"
        self.s._write_clients(rows)
        self.s.set_promo_ok(r["key_id"], True)
        got = self.s.clients()[0]
        self.assertEqual((got["pay_ref"], got["receipt"]), ("GCash 123", "KT-k001"))
        self.s.erase_client(r["key_id"])
        got = self.s.clients()[0]
        self.assertEqual((got["pay_ref"], got["receipt"]), ("", ""))


class Window(unittest.TestCase):
    """The window itself needs tkinter and a screen, so only its wiring is checked here (read as text, compiled)."""
    def test_my_clients_has_the_consent_and_erase_controls(self):
        import py_compile
        path = Path(__file__).resolve().parent / "keys_app.py"
        py_compile.compile(str(path), doraise=True)
        text = path.read_text(encoding="utf-8")
        for needle in ("Erase this client", "Promo OK only", "toggle_promo_ok", "toggle_testimonial_ok", "erase_selected", "store.erase_client(", "store.due_for_erasure("):
            self.assertIn(needle, text, needle)


if __name__ == "__main__":
    unittest.main()
