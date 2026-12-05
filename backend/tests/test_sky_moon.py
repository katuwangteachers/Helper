"""sky S8: the moon route with the almanac mocked. Run: python -m pytest backend/tests/test_sky_moon.py  (or python -m unittest)."""
import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from flask import Flask

from backend.app import sky_moon

GOOD = {"properties": {"data": {"closestphase": {"phase": "Full Moon", "year": 2026, "month": 12, "day": 24, "time": "09:28"}, "curphase": "Waxing Gibbous", "fracillum": "80%"}}}


def manila_today():
    return (datetime.now(timezone.utc) + timedelta(hours=8)).strftime("%Y-%m-%d")


class SkyMoon(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"KATUWANG_SKY_CACHE": self.tmp.name}, clear=False)
        self.env.start()
        os.environ.pop("KATUWANG_SKY", None)
        app = Flask(__name__)
        app.register_blueprint(sky_moon.bp)
        self.c = app.test_client()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def get(self, day=None):
        return self.c.get(f"/api/sky/moon?date={manila_today() if day is None else day}")

    def test_parse_converts_manila_time_to_utc(self):
        self.assertEqual(sky_moon.parse_anchor(GOOD), {"phase": "Full Moon", "at": "2026-12-24T01:28:00Z"})

    def test_parse_rejects_bad_shapes(self):
        for bad in ({}, None, {"properties": {}}, {"properties": {"data": {"closestphase": {"phase": "Blue Moon", "year": 2026, "month": 1, "day": 1, "time": "00:00"}}}},
                    {"properties": {"data": {"closestphase": {"phase": "New Moon", "year": 2026, "month": 13, "day": 1, "time": "00:00"}}}}):
            self.assertIsNone(sky_moon.parse_anchor(bad))

    def test_success_then_cache_hit_makes_no_second_request(self):
        with mock.patch.object(sky_moon, "_fetch_raw", return_value=GOOD) as f:
            r1 = self.get(); r2 = self.get()
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.get_json(), {"ok": True, "anchor": {"phase": "Full Moon", "at": "2026-12-24T01:28:00Z"}})
        self.assertEqual(r2.get_json(), r1.get_json())
        self.assertEqual(f.call_count, 1)
        self.assertEqual(r1.headers["Cache-Control"], "no-store")

    def test_timeout_and_network_errors_are_ok_false_never_an_error(self):
        for exc in (TimeoutError("slow"), OSError("offline"), ValueError("bad json")):
            with mock.patch.object(sky_moon, "_fetch_raw", side_effect=exc):
                r = self.get()
            self.assertEqual((r.status_code, r.get_json()), (200, {"ok": False}))

    def test_bad_answer_is_not_cached(self):
        with mock.patch.object(sky_moon, "_fetch_raw", return_value={"nope": 1}):
            self.assertEqual(self.get().get_json(), {"ok": False})
        self.assertEqual(os.listdir(self.tmp.name), [])

    def test_bad_or_far_dates_never_reach_the_internet(self):
        with mock.patch.object(sky_moon, "_fetch_raw", return_value=GOOD) as f:
            for d in ("", "x", "2026-13-40", "1999-01-01", "2026-12-05;rm"):
                self.assertEqual(self.get(d).get_json(), {"ok": False})
        f.assert_not_called()

    def test_switched_off_for_offline_schools(self):
        with mock.patch.dict(os.environ, {"KATUWANG_SKY": "off"}), mock.patch.object(sky_moon, "_fetch_raw", return_value=GOOD) as f:
            self.assertEqual(self.get().get_json(), {"ok": False})
        f.assert_not_called()

    def test_request_carries_only_date_and_rounded_place(self):
        seen = {}

        class R:
            def read(self, n): return json.dumps(GOOD).encode()
            def __enter__(self): return self
            def __exit__(self, *a): return False
        def fake(req, timeout): seen["url"], seen["t"] = req.full_url, timeout; return R()
        with mock.patch.object(sky_moon.urllib.request, "urlopen", fake):
            sky_moon.moon_anchor("2026-12-05")
        self.assertIn("date=2026-12-05", seen["url"]); self.assertIn("coords=14.6%2C121.0", seen["url"]); self.assertEqual(seen["t"], 4)
        self.assertTrue(seen["url"].startswith("https://"))


class SkyMoonInApp(unittest.TestCase):
    """S8c: through the real app: public (no sign-in), cache beside the database, no other API opened, sign-in gate unchanged."""

    def setUp(self):
        from backend.app import create_app
        from backend.tests.helpers import make_config
        self.tmp = tempfile.TemporaryDirectory()
        os.environ.pop("KATUWANG_SKY_CACHE", None); os.environ.pop("KATUWANG_SKY", None)
        self.app = create_app(make_config(os.path.join(self.tmp.name, "t.sqlite3")))
        self.c = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_public_without_signing_in_and_cached_beside_the_database(self):
        with mock.patch.object(sky_moon, "_fetch_raw", return_value=GOOD) as f:
            r = self.c.get(f"/api/sky/moon?date={manila_today()}")
            self.c.get(f"/api/sky/moon?date={manila_today()}")
        self.assertEqual(r.status_code, 200); self.assertTrue(r.get_json()["ok"]); self.assertEqual(f.call_count, 1)
        self.assertEqual(os.listdir(os.path.join(self.tmp.name, "sky-cache")), [f"moon-{manila_today()}.json"])

    def test_offline_is_ok_false_and_other_routes_still_need_sign_in(self):
        with mock.patch.object(sky_moon, "_fetch_raw", side_effect=OSError("offline")):
            self.assertEqual(self.c.get(f"/api/sky/moon?date={manila_today()}").get_json(), {"ok": False})
        self.assertEqual(self.c.get("/api/sky/moon2").status_code, 401)
        self.assertEqual(self.c.get("/api/years").status_code, 401)

    def test_post_is_not_allowed_and_csp_still_self_only(self):
        self.assertEqual(self.c.post("/api/sky/moon").status_code, 405)
        from backend.app.auth import FULL_CSP
        self.assertIn("connect-src 'self'", FULL_CSP)  # the page may still only talk to this backend


if __name__ == "__main__":
    unittest.main()
