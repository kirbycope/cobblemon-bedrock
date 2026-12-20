"""Buildings and formations on the ground: python -m unittest tools/test_structure_ground.py (the pack checks need the
generated packs, and the converter check Radical Gyms' clone in java_radical_gyms)."""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import port  # noqa: E402
from nbt_to_mcstructure import convert, read_nbt  # noqa: E402

BP = os.path.join(ROOT, "development_behavior_packs")
PEWTER = os.path.join(ROOT, "java_radical_gyms", "data", "rgs", "structure", "pewter_gym.nbt")


def read_json(path):
    with open(path, encoding="utf-8") as file: return json.load(file)


@unittest.skipUnless(os.path.isdir(port.worldgenMain), "Cobblemon's clone is missing")
class FormationPlacement(unittest.TestCase):
    def test_oak_trees_lie_19_under_the_ground(self):
        # Java's two random_offsets are constants, -16 and -3: exactly 19 down, the trunk's top showing
        p = port.formation_placement("prehistoric_oak_trees")
        self.assertEqual(p["offset"], -19)
        self.assertEqual(p["chance"], 300)
        self.assertTrue(p["y"].startswith("query.above_top_solid"))   # OCEAN_FLOOR_WG: water left out
        self.assertIsNone(p["scan"])

    def test_spruce_trees_lie_25_under(self):
        self.assertEqual(port.formation_placement("prehistoric_spruce_trees")["offset"], -25)

    def test_world_surface_counts_water(self):
        self.assertTrue(port.formation_placement("prehistoric_lush_den")["y"].startswith("query.heightmap"))

    def test_cave_floor_formations_snap_to_the_floor(self):
        # height_range, then environment_scan up 7 to stone with air over it, then 2 down: the snap's spot is the air
        # over the floor, a block over the stone the scan stops on
        p = port.formation_placement("prehistoric_dripstone_oasis")
        self.assertEqual(p["scan"], {"surface": "floor", "steps": 7})
        self.assertEqual(p["offset"], -3)
        self.assertEqual(p["y"], {"distribution": "uniform", "extent": [-64, 256]})
        self.assertEqual(p["chance"], 2)

    def test_ceiling_formations_snap_to_the_ceiling(self):
        p = port.formation_placement("prehistoric_enhydro_agate")
        self.assertEqual(p["scan"]["surface"], "ceiling")
        self.assertEqual(p["count"], 5)
        self.assertEqual(p["offset"], -2)   # the stone the scan stops on is a block over the snap's air, then 3 down


@unittest.skipUnless(os.path.exists(PEWTER), "Radical Gyms' clone is missing")
class FitMarkers(unittest.TestCase):
    def test_markers_sit_in_the_plinth_bottom_under_the_same_block(self):
        fit = {"block": "cobblemon:gym_fit", "site": 3}
        with tempfile.TemporaryDirectory() as folder:
            out = os.path.join(folder, "gym.mcstructure")
            convert(PEWTER, out, foundation=6, fit=fit)
            with open(out, "rb") as file: structure = read_nbt(file.read(), little=True)
        size = [int(v) for v in structure["size"]]
        self.assertEqual(fit["size"], size)
        self.assertEqual(size[1], 13 + 6)
        palette = structure["structure"]["palette"]["default"]["block_palette"]
        indices = structure["structure"]["block_indices"][0]
        at = lambda x, y, z: palette[indices[(x * size[1] + y) * size[2] + z]]
        corners = []
        for spot in (fit["p"], fit["q"]):
            marker = at(*spot)
            self.assertEqual(str(marker["name"]), "cobblemon:gym_fit")
            corners.append(int(marker["states"]["cobblemon:corner"]))
            self.assertEqual(int(marker["states"]["cobblemon:site"]), 3)
            self.assertEqual(spot[1], 0)
            self.assertNotIn("air", str(at(spot[0], 1, spot[2])["name"]))
        self.assertEqual(corners, [0, 1])
        self.assertNotEqual(fit["p"], fit["q"])


GYMS = os.path.join(BP, "radical_gyms")


@unittest.skipUnless(os.path.isdir(os.path.join(GYMS, "feature_rules")), "the generated gyms pack is missing")
class GymPack(unittest.TestCase):
    def test_every_plinth_gym_has_its_fit(self):
        with open(os.path.join(GYMS, "scripts", "gyms.js"), encoding="utf-8") as file: text = file.read()
        fits = json.loads(text.split("export const GYM_FITS = ", 1)[1].split(";\n", 1)[0])
        self.assertGreaterEqual(len(fits), 7)
        for fit in fits:
            self.assertEqual(fit["plinth"], port.GYM_FOUNDATION)
            self.assertEqual(fit["size"][1], 13 + port.GYM_FOUNDATION)
        self.assertTrue(os.path.exists(os.path.join(GYMS, "blocks", "gym_fit.json")))

    def test_the_gym_is_measured_at_its_middle(self):
        rule = read_json(os.path.join(GYMS, "feature_rules", "rgs_pewter_gym_rule.json"))["minecraft:feature_rules"]
        self.assertIn("variable.worldx + 12, variable.worldz + 13", rule["distribution"]["y"])

    def test_the_scripts_carry_the_ground_fit(self):
        self.assertTrue(os.path.exists(os.path.join(GYMS, "scripts", "ground_fit.js")))
        self.assertTrue(os.path.exists(os.path.join(BP, "cobblemonalphas", "scripts", "ground_fit.js")))


ALPHAS = os.path.join(BP, "cobblemonalphas")


@unittest.skipUnless(os.path.isdir(os.path.join(ALPHAS, "feature_rules")), "the generated Alpha Project pack is missing")
class DenPack(unittest.TestCase):
    def test_the_plains_den_stands_on_a_plinth_at_its_middle(self):
        rule = read_json(os.path.join(ALPHAS, "feature_rules", "alpha_project_plains_den_rule.json"))["minecraft:feature_rules"]
        self.assertEqual(rule["description"]["places_feature"], "cobblemon:alpha_project_plains_den_piece")
        self.assertIn(f"- {port.AP_DEN_FOUNDATION}", rule["distribution"]["y"])
        self.assertIn("v.worldx + 16", rule["distribution"]["y"])

    def test_its_fit_is_in_the_data(self):
        with open(os.path.join(ALPHAS, "scripts", "alpha_project_data.js"), encoding="utf-8") as file: text = file.read()
        fits = json.loads(text.split("export const AP_DEN_FITS = ", 1)[1].split(";\n", 1)[0])
        self.assertEqual(len(fits), 1)
        self.assertEqual(fits[0]["size"][1], 12 + port.AP_DEN_FOUNDATION)


CORE = os.path.join(BP, "cobblemon")


@unittest.skipUnless(os.path.isdir(os.path.join(CORE, "feature_rules")), "the generated core pack is missing")
class FossilPack(unittest.TestCase):
    def test_a_tree_is_centred_and_sunk_by_its_scatter(self):
        placed = read_json(os.path.join(CORE, "features", "fossils_oak_tree1_placed.json"))["minecraft:scatter_feature"]
        self.assertEqual((placed["x"], placed["y"], placed["z"]), (-3, -19, -3))   # oak_tree1 is 7 by 20 by 7
        rule = read_json(os.path.join(CORE, "feature_rules", "fossils_prehistoric_oak_trees_rule.json"))["minecraft:feature_rules"]
        self.assertNotIn("random", rule["distribution"]["y"])

    def test_a_cave_formation_snaps(self):
        rule = read_json(os.path.join(CORE, "feature_rules", "fossils_prehistoric_dripstone_oasis_rule.json"))["minecraft:feature_rules"]
        self.assertEqual(rule["description"]["places_feature"], "cobblemon:fossils_prehistoric_dripstone_oasis_snap")
        snap = read_json(os.path.join(CORE, "features", "fossils_prehistoric_dripstone_oasis_snap.json"))["minecraft:snap_to_surface_feature"]
        self.assertEqual(snap["surface"], "floor")


if __name__ == "__main__":
    unittest.main()


class MegaStructureGround(unittest.TestCase):
    def test_ores_water_lava_and_sculk_do_not_refuse_a_spot(self):
        # issue 107: with only plain stone, dirt and gravel allowed, one ore among the Mega site's 1,100 blocks refused
        # it, and a player found 2 in an hour beside 23 trial chambers
        for block in ("stone", "deepslate", "air", "water", "lava", "copper_ore", "deepslate_iron_ore", "deepslate_diamond_ore",
                      "coal_ore", "raw_copper_block", "calcite", "smooth_basalt", "sculk", "glow_lichen", "pointed_dripstone"):
            with self.subTest(block=block):
                self.assertIn(f"minecraft:{block}", port.MEGA_REPLACEABLE)

    def test_only_names_bedrock_knows(self):
        # Bedrock calls rooted dirt dirt_with_roots: BDS logged "Unknown block ... minecraft:rooted_dirt" when it loaded
        # the features. Without it, a fresh world had 5 Mega meteorite sites to 15 trial chambers in 99 areas of 128 by
        # 128 blocks (captures/fixcheck/mega_count.py, 19 Dec 2026)
        self.assertNotIn("minecraft:rooted_dirt", port.MEGA_REPLACEABLE)
        self.assertIn("minecraft:dirt_with_roots", port.MEGA_REPLACEABLE)

    def test_built_blocks_still_refuse_a_spot(self):
        # what other structures are built of (an ancient city, a trial chamber, a mineshaft) stays out
        for block in ("deepslate_bricks", "tuff_bricks", "oak_planks", "rail", "chest", "spawner"):
            with self.subTest(block=block):
                self.assertNotIn(f"minecraft:{block}", port.MEGA_REPLACEABLE)
