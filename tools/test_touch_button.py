"""Every character that answers a click has a touch button: python -m unittest tools/test_touch_button.py (needs the generated packs)."""
import glob
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402

PACKS = os.path.join(ROOT, "development_behavior_packs")


def characters():
    """(identifier, components) of every entity of the npc family; Pokemon carry it too and are left out."""
    for path in sorted(glob.glob(os.path.join(PACKS, "*", "entities", "**", "*.json"), recursive=True)):
        with open(path, encoding="utf-8") as file: text = file.read()
        if '"npc"' not in text: continue
        entity = json.loads(text)["minecraft:entity"]
        family = entity["components"].get("minecraft:type_family", {}).get("family", [])
        if "npc" in family and "pokemon" not in family: yield entity["description"]["identifier"], entity["components"]


class TouchButton(unittest.TestCase):
    def test_words(self):
        self.assertEqual(port.touch_button(), {"minecraft:interact": {"interactions": [{"interact_text": "action.interact.talk"}]}})
        self.assertEqual(port.touch_button("trade")["minecraft:interact"]["interactions"][0]["interact_text"], "action.interact.trade")

    @unittest.skipUnless(os.path.isdir(PACKS), "the generated packs are missing")
    def test_every_character_has_one(self):
        # a tap on an entity with neither component is a hit, so a phone player could not challenge a trainer
        found = dict(characters())
        for name in ("cobblemon:rct_trainer", "cobblemon:trainer_association", "cobblemontrainerbattle:trainer", "cobblemontrainerbattle:mannequin",
                     "cobbledollars:cobble_merchant", "legendarymonuments:mustard", "legendarymonuments:student"):
            self.assertIn(name, found)
        missing = [name for name, parts in found.items() if not {"minecraft:interact", "minecraft:npc"} & set(parts)]
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
