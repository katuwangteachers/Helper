import json
import tempfile
import unittest
from pathlib import Path

import make_notices as m


class Notices(unittest.TestCase):
    def tree(self, names, with_license=True):
        td = Path(tempfile.mkdtemp())
        for n in names:
            (td / n).mkdir()
            (td / n / "package.json").write_text(json.dumps({"version": "1.2.3"}))
            if with_license:
                (td / n / "LICENSE").write_text(f"MIT License for {n}")
        return td

    def test_collects_texts_and_versions(self):
        td = self.tree(["react", "pdfjs-dist"])
        (td / "pdfjs-dist" / "NOTICE").write_text("pdf.js notice")
        text, missing = m.build(td, ["react", "pdfjs-dist"], [])
        self.assertEqual(missing, [])
        for s in ("react 1.2.3", "MIT License for react", "pdfjs-dist 1.2.3", "pdf.js notice"):
            self.assertIn(s, text)

    def test_missing_is_named_never_silent(self):
        td = self.tree(["react"], with_license=False)
        _, missing = m.build(td, ["react", "ghost"], ["no-such-python-package"])
        self.assertEqual(missing, ["npm: react", "npm: ghost", "python: no-such-python-package"])

    def test_every_shipped_part_is_in_third_party_md(self):
        doc = (Path(m.__file__).parents[1] / "docs" / "third-party.md").read_text(encoding="utf-8").lower()
        for n in m.NODE + m.PY:
            self.assertIn(n.lower(), doc, n)


if __name__ == "__main__":
    unittest.main()
