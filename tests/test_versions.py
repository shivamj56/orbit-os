"""The numbers that are written down in two places say the same.

The phone app offers a TV its own Orbit Home when the TV's is older (phone/ui/src/setup/update.test.ts), so it has to
know which one it brings; and the page shows the app's version, which the stores read from pubspec.yaml.
"""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def number(path, pattern):
    found = re.search(pattern, (ROOT / path).read_text())
    assert found, f"{path} says nothing like {pattern}"
    return found[1]


class VersionsTest(unittest.TestCase):
    def test_the_phone_knows_the_orbit_home_it_brings(self):
        self.assertEqual(
            number("launcher/app/build.gradle", r"versionCode (\d+)"),
            number("phone/ui/src/setup/build.ts", r"TV_BUILD = (\d+)"),
        )

    def test_the_page_shows_the_apps_own_version(self):
        self.assertEqual(
            number("phone/app/pubspec.yaml", r"(?m)^version: ([\d.]+)\+\d+"),
            number("phone/ui/src/setup/flow.ts", r'APP_VERSION = "([\d.]+)"'),
        )


if __name__ == "__main__":
    unittest.main()
