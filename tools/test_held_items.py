"""port.item_bones and port.native_held_entity, the held item drawn as the game draws a mob's equipment:
python -m unittest tools/test_held_items.py"""
import json
import os
import sys
import shutil
import tempfile
import unittest
import unittest.mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import port  # noqa: E402


def bone(name, parent=None, **locators):
    return {"name": name, **({"parent": parent} if parent else {}), "pivot": [0, 0, 0], **({"locators": locators} if locators else {})}


class ItemBones(unittest.TestCase):
    def test_the_hand_at_item_the_face_and_the_hat_at_theirs(self):
        # Bulbasaur's: item on the jaw, item_face and item_hat on the head
        geometry = {"bones": [bone("head", item_face=[0, 7.25, -8.75], item_hat=[0, 11.25, -5.25]), bone("jaw", "head", item=[0, 4.5, -8.75])]}
        self.assertEqual(port.item_bones(geometry), [{"name": "rightItem", "parent": "jaw", "pivot": [0, 4.5, -8.75]},
                                                     {"name": "leftItem", "parent": "head", "pivot": [0, 7.25, -8.75]},
                                                     {"name": "faceItem", "parent": "head", "pivot": [0, 7.25, -8.75]},
                                                     {"name": "hatItem", "parent": "head", "pivot": [0, 11.25, -5.25]}])

    def test_the_face_and_the_hat_fall_back_to_item(self):
        hat = {"bones": [bone("head", item_hat=[0, 12, 0]), bone("arm", item=[-5, 8, 0])]}
        self.assertEqual([b["name"] for b in port.item_bones(hat)], ["rightItem", "leftItem", "faceItem", "hatItem"])
        self.assertEqual(port.item_bones(hat)[2], {"name": "faceItem", "parent": "arm", "pivot": [-5, 8, 0]})
        self.assertEqual(port.item_bones(hat)[3], {"name": "hatItem", "parent": "head", "pivot": [0, 12, 0]})
        bare = {"bones": [bone("arm", item={"offset": [-5, 8, 0], "rotation": [0, 0, 0]})]}
        self.assertEqual(port.item_bones(bare), [{"name": n, "parent": "arm", "pivot": [-5, 8, 0]} for n in ("rightItem", "leftItem", "faceItem", "hatItem")])

    def test_a_model_without_the_locators_gets_none(self):
        self.assertEqual(port.item_bones({"bones": [bone("body", mouth=[0, 1, 2])]}), [])

    def test_the_wearables_follow_bones_the_models_have(self):
        # an attachable's bone follows the wearer's bone of the same name, so create_wearables' must be item_bones'
        self.assertEqual({bone for bone, _ in port.WEARABLE_ON_POKEMON.values()}, {"faceItem", "hatItem"})
        self.assertTrue({"faceItem", "hatItem"} <= {bone for bone, _ in port.ITEM_BONES})
        self.assertTrue({"faceItem", "hatItem"} <= set(port.ITEM_BONE_NAMES))
        self.assertNotIn("leftItem", port.HELD_ITEM_POSE)


@unittest.skipUnless(os.path.isdir(port.cobblemon), "needs the Cobblemon clone under java/")
class Wearables(unittest.TestCase):
    def setUp(self):
        self.rp = tempfile.mkdtemp()
        os.makedirs(f"{self.rp}/attachables")
        self.saved = {k: getattr(port, k) for k in ("resourcePack", "modelsBedrock", "animationsBedrock", "texturesEntityBedrock", "animationControllersBedrock", "itemsBedrock")}
        for k in self.saved: setattr(port, k, self.rp if k == "resourcePack" else f"{self.rp}/{k}")
        os.makedirs(port.animationControllersBedrock)
        # a temporary folder, which a running server's junctions do not reach
        with unittest.mock.patch.object(port, "refuse_while_server_runs", lambda: None): port.create_wearables()

    def tearDown(self):
        for k, v in self.saved.items(): setattr(port, k, v)
        shutil.rmtree(self.rp)

    def test_a_player_wears_it_or_holds_it(self):
        with open(f"{port.animationControllersBedrock}/wearable.animation_controllers.json") as f:
            states = json.load(f)["animation_controllers"]["controller.animation.cobblemon_wearable.slot"]["states"]
        self.assertEqual(set(states), {"worn", "first", "third"})

    def test_a_pokemon_holds_a_plain_stand_in_whose_one_bone_follows_its_face_or_hat(self):
        # the client draws no attachable for a wearable item a mob holds, only the flat item
        def bones(name):
            with open(f"{port.modelsBedrock}/wearable/{name}.geo.json") as f: return [b["name"] for b in json.load(f)["minecraft:geometry"][0]["bones"]]
        self.assertEqual(bones("black_glasses"), ["head", "held"])
        self.assertEqual(bones("black_glasses_on_pokemon"), ["faceItem"])
        self.assertEqual(bones("rocky_helmet_on_pokemon"), ["hatItem"])
        with open(f"{port.itemsBedrock}/general/black_glasses_on_pokemon.json") as f: item = json.load(f)["minecraft:item"]
        self.assertEqual(item["description"], {"identifier": "cobblemon:black_glasses_on_pokemon", "menu_category": {"category": "items"}})
        self.assertNotIn("minecraft:wearable", item["components"])
        with open(f"{self.rp}/attachables/wearable_black_glasses_on_pokemon.json") as f: attachable = json.load(f)["minecraft:attachable"]["description"]
        self.assertEqual(attachable["identifier"], "cobblemon:black_glasses_on_pokemon")
        self.assertNotIn("animations", attachable)


class NativeHeldEntity(unittest.TestCase):
    def test_the_icon_way_comes_out_and_attachables_go_in(self):
        with tempfile.TemporaryDirectory() as folder:
            entity = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
                "identifier": "cobblemon:p0001_bulbasaur",
                "materials": {"default": "entity_alphatest", "held": "entity_alphatest"},
                "textures": {"default": "textures/entity/0001_bulbasaur/bulbasaur", "blank": "textures/entity/blank",
                             "held_1": "textures/items/oran_berry", "held_610": "textures/items/cobblemon_slots/held_0"},
                "geometry": {"g": "geometry.bulbasaur", "g_held": "geometry.bulbasaur.held"},
                "animations": {"pose": "controller.animation.bulbasaur.pose"},
                "scripts": {"animate": ["pose"]},
                "render_controllers": ["controller.render.bulbasaur", {"controller.render.bulbasaur_held": "q.property('cobblemon:held_index') > 0"}]}}}
            controllers = {"format_version": "1.8.0", "render_controllers": {"controller.render.bulbasaur": {}, "controller.render.bulbasaur_held": {}}}
            path, rc_path = os.path.join(folder, "0001_bulbasaur.entity.json"), os.path.join(folder, "0001_bulbasaur.render_controllers.json")
            with open(path, "w") as file: json.dump(entity, file)
            with open(rc_path, "w") as file: json.dump(controllers, file)
            self.assertTrue(port.native_held_entity(path, rc_path))
            self.assertTrue(port.native_held_entity(path, rc_path))   # a second run changes nothing more
            with open(path) as file: desc = json.load(file)["minecraft:client_entity"]["description"]
            with open(rc_path) as file: rc = json.load(file)["render_controllers"]
        self.assertEqual(sorted(desc["textures"]), ["blank", "default"])
        self.assertEqual(desc["geometry"], {"g": "geometry.bulbasaur"})
        self.assertNotIn("held", desc["materials"])
        self.assertEqual(desc["render_controllers"], ["controller.render.bulbasaur"])
        self.assertEqual(list(rc), ["controller.render.bulbasaur"])
        self.assertTrue(desc["enable_attachables"])
        self.assertEqual(desc["animations"]["held_item"], "animation.cobblemon.held_item")
        self.assertEqual(desc["scripts"]["animate"], ["pose", "held_item"])

    def test_an_entity_that_is_no_pokemon_is_left_alone(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "npc.entity.json")
            entity = {"minecraft:client_entity": {"description": {"identifier": "cobblemon:npc", "render_controllers": ["controller.render.npc"]}}}
            with open(path, "w") as file: json.dump(entity, file)
            self.assertFalse(port.native_held_entity(path, os.path.join(folder, "none.json")))
            with open(path) as file: self.assertEqual(json.load(file), entity)


if __name__ == "__main__":
    unittest.main()
