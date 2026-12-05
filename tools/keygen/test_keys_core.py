"""license S8: the window tool's logic (no window). Run from the project root:  python -m unittest tools.keygen.test_keys_core"""
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_core as core  # noqa: E402


class KeysCore(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()

    def issue(self, name="Maria Santos", plan="yearly", start=date(2026, 12, 5)):
        return self.s.issue(name, plan, start, core.Store.end_for(plan, start), paid=True)

    def test_code_checks_and_app_reads_it(self):
        code, _ = self.issue()
        info, st, left = self.s.check(code)
        self.assertEqual((info["name"], info["plan"], info["expires"]), ("Maria Santos", "yearly", "2027-12-05"))
        # the app's own reader with the matching public key accepts it too
        core.lc.read(code, bytes.fromhex(self.s.public_hex()))

    def test_other_key_is_refused(self):
        code, _ = self.issue()
        other = core.Store(tempfile.mkdtemp()); other.make_key()
        with self.assertRaises(core.lc.LicenseError):
            other.check(code)

    def test_one_key_only(self):
        with self.assertRaises(ValueError):
            self.s.make_key()
        with self.assertRaises(ValueError):
            self.s.import_key("11" * 32)

    def test_import_gives_same_public_key(self):
        secret = self.s.key_file.read_text()
        t = core.Store(tempfile.mkdtemp())
        self.assertEqual(t.import_key(secret), self.s.public_hex())
        with self.assertRaises(ValueError):
            core.Store(tempfile.mkdtemp()).import_key("abc")

    def test_end_dates(self):
        e = core.Store.end_for
        self.assertEqual(e("trial", date(2026, 12, 5)), date(2026, 12, 12))
        self.assertEqual(e("monthly", date(2026, 1, 31)), date(2026, 2, 28))
        self.assertEqual(e("yearly", date(2028, 2, 29)), date(2029, 2, 28))  # a school year = 365 days from the start
        self.assertEqual(e("yearly", date(2026, 12, 5)), date(2027, 12, 5))
        self.assertEqual(e("periods", date(2026, 12, 5), (1, 2)), date(2026, 12, 5) + timedelta(days=242))
        self.assertEqual(e("periods", date(2026, 12, 5), (3, 3)), date(2026, 12, 5) + timedelta(days=121))
        with self.assertRaises(ValueError):
            e("periods", date(2026, 12, 5), (3, 2))
        self.assertEqual(e("school", date(2026, 12, 5)), date(2027, 12, 5))

    def test_ids_count_up_and_list_is_saved(self):
        self.issue("A"); self.issue("B")
        rows = self.s.clients()
        self.assertEqual([r["key_id"] for r in rows], ["k001", "k002"])
        self.assertEqual(rows[0]["paid"], "Y")
        self.assertTrue(self.s.code_of(rows[1]).startswith("KTW1-"))

    def test_bad_input_is_refused_in_plain_words(self):
        with self.assertRaises(ValueError):
            self.s.issue("  ", "yearly", date(2026, 1, 1), date(2027, 1, 1))
        with self.assertRaises(ValueError):
            self.s.issue("X", "yearly", date(2027, 1, 1), date(2026, 1, 1))
        with self.assertRaises(ValueError):
            core.Store(tempfile.mkdtemp()).issue("X", "yearly", date(2026, 1, 1), date(2027, 1, 1))

    def test_renew_starts_from_later_day(self):
        self.issue()
        row = self.s.clients()[0]  # ends 2027-12-05
        self.assertEqual(self.s.renew_start(row, date(2027, 6, 1)), date(2027, 12, 5))   # early: keeps the days
        self.assertEqual(self.s.renew_start(row, date(2028, 3, 1)), date(2028, 3, 1))    # late: starts today

    def test_filipino_name_and_backup(self):
        code, _ = self.issue("Ñora Dela Peña")
        self.assertEqual(self.s.check(code)[0]["name"], "Ñora Dela Peña")
        path = self.s.backup_key(tempfile.mkdtemp())
        self.assertEqual(path.read_text(), self.s.key_file.read_text())

    # ---- T7: school year, periods, promo counter, prices
    def test_school_year_and_periods_are_in_the_code_and_the_app_reads_them(self):
        code, _ = self.s.issue("Ana", "periods", date(2026, 12, 5), core.Store.end_for("periods", date(2026, 12, 5), (2, 3)), periods=(2, 3))
        info = core.lc.read(code, bytes.fromhex(self.s.public_hex()))
        self.assertEqual((info["plan"], info["sy"], info["periods"]), ("periods", "2026-2027", "2-3"))
        code, _ = self.issue()
        info = core.lc.read(code, bytes.fromhex(self.s.public_hex()))
        self.assertEqual((info["sy"], info["periods"], "promo" in info), ("2026-2027", "1-3", False))

    def test_an_old_code_without_the_new_fields_still_reads(self):
        code, _ = self.s.issue("Old", "monthly", date(2026, 12, 5), date(2027, 1, 5))
        info = core.lc.read(code, bytes.fromhex(self.s.public_hex()))
        self.assertNotIn("sy", info); self.assertNotIn("periods", info)

    def test_prices_follow_the_app_rules(self):
        p = core.Store.price
        self.assertEqual(p("yearly"), 299)
        self.assertEqual(p("yearly", promo=True), 200)
        self.assertEqual(p("periods", (1, 1)), 130)
        self.assertEqual(p("periods", (1, 2)), 230)
        self.assertEqual(p("periods", (1, 3)), 299)  # all three terms = the school year price
        self.assertEqual(p("trial"), 0)
        self.assertIsNone(p("monthly"))

    def test_only_ten_promo_codes_and_only_for_a_full_year(self):
        for i in range(10):
            self.s.issue(f"P{i}", "yearly", date(2026, 12, 5), core.Store.end_for("yearly", date(2026, 12, 5)), promo=True)
        self.assertEqual((self.s.promo_used(), self.s.promo_left()), (10, 0))
        with self.assertRaises(ValueError) as e:
            self.s.issue("Late", "yearly", date(2026, 12, 5), date(2027, 12, 5), promo=True)
        self.assertIn("10 promo codes", str(e.exception))
        self.issue("Full price")  # a normal sale is never blocked
        with self.assertRaises(ValueError):
            self.s.issue("Q", "periods", date(2026, 12, 5), date(2027, 3, 5), periods=(1, 1), promo=True)
        rows = self.s.clients()
        self.assertEqual((rows[0]["promo"], rows[0]["price"], rows[0]["school_year"]), ("Y", "200", "2026-2027"))
        self.assertEqual((rows[-1]["promo"], rows[-1]["price"]), ("N", "299"))

    def test_bad_periods_are_refused(self):
        with self.assertRaises(ValueError):
            self.s.issue("X", "periods", date(2026, 12, 5), date(2027, 1, 5), periods=None)
        with self.assertRaises(ValueError):
            self.s.issue("X", "periods", date(2026, 12, 5), date(2027, 1, 5), periods=(4, 1))

    def test_an_older_clients_csv_without_the_new_columns_still_opens_and_counts_no_promo(self):
        self.s.private.mkdir(parents=True, exist_ok=True)
        self.s.csv_file.write_text("name,contact,plan,issued,expires,key_id,paid,promo_ok,note,file\nOld,,yearly,2026-01-01,2027-01-01,k001,Y,N,,x.lic\n", encoding="utf-8")
        self.assertEqual(self.s.promo_used(), 0)
        self.issue("New")
        self.assertEqual([r["key_id"] for r in self.s.clients()], ["k001", "k002"])

    def test_the_message_says_what_premium_gives_and_the_term(self):
        m = core.message_for("Ana", "periods", "2027-03-05", "KTW1-x.y", "2026-2027", "1-2")
        self.assertIn("Premium - Terms, SY 2026-2027, terms 1 to 2", m)
        self.assertIn("unlimited classes", m); self.assertIn("KTW1-x.y", m)
        self.assertIn("Premium - Trial", core.message_for("Ana", "trial", "2026-12-19", "c"))


class Features(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()
        self.day = date(2026, 12, 5)

    def issue(self, **kw):
        return self.s.issue("Ana", "yearly", self.day, core.Store.end_for("yearly", self.day), **kw)

    def test_default_is_every_feature_written_into_the_code(self):
        code, _ = self.issue()
        self.assertEqual(core.lc.read(code, bytes.fromhex(self.s.public_hex()))["feat"], list(core.FEATURES))
        self.assertEqual(self.s.clients()[-1]["features"], ",".join(core.FEATURES))

    def test_some_features_only(self):
        code, _ = self.issue(features=["random_fill", "consolidator"])
        self.assertEqual(core.lc.read(code, bytes.fromhex(self.s.public_hex()))["feat"], ["consolidator", "random_fill"])
        self.assertEqual(core.features_of(self.s.clients()[-1]["features"]), ["consolidator", "random_fill"])

    def test_no_feature_is_refused(self):
        with self.assertRaises(ValueError):
            self.issue(features=[])

    def test_an_empty_cell_is_an_older_sale_with_everything(self):
        self.assertEqual(core.features_of(""), list(core.FEATURES))
        self.assertEqual(core.features_of(None), list(core.FEATURES))

    def test_the_message_says_what_the_code_opens(self):
        self.assertIn("Premium gives you", core.message_for("Ana", "yearly", "2027-12-05", "c"))
        m = core.message_for("Ana", "yearly", "2027-12-05", "c", features=["consolidator", "random_fill"])
        self.assertIn("This code gives you the Consolidator and the random fill in the Builder.", m)
        self.assertNotIn("unlimited classes", m)


if __name__ == "__main__":
    unittest.main()
