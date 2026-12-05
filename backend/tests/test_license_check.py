"""license S1: the license code is read and checked offline. Own key pairs are made here; the app's real public key is a placeholder."""
import json
import unittest
from datetime import date

from backend.app import ed25519, license_check as lc

SECRET = bytes(range(32))
OTHER = bytes(range(1, 33))
PUB = ed25519.public_key(SECRET)


def make_code(secret=SECRET, **fields):
    data = {"v": 1, "id": "k001", "name": "Juan Dela Cruz", "plan": "yearly", "issued": "2026-12-05", "expires": "2027-12-05"}
    data.update(fields)
    payload = json.dumps(data, separators=(",", ":")).encode()
    return lc.PREFIX + lc.b64encode(payload) + "." + lc.b64encode(ed25519.sign(secret, payload))


class Ed25519(unittest.TestCase):
    def test_rfc8032_vector_1(self):
        secret = bytes.fromhex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")
        pub = bytes.fromhex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a")
        sig = bytes.fromhex("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b")
        self.assertEqual(ed25519.public_key(secret), pub)
        self.assertEqual(ed25519.sign(secret, b""), sig)
        self.assertTrue(ed25519.verify(pub, b"", sig))

    def test_rfc8032_vector_2(self):
        secret = bytes.fromhex("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb")
        pub = bytes.fromhex("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c")
        sig = bytes.fromhex("92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00")
        self.assertEqual(ed25519.public_key(secret), pub)
        self.assertTrue(ed25519.verify(pub, bytes.fromhex("72"), sig))

    def test_bad_input_is_false_not_an_error(self):
        self.assertFalse(ed25519.verify(b"short", b"m", b"x" * 64))
        self.assertFalse(ed25519.verify(PUB, b"m", b"x" * 10))
        self.assertFalse(ed25519.verify(PUB, b"m", b"\xff" * 64))
        self.assertFalse(ed25519.verify(b"\xff" * 32, b"m", ed25519.sign(SECRET, b"m")))

    def test_matches_the_cryptography_package_when_it_is_installed(self):
        try:
            from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        except ImportError:
            self.skipTest("cryptography not installed")
        ref = Ed25519PrivateKey.from_private_bytes(SECRET)
        self.assertEqual(ref.sign(b"hello"), ed25519.sign(SECRET, b"hello"))


class Read(unittest.TestCase):
    def test_good_code(self):
        info = lc.read(make_code(), PUB)
        self.assertEqual(info, {"id": "k001", "name": "Juan Dela Cruz", "plan": "yearly", "issued": "2026-12-05", "expires": "2027-12-05"})

    def test_pasted_spaces_and_line_breaks_are_ignored(self):
        code = make_code()
        pasted = "  " + code[:20] + "\n" + code[20:60] + "\r\n  " + code[60:] + "\n"
        self.assertEqual(lc.read(pasted, PUB)["name"], "Juan Dela Cruz")

    def test_wrong_key_and_tampering_are_refused(self):
        with self.assertRaises(lc.LicenseError) as e:
            lc.read(make_code(secret=OTHER), PUB)
        self.assertEqual(e.exception.code, "bad_signature")
        code = make_code()
        body, sig = code[len(lc.PREFIX):].split(".")
        longer = lc.b64encode(lc._b64decode(body).replace(b"2027-12-05", b"2099-12-05"))
        with self.assertRaises(lc.LicenseError) as e:
            lc.read(lc.PREFIX + longer + "." + sig, PUB)
        self.assertEqual(e.exception.code, "bad_signature")

    def test_placeholder_key_refuses_everything(self):
        with self.assertRaises(lc.LicenseError) as e:
            lc.read(make_code())
        self.assertEqual(e.exception.code, "bad_signature")

    def test_garbage_is_malformed(self):
        for bad in ["", None, "hello", "KTW1-", "KTW1-abc", "KTW1-abc.def.ghi", "KTW2-abc.def", "KTW1-@@@.@@@", "KTW1-" + "A" * 3000 + "." + "B" * 86]:
            with self.assertRaises(lc.LicenseError, msg=repr(bad)) as e:
                lc.read(bad, PUB)
            self.assertEqual(e.exception.code, "malformed", repr(bad))

    def test_signed_but_wrong_fields_are_refused(self):
        cases = [
            {"v": 2}, {"id": ""}, {"id": "has space"}, {"name": ""}, {"name": "x" * 121}, {"plan": "lifetime"}, {"issued": "12/05/2026"},
            {"expires": "2027-02-30"}, {"expires": "2026-01-01"}, {"issued": 5},
        ]
        for fields in cases:
            with self.assertRaises(lc.LicenseError, msg=str(fields)) as e:
                lc.read(make_code(**fields), PUB)
            self.assertEqual(e.exception.code, "bad_fields", str(fields))

    def test_t7_fields_school_year_periods_promo(self):
        info = lc.read(make_code(plan="periods", sy="2026-2027", periods="2-3", promo=True), PUB)
        self.assertEqual((info["plan"], info["sy"], info["periods"], info["promo"]), ("periods", "2026-2027", "2-3", True))
        plain = lc.read(make_code(), PUB)
        self.assertTrue(all(k not in plain for k in ("sy", "periods", "promo")))  # older codes read as before
        for fields in ({"sy": "2026"}, {"sy": 5}, {"periods": "4-1"}, {"periods": "0-2"}, {"periods": "1-5"}, {"periods": 3}, {"promo": False}, {"promo": "yes"}):
            with self.assertRaises(lc.LicenseError, msg=str(fields)) as e:
                lc.read(make_code(**fields), PUB)
            self.assertEqual(e.exception.code, "bad_fields", str(fields))

    def test_signed_but_not_json(self):
        payload = b"not json"
        code = lc.PREFIX + lc.b64encode(payload) + "." + lc.b64encode(ed25519.sign(SECRET, payload))
        with self.assertRaises(lc.LicenseError) as e:
            lc.read(code, PUB)
        self.assertEqual(e.exception.code, "bad_fields")


class State(unittest.TestCase):
    INFO = {"expires": "2027-12-05"}

    def test_dates(self):
        d = date
        self.assertEqual(lc.state(self.INFO, d(2026, 12, 5)), ("active", 365))
        self.assertEqual(lc.state(self.INFO, d(2027, 12, 5)), ("active", 0))
        self.assertEqual(lc.state(self.INFO, d(2027, 12, 6)), ("grace", -1))
        self.assertEqual(lc.state(self.INFO, d(2027, 12, 12)), ("grace", -7))
        self.assertEqual(lc.state(self.INFO, d(2027, 12, 13)), ("expired", -8))


if __name__ == "__main__":
    unittest.main()
