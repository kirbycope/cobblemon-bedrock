"""The Nurse's look: python -m unittest tools/test_nurse_look.py (the pack checks need the generated resource pack)."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import port  # noqa: E402

RP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "development_resource_packs", "cobblemon")
CONTROLLER = os.path.join(RP, "render_controllers", "nurse.render_controllers.json")


class HatRule(unittest.TestCase):
    def test_profession_without_hat_shows_the_type_hat(self):
        self.assertTrue(port.villager_hat_shown("none", "full"))

    def test_partial_hat_hides_only_a_full_type_hat(self):
        # the nurse's own .mcmeta is "partial": the desert and snow types' full hats go, the others stay
        self.assertTrue(port.villager_hat_shown("partial", "none"))
        self.assertTrue(port.villager_hat_shown("partial", "partial"))
        self.assertFalse(port.villager_hat_shown("partial", "full"))

    def test_full_hat_hides_every_type_hat(self):
        self.assertFalse(port.villager_hat_shown("full", "none"))


@unittest.skipUnless(os.path.exists(CONTROLLER), "the generated resource pack is missing")
class NursePack(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(RP, "entity", "nurse.entity.json"), encoding="utf-8") as file:
            self.desc = json.load(file)["minecraft:client_entity"]["description"]
        with open(CONTROLLER, encoding="utf-8") as file:
            self.controller = json.load(file)["render_controllers"]["controller.render.cobblemon_nurse"]

    def test_drawn_by_her_own_controller(self):
        # the vanilla villager_v3 controllers draw no profession layer for variant 0, which left her a bare villager
        self.assertEqual(self.desc["render_controllers"][0], "controller.render.cobblemon_nurse")

    def test_every_type_has_a_nurse_and_a_joy_texture(self):
        for look in ("nurse", "joy"):
            names = self.controller["arrays"]["textures"][f"Array.{look}"]
            self.assertEqual(len(names), len(port.JAVA_VILLAGER_TYPES))
            for name in names:
                path = self.desc["textures"][name[len("Texture."):]]
                self.assertTrue(os.path.exists(os.path.join(RP, path + ".png")), path)

    def test_badge_follows_her_level(self):
        # a second layer, as Bedrock's villager_v3_level: Java's badges stone to diamond, picked by skin_id
        self.assertEqual(self.desc["render_controllers"][1], "controller.render.cobblemon_nurse_level")
        with open(CONTROLLER, encoding="utf-8") as file:
            level = json.load(file)["render_controllers"]["controller.render.cobblemon_nurse_level"]
        self.assertEqual(level["textures"], ["Array.levels[query.skin_id]"])
        self.assertEqual(level["arrays"]["textures"]["Array.levels"], [f"Texture.level_{b}" for b in port.NURSE_BADGES])
        for badge in port.NURSE_BADGES:
            self.assertTrue(os.path.exists(os.path.join(RP, self.desc["textures"][f"level_{badge}"] + ".png")), badge)

    def test_level_events_set_skin_id(self):
        with open(os.path.join(os.path.dirname(RP), "..", "development_behavior_packs", "cobblemon", "entities", "nurse.behavior.json"), encoding="utf-8") as file:
            entity = json.load(file)["minecraft:entity"]
        self.assertNotIn("minecraft:skin_id", entity["components"])
        for n in range(1, 6):
            self.assertEqual(entity["component_groups"][f"cobblemon:level_{n}"]["minecraft:skin_id"]["value"], n - 1)
            self.assertEqual(entity["events"][f"cobblemon:level_{n}"]["add"]["component_groups"], [f"cobblemon:level_{n}"])

    def test_variant_one_is_joy(self):
        self.assertIn("query.variant == 1 ? Array.joy", self.controller["textures"][0])

    def test_baked_texture_has_the_outfit_over_the_robe(self):
        from PIL import Image
        image = Image.open(os.path.join(RP, "textures", "entity", "villager", "nurse_plains.png")).convert("RGBA")
        outfit = Image.open(os.path.join(port.cobblemonRepo, "common/src/main/resources/assets/cobblemon/textures/entity/villager/profession/nurse.png")).convert("RGBA")
        # every opaque pixel of the outfit is on top in the baked texture (the badge is a layer of its own)
        opaque = [(x, y) for y in range(64) for x in range(64) if outfit.getpixel((x, y))[3] == 255]
        self.assertTrue(opaque)
        self.assertTrue(all(image.getpixel(p) == outfit.getpixel(p) for p in opaque[:: max(1, len(opaque) // 200)]))


if __name__ == "__main__":
    unittest.main()
