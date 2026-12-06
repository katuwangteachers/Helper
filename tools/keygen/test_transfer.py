"""devlock S5: moving a license to another computer (the keygen's Transfer, the app's release file). Run from the project root:
python -m unittest tools.keygen.test_transfer"""
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_core as core  # noqa: E402

OLD = "KTM-0A1B2-C3D4E-F5061-72839"
NEW = "KTM-AAAAA-BBBBB-CCCCC-DDDDD"
NEW2 = "KTM-11111-22222-33333-44444"
START = date(2026, 12, 5)


class Transfer(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()
        self.s.issue("Maria Santos", "yearly", START, core.Store.end_for("yearly", START), contact="0917", paid=True, devices=[OLD], pay_ref="GCash 1",
                     features=["unlimited_classes", "consolidator"])
        self.today = date(2026, 12, 20)

    def row(self, key_id="k001"):
        return next(r for r in self.s.clients() if r["key_id"] == key_id)

    def move(self, new=NEW, key_id="k001", today=None, release=None):
        return self.s.transfer(key_id, new, today or self.today, release)

    def test_the_new_code_has_the_same_end_date_plan_and_features_on_the_new_computer(self):
        code, fname, new_row = self.move()
        info, state, _ = self.s.check(code)
        self.assertEqual((info["name"], info["plan"], info["issued"], info["expires"], info["dev"]), ("Maria Santos", "yearly", "2026-12-05", "2027-12-05", [NEW]))
        self.assertEqual(info["feat"], ["unlimited_classes", "consolidator"])
        self.assertEqual(info["sy"], "2026-2027")
        self.assertNotEqual(info["id"], "k001")
        self.assertEqual(new_row["key_id"], info["id"])
        self.assertTrue((self.s.licenses / fname).is_file())

    def test_the_move_is_logged_counted_and_not_a_sale(self):
        self.move()
        old, new = self.row("k001"), self.row("k002")
        self.assertEqual(old["moved_to"], "k002")
        self.assertEqual(new["device_ids"], NEW)
        self.assertEqual(new["transfers"], "1")
        self.assertTrue(new["transfer_log"].startswith("2026-12-20 " + OLD + " -> " + NEW))
        self.assertEqual((new["price"], new["receipt"], new["pay_ref"], new["promo"], new["note"]), ("", "", "", "N", "Transfer of k001"))
        self.assertEqual((new["contact"], new["paid"], new["features"]), ("0917", "Y", "unlimited_classes,consolidator"))
        self.assertEqual(self.s.promo_used(), 0)
        self.assertFalse(list((self.s.receipts).glob("*k002*")), "a move gets no receipt")

    def test_a_promo_move_does_not_use_another_promo_slot(self):
        s = core.Store(tempfile.mkdtemp()); s.make_key()
        s.issue("Ana Cruz", "yearly", START, core.Store.end_for("yearly", START), promo=True, devices=[OLD])
        code, _, _ = s.transfer("k001", NEW, self.today)
        self.assertTrue(s.check(code)[0].get("promo"))
        self.assertEqual(s.promo_used(), 1)

    def test_a_second_move_in_the_same_term_is_refused_with_words(self):
        self.move()  # 2026-12-20 is Term 2 (Oct to Jan)
        with self.assertRaises(ValueError) as e:
            self.move(NEW2, "k002", today=date(2027, 1, 15))
        self.assertIn("Term 2", str(e.exception))
        self.assertIn("2026-2027", str(e.exception))
        self.assertIn("2026-12-20", str(e.exception))
        self.assertEqual(len(self.s.clients()), 2, "nothing was made")

    def test_the_next_term_has_a_free_move_again(self):
        self.s.issue("Maria Santos", "yearly", date(2027, 5, 1), core.Store.end_for("yearly", date(2027, 5, 1)), devices=[OLD], carry_from=None)  # only to have a later end
        self.move()  # Term 2 of 2026-2027
        self.assertEqual(self.s.moves_left(self.row("k002"), date(2027, 1, 31)), 0, "still Term 2")
        self.assertEqual(self.s.moves_left(self.row("k002"), date(2027, 2, 1)), 1, "February starts Term 3")
        self.assertEqual(self.s.moves_left(self.row("k002"), date(2027, 6, 10)), 1, "June starts a new school year, Term 1")

    def test_terms_are_three_even_blocks_from_june(self):
        for day, want in [(date(2026, 6, 1), ("2026-2027", 1)), (date(2026, 9, 30), ("2026-2027", 1)), (date(2026, 10, 1), ("2026-2027", 2)),
                          (date(2027, 1, 31), ("2026-2027", 2)), (date(2027, 2, 1), ("2026-2027", 3)), (date(2027, 5, 31), ("2026-2027", 3)),
                          (date(2027, 6, 1), ("2027-2028", 1))]:
            self.assertEqual(core.term_of(day), want, day)

    def test_renewing_does_not_reset_the_count(self):
        self.move()
        renewal_start = date(2027, 1, 10)
        self.s.issue("Maria Santos", "yearly", renewal_start, core.Store.end_for("yearly", renewal_start), devices=[NEW], carry_from="k002")
        new = self.row("k003")
        self.assertEqual(new["transfers"], "1")
        self.assertIn("2026-12-20", new["transfer_log"])
        with self.assertRaises(ValueError):
            self.move(NEW2, "k003", today=date(2027, 1, 20))  # same term as the first move

    def test_a_move_made_on_an_older_line_still_counts_for_the_same_person(self):
        self.move()
        self.s.issue("maria santos", "yearly", date(2027, 1, 10), date(2028, 1, 10), devices=[NEW])  # a renewal that forgot carry_from
        with self.assertRaises(ValueError):
            self.move(NEW2, "k003", today=date(2027, 1, 20))

    def test_other_people_are_not_counted(self):
        self.s.issue("Pedro Reyes", "yearly", START, core.Store.end_for("yearly", START), devices=[NEW2])
        self.move()  # Maria moves in 2026-2027
        code, _, _ = self.s.transfer("k003", "KTM-99999-88888-77777-66666", date(2027, 6, 10))  # next term: free again
        self.assertTrue(code)
        self.assertEqual(self.s.moves_left(self.row("k003"), date(2026, 12, 21)), 0)
        self.assertEqual(self.s.moves_left({"name": "Pedro Reyes"}, date(2026, 12, 21)), 1, "Pedro has not moved")

    def test_refusals_in_plain_words(self):
        for key_id, new, msg in (("k404", NEW, "not found"), ("k001", "", "NEW computer"), ("k001", "nonsense", "not a Machine ID"), ("k001", OLD, "already works on")):
            with self.assertRaises(ValueError) as e:
                self.move(new, key_id)
            self.assertIn(msg, str(e.exception))
        with self.assertRaises(ValueError) as e:
            self.move(today=date(2028, 1, 1))
        self.assertIn("renew", str(e.exception))
        self.assertEqual(len(self.s.clients()), 1)

    def test_an_old_line_that_was_moved_cannot_be_moved_again(self):
        self.move()
        with self.assertRaises(ValueError) as e:
            self.move(NEW2, "k001", today=date(2027, 6, 10))
        self.assertIn("k002", str(e.exception))

    def test_erasing_clears_the_machine_ids_in_the_move_log_but_keeps_the_count(self):
        self.move()
        self.s.erase_client("k002")
        gone = self.row("k002")
        self.assertEqual((gone["transfer_log"], gone["device_ids"], gone["transfers"]), ("", "", "1"))

    def test_an_erased_client_cannot_be_moved(self):
        self.s.erase_client("k001")
        with self.assertRaises(ValueError):
            self.move()

    def test_old_clients_csv_without_the_new_column_opens_and_moves(self):
        rows = self.s.clients()
        for r in rows:
            r.pop("moved_to", None)
        self.s._write_clients(rows)
        self.move()
        self.assertEqual(self.row("k001")["moved_to"], "k002")


class ReleaseFile(unittest.TestCase):
    def setUp(self):
        self.s = core.Store(tempfile.mkdtemp())
        self.s.make_key()
        self.s.issue("Maria Santos", "yearly", START, core.Store.end_for("yearly", START), devices=[OLD])

    def release(self, **over):
        data = {"kind": core.RELEASE_KIND, "v": 1, "machineId": OLD, "license": {"id": "k001", "name": "Maria Santos", "expires": "2027-12-05", "dev": [OLD]},
                "usage": {"trial": None, "sheets": {}}}
        data.update(over)
        return json.dumps(data)

    def test_a_matching_release_file_is_accepted(self):
        code, _, _ = self.s.transfer("k001", NEW, date(2026, 12, 20), self.release())
        self.assertTrue(code)

    def test_a_release_file_of_another_license_or_computer_is_refused(self):
        for bad, msg in ((self.release(license={"id": "k009"}), "k009"), (self.release(machineId="KTM-99999-88888-77777-66666"), "different computer"), ("nope", "not a Katuwang release"),
                         (json.dumps({"kind": "other"}), "not a Katuwang release")):
            with self.assertRaises(ValueError) as e:
                self.s.transfer("k001", NEW, date(2026, 12, 20), bad)
            self.assertIn(msg, str(e.exception))
        self.assertEqual(len(self.s.clients()), 1)

    def test_no_release_file_is_fine(self):
        self.assertTrue(self.s.transfer("k001", NEW, date(2026, 12, 20), None)[0])


if __name__ == "__main__":
    unittest.main()
