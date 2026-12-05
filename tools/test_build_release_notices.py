"""comply C12: the release build makes NOTICES.txt, stops on a missing notice only for --release, and copies it beside the exe."""
import sys
import tempfile
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_release as br


class NoticesStep(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.old = br.FRONTEND_DIST
        br.FRONTEND_DIST = self.tmp / "dist"
        br.FRONTEND_DIST.mkdir()

    def tearDown(self):
        br.FRONTEND_DIST = self.old

    @staticmethod
    def runner(code, seen):
        def run(command, cwd=None):
            seen.append(command)
            return types.SimpleNamespace(returncode=code)
        return run

    def test_command_writes_into_the_frontend_output(self):
        seen = []
        self.assertTrue(br.build_notices("py", runner=self.runner(0, seen)))
        cmd = seen[0]
        self.assertEqual(cmd[0], "py")
        self.assertTrue(cmd[1].endswith("make_notices.py"))
        self.assertEqual(Path(cmd[cmd.index("--out") + 1]), br.FRONTEND_DIST / "NOTICES.txt")
        self.assertIn("node_modules", cmd[cmd.index("--node-modules") + 1])

    def test_missing_notice_is_a_warning_normally_and_an_error_for_release(self):
        self.assertFalse(br.build_notices("py", strict=False, runner=self.runner(1, [])))
        with self.assertRaises(RuntimeError):
            br.build_notices("py", strict=True, runner=self.runner(1, []))

    def test_copy_beside_the_exe_and_it_passes_the_clean_check(self):
        release = self.tmp / "Katuwang"
        release.mkdir()
        self.assertFalse(br.copy_notices(release))
        (br.FRONTEND_DIST / "NOTICES.txt").write_text("licenses", encoding="utf-8")
        self.assertTrue(br.copy_notices(release))
        self.assertEqual((release / "NOTICES.txt").read_text(encoding="utf-8"), "licenses")
        br.check_release_clean(release)


if __name__ == "__main__":
    unittest.main()
