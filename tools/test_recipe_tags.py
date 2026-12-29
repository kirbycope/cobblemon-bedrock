"""Every tag a recipe asks for is on an item: python -m unittest tools/test_recipe_tags.py

Bedrock drops a recipe whose ingredient names a tag no item carries, with one line in the content log and nothing in the
game. Reads the built packs; vanilla's own tags (minecraft:) are left to the game.
"""
import glob
import json
import os
import unittest

PACKS = f"{os.path.dirname(os.path.dirname(os.path.abspath(__file__)))}/development_behavior_packs"


def named_tags(node):
    """Every value of a "tag" key in a recipe."""
    if isinstance(node, list):
        for child in node: yield from named_tags(child)
    elif isinstance(node, dict):
        for key, child in node.items():
            if key == "tag" and isinstance(child, str): yield child
            else: yield from named_tags(child)


def load(path):
    with open(path, encoding="utf-8-sig") as file: return json.load(file)


class RecipeTags(unittest.TestCase):
    def test_every_tag_is_on_an_item(self):
        carried = set()
        for kind, root in (("items", "minecraft:item"), ("blocks", "minecraft:block")):
            for path in glob.glob(f"{PACKS}/*/{kind}/**/*.json", recursive=True):
                components = load(path).get(root, {}).get("components", {})
                carried.update(components.get("minecraft:tags", {}).get("tags", []))
                carried.update(key[4:] for key in components if key.startswith("tag:"))
        missing = {}
        for path in glob.glob(f"{PACKS}/*/recipes/**/*.json", recursive=True):
            for tag in named_tags(load(path)):
                if not tag.startswith("minecraft:") and tag not in carried: missing.setdefault(tag, os.path.basename(path))
        self.assertEqual(missing, {})


if __name__ == "__main__":
    unittest.main()
