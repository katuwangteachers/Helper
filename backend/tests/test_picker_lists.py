"""Plan "picker", S5: the Random Picker's saved lists are one setting, `pickerLists`, with a 1,000,000 character limit."""

import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdata import MAX_SETTING_CHARS, SETTING_KEYS, setting_limit
from backend.app.erase import KEEP_SETTINGS

from .helpers import make_config, signed_client


def lists(n_items=3, count=1, width=10):
    return {"v": 1, "lists": [{"id": f"l_{i}", "name": f"List {i}", "texts": ["x" * width] * n_items, "off": [0], "phone": False} for i in range(count)]}


class PickerListsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(make_config(Path(self.temp.name) / "t.sqlite3"))
        self.c = signed_client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def test_the_key_is_known_and_has_its_own_limit(self):
        self.assertIn("pickerLists", SETTING_KEYS)
        self.assertEqual(setting_limit("pickerLists"), 1_000_000)
        self.assertEqual(setting_limit("lang"), MAX_SETTING_CHARS)   # others keep the small limit
        self.assertNotIn("pickerLists", KEEP_SETTINGS)               # saved lists can hold names: erasing school data removes them

    def test_save_read_replace_remove_with_unicode(self):
        data = lists()
        data["lists"][0]["texts"] = ["Ana Reyes", "Niño", "日本"]
        self.assertEqual(self.c.put("/api/settings/pickerLists", json={"value": data}).status_code, 200)
        self.assertEqual(self.c.get("/api/settings").json["pickerLists"], data)
        data["lists"].append(lists()["lists"][0] | {"id": "l_b"})
        self.assertEqual(self.c.put("/api/settings/pickerLists", json={"value": data}).status_code, 200)
        self.assertEqual(len(self.c.get("/api/settings").json["pickerLists"]["lists"]), 2)
        self.assertEqual(self.c.delete("/api/settings/pickerLists").status_code, 204)
        self.assertNotIn("pickerLists", self.c.get("/api/settings").json)

    def test_a_full_set_of_lists_fits_and_too_much_is_refused(self):
        full = lists(n_items=500, count=30, width=60)      # 30 lists of 500 items of 60 characters
        r = self.c.put("/api/settings/pickerLists", json={"value": full})
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True)[:200])
        self.assertEqual(self.c.put("/api/settings/pickerLists", json={"value": "A" * 1_000_001}).status_code, 400)
        self.assertEqual(self.c.get("/api/settings").json["pickerLists"], full)   # the refused one changed nothing

    def test_needs_sign_in(self):
        anon = self.app.test_client()
        self.assertEqual(anon.put("/api/settings/pickerLists", json={"value": lists()}).status_code, 401)
        self.assertEqual(anon.delete("/api/settings/pickerLists").status_code, 401)


if __name__ == "__main__":
    unittest.main()
