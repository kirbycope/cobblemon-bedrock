"""python -m unittest tools/split/test_compose_ex.py: Cobblemon EX's merge rules (tools/split/compose_ex.py)."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compose_ex  # noqa: E402


class MergeJson(unittest.TestCase):
    def test_objects_merge_by_key(self):
        a = {"texture_data": {"cobblemon_poke_ball": {"textures": "a"}}}
        b = {"texture_data": {"repel_repel": {"textures": "b"}}}
        self.assertEqual(compose_ex.merge_json(a, b)["texture_data"].keys(), {"cobblemon_poke_ball", "repel_repel"})

    def test_same_key_same_value_is_fine(self):
        a = {"x": {"textures": "a"}}
        self.assertEqual(compose_ex.merge_json(a, json.loads(json.dumps(a))), a)

    def test_same_key_other_value_is_a_conflict(self):
        with self.assertRaises(compose_ex.Conflict):
            compose_ex.merge_json({"x": {"textures": "a"}}, {"x": {"textures": "b"}})

    def test_flipbooks_merge_by_texture(self):
        a = [{"flipbook_texture": "t/a", "atlas_tile": "a"}]
        b = [{"flipbook_texture": "t/a", "atlas_tile": "a"}, {"flipbook_texture": "t/b", "atlas_tile": "b"}]
        self.assertEqual([f["atlas_tile"] for f in compose_ex.merge_json(a, b)], ["a", "b"])

    def test_catalog_groups_merge_by_name(self):
        a = [{"category": "items", "groups": [{"group": {"name": "balls"}, "items": ["cobblemon:poke_ball"]}]}]
        b = [{"category": "items", "groups": [{"group": {"name": "repels"}, "items": ["repel:repel"]}]}]
        merged = compose_ex.merge_json(a, b)
        self.assertEqual(len(merged), 1)
        self.assertEqual([g["group"]["name"] for g in merged[0]["groups"]], ["balls", "repels"])

    def test_a_files_header_keeps_the_first_packs(self):
        a = {"resource_pack_name": "cobblemon", "padding": 8, "texture_data": {"a": {"textures": "a"}}}
        b = {"resource_pack_name": "cobblemonrepel", "padding": 8, "texture_data": {"b": {"textures": "b"}}}
        merged = compose_ex.merge_json(a, b, header=True)
        self.assertEqual(merged["resource_pack_name"], "cobblemon")
        self.assertEqual(set(merged["texture_data"]), {"a", "b"})
        with self.assertRaises(compose_ex.Conflict):   # deeper down a clash is still one
            compose_ex.merge_json({"texture_data": {"a": {"textures": "a"}}}, {"texture_data": {"a": {"textures": "x"}}}, header=True)

    def test_plain_lists_union(self):
        self.assertEqual(compose_ex.merge_json(["en_US"], ["en_US", "de_DE"]), ["en_US", "de_DE"])


class MergeLang(unittest.TestCase):
    def test_keys_added_and_comments_kept(self):
        merged = compose_ex.merge_lang("## Cobblemon\nitem.a=A\n", "item.b=B\n")
        self.assertEqual(merged, "## Cobblemon\nitem.a=A\nitem.b=B\n")

    def test_same_key_same_text_ignoring_the_comment(self):
        self.assertEqual(compose_ex.merge_lang("item.a=A\t#\n", "item.a=A\n"), "item.a=A\t#\n")

    def test_same_key_other_text_is_a_conflict(self):
        with self.assertRaises(compose_ex.Conflict):
            compose_ex.merge_lang("item.a=A\n", "item.a=B\n")

    # each run of port.py translates from the Java mods it fetched: one pack has a key in English, the other translated
    def test_a_translation_stands_against_english(self):
        english = {"item.a": "Moon"}
        self.assertEqual(compose_ex.merge_lang("item.a=Moon\n", "item.a=Lua\n", "pt_PT.lang", english), "item.a=Lua\n")
        self.assertEqual(compose_ex.merge_lang("item.a=Lua\n", "item.a=Moon\n", "pt_PT.lang", english), "item.a=Lua\n")

    def test_two_translations_are_still_a_conflict(self):
        with self.assertRaises(compose_ex.Conflict):
            compose_ex.merge_lang("item.a=Lua\n", "item.a=Luar\n", "pt_PT.lang", {"item.a": "Moon"})


class Lay(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = self.dir.name

    def tearDown(self):
        self.dir.cleanup()

    def write(self, name, text):
        path = os.path.join(self.root, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as file:
            file.write(text)
        return path

    def test_a_new_file_is_copied(self):
        target = os.path.join(self.root, "out", "a.json")
        compose_ex.lay(target, self.write("a.json", "{}"), "entities/a.json", "x", {})
        self.assertTrue(os.path.exists(target))

    def test_the_same_path_with_other_bytes_is_a_conflict(self):
        target = self.write("out/entities/a.json", "{}")
        with self.assertRaises(compose_ex.Conflict):
            compose_ex.lay(target, self.write("b.json", '{"a": 1}'), "entities/a.json", "x", {})

    def test_a_shared_list_merges(self):
        target = self.write("out/textures/item_texture.json", '{"texture_data": {"a": {"textures": "a"}}}')
        compose_ex.lay(target, self.write("b.json", '{"texture_data": {"b": {"textures": "b"}}}'),
                       "textures/item_texture.json", "x", {})
        with open(target, encoding="utf-8") as file:
            self.assertEqual(set(json.load(file)["texture_data"]), {"a", "b"})

    def test_an_add_ons_copy_of_a_vanilla_file_wins(self):
        target = self.write("out/entities/a.json", '{"from": "vanilla"}')
        owners = {target: compose_ex.VANILLA}
        compose_ex.lay(target, self.write("b.json", '{"from": "addon"}'), "entities/a.json", "x", owners)
        with open(target, encoding="utf-8") as file:
            self.assertEqual(json.load(file), {"from": "addon"})
        self.assertEqual(owners[target], "x")

    def test_with_the_run_an_add_ons_own_copy_stands_and_a_cut_ones_gives_way(self):
        # port.py writes CobbleDollars' shop and CobbleCuisine's Mixer into the add-on's pack alone; a cut add-on's
        # other files are cut from a run, which merges them
        compose_ex.CUT.add("cut")
        try:
            for path, origin, stands in (("ui/cobblemon_addon_screens.json", "shop", "addon"), ("entities/villager_v2.json", "jobs", "addon"),
                                         ("ui/server_form.json", "cut", "addon"), ("entities/a.json", "cut", "run")):
                target = self.write(f"out/{path}", '{"from": "run"}')
                compose_ex.lay(target, self.write("b.json", '{"from": "addon"}'), path, origin, {target: "the legacy run"})
                with open(target, encoding="utf-8") as file:
                    self.assertEqual(json.load(file)["from"], stands, path)
        finally:
            compose_ex.CUT.clear()

    def test_the_overlay_leaves_the_add_ons_own_copies_alone(self):
        with open(os.path.join(compose_ex.OVERLAY, compose_ex.PATCHES), encoding="utf-8") as file:
            patched = {path.split("/", 2)[2] for path in json.load(file)}
        self.assertEqual([p for p in patched if p.startswith("ui/")], [])
        self.assertFalse(patched & {"entities/villager_v2.json", "trading/economy_trades/wandering_trader_trades.json"})

    def test_two_add_ons_differing_is_a_conflict_unless_overlaid(self):
        target = self.write("out/development_behavior_packs/cobblemon/entities/a.json", '{"from": "x"}')
        owners = {target: "x"}
        with self.assertRaises(compose_ex.Conflict):
            compose_ex.lay(target, self.write("b.json", '{"from": "y"}'), "entities/a.json", "y", owners)
        compose_ex.OVERLAID.add("development_behavior_packs/cobblemon/entities/a.json")
        try:
            compose_ex.lay(target, self.write("b.json", '{"from": "y"}'), "entities/a.json", "y", owners)
        finally:
            compose_ex.OVERLAID.clear()
        with open(target, encoding="utf-8") as file:   # the later add-on's copy, for the overlay's patch to go over
            self.assertEqual(json.load(file), {"from": "y"})

    def test_two_cut_add_ons_the_later_ones_copy_stands(self):
        target = self.write("out/textures/ui/cobblemon/icons/is903.png", "from x")
        compose_ex.CUT.update({"x", "y"})
        try:
            compose_ex.lay(target, self.write("b.png", "from y"), "textures/ui/cobblemon/icons/is903.png", "y", {target: "x"})
        finally:
            compose_ex.CUT.clear()
        with open(target, encoding="utf-8") as file:
            self.assertEqual(file.read(), "from y")
        with self.assertRaises(compose_ex.Conflict):   # a cut add-on against one that is not cut still fails
            compose_ex.lay(target, self.write("c.png", "from z"), "textures/ui/cobblemon/icons/is903.png", "z", {target: "y"})

    def test_lenient_lays_the_later_add_on_and_records_the_clash(self):
        target = self.write("out/entities/a.json", '{"from": "x"}')
        compose_ex.LENIENT[0] = True
        compose_ex.CLASHES.clear()
        try:
            compose_ex.lay(target, self.write("b.json", '{"from": "y"}'), "entities/a.json", "y", {target: "x"})
        finally:
            compose_ex.LENIENT[0] = False
        self.assertEqual(compose_ex.CLASHES, [("entities/a.json", "x", "y")])
        with open(target, encoding="utf-8") as file:
            self.assertEqual(json.load(file), {"from": "y"})


class Patches(unittest.TestCase):
    def test_json_ops_set_add_and_delete(self):
        data = {"a": {"b": 1, "c": 2}, "list": [1]}
        ops = [[["a", "b"], 5], [["a", "c"]], [["a", "d", "e"], True], [["list"], [2, 3]]]
        self.assertEqual(compose_ex.apply_patch(data, ops), {"a": {"b": 5, "d": {"e": True}}, "list": [2, 3]})

    def test_an_empty_path_replaces_the_whole(self):
        self.assertEqual(compose_ex.apply_patch([1], [[[], {"x": 1}]]), {"x": 1})

    def test_lang_sets_drops_and_adds(self):
        text = "## header\na=1\nb=2\nc=3\nb=old\n"
        out = compose_ex.apply_lang(text, {"lang": {"b": "two", "d": "4"}, "drop": ["c"]})
        self.assertEqual(out, "## header\na=1\nb=two\nb=two\nd=4\n")

    def test_the_overlay_diff_round_trips(self):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import ex_overlay
        a = {"components": {"health": {"value": 10, "max": 10}, "gone": 1}, "events": [1, 2]}
        b = {"components": {"health": {"value": 40, "max": 40}, "new": {"x": 1}}, "events": [1, 2, 3]}
        ops = ex_overlay.diff(a, b)
        self.assertEqual(compose_ex.apply_patch(json.loads(json.dumps(a)), ops), b)
        self.assertEqual(ex_overlay.diff(a, a), [])


class BuildNumber(unittest.TestCase):
    def test_counts_up_from_one(self):
        with tempfile.TemporaryDirectory() as folder:
            counter = os.path.join(folder, "ex_build.txt")
            self.assertEqual([compose_ex.next_build(counter) for _ in range(3)], [1, 2, 3])

if __name__ == "__main__":
    unittest.main()
