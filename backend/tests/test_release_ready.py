"""license S8b: the guard for a RELEASE build. It is skipped in normal runs and runs only when you set KATUWANG_RELEASE=1:
    KATUWANG_RELEASE=1 python -m unittest backend.tests.test_release_ready
It fails while the build still has the placeholder public key or enforcement off, so a build that would open every code as invalid
(or give Premium to everyone) is caught before it is zipped."""
import os
import unittest

from backend.app import license_check, license_state, update_check, update_net


@unittest.skipUnless(os.environ.get("KATUWANG_RELEASE") == "1", "release guard: set KATUWANG_RELEASE=1")
class ReleaseReady(unittest.TestCase):
    def test_real_public_key_is_in_the_build(self):
        key = license_check.PUBLIC_KEY_HEX
        self.assertRegex(key, r"^[0-9a-f]{64}$")
        self.assertNotEqual(key, "00" * 32, "PUBLIC_KEY_HEX is still the placeholder")

    def test_real_update_key_is_in_the_build(self):
        key = update_check.UPDATE_PUBLIC_KEY_HEX
        self.assertRegex(key, r"^[0-9a-f]{64}$")
        self.assertNotEqual(key, "00" * 32, "UPDATE_PUBLIC_KEY_HEX is still the placeholder: no update would ever be accepted")
        self.assertNotEqual(key, license_check.PUBLIC_KEY_HEX, "the update key must not be the license key")

    def test_updates_know_where_to_look(self):
        self.assertTrue(update_net.configured(), "RELEASES_REPO in update_net.py is still OWNER/katuwang-releases")

    def test_enforcement_is_on(self):
        self.assertTrue(license_state.ENFORCE, "ENFORCE is False: every copy would behave as Premium")

    def test_prices_are_the_decided_ones(self):
        from backend.app import tiers
        self.assertEqual((tiers.PRICE_FULL_YEAR, tiers.PRICE_PROMO, tiers.PROMO_SLOTS), (299, 200, 10))


class BuildScriptGuard(unittest.TestCase):
    """build_release.license_problems reads the two source files; this always runs."""

    def test_it_names_the_placeholder_key_and_enforce_off_and_passes_when_ready(self):
        import sys
        import tempfile
        from pathlib import Path
        root = Path(__file__).resolve().parents[2]
        sys.path.insert(0, str(root))
        import build_release
        d = Path(tempfile.mkdtemp())
        (d / "license_check.py").write_text('PUBLIC_KEY_HEX = "' + "00" * 32 + '"\n')
        (d / "license_state.py").write_text("ENFORCE = False\n")
        self.assertEqual(len(build_release.license_problems(d)), 2)
        (d / "license_check.py").write_text('PUBLIC_KEY_HEX = "' + "ab" * 32 + '"\n')
        (d / "license_state.py").write_text("ENFORCE = True\n")
        self.assertEqual(build_release.license_problems(d), [])
        (d / "license_check.py").write_text('PUBLIC_KEY_HEX = "abc"\n')
        self.assertEqual(len(build_release.license_problems(d)), 1)


if __name__ == "__main__":
    unittest.main()
