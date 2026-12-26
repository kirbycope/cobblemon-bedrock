"""What hangs in a built structure has something to hang on: Bedrock drops a ladder that faces nowhere, or a lantern with
nothing over or under it, as the structure lands (Java's pieces are placed with no block told of its neighbours, so theirs
stay). Skipped where the packs are not built."""
import glob
import os
import sys
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "tools"))
import nbt_to_mcstructure as nbt  # noqa: E402

PACKS = os.path.join(REPO, "development_behavior_packs")
FLOATS = {"ruins_gimmi_tower_silver_stage1_long_entrance_shortcut.mcstructure"}   # one rung has nothing behind it in Java either
BEHIND = {2: (0, 0, 1), 3: (0, 0, -1), 4: (1, 0, 0), 5: (-1, 0, 0)}
val = lambda t: t.value if hasattr(t, "value") else t


def read(path):
    """A structure's size, its palette as [name, states] and its first layer of block indices."""
    with open(path, "rb") as file: data = file.read()
    if b"minecraft:ladder" not in data and b"lantern" not in data: return None
    root = val(nbt.read_nbt(data, little=True))
    body = val(root["structure"])
    palette = [(val(val(e)["name"]).split(":")[-1], {k: val(v) for k, v in val(val(e)["states"]).items()}) for e in val(val(val(body["palette"])["default"])["block_palette"])]
    return [val(n) for n in val(root["size"])], palette, [val(n) for n in val(val(body["block_indices"])[0])]


@unittest.skipUnless(glob.glob(f"{PACKS}/cobblemon/structures/**/*.mcstructure", recursive=True), "the packs are not built")
class Standing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.built = [(os.path.basename(p), s) for p in glob.glob(f"{PACKS}/*/structures/**/*.mcstructure", recursive=True) if (s := read(p))]

    def cells(self, kinds):
        """(the file, the block's states, a look at its neighbours) for each block of these kinds."""
        for file, ((sx, sy, sz), palette, layer) in self.built:
            wanted = {n for n, (name, _) in enumerate(palette) if name in kinds}
            def at(x, y, z):
                if not (0 <= x < sx and 0 <= y < sy and 0 <= z < sz): return None   # another piece's, or the ground's
                n = layer[(x * sy + y) * sz + z]
                return "void" if n < 0 else palette[n][0]
            for i, n in enumerate(layer):
                if n in wanted:
                    x, y, z = i // (sy * sz), i // sz % sy, i % sz
                    yield file, palette[n][1], lambda dx, dy, dz, x=x, y=y, z=z, at=at: at(x + dx, y + dy, z + dz)

    def test_every_ladder_has_a_wall(self):
        lost, seen = {}, 0
        for file, states, near in self.cells({"ladder"}):
            seen += 1
            step = BEHIND.get(states.get("facing_direction"))
            wall = near(*step) if step else "nowhere"
            if wall == "air" and file in FLOATS: continue
            if wall and (wall in ("nowhere", "air", "glowstone", "sea_lantern", "ladder") or wall.endswith(("trapdoor", "glass"))): lost.setdefault(file, set()).add(wall)
        self.assertGreater(seen, 900)
        self.assertEqual(lost, {})

    def test_every_lantern_hangs_or_stands(self):
        lost = {}
        for file, states, near in self.cells({"lantern", "soul_lantern"}):
            held = near(0, 1 if states.get("hanging") else -1, 0)
            if held in ("air", "water", "wall_banner"): lost.setdefault(file, set()).add(held)
        self.assertEqual(lost, {})


if __name__ == "__main__":
    unittest.main()
