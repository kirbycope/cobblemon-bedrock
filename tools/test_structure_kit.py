"""Structure kits: python -m unittest tools/test_structure_kit.py (the last test needs the generated packs)."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import structure_kit  # noqa: E402

REPO = os.path.dirname(HERE)
STRUCTURES = os.path.join(REPO, "development_behavior_packs", "cobblemon", "structures", "cobblemon")


class FakeColours:
    """every block one colour, from its name, so the tests need no textures"""
    def of(self, name, states=None):
        c = (hash(name) % 200 + 20, 100, 100)
        return c, (c[0] // 2, 50, 50)


def stone(): return ("minecraft:stone", {})


class Shapes(unittest.TestCase):
    def test_slabs_carpets_and_trapdoors(self):
        self.assertEqual(structure_kit.shape("minecraft:oak_slab", {"minecraft:vertical_half": "top"}), (0.5, 1.0))
        self.assertEqual(structure_kit.shape("minecraft:oak_slab", {"minecraft:vertical_half": "bottom"}), (0.0, 0.5))
        self.assertEqual(structure_kit.shape("minecraft:red_carpet", {}), (0.0, 0.0625))
        self.assertEqual(structure_kit.shape("minecraft:spruce_trapdoor", {"upside_down_bit": 1}), (0.8125, 1.0))
        self.assertIsNone(structure_kit.shape("minecraft:stone", {}))

    def test_what_hides_a_neighbour(self):
        self.assertTrue(structure_kit.solid("minecraft:cobblestone", {}))
        for name in ("minecraft:glass_pane", "minecraft:oak_stairs", "minecraft:torch", "minecraft:oak_slab", "cobblemon:healing_machine"):
            self.assertFalse(structure_kit.solid(name, {}), name)


class Merge(unittest.TestCase):
    def test_a_slab_of_one_block_is_one_cube(self):
        voxels = {(x, 0, z): stone() for x in range(4) for z in range(3)}
        self.assertEqual(structure_kit.merge(voxels, lambda v: v[0]), [(0, 3, 0, 0, 2, "minecraft:stone")])

    def test_different_blocks_stay_apart(self):
        voxels = {(0, 0, 0): stone(), (1, 0, 0): ("minecraft:dirt", {}), (2, 0, 0): stone()}
        self.assertEqual(len(structure_kit.merge(voxels, lambda v: v[0])), 3)

    def test_every_voxel_is_covered_once(self):
        voxels = {(x, y, z): (("minecraft:stone" if (x + z) % 3 else "minecraft:dirt"), {}) for x in range(5) for y in range(2) for z in range(4)}
        cells = []
        for x0, x1, y, z0, z1, _ in structure_kit.merge(voxels, lambda v: v[0]):
            cells += [(x, y, z) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1)]
        self.assertEqual(sorted(cells), sorted(voxels))


class Turn(unittest.TestCase):
    def test_the_west_side_faces_north_without_a_mirror(self):
        size, voxels = structure_kit.turn_to_north((3, 1, 2), {(0, 0, 0): "west_back", (0, 0, 1): "west_front", (2, 0, 0): "east_back"})
        self.assertEqual(size, (2, 1, 3))
        # the west column comes to z 0 (north); west_back (z 0) and west_front (z 1) keep their order turning clockwise
        self.assertEqual(voxels[(1, 0, 0)], "west_back")
        self.assertEqual(voxels[(0, 0, 0)], "west_front")
        self.assertEqual(voxels[(1, 0, 2)], "east_back")


class Build(unittest.TestCase):
    def test_a_hollow_box_drops_its_hidden_faces_and_fits_the_block(self):
        voxels = {(x, y, z): stone() for x in range(4) for y in range(4) for z in range(4)}
        geometry, image, cubes = structure_kit.build((4, 4, 4), voxels, FakeColours(), "geometry.test", "t")
        bones = geometry["minecraft:geometry"][0]["bones"][0]["cubes"]
        self.assertEqual(cubes, len(bones))
        faces = sum(len(c["uv"]) for c in bones)
        self.assertLess(faces, 6 * 64)   # inner faces gone
        for c in bones:
            self.assertGreaterEqual(c["origin"][0], -8); self.assertLessEqual(c["origin"][0] + c["size"][0], 8)
            self.assertGreaterEqual(c["origin"][1], 0); self.assertLessEqual(c["origin"][1] + c["size"][1], 16)
        self.assertEqual(image.size[0], image.size[1])
        self.assertEqual(image.size[0] & (image.size[0] - 1), 0)   # a power of two

    def test_a_face_reads_the_middle_of_its_colour(self):
        geometry, image, _ = structure_kit.build((1, 1, 1), {(0, 0, 0): stone()}, FakeColours(), "geometry.test", "t")
        cube = geometry["minecraft:geometry"][0]["bones"][0]["cubes"][0]
        up = cube["uv"]["up"]
        x, y = int(up["uv"][0] + up["uv_size"][0] / 2), int(up["uv"][1] + up["uv_size"][1] / 2)
        self.assertEqual(image.getpixel((x, y))[:3], FakeColours().of("minecraft:stone")[0])
        self.assertEqual(set(cube["uv"]), {"up", "down", "north", "south", "east", "west"})


@unittest.skipUnless(os.path.exists(os.path.join(STRUCTURES, "village_plains_pokecenter.mcstructure")), "the generated packs are missing")
class RealCenters(unittest.TestCase):
    def test_every_center_fits_one_block(self):
        from nbt_to_mcstructure import read_nbt
        for kind in ("plains", "desert", "savanna", "snowy", "taiga"):
            with open(os.path.join(STRUCTURES, f"village_{kind}_pokecenter.mcstructure"), "rb") as file:
                size, voxels = structure_kit.read_voxels(read_nbt(file.read(), little=True))
            self.assertTrue(all(n <= 16 for n in size), (kind, size))
            self.assertTrue(any(n == "cobblemon:healing_machine" for n, _ in voxels.values()), kind)


if __name__ == "__main__":
    unittest.main()
