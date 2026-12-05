"""license S3 + S4 + T1: license status, activation, the clock guard, and the Free / Premium tier (no read-only any more). Own key pair; the app's real key is a placeholder."""
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from backend.app import create_app, ed25519
from backend.app.appdata import SETTING_KEYS
from backend.app.backup import EXTRA_SETTINGS
from backend.app.license_state import CLOCK_KEY, LICENSE_KEY, TRIAL_KEY

from .helpers import make_config, signed_client
from .test_license_check import OTHER, PUB, make_code

WRITE = ("PUT", "/api/settings/passPct", {"value": 75})  # an ordinary change of data
DAY = date(2026, 12, 5)


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name) / "t.sqlite3"
        self.day = DAY
        self.app = self.make_app()
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def make_app(self, enforce=True, key=PUB):
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=key.hex(), LICENSE_TODAY=lambda: self.day))

    def write(self, client=None):
        method, url, body = WRITE
        return (client or self.c).open(url, method=method, json=body)

    def backup_status(self):
        r = self.c.post("/api/backup")
        r.close()
        return r.status_code

    def status(self):
        r = self.c.get("/api/license")
        self.assertEqual(r.status_code, 200)
        return r.json

    def activate(self, code):
        return self.c.post("/api/license/activate", json={"code": code})

    def code(self, expires="2027-12-05", **fields):
        return make_code(issued=DAY.isoformat(), expires=expires, **fields)


class NoLicense(Base):
    def test_not_enforced_changes_nothing(self):
        app = self.make_app(enforce=False)
        c = signed_client(app)
        st = c.get("/api/license").json
        self.assertEqual((st["state"], st["enforced"], st["readOnly"], st["tier"], st["tierSource"]), ("none", False, False, "premium", "dev"))
        self.assertEqual(self.write(c).status_code, 200)

    def test_the_source_default_is_enforced_and_a_test_config_is_a_dev_build(self):
        from backend.app import license_state
        self.assertTrue(license_state.ENFORCE)  # S8c: the release build enforces
        app = create_app(make_config(Path(self.temp.name) / "x.sqlite3"))
        c = signed_client(app)
        self.assertFalse(c.get("/api/license").json["enforced"])  # make_config switches it off for the tests
        self.assertEqual(self.write(c).status_code, 200)
        plain = {"TESTING": True, "DATABASE": str(Path(self.temp.name) / "y.sqlite3"), "AUTH_SCRYPT_N": 16}  # no LICENSE_ENFORCE: what the shipped app does
        with create_app(plain).app_context():
            from backend.app.license_state import enforced
            self.assertTrue(enforced())

    def test_free_without_a_code(self):
        st = self.status()
        self.assertEqual((st["state"], st["readOnly"], st["licensee"], st["daysLeft"]), ("none", False, None, None))
        self.assertEqual((st["tier"], st["tierSource"], st["limits"]), ("free", "none", {"classes": 2, "sheets": 100}))
        self.assertEqual(self.write().status_code, 200)  # F1: Free keeps records, nothing is read-only
        self.assertEqual(self.c.get("/api/settings").status_code, 200)
        self.assertEqual(self.backup_status(), 200)

    def test_needs_a_session(self):
        r = self.app.test_client().get("/api/license")
        self.assertEqual(r.status_code, 401)
        r = self.app.test_client().post("/api/license/activate", json={"code": self.code()})
        self.assertEqual(r.status_code, 401)


class Activate(Base):
    def test_good_code_opens_the_app(self):
        r = self.activate(self.code())
        self.assertEqual(r.status_code, 200, r.json)
        st = r.json
        self.assertEqual((st["state"], st["daysLeft"], st["readOnly"], st["problem"]), ("active", 365, False, ""))
        self.assertEqual((st["tier"], st["tierSource"]), ("premium", "license"))
        self.assertEqual(st["licensee"], {"id": "k001", "name": "Juan Dela Cruz", "plan": "yearly", "issued": "2026-12-05", "expires": "2027-12-05"})
        self.assertNotIn("KTW1", str(st))  # the code itself is never sent back
        self.assertEqual(self.write().status_code, 200)
        self.assertEqual(self.status()["state"], "active")

    def test_pasted_spaces_are_fine(self):
        code = self.code()
        self.assertEqual(self.activate(code[:15] + "\n  " + code[15:] + " \n").status_code, 200)

    def test_bad_codes_change_nothing(self):
        for body, expected in [({"code": "hello"}, "malformed"), ({"code": ""}, "malformed"), ({}, "malformed"), ({"code": 5}, "malformed"),
                               ({"code": "x" * 4000}, "malformed"), ({"code": make_code(secret=OTHER)}, "bad_signature"),
                               ({"code": self.code(plan="lifetime")}, "bad_fields")]:
            r = self.c.post("/api/license/activate", json=body)
            self.assertEqual((r.status_code, r.json["code"]), (400, expected), body)
        self.assertEqual((self.status()["state"], self.status()["tier"]), ("none", "free"))
        self.assertEqual(self.write().status_code, 200)

    def test_a_code_that_already_ended_is_refused(self):
        r = self.activate(make_code(issued="2025-01-01", expires="2025-06-01"))
        self.assertEqual((r.status_code, r.json["code"]), (409, "already_ended"))
        self.assertEqual(self.status()["state"], "none")

    def test_renewal_replaces_and_an_older_code_does_not(self):
        self.assertEqual(self.activate(self.code(id="k001")).status_code, 200)
        r = self.activate(self.code(id="k002", expires="2027-06-01"))
        self.assertEqual((r.status_code, r.json["code"]), (409, "not_newer"))
        self.assertEqual(self.status()["licensee"]["id"], "k001")
        self.assertEqual(self.activate(self.code(id="k001")).status_code, 200)  # the same code again is harmless
        r = self.activate(self.code(id="k003", expires="2028-12-05"))
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json["licensee"]["id"], r.json["daysLeft"]), ("k003", 731))

    def test_the_settings_routes_cannot_touch_the_license(self):
        self.activate(self.code())
        for key in (LICENSE_KEY, CLOCK_KEY, TRIAL_KEY):
            self.assertEqual(self.c.put(f"/api/settings/{key}", json={"value": "x"}).status_code, 400)
            self.assertEqual(self.c.delete(f"/api/settings/{key}").status_code, 400)
        self.assertEqual(self.status()["state"], "active")
        self.assertNotIn(LICENSE_KEY, SETTING_KEYS + EXTRA_SETTINGS)  # so a backup restore neither reads nor rewrites them
        self.assertNotIn(CLOCK_KEY, SETTING_KEYS + EXTRA_SETTINGS)
        self.assertNotIn(TRIAL_KEY, SETTING_KEYS + EXTRA_SETTINGS)


class Dates(Base):
    def setUp(self):
        super().setUp()
        self.activate(self.code())  # expires 2027-12-05
        self.end = date(2027, 12, 5)

    def at(self, days_after_end):
        self.day = self.end + timedelta(days=days_after_end)

    def test_last_day_and_grace_stay_usable(self):
        for offset, state in [(0, "active"), (1, "grace"), (7, "grace")]:
            self.at(offset)
            st = self.status()
            self.assertEqual((st["state"], st["tier"]), (state, "premium"), offset)
            self.assertEqual(self.write().status_code, 200, offset)

    def test_expired_goes_back_to_free_and_nothing_is_locked(self):
        self.at(8)
        st = self.status()
        self.assertEqual((st["state"], st["daysLeft"], st["tier"], st["readOnly"]), ("expired", -8, "free", False))
        self.assertEqual(self.write().status_code, 200)
        self.assertEqual(self.c.get("/api/settings").status_code, 200)
        self.assertEqual(self.backup_status(), 200)

    def test_renewing_after_expiry_makes_it_premium_again(self):
        self.at(30)
        self.assertEqual(self.status()["tier"], "free")
        r = self.activate(make_code(id="k002", issued=self.day.isoformat(), expires=(self.day + timedelta(days=365)).isoformat()))
        self.assertEqual(r.status_code, 200, r.json)
        self.assertEqual(r.json["tier"], "premium")

    def test_setting_the_clock_back_gains_nothing(self):
        self.at(40)
        self.assertEqual(self.status()["state"], "expired")
        self.day = self.end - timedelta(days=100)  # the teacher turns the PC clock back
        st = self.status()
        self.assertEqual((st["state"], st["tier"], st["clockBack"]), ("expired", "free", True))
        self.assertEqual(st["today"], (self.end + timedelta(days=40)).isoformat())

    def test_a_day_of_difference_is_not_flagged(self):
        self.day = self.end - timedelta(days=10)
        self.status()
        self.day -= timedelta(days=1)
        st = self.status()
        self.assertFalse(st["clockBack"])
        self.assertEqual(st["state"], "active")

    def test_clock_guard_survives_a_restart(self):
        self.at(40)
        self.status()
        app2 = self.make_app()
        c2 = signed_client(app2)
        self.day = self.end - timedelta(days=100)
        st = c2.get("/api/license").json
        self.assertEqual((st["state"], st["clockBack"]), ("expired", True))


class ClockForward(Base):
    """S7: the PC clock was set forward once; the guard never moves back."""

    def test_a_code_that_ended_before_the_forward_day_says_why(self):
        self.day = DAY + timedelta(days=100)
        self.status()  # Katuwang sees the forward day
        self.day = DAY  # the clock is put right
        r = self.activate(make_code(issued=DAY.isoformat(), expires=(DAY + timedelta(days=30)).isoformat()))
        self.assertEqual((r.status_code, r.json["code"]), (409, "already_ended_clock"))
        self.assertIn((DAY + timedelta(days=100)).isoformat(), r.json["error"])
        self.assertEqual(self.status()["state"], "none")

    def test_a_code_that_ends_after_the_forward_day_works(self):
        self.day = DAY + timedelta(days=100)
        self.status()
        self.day = DAY
        r = self.activate(make_code(issued=DAY.isoformat(), expires=(DAY + timedelta(days=400)).isoformat()))
        self.assertEqual(r.status_code, 200, r.json)
        st = self.status()
        self.assertEqual((st["state"], st["tier"], st["clockBack"]), ("active", "premium", True))

    def test_a_plain_old_code_keeps_the_plain_message(self):
        r = self.activate(make_code(issued="2025-01-01", expires="2025-06-01"))
        self.assertEqual(r.json["code"], "already_ended")


class OtherBuild(Base):
    def test_a_stored_code_from_another_key_is_invalid_not_a_crash(self):
        self.activate(self.code())
        app2 = self.make_app(key=ed25519.public_key(OTHER))  # same data, a build with a different public key
        c2 = signed_client(app2)
        st = c2.get("/api/license").json
        self.assertEqual((st["state"], st["problem"], st["tier"], st["licensee"]), ("invalid", "bad_signature", "free", None))
        self.assertEqual(self.write(c2).status_code, 200)  # Free, nothing locked
        self.assertEqual(c2.get("/api/settings").status_code, 200)


class Trial(Base):
    """T1: the one-time 7-day Premium trial."""

    def start(self, client=None):
        return (client or self.c).post("/api/license/trial")

    def test_free_can_start_it_and_is_premium_for_seven_days(self):
        st = self.status()
        self.assertEqual((st["tier"], st["trial"]["state"], st["trial"]["daysLeft"]), ("free", "available", 7))
        r = self.start()
        self.assertEqual(r.status_code, 201, r.json)
        for offset, left in [(0, 7), (3, 4), (6, 1)]:
            self.day = DAY + timedelta(days=offset)
            st = self.status()
            self.assertEqual((st["tier"], st["tierSource"], st["trial"]["state"], st["trial"]["daysLeft"]), ("premium", "trial", "active", left), offset)
        self.assertEqual(st["trial"]["endsOn"], (DAY + timedelta(days=6)).isoformat())

    def test_it_ends_and_goes_back_to_free_and_never_returns(self):
        self.start()
        self.day = DAY + timedelta(days=7)
        st = self.status()
        self.assertEqual((st["tier"], st["trial"]["state"], st["trial"]["daysLeft"]), ("free", "ended", 0))
        r = self.start()
        self.assertEqual((r.status_code, r.json["code"]), (409, "trial_used"))
        self.assertEqual(self.write().status_code, 200)  # nothing locked or deleted

    def test_clock_back_does_not_extend_it(self):
        self.start()
        self.day = DAY + timedelta(days=20)
        self.assertEqual(self.status()["trial"]["state"], "ended")
        self.day = DAY + timedelta(days=2)
        st = self.status()
        self.assertEqual((st["tier"], st["trial"]["state"], st["clockBack"]), ("free", "ended", True))

    def test_survives_a_restart_and_a_second_start_is_refused(self):
        self.start()
        app2 = self.make_app()
        c2 = signed_client(app2)
        self.assertEqual(c2.get("/api/license").json["trial"]["state"], "active")
        self.assertEqual(self.start(c2).json["code"], "trial_used")

    def test_a_paid_license_does_not_need_it_and_beats_an_ended_trial(self):
        self.activate(self.code())
        r = self.start()
        self.assertEqual((r.status_code, r.json["code"]), (409, "already_premium"))
        self.assertEqual(self.status()["trial"]["state"], "available")  # still unused

    def test_a_license_after_the_trial_is_premium_by_license(self):
        self.start()
        self.day = DAY + timedelta(days=10)
        r = self.activate(make_code(issued=self.day.isoformat(), expires=(self.day + timedelta(days=100)).isoformat()))
        self.assertEqual((r.json["tier"], r.json["tierSource"]), ("premium", "license"))

    def test_needs_a_session(self):
        self.assertEqual(self.app.test_client().post("/api/license/trial").status_code, 401)


class Price(Base):
    """T1: total payment for the school-year periods the buyer will use."""

    def price(self, **q):
        return self.c.get("/api/license/price", query_string=q)

    def test_default_is_the_whole_school_year_of_today(self):
        r = self.price()
        self.assertEqual(r.status_code, 200, r.json)
        self.assertEqual((r.json["schoolYear"], r.json["count"], r.json["total"], r.json["saved"]), ("2026-2027", 3, 299, 91))
        self.assertEqual((r.json["promo"], r.json["validDays"], r.json["carryOver"]), (False, 365, True))

    def test_total_grows_with_the_periods_and_a_full_year_is_capped(self):
        totals = {n: self.price(**{"from": 1, "to": n}).json["total"] for n in (1, 2, 3)}
        self.assertEqual(totals, {1: 130, 2: 230, 3: 299})  # the ladder: 1 term 130, 2 terms 230, the whole year (3 terms, DepEd Order 009 s. 2026) 299
        self.assertEqual(self.price(**{"from": 2, "to": 3}).json["total"], 230)  # any run of periods, not only from the first
        one = self.price(**{"from": 3, "to": 3}).json
        self.assertEqual([p["name"] for p in one["periods"]], ["3rd Term"])

    def test_promo_code_is_200_for_the_full_year_only(self):
        r = self.price(promo=1)
        self.assertEqual((r.json["promo"], r.json["total"], r.json["saved"], r.json["validDays"]), (True, 200, 190, 365))
        r = self.price(promo=1, **{"from": 1, "to": 2})  # not a full year: no promo price
        self.assertEqual((r.json["promo"], r.json["total"], r.json["validDays"]), (False, 230, 242))
        self.assertEqual(self.price().json["total"], 299)  # without the promo flag the list price stays

    def test_school_year_changes_with_june(self):
        self.day = date(2027, 5, 31)
        self.assertEqual(self.price().json["schoolYear"], "2026-2027")
        self.day = date(2027, 6, 1)
        self.assertEqual(self.price().json["schoolYear"], "2027-2028")
        self.assertEqual(self.price(sy="2030-2031").json["schoolYear"], "2030-2031")

    def test_bad_input_is_refused_in_plain_words(self):
        for q in ({"from": 0}, {"from": 3, "to": 2}, {"to": 4}, {"from": "x"}, {"sy": "2026"}, {"sy": "2026-2030"}):
            r = self.price(**q)
            self.assertEqual((r.status_code, r.json["code"]), (400, "bad_periods"), q)

    def test_the_seller_can_change_the_prices(self):
        app = create_app(make_config(Path(self.temp.name) / "p.sqlite3", LICENSE_TODAY=lambda: DAY, PRICE_PER_PERIOD=300, PRICE_FULL_YEAR=1000))
        r = signed_client(app).get("/api/license/price", query_string={"from": 1, "to": 2})
        self.assertEqual((r.json["total"], r.json["perPeriod"], r.json["fullYear"]), (600, 300, 1000))

    def test_needs_a_session(self):
        self.assertEqual(self.app.test_client().get("/api/license/price").status_code, 401)


if __name__ == "__main__":
    unittest.main()
