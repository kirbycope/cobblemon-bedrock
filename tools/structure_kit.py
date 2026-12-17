"""A structure kit's look: a .mcstructure shrunk to one pixel per block, as a Bedrock block geometry and its palette texture.

Every block of the structure becomes a voxel coloured with the average of its own texture (the top for the up face, the
side for the rest), since one pixel can show nothing more. Runs of the same voxel are merged into cubes and faces that a
full neighbour covers are left out (per-face UV draws only the faces it names). The geometry stands on the block's floor,
centred, its door (the structure's west side, -x) toward north (-z); the block's placement turns it from there.

port.py's create_pokecenter_kits uses it; python -m unittest tools/test_structure_kit.py tests it."""
import json
import os
import re

import numpy as np
from PIL import Image

# blocks a single pixel shows as one flat colour that no texture average gets right (a bed's colour is in its block
# entity, a banner's pattern too, a pane is mostly glass edge, a torch mostly its flame)
FIXED_COLOURS = {"bed": (160, 40, 40), "wall_banner": (225, 225, 220), "standing_banner": (225, 225, 220), "torch": (255, 200, 80),
                 "lantern": (90, 80, 70), "glass_pane": (185, 220, 230), "iron_chain": (60, 65, 75), "chain": (60, 65, 75),
                 "flower_pot": (120, 65, 50), "poppy": (200, 30, 30), "red_tulip": (200, 50, 40), "grass_path": (148, 122, 65),
                 "snow_layer": (245, 250, 252)}
GRASS_TINT = (124, 189, 107)   # the plains grass colour, which the grass texture is drawn in by the biome
# blocks a voxel draws as a thin layer, as (bottom, top) in the voxel's height; the rest are full or slabs (shape())
THIN = {"snow_layer": (0.0, 0.125), "wooden_pressure_plate": (0.0, 0.0625)}
# blocks too small to fill their voxel: drawn as a post in its middle
SMALL = ("torch", "flower_pot", "poppy", "tulip", "lantern", "chain")
# blocks that do not hide what is behind them, so a neighbour's face is kept
SEE_THROUGH = ("glass_pane", "torch", "fence", "flower", "poppy", "tulip", "door", "lantern", "chain", "banner", "ladder", "bed", "carpet",
               "slab", "stairs", "trapdoor", "snow_layer", "pressure_plate", "wall", "healing_machine", "plaque")
AIR = ("minecraft:air", "minecraft:structure_void")


def read_voxels(structure):
    """{(x, y, z): (name, states)} of a structure read from its .mcstructure (nbt_to_mcstructure.read_nbt), and its size"""
    size = structure["size"]
    block = structure["structure"]
    palette = block["palette"]["default"]["block_palette"]
    indices = block["block_indices"][0]
    out, i = {}, 0
    for x in range(size[0]):
        for y in range(size[1]):
            for z in range(size[2]):
                p = indices[i]; i += 1
                if p < 0 or palette[p]["name"] in AIR: continue
                out[(x, y, z)] = (palette[p]["name"], palette[p].get("states", {}))
    return tuple(size), out


def shape(name, states):
    """(bottom, top) of a voxel in its own height, or None for a full one"""
    short = name.split(":", 1)[1]
    if short.endswith("_slab"):
        top = states.get("minecraft:vertical_half") == "top" or states.get("top_slot_bit") in (1, True)
        return (0.5, 1.0) if top else (0.0, 0.5)
    if short.endswith("_carpet"): return (0.0, 0.0625)
    if short.endswith("_trapdoor"): return (0.8125, 1.0) if states.get("upside_down_bit") in (1, True) else (0.0, 0.1875)
    return THIN.get(short)


def solid(name, states):
    """whether a voxel hides its neighbours' faces against it"""
    return shape(name, states) is None and not any(t in name for t in SEE_THROUGH)


def strip_comments(text): return re.sub(r"//[^\n]*", "", text)


class Colours:
    """Average texture colours of blocks: vanilla ones through bedrock-samples' blocks.json and terrain_texture.json,
    whose images texture_file(path) gives (a local PNG path or None), and the pack's own through pack_texture(name)."""

    def __init__(self, blocks_json, terrain_json, texture_file, pack_texture):
        self.blocks, self.terrain = blocks_json, terrain_json["texture_data"]
        self.texture_file, self.pack_texture = texture_file, pack_texture
        self.cache = {}

    def average(self, path, tint=None):
        if not path: return None
        key = (path, tint)
        if key not in self.cache:
            colour = None
            if path and os.path.exists(path):
                pixels = np.asarray(Image.open(path).convert("RGBA")).reshape(-1, 4).astype(float)
                alpha = pixels[:, 3:] / 255
                if alpha.sum() >= 1:
                    colour = (pixels[:, :3] * alpha).sum(0) / alpha.sum()
                    if tint: colour = colour * np.array(tint) / 255
                    colour = tuple(int(round(v)) for v in colour)
            self.cache[key] = colour
        return self.cache[key]

    def terrain_path(self, key):
        data = self.terrain.get(key)
        if not data: return None
        t = data["textures"]
        if isinstance(t, list): t = t[0]
        if isinstance(t, dict): t = t.get("path")
        return self.texture_file(t) if t else None

    def of(self, name, states=None):
        """(top, side) colours of a block"""
        ns, short = name.split(":", 1)
        if ns != "minecraft":
            c = self.average(self.pack_texture(short))
            if c: return c, c
            raise KeyError(f"no texture for {name}")
        if short in FIXED_COLOURS: return FIXED_COLOURS[short], FIXED_COLOURS[short]
        if short == "grass_block":
            # a grass block's side is dirt under a strip of grass, which one pixel shows as dirt
            return self.average(self.terrain_path("grass_top"), GRASS_TINT), self.average(self.terrain_path("dirt"))
        base = short
        for suffix in ("_double_slab", "_slab", "_stairs", "_wall", "_fence", "_trapdoor", "_carpet", "_pressure_plate"):
            if base.endswith(suffix): base = base[: -len(suffix)]; break
        wood = base in ("oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "bamboo", "wooden")
        names = [short, base] + ([f"{'oak' if base == 'wooden' else base}_planks", "planks"] if wood else [])
        if short.endswith("_carpet"): names.insert(0, f"{base}_wool")
        for n in names:
            block = self.blocks.get(n)
            if not block or "textures" not in block: continue
            t = block["textures"]
            if isinstance(t, str): t = {"up": t, "side": t}
            top = self.average(self.terrain_path(t.get("up") or t.get("side")))
            side = self.average(self.terrain_path(t.get("side") or t.get("up") or t.get("north")))
            if top or side: return top or side, side or top
        for n in names:   # a texture key named as the block (planks of a wood, terracotta of a colour)
            c = self.average(self.terrain_path(n))
            if c: return c, c
        raise KeyError(f"no texture for {name}")


def turn_to_north(size, voxels):
    """the structure turned a quarter so its west side (-x, a center's door) faces north (-z): (x, z) to (d-1-z, x)...
    as a rotation, so nothing is mirrored; returns the new size and voxels"""
    w, h, d = size
    return (d, h, w), {(d - 1 - z, y, x): v for (x, y, z), v in voxels.items()}


def merge(voxels, key):
    """cubes [(x0, x1, y, z0, z1, k)] covering the voxels, each one block high: runs of equal key along x, then equal
    runs stacked along z"""
    rows = {}
    for (x, y, z) in sorted(voxels):
        rows.setdefault((y, z), []).append(x)
    strips = []   # (y, z, x0, x1, k)
    for (y, z), xs in rows.items():
        run = None
        for x in sorted(xs):
            k = key(voxels[(x, y, z)])
            if run and x == run[1] + 1 and k == run[2]: run[1] = x
            else:
                if run: strips.append((y, z, run[0], run[1], run[2]))
                run = [x, x, k]
        strips.append((y, z, run[0], run[1], run[2]))
    by_start = {(y, z, x0, x1, k): True for y, z, x0, x1, k in strips}
    used, cubes = set(), []
    for y, z, x0, x1, k in sorted(strips, key=lambda s: (s[0], s[1], s[2])):
        if (y, z, x0, x1, k) in used: continue
        z1 = z
        while (y, z1 + 1, x0, x1, k) in by_start and (y, z1 + 1, x0, x1, k) not in used:
            z1 += 1; used.add((y, z1, x0, x1, k))
        used.add((y, z, x0, x1, k))
        cubes.append((x0, x1, y, z, z1, k))
    return cubes


def build(size, voxels, colours, identifier, texture_path, cell=4):
    """(geometry JSON, palette image, cube count) of the kit: each colour a cell x cell square of the palette, a face's
    UV the middle half of its square so filtering never reaches a neighbour's colour"""
    size, voxels = turn_to_north(size, voxels)
    w, h, d = size
    shapes = {k: shape(*v) for k, v in voxels.items()}
    solids = {k for k, v in voxels.items() if solid(*v)}
    looks = {k: (colours.of(*v), shapes[k], any(t in v[0] for t in SMALL)) for k, v in voxels.items()}
    palette = []
    def slot(c):
        if c not in palette: palette.append(c)
        return palette.index(c)
    cubes = merge({k: looks[k] for k in voxels}, lambda look: look)
    per_row = 16
    out = []
    ox, oz = -w / 2, -d / 2   # centred on the block, in pixels
    for x0, x1, y, z0, z1, look in cubes:
        (top, side), sh, small = look
        b, t = (0.0, 1.0) if sh is None else sh
        inset = 0.3 if small else 0.0
        faces = {}
        def hidden(cells):
            return sh is None and not small and all(c in solids for c in cells)
        xs, zs = range(x0, x1 + 1), range(z0, z1 + 1)
        checks = {"up": [(x, y + 1, z) for x in xs for z in zs], "down": [(x, y - 1, z) for x in xs for z in zs],
                  "west": [(x0 - 1, y, z) for z in zs], "east": [(x1 + 1, y, z) for z in zs],
                  "north": [(x, y, z0 - 1) for x in xs], "south": [(x, y, z1 + 1) for x in xs]}
        for face, cells in checks.items():
            if hidden(cells) and not (face == "up" and t < 1) and not (face == "down" and b > 0): continue
            s = slot(top if face == "up" else side)
            u, v = (s % per_row) * cell + cell / 4, (s // per_row) * cell + cell / 4
            faces[face] = {"uv": [u, v], "uv_size": [cell / 2, cell / 2]}
        if not faces: continue
        gx0, gx1 = ox + x0 + inset, ox + x1 + 1 - inset
        out.append({"origin": [gx0, y + b, oz + z0 + inset], "size": [gx1 - gx0, t - b, z1 - z0 + 1 - 2 * inset], "uv": faces})
    rows = (len(palette) + per_row - 1) // per_row
    side_px = 1
    while side_px < max(per_row, rows) * cell: side_px *= 2
    image = Image.new("RGBA", (side_px, side_px), (0, 0, 0, 0))
    pixels = image.load()
    for i, c in enumerate(palette):
        px, py = (i % per_row) * cell, (i // per_row) * cell
        for a in range(cell):
            for bb in range(cell): pixels[px + a, py + bb] = tuple(c) + (255,)
    geometry = {"format_version": "1.16.0", "minecraft:geometry": [{
        "description": {"identifier": identifier, "texture_width": side_px, "texture_height": side_px,
                        "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "kit", "pivot": [0, 0, 0], "cubes": out}]}]}
    return geometry, image, len(out)
