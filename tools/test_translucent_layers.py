"""Translucent layers that do not glow: python -m unittest tools/test_translucent_layers.py (the pack checks need the
generated packs)."""
import json
import os
import sys
import tempfile
import unittest

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402

RP = os.path.join(ROOT, "development_resource_packs", "cobblemon")


class CutIsEmpty(unittest.TestCase):
    """_glow_texture's alpha-tested copy keeps a layer's texels at least half opaque where the base is cut out: Duosion's
    bubble, alpha 120 over a clear part of the base, came out with no texel at all."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.old = port.resourcePack
        port.resourcePack = self.dir.name

    def tearDown(self):
        port.resourcePack = self.old
        self.dir.cleanup()

    def image(self, name, alpha):
        Image.new("RGBA", (4, 4), (40, 200, 60, alpha)).save(os.path.join(self.dir.name, f"{name}.png"))
        return name

    def test_a_faint_layer_over_a_clear_base_is_emptied(self):
        base, layer = self.image("base", 0), self.image("liquid", 120)
        self.assertTrue(port._cut_is_empty(layer, port._glow_texture(base, layer, glow=False)))

    def test_a_half_opaque_layer_is_kept(self):
        base, layer = self.image("base", 0), self.image("fin", 200)
        self.assertFalse(port._cut_is_empty(layer, port._glow_texture(base, layer, glow=False)))

    def test_a_faint_layer_over_the_base_is_kept(self):
        base, layer = self.image("base", 255), self.image("shine", 120)
        self.assertFalse(port._cut_is_empty(layer, port._glow_texture(base, layer, glow=False)))

    def test_a_clear_layer_is_not_counted(self):
        base, layer = self.image("base", 0), self.image("none", 0)
        self.assertFalse(port._cut_is_empty(layer, port._glow_texture(base, layer, glow=False)))


@unittest.skipUnless(os.path.isdir(os.path.join(RP, "render_controllers")), "the generated packs are missing")
class BubblesAreBlended(unittest.TestCase):
    def layer(self, pokemon, name):
        with open(os.path.join(RP, "render_controllers", f"{pokemon}.render_controllers.json"), encoding="utf-8") as file:
            controllers = json.load(file)["render_controllers"]
        with open(os.path.join(RP, "entity", f"{pokemon}.entity.json"), encoding="utf-8") as file:
            textures = json.load(file)["minecraft:client_entity"]["description"]["textures"]
        controller = controllers[f"controller.render.{pokemon.split('_', 1)[1]}_{name}"]
        return controller["materials"], [textures[t.split(".", 1)[1]] for t in controller["arrays"]["textures"][f"Array.{name}"]]

    def test_solosis_to_reuniclus_draw_their_liquid_blended(self):
        for pokemon in ("0577_solosis", "0578_duosion", "0579_reuniclus"):
            materials, textures = self.layer(pokemon, "liquid")
            self.assertEqual(materials, [{"*": "Material.translucent"}], pokemon)
            self.assertTrue(all("__cut__" not in t for t in textures), textures)

    def test_dewpider_and_araquanid_draw_their_water_blended(self):
        for pokemon in ("0751_dewpider", "0752_araquanid"):
            materials, textures = self.layer(pokemon, "translucent")
            self.assertEqual(materials, [{"*": "Material.translucent"}], pokemon)

    def test_greninjas_fins_stay_alpha_tested(self):
        materials, textures = self.layer("0658_greninja", "transparency")
        self.assertEqual(materials, [{"*": "Material.default"}])
        self.assertTrue(all("__cut__" in t for t in textures), textures)


if __name__ == "__main__":
    unittest.main()
