import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from backend.app import create_app
from .helpers import SCRYPT_FAST, signed_client

JPEG = b"\xff\xd8\xff\xe0" + b"x" * 200
PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 200
PHONE = {"REMOTE_ADDR": "192.168.1.20"}  # any device that is not this PC


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class PhoneApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.clock = Clock()
        self.app = create_app({
            "TESTING": True,
            "DATABASE": str(Path(self.temp.name) / "t.sqlite3"),
            "PHONE_CLOCK": self.clock,
            "AUTH_SCRYPT_N": SCRYPT_FAST,
        })
        self.pc = signed_client(self.app)
        self.phone = self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    # helpers
    def ticket(self, **body):
        return self.pc.post("/api/phone/ticket", json=body).json

    def join(self, **body):
        return self.phone.post("/api/phone/join", json=body, environ_base=PHONE)

    def connect(self, lang="en"):
        t = self.ticket(lang=lang)
        out = self.join(ticket=t["ticket"]).json
        return out["token"]

    def send(self, data, token, key=None, client=None):
        headers = {"Authorization": f"Bearer {token}"}
        if key:
            headers["X-Photo-Key"] = key
        return (client or self.phone).post("/api/phone/photo", data=data, headers=headers, environ_base=PHONE)

    # ticket and join
    def test_ticket_works_once_by_qr_text_or_code(self):
        t = self.ticket()
        self.assertEqual(len(t["pin"]), 6)
        self.assertEqual(t["expiresIn"], 60)
        self.assertEqual(self.join(ticket=t["ticket"]).status_code, 200)
        self.pc.post("/api/phone/disconnect")
        self.assertEqual(self.join(ticket=t["ticket"]).status_code, 403)  # already used, and the link is off again
        t2 = self.ticket()
        self.assertEqual(self.join(pin=t2["pin"]).status_code, 200)  # the 6-digit code works too

    def test_ticket_expires_after_60_seconds(self):
        t = self.ticket()
        self.clock.now += 61
        self.assertEqual(self.join(ticket=t["ticket"]).status_code, 403)  # nothing waiting: the link is off
        self.assertEqual(self.join(pin=t["pin"]).status_code, 403)

    def test_new_ticket_replaces_the_old_one(self):
        old = self.ticket()
        new = self.ticket()
        self.assertEqual(self.join(ticket=old["ticket"]).status_code, 400)
        self.assertEqual(self.join(ticket=new["ticket"]).status_code, 200)

    def test_wrong_codes_are_slowed(self):
        t = self.ticket()
        for _ in range(5):
            self.assertEqual(self.join(pin="000000" if t["pin"] != "000000" else "111111").status_code, 400)
        self.assertEqual(self.join(pin=t["pin"]).status_code, 429)  # even the right code waits
        self.clock.now += 31
        self.assertEqual(self.join(pin=t["pin"]).status_code, 200)

    def test_only_one_phone(self):
        self.connect()
        self.assertEqual(self.pc.post("/api/phone/ticket", json={}).status_code, 409)
        # a ticket made before the first phone joined cannot let a second one in
        pl = self.app.extensions["phone_link"]
        pl.ticket = {"code": "abc", "pin": "123456", "expires": self.clock.now + 30}
        self.assertEqual(self.join(ticket="abc").status_code, 409)
        self.pc.post("/api/phone/disconnect")
        self.assertTrue(self.pc.get("/api/phone/status").json["connected"] is False)
        self.assertEqual(self.pc.post("/api/phone/ticket", json={}).status_code, 200)

    # language
    def test_phone_follows_the_laptop_language(self):
        t = self.ticket(lang="fil")
        out = self.join(ticket=t["ticket"]).json
        self.assertEqual(out["lang"], "fil")
        auth = {"Authorization": f"Bearer {out['token']}"}
        self.assertEqual(self.phone.get("/api/phone/me", headers=auth, environ_base=PHONE).json["lang"], "fil")
        self.pc.post("/api/phone/lang", json={"lang": "en"})
        self.assertEqual(self.phone.get("/api/phone/me", headers=auth, environ_base=PHONE).json["lang"], "en")
        self.pc.post("/api/phone/lang", json={"lang": "klingon"})
        self.assertEqual(self.pc.get("/api/phone/status").json["lang"], "en")

    # photos
    def test_photo_goes_to_the_laptop_once_and_is_deleted_after(self):
        token = self.connect()
        self.assertEqual(self.send(JPEG, token).status_code, 200)
        self.assertEqual(self.send(PNG, token).status_code, 200)
        status = self.pc.get("/api/phone/status").json
        self.assertEqual((status["connected"], status["waiting"], status["received"]), (True, 2, 2))
        inbox = self.pc.get("/api/phone/inbox").json
        self.assertEqual(len(inbox), 2)
        first = self.pc.get(f"/api/phone/photo/{inbox[0]['id']}")
        self.assertEqual((first.status_code, first.mimetype, first.data), (200, "image/jpeg", JPEG))
        self.assertEqual(self.pc.get(f"/api/phone/photo/{inbox[1]['id']}").mimetype, "image/png")
        self.assertEqual(self.pc.delete(f"/api/phone/photo/{inbox[0]['id']}").status_code, 204)
        self.assertEqual(self.pc.get(f"/api/phone/photo/{inbox[0]['id']}").status_code, 404)
        folder = self.app.extensions["phone_link"].folder
        self.assertEqual(len(list(folder.iterdir())), 1)  # the file is gone from the disk too
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 1)

    def test_a_retry_with_the_same_key_makes_no_second_copy(self):
        token = self.connect()
        a = self.send(JPEG, token, key="abcdef123456").json
        b = self.send(JPEG, token, key="abcdef123456").json
        self.assertEqual(a["id"], b["id"])
        self.assertTrue(b["again"])
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 1)

    def test_size_limit_and_file_type(self):
        token = self.connect()
        self.assertEqual(self.send(b"GIF89a" + b"x" * 100, token).status_code, 415)
        self.assertEqual(self.send(b"%PDF-1.4 hello", token).status_code, 415)
        self.assertEqual(self.send(b"", token).status_code, 415)
        self.assertEqual(self.send(JPEG + b"x" * (15 * 1024 * 1024), token).status_code, 413)
        self.assertEqual(self.send(JPEG + b"x" * (15 * 1024 * 1024 - len(JPEG)), token).status_code, 200)  # just under
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 1)

    def test_a_wrong_or_missing_token_cannot_upload(self):
        self.connect()
        self.assertEqual(self.send(JPEG, "nope").status_code, 401)
        self.assertEqual(self.phone.post("/api/phone/photo", data=JPEG, environ_base=PHONE).status_code, 401)
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 0)

    def test_leave_and_disconnect_end_the_token(self):
        token = self.connect()
        self.assertEqual(self.phone.post("/api/phone/leave", headers={"Authorization": f"Bearer {token}"}, environ_base=PHONE).status_code, 204)
        self.assertEqual(self.send(JPEG, token).status_code, 401)
        token = self.connect()
        self.pc.post("/api/phone/disconnect")
        self.assertEqual(self.send(JPEG, token).status_code, 401)

    def test_phone_is_let_go_after_two_hours_without_a_photo(self):
        token = self.connect()
        self.clock.now += 2 * 3600 - 10
        self.assertEqual(self.send(JPEG, token).status_code, 200)  # a photo keeps it alive
        self.clock.now += 2 * 3600 - 10
        self.assertEqual(self.send(JPEG, token).status_code, 200)
        self.clock.now += 2 * 3600
        self.assertEqual(self.send(JPEG, token).status_code, 401)
        self.assertFalse(self.pc.get("/api/phone/status").json["connected"])

    def test_too_many_waiting_photos_are_refused(self):
        token = self.connect()
        with mock.patch("backend.app.phone.MAX_WAITING", 2):
            self.send(JPEG, token)
            self.send(JPEG, token)
            self.assertEqual(self.send(JPEG, token).status_code, 429)

    def test_start_up_empties_the_inbox_folder(self):
        folder = Path(self.temp.name) / "inbox"
        folder.mkdir()
        (folder / "old.jpg").write_bytes(JPEG)
        create_app({"TESTING": True, "DATABASE": str(Path(self.temp.name) / "u.sqlite3"), "PHONE_INBOX": str(folder), "AUTH_SCRYPT_N": SCRYPT_FAST})
        self.assertEqual(list(folder.iterdir()), [])

    # who may call what
    def test_laptop_only_routes_refuse_other_devices(self):
        t = self.ticket()
        token = self.connect()
        self.send(JPEG, token)
        photo_id = self.pc.get("/api/phone/inbox").json[0]["id"]
        for method, path in [
            ("post", "/api/phone/ticket"), ("get", "/api/phone/status"), ("post", "/api/phone/lang"),
            ("get", "/api/phone/inbox"), ("get", f"/api/phone/photo/{photo_id}"),
            ("delete", f"/api/phone/photo/{photo_id}"), ("post", "/api/phone/disconnect"),
        ]:
            r = getattr(self.phone, method)(path, environ_base=PHONE)
            self.assertEqual(r.status_code, 403, path)
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 1)  # nothing was touched

    def test_other_devices_cannot_use_the_database_or_the_app(self):
        self.assertEqual(self.pc.post("/api/years", json={"label": "2026-2027"}).status_code, 201)
        for method, path in [
            ("get", "/api/years"), ("get", "/api/years/1/classes"), ("delete", "/api/years/1"),
            ("post", "/api/years"), ("post", "/api/migrate/legacy"), ("get", "/api/school"), ("get", "/api/lan"), ("get", "/api/health"),
            ("get", "/"), ("get", "/index.html"), ("get", "/assets/x.js"), ("get", "/sw.js"), ("get", "/phoneX"),
        ]:
            r = getattr(self.phone, method)(path, environ_base=PHONE)
            self.assertEqual(r.status_code, 403, path)
        self.assertEqual(self.phone.get("/phone/../api/years", environ_base=PHONE).status_code, 403)  # link off
        self.ticket()
        self.assertEqual(self.phone.get("/phone/../api/years", environ_base=PHONE).status_code, 404)  # link on: still never served
        self.assertIn(b"Open this on the computer", self.phone.get("/", environ_base=PHONE).data)
        self.assertEqual(len(self.pc.get("/api/years").json["years"]), 1)  # still all there
        self.assertEqual(self.pc.get("/api/health").status_code, 200)

    def test_this_pc_keeps_everything(self):
        for ip in ("127.0.0.1", "::1"):
            r = self.pc.get("/api/years", environ_base={"REMOTE_ADDR": ip})
            self.assertEqual(r.status_code, 200, ip)

    def test_a_forged_forwarding_header_does_not_make_a_phone_the_pc(self):
        r = self.phone.get("/api/years", environ_base=PHONE, headers={"X-Forwarded-For": "127.0.0.1", "Host": "127.0.0.1:5000"})
        self.assertEqual(r.status_code, 403)

    def test_phone_page_files_open_for_other_devices(self):
        self.ticket()  # the link is on only while the teacher has opened it
        page = self.phone.get("/phone", environ_base=PHONE)
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"/phone/phone.js", page.data)
        self.assertEqual(page.headers["Cache-Control"], "no-store")
        for name, kind in [("phone.js", "javascript"), ("phone.css", "css")]:
            r = self.phone.get(f"/phone/{name}", environ_base=PHONE)
            self.assertEqual(r.status_code, 200, name)
            self.assertIn(kind, r.mimetype)
        self.assertEqual(self.phone.get("/phone/secret.txt", environ_base=PHONE).status_code, 404)
        self.assertEqual(self.phone.get("/phone/..%2Fphone.py", environ_base=PHONE).status_code, 404)

    def test_the_phone_link_is_off_until_the_teacher_opens_it_and_off_again_after(self):
        for path in ("/phone", "/phone/phone.js", "/phone/phone.css"):
            self.assertEqual(self.phone.get(path, environ_base=PHONE).status_code, 403, path)  # off at start
        self.assertIn(b"Open this on the computer", self.phone.get("/phone", environ_base=PHONE).data)
        self.assertEqual(self.join(pin="123456").status_code, 403)
        t = self.ticket()
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 200)  # a ticket is waiting: on
        token = self.join(ticket=t["ticket"]).json["token"]
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 200)  # a phone is connected: on
        self.assertEqual(self.send(JPEG, token).status_code, 200)
        self.pc.post("/api/phone/disconnect")
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 403)  # disconnected: off again
        self.assertEqual(self.send(JPEG, token).status_code, 401)  # the old token tells the phone "connection lost"
        self.ticket()
        self.clock.now += 61
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 403)  # an unused ticket runs out: off
        token = self.connect()
        self.clock.now += 2 * 60 * 60 + 1
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 403)  # idle two hours: off
        self.assertEqual(self.pc.get("/api/years", environ_base={"REMOTE_ADDR": "127.0.0.1"}).status_code, 200)  # this PC never affected

    def test_old_open_behaviour_can_be_switched_back_on_but_laptop_routes_stay_closed(self):
        with mock.patch.dict(os.environ, {"KATUWANG_LAN_APP": "1"}):
            # the LAN switch opens the app to other devices, but they still have to sign in
            self.assertEqual(self.phone.get("/api/years", environ_base=PHONE).status_code, 401)
            self.assertEqual(self.pc.get("/api/years", environ_base=PHONE).status_code, 200)
            self.assertEqual(self.phone.get("/api/phone/status", environ_base=PHONE).status_code, 403)


class PhonePageTextTests(unittest.TestCase):
    def test_english_and_filipino_have_the_same_texts_and_every_data_t_is_defined(self):
        import re
        folder = Path(__file__).resolve().parents[1] / "app" / "phone_page"
        js = (folder / "phone.js").read_text(encoding="utf-8")
        html = (folder / "phone.html").read_text(encoding="utf-8")
        block = {}
        for lang in ("en", "fil"):
            start = js.index(f"    {lang}: {{")
            end = js.index("\n    }", start)
            block[lang] = set(re.findall(r"(\w+): '", js[start:end]))
        self.assertEqual(block["en"], block["fil"])
        for key in re.findall(r'data-t="(\w+)"', html):
            self.assertIn(key, block["en"], key)
        for key in re.findall(r"\bt\('(\w+)'", js):
            self.assertIn(key, block["en"], key)


if __name__ == "__main__":
    unittest.main()
