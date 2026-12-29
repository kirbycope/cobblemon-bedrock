"""A wild Pokemon looks around only when it is not walking: python -m unittest tools/test_wild_roaming.py

look_around's goal runs whenever a mob or a player is within 15 blocks, and a running goal keeps every goal ranked
below it from starting. At priority 6, over random_stroll's 8, a Pokemon with anything near it never took a step
(measured on BDS: 0 blocks in 60 s for five Mareep, 14 to 27 each at 10)."""
import glob
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402

LOOK = "minecraft:behavior.look_at_entity"
MOVES = ["random_stroll", "random_fly", "random_hover", "random_swim"]


def move_priorities(components):
    return [components[f"minecraft:behavior.{m}"]["priority"] for m in MOVES if f"minecraft:behavior.{m}" in components]


class WildRoaming(unittest.TestCase):
    def test_looking_ranks_below_every_way_of_moving(self):
        species = {"behaviour": {"moving": {}}}
        for kind in ("fish", "hover", "bird", "walk"):
            moves = move_priorities(port.movement_components(species, kind))
            self.assertTrue(moves, kind)
            self.assertGreater(port.look_around()["priority"], max(moves), kind)

    def test_looking_ranks_below_following_a_herd_leader(self):
        group = port.herd_group([(0, "mareep", False)], {"mareep": "cobblemon:p0179_mareep"})
        follow = group["cobblemon:herd_follower"]["minecraft:behavior.follow_mob"]["priority"]
        self.assertGreater(port.look_around()["priority"], follow)

    def test_the_written_entities_agree(self):
        paths = glob.glob(f"{port.entitiesBedrock}/*.behavior.json")
        if not paths: self.skipTest("no packs here: run port.py first")
        stuck = []
        for path in paths:
            with open(path, encoding="utf-8") as file: entity = json.load(file)["minecraft:entity"]
            components, groups = entity.get("components", {}), entity.get("component_groups", {})
            moves = move_priorities(components)
            looks = [c[LOOK]["priority"] for c in (components, groups.get("cobblemon:looks_around", {})) if LOOK in c]
            if moves and looks and min(looks) <= max(moves): stuck.append(os.path.basename(path))
        self.assertEqual(stuck, [])


if __name__ == "__main__":
    unittest.main()
