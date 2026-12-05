"""license plan "features": a code lists what it opens (signed as "feat"); the app keeps the limits of the rest. No new build per sale."""
import tempfile
import unittest
from datetime import date
from pathlib import Path

from backend.app import create_app, license_check as lc, tiers

from .helpers import make_config, signed_client
from .test_license_check import PUB, make_code

DAY = date(2026, 12, 5)


class Reading(unittest.TestCase):
    def read(self, **fields):
        return lc.read(make_code(**fields), PUB)

    def test_a_code_with_no_list_has_no_feat(self):
        self.assertNotIn("feat", self.read())

    def test_the_list_is_read_in_the_app_s_order_and_unknown_names_are_ignored(self):
        info = self.read(feat=["random_fill", "consolidator", "something_new"])
        self.assertEqual(info["feat"], ["consolidator", "random_fill"])

    def test_a_bad_list_is_refused(self):
        for bad in ("consolidator", [1], {"a": 1}, ["x"] * 41):
            with self.assertRaises(lc.LicenseError) as e:
                self.read(feat=bad)
            self.assertEqual(e.exception.code, "bad_fields")

    def test_features_for(self):
        every = list(tiers.FEATURES)
        self.assertEqual(tiers.features_for(False, "dev"), every)
        self.assertEqual(tiers.features_for(True, "trial"), every)
        self.assertEqual(tiers.features_for(True, "none"), [])
        self.assertEqual(tiers.features_for(True, "license", {}), every)  # an older code
        self.assertEqual(tiers.features_for(True, "license", {"feat": ["random_fill"]}), ["random_fill"])
        self.assertEqual(tiers.features_for(True, "license", {"feat": []}), [])


class ThreeTerms(unittest.TestCase):
    def test_a_code_made_when_the_year_had_four_terms_still_reads(self):
        info = lc.read(make_code(sy="2025-2026", periods="1-4"), PUB)
        self.assertEqual(info["periods"], "1-4")
        self.assertEqual(lc.read(make_code(sy="2026-2027", periods="2-3"), PUB)["periods"], "2-3")

    def test_the_year_has_three_terms(self):
        self.assertEqual((tiers.PERIODS_PER_YEAR, len(tiers.PERIOD_NAMES), tiers.DAYS_PER_PERIOD), (3, 3, 121))
        self.assertGreater(3 * tiers.PRICE_BY_COUNT[1], tiers.PRICE_BY_COUNT[3])  # the full year must stay the better price


class InTheApp(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3", LICENSE_ENFORCE=True, LICENSE_PUBLIC_KEY=PUB.hex(), LICENSE_TODAY=lambda: DAY))
        self.c = signed_client(self.app)
        self.year = self.c.post("/api/years", json={"label": "2026-2027"}).json["year"]["id"]
        self.base = f"/api/years/{self.year}"

    def tearDown(self):
        self.temp.cleanup()

    def activate(self, **fields):
        r = self.c.post("/api/license/activate", json={"code": make_code(issued=DAY.isoformat(), expires="2027-12-05", **fields)})
        self.assertEqual(r.status_code, 200, r.json)

    def add(self, section):
        return self.c.post(f"{self.base}/classes", json={"grade": "7", "section": section})

    def test_status_lists_the_features(self):
        self.assertEqual(self.c.get("/api/license").json["features"], [])
        self.activate(feat=["consolidator"])
        st = self.c.get("/api/license").json
        self.assertEqual((st["tier"], st["features"]), ("premium", ["consolidator"]))

    def test_an_older_code_opens_everything(self):
        self.activate()
        self.assertEqual(self.c.get("/api/license").json["features"], list(tiers.FEATURES))
        for s in "ABC":
            self.assertEqual(self.add(s).status_code, 201)

    def test_a_code_without_unlimited_classes_keeps_the_class_limit(self):
        self.activate(feat=["consolidator", "random_fill", "unlimited_sheets"])
        self.assertEqual([self.add("A").status_code, self.add("B").status_code], [201, 201])
        r = self.add("C")
        self.assertEqual((r.status_code, r.json["code"]), (402, "limit_classes"))

    def put_pref(self, key):
        return self.c.put(f"{self.base}/pref/{key}", json={"value": []})

    def test_the_consolidator_saves_only_with_its_feature(self):
        for key in ("consolFiles", "consol_ab12_0", "consol_settings_1"):
            r = self.put_pref(key)
            self.assertEqual((r.status_code, r.json["code"], r.json["feature"]), (402, "feature_locked", "consolidator"), key)
        self.assertEqual(self.put_pref("lastTerm").status_code, 200)  # other settings of the year are not touched
        self.activate(feat=["unlimited_classes"])  # a code that does not list it
        self.assertEqual(self.put_pref("consolFiles").status_code, 402)
        self.activate(feat=["consolidator"])
        self.assertEqual(self.put_pref("consolFiles").status_code, 200)
        self.assertEqual(self.put_pref("consol_ab12_0").status_code, 200)

    def test_reading_and_deleting_consolidator_files_stay_open_on_free(self):
        self.app.config["LICENSE_ENFORCE"] = False
        self.assertEqual(self.put_pref("consolFiles").status_code, 200)
        self.app.config["LICENSE_ENFORCE"] = True  # now a Free copy that holds files saved earlier
        self.assertEqual(self.put_pref("consolFiles").status_code, 402)
        self.assertEqual(self.c.get(f"{self.base}/pref").status_code, 200)
        self.assertEqual(self.c.delete(f"{self.base}/pref/consolFiles").status_code, 204)

    def test_older_code_and_dev_build_save_the_consolidator(self):
        self.activate()
        self.assertEqual(self.put_pref("consolFiles").status_code, 200)
        self.app.config["LICENSE_ENFORCE"] = False
        self.assertEqual(self.put_pref("consol_ab12_1").status_code, 200)

    def test_a_code_with_unlimited_classes_lifts_it(self):
        self.activate(feat=["unlimited_classes"])
        for s in "ABC":
            self.assertEqual(self.add(s).status_code, 201)
