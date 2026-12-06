import tempfile
import unittest
import zipfile
from pathlib import Path

import build_release as br


class ReleaseArchiveTests(unittest.TestCase):
    def test_default_zip_name_includes_the_app_version(self):
        version = ".".join(map(str, br.read_version(br.VERSION_FILE.read_text(encoding="utf-8"))))
        self.assertEqual(br.RELEASE_ZIP.name, f"Katuwang-{version}.zip")

    def test_zip_contains_the_app_folder_and_quick_start_guide(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            release = root / "Katuwang"
            data = release / "data"
            data.mkdir(parents=True)
            (release / "Katuwang.exe").write_bytes(b"executable")
            (data / "README.txt").write_text("data instructions", encoding="utf-8")
            (data / "app.db").write_bytes(b"private records")
            (data / "backup.db").write_bytes(b"private backup")
            br.copy_quick_start(release)

            archive_path = br.create_release_zip(release, root / "Katuwang.zip")

            with zipfile.ZipFile(archive_path) as archive:
                self.assertEqual(
                    set(archive.namelist()),
                    {"Katuwang/Katuwang.exe", "Katuwang/README.txt", "Katuwang/data/README.txt"},
                )
                self.assertIn("Extract All", archive.read("Katuwang/README.txt").decode("utf-8"))


if __name__ == "__main__":
    unittest.main()
