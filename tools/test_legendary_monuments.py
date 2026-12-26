"""Legendary Monuments' part of the port: what tools/nbt_to_mcstructure.py learnt for it (another mod's blocks, stand-ins, the
finer states, item frames, dyes) and port.py's cutting of the models bigger than a block, its books and its chests' items.
python -m unittest tools/test_legendary_monuments.py (no generated pack is needed)."""
import json
import os
import sys
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path[:0] = [REPO, HERE]
import distortion_islands as islands  # noqa: E402
import nbt_to_mcstructure as nbt  # noqa: E402
import port  # noqa: E402


def states(java_name, props):
    """A block's Bedrock states as plain values."""
    return {k: t.value for k, t in nbt.convert_states(java_name, nbt.bedrock_name(java_name, props), props).items()}


class Converter(unittest.TestCase):
    def setUp(self):
        self.kept = nbt.DETAILED, dict(nbt.MOD_BLOCKS), set(nbt.MOD_ITEMS), set(nbt.FACED)
        nbt.DETAILED = True

    def tearDown(self):
        nbt.DETAILED, blocks, items, faced = self.kept
        for table, old in ((nbt.MOD_BLOCKS, blocks), (nbt.MOD_ITEMS, items), (nbt.FACED, faced)):
            table.clear(); table.update(old)

    def test_a_mods_own_block_keeps_its_name_and_its_states(self):
        nbt.MOD_BLOCKS["legendarymonuments:lugia_lock"] = {"facing": "minecraft:cardinal_direction", "activated": "legendarymonuments:activated"}
        self.assertEqual(nbt.bedrock_name("legendarymonuments:lugia_lock"), "legendarymonuments:lugia_lock")
        self.assertEqual(states("legendarymonuments:lugia_lock", {"facing": "west", "activated": "false", "waterlogged": "false"}),
                         {"minecraft:cardinal_direction": "west", "legendarymonuments:activated": 0})

    def test_a_state_whose_values_have_other_names_here(self):
        mapping = {"state": ("legendarymonuments:trial", {"waiting_for_players": "waiting", "inactive": "inactive"}), "activated": ("legendarymonuments:lit", {"true": True, "false": False})}
        out = nbt.mod_states(mapping, {"state": "waiting_for_players", "activated": "true"})
        self.assertEqual({k: t.value for k, t in out.items()}, {"legendarymonuments:trial": "waiting", "legendarymonuments:lit": 1})

    def test_a_mega_showdown_block_the_port_names_needs_no_mega_showdown_pack(self):
        nbt.MOD_BLOCKS["mega_showdown:keystone_ore"] = {}
        self.assertEqual(nbt.bedrock_name("mega_showdown:keystone_ore"), "mega_showdown:keystone_ore")

    def test_which_way_a_door_a_trapdoor_and_a_ladder_face(self):
        door = states("minecraft:spruce_door", {"facing": "east", "half": "upper", "hinge": "right", "open": "false"})
        self.assertEqual((door["minecraft:cardinal_direction"], door["upper_block_bit"], door["door_hinge_bit"], door["open_bit"]), ("south", 1, 1, 0))
        self.assertEqual(states("minecraft:ladder", {"facing": "north"})["facing_direction"], 2)
        self.assertEqual([states("minecraft:spruce_trapdoor", {"facing": f, "half": "top", "open": "true"})["direction"] for f in ("east", "west", "south", "north")], [0, 1, 2, 3])

    def test_the_two_halves_of_a_tall_plant(self):
        for plant in ("tall_grass", "large_fern", "sunflower", "lilac", "rose_bush", "peony"):
            self.assertEqual([states(f"minecraft:{plant}", {"half": h})["upper_block_bit"] for h in ("lower", "upper")], [0, 1], plant)
        self.assertEqual([states("minecraft:tall_seagrass", {"half": h})["sea_grass_type"] for h in ("lower", "upper")], ["double_bot", "double_top"])

    def test_which_way_a_gate_and_a_machine_face(self):
        self.assertEqual(states("minecraft:oak_fence_gate", {"facing": "east", "open": "true"}), {"minecraft:cardinal_direction": "east", "open_bit": 1, "in_wall_bit": 0})
        self.assertEqual([states("minecraft:sticky_piston", {"facing": f})["facing_direction"] for f in ("down", "up", "north", "south", "west", "east")], [0, 1, 3, 2, 5, 4])
        self.assertEqual(states("minecraft:observer", {"facing": "down"})["minecraft:facing_direction"], "down")
        self.assertEqual(states("minecraft:hopper", {"facing": "west"})["facing_direction"], 4)
        self.assertEqual(states("minecraft:repeater", {"facing": "east", "delay": "4"}), {"minecraft:cardinal_direction": "east", "repeater_delay": 3})
        self.assertEqual([states("minecraft:lever", {"face": f, "facing": "north"})["lever_direction"] for f in ("wall", "floor", "ceiling")], ["north", "up_north_south", "down_north_south"])
        self.assertEqual(states("minecraft:bell", {"facing": "west", "attachment": "floor"})["direction"], 3)

    def test_the_skin_of_a_big_mushroom(self):
        sides = lambda *on: {s: "true" if s in on else "false" for s in ("north", "south", "east", "west", "up", "down")}
        cap = lambda *on: states("minecraft:red_mushroom_block", sides(*on))["huge_mushroom_bits"]
        self.assertEqual([cap(), cap("up"), cap("up", "north", "west"), cap("up", "south"), cap("up", "north", "south"), cap("north")], [0, 5, 1, 8, 14, 14])
        self.assertEqual([states("minecraft:mushroom_stem", sides(*on))["huge_mushroom_bits"] for on in ((), ("north",))], [0, 15])

    def test_flowering_leaves_a_building_brings_stay(self):
        self.assertEqual(states("minecraft:flowering_azalea_leaves", {"persistent": "false"})["persistent_bit"], 1)

    def test_the_faces_a_vine_and_lichen_are_on(self):
        self.assertEqual(states("minecraft:vine", {"south": "true", "east": "true"})["vine_direction_bits"], 9)
        self.assertEqual(states("minecraft:glow_lichen", {"down": "true", "east": "true"})["multi_face_direction_bits"], 33)

    def test_a_walls_arms(self):
        wall = states("minecraft:cobblestone_wall", {"north": "low", "east": "tall", "south": "none", "west": "none", "up": "true"})
        self.assertEqual([wall[f"wall_connection_type_{s}"] for s in ("north", "east", "south", "west")] + [wall["wall_post_bit"]], ["short", "tall", "none", "none", 1])

    def test_cobblemons_own_structures_say_how_a_vanilla_block_stands_too(self):
        """a ladder that faced nowhere fell off every Gimmighoul tower"""
        nbt.DETAILED = False
        self.assertEqual(states("minecraft:ladder", {"facing": "east"}), {"facing_direction": 5})
        self.assertEqual(states("minecraft:cobblestone_wall", {"north": "low"})["wall_connection_type_north"], "short")
        self.assertEqual(states("minecraft:vine", {"south": "true"})["vine_direction_bits"], 1)
        self.assertEqual(states("minecraft:mangrove_propagule", {"hanging": "true", "age": "4"}), {"hanging": 1, "propagule_stage": 4})
        self.assertEqual(states("minecraft:big_dripleaf_stem", {"facing": "west"}), {"minecraft:cardinal_direction": "west", "big_dripleaf_head": 0})
        self.assertEqual(states("minecraft:cocoa", {"facing": "north", "age": "2"}), {"direction": 2, "age": 2})
        self.assertEqual(states("minecraft:sea_pickle", {"pickles": "3", "waterlogged": "false"}), {"cluster_count": 2, "dead_bit": 0})

    def test_the_mods_own_blocks_go_without_them_there(self):
        nbt.DETAILED = False
        self.assertNotIn("minecraft:cardinal_direction", nbt.convert_states("cobblemon:apricorn_stairs", "cobblemon:apricorn_stairs", {"facing": "east", "half": "top"}))

    def test_an_item_frame_is_a_block_that_holds_its_item(self):
        nbt.MOD_ITEMS.add("legendarymonuments:lugia_key")
        name, set_, data = nbt.item_frame({"id": "minecraft:glow_item_frame", "Facing": 3, "ItemRotation": 2, "Item": {"id": "legendarymonuments:lugia_key", "count": 1}})
        entity = data.value["block_entity_data"].value
        self.assertEqual((name, set_["facing_direction"].value, entity["id"].value, entity["ItemRotation"].value), ("glow_frame", 3, "GlowItemFrame", 90.0))
        self.assertEqual(entity["Item"].value["Name"].value, "legendarymonuments:lugia_key")
        self.assertNotIn("Item", nbt.item_frame({"id": "minecraft:item_frame", "Item": {"id": "othermod:thing"}})[2].value["block_entity_data"].value)
        self.assertIsNone(nbt.item_frame({"id": "minecraft:villager"}))

    def test_a_bed_and_a_banner_keep_their_colour(self):
        self.assertEqual(nbt.dyed("minecraft:light_blue_bed", "bed").value["block_entity_data"].value["color"].value, 3)
        self.assertEqual(nbt.dyed("minecraft:blue_wall_banner", "wall_banner").value["block_entity_data"].value["Base"].value, 4)
        self.assertIsNone(nbt.dyed("minecraft:bedrock", "bed"))


class Slices(unittest.TestCase):
    """a cube of 32 by 32 by 16 pixels, cut to the four blocks it fills"""
    def model(self, rotation=0):
        faces = {f: {"uv": [0, 0, 16, 16], "texture": "#0", **({"rotation": rotation} if rotation else {})} for f in ("north", "south", "east", "west", "up", "down")}
        return {"textures": {}, "elements": [{"from": [-8, 0, 0], "to": [24, 32, 16], "faces": faces}]}

    def cut(self, x, y, rotation=0): return port.lm_slice(self.model(rotation), x, y)["elements"][0]

    def test_a_part_stands_in_its_own_block_with_its_part_of_the_picture(self):
        low = self.cut((-8, 8), (0, 16))
        self.assertEqual((low["from"], low["to"]), ([0, 0, 0], [16, 16, 16]))
        self.assertEqual(low["faces"]["south"]["uv"], [0, 8, 8, 16])
        self.assertEqual(low["faces"]["north"]["uv"], [8, 8, 16, 16])   # looked at from behind, the west end is on the right

    def test_the_faces_of_the_cut_are_left_out(self):
        self.assertEqual(sorted(self.cut((-8, 8), (0, 16))["faces"]), ["down", "north", "south", "west"])
        self.assertEqual(sorted(self.cut((8, 24), (16, 32))["faces"]), ["east", "north", "south", "up"])

    def test_the_parts_of_a_face_cover_its_picture_once_however_it_is_turned(self):
        for rotation in (0, 90, 180, 270):
            parts = {tuple(self.cut(x, y, rotation)["faces"]["south"]["uv"]) for x in ((-8, 8), (8, 24)) for y in ((0, 16), (16, 32))}
            self.assertEqual(parts, {(0, 0, 8, 8), (8, 0, 16, 8), (0, 8, 8, 16), (8, 8, 16, 16)}, rotation)

    def test_a_cube_outside_the_part_is_gone(self):
        self.assertEqual(port.lm_slice(self.model(), (24, 40), (40, 56))["elements"], [])


class Fittings(unittest.TestCase):
    def fittings(self, name, nbt_, known):
        return port.lm_fittings({"size": [1, 1, 1], "palette": [{"Name": name, "Properties": {"facing": "south"}}], "blocks": [{"pos": [0, 0, 0], "state": 0, "nbt": nbt_}]}, known)

    def test_what_a_chest_holds_goes_by_bedrocks_names(self):
        items = [{"Slot": 3, "id": "minecraft:cobweb", "count": 2}, {"Slot": 4, "id": "othermod:thing"}]
        out = self.fittings("cobblemon:gilded_chest", {"Items": items}, {"minecraft:cobweb"})
        out = out[0] if isinstance(out, tuple) else out
        self.assertEqual(out["chests"][0][5], [[3, "minecraft:web", 2]])

    def test_a_display_case_shows_its_item_or_its_book(self):
        def shown(item):
            out = self.fittings("cobblemon:display_case", {"Items": [item]}, {"minecraft:cobweb", "minecraft:written_book"})
            return [c[3:] for c in (out[0] if isinstance(out, tuple) else out).get("cases", [])]
        self.assertEqual(shown({"id": "minecraft:cobweb"}), [["minecraft:web"]])
        self.assertEqual(shown({"id": "othermod:thing"}), [])
        book = shown({"id": "minecraft:written_book", "components": {"minecraft:written_book_content": {"title": {"raw": "Log"}, "pages": []}}})
        self.assertEqual((book[0][0], book[0][1]["title"]), ("minecraft:written_book", "Log"))

    def test_a_written_book_keeps_its_title_and_pages(self):
        book = port.lm_book({"components": {"minecraft:written_book_content": {"title": {"raw": "Log"}, "author": "A", "pages": [{"raw": json.dumps("one")}, {"raw": json.dumps({"text": "two"})}]}}})
        self.assertEqual(book, {"title": "Log", "author": "A", "pages": ["one", "two"]})
        self.assertIsNone(port.lm_book({"id": "minecraft:stone"}))


class Settled(unittest.TestCase):
    """what Java leaves standing with nothing to hold it stays up in Bedrock"""
    def settle(self, *blocks, height=9):
        palette = [{"Name": name if ":" in name else f"minecraft:{name}", "Properties": props} for _, name, props in blocks]
        overrides = {}
        with mock.patch.object(nbt, "DETAILED", True):
            late, walls = port.lm_settle({"size": [9, height, 9], "palette": palette, "blocks": [{"pos": list(pos), "state": n} for n, (pos, _, _) in enumerate(blocks)]}, overrides)
        return {pos: (name, {k: t.value for k, t in states.items()}) for pos, (name, states) in overrides.items()}, late, walls

    def test_a_lantern_hangs_or_stands_by_what_holds_it(self):
        lantern = lambda hangs: ("lantern", {"hanging": hangs} if hangs else {})
        self.assertEqual(self.settle(((1, 1, 1), *lantern("false")), ((1, 2, 1), "stone", {}))[0], {(1, 1, 1): ("lantern", {"hanging": 1})})
        self.assertEqual(self.settle(((1, 1, 1), *lantern(None)), ((1, 2, 1), "mangrove_fence", {}))[0], {(1, 1, 1): ("lantern", {"hanging": 1})})
        self.assertEqual(self.settle(((1, 1, 1), *lantern("true")), ((1, 0, 1), "stone", {}))[0], {(1, 1, 1): ("lantern", {"hanging": 0})})
        self.assertEqual(self.settle(((1, 1, 1), *lantern("true")), ((1, 2, 1), "stone", {}), ((1, 0, 1), "stone", {}))[0], {})
        self.assertEqual(self.settle(((1, 1, 1), *lantern("false")), ((1, 0, 1), "stone", {}))[0], {})

    def test_a_lantern_at_the_top_waits_for_the_piece_over_it(self):
        out, late, _ = self.settle(((1, 4, 1), "lantern", {"hanging": "true"}), height=5)
        self.assertEqual((out, late), ({(1, 4, 1): ("air", {})}, [[1, 4, 1, "minecraft:lantern", {"hanging": True}]]))

    def test_a_ladder_has_a_wall_bedrock_hangs_it_on(self):
        for back, stays in (("oak_trapdoor", "oak_planks"), ("dark_oak_trapdoor", "dark_oak_planks"), ("glowstone", "ochre_froglight"), ("white_stained_glass", "white_concrete")):
            out, _, walls = self.settle(((3, 1, 3), "ladder", {"facing": "east"}), ((2, 1, 3), back, {}))
            self.assertEqual((out, walls), ({(2, 1, 3): (stays, {})}, {(3, 1, 3): (2, 1, 3)}))
        self.assertEqual(self.settle(((3, 1, 3), "ladder", {"facing": "north"}), ((3, 1, 4), "stone", {}))[0], {})

    def test_plants_with_nothing_to_grow_on_stay(self):
        half = self.settle(((1, 1, 1), "lilac", {"half": "lower"}), ((1, 2, 1), "air", {}))[0]
        self.assertEqual(half, {(1, 2, 1): ("lilac", {"upper_block_bit": 1})})
        self.assertEqual(self.settle(((1, 1, 1), "flowering_azalea", {}), ((1, 0, 1), "jungle_planks", {}))[0], {(1, 1, 1): ("azalea_leaves_flowered", {"persistent_bit": 1})})
        self.assertEqual(self.settle(((1, 1, 1), "azalea", {}), ((1, 0, 1), "moss_block", {}))[0], {})
        self.assertEqual(self.settle(((1, 1, 1), "dead_bush", {}), ((1, 0, 1), "sand", {}))[0], {})
        with mock.patch.dict(nbt.MOD_BLOCKS, {"legendarymonuments:distortion_cobblestone": {}}):
            self.assertEqual(self.settle(((1, 1, 1), "dead_bush", {}), ((1, 0, 1), "legendarymonuments:distortion_cobblestone", {}))[0], {(1, 1, 1): ("legendarymonuments:dead_bush", {})})

    def test_running_water_ends_over_a_block_standing_in_water(self):
        slab = lambda wet: ("mangrove_slab", {"type": "bottom", "waterlogged": wet})
        self.assertEqual(self.settle(((1, 2, 1), "water", {"level": "2"}), ((1, 1, 1), *slab("true")))[0], {(1, 1, 1): ("water", {})})
        self.assertEqual(self.settle(((1, 2, 1), "water", {"level": "2"}), ((1, 1, 1), *slab("false")))[0], {})
        self.assertEqual(self.settle(((1, 2, 1), "water", {"level": "0"}), ((1, 1, 1), *slab("true")))[0], {})

    def test_a_cut_never_parts_a_ladder_from_its_wall(self):
        self.assertEqual(port.lm_cuts(100, 0, {}), [0, 50, 100])
        self.assertEqual(port.lm_cuts(64, 0, {}), [0, 64])
        cuts = port.lm_cuts(100, 0, {(50, 1, 1): (49, 1, 1), (48, 2, 1): (49, 2, 1)})
        self.assertEqual(cuts, [0, 51, 100])
        self.assertEqual(port.lm_cuts(100, 2, {(50, 1, 1): (49, 1, 1)}), [0, 50, 100])
        self.assertEqual(port.lm_cuts(128, 0, {(64, 1, 1): (63, 1, 1)}), [0, 64, 128])   # no room to move it


class Joined(unittest.TestCase):
    """the buildings Java joins from pieces: cut to tiles, and their trial spawners"""
    TEMPLATE = {"size": [100, 30, 4], "palette": [{"Name": "minecraft:stone"}, {"Name": "minecraft:air"}],
                "blocks": [{"pos": [60, 5, 1], "state": 0}, {"pos": [62, 7, 2], "state": 0}, {"pos": [61, 20, 1], "state": 1}, {"pos": [10, 0, 0], "state": 0}],
                "entities": [{"pos": [62.5, 7.0, 2.5], "blockPos": [62, 7, 2], "nbt": {}}, {"pos": [10.5, 1.0, 0.5], "blockPos": [10, 1, 0], "nbt": {}}]}

    def test_a_tile_is_no_bigger_than_what_stands_in_it(self):
        tile, low = port.lm_crop(self.TEMPLATE, (50, 0, 100, 4))
        self.assertEqual((low, tile["size"]), ([60, 5, 1], [3, 16, 2]))
        self.assertEqual([b["pos"] for b in tile["blocks"]], [[0, 0, 0], [2, 2, 1], [1, 15, 0]])
        self.assertEqual([(e["pos"], e["blockPos"]) for e in tile["entities"]], [([2.5, 2.0, 1.5], [2, 2, 1])])

    def test_the_air_over_an_open_building_is_left_to_the_ground_fit(self):
        self.assertEqual(port.lm_crop(self.TEMPLATE, (50, 0, 100, 4), open_top=True)[0]["size"], [3, 3, 2])

    def test_an_empty_part_has_no_tile(self):
        self.assertEqual(port.lm_crop(self.TEMPLATE, (20, 0, 50, 4)), (None, None))

    def test_a_trials_pokemon_are_asked_for_by_their_form_and_cannot_be_caught(self):
        self.assertEqual(port.lm_trial_pokemon({"species": "Zorua", "level": 30, "species_features": ["Hisui"]}), "zorua hisuian=true level=30 uncatchable=true")
        self.assertEqual(port.lm_trial_pokemon({"species": "sneasel", "level": 12.0}), "sneasel level=12 uncatchable=true")

    def test_a_loot_table_is_found_where_its_owner_keeps_it(self):
        self.assertEqual(port.lm_loot_path("legendarymonuments:chests/lake"), "loot_tables/legendarymonuments/chests/lake.json")
        self.assertEqual(port.lm_loot_path("minecraft:chests/igloo_chest"), "loot_tables/chests/igloo_chest.json")


class Bones(unittest.TestCase):
    """the Thalic desert's great bones (tools/distortion_islands.py)"""
    def test_a_skeleton_is_one_piece_of_bone_and_nothing_else(self):
        for kind in islands.BONES:
            made = islands.bones(*kind)
            self.assertEqual({e["Name"] for e in made["palette"]}, {"minecraft:bone_block"})
            spots = {tuple(b["pos"]) for b in made["blocks"]}
            self.assertTrue(all(0 <= p < s for spot in spots for p, s in zip(spot, made["size"])))
            # every bone touches another, at least by an edge
            reached, waiting = set(), [min(spots)]
            while waiting:
                x, y, z = spot = waiting.pop()
                if spot in reached: continue
                reached.add(spot)
                waiting += [s for s in spots - reached if max(abs(s[0] - x), abs(s[1] - y), abs(s[2] - z)) == 1]
            self.assertEqual(reached, spots, kind)

    def test_its_ribs_stand_on_both_sides(self):
        for kind in islands.BONES:
            made = islands.bones(*kind)
            self.assertEqual(made["size"][0], 2 * kind[2] + 1)
            spots = {tuple(b["pos"]) for b in made["blocks"]}
            self.assertEqual(spots, {(2 * kind[2] - x, y, z) for x, y, z in spots})


@unittest.skipUnless(os.path.isdir(os.path.join(REPO, "java_legendarymonuments")), "needs the mod's source")
class FromTheMod(unittest.TestCase):
    """what is read from the mod's own files, which only a machine that runs the port has"""
    @classmethod
    def setUpClass(cls):
        cls.table, cls.villages = port.lm_village({"dojo": (0,)}, set(), lambda name, t: {"tiles": [[name, 0, 0, 0]], "size": t["size"], "npcs": [
            [*e["blockPos"], e["nbt"]["NPCClass"], round(float(e["nbt"]["Rotation"][0]))] for e in t["entities"] if e["nbt"].get("id") == "cobblemon:npc"]})

    def test_a_villages_streets_lie_on_the_ground_and_its_houses_know_theirs(self):
        layout = self.villages["dojo"][0]
        self.assertGreater(len(layout["pieces"]), 200)
        for piece in layout["pieces"]:
            self.assertEqual(len(piece), 3 if self.table[piece[0]][2] else 6, piece)
            self.assertTrue(0 <= piece[1] < layout["size"][0] and 0 <= piece[2] < layout["size"][2], piece)

    def test_a_trainer_turns_with_the_piece_it_stands_in(self):
        turned = {}
        for tag, (_, _, _, held, _) in self.table.items():
            for npc in held.get("npcs", []): turned.setdefault(npc[3], []).append((tag, npc[4]))
        self.assertEqual(len(turned), 7)
        self.assertTrue(all(0 <= yaw < 360 for all_ in turned.values() for _, yaw in all_))

    def test_the_trainers_parties_are_read_whole(self):
        trainers = port.lm_trainers()
        self.assertEqual(len(trainers), 7)
        self.assertEqual(len(trainers["mustard"]["team"]), 6)
        for who, trainer in trainers.items():
            self.assertLess(trainer["least"], trainer["most"], who)
            for m in (m for place in trainer["team"] for m in place): self.assertEqual(len(m["moves"]), 4, (who, m["s"]))


if __name__ == "__main__": unittest.main()
