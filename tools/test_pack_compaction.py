"""Exercise the shipping path for individual downloads and for EX."""
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_addon as build
import pack_compaction as c


class PackTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        settings = patch.multiple(build, ROOT=directory.name, SOURCE=directory.name)
        settings.start()
        self.addCleanup(settings.stop)

    def put(self, path, data, owner="cobblemon"):
        kind = "behavior" if path.startswith(("scripts/", "entities/", c.LOOT)) else "resource"
        file = self.root / f"development_{kind}_packs" / owner / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)

    def files(self, key):
        with patch.object(build, "Image", None):
            packs = build.archives()[key][2]
            with ZipFile(io.BytesIO(build.build(packs, part=key))) as archive:
                return {path.split("/", 1)[1]: archive.read(path) for path in archive.namelist()}

    def core(self):
        self.put("scripts/main.js", b"const PORTRAIT_ALIASES = {};\nconst SAND_POSES = null;")

    def test_static_joints_only_fold_in_composed_ex(self):
        self.core()
        path = "models/entity/species.geo.json"
        self.put(path, c.compact({"format_version": "1.12.0", "minecraft:geometry": [
            {"description": {"identifier": "geometry.test"}, "bones": [
                {"name": "root"}, {"name": "static", "parent": "root"},
                {"name": "moving", "parent": "static"}]}]}))
        self.put("entity/0001_demo.entity.json", c.compact({"minecraft:client_entity": {"description": {
            "identifier": "test:p0001_demo", "geometry": {"default": "geometry.test"},
            "animations": {"walk": "animation.demo.walk"}}}}))
        animation = {"animation_length": 1, "bones": {"moving": {"position": {
            "0": [1, 2, 3], "1": [1, 2, 3]}}}}
        self.put("animations/demo.json", c.compact({"format_version": "1.8.0",
                                                   "animations": {"animation.demo.walk": animation}}))
        vanilla, ex = self.files("vanilla"), self.files("ex")
        def bones(files):
            return json.loads(files[path])["minecraft:geometry"][0]["bones"]
        self.assertEqual(len(bones(vanilla)), 3)
        self.assertEqual(bones(ex), [{"name": "root"}, {"name": "moving", "parent": "root"}])
        self.assertEqual(json.loads(ex["animations/demo.json"])["animations"]["animation.demo.walk"], animation)

    def test_shared_spawn_fields(self):
        self.core()
        forest = {"test": "has_biome_tag", "operator": "==", "value": "forest"}
        row = {"biome": forest, "drops": forest, "id": "first"}
        literal = json.dumps(forest, separators=(",", ":")).encode()
        def export(name, rows):
            return f"export const {name} = {json.dumps(rows)};\r\n".encode()

        fishing = export("WORLD_SPAWNS", [row]) + export("SPECIAL_SPAWNS", [dict(row, id="second")])
        other = export("OTHER", [row])
        self.put("scripts/fishing.js", fishing + other)
        herd = {"members": [{"entity": "test:first", "leader": True}] * 2}
        self.put("scripts/herds.js", export("HERDS", [herd, herd]))
        for key in ("vanilla", "ex"):
            files = self.files(key)
            data = files["scripts/fishing.js"]
            self.assertTrue(data.startswith(b"const _rules = [" + literal + b"];"))
            self.assertTrue(data.endswith(other))
            self.assertEqual(data.count(b'"biome":_rules[0]'), 2)
            self.assertEqual(data.count(b'"drops":' + literal), 2)
            herds = files["scripts/herds.js"]
            self.assertEqual(herds.count(b'"members":_rules[0]'), 2)
            self.assertEqual(herds.count(b'"entity":"test:first"'), 2)
        self.assertEqual(c.share_spawn_rules(other), other)
        self.assertEqual(c.share_spawn_rules(export("HERDS", [herd])), export("HERDS", [herd]))

    def test_ex_does_not_keep_a_whole_species_folder_by_prefix(self):
        self.core()
        folder = "textures/entity/0001_bulbasaur/"
        self.put("entity/actor.json", json.dumps({"texture": folder + "base"}).encode())
        self.put("scripts/pick.js", ('const path = ' + json.dumps(folder + "dynamic") + ' + frame;').encode())
        for name in ("base", "base_unused", "dynamic1", "base_material"):
            self.put(folder + name + ".png", b"png")
        self.put(folder + "base_material.texture_set.json", b"{}")
        ex = self.files("ex")
        self.assertNotIn(folder + "base_unused.png", ex)
        for name in ("base", "dynamic1", "base_material"):
            self.assertIn(folder + name + ".png", ex)
        self.assertIn(folder + "base_unused.png", self.files("vanilla"))

    def test_slot_target_must_be_a_used_item(self):
        slot = "textures/items/cobblemon_slots/display_4"
        icon = "textures/items/hat"
        files = {slot + ".png": b"same", icon + ".png": b"same"}
        def fold(names, protected=()):
            return c.ex_textures(files, files.get, names, protected, lambda data: data)[1]
        self.assertEqual(fold([slot]), {})
        self.assertEqual(fold([slot, icon], [slot]), {})
        self.assertEqual(fold([slot, icon]), {slot: icon})
        files[slot + ".png"] = b"other"
        self.assertEqual(fold([slot, icon]), {})

    def test_ex_shares_the_api_factory_and_preserves_model_notices(self):
        self.core()
        root = "models/entity/"
        for path in ("license", "a/license", "b/license"):
            self.put(root + path, b"shared terms")
        self.put(root + "c/license", b"other terms")
        for addon in ("a", "b"):
            folder = "scripts/addons/" + addon + "/"
            self.put(folder + "cobblemon-api.js", b"export function createAddon() {}")
            self.put(folder + "main.js", b'import { createAddon } from "./cobblemon-api.js";')
        ex = self.files("ex")
        self.assertIn(b"shared terms", ex[root + "license"])
        self.assertIn(b"models/entity/b/", ex[root + "license"])
        self.assertEqual(ex[root + "c/license"], b"other terms")
        self.assertNotIn(root + "a/license", ex)
        self.assertIn("scripts/addons/cobblemon-api.js", ex)
        self.assertIn(b'"../cobblemon-api.js"', ex["scripts/addons/b/main.js"])
        self.assertNotIn("scripts/addons/a/cobblemon-api.js", ex)
        self.assertIn("scripts/addons/a/cobblemon-api.js", self.files("vanilla"))
        self.put("scripts/addons/a/cobblemon-api.js", b"// older version")
        self.assertNotIn("scripts/addons/cobblemon-api.js", self.files("ex"))

    def test_names_and_overrides(self):
        self.core()
        for icon in ("i0100", "i0200", "i0101", "i0102", "f0100", "f0101", "i----"):
            self.put(c.ICONS + icon + ".png", b"same")
        self.put(c.ICONS + "i0101.png", b"other", "missingmons")
        self.put("entity/0043_oddish.entity.json", b'{"minecraft:client_entity":{"description":{"identifier":"cobblemon:p0043_oddish","q":"cobblemon:on_sand"}}}')
        for key in ("vanilla", "ex"):
            files = self.files(key)
            self.assertIn(b'{"f0101":"f0100","i0102":"i0100"}', files["scripts/main.js"])
            self.assertIn(b'new Set(["cobblemon:p0043_oddish"])', files["scripts/main.js"])
            for icon in ("i0100", "i0200", "i0101", "f0100", "i----"):
                self.assertIn(c.ICONS + icon + ".png", files)
            self.assertNotIn(c.ICONS + "f0101.png", files)
            self.assertNotIn(c.ICONS + "i0102.png", files)

    def test_ex_rewrites_references_but_individual_packs_keep_their_models(self):
        self.core()
        for name in ("a", "b", "c"):
            self.put(f"models/entity/{name}.geo.json", c.compact({"format_version": "1.12.0",
                     "minecraft:geometry": [{"description": {"identifier": "geometry." + name},
                                             "bones": [{"name": "head" if name == "c" else "body"}]}]}))
        self.put("entity/demo.entity.json", b'{"geometry":"geometry.b"}')
        ex = self.files("ex")
        self.assertEqual(json.loads(ex["entity/demo.entity.json"])["geometry"], "geometry.a")
        self.assertEqual(len(json.loads(ex["models/entity/a.geo.json"])["minecraft:geometry"]), 2)
        self.assertEqual(sum(name.startswith("models/") for name in ex), 1)
        vanilla = self.files("vanilla")
        self.assertEqual(json.loads(vanilla["entity/demo.entity.json"])["geometry"], "geometry.b")
        self.assertEqual(sum(name.startswith("models/") for name in vanilla), 3)

    def test_script_literals_and_server_animations_keep_their_names(self):
        self.core()
        self.put("scripts/pose.js", b"play('animation.b'); play(`animation.c`);")
        self.put("entity/demo.entity.json", c.compact({"animations": {key: "animation." + key for key in "abcd"}}))
        data = c.compact({"format_version": "1.8.0", "animations": {"animation." + k: {"loop": True} for k in "abcd"}})
        self.put("animations/client.json", data)
        server = self.root / "development_behavior_packs/cobblemon/animations/server.json"
        server.parent.mkdir()
        server.write_bytes(data)
        ex = self.files("ex")
        self.assertEqual(json.loads(ex["entity/demo.entity.json"])["animations"],
                         {"a": "animation.a", "b": "animation.b", "c": "animation.c", "d": "animation.a"})
        self.assertEqual(json.loads(ex["animations/server.json"]), json.loads(data))

    def test_ex_shares_render_controllers_and_compacts_planes_only_in_the_composition(self):
        self.core()
        for name in "ab":
            self.put(f"entity/{name}.json", c.compact({"render_controllers": ["controller.render." + name]}))
            self.put(f"render_controllers/{name}.json", c.compact({"format_version": "1.10.0",
                     "render_controllers": {"controller.render." + name: {"geometry": "Geometry.default"}}}))
        path = "models/entity/leaf.geo.json"
        self.put(path, c.compact({"format_version": "1.12.0", "minecraft:geometry": [
            {"description": {"identifier": "geometry.leaf"}, "bones": [{"name": "leaf",
             "cubes": [{"uv": [0, 0], "size": [1, 2, 0]}]}]}]}))

        def uv(files):
            return json.loads(files[path])["minecraft:geometry"][0]["bones"][0]["cubes"][0]["uv"]

        vanilla, ex = self.files("vanilla"), self.files("ex")
        self.assertEqual(uv(vanilla), [0, 0])
        self.assertEqual(set(uv(ex)), {"north", "south"})
        self.assertIn("render_controllers/b.json", vanilla)
        self.assertNotIn("render_controllers/b.json", ex)
        self.assertEqual(json.loads(ex["entity/b.json"])["render_controllers"], ["controller.render.a"])
        self.assertEqual(json.loads(vanilla["entity/b.json"])["render_controllers"], ["controller.render.b"])

    def test_standalone_species_do_not_depend_on_each_other(self):
        for owner, num in (("missingmons", "01"), ("mega_showdown", "02")):
            self.put("scripts/content.js", b"export const CONTENT = {};", owner)
            for code in ("00", "01"):
                self.put(c.ICONS + "i" + num + code + ".png", b"same", owner)
        for owner, num in (("missingmons", "01"), ("mega_showdown", "02")):
            files = self.files(owner)
            self.assertIn(c.ICONS + "i" + num + "00.png", files)
            self.assertNotIn(c.ICONS + "i" + num + "01.png", files)
            self.assertIn(f'{{"i{num}01":"i{num}00"}}'.encode(), files["scripts/content.js"])

    def test_dialogue_preserves_trainer_ids(self):
        self.put("scripts/rct.js", b"const TRAINER_FACES = {};", "rctmod")
        for n in (0, 1, 2):
            self.put(f"{c.DIALOGUE}face_rct_{n}.png", b"x" if n < 2 else b"y", "rctmod")
        files = self.files("rctmod")
        self.assertIn(b'{"1":0}', files["scripts/rct.js"])
        self.assertNotIn(c.DIALOGUE + "face_rct_1.png", files)
        self.assertIn(c.DIALOGUE + "face_rct_2.png", files)

    def test_external_loot_consumer_keeps_its_table(self):
        self.core()
        paths = [c.LOOT + f"000{n}_bird_0.json" for n in (1, 2, 3)]
        for path in paths:
            self.put(path, b'{"pools":[]}')
        self.put("entities/bird.json", json.dumps(paths).encode())
        self.put("entities/bird.json", json.dumps(paths[1]).encode(), "mega_showdown")
        base = self.files("vanilla")
        self.assertIn(paths[1], base)
        self.assertNotIn(paths[2], base)
        self.assertEqual(json.loads(base["entities/bird.json"]), [paths[0], paths[1], paths[0]])
        self.assertEqual(json.loads(self.files("ex")["entities/bird.json"]), [paths[0]] * 3)


class ClientDefinitions(unittest.TestCase):
    def test_only_exact_unambiguous_model_payloads_share_a_target(self):
        def model(name, version="1.12.0", bone="root"):
            return c.compact({"format_version": version, "minecraft:geometry": [
                {"description": {"identifier": "geometry." + name}, "bones": [{"name": bone}]}]})
        files = {"models/entity/" + key + ".geo.json": value for key, value in {
            "a": model("a"), "b": model("b"), "c": model("c", bone="tail"), "v": model("v", "1.21.0"),
            "d": model("d"), "e": model("D"), "s": model("scripted")}.items()}
        files["models/blocks/a.geo.json"] = model("block")
        aliases = c.client_aliases(files, files.get, set(), set(), {"geometry.scripted"})
        self.assertEqual(aliases, {"geometry.b": "geometry.a"})
        survivors = [(p, out) for p, value in files.items() if (out := c.compact_client(p, value, aliases))]
        groups = dict(c.group_models(survivors))
        self.assertEqual(len(groups), 5)
        self.assertIn("models/entity/d.geo.json", groups)
        self.assertIn("models/entity/e.geo.json", groups)
        self.assertEqual(len(dict(c.group_models(survivors, max_files=1))), 7)
        self.assertEqual(c.compact_client("entity/a.json", b'["geometry.b","geometry.b_2"]', aliases),
                         b'["geometry.a","geometry.b_2"]')

    def test_animations_keep_dynamic_names_unused_targets_and_collisions(self):
        files = {"animations/test.json": c.compact({"format_version": "1.8.0",
                 "animations": {"animation." + x: {"loop": True} for x in ["a", "b", "c", "d", "e", "f"]}}),
                 "animations/repeated.json": c.compact({"format_version": "1.8.0", "animations": {"animation.f": {}}})}
        played = {"animation." + x for x in "bcdef"}
        aliases = c.client_aliases(files, files.get, played, {"animation.d"}, {"animation.e"})
        self.assertEqual(aliases, {"animation.c": "animation.b"})
        path = "animations/test.json"
        self.assertNotIn("animation.c", json.loads(c.compact_client(path, files[path], aliases))["animations"])
        files["models/entity/comment.json"] = b'// Unknown definition'
        self.assertEqual(c.client_aliases(files, files.get, played, set(), set()), {})


class ResourceBudget(unittest.TestCase):
    def test_planar_faces_match_box_uv_on_each_axis(self):
        for size, expected in [
            ([0, 4, 2], {"east": ([10, 22], [2, 4]), "west": ([12, 22], [2, 4])}),
            ([3, 0, 2], {"up": ([12, 20], [3, 2]), "down": ([15, 22], [3, -2])}),
            ([3, 4, 0], {"north": ([10, 20], [3, 4]), "south": ([13, 20], [3, 4])}),
        ]:
            with self.subTest(size=size):
                cube = {"uv": [10, 20], "size": size, "pivot": [1, 2, 3], "rotation": [0, 40, 0]}
                model = {"bones": [{"name": "leaf", "cubes": [cube]}]}
                self.assertEqual(c.trim_planes(model), 1)
                self.assertEqual({name: (face["uv"], face["uv_size"]) for name, face in cube["uv"].items()}, expected)
                self.assertEqual(cube["rotation"], [0, 40, 0])
                self.assertEqual(c.trim_planes(model), 0)

    def test_preserve_mirrors_inflation_and_nonstandard_boxes(self):
        for extra in ({"mirror": True}, {"inflate": 0.01}, {"size": [1, 0, 0]}, {"size": [1.1, 2, 0]},
                      {"size": [1, 1, 1]}, {"uv": [0, -1]}, {"uv": [0, 0.5]}, {"uv": {"north": {}}}):
            cube = {"uv": [0, 0], "size": [1, 2, 0], **extra}
            self.assertEqual(c.trim_planes({"bones": [{"cubes": [cube]}]}), 0)
        for prop in ("mirror", "inflate"):
            self.assertEqual(c.trim_planes({"bones": [{prop: 1, "cubes": [{"uv": [1, 2], "size": [1, 2, 0]}]}]}), 0)

    def test_controllers_preserve_actor_slots_state_order_and_script_names(self):
        def key(name):
            return "controller.animation." + name
        def entity(names):
            return c.compact({"animations": {n: key(n) for n in names}})
        def controllers(names):
            return json.dumps({"format_version": "1.10.0", "animation_controllers": {
                key(k): {"states": {s: {} for s in ("ab" if k != "d" else "ba")}} for k in names}}).encode()
        files = {"entity/p.json": entity("ae"), "entity/q.json": entity("bc"),
                 "attachables/s.json": entity("df"), "animation_controllers/a.json": controllers("a"),
                 "animation_controllers/c.json": controllers("cdef"),
                 "animation_controllers/b.json": controllers("b")}
        aliases = c.shared_controllers(files, files.get, {key("f")})
        self.assertEqual(aliases, {key("b"): key("a")})
        self.assertIsNone(c.compact_resource("animation_controllers/b.json", controllers("b"), aliases))
        self.assertEqual(json.loads(c.compact_resource("entity/q.json", entity("bc"), aliases)),
                         {"animations": {"b": key("a"), "c": key("c")}})
        files["animation_controllers/collision.json"] = controllers("A")
        self.assertNotIn(key("b"), c.shared_controllers(files, files.get, set()))
        files["animation_controllers/bad.json"] = b"// comment"
        self.assertEqual(c.shared_controllers(files, files.get, set()), {})
