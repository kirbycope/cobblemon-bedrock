"""Bedrock writes a feature no further than the chunks round its own, so every rule that places a wide building has to
start it where all of it fits: port.py's keep_structures_whole."""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import port  # noqa: E402
from nbt_to_mcstructure import INT, Tag, compound, int_list, write_nbt  # noqa: E402


def piece(name, facing="random", radius=0):
    return {"format_version": "1.13.0", "minecraft:structure_template_feature": {
        "description": {"identifier": f"cobblemon:{name}"}, "structure_name": f"cobblemon:{name}", "adjustment_radius": radius,
        "facing_direction": facing, "constraints": {}}}


class WholeExtent(unittest.TestCase):
    def test_small_building_is_left(self):
        self.assertEqual(port.whole_extent((0, 15), (0, 15)), (0, 15))

    def test_every_width_lands_in_reach(self):
        for width in range(1, 49):
            for radius in range(0, 5):
                for span in ((-radius, width - 1 + radius), (-(width - 1) - radius, radius)):
                    whole = port.whole_extent((0, 15), span)
                    if width + 2 * radius > 48: self.assertIsNone(whole); continue
                    self.assertLessEqual(whole[0], whole[1])
                    self.assertGreaterEqual(whole[0] + span[0], -16)
                    self.assertLessEqual(whole[1] + span[1], 31)

    def test_gym_keeps_its_scatter(self):
        self.assertEqual(port.whole_extent((0, 15), (-4, 28)), (-12, 3))


class KeepStructuresWhole(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.pack, self.old = f"{self.folder.name}/development_behavior_packs/a", port.pwd
        port.pwd = self.folder.name
        self.addCleanup(setattr, port, "pwd", self.old)
        for sub in ("features", "feature_rules", "structures/cobblemon"): os.makedirs(f"{self.pack}/{sub}")

    def structure(self, name, *size):
        with open(f"{self.pack}/structures/cobblemon/{name}.mcstructure", "wb") as file:
            file.write(write_nbt(compound(format_version=Tag(INT, 1), size=int_list(size), structure_world_origin=int_list([0, 0, 0]))))

    def write(self, path, data):
        with open(f"{self.pack}/{path}.json", "w", encoding="utf-8") as file: json.dump(data, file)

    def rule(self, feature, **spots):
        spots = {"x": {"distribution": "uniform", "extent": [0, 15]}, "z": {"distribution": "uniform", "extent": [0, 15]}, "y": 64, **spots}
        self.write("feature_rules/r", {"format_version": "1.13.0", "minecraft:feature_rules": {
            "description": {"identifier": "cobblemon:r", "places_feature": f"cobblemon:{feature}"}, "conditions": {}, "distribution": {"iterations": 1, **spots}}})
        port.keep_structures_whole()
        with open(f"{self.pack}/feature_rules/r.json", encoding="utf-8") as file: placed = json.load(file)["minecraft:feature_rules"]["distribution"]
        return placed["x"]["extent"], placed["z"]["extent"]

    def facing(self, feature):
        with open(f"{self.pack}/features/{feature}.json", encoding="utf-8") as file: return json.load(file)["minecraft:structure_template_feature"]["facing_direction"]

    def test_header_size(self):
        self.structure("wide", 25, 19, 26)
        self.assertEqual(port.mcstructure_size(f"{self.pack}/structures/cobblemon/wide.mcstructure"), (25, 19, 26))

    def test_gym(self):
        self.structure("gym", 25, 19, 26)
        self.write("features/gym", piece("gym", radius=4))
        self.assertEqual(self.rule("gym"), ([-12, 3], [-12, 2]))
        self.assertEqual(self.facing("gym"), "south")   # too wide to fit every way it could be turned

    def test_small_building_may_still_be_turned(self):
        self.structure("ruin", 17, 9, 12)
        self.write("features/ruin", piece("ruin"))
        self.assertEqual(self.rule("ruin"), ([0, 15], [0, 15]))
        self.assertEqual(self.facing("ruin"), "random")

    def test_turnable_building_has_room_on_both_sides(self):
        self.structure("tower", 21, 9, 15)
        self.write("features/tower", piece("tower"))
        for low, high in self.rule("tower"):   # 20 blocks either way from where it starts
            self.assertGreaterEqual(low - 20, -16)
            self.assertLessEqual(high + 20, 31)
        self.assertEqual(self.facing("tower"), "random")

    def test_turned_half_round_reaches_the_other_way(self):
        self.structure("seed", 26, 4, 20)
        self.write("features/seed", piece("seed", "north"))
        self.assertEqual(self.rule("seed"), ([9, 24], [3, 18]))

    def test_widest_of_a_pool_through_a_scatter(self):
        for name, size in (("small", 9), ("big", 33)):
            self.structure(name, size, 9, size)
            self.write(f"features/{name}", piece(name))
        self.write("features/pool", {"format_version": "1.13.0", "minecraft:weighted_random_feature": {
            "description": {"identifier": "cobblemon:pool"}, "features": [["cobblemon:small", 3], ["cobblemon:big", 1]]}})
        self.write("features/moved", {"format_version": "1.13.0", "minecraft:scatter_feature": {
            "description": {"identifier": "cobblemon:moved"}, "places_feature": "cobblemon:pool", "iterations": 1, "x": -16, "y": 0, "z": 0}})
        self.assertEqual(self.rule("moved"), ([8, 15], [-8, -1]))
        self.assertEqual((self.facing("small"), self.facing("big")), ("random", "south"))

    def test_other_features_are_left(self):
        self.write("features/ore", {"format_version": "1.13.0", "minecraft:ore_feature": {"description": {"identifier": "cobblemon:ore"}, "count": 9}})
        self.assertEqual(self.rule("ore"), ([0, 15], [0, 15]))

    def test_too_wide_is_refused(self):
        self.structure("hall", 49, 4, 8)
        self.write("features/hall", piece("hall"))
        with self.assertRaises(ValueError): self.rule("hall")


if __name__ == "__main__":
    unittest.main()
