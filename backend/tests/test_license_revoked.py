"""devlock S8: the app reads the signed revocation list. A code that was moved stops opening Premium on the old computer; everything else is unchanged."""
import json
import unittest
from datetime import date, timedelta

from backend.app import ed25519, revocation

from .test_license_api import Base, DAY
from .test_license_check import SECRET, make_code

OLD = "KTM-0A1B2-C3D4E-F5061-72839"
OTHER = bytes(range(1, 33))


def listing(entries, today=DAY, secret=SECRET):
    return revocation.sign(secret, entries, today)


class Revoked(Base):
    def make_app(self, enforce=True, key=None, machine=OLD):
        from backend.app import create_app
        from .helpers import make_config
        from .test_license_check import PUB
        self.fetched = []
        self.answer = None

        def fetch():
            self.fetched.append(1)
            if isinstance(self.answer, Exception):
                raise self.answer
            return self.answer
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=machine, LICENSE_REVOKED_FETCH=fetch))

    def check(self):
        return self.c.post("/api/license/revocation").json

    def test_a_moved_code_drops_to_free_with_the_moved_message(self):
        self.activate(self.code(dev=[OLD]))
        self.assertEqual(self.status()["tier"], "premium")
        self.answer = listing([{"id": "k001", "dev": OLD}])
        r = self.check()
        self.assertEqual((r["result"], r["changed"]), ("updated", True))
        st = self.status()
        self.assertEqual((st["tier"], st["problem"], st["state"]), ("free", "moved", "invalid"))
        self.assertIsNone(st["licensee"])

    def test_the_new_code_on_the_new_computer_is_not_touched(self):
        self.activate(self.code(dev=[OLD]))
        self.answer = listing([{"id": "k009", "dev": OLD}, {"id": "k001", "dev": "KTM-AAAAA-BBBBB-CCCCC-DDDDD"}])
        self.assertEqual(self.check()["result"], "updated")
        self.assertEqual((self.status()["tier"], self.status()["problem"]), ("premium", ""))

    def test_a_list_with_a_wrong_signature_is_ignored(self):
        self.activate(self.code(dev=[OLD]))
        self.answer = listing([{"id": "k001", "dev": OLD}], secret=OTHER)
        self.assertEqual(self.check()["result"], "refused")
        self.assertEqual(self.status()["tier"], "premium")
        doc = json.loads(listing([]))
        doc["entries"] = [{"id": "k001", "dev": OLD}]
        self.answer = json.dumps(doc)
        self.assertEqual(self.check()["result"], "refused")  # an edited list does not check either
        self.assertEqual(self.status()["tier"], "premium")

    def test_offline_changes_nothing_and_is_tried_again_at_once(self):
        self.activate(self.code(dev=[OLD]))
        self.answer = OSError("no internet")
        self.assertEqual(self.check()["result"], "offline")
        self.assertEqual(self.check()["result"], "offline")
        self.assertEqual(len(self.fetched), 2)
        self.assertEqual(self.status()["tier"], "premium")

    def test_a_known_list_keeps_working_while_offline(self):
        self.activate(self.code(dev=[OLD]))
        self.answer = listing([{"id": "k001", "dev": OLD}])
        self.check()
        self.day = DAY + timedelta(days=1)
        self.answer = OSError("no internet")
        self.assertEqual(self.check()["result"], "offline")
        self.assertEqual(self.status()["problem"], "moved")

    def test_at_most_one_fetch_a_day(self):
        self.answer = listing([])
        self.check(); self.check()
        self.assertEqual(len(self.fetched), 1)
        self.day = DAY + timedelta(days=1)
        self.check()
        self.assertEqual(len(self.fetched), 2)

    def test_an_older_list_cannot_give_back_what_a_newer_one_took(self):
        self.activate(self.code(dev=[OLD]))
        self.answer = listing([{"id": "k001", "dev": OLD}], today=DAY + timedelta(days=5))
        self.check()
        self.day = DAY + timedelta(days=1)
        self.answer = listing([], today=DAY)
        self.assertEqual(self.check()["result"], "refused")
        self.assertEqual(self.status()["problem"], "moved")

    def test_nothing_published_yet_means_nothing_revoked(self):
        from backend.app.revocation_net import NotPublished
        self.activate(self.code(dev=[OLD]))
        self.answer = NotPublished()
        self.assertEqual(self.check()["result"], "same")
        self.assertEqual(self.status()["tier"], "premium")

    def test_the_stored_list_is_outside_settings_and_checked_again_each_time(self):
        from backend.app.appdata import SETTING_KEYS
        self.assertNotIn("licenseRevoked", SETTING_KEYS)
        self.activate(self.code(dev=[OLD]))
        self.answer = listing([{"id": "k001", "dev": OLD}])
        self.check()
        from backend.app.appdb import get_app_db
        with self.app.app_context():
            db = get_app_db()
            rec = json.loads(db.execute("SELECT value FROM setting WHERE key='licenseRevoked'").fetchone()["value"])
            rec["text"] = rec["text"].replace('"k001"', '"k777"')  # edited by hand
            db.execute("UPDATE setting SET value=? WHERE key='licenseRevoked'", (json.dumps(rec),))
            db.commit()
        self.assertEqual(self.status()["problem"], "")  # the edited copy does not check, so it is not used

    def test_the_offline_switch_stops_the_request(self):
        import os
        from unittest import mock
        from backend.app import create_app
        from .helpers import make_config, signed_client
        from .test_license_check import PUB
        import backend.app.revocation_net as net
        app = create_app(make_config(self.db, LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=OLD))
        with mock.patch.object(net, "configured", return_value=True), mock.patch.object(net, "fetch_text", side_effect=AssertionError("must not ask")), \
                mock.patch.dict(os.environ, {"KATUWANG_UPDATE": "off"}):
            self.assertEqual(signed_client(app).post("/api/license/revocation").json["result"], "skipped")

    def test_no_repo_set_means_no_request(self):
        from backend.app import create_app
        from .helpers import make_config, signed_client
        from .test_license_check import PUB
        app = create_app(make_config(self.db, LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=OLD))
        self.assertEqual(signed_client(app).post("/api/license/revocation").json["result"], "skipped")


if __name__ == "__main__":
    unittest.main()
