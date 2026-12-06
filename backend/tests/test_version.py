"""The version: one line in backend/app/version.py, shown at /api/health, raised by commit.py."""
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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

    def test_git_failure_without_captured_output_is_reported_cleanly(self):
        failed = subprocess.CompletedProcess(["git", "push"], 128)
        with mock.patch.object(commit.subprocess, "run", return_value=failed):
            with self.assertRaisesRegex(RuntimeError, "exit code 128"):
                commit.git("push", capture=False)

    def test_commit_configures_origin_and_pushes_when_missing(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "work"
            remote = Path(d) / "remote.git"
            root.mkdir()
            version_file = root / "backend" / "app" / "version.py"
            version_file.parent.mkdir(parents=True)
            version_file.write_text('__version__ = "0.1.0"\n', encoding="utf-8")
            (root / "change.txt").write_text("first", encoding="utf-8")
            subprocess.run(["git", "init"], cwd=root, check=True, capture_output=True)
            subprocess.run(["git", "config", "user.name", "Test"], cwd=root, check=True)
            subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=root, check=True)
            subprocess.run(["git", "add", "-A"], cwd=root, check=True)
            subprocess.run(["git", "commit", "-m", "initial"], cwd=root, check=True, capture_output=True)
            subprocess.run(["git", "tag", "-a", "v0.0.9", "-m", "old tag"], cwd=root, check=True)
            subprocess.run(["git", "init", "--bare", str(remote)], check=True, capture_output=True)
            (root / "change.txt").write_text("updated", encoding="utf-8")
            version_file.write_text('__version__ = "0.1.1"\n', encoding="utf-8")

            with mock.patch.object(commit, "ROOT", root), \
                    mock.patch.object(commit, "VERSION_FILE", version_file), \
                    mock.patch("builtins.input", return_value=str(remote)), \
                    mock.patch.object(commit, "ensure_github_cli") as ensure_github_cli, \
                    mock.patch.object(commit, "create_github_release") as create_github_release:
                self.assertEqual(commit.main(["Update test file"]), 0)
                ensure_github_cli.assert_called_once_with()
                create_github_release.assert_called_once_with("v0.1.1", "Update test file")
                (root / "change.txt").write_text("updated again", encoding="utf-8")
                self.assertEqual(commit.main(["Another change"]), 0)
                ensure_github_cli.assert_called_once_with()
                create_github_release.assert_called_once_with("v0.1.1", "Update test file")

            configured = subprocess.run(
                ["git", "remote", "get-url", "origin"],
                cwd=root,
                check=True,
                capture_output=True,
                text=True,
            ).stdout.strip()
            self.assertEqual(configured, str(remote))
            refs = subprocess.run(
                ["git", "--git-dir", str(remote), "show-ref"],
                check=True,
                capture_output=True,
                text=True,
            ).stdout
            self.assertIn("refs/heads/", refs)
            self.assertIn("refs/tags/v0.1.1", refs)
            self.assertNotIn("refs/tags/v0.0.9", refs)
            self.assertEqual(commit.read_version(version_file.read_text(encoding="utf-8")), (0, 1, 1))
