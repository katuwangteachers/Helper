"""license S2: the seller's key tool. Run from the project folder:  python tools/keygen/test_keygen.py"""
import contextlib
import csv
import io
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keygen  # noqa: E402

lc, ed = keygen.lc, keygen.ed


class Tool(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.home = Path(self.temp.name) / "private"

    def tearDown(self):
        self.temp.cleanup()

    def run_tool(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = keygen.main(["--home", str(self.home), *argv])
        return code, out.getvalue(), err.getvalue()

    def rows(self):
        with open(self.home / "clients.csv", encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))

    def pub(self):
        return bytes.fromhex((self.home / "public.key.txt").read_text().strip())

    def code_of(self, out):
        return [line for line in out.splitlines() if line.startswith(lc.PREFIX)][0]

    def test_keys_once_and_force(self):
        code, out, _ = self.run_tool("keys")
        self.assertEqual(code, 0)
        self.assertIn("PUBLIC_KEY_HEX", out)
        self.assertEqual(len(self.pub()), 32)
        first = (self.home / "signing.key").read_text()
        code, _, err = self.run_tool("keys")
        self.assertEqual(code, 2)
        self.assertIn("already exists", err)
        self.assertEqual((self.home / "signing.key").read_text(), first)
        self.assertEqual(self.run_tool("keys", "--force")[0], 0)
        self.assertNotEqual((self.home / "signing.key").read_text(), first)

    def test_issue_makes_a_code_the_app_accepts(self):
        self.run_tool("keys")
        code, out, _ = self.run_tool("--today", "2026-12-05", "issue", "--name", "Juan Dela Cruz", "--plan", "yearly", "--contact", "0917", "--paid", "GCash", "--promo", "y")
        self.assertEqual(code, 0)
        info = lc.read(self.code_of(out), self.pub())  # the app's own check
        self.assertEqual(info, {"id": "k001", "name": "Juan Dela Cruz", "plan": "yearly", "issued": "2026-12-05", "expires": "2027-12-05"})
        lic = list((self.home / "issued").glob("k001-*.lic"))
        self.assertEqual(len(lic), 1)
        self.assertEqual(lc.read(lic[0].read_text(), self.pub())["id"], "k001")
        rows = self.rows()
        self.assertEqual(rows[0]["name"], "Juan Dela Cruz")
        self.assertEqual((rows[0]["contact"], rows[0]["paid"], rows[0]["promo_ok"]), ("0917", "GCash", "Y"))

    def test_other_key_does_not_accept_it(self):
        self.run_tool("keys")
        _, out, _ = self.run_tool("issue", "--name", "A", "--plan", "monthly")
        with self.assertRaises(lc.LicenseError):
            lc.read(self.code_of(out), ed.public_key(bytes(range(32))))

    def test_ids_count_up_and_filipino_names_work(self):
        self.run_tool("keys")
        self.run_tool("issue", "--name", "Ñora Peña", "--plan", "school")
        _, out, _ = self.run_tool("issue", "--name", "Second", "--plan", "trial")
        self.assertEqual(lc.read(self.code_of(out), self.pub())["id"], "k002")
        names = [r["name"] for r in self.rows()]
        self.assertEqual(names, ["Ñora Peña", "Second"])
        self.assertTrue((self.home / "issued" / "k001-Nora_Pena.lic").is_file())

    def test_default_terms(self):
        self.run_tool("keys")
        cases = [("trial", "2026-12-05", "2026-12-12"), ("monthly", "2026-01-31", "2026-02-28"), ("yearly", "2024-02-29", "2025-02-28"), ("school", "2026-12-05", "2027-12-05")]
        for plan, issued, expires in cases:
            _, out, _ = self.run_tool("issue", "--name", "X", "--plan", plan, "--issued", issued)
            self.assertEqual(lc.read(self.code_of(out), self.pub())["expires"], expires, plan)

    def test_explicit_expiry_and_bad_input(self):
        self.run_tool("keys")
        _, out, _ = self.run_tool("issue", "--name", "X", "--plan", "yearly", "--issued", "2026-12-05", "--expires", "2027-06-30")
        self.assertEqual(lc.read(self.code_of(out), self.pub())["expires"], "2027-06-30")
        for bad in (["--expires", "2020-01-01", "--issued", "2026-12-05"], ["--expires", "soon"], ["--issued", "5 Dec"]):
            code, _, err = self.run_tool("issue", "--name", "X", "--plan", "yearly", *bad)
            self.assertEqual(code, 2, bad)
            self.assertTrue(err.startswith("Error:"), bad)
        self.assertEqual(self.run_tool("issue", "--name", "  ", "--plan", "yearly")[0], 2)
        self.assertEqual(len(self.rows()), 1)  # failed issues leave no row

    def test_issue_without_a_key(self):
        code, _, err = self.run_tool("issue", "--name", "X", "--plan", "yearly")
        self.assertEqual(code, 2)
        self.assertIn("keys", err)

    def test_verify_code_file_and_tampering(self):
        self.run_tool("keys")
        _, out, _ = self.run_tool("--today", "2026-12-05", "issue", "--name", "Juan", "--plan", "yearly")
        code_text = self.code_of(out)
        lic = next((self.home / "issued").glob("k001-*.lic"))
        for arg in (code_text, str(lic)):
            code, out, _ = self.run_tool("--today", "2027-12-10", "verify", arg)
            self.assertEqual(code, 0)
            self.assertIn("grace", out)
        code, out, _ = self.run_tool("verify", code_text[:-4] + "AAAA")
        self.assertEqual(code, 1)
        self.assertIn("NOT VALID", out)

    def test_list_and_due(self):
        self.run_tool("keys")
        self.run_tool("issue", "--name", "Soon", "--plan", "monthly", "--issued", "2026-12-01")      # expires 2027-01-01
        self.run_tool("issue", "--name", "Later", "--plan", "yearly", "--issued", "2026-12-01")       # expires 2027-12-01
        self.run_tool("issue", "--name", "Old", "--plan", "trial", "--issued", "2026-10-01")          # expired
        _, out, _ = self.run_tool("--today", "2026-12-20", "list")
        self.assertLess(out.index("Old"), out.index("Soon"))
        self.assertLess(out.index("Soon"), out.index("Later"))
        _, out, _ = self.run_tool("--today", "2026-12-20", "list", "--due", "30")
        self.assertIn("Soon", out)
        self.assertIn("Old", out)
        self.assertNotIn("Later", out)
        self.assertIn("expired", out)
        self.assertEqual(self.run_tool("--today", "2026-12-20", "list", "--due", "-100")[1].strip(), "Nobody expires within -100 days.")

    def test_clients_csv_edited_in_excel_still_reads(self):
        self.run_tool("keys")
        self.run_tool("issue", "--name", "A", "--plan", "yearly")
        path = self.home / "clients.csv"
        path.write_text(path.read_text(encoding="utf-8-sig"), encoding="utf-8-sig")  # re-saved with a BOM, as Excel does
        _, out, _ = self.run_tool("issue", "--name", "B", "--plan", "yearly")
        self.assertEqual(lc.read(self.code_of(out), self.pub())["id"], "k002")

    def test_empty_list(self):
        self.assertEqual(self.run_tool("list")[1].strip(), "No clients.")


if __name__ == "__main__":
    unittest.main()
