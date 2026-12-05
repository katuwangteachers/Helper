"""comply C2d: the receipt maker. Run:  python -m unittest tools.keygen.test_receipts"""
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_core as core  # noqa: E402


class Receipts(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()
        self.start = date(2026, 12, 5)

    def sell(self, plan="yearly", name="Maria Santos", pay_ref="GCash ref 1234 567 890", periods=None, promo=False):
        end = core.Store.end_for(plan, self.start, periods or (1, 3))
        self.s.issue(name, plan, self.start, end, contact="0917 000 0000", paid=True, pay_ref=pay_ref, periods=periods, promo=promo)
        return self.s.clients()[-1]

    def test_a_sale_saves_a_receipt_copy_and_notes_the_file(self):
        r = self.sell()
        self.assertEqual(r["receipt"], "KT-k001_Maria_Santos.txt")
        text = (self.s.receipts / r["receipt"]).read_text(encoding="utf-8")
        for needle in ("Katuwang - Teacher's Companion", "KT-k001", "Maria Santos", "SY 2026-2027", "PHP 299", "GCash ref 1234 567 890", "2026-12-05", "k001", "Refund", "not a BIR-registered official receipt"):
            self.assertIn(needle, text)

    def test_the_buyers_phone_is_never_printed(self):
        r = self.sell()
        self.assertNotIn("0917", (self.s.receipts / r["receipt"]).read_text(encoding="utf-8"))
        self.assertNotIn("0917", self.s.receipt_text(r))

    def test_terms_and_promo_show_on_the_receipt(self):
        r = self.sell("periods", periods=(1, 2))
        text = self.s.receipt_text(r)
        self.assertIn("terms 1 to 2", text)
        self.assertIn("PHP 230", text)
        r2 = self.sell("yearly", "Jose", promo=True)
        self.assertIn("PHP 200 (promo price)", self.s.receipt_text(r2))

    def test_the_trial_is_free_and_has_no_receipt(self):
        self.s.issue("Ana", "trial", self.start, core.Store.end_for("trial", self.start))
        self.assertEqual(self.s.clients()[-1]["receipt"], "")
        self.assertFalse(self.s.receipts.exists())

    def test_seller_and_footer_come_from_receipt_json(self):
        self.sell()
        cfg = self.s.private / "receipt.json"
        self.assertTrue(cfg.is_file())  # made on first use
        data = json.loads(cfg.read_text(encoding="utf-8"))
        data.update(seller="Lucky R. Reyes", footer="Thank you!")
        cfg.write_text(json.dumps(data), encoding="utf-8")
        text = self.s.receipt_text(self.s.clients()[-1])
        self.assertIn("Lucky R. Reyes", text)
        self.assertIn("Thank you!", text)
        self.assertNotIn("Teacher's Companion", text.split("\n")[0])

    def test_a_broken_receipt_json_falls_back_to_the_defaults(self):
        self.sell()
        (self.s.private / "receipt.json").write_text("{not json", encoding="utf-8")
        self.assertIn("Katuwang - Teacher's Companion", self.s.receipt_text(self.s.clients()[-1]))

    def test_an_old_sale_gets_a_receipt_on_demand_and_a_missing_reference_says_so(self):
        r = self.sell(pay_ref="")
        self.assertIn("(not written down)", self.s.receipt_text(r))
        self.s._update(r["key_id"], {"receipt": ""})
        self.assertEqual(self.s.save_receipt(r["key_id"]), "KT-k001_Maria_Santos.txt")

    def test_erasing_the_client_deletes_the_receipt_copy_and_blocks_a_new_one(self):
        r = self.sell()
        path = self.s.receipts / r["receipt"]
        self.assertTrue(path.is_file())
        self.s.erase_client(r["key_id"])
        self.assertFalse(path.exists())
        row = self.s.clients()[-1]
        self.assertEqual((row["receipt"], row["pay_ref"]), ("", ""))
        with self.assertRaises(ValueError):
            self.s.save_receipt(r["key_id"])

    def test_an_old_clients_sheet_without_the_new_columns_still_works(self):
        self.s.private.mkdir(parents=True, exist_ok=True)
        self.s.csv_file.write_text("name,contact,plan,issued,expires,key_id,paid,promo_ok,note,file\nOld Client,,yearly,2026-06-01,2027-06-01,k001,Y,N,,k001_x.lic\n", encoding="utf-8")
        row = self.s.clients()[0]
        self.assertIn("Old Client", self.s.receipt_text(row))
        self.assertIn("(see your payment record)", self.s.receipt_text(row))


if __name__ == "__main__":
    unittest.main()
