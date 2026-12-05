import json
import re
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import APP_SCHEMA_VERSION, connect, migrate

from .helpers import SCRYPT_FAST, TEST_PASSWORD, TEST_USER, make_config, sign_in

FACTORY = {"username": "katuwang", "password": "katuwang"}
PHONE = {"REMOTE_ADDR": "192.168.1.50"}


class Clock:
    def __init__(self):
        self.moment = datetime(2026, 12, 2, 9, 0, 0, tzinfo=timezone.utc)

    def __call__(self):
        return self.moment

    def advance(self, **kw):
        self.moment += timedelta(**kw)


class AuthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "t.sqlite3"
        self.clock = Clock()
        self.app = create_app(make_config(self.path, AUTH_NOW=self.clock))
        self.c = self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    def appdb(self):
        db = sqlite3.connect(Path(self.temp.name) / "app.db")
        db.row_factory = sqlite3.Row
        return db

    def login(self, client=None, **body):
        return (client or self.c).post("/api/auth/login", json=body or FACTORY)

    def finish_setup(self, client=None, **over):
        c = client or self.c
        self.login(c)
        body = {"username": TEST_USER, "usernameAgain": TEST_USER, "password": TEST_PASSWORD, "passwordAgain": TEST_PASSWORD, "hint": "my usual phrase", **over}
        return c.post("/api/auth/setup", json=body)

    # ---- the door is shut
    def test_nothing_opens_without_a_session(self):
        for method, path in (("get", "/api/years"), ("put", "/api/settings/lang"), ("delete", "/api/settings/lang"), ("post", "/api/years"), ("get", "/api/school"),
                             ("get", "/api/lan"), ("post", "/api/phone/ticket"), ("get", "/api/phone/status")):
            r = getattr(self.c, method)(path, json={})
            self.assertEqual(r.status_code, 401, path)
            self.assertEqual(r.json["code"], "sign_in_required")
        self.assertEqual(self.c.get("/api/health").status_code, 200)
        self.assertEqual(self.c.get("/api/auth/me").json, {"signedIn": False})

    def test_factory_login_only_reaches_setup(self):
        r = self.login()
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json["mustChange"])
        for path in ("/api/years", "/api/lan", "/api/auth/password"):
            self.assertEqual(self.c.get(path).status_code, 403, path)
        self.assertEqual(self.c.get("/api/years").json["code"], "setup_required")
        self.assertEqual(self.c.get("/api/auth/me").status_code, 200)

    def test_setup_must_be_done_even_if_the_screen_is_skipped(self):
        self.login()
        r = self.c.put("/api/settings/lang", json={"value": "en"})
        self.assertEqual(r.status_code, 403)

    # ---- wrong tries
    def test_wrong_username_and_wrong_password_look_the_same(self):
        a = self.login(username="katuwang", password="nope")
        b = self.login(username="nobody", password="katuwang")
        self.assertEqual((a.status_code, a.json), (401, b.json and a.json))
        self.assertEqual(a.json["error"], b.json["error"])
        self.assertEqual(a.json["code"], b.json["code"])
        self.assertNotIn("hint", a.json)

    def test_bad_bodies_are_a_plain_401(self):
        for body in ({}, {"username": 5, "password": []}, {"username": "x" * 5000, "password": "y" * 5000}):
            self.assertEqual(self.c.post("/api/auth/login", json=body).status_code, 401)
        self.assertEqual(self.c.post("/api/auth/login", data="not json", content_type="text/plain").status_code, 401)
        self.assertEqual(self.c.post("/api/auth/login", json=[1, 2]).status_code, 401)

    def test_injection_text_is_only_text(self):
        self.finish_setup()
        for evil in ("' OR 1=1 --", "x'); DROP TABLE account;--", '" OR ""="', "\x00", "a\u0000b"):
            self.assertEqual(self.login(self.app.test_client(), username=evil, password=evil).status_code, 401)
            self.clock.advance(hours=1)  # keep clear of the lockout, which this test is not about
            self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=evil).status_code, 401)
            self.clock.advance(hours=1)
        self.assertEqual(self.appdb().execute("SELECT count(*) FROM account").fetchone()[0], 1)
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 200)

    def test_five_wrong_tries_then_a_growing_pause(self):
        self.finish_setup()
        other = self.app.test_client()
        for _ in range(4):
            self.assertEqual(self.login(other, username=TEST_USER, password="wrong").status_code, 401)
        r = self.login(other, username=TEST_USER, password="wrong")  # the fifth
        self.assertEqual((r.status_code, r.json["retryAfter"]), (401, 30))
        r = self.login(other, username=TEST_USER, password=TEST_PASSWORD)  # right password, but paused
        self.assertEqual(r.status_code, 429)
        self.assertGreaterEqual(int(r.headers["Retry-After"]), 29)
        self.clock.advance(seconds=31)
        r = self.login(other, username=TEST_USER, password="wrong")  # sixth
        self.assertEqual(r.json["retryAfter"], 60)
        self.clock.advance(seconds=61)
        r = self.login(other, username=TEST_USER, password="wrong")  # seventh
        self.assertEqual(r.json["retryAfter"], 300)
        self.clock.advance(seconds=301)
        r = self.login(other, username=TEST_USER, password="wrong")  # eighth
        self.assertEqual(r.json["retryAfter"], 900)
        self.clock.advance(seconds=901)
        self.assertEqual(self.login(other, username=TEST_USER, password=TEST_PASSWORD).status_code, 200)
        self.assertEqual(self.appdb().execute("SELECT failed_count FROM account").fetchone()[0], 0)

    def test_the_pause_also_covers_recovery_and_reset(self):
        code = self.finish_setup().json["recoveryCode"]
        other = self.app.test_client()
        for _ in range(5):
            self.login(other, username=TEST_USER, password="wrong")
        r = other.post("/api/auth/recover", json={"recoveryCode": code, "password": "brand new pass 1", "passwordAgain": "brand new pass 1"})
        self.assertEqual(r.status_code, 429)
        r = other.post("/api/auth/reset-login", json={"schoolId": "1", "schoolName": "x"})
        self.assertEqual(r.status_code, 429)

    # ---- setup
    def test_setup_rules(self):
        self.login()
        base = {"username": TEST_USER, "usernameAgain": TEST_USER, "password": TEST_PASSWORD, "passwordAgain": TEST_PASSWORD, "hint": ""}
        cases = [
            ({"username": "katuwang", "usernameAgain": "katuwang"}, "bad_username"),
            ({"username": "KATUWANG", "usernameAgain": "KATUWANG"}, "bad_username"),
            ({"username": "ab", "usernameAgain": "ab"}, "bad_username"),
            ({"username": "has space", "usernameAgain": "has space"}, "bad_username"),
            ({"username": "a/../b", "usernameAgain": "a/../b"}, "bad_username"),
            ({"usernameAgain": "someone.else"}, "username_mismatch"),
            ({"passwordAgain": "different one 9"}, "password_mismatch"),
            ({"password": "short", "passwordAgain": "short"}, "weak_password"),
            ({"password": "katuwang", "passwordAgain": "katuwang"}, "weak_password"),
            ({"password": "password", "passwordAgain": "password"}, "weak_password"),
            ({"password": TEST_USER, "passwordAgain": TEST_USER}, "weak_password"),
            ({"password": "aaaaaaaaaaaa", "passwordAgain": "aaaaaaaaaaaa"}, "weak_password"),
            ({"password": "x" * 200, "passwordAgain": "x" * 200}, "weak_password"),
            ({"hint": "it is " + TEST_PASSWORD}, "bad_hint"),
            ({"hint": "I am " + TEST_USER.upper()}, "bad_hint"),
            ({"hint": "h" * 121}, "bad_hint"),
        ]
        for over, code in cases:
            r = self.c.post("/api/auth/setup", json={**base, **over})
            self.assertEqual((r.status_code, r.json["code"]), (400, code), over)
        # none of those changed anything
        self.assertEqual(self.c.get("/api/auth/me").json["mustChange"], True)

    def test_setup_locks_the_username_and_shows_a_recovery_code_once(self):
        r = self.finish_setup()
        self.assertEqual(r.status_code, 200)
        self.assertRegex(r.json["recoveryCode"], r"^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$")
        me = self.c.get("/api/auth/me").json
        self.assertEqual((me["username"], me["usernameLocked"], me["mustChange"]), (TEST_USER, True, False))
        self.assertNotIn("recoveryCode", me)
        self.assertEqual(self.c.get("/api/years").status_code, 200)
        self.assertEqual(self.c.post("/api/auth/setup", json={}).status_code, 409)
        self.assertEqual(self.login(self.app.test_client(), **FACTORY).status_code, 401)  # the factory login is gone
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER.upper(), password=TEST_PASSWORD).status_code, 200)  # not case sensitive

    def test_the_username_can_never_change(self):
        self.finish_setup()
        r = self.c.post("/api/auth/password", json={"current": TEST_PASSWORD, "password": "another pass 22", "passwordAgain": "another pass 22",
                                                   "username": "hacker", "usernameAgain": "hacker"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.c.get("/api/auth/me").json["username"], TEST_USER)
        self.assertEqual(self.c.post("/api/auth/setup", json={"username": "hacker", "usernameAgain": "hacker", "password": "zzzzzzzz1", "passwordAgain": "zzzzzzzz1"}).status_code, 409)
        for method, path in (("put", "/api/auth/username"), ("post", "/api/auth/username"), ("put", "/api/auth/me")):
            self.assertIn(getattr(self.c, method)(path, json={"username": "hacker"}).status_code, (404, 405))
        self.assertEqual(self.appdb().execute("SELECT username FROM account").fetchone()[0], TEST_USER)

    def test_the_database_itself_refuses_a_finished_setup_with_an_unlocked_username(self):
        db = self.appdb()
        db.execute("PRAGMA foreign_keys=ON")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE account SET must_change = 0 WHERE id = 1")

    # ---- hint
    def test_hint_shows_only_after_a_failed_try_and_only_when_set(self):
        self.finish_setup()
        other = self.app.test_client()
        self.assertNotIn("hint", json.dumps(other.get("/api/auth/me").json))
        r = self.login(other, username=TEST_USER, password="wrong")
        self.assertEqual(r.json["hint"], "my usual phrase")
        r = self.login(other, username="someone-else", password="wrong")  # same answer for a wrong username: no way to test usernames
        self.assertEqual(r.json["hint"], "my usual phrase")

    def test_no_hint_when_none_was_set(self):
        self.finish_setup(hint="")
        r = self.login(self.app.test_client(), username=TEST_USER, password="wrong")
        self.assertNotIn("hint", r.json)

    # ---- change password
    def test_change_password(self):
        self.finish_setup()
        second = self.app.test_client()
        self.login(second, username=TEST_USER, password=TEST_PASSWORD)  # a second sign-in replaces the first session
        self.assertEqual(self.c.get("/api/years").status_code, 401)
        self.login(self.c, username=TEST_USER, password=TEST_PASSWORD)
        bad = self.c.post("/api/auth/password", json={"current": "wrong", "password": "another pass 22", "passwordAgain": "another pass 22"})
        self.assertEqual((bad.status_code, bad.json["code"]), (401, "wrong_current"))
        for over, code in (({"password": "short", "passwordAgain": "short"}, "weak_password"), ({"passwordAgain": "x"}, "password_mismatch"),
                           ({"hint": "another pass 22"}, "bad_hint")):
            body = {"current": TEST_PASSWORD, "password": "another pass 22", "passwordAgain": "another pass 22", **over}
            self.assertEqual(self.c.post("/api/auth/password", json=body).json["code"], code)
        r = self.c.post("/api/auth/password", json={"current": TEST_PASSWORD, "password": "another pass 22", "passwordAgain": "another pass 22", "hint": "new hint"})
        self.assertEqual(r.status_code, 200)
        self.assertRegex(r.json["recoveryCode"], r"^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$")
        self.assertEqual(self.c.get("/api/years").status_code, 200)  # this window stays signed in
        self.assertEqual(second.get("/api/years").status_code, 401)  # every other one is signed out
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 401)
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password="another pass 22").status_code, 200)

    def test_change_password_needs_setup_first(self):
        self.login()
        self.assertEqual(self.c.post("/api/auth/password", json={}).status_code, 403)

    # ---- recovery code
    def test_recovery_code_sets_a_new_password_once(self):
        code = self.finish_setup().json["recoveryCode"]
        other = self.app.test_client()
        body = {"recoveryCode": code.lower().replace("-", " "), "password": "brand new pass 1", "passwordAgain": "brand new pass 1", "hint": "fresh hint"}
        wrong = other.post("/api/auth/recover", json={**body, "recoveryCode": "AAAA-AAAA-AAAA-AAAA"})
        self.assertEqual((wrong.status_code, wrong.json["code"]), (401, "wrong_credentials"))
        self.assertEqual(other.post("/api/auth/recover", json={**body, "password": "short", "passwordAgain": "short"}).json["code"], "weak_password")
        r = other.post("/api/auth/recover", json=body)
        self.assertEqual(r.status_code, 200, r.json)
        new_code = r.json["recoveryCode"]
        self.assertNotEqual(new_code, code)
        self.assertEqual(other.get("/api/years").status_code, 200)
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password="brand new pass 1").status_code, 200)
        again = self.app.test_client().post("/api/auth/recover", json=body)  # the old code is spent
        self.assertEqual(again.status_code, 401)
        ok = self.app.test_client().post("/api/auth/recover", json={**body, "recoveryCode": new_code, "password": "third pass 333", "passwordAgain": "third pass 333"})
        self.assertEqual(ok.status_code, 200)

    def test_recovery_is_closed_before_setup(self):
        self.assertEqual(self.c.post("/api/auth/recover", json={"recoveryCode": "A" * 16, "password": "x" * 10, "passwordAgain": "x" * 10}).status_code, 403)

    # ---- reset on this PC
    def save_profile(self, name="Mabini Elementary School", sid="123456"):
        self.c.put("/api/school", json={"schoolName": name, "schoolId": sid})

    def test_reset_login_needs_this_pc_and_the_school_facts(self):
        self.finish_setup()
        other = self.app.test_client()
        proof = {"schoolId": "123456", "schoolName": "Mabini Elementary School"}
        self.assertEqual(other.post("/api/auth/reset-login", json=proof, environ_base=PHONE).status_code, 403)
        self.assertEqual(other.post("/api/auth/reset-login", json=proof).status_code, 409)  # nothing saved yet: cannot be checked
        self.save_profile()
        self.assertEqual(other.post("/api/auth/reset-login", json={"schoolId": "123456", "schoolName": "Wrong School"}).status_code, 401)
        self.assertEqual(other.post("/api/auth/reset-login", json={"schoolId": "000000", "schoolName": "Mabini Elementary School"}).status_code, 401)
        self.assertEqual(other.post("/api/auth/reset-login", json={"schoolId": "", "schoolName": ""}).status_code, 401)
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 200)  # still the old password
        r = other.post("/api/auth/reset-login", json={"schoolId": " 123456 ", "schoolName": "mabini  elementary school"})
        self.assertEqual((r.status_code, r.json["username"]), (200, TEST_USER))

    def test_reset_login_keeps_data_and_username_and_runs_setup_again(self):
        self.finish_setup()
        self.save_profile()
        self.assertEqual(self.c.post("/api/years", json={"label": "2026-2027"}).status_code, 201)
        other = self.app.test_client()
        other.post("/api/auth/reset-login", json={"schoolId": "123456", "schoolName": "Mabini Elementary School"})
        self.assertEqual(self.c.get("/api/years").status_code, 401)  # every session ended
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 401)
        fresh = self.app.test_client()
        r = self.login(fresh, username=TEST_USER, password="katuwang")  # same username, factory password
        self.assertEqual((r.status_code, r.json["mustChange"]), (200, True))
        self.assertEqual(fresh.get("/api/years").status_code, 403)
        done = fresh.post("/api/auth/setup", json={"username": "someone.new", "usernameAgain": "someone.new", "password": "after reset 55", "passwordAgain": "after reset 55"})
        self.assertEqual(done.status_code, 200, done.json)
        self.assertEqual(done.json["username"], TEST_USER)  # the username was not offered again
        self.assertEqual([y["label"] for y in fresh.get("/api/years").json["years"]], ["2026-2027"])  # the data is still there
        actions = [r[0] for r in self.appdb().execute("SELECT action FROM audit")]
        self.assertIn("login_reset", actions)

    # ---- sessions
    def test_cookie_flags_and_the_token_is_not_stored(self):
        r = self.finish_setup()
        cookie = r.headers.get("Set-Cookie", "")
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        token = re.search(r"katuwang_session=([^;]+)", cookie).group(1)
        rows = self.appdb().execute("SELECT token_hash FROM session").fetchall()
        self.assertEqual(len(rows), 1)
        self.assertNotEqual(rows[0][0], token)
        self.assertEqual(len(rows[0][0]), 64)
        self.assertGreaterEqual(len(token), 40)

    def test_idle_lock_and_the_twelve_hour_limit(self):
        self.finish_setup()
        self.clock.advance(minutes=29)
        self.assertEqual(self.c.get("/api/years").status_code, 200)  # activity renews the idle time
        self.clock.advance(minutes=29)
        self.assertEqual(self.c.get("/api/years").status_code, 200)
        self.clock.advance(minutes=31)
        self.assertEqual(self.c.get("/api/years").status_code, 401)
        self.assertEqual(self.c.get("/api/auth/me").json, {"signedIn": False})
        self.login(self.c, username=TEST_USER, password=TEST_PASSWORD)
        for _ in range(26):  # busy all day: still ends after 12 hours in total
            self.clock.advance(minutes=29)
            self.c.get("/api/years")
        self.assertEqual(self.c.get("/api/years").status_code, 401)

    def test_logout_ends_the_session(self):
        self.finish_setup()
        stale = self.c.get_cookie("katuwang_session").value
        self.assertEqual(self.c.post("/api/auth/logout").status_code, 200)
        self.assertEqual(self.c.get("/api/years").status_code, 401)
        self.c.set_cookie("katuwang_session", stale)  # replaying the old cookie does nothing
        self.assertEqual(self.c.get("/api/years").status_code, 401)
        self.assertEqual(self.appdb().execute("SELECT count(*) FROM session").fetchone()[0], 0)

    def test_a_made_up_cookie_is_refused(self):
        self.finish_setup()
        other = self.app.test_client()
        for value in ("x", "A" * 43, "' OR 1=1 --", "A" * 500):
            other.set_cookie("katuwang_session", value)
            self.assertEqual(other.get("/api/years").status_code, 401)

    # ---- host and origin
    def test_host_must_be_an_address_not_a_name(self):
        self.finish_setup()
        for host, status in (("127.0.0.1:5000", 200), ("localhost:5000", 200), ("[::1]:5000", 200), ("192.168.1.20:5000", 200),
                             ("evil.example", 400), ("evil.example:5000", 400), ("127.0.0.1.evil.example", 400), ("localhost.evil.example", 400)):
            r = self.c.get("/api/health", headers={"Host": host})
            self.assertEqual(r.status_code, status, host)
        self.assertEqual(self.c.get("/", headers={"Host": "evil.example"}).status_code, 400)

    def test_a_request_from_another_site_is_refused(self):
        self.finish_setup()
        r = self.c.put("/api/settings/lang", json={"value": "fil"}, headers={"Origin": "http://evil.example"})
        self.assertEqual((r.status_code, r.json["code"]), (403, "bad_origin"))
        same = self.c.put("/api/settings/lang", json={"value": "fil"}, headers={"Origin": "http://localhost"})
        self.assertEqual(same.status_code, 200)
        r = self.app.test_client().post("/api/auth/login", json=FACTORY, headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)

    # ---- phone link stays behind the sign-in on the PC, phone token routes stay open
    def test_phone_link_needs_a_session_on_the_pc(self):
        self.assertEqual(self.c.post("/api/phone/ticket", json={}).status_code, 401)
        self.finish_setup()
        self.assertEqual(self.c.post("/api/phone/ticket", json={}).status_code, 200)
        joined = self.app.test_client().post("/api/phone/join", json={"code": "000000"}, environ_base=PHONE)
        self.assertNotEqual(joined.status_code, 401)  # the phone has its own ticket; it never signs in

    # ---- what is stored
    def test_secrets_are_hashed_and_never_logged(self):
        code = self.finish_setup().json["recoveryCode"]
        self.login(self.app.test_client(), username=TEST_USER, password="a wrong one")
        row = self.appdb().execute("SELECT * FROM account").fetchone()
        blob = b"".join(v if isinstance(v, bytes) else str(v).encode() for v in (row["pw_hash"], row["pw_salt"], row["recovery_hash"]))
        for secret in (TEST_PASSWORD, code, code.replace("-", "")):
            self.assertNotIn(secret.encode(), blob)
        self.assertEqual(json.loads(row["pw_params"])["n"], SCRYPT_FAST)
        self.assertEqual(len(row["pw_hash"]), 32)
        text = " ".join(f"{r['action']} {r['detail']}" for r in self.appdb().execute("SELECT * FROM audit"))
        text += " ".join(str(tuple(r)) for r in self.appdb().execute("SELECT * FROM login_attempt"))
        for secret in (TEST_PASSWORD, "a wrong one", "my usual phrase", code, code.replace("-", "")):
            self.assertNotIn(secret, text)

    def test_two_accounts_with_the_same_password_would_not_share_a_hash(self):
        self.finish_setup()
        first = self.appdb().execute("SELECT pw_hash, pw_salt FROM account").fetchone()
        self.c.post("/api/auth/password", json={"current": TEST_PASSWORD, "password": TEST_PASSWORD + "!", "passwordAgain": TEST_PASSWORD + "!"})
        self.c.post("/api/auth/password", json={"current": TEST_PASSWORD + "!", "password": TEST_PASSWORD, "passwordAgain": TEST_PASSWORD})
        again = self.appdb().execute("SELECT pw_hash, pw_salt FROM account").fetchone()
        self.assertNotEqual(first["pw_salt"], again["pw_salt"])
        self.assertNotEqual(first["pw_hash"], again["pw_hash"])

    def test_a_stronger_cost_is_applied_at_the_next_sign_in(self):
        self.finish_setup()
        self.app.config["AUTH_SCRYPT_N"] = SCRYPT_FAST * 2
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 200)
        self.assertEqual(json.loads(self.appdb().execute("SELECT pw_params FROM account").fetchone()[0])["n"], SCRYPT_FAST * 2)
        self.assertEqual(self.login(self.app.test_client(), username=TEST_USER, password=TEST_PASSWORD).status_code, 200)

    def test_the_audit_list_records_the_events(self):
        self.finish_setup()
        self.c.post("/api/auth/logout")
        actions = [r[0] for r in self.appdb().execute("SELECT action FROM audit ORDER BY id")]
        self.assertEqual(actions, ["login", "setup", "logout"])


class AppDatabaseTests(unittest.TestCase):
    def test_foreign_keys_are_on_and_the_schema_is_versioned(self):
        with tempfile.TemporaryDirectory() as folder:
            app = create_app(make_config(Path(folder) / "t.sqlite3"))
            with app.app_context():
                from backend.app.appdb import get_app_db
                db = get_app_db()
                self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone()[0], 1)
                self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], APP_SCHEMA_VERSION)
                self.assertEqual(db.execute("PRAGMA journal_mode").fetchone()[0], "wal")
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_a_newer_database_is_not_opened_by_an_older_app(self):
        with tempfile.TemporaryDirectory() as folder:
            db = connect(Path(folder) / "app.db")
            db.execute(f"PRAGMA user_version = {APP_SCHEMA_VERSION + 1}")
            with self.assertRaises(RuntimeError):
                migrate(db)

    def test_opening_twice_keeps_the_account(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "t.sqlite3"
            first = create_app(make_config(path))
            c = first.test_client()
            sign_in(c)
            second = create_app(make_config(path))
            r = second.test_client().post("/api/auth/login", json={"username": TEST_USER, "password": TEST_PASSWORD})
            self.assertEqual((r.status_code, r.json["mustChange"]), (200, False))
