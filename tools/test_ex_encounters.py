"""Regressions for EX reports that originate in individual packs."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import port


class EncounterTests(unittest.TestCase):
    def test_water_only_swimmer_returns_after_leaving_the_surface(self):
        components = port.movement_components({}, "fish")
        self.assertTrue(components["minecraft:physics"]["has_gravity"])
        nav = components["minecraft:navigation.generic"]
        self.assertTrue(nav["can_swim"])
        self.assertFalse(nav["can_sink"])
        self.assertFalse(nav["can_breach"])
        self.assertIn("minecraft:behavior.random_swim", components)

    def test_conflicting_discs_still_craft_without_changing_the_other_recipe(self):
        for move, other, gem, item in (("psychicnoise", "psybeam", "psychic", "bell"),
                                       ("secretpower", "naturepower", "normal", "grass_block")):
            inputs = [{"item": "tmcraft:gold_blank_disc"}, {"item": f"cobblemon:{gem}_gem"}, {"item": f"minecraft:{item}"}]
            extra = port.tmcraft_ingredients("tm_" + move, inputs)
            self.assertEqual(len(inputs), 3)
            self.assertEqual(port.tmcraft_ingredients("tm_" + other, inputs), inputs)
            self.assertEqual(extra, inputs + [{"item": "minecraft:redstone"}])
