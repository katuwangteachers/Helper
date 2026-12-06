"""devlock S5: the release file (old computer) and taking its usage counters in (new computer); a transfer code replaces a code stored for another computer."""
import json
import unittest
from datetime import date, timedelta

from .test_license_api import Base, DAY
from .test_license_check import make_code

OLD = "KTM-0A1B2-C3D4E-F5061-72839"
NEW = "KTM-AAAAA-BBBBB-CCCCC-DDDDD"


class Release(Base):
    def make_app(self, enforce=True, key=None, machine=OLD):
        from backend.app import create_app
        from .helpers import make_config
        from .test_license_check import PUB
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=machine))

    def test_the_old_computer_saves_a_release_file_with_the_license_and_the_usage(self):
        self.assertEqual(self.activate(self.code(dev=[OLD])).status_code, 200)
        r = self.c.get("/api/license/release")
        self.assertEqual(r.status_code, 200)
        d = r.json
        self.assertEqual((d["kind"], d["machineId"], d["exportedOn"]), ("katuwang-release", OLD, DAY.isoformat()))
        self.assertEqual((d["license"]["name"], d["license"]["dev"], d["license"]["expires"]), ("Juan Dela Cruz", [OLD], "2027-12-05"))
        self.assertNotIn("KTW1-", json.dumps(d), "the code itself is never put in the file")

    def test_it_works_without_a_license_and_carries_the_trial(self):
        self.c.post("/api/license/trial")
        d = self.c.get("/api/license/release").json
        self.assertIsNone(d["license"])
        self.assertEqual(d["usage"]["trial"], {"startedOn": DAY.isoformat()})

    def test_the_new_computer_takes_the_usage_in_and_cannot_use_it_to_open_anything(self):
        old_file = {"kind": "katuwang-release", "v": 1, "usage": {"trial": {"startedOn": "2026-11-01"}, "sheets": {"2026-2027/1": ["1:1", "1:2"]}},
                    "license": {"id": "k001", "name": "Maria Santos", "expires": "2027-12-05", "dev": [OLD]}}
        self.app = self.make_app(machine=NEW)
        from .helpers import signed_client
        c = signed_client(self.app)
        before = c.get("/api/license").json
        self.assertEqual(before["trial"]["state"], "available")
        r = c.post("/api/license/release", json=old_file)
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json["loaded"], r.json["trial"], r.json["sheets"]), (True, True, 2))
        after = c.get("/api/license").json
        self.assertEqual(after["trial"]["state"], "ended", "the trial of the old computer stays used")
        self.assertEqual((after["tier"], after["usage"]["sheets"]), ("free", 2))
        self.assertEqual(c.post("/api/license/trial").status_code, 409)

    def test_loading_can_only_add_never_lower(self):
        from .helpers import signed_client
        c = signed_client(self.app)
        c.post("/api/license/trial")
        r = c.post("/api/license/release", json={"kind": "katuwang-release", "usage": {"trial": {"startedOn": (DAY + timedelta(days=30)).isoformat()}, "sheets": {}}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(c.get("/api/license").json["trial"]["state"], "active")  # the earlier start (today) stays

    def test_a_wrong_file_is_refused_in_plain_words(self):
        for body in ({}, {"kind": "other", "usage": {}}, {"kind": "katuwang-release"}, {"kind": "katuwang-release", "usage": "x"}):
            r = self.c.post("/api/license/release", json=body)
            self.assertEqual((r.status_code, r.json["code"]), (400, "bad_release"))

    def test_junk_in_the_usage_is_ignored(self):
        r = self.c.post("/api/license/release", json={"kind": "katuwang-release", "usage": {"trial": "x", "sheets": {"a": "no", "b": [1, "ok"]}}})
        self.assertEqual((r.status_code, r.json["trial"], r.json["sheets"]), (200, False, 1))


class TransferCodeReplacesTheOldOne(Base):
    def make_app(self, enforce=True, key=None, machine=NEW):
        from backend.app import create_app
        from .helpers import make_config
        from .test_license_check import PUB
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=machine))

    def test_a_code_stored_for_the_old_computer_does_not_block_the_transfer_code_with_the_same_end_date(self):
        from backend.app.license_state import LICENSE_KEY
        # the app.db of the old computer was copied here: it holds a code for OLD (wrong_device on this PC)
        old_code = self.code(expires="2027-12-05", dev=[OLD], id="k001")
        with self.app.app_context():
            from backend.app.appdb import get_app_db
            from backend.app import license_state as ls
            db = get_app_db()
            ls._put(db, LICENSE_KEY, {"code": old_code, "activatedAt": "x"})
            db.commit()
        self.assertEqual(self.status()["problem"], "wrong_device")
        moved = self.activate(self.code(expires="2027-12-05", dev=[NEW], id="k002"))
        self.assertEqual(moved.status_code, 200, moved.json)
        self.assertEqual((moved.json["state"], moved.json["tier"]), ("active", "premium"))

    def test_a_code_that_is_this_computers_own_license_still_cannot_be_replaced_by_an_equal_end_date(self):
        self.assertEqual(self.activate(self.code(expires="2027-12-05", dev=[NEW], id="k001")).status_code, 200)
        r = self.activate(self.code(expires="2027-12-05", dev=[NEW], id="k002"))
        self.assertEqual((r.status_code, r.json["code"]), (409, "not_newer"))


if __name__ == "__main__":
    unittest.main()
