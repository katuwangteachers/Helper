"""devlock S1: the Machine ID, the optional signed "dev" field, wrong_device in status(), and the license request card's route."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from backend.app import create_app, ed25519, license_check as lc, machine_id as mid
from backend.app.backup import EXTRA_SETTINGS
from backend.app.appdata import SETTING_KEYS
from backend.app.license_state import REQUEST_KEY

from .helpers import make_config, signed_client
from .test_license_api import Base, DAY
from .test_license_check import OTHER, PUB, SECRET, make_code

A = "KTM-0A1B2-C3D4E-F5061-72839"
B = "KTM-AAAAA-BBBBB-CCCCC-DDDDD"
C = "KTM-11111-22222-33333-44444"


class MachineId(unittest.TestCase):
    def test_stable_and_different_for_different_sources(self):
        one, two = mid.from_source("guid", "GUID-ONE"), mid.from_source("guid", "GUID-TWO")
        self.assertEqual(one, mid.from_source("guid", "guid-one"), "case of the source text does not matter")
        self.assertNotEqual(one, two)
        self.assertNotEqual(mid.from_source("guid", "x"), mid.from_source("volume", "x"))

    def test_shape_and_the_raw_guid_never_appears(self):
        guid = "4c4c4544-0042-5310-8039-b4c04f4d4e32"
        shown = mid.from_source("guid", guid)
        self.assertTrue(mid.is_valid(shown))
        self.assertRegex(shown, r"^KTM-[0-9A-F]{5}(-[0-9A-F]{5}){3}$")
        flat = guid.replace("-", "").lower()
        self.assertNotIn(flat[:8], shown.replace("-", "").lower())
        self.assertNotIn(guid, shown)

    def test_normalize_forgives_typing(self):
        self.assertEqual(mid.normalize(" ktm-0a1b2 c3d4e-f5061-72839 \n"), A)
        self.assertEqual(mid.normalize("0A1B2C3D4EF506172839"), A)
        for bad in ("", None, "KTM-123", "KTM-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ", "0A1B2C3D4EF50617283"):
            self.assertIsNone(mid.normalize(bad))

    def test_this_pc_gives_the_same_id_twice(self):
        mid.compute.cache_clear()
        first = mid.compute()
        mid.compute.cache_clear()
        self.assertEqual(first, mid.compute())
        if first[0]:
            self.assertTrue(mid.is_valid(first[0]))

    def test_config_override_for_tests_and_unreadable(self):
        self.assertEqual(mid.current({"MACHINE_ID": A}), A)
        self.assertIsNone(mid.current({"MACHINE_ID": ""}))

    def test_windows_falls_back_to_volume_and_name_then_gives_up(self):
        with mock.patch.object(mid.os, "name", "nt"), mock.patch.object(mid, "_registry_guid", side_effect=OSError), \
                mock.patch.object(mid, "_volume_serial", return_value="1a2b3c4d"), mock.patch.dict(mid.os.environ, {"COMPUTERNAME": "PC-01"}):
            mid.compute.cache_clear()
            got, source = mid.compute()
            self.assertEqual(source, "volume")
            self.assertTrue(mid.is_valid(got))
        with mock.patch.object(mid.os, "name", "nt"), mock.patch.object(mid, "_registry_guid", side_effect=OSError), mock.patch.object(mid, "_volume_serial", return_value=None):
            mid.compute.cache_clear()
            self.assertEqual(mid.compute(), (None, ""))
        with mock.patch.object(mid.os, "name", "nt"), mock.patch.object(mid, "_registry_guid", return_value="abc-guid"):
            mid.compute.cache_clear()
            self.assertEqual(mid.compute()[1], "guid")
        mid.compute.cache_clear()


class DevField(unittest.TestCase):
    def test_old_code_has_no_dev(self):
        self.assertNotIn("dev", lc.read(make_code(), PUB))

    def test_exactly_one_id_reads(self):
        self.assertEqual(lc.read(make_code(dev=[A]), PUB)["dev"], [A])
        self.assertEqual(lc.MAX_DEVICES, 1)

    def test_bad_lists_are_refused(self):
        for bad in ([], [A, B], [A, B, C], [A, A], ["KTM-123"], [A.lower()], "KTM", [5], {"a": 1}, [None]):
            with self.assertRaises(lc.LicenseError, msg=repr(bad)) as ctx:
                lc.read(make_code(dev=bad), PUB)
            self.assertEqual(ctx.exception.code, "bad_fields")

    def test_dev_cannot_be_added_or_changed_after_signing(self):
        code = make_code()
        body, sig = code[len(lc.PREFIX):].split(".")
        forged = json.loads(lc._b64decode(body)) | {"dev": [A]}
        tampered = lc.PREFIX + lc.b64encode(json.dumps(forged, separators=(",", ":")).encode()) + "." + sig
        with self.assertRaises(lc.LicenseError) as ctx:
            lc.read(tampered, PUB)
        self.assertEqual(ctx.exception.code, "bad_signature")
        bound = make_code(dev=[A])
        body, sig = bound[len(lc.PREFIX):].split(".")
        swapped = json.loads(lc._b64decode(body)) | {"dev": [B]}
        with self.assertRaises(lc.LicenseError) as ctx:
            lc.read(lc.PREFIX + lc.b64encode(json.dumps(swapped, separators=(",", ":")).encode()) + "." + sig, PUB)
        self.assertEqual(ctx.exception.code, "bad_signature")


class Bound(Base):
    def make_app(self, enforce=True, key=PUB, machine=A, **extra):
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=key.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=machine, **extra))

    def reopen(self, machine, **extra):
        """The same app.db on another PC: a new app with the same database file and another Machine ID."""
        self.app = self.make_app(machine=machine, **extra)
        self.c = signed_client(self.app)

    def test_works_on_the_named_pc(self):
        self.assertEqual(self.activate(self.code(dev=[A])).status_code, 200)
        st = self.status()
        self.assertEqual((st["tier"], st["state"], st["problem"], st["machineId"]), ("premium", "active", "", A))

    def test_a_code_with_two_ids_is_refused_one_computer_only(self):
        r = self.activate(self.code(dev=[A, B]))
        self.assertEqual((r.status_code, r.json["code"]), (400, "bad_fields"))
        self.assertEqual(self.status()["tier"], "free")

    def test_activation_on_the_wrong_pc_is_refused_with_words(self):
        r = self.activate(self.code(dev=[B]))
        self.assertEqual((r.status_code, r.json["code"]), (400, "wrong_device"))
        self.assertIn("Machine ID", r.json["error"])
        self.assertEqual(self.status()["state"], "none", "nothing was stored")

    def test_copying_app_db_to_another_pc_does_not_keep_premium(self):
        self.assertEqual(self.activate(self.code(dev=[A])).status_code, 200)
        self.reopen(B)
        st = self.status()
        self.assertEqual((st["tier"], st["tierSource"], st["state"], st["problem"], st["licensee"]), ("free", "none", "invalid", "wrong_device", None))
        self.assertEqual(st["machineId"], B)
        self.assertEqual(self.write().status_code, 200, "nothing is locked or deleted: Free keeps the records")
        self.reopen(A)
        self.assertEqual(self.status()["tier"], "premium", "back on the right PC the stored code works again")

    def test_a_pc_that_cannot_be_identified_does_not_open_a_bound_code(self):
        self.assertEqual(self.activate(self.code(dev=[A])).status_code, 200)
        self.reopen("")
        st = self.status()
        self.assertEqual((st["tier"], st["problem"], st["machineId"]), ("free", "wrong_device", ""))

    def test_old_unbound_code_is_refused_by_default_d4(self):
        """The shipped default: a code without "dev" does not open Premium, on any PC (D4 decided: nothing was sold before devlock)."""
        from backend.app import license_state
        self.assertFalse(license_state.ALLOW_UNBOUND)
        app = create_app({"TESTING": True, "DATABASE": str(self.db), "AUTH_SCRYPT_N": 16, "LICENSE_ENFORCE": True, "LICENSE_PUBLIC_KEY": PUB.hex(),
                          "LICENSE_TODAY": lambda: self.day, "MACHINE_ID": A})  # no LICENSE_ALLOW_UNBOUND: what the shipped app does
        c = signed_client(app)
        r = c.post("/api/license/activate", json={"code": self.code()})
        self.assertEqual((r.status_code, r.json["code"]), (400, "unbound_code"))
        self.assertIn("older version", r.json["error"])
        self.assertEqual(c.get("/api/license").json["tier"], "free")

    def test_a_stored_unbound_code_stops_working(self):
        """A code stored by an older build (allowed then) is Free with problem unbound_code once the default applies."""
        self.app = self.make_app(LICENSE_ALLOW_UNBOUND=True)
        self.c = signed_client(self.app)
        self.assertEqual(self.activate(self.code()).status_code, 200)
        self.assertEqual(self.status()["tier"], "premium")
        self.app = self.make_app(LICENSE_ALLOW_UNBOUND=False)
        self.c = signed_client(self.app)
        st = self.status()
        self.assertEqual((st["tier"], st["state"], st["problem"], st["licensee"]), ("free", "invalid", "unbound_code", None))

    def test_tampered_database_value_cannot_make_a_code_work(self):
        """The Machine ID is never read from app.db: a stored code is judged against this PC each time."""
        self.assertEqual(self.activate(self.code(dev=[A])).status_code, 200)
        self.reopen(B)
        with self.app.app_context():
            from backend.app.appdb import get_app_db
            db = get_app_db()
            db.execute("INSERT INTO setting(key, value) VALUES ('machineId', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(A),))
            db.commit()
        self.assertEqual(self.status()["problem"], "wrong_device")


class RequestCard(Base):
    def make_app(self, enforce=True, key=PUB, **extra):
        return create_app(make_config(self.db, LICENSE_ENFORCE=enforce, LICENSE_PUBLIC_KEY=key.hex(), LICENSE_TODAY=lambda: self.day, MACHINE_ID=A, **extra))

    def test_machine_id_is_found_by_the_app(self):
        r = self.c.get("/api/license/request").json
        self.assertEqual((r["machineId"], r["machineIdFound"], r["email"]), (A, True, ""))
        self.assertIn("name", r)
        self.assertIn("appVersion", r)

    def test_name_starts_from_the_school_profile_then_the_saved_one_wins(self):
        self.assertEqual(self.c.put("/api/school", json={"schoolName": "Sampaguita Elementary School"}).status_code, 200)
        self.assertEqual(self.c.get("/api/license/request").json["name"], "Sampaguita Elementary School")
        r = self.c.put("/api/license/request", json={"name": "  Maria   Reyes ", "email": " maria@example.com "})
        self.assertEqual((r.status_code, r.json), (200, {"name": "Maria Reyes", "email": "maria@example.com"}))
        got = self.c.get("/api/license/request").json
        self.assertEqual((got["name"], got["email"]), ("Maria Reyes", "maria@example.com"))

    def test_saved_name_can_be_cleared_without_falling_back_to_the_school(self):
        self.c.put("/api/school", json={"schoolName": "Sampaguita Elementary School"})
        self.c.put("/api/license/request", json={"name": "", "email": ""})
        self.assertEqual(self.c.get("/api/license/request").json["name"], "")

    def test_bad_email_or_long_name_is_refused(self):
        for body in ({"name": "A", "email": "nope"}, {"name": "A", "email": "a@b"}, {"name": "x" * 121, "email": ""}, {"name": 5, "email": ""}):
            r = self.c.put("/api/license/request", json=body)
            self.assertEqual((r.status_code, r.json["code"]), (400, "invalid"), body)

    def test_machine_id_not_found_is_said_plainly(self):
        app = create_app(make_config(self.db, LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), MACHINE_ID=""))
        r = signed_client(app).get("/api/license/request").json
        self.assertEqual((r["machineId"], r["machineIdFound"]), ("", False))

    def test_kept_outside_the_settings_and_backup_lists(self):
        self.assertNotIn(REQUEST_KEY, SETTING_KEYS)
        self.assertNotIn(REQUEST_KEY, EXTRA_SETTINGS)
        self.assertEqual(self.c.put(f"/api/settings/{REQUEST_KEY}", json={"value": 1}).status_code, 400)

    def test_needs_a_session(self):
        r = self.app.test_client().get("/api/license/request")
        self.assertIn(r.status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
