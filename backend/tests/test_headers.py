"""accounts A10: every answer carries the protective headers (API, sign-in, errors, the page)."""
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app

from .helpers import make_config, signed_client


class Headers(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3"))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def check(self, r, label):
        h = r.headers
        self.assertEqual(h["X-Frame-Options"], "DENY", label)
        self.assertEqual(h["X-Content-Type-Options"], "nosniff", label)
        self.assertEqual(h["Referrer-Policy"], "no-referrer", label)
        csp = h["Content-Security-Policy"]
        for part in ("frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"):
            self.assertIn(part, csp, label)

    def test_api_answers(self):
        for path in ("/api/health", "/api/auth/me", "/api/years", "/api/settings", "/api/nothing-here"):
            r = self.c.get(path)
            self.check(r, path)
            self.assertEqual(r.headers["Cache-Control"], "no-store", path)

    def test_signed_out_and_error_answers(self):
        anon = self.app.test_client()
        self.check(anon.get("/api/years"), "401")
        self.check(anon.post("/api/auth/login", json={}), "login")
        self.check(self.c.post("/api/years", json="x"), "bad body")

    def test_pages(self):
        self.check(self.c.get("/"), "front page")
        self.check(self.c.get("/phone", environ_overrides={"REMOTE_ADDR": "192.168.1.9"}), "phone page")

    def test_full_policy_is_off_by_default(self):
        import os
        os.environ.pop("KATUWANG_CSP", None)
        h = self.c.get("/api/health").headers
        self.assertNotIn("Content-Security-Policy-Report-Only", h)
        self.assertNotIn("script-src", h["Content-Security-Policy"])

    def test_report_only_then_enforce(self):
        import os
        from backend.app.auth import FULL_CSP
        try:
            os.environ["KATUWANG_CSP"] = "report"
            h = self.c.get("/api/health").headers
            self.assertEqual(h["Content-Security-Policy-Report-Only"], FULL_CSP)
            self.assertNotIn("script-src", h["Content-Security-Policy"])  # still the small policy: nothing can break
            os.environ["KATUWANG_CSP"] = "enforce"
            h = self.c.get("/api/health").headers
            self.assertEqual(h["Content-Security-Policy"], FULL_CSP)
            self.assertNotIn("Content-Security-Policy-Report-Only", h)
            for part in ("script-src 'self'", "connect-src 'self'", "img-src 'self' data: blob:", "worker-src 'self' blob:", "frame-ancestors 'none'"):
                self.assertIn(part, FULL_CSP)
        finally:
            os.environ.pop("KATUWANG_CSP", None)


if __name__ == "__main__":
    unittest.main()
