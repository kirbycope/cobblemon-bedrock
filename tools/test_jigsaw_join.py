"""tools/jigsaw_join.py, which lays Java's jigsaw buildings in one piece. python -m unittest tools/test_jigsaw_join.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jigsaw_join import join, turn_side, turn_spot, turn_state  # noqa: E402


def piece(size, blocks, jigsaws):
    """A template of plain blocks {(x, y, z): name} and jigsaws [(spot, orientation, name, target, pool, leaves)]."""
    palette, out = [], []
    def state(name, props=None):
        entry = {"Name": name, **({"Properties": props} if props else {})}
        if entry not in palette: palette.append(entry)
        return palette.index(entry)
    for spot, name in blocks.items(): out.append({"pos": list(spot), "state": state(name)})
    for spot, side, name, target, pool, leaves in jigsaws:
        out.append({"pos": list(spot), "state": state("minecraft:jigsaw", {"orientation": side}),
                    "nbt": {"name": name, "target": target, "pool": pool, "final_state": leaves, "joint": "aligned"}})
    return {"size": list(size), "palette": palette, "blocks": out, "entities": []}


def pool(*elements, fallback="minecraft:empty"):
    return {"fallback": fallback, "elements": [{"weight": 1, "element": {"element_type": "minecraft:single_pool_element", "location": e, "projection": "rigid"}} for e in elements]}


# a hall of three by three whose east side takes a room, itself saved with its door to the north
HALL = piece((3, 2, 3), {(x, 0, z): "minecraft:stone" for x in range(3) for z in range(3)}, [((2, 1, 1), "east_up", "t:out", "t:in", "t:rooms", "minecraft:air")])
ROOM = piece((3, 2, 4), {(x, 0, z): "minecraft:planks" for x in range(3) for z in range(4)}, [((1, 1, 0), "north_up", "t:in", "t:none", "minecraft:empty", "minecraft:torch")])
POOLS = {"t:halls": pool("t:hall"), "t:rooms": pool("t:room"), "t:gone": pool("t:missing")}
PIECES = {"t:hall": HALL, "t:room": ROOM}


def names(layout): return {tuple(b["pos"]): layout["palette"][b["state"]]["Name"] for b in layout["blocks"]}


class Turning(unittest.TestCase):
    def test_a_side_and_a_spot_turn_clockwise(self):
        self.assertEqual([turn_side("north", n) for n in range(4)], ["north", "east", "south", "west"])
        self.assertEqual(turn_side("up", 1), "up")
        self.assertEqual([turn_spot((0, 5, 0), (3, 9, 4), n) for n in range(4)], [[0, 5, 0], [3, 5, 0], [2, 5, 3], [0, 5, 2]])

    def test_a_blocks_state_turns_with_it(self):
        self.assertEqual(turn_state({"facing": "west", "half": "top"}, 1), {"facing": "north", "half": "top"})
        self.assertEqual(turn_state({"axis": "x"}, 1), {"axis": "z"})
        self.assertEqual(turn_state({"north": "true", "east": "false", "south": "false", "west": "false"}, 1)["east"], "true")
        self.assertEqual(turn_state({"rotation": "14"}, 1), {"rotation": "2"})
        self.assertEqual(turn_state({"shape": "ascending_north"}, 2), {"shape": "ascending_south"})


class Joining(unittest.TestCase):
    def test_a_room_is_turned_to_meet_the_halls_door_and_stands_against_it(self):
        layout = join("t:halls", POOLS.get, PIECES.get, seed=1)
        self.assertEqual([p[0] for p in layout["pieces"]], ["t:hall", "t:room"])
        self.assertEqual(sorted(layout["size"]), [2, 3, 7])   # three of hall and four of room, one way or the other
        blocks = names(layout)
        self.assertEqual(sum(n == "minecraft:planks" for n in blocks.values()), 12)
        self.assertEqual(sum(n == "minecraft:stone" for n in blocks.values()), 9)

    def test_a_jigsaw_leaves_its_final_state(self):
        found = names(join("t:halls", POOLS.get, PIECES.get, seed=1)).values()
        self.assertNotIn("minecraft:jigsaw", found)
        self.assertIn("minecraft:torch", found)

    def test_the_same_seed_lays_the_same_building(self):
        self.assertEqual(join("t:halls", POOLS.get, PIECES.get, seed=5)["blocks"], join("t:halls", POOLS.get, PIECES.get, seed=5)["blocks"])

    def test_nothing_is_joined_past_the_depth_or_from_a_file_the_mod_does_not_ship(self):
        self.assertEqual(len(join("t:halls", POOLS.get, PIECES.get, depth=0)["pieces"]), 1)
        self.assertEqual(len(join("t:halls", {**POOLS, "t:rooms": POOLS["t:gone"]}.get, PIECES.get)["pieces"]), 1)

    def test_a_room_that_would_run_into_the_hall_is_left_out(self):
        inward = piece((3, 2, 3), {(x, 0, z): "minecraft:stone" for x in range(3) for z in range(3)},
                       [((2, 1, 1), "east_up", "t:out", "t:in", "t:rooms", "minecraft:air"), ((0, 1, 1), "east_up", "t:out", "t:in", "t:rooms", "minecraft:air")])
        self.assertEqual(len(join("t:halls", POOLS.get, {**PIECES, "t:hall": inward}.get)["pieces"]), 2)


if __name__ == "__main__":
    unittest.main()
