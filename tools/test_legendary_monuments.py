"""Legendary Monuments' part of the port: what tools/nbt_to_mcstructure.py learnt for it (another mod's blocks, stand-ins, the
finer states, item frames, dyes) and port.py's cutting of the models bigger than a block, its books and its chests' items.
python -m unittest tools/test_legendary_monuments.py (no generated pack is needed)."""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path[:0] = [REPO, HERE]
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

    def test_a_mega_showdown_block_the_port_names_needs_no_mega_showdown_pack(self):
        nbt.MOD_BLOCKS["mega_showdown:keystone_ore"] = {}
        self.assertEqual(nbt.bedrock_name("mega_showdown:keystone_ore"), "mega_showdown:keystone_ore")

    def test_which_way_a_door_a_trapdoor_and_a_ladder_face(self):
        door = states("minecraft:spruce_door", {"facing": "east", "half": "upper", "hinge": "right", "open": "false"})
        self.assertEqual((door["minecraft:cardinal_direction"], door["upper_block_bit"], door["door_hinge_bit"], door["open_bit"]), ("south", 1, 1, 0))
        self.assertEqual(states("minecraft:ladder", {"facing": "north"})["facing_direction"], 2)
        self.assertEqual([states("minecraft:spruce_trapdoor", {"facing": f, "half": "top", "open": "true"})["direction"] for f in ("east", "west", "south", "north")], [0, 1, 2, 3])

    def test_the_faces_a_vine_and_lichen_are_on(self):
        self.assertEqual(states("minecraft:vine", {"south": "true", "east": "true"})["vine_direction_bits"], 9)
        self.assertEqual(states("minecraft:glow_lichen", {"down": "true", "east": "true"})["multi_face_direction_bits"], 33)

    def test_a_walls_arms(self):
        wall = states("minecraft:cobblestone_wall", {"north": "low", "east": "tall", "south": "none", "west": "none", "up": "true"})
        self.assertEqual([wall[f"wall_connection_type_{s}"] for s in ("north", "east", "south", "west")] + [wall["wall_post_bit"]], ["short", "tall", "none", "none", 1])

    def test_the_finer_states_stay_out_of_cobblemons_own_structures(self):
        nbt.DETAILED = False
        self.assertNotIn("wall_connection_type_north", states("minecraft:cobblestone_wall", {"north": "low"}))
        self.assertNotIn("vine_direction_bits", states("minecraft:vine", {"south": "true"}))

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


if __name__ == "__main__": unittest.main()
