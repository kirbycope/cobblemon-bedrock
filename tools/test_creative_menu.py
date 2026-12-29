"""The creative menu lists each thing once: python -m unittest tools/test_creative_menu.py

Bedrock freezes on every opening of the inventory by the number of items the menu lists, so the items there is one of a
move or one of a Pokemon (port.py's UNLISTED) stay out of it, and nothing else does. Reads the built packs.
"""
import glob
import json
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# more than this and the list has a family of copies in it again (2,221 in December 2026, 9,461 before the copies left)
MOST = 3000


def listings():
    """Each item and block of the built packs: its identifier, 'items' or 'blocks', and its creative category."""
    for kind, root in (("items", "minecraft:item"), ("blocks", "minecraft:block")):
        for path in glob.glob(f"{ROOT}/development_behavior_packs/*/{kind}/**/*.json", recursive=True):
            with open(path, encoding="utf-8-sig") as file: data = json.load(file)
            if root in data:
                description = data[root]["description"]
                yield description["identifier"], kind, description.get("menu_category", {}).get("category", "none")


class CreativeMenu(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(f"{ROOT}/src/scripts/rules.js", encoding="utf-8") as file:
            cls.unlisted = re.compile(re.search(r"export const UNLISTED = /(.+)/;", file.read())[1])
        cls.all = list(listings())

    def test_copies_are_not_listed(self):
        copies = [(i, c) for i, kind, c in self.all if kind == "items" and self.unlisted.search(i)]
        self.assertGreater(len(copies), 7000)
        self.assertEqual([i for i, c in copies if c != "none"], [])

    def test_other_items_are_listed(self):
        """An item out of the menu is unknown to /give too, so none is left out by mistake."""
        left_out = [i for i, kind, c in self.all if kind == "items" and c == "none" and not self.unlisted.search(i)]
        self.assertEqual(left_out, ["rctmod:trainer_card_glint"])

    def test_the_list_stays_short(self):
        self.assertLess(sum(c != "none" for _, _, c in self.all), MOST)


if __name__ == "__main__":
    unittest.main()
