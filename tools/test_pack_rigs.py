"""EX must retain gameplay and render bindings when merging unanimated joints."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_rigs as rigs


class RigTests(unittest.TestCase):
    def setUp(self):
        def actor(name, model, animations):
            return {"minecraft:client_entity": {"description": {
                "identifier": name, "geometry": {"default": model},
                "render_controllers": [{"render": "q.is_baby"}], "animations": animations}}}
        self.files = {
            "entity/0001_first.entity.json": actor("first", "geometry.base", {"walk": "animation.walk"}),
            "entity/0002_second.entity.json": actor("second", "geometry.copy", {}),
            "entity/0003_other.entity.json": actor("other", "geometry.other", {}),
            "render_controllers/parts.json": {"render_controllers": {"render": {
                "part_visibility": [{"*": True}, {"Mask": False}], "materials": [{"Wing": "material.gold"}]}}},
            "animations/pose.json": {"animations": {
                "animation." + k: {"bones": {k.upper(): {}}} for k in ("walk", "jump", "sleep", "hit", "fly")}}}

    def guards(self):
        by_actor, shared = {}, set()
        rigs.script_clips(b'export const FX_ANIMS = {"first":{"jump":"animation.jump"}};\n'
                          b'export const FX_PRIMARY = {"second":{"animation.sleep":[1,0.25]}};\n'
                          b'export const CONTENT = {"tables":{"FX_ANIMS":{"other":{"air":"animation.fly"}}}};\n'
                          b'playAnimation("animation.hit");', by_actor, shared)
        return rigs.rig_guards(self.files, lambda p: json.dumps(self.files[p]).encode(),
                               {"geometry.copy": "geometry.base"}, shared, by_actor)

    def test_guard_union_is_per_geometry(self):
        protected = self.guards()
        self.assertTrue({"mask", "wing", "jump", "sleep", "walk", "hit", "leftitem"} <= protected["geometry.base"].protected)
        self.assertNotIn("fly", protected["geometry.base"].protected)
        self.assertTrue({"fly", "hit"} <= protected["geometry.other"].protected)
        self.assertNotIn("jump", protected["geometry.other"].protected)
        self.files["entity/outsider.json"] = self.files["entity/0002_second.entity.json"]
        self.assertNotIn("geometry.base", self.guards())

    def test_unknown_inputs(self):
        del self.files["animations/pose.json"]["animations"]["animation.walk"]
        self.assertNotIn("geometry.base", self.guards())
        self.files["render_controllers/parts.json"]["render_controllers"]["render"]["materials"] = [{"wing*": "mat"}]
        self.assertEqual(self.guards(), {})
        self.files["entity/0003_other.entity.json"]["scripts"] = "q.bone_orientation_trs('hand')"
        self.assertEqual(self.guards(), {})

    def test_splice(self):
        cube = {"origin": [1, 2, 3], "rotation": [20, 40, 30], "pivot": [1, 8, 3]}
        model = {"description": {"identifier": "geometry.base"}, "bones": [
            {"name": "parent", "rotation": [0, 30, 0]},
            {"name": "group", "parent": "parent", "pivot": [5, 5, 5]},
            {"name": "piece", "parent": "group", "cubes": [cube]},
            {"name": "Walk", "parent": "piece", "pivot": [1, 2, 4]},
            {"name": "eye", "parent": "group", "locators": {"spot": [0, 0, 0]}},
            {"name": "faceItem", "parent": "parent"},
            {"name": "mask", "parent": "parent"},
            {"name": "hand", "parent": "parent", "binding": "q.item_slot_to_bone_name(c.item_slot)"},
            {"name": "locator_x", "parent": "parent"}]}
        self.assertEqual(rigs.merge_static(model, self.guards()), 2)
        self.assertEqual(rigs.merge_static(model, self.guards()), 0)
        self.assertEqual(model["bones"][0]["cubes"], [cube])
        self.assertEqual(model["bones"][1], {"name": "Walk", "parent": "parent", "pivot": [1, 2, 4]})
        self.assertEqual(model["bones"][2]["parent"], "parent")

    def test_cubes_cannot_inherit_selective_material_or_mask(self):
        for parent in ("mask", "wing"):
            model = {"description": {"identifier": "geometry.base"}, "bones": [
                {"name": parent}, {"name": "container", "parent": parent},
                {"name": "part", "parent": "container", "cubes": [{"size": [1, 2, 3]}]}]}
            self.assertEqual(rigs.merge_static(model, self.guards()), 0)
            self.assertEqual(len(model["bones"]), 3)
