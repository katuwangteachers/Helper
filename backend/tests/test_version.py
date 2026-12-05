"""The version: one line in backend/app/version.py, shown at /api/health, raised by commit.py."""
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import commit  # noqa: E402
from backend.app import create_app  # noqa: E402
from backend.app.version import __version__  # noqa: E402
from backend.tests.helpers import make_config  # noqa: E402


class VersionTests(unittest.TestCase):
    def test_version_is_three_numbers_and_commit_py_can_read_it(self):
        self.assertRegex(__version__, r"^\d+\.\d+\.\d+$")
        self.assertEqual(commit.read_version(commit.VERSION_FILE.read_text(encoding="utf-8")), tuple(int(x) for x in __version__.split(".")))

    def test_health_shows_the_version(self):
        with tempfile.TemporaryDirectory() as d:
            c = create_app(make_config(Path(d) / "t.db")).test_client()
            self.assertEqual(c.get("/api/health").json["version"], __version__)

    def test_bumps(self):
        self.assertEqual(commit.bump((0, 1, 9), "patch"), (0, 1, 10))
        self.assertEqual(commit.bump((0, 1, 9), "minor"), (0, 2, 0))
        self.assertEqual(commit.bump((0, 9, 9), "major"), (1, 0, 0))
        self.assertEqual(commit.bump((0, 1, 9), "none"), (0, 1, 9))
        self.assertEqual(commit.parse_version("v1.2.3"), (1, 2, 3))
        with self.assertRaises(ValueError):
            commit.parse_version("1.2")

    def test_only_the_version_line_changes(self):
        text = '"""doc"""\n\n__version__ = "0.1.0"\n'
        self.assertEqual(commit.with_version(text, (0, 1, 1)), '"""doc"""\n\n__version__ = "0.1.1"\n')

    def test_keys_and_user_data_are_refused(self):
        bad = commit.forbidden(["tools/keygen/private/signing.key", "x/y.pem", ".env", "data/app.db", "backend/app/ok.py", "src/App.jsx", "a\\private\\k.txt"])
        self.assertEqual(bad, ["tools/keygen/private/signing.key", "x/y.pem", ".env", "data/app.db", "a\\private\\k.txt"])
