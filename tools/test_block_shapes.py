"""Every block's shape is in the packs and holds something: python -m unittest tools/test_block_shapes.py

A block whose geometry has no cubes makes the client stop drawing every custom-shaped block in the same chunk, the good
ones with it (seen on a phone in December 2026 with a model whose cubes the converter had not found). Reads the built packs.
"""
import glob
import json
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def geometries():
    """The number of cubes in each geometry of the built packs, the fewest where two packs hold the same one."""
    counts = {}
    for path in glob.glob(f"{ROOT}/development_resource_packs/*/models/**/*.json", recursive=True):
        with open(path, encoding="utf-8-sig") as file: data = json.load(file)
        for shape in data.get("minecraft:geometry", []):
            name = shape["description"]["identifier"]
            cubes = sum(len(bone.get("cubes", [])) for bone in shape.get("bones", []))
            counts[name] = min(cubes, counts.get(name, cubes))
    return counts


def named(part):
    """The geometries a block file names, in its components and in its permutations."""
    if isinstance(part, dict):
        shape = part.get("minecraft:geometry")
        if shape: yield shape if isinstance(shape, str) else shape["identifier"]
        for value in part.values(): yield from named(value)
    elif isinstance(part, list):
        for value in part: yield from named(value)


class BlockShapes(unittest.TestCase):
    def test_no_block_is_without_a_shape(self):
        counts, blocks, wrong = geometries(), 0, []
        for path in glob.glob(f"{ROOT}/development_behavior_packs/*/blocks/**/*.json", recursive=True):
            with open(path, encoding="utf-8-sig") as file: block = json.load(file)["minecraft:block"]
            blocks += 1
            wrong += [(block["description"]["identifier"], shape) for shape in named(block)
                      if not shape.startswith("minecraft:") and not counts.get(shape)]
        self.assertGreater(blocks, 700)
        self.assertEqual(wrong, [])


if __name__ == "__main__":
    unittest.main()
