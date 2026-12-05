import json
import re
import tempfile
import unittest
from pathlib import Path

import build_site as b

CFG = json.loads((Path(b.HERE) / "site.json").read_text(encoding="utf-8"))
CLEAN = "# Title\nSome **bold** text with <script>alert(1)</script> and a link https://example.org/x.\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n"


def make(td, extra=""):
    d = Path(td) / "legal"; d.mkdir()
    for stem, _, _ in b.LEGAL:
        (d / f"{stem}.md").write_text(CLEAN + extra, encoding="utf-8")
    return d


class Site(unittest.TestCase):
    def build(self, extra="", draft=False):
        td = tempfile.mkdtemp()
        d = make(td, extra)
        files, marks = b.build(Path(td) / "out", draft, CFG, d)
        return Path(td) / "out", files, marks

    def test_pages_built(self):
        out, files, marks = self.build()
        self.assertEqual(files, ["index.html", "price.html", "privacy.html", "refund.html", "storage.html", "terms.html"])
        self.assertEqual(marks, [])

    def test_refuses_marks_unless_draft(self):
        with self.assertRaises(SystemExit):
            self.build("\n[FILL: name]\n")
        out, _, marks = self.build("\n[DECIDE]\n", draft=True)
        self.assertTrue(marks)
        self.assertIn("DRAFT - do not publish", (out / "index.html").read_text(encoding="utf-8"))

    def test_no_cookies_scripts_or_outside_loads(self):
        out, files, _ = self.build()
        for f in files:
            t = (out / f).read_text(encoding="utf-8")
            self.assertNotRegex(t, r"<script[ >]", f)  # the only <script> in the input was escaped
            self.assertNotRegex(t, r"<(img|iframe|link|object|embed|video|audio|form|input)\b", f)
            self.assertNotRegex(t, r"@import|url\(", f)
            self.assertNotIn("document.cookie", t)
            for u in re.findall(r"(?:src|href)=\"(https?://[^\"]+)\"", t):
                self.assertTrue(u.startswith(("https://www.facebook.com/KatuwangTeachers", "https://example.org")), u)
            self.assertIn('lang="en"', t); self.assertIn('class="skip"', t); self.assertIn('id="main"', t)
            self.assertIn("independent tool", t); self.assertIn("sets no cookies", t)

    def test_escaping(self):
        out, _, _ = self.build()
        t = (out / "terms.html").read_text(encoding="utf-8")
        self.assertIn("&lt;script&gt;", t); self.assertIn("<strong>bold</strong>", t); self.assertIn("<th scope=\"col\">A</th>", t)

    def test_home_shows_prices_and_rules_before_payment(self):
        out, _, _ = self.build()
        t = (out / "index.html").read_text(encoding="utf-8")
        for n in ("130", "230", "299"):
            self.assertIn(f"PHP {n}", t)
        for w in ("No automatic renewal", "no VAT", "you pay that fee", "keeps its price", "Refund Policy", "Order by email"):
            self.assertIn(w, t)
        for bad in ("hurry", "last chance", "limited time", "countdown", "testimonial", "reviews", "users"):
            self.assertNotIn(bad, t.lower(), bad)

    def test_prices_match_the_app_when_the_app_has_a_ladder(self):
        self.assertEqual(b.check_prices(CFG), [])
        bad = dict(CFG, prices={"1": 1, "2": 2, "3": 3})
        tiers = Path(b.ROOT) / "backend" / "app" / "tiers.py"
        if "PRICE_BY_COUNT" in tiers.read_text(encoding="utf-8"):
            self.assertTrue(b.check_prices(bad))


if __name__ == "__main__":
    unittest.main()
