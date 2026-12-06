import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.phone_remote import COMMANDS, MAX_QUEUE, clean_state
from .helpers import SCRYPT_FAST, signed_client

PHONE = {"REMOTE_ADDR": "192.168.1.20"}  # any device that is not this PC

STATE = {
    "screen": "pick", "total": 30, "active": 28, "left": 12, "canPick": True, "canPutBack": True, "canStartOver": True,
    "canPreview": True, "repeats": False, "playing": False, "speed": "fast", "skin": "slot",
    "skins": [{"id": "instant", "name": "Instant"}, {"id": "slot", "name": "Slot machine"}],
    "gskins": [{"id": "deal", "name": "Card deal"}], "gskin": "deal", "gmode": "number", "groupN": 4,
    "result": "Maria Santos", "showResult": False, "items": ["Maria Santos", "Jose Rizal"], "secret": "x",
}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class PhoneRemoteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.clock = Clock()
        self.app = create_app({
            "TESTING": True, "DATABASE": str(Path(self.temp.name) / "t.sqlite3"),
            "PHONE_CLOCK": self.clock, "AUTH_SCRYPT_N": SCRYPT_FAST,
        })
        self.pc = signed_client(self.app)
        self.phone = self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    # helpers
    def connect(self):
        t = self.pc.post("/api/phone/ticket", json={}).json
        self.token = self.phone.post("/api/phone/join", json={"ticket": t["ticket"]}, environ_base=PHONE).json["token"]
        return self.token

    def auth(self):
        return {"Authorization": f"Bearer {self.token}"}

    def publish(self, **changes):
        return self.pc.post("/api/phone/remote/publish", json={**STATE, **changes})

    def tap(self, cmd, value=None, token=None):
        body = {"cmd": cmd} if value is None else {"cmd": cmd, "value": value}
        headers = {"Authorization": f"Bearer {token or self.token}"}
        return self.phone.post("/api/phone/remote/command", json=body, headers=headers, environ_base=PHONE)

    def state(self):
        return self.phone.get("/api/phone/remote/state", headers=self.auth(), environ_base=PHONE)

    def commands(self):
        return self.pc.get("/api/phone/remote/commands").json["commands"]

    # state: PC to phone
    def test_the_phone_sees_what_the_page_published_and_nothing_more(self):
        self.connect()
        self.assertEqual(self.publish().json["connected"], True)
        out = self.state().json
        self.assertTrue(out["fresh"])
        s = out["state"]
        self.assertEqual((s["screen"], s["total"], s["active"], s["left"], s["speed"], s["skin"]), ("pick", 30, 28, 12, "fast", "slot"))
        self.assertEqual(s["skins"][1], {"id": "slot", "name": "Slot machine"})
        self.assertNotIn("items", s)
        self.assertNotIn("secret", s)
        self.assertEqual(s["result"], "")  # showResult is off: no item text
        self.assertNotIn("Maria", str(out))

    def test_the_result_text_goes_to_the_phone_only_when_the_page_says_so(self):
        self.connect()
        self.publish(showResult=True)
        self.assertEqual(self.state().json["state"]["result"], "Maria Santos")
        self.publish(showResult="yes", result="x" * 200)  # only a real true counts
        self.assertEqual(self.state().json["state"]["result"], "")
        self.publish(showResult=True, result="x" * 200)
        self.assertEqual(len(self.state().json["state"]["result"]), 60)

    def test_numbers_words_and_lists_are_cleaned(self):
        s = clean_state({"screen": "groups", "total": 99999, "left": -5, "groupN": "7", "speed": "warp", "gmode": "x", "skin": "nope",
                         "skins": [{"id": "a b"}, {"id": "ok", "name": "N" * 99}, "junk"] + [{"id": f"s{i}"} for i in range(40)]})
        self.assertEqual((s["total"], s["left"], s["groupN"], s["speed"], s["gmode"], s["skin"]), (500, 0, 0, "normal", "size", ""))
        self.assertEqual(len(s["skins"]), 20)
        self.assertEqual(s["skins"][0], {"id": "ok", "name": "N" * 30})
        self.assertIsNone(clean_state({"screen": "other"}))
        self.assertIsNone(clean_state([1, 2]))

    def test_a_bad_or_huge_state_is_refused(self):
        self.connect()
        self.assertEqual(self.pc.post("/api/phone/remote/publish", json={"screen": "x"}).status_code, 400)
        self.assertEqual(self.pc.post("/api/phone/remote/publish", data=b"not json", content_type="application/json").status_code, 400)
        self.assertEqual(self.publish(total=1, junk="y" * 20000).status_code, 413)

    def test_without_a_phone_nothing_is_kept(self):
        r = self.publish()
        self.assertEqual(r.json, {"connected": False})
        self.assertIsNone(self.app.extensions["phone_link"].remote["state"])
        self.assertEqual(self.pc.get("/api/phone/remote/commands").json, {"connected": False, "commands": []})

    def test_the_state_goes_stale_after_five_seconds(self):
        self.connect()
        self.publish()
        self.clock.now += 4
        self.assertTrue(self.state().json["fresh"])
        self.clock.now += 2
        out = self.state().json
        self.assertFalse(out["fresh"])
        self.assertIsNone(out["state"])
        self.assertEqual(self.tap("pick").status_code, 409)  # the picker page is not open: the tap is refused, not queued
        self.assertEqual(self.commands(), [])

    # commands: phone to PC
    def test_taps_reach_the_page_once_in_order(self):
        self.connect()
        self.publish()
        self.assertEqual(self.tap("pick").status_code, 200)
        self.assertEqual(self.tap("setSpeed", "slow").status_code, 200)
        self.assertEqual(self.tap("setGroupN", 6).status_code, 200)
        got = self.commands()
        self.assertEqual([(c["cmd"], c["value"]) for c in got], [("pick", None), ("setSpeed", "slow"), ("setGroupN", 6)])
        self.assertEqual([c["id"] for c in got], [1, 2, 3])
        self.assertEqual(self.commands(), [])  # read and cleared

    def test_only_the_fixed_list_works_and_values_are_checked(self):
        self.connect()
        self.publish()
        for cmd in COMMANDS:
            value = {"": None, "screen": "groups", "speed": "slow", "skin": "slot", "gskin": "deal", "gmode": "size", "number": 3}[COMMANDS[cmd]]
            self.assertEqual(self.tap(cmd, value).status_code, 200, cmd)
        self.commands()
        for cmd, value in [
            ("format", None), ("pick; drop", None), ("", None), (None, None), ("setSpeed", "warp"), ("setSpeed", None), ("setScreen", "home"),
            ("setSkin", "gacha"), ("setSkin", "../x"), ("setGroupSkin", "slot"), ("setGroupMode", "random"),
            ("setGroupN", "5"), ("setGroupN", True), ("setGroupN", 2.5), ("setGroupN", None), ("setSkin", ["slot"]),
        ]:
            r = self.phone.post("/api/phone/remote/command", json={"cmd": cmd, "value": value}, headers=self.auth(), environ_base=PHONE)
            self.assertEqual(r.status_code, 400, (cmd, value))
        self.assertEqual(self.commands(), [])  # nothing bad was queued

    def test_numbers_are_clamped(self):
        self.connect()
        self.publish()
        self.tap("setGroupN", 100000)
        self.tap("setGroupN", -4)
        self.assertEqual([c["value"] for c in self.commands()], [500, 1])

    def test_a_late_tap_is_dropped(self):
        self.connect()
        self.publish()
        self.tap("pick")
        self.clock.now += 11
        self.assertEqual(self.commands(), [])

    def test_too_many_waiting_taps_are_refused(self):
        self.connect()
        self.publish()
        for _ in range(MAX_QUEUE):
            self.assertEqual(self.tap("pick").status_code, 200)
        self.assertEqual(self.tap("pick").status_code, 429)
        self.assertEqual(len(self.commands()), MAX_QUEUE)
        self.assertEqual(self.tap("pick").status_code, 200)

    def test_a_bad_body_is_refused(self):
        self.connect()
        self.publish()
        r = self.phone.post("/api/phone/remote/command", data=b"{{", content_type="application/json", headers=self.auth(), environ_base=PHONE)
        self.assertEqual(r.status_code, 400)
        r = self.phone.post("/api/phone/remote/command", data=b"x" * 20000, content_type="application/json", headers=self.auth(), environ_base=PHONE)
        self.assertEqual(r.status_code, 413)

    # who may call what
    def test_a_wrong_or_missing_token_cannot_use_the_remote(self):
        self.connect()
        self.publish()
        self.assertEqual(self.tap("pick", token="nope").status_code, 401)
        self.assertEqual(self.phone.post("/api/phone/remote/command", json={"cmd": "pick"}, environ_base=PHONE).status_code, 401)
        self.assertEqual(self.phone.get("/api/phone/remote/state", environ_base=PHONE).status_code, 401)
        self.assertEqual(self.phone.get("/api/phone/remote/state", headers={"Authorization": "Bearer nope"}, environ_base=PHONE).status_code, 401)
        self.assertEqual(self.commands(), [])

    def test_the_pc_routes_refuse_other_devices(self):
        self.connect()
        self.publish()
        self.tap("pick")
        for method, path in [("post", "/api/phone/remote/publish"), ("get", "/api/phone/remote/commands")]:
            r = getattr(self.phone, method)(path, json=STATE, headers=self.auth(), environ_base=PHONE)
            self.assertEqual(r.status_code, 403, path)
        self.assertEqual(len(self.commands()), 1)  # the phone could not take the taps

    def test_the_pc_routes_need_the_teacher_signed_in(self):
        self.connect()
        stranger = self.app.test_client()  # this PC, but not signed in
        self.assertEqual(stranger.post("/api/phone/remote/publish", json=STATE).status_code, 401)
        self.assertEqual(stranger.get("/api/phone/remote/commands").status_code, 401)

    def test_the_link_stays_off_for_the_remote_too(self):
        token = self.connect()
        self.publish()
        self.pc.post("/api/phone/disconnect")
        for r in (self.tap("pick", token=token), self.phone.get("/api/phone/remote/state", headers={"Authorization": f"Bearer {token}"}, environ_base=PHONE)):
            self.assertEqual(r.status_code, 401)  # "connection lost"
        self.assertEqual(self.phone.get("/phone", environ_base=PHONE).status_code, 403)

    def test_a_new_phone_starts_clean(self):
        self.connect()
        self.publish()
        self.tap("pick")
        self.pc.post("/api/phone/disconnect")
        r = self.pc.get("/api/phone/remote/commands")
        self.assertEqual(r.json, {"connected": False, "commands": []})
        self.connect()
        self.assertEqual(self.commands(), [])  # the old tap did not survive
        self.assertFalse(self.state().json["fresh"])  # the old state did not either

    def test_leaving_clears_the_remote(self):
        self.connect()
        self.publish()
        self.phone.post("/api/phone/leave", headers=self.auth(), environ_base=PHONE)
        link = self.app.extensions["phone_link"]
        self.assertEqual((link.remote["state"], link.remote["commands"]), (None, []))

    # the 2-hour idle timer
    def test_a_tap_keeps_the_phone_connected_but_watching_does_not(self):
        self.connect()
        for _ in range(3):
            self.clock.now += 2 * 3600 - 10
            self.publish()
            self.assertEqual(self.tap("pick").status_code, 200)  # each tap restarts the 2 hours
        self.assertTrue(self.pc.get("/api/phone/status").json["connected"])
        self.clock.now += 3600
        for _ in range(3):
            self.publish()
            self.assertEqual(self.state().status_code, 200)
            self.clock.now += 1500
        self.assertEqual(self.state().status_code, 401)  # only watching: let go after 2 hours without a tap or a photo
        self.assertFalse(self.pc.get("/api/phone/status").json["connected"])
        link = self.app.extensions["phone_link"]
        self.assertEqual((link.remote["state"], link.remote["commands"]), (None, []))

    def test_photos_still_work_beside_the_remote(self):
        self.connect()
        self.publish()
        jpeg = b"\xff\xd8\xff\xe0" + b"x" * 50
        self.assertEqual(self.phone.post("/api/phone/photo", data=jpeg, headers=self.auth(), environ_base=PHONE).status_code, 200)
        self.tap("pick")
        self.assertEqual(self.pc.get("/api/phone/status").json["waiting"], 1)
        self.assertEqual(len(self.commands()), 1)


if __name__ == "__main__":
    unittest.main()
