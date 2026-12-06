"""Every kt_lic module that keys_core.py loads must be packed into KatuwangKeys.exe by build_release.py.
PyInstaller cannot see them (they are loaded by importlib from plain copied files), so a missing one only shows when the .exe starts:
"No module named 'kt_lic.revocation'"."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class KeysBuildCopiesEveryModule(unittest.TestCase):
    def test_modules_loaded_by_keys_core_are_added_by_the_build(self):
        core = (ROOT / "tools" / "keygen" / "keys_core.py").read_text(encoding="utf-8")
        build = (ROOT / "build_release.py").read_text(encoding="utf-8")
        used = set(re.findall(r'kt_lic\.([a-z_0-9]+)"', core))
        self.assertTrue({"ed25519", "license_check", "machine_id", "revocation", "tiers"} <= used)
        for name in sorted(used):
            self.assertTrue((ROOT / "backend" / "app" / f"{name}.py").is_file(), f"backend/app/{name}.py is missing")
            self.assertIn(f"lib / '{name}.py'", build, f"build_release.py does not add {name}.py to the keys tool")
            self.assertIn(f'"{name}.py"', build, f"build_release.py does not check that {name}.py exists")


if __name__ == "__main__":
    unittest.main()
