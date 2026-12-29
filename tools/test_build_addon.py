"""python -m unittest tools/test_build_addon.py: the downloads tools/build_addon.py makes and their names."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_addon  # noqa: E402


class Names(unittest.TestCase):
    def test_slug_drops_a_leading_cobblemon(self):
        self.assertEqual(build_addon.slug("Cobblemon Pokemon Badges"), "pokemon-badges")
        self.assertEqual(build_addon.slug("Mega Showdown"), "mega-showdown")
        self.assertEqual(build_addon.slug("Radical Gyms & Structures"), "radical-gyms-structures")
        self.assertEqual(build_addon.slug("Trainer's Bag"), "trainers-bag")

    def test_every_part_has_one_download(self):
        found = build_addon.archives()
        parts = build_addon.parts_json.load()["parts"]
        self.assertEqual(set(found), {"vanilla", "ex"} | set(parts))
        names = [name for name, _, _ in found.values()]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(found["vanilla"][0], "cobblemon-bedrock.mcaddon")
        self.assertEqual(found["ex"][0], "cobblemon-ex.mcaddon")
        self.assertTrue(all(n.startswith("cobblemon-") and n.endswith(".mcaddon") for n in names))

    def test_an_add_on_packs_its_own_folders(self):
        _, source, packs = build_addon.archives()["cobblemonrepel"]
        self.assertIsNone(source)
        self.assertEqual(packs, {"cobblemonrepel_behavior_pack": "development_behavior_packs/cobblemonrepel",
                                 "cobblemonrepel_resource_pack": "development_resource_packs/cobblemonrepel"})




class DefinitionGroups(unittest.TestCase):
    def test_group_only_unambiguous_files_and_matching_versions(self):
        import json
        for kind in build_addon.GROUPABLE:
            def source(name, ids, version="1.8.0", **extra):
                return name, json.dumps({"format_version": version, kind: {i: {"name": name} for i in ids}, **extra}).encode()
            files = [source("one", ["a"]), source("two", ["b"]), source("three", ["c"], "1.10.0"),
                     source("four", ["d", "shared"]), source("five", ["SHARED"]), source("six", ["e"], extra=True)]
            result = dict(build_addon.group_definitions(kind, files))
            self.assertEqual(set(result), {"one", "three", "four", "five", "six"})
            self.assertEqual(json.loads(result["one"])[kind], {"a": {"name": "one"}, "b": {"name": "two"}})
            for name, data in files[2:]:
                self.assertEqual(result[name], data)
            self.assertEqual(result, dict(build_addon.group_definitions(kind, files)))
            files.append(("bad", b"// unparsed"))
            self.assertEqual(files, list(build_addon.group_definitions(kind, files)))

    def test_groups_have_both_file_and_byte_limits(self):
        from unittest.mock import patch
        files = [(str(n), ('{"format_version":"1","animations":{"entry%s":{}}}' % n).encode()) for n in range(5)]
        with patch.object(build_addon, "GROUP_FILES", 2):
            self.assertEqual(len(list(build_addon.group_definitions("animations", files))), 3)
        with patch.object(build_addon, "GROUP_BYTES", 64):
            self.assertEqual(list(build_addon.group_definitions("animations", files)), files)


class FakePacks(unittest.TestCase):
    """Packs written into a temporary root, which build_addon reads instead of the repository."""

    def setUp(self):
        import tempfile
        self.dir = tempfile.TemporaryDirectory()
        self.old = build_addon.SOURCE
        build_addon.SOURCE = self.dir.name

    def tearDown(self):
        build_addon.SOURCE = self.old
        self.dir.cleanup()

    def write(self, pack, relative, data):
        path = os.path.join(self.dir.name, pack, *relative.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle: handle.write(data)

    def png(self, pack, name, colour):
        import io
        from PIL import Image
        out = io.BytesIO()
        Image.new("RGBA", (4, 4), colour).save(out, "PNG")
        self.write(pack, f"{name}.png", out.getvalue())

    def test_group_in_ex_only_and_enforce_classic_limit(self):
        import io
        import zipfile
        from unittest.mock import patch
        rp = "development_resource_packs/cobblemon"
        for name in ("one", "two"):
            self.write(rp, f"render_controllers/{name}.json",
                       ('{"format_version":"1.8.0","render_controllers":{"controller.render.%s":{}}}' % name).encode())
        for folder, count in (("cobblemon_resource_pack", 2), ("cobblemon_ex_resource_pack", 1)):
            with zipfile.ZipFile(io.BytesIO(build_addon.build({folder: rp}))) as z:
                self.assertEqual(len(z.namelist()), count)
        with patch.object(zipfile, "ZIP_FILECOUNT_LIMIT", 1), self.assertRaisesRegex(ValueError, "two.json"):
            build_addon.build({"cobblemon_resource_pack": rp})

    def entity(self, pack, name, textures):
        import json
        self.write(pack, f"entity/{name}.entity.json", json.dumps(
            {"format_version": "1.10.0", "minecraft:client_entity": {"description": {"identifier": f"t:{name}", "textures": textures}}}).encode())

    def archive(self, packs, names_from=None):
        import io
        import json
        import zipfile
        with zipfile.ZipFile(io.BytesIO(build_addon.build(packs, names_from))) as archive:
            files = set(archive.namelist())
            entities = {n: json.loads(archive.read(n))["minecraft:client_entity"]["description"]["textures"]
                        for n in files if n.endswith(".entity.json")}
        return files, entities


class Folding(FakePacks):
    """Entity textures with the same pixels go into the archive once, and every entity naming one names the kept one."""

    def test_a_copy_is_folded_into_the_first(self):
        rp = "development_resource_packs/x"
        self.png(rp, "textures/entity/x/a", (1, 2, 3, 255))
        self.png(rp, "textures/entity/x/b", (1, 2, 3, 255))
        self.png(rp, "textures/entity/x/c", (9, 2, 3, 255))
        self.entity(rp, "x", {"default": "textures/entity/x/a", "shiny": "textures/entity/x/b", "other": "textures/entity/x/c"})
        files, entities = self.archive({"x_rp": rp})
        self.assertIn("x_rp/textures/entity/x/a.png", files)
        self.assertNotIn("x_rp/textures/entity/x/b.png", files)
        self.assertIn("x_rp/textures/entity/x/c.png", files)
        self.assertEqual(entities["x_rp/entity/x.entity.json"],
                         {"default": "textures/entity/x/a", "shiny": "textures/entity/x/a", "other": "textures/entity/x/c"})

    def test_a_copy_another_pack_names_is_kept(self):
        rp, base = "development_resource_packs/x", "development_resource_packs/base"
        self.png(rp, "textures/entity/x/a", (1, 2, 3, 255))
        self.png(rp, "textures/entity/x/b", (1, 2, 3, 255))
        self.entity(rp, "x", {"default": "textures/entity/x/a", "shiny": "textures/entity/x/b"})
        self.entity(base, "y", {"default": "textures/entity/x/b"})
        files, _ = self.archive({"x_rp": rp}, {base: build_addon.tracked(base)})
        self.assertIn("x_rp/textures/entity/x/b.png", files)

    def test_a_copy_a_script_names_is_kept(self):
        rp = "development_resource_packs/x"
        self.png(rp, "textures/entity/x/a", (1, 2, 3, 255))
        self.png(rp, "textures/entity/x/b", (1, 2, 3, 255))
        self.entity(rp, "x", {"default": "textures/entity/x/a"})
        self.write(rp, "scripts/s.js", b'const t = "textures/entity/x/b";')
        files, _ = self.archive({"x_rp": rp})
        self.assertIn("x_rp/textures/entity/x/b.png", files)

    def test_a_copy_another_download_names_is_kept(self):
        rp, addon = "development_resource_packs/x", "development_resource_packs/addon"
        self.png(rp, "textures/entity/x/a", (1, 2, 3, 255))
        self.png(rp, "textures/entity/x/b", (1, 2, 3, 255))
        self.entity(rp, "x", {"default": "textures/entity/x/a", "shiny": "textures/entity/x/b"})
        self.entity(addon, "x", {"shiny": "textures/entity/x/b"})
        files, _ = self.archive({"x_rp": rp}, None)
        self.assertNotIn("x_rp/textures/entity/x/b.png", files)
        import io
        import zipfile
        with zipfile.ZipFile(io.BytesIO(build_addon.build({"x_rp": rp}, None, {addon: build_addon.tracked(addon)}))) as archive:
            self.assertIn("x_rp/textures/entity/x/b.png", archive.namelist())


class Animations(FakePacks):
    """An animation nothing names stays out of the archive; one an entity, a script or another download names goes in."""

    def animations(self, pack, names):
        import json
        self.write(pack, "animations/a.animation.json", json.dumps(
            {"format_version": "1.8.0", "animations": {n: {"loop": True} for n in names}}).encode())

    def shipped(self, packs, elsewhere=None):
        import io
        import json
        import zipfile
        with zipfile.ZipFile(io.BytesIO(build_addon.build(packs, None, elsewhere))) as archive:
            name = next((n for n in archive.namelist() if n.endswith("a.animation.json")), None)
            return set(json.loads(archive.read(name))["animations"]) if name else set()

    def test_only_named_animations_ship(self):
        rp, bp = "development_resource_packs/x", "development_behavior_packs/x"
        self.animations(rp, ["animation.x.walk", "animation.x.sad", "animation.cobblemon_fx.tackle.0", "animation.x.cry"])
        self.write(rp, "entity/x.entity.json", b'{"minecraft:client_entity":{"description":{"identifier":"t:x","animations":{"walk":"animation.x.walk"}}}}')
        self.write(bp, "scripts/fx.js", b'const A = {"cry": "animation.x.cry"}; e.playAnimation(`animation.cobblemon_fx.${m}.0`);')
        self.assertEqual(self.shipped({"x_rp": rp, "x_bp": bp}), {"animation.x.walk", "animation.x.cry", "animation.cobblemon_fx.tackle.0"})

    def test_an_animation_another_download_names_ships(self):
        rp, other = "development_resource_packs/x", "development_resource_packs/other"
        self.animations(rp, ["animation.x.walk", "animation.x.mega"])
        self.write(other, "entity/x.entity.json", b'{"minecraft:client_entity":{"description":{"identifier":"t:x","animations":{"m":"animation.x.mega"}}}}')
        self.assertEqual(self.shipped({"x_rp": rp}), set())
        self.assertEqual(self.shipped({"x_rp": rp}, {other: build_addon.tracked(other)}), {"animation.x.mega"})


class Entries(FakePacks):
    """Only files go into the archive: a zip without zip64 holds 65,535 entries, which EX would pass with an entry for
    every folder as well (2.0.7 had 4,753 of them)."""

    def test_no_folder_entries(self):
        rp = "development_resource_packs/x"
        self.png(rp, "textures/ui/x/icons/i0p00", (1, 2, 3, 255))
        self.entity(rp, "x", {"default": "textures/ui/x/icons/i0p00"})
        files, _ = self.archive({"x_rp": rp})
        self.assertEqual(files, {"x_rp/textures/ui/x/icons/i0p00.png", "x_rp/entity/x.entity.json"})


class SmallTextures(FakePacks):
    """Cobblemon EX's half-size entity textures, which the game takes on a device with little memory."""

    def build(self, **options):
        import io
        import zipfile
        rp = "development_resource_packs/x"
        self.write(rp, "manifest.json", b'{"format_version": 2, "header": {"name": "x", "version": [1, 0, 0]}}')
        self.picture(rp, "textures/entity/x/big", 256)
        self.picture(rp, "textures/entity/x/little", 64)
        self.picture(rp, "textures/ui/x/big", 256)
        self.entity(rp, "x", {"default": "textures/entity/x/big", "small": "textures/entity/x/little"})
        return zipfile.ZipFile(io.BytesIO(build_addon.build({"x_rp": rp}, **options)))

    def picture(self, pack, name, size):
        """Clear but for a drawn square, whose left column is one texel wide and right edge stops half way into a four."""
        import io
        from PIL import Image
        out, image = io.BytesIO(), Image.new("RGBA", (size, size), (0, 0, 0, 0))
        image.paste((200, 100, 50, 255), (8, 8, 24, 24))
        image.paste((10, 20, 30, 0), (32, 32, 34, 34))   # a texel that glows all over: colour with alpha 0
        image.putpixel((40, 40), (255, 255, 255, 255))   # one texel of its four
        image.save(out, "PNG")
        self.write(pack, f"{name}.png", out.getvalue())

    def test_only_large_entity_textures_get_a_small_copy(self):
        import io
        import json
        from PIL import Image
        with self.build(small_textures=True) as archive:
            names = set(archive.namelist())
            self.assertEqual({n for n in names if "/subpacks/" in n}, {"x_rp/subpacks/small/textures/entity/x/big.png", "x_rp/subpacks/full/readme.txt"})
            subpacks = json.loads(archive.read("x_rp/manifest.json"))["subpacks"]
            self.assertEqual({s["folder_name"] for s in subpacks}, {"small", "full"})
            self.assertLess(min(s["memory_tier"] for s in subpacks), 14, "a 4 GB phone has a subpack to take")
            full, small = (Image.open(io.BytesIO(archive.read(n))).convert("RGBA") for n in ("x_rp/textures/entity/x/big.png", "x_rp/subpacks/small/textures/entity/x/big.png"))
        self.assertEqual((full.size, small.size), ((256, 256), (128, 128)))
        self.assertEqual(small.getpixel((4, 4)), (200, 100, 50, 255))
        self.assertEqual(small.getpixel((3, 4)), (0, 0, 0, 0))
        self.assertEqual(small.getpixel((16, 16)), (10, 20, 30, 0), "a glowing texel keeps its colour")
        self.assertEqual(small.getpixel((20, 20)), (0, 0, 0, 0))

    def test_a_block_face_far_past_its_size_gets_one_of_128(self):
        import io
        from PIL import Image
        def png(*size):
            out = io.BytesIO(); Image.new("RGBA", size, (90, 60, 30, 255)).save(out, "PNG"); return out.getvalue()
        small = build_addon.small_block(png(1024, 1024))
        self.assertEqual(Image.open(io.BytesIO(small)).size, (128, 128))
        self.assertEqual(Image.open(io.BytesIO(small)).convert("RGBA").getpixel((64, 64)), (90, 60, 30, 255))
        self.assertIsNone(build_addon.small_block(png(128, 128)))
        self.assertIsNone(build_addon.small_block(png(64, 768)), "a flipbook keeps its frames")

    def test_the_other_downloads_have_none(self):
        import json
        with self.build() as archive:
            self.assertFalse([n for n in archive.namelist() if "/subpacks/" in n])
            self.assertNotIn("subpacks", json.loads(archive.read("x_rp/manifest.json")))


if __name__ == "__main__":
    unittest.main()
