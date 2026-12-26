"""The Distortion World's floating islands and its trees, baked as structure templates.

Legendary Monuments builds its islands in a chunk generator of its own (DistortionDimensionChunkGenerator) and decorates
them with features that look at what is there (DistortionIslandDecorationFeature, DistortionTreeFeature, MiniMountainFeature),
none of which Bedrock lets an add-on write. So the same shapes are worked out here, a few of each size, and port.py writes
their structures: small ones whole, large ones in slices a chunk wide, which scripts/lands.js lays. A template is what nbt_to_mcstructure.convert
reads: its size, its palette and its blocks, with nothing where there is no block."""
import math
import random

NS = "legendarymonuments"
COBBLE, STONE, DEEPSLATE, BLOCK, CRYSTAL, LOG, LEAVES, WATER, DRIPSTONE = (
    f"{NS}:distortion_cobblestone", f"{NS}:distortion_stone", f"{NS}:distortion_deepslate", f"{NS}:distortion_crystal_block",
    f"{NS}:distortion_crystal", f"{NS}:distortion_log", f"{NS}:distortion_leaves", "minecraft:water", "minecraft:dripstone_block")
SIDES = {"north": (0, -1), "south": (0, 1), "east": (1, 0), "west": (-1, 0)}
# DistortionTreeFeature's ten: how high the trunk is, and the leaves (1) and logs (2) of each layer from a height up
TREES = [
    (9, 8, ["00000 00100 01010 00100 00000", "00000 01110 01110 01110 00000", "01010 11011 00100 11011 01010"]),
    (8, 6, ["00000 00000 01200 00100 00000", "00000 01110 01211 01110 00000", "00100 10100 01110 10100 00010", "00010 00000 00000 00100 00000"]),
    (7, 6, ["00000 00110 01210 00110 00000", "00010 01000 01110 01010 00100", "00000 10000 01010 00001 01000"]),
    (7, 6, ["00000 00100 01210 00100 00000", "00000 01110 01110 01110 00000", "01010 11001 00100 11011 01010", "00000 10001 00000 00000 00010"]),
    (11, 9, ["00000 00000 01200 00100 00000", "00000 01110 01111 01110 00000", "00010 10100 01110 10100 00010"]),
    (10, 9, ["00000 00110 01210 00110 00000", "00010 01000 01111 01010 00100", "00000 00000 10000 00001 00000"]),
    (9, 8, ["00000 00100 01210 00100 00000", "00000 01110 01110 01110 00000", "01010 11001 00110 11011 01010", "00000 10000 00010 00000 01000"]),
    (16, 14, ["00000 00000 01200 00100 00000", "00000 01110 01111 01110 00000", "00010 10100 01110 10100 00010"]),
    (14, 13, ["00000 00110 01010 00110 00000", "00010 01010 11110 01010 00100", "00000 00000 00000 00000 00100", "00000 00010 01001 00000 00000"]),
    (13, 12, ["00000 00100 01210 00100 00000", "00000 01110 01110 01110 00000", "01010 11010 00100 11011 01010", "00000 10001 00000 00000 01010"]),
]
# MiniMountainFeature's rock, a layer each
MOUNTAIN = ["0000000100 0001111110 0111111110 0111111111 1011111110 0111111111 0011011110 0010111000 0001000000",
            "0000000000 0000111100 0011101110 0101111110 0011111110 0111111110 0001011100 0000010000",
            "0000000000 0000001100 0001101010 0001111100 0011111110 0011111010 0001011100 0000010000",
            "0000000000 0000000100 0001101000 0001111100 0011111100 0011111010 0001011000",
            "0000000000 0000000000 0001101000 0001111100 0011111100 0001111000 0001011000",
            "0000000000 0000000000 0001101000 0001111100 0001110100 0001111000 0000011000",
            "0000000000 0000000000 0000101000 0001111000 0001010000 0000111000 0000010000",
            "0000000000 0000000000 0000101000 0001111000 0001010000 0000110000", "0000000000 0000000000 0000100000 0000111000 0000010000",
            "0000000000 0000000000 0000000000 0000111000 0000010000", "0000000000 0000000000 0000000000 0000110000 0000010000",
            "0000000000 0000000000 0000000000 0000100000 0000010000"]


def noise(x, z, radius):
    s = 0.03 if radius > 30 else 0.05 if radius > 20 else 0.08
    angle = math.fmod(x * 0.1 + z * 0.1, math.pi * 2)
    return (math.sin(x * s) * math.cos(z * s) + math.sin(x * s * 2.5 + 100) * math.cos(z * s * 2.5 + 100) * 0.5
            + math.sin(x * s * 5 + 200) * math.cos(z * s * 5 + 200) * 0.25 + math.sin(x * math.cos(angle) + z * math.sin(angle)) * 0.15)


def part_of(x, z, radius, amplitude, large, rough):
    far = math.hypot(x, z) / radius
    if far > 1.2: return False
    # a large island has a hole through it
    if large and (x - radius * 0.32) ** 2 + (z + radius * 0.18) ** 2 < (radius * 0.1) ** 2: return False
    edge = 0.6 + noise(x, z, radius) * amplitude
    if far > 0.8 and rough.random() < 0.1: edge += 0.3
    return far < edge


def island(kind, radius, seed):
    """One island as {(x, y, z): (block, properties)} about its middle: `kind` is "large", "medium" or "layer"."""
    rng, blocks = random.Random(seed), {}
    lake = max(4, radius // 6) if (kind == "large" and radius > 30 and rng.random() < 0.3) or (kind == "medium" and radius > 20 and rng.random() < 0.2) else 0
    deepest, amplitude = {"large": (min(20, max(10, radius // 3)), 0.3 + rng.random() * 0.4), "layer": (min(8, max(4, radius // 2)), 0.4 + rng.random() * 0.3),
                          "medium": (min(18, max(8, radius // 3)), 0.3 + rng.random() * 0.4)}[kind]
    top, reach, surface = 1 if kind == "layer" else 2, int(radius * 1.3), {}
    for x in range(-reach, reach + 1):
        for z in range(-reach, reach + 1):
            if not part_of(x, z, radius, amplitude, kind == "large", rng): continue
            far = math.hypot(x, z)
            thick = max(4, int(deepest * max(0.2, 1 - (far / radius) ** 2)) + rng.randrange(3) - 1)
            wet = far < lake
            for y in range(-thick, top + 1):
                block = layer_block(rng, wet, top - y, y + thick, top + thick)
                if block: blocks[x, y, z] = block
            if not wet: surface[x, z] = top
    decorate(rng, blocks, surface, radius, lake)
    return blocks


def layer_block(rng, lake, deep, high, whole):
    if deep == 0: return None if lake else (COBBLE, {})
    if deep == 1: return (WATER, {"level": "0"}) if lake else (COBBLE, {})
    cobble, crystal = min(4, max(2, whole // 6 + rng.randrange(2))), min(3, max(1, whole // 10))
    if high == 0: return CRYSTAL, {"facing": "down"}
    if high <= crystal: return BLOCK, {}
    if deep == cobble + 1: return STONE, {}
    if deep <= cobble: return (f"{NS}:distortion_iron_ore", {}) if rng.random() < 0.06 else (COBBLE, {})
    roll = rng.random()
    if roll < 0.035: return f"{NS}:distortion_deepslate_iron_ore", {}
    if roll > 0.995 or rng.random() < 0.006: return f"{NS}:distortion_origin_ore", {}
    return DEEPSLATE, {}


def tree(blocks, x, y, z, kind):
    trunk, first, layers = TREES[kind]
    for n in range(trunk): blocks[x, y + n, z] = (LOG, {})
    for n, layer in enumerate(layers):
        for dz, row in enumerate(layer.split()):
            for dx, what in enumerate(row):
                if what != "0": blocks[x + dx - 2, y + first + n, z + dz - 2] = (LOG if what == "2" else LEAVES, {})


def decorate(rng, blocks, surface, radius, lake):
    """What the decoration, tree and rock features leave on an island: they run once a chunk, so by the ground there is."""
    if len(surface) < 25: return
    spots, placed = sorted(surface), []
    solid = lambda x, y, z: blocks.get((x, y, z), ("",))[0] not in ("", WATER, CRYSTAL)
    held = lambda x, z: sum((x + dx, z + dz) in surface for dx in range(-2, 3) for dz in range(-2, 3)) >= 15
    def some(count, near, far, apart, place):
        inside = [s for s in spots if near <= math.hypot(*s) / radius <= far and math.hypot(*s) > lake + 4] or spots
        for _ in range(count * 10):
            if count <= 0: return
            x, z = rng.choice(inside)
            if any((x - a) ** 2 + (z - b) ** 2 < apart for a, b in placed) or not held(x, z): continue
            place(x, surface[x, z] + 1, z); placed.append((x, z)); count -= 1
    def rock(x, y, z):
        for dy, layer in enumerate(MOUNTAIN):
            for dz, row in enumerate(layer.split()):
                for dx, what in enumerate(row):
                    if what == "1": blocks[x + dx - 5, y + dy, z + dz - 4] = (DRIPSTONE, {})
    def spike(x, y, z):
        high = 2 + rng.randrange(4)
        for dy in range(high): blocks[x, y + dy, z] = (COBBLE if dy < high - 1 and rng.random() >= 0.45 else BLOCK, {})
        blocks[x, y + high, z] = (CRYSTAL, {"facing": "up"})
        for side, (dx, dz) in SIDES.items():
            if rng.random() < 0.45 and not solid(x + dx, y + high, z + dz): blocks[x + dx, y + high, z + dz] = (CRYSTAL, {"facing": side})
    def cluster(x, y, z):
        for _ in range(3 + rng.randrange(4)):
            sx, sz = x + rng.randrange(7) - 3, z + rng.randrange(7) - 3
            if (sx, sz) in surface: spike(sx, surface[sx, sz] + 1, sz)
    some(len(surface) // 900 if radius >= 20 else 0, 0.2, 0.72, 196, rock)
    if radius >= 28 and rng.random() < 0.6: some(1 + rng.randrange(2), 0.58, 1.35, 200, cluster)
    if radius >= 20 and rng.random() < 0.3:   # a ring of ruined pillars about its middle
        x, z = min(spots, key=lambda s: abs(math.hypot(*s) - lake)); wide = max(4, min(8, radius // 8))
        for step in range(12):
            a, b = x + round(math.cos(math.tau * step / 12) * wide), z + round(math.sin(math.tau * step / 12) * wide)
            if (a, b) not in surface: continue
            high = 2 + rng.randrange(3)
            for dy in range(high): blocks[a, surface[a, b] + 1 + dy, b] = (BLOCK if dy == high - 1 and rng.random() < 0.3 else COBBLE, {})
        blocks[x, surface[x, z] + 1, z], blocks[x, surface[x, z] + 2, z] = (BLOCK, {}), (CRYSTAL, {"facing": "up"}); placed.append((x, z))
    some(max(1, len(surface) // 75), 0, 1, 25, lambda x, y, z: tree(blocks, x, y, z, rng.randrange(len(TREES))))
    # columns that hang from the rim
    rim = [s for s in spots if math.hypot(*s) / radius > 0.7]
    for _ in range(min(8, len(rim) // 15)):
        if rng.random() > 0.3: continue
        x, z = rng.choice(rim); y, long, wide, bend = surface[x, z], 8 + rng.randrange(20), 1 + rng.randrange(3), (rng.randrange(3) - 1, rng.randrange(3) - 1)
        tip = (x, y - 1, z)
        for n in range(1, long + 1):
            w, step = max(1, wide - n // 8), n // 7
            tip = (x + bend[0] * step, y - n, z + bend[1] * step)
            for dx in range(-w, w + 1):
                for dz in range(-w, w + 1):
                    if dx * dx + dz * dz <= w * w: blocks[tip[0] + dx, tip[1], tip[2] + dz] = (COBBLE if rng.random() < 0.3 else STONE, {})
            if rng.random() < 0.05: break
        blocks[tip], blocks[tip[0], tip[1] - 1, tip[2]] = (BLOCK, {}), (CRYSTAL, {"facing": "down"})


def template(blocks, corner=None, size=None):
    """Blocks as a template, and its corner: all of them, or those in a box."""
    if corner is None:
        corner = tuple(min(p[i] for p in blocks) for i in range(3))
        size = tuple(max(p[i] for p in blocks) - corner[i] + 1 for i in range(3))
    palette, where, out = [], {}, []
    for (x, y, z), (name, states) in sorted(blocks.items()):
        pos = [x - corner[0], y - corner[1], z - corner[2]]
        if any(not 0 <= p < s for p, s in zip(pos, size)): continue
        key = (name, tuple(sorted(states.items())))
        if key not in where: where[key] = len(palette); palette.append({"Name": name, "Properties": dict(states)})
        out.append({"pos": pos, "state": where[key]})
    return {"size": list(size), "palette": palette, "blocks": out}, corner


def slices(blocks):
    """A large island cut a chunk wide: [(its chunk's place in the island, its lowest layer, template)]. The island's
    middle stands at the corner of a chunk."""
    out = []
    for cx in range(min(p[0] for p in blocks) // 16, max(p[0] for p in blocks) // 16 + 1):
        for cz in range(min(p[2] for p in blocks) // 16, max(p[2] for p in blocks) // 16 + 1):
            part = {p: b for p, b in blocks.items() if p[0] // 16 == cx and p[2] // 16 == cz}
            if not part: continue
            low, high = min(p[1] for p in part), max(p[1] for p in part)
            out.append(((cx, cz), low, template(part, (cx * 16, low, cz * 16), (16, high - low + 1, 16))[0]))
    return out


# DynaTreeFeature's oaks: (how high the trunk is, [(how far under its top a disc of leaves lies, its reach, whether its corners are off)])
DYNA_TREES = {"classic": ((4, 5), [(-2, 2, True), (-1, 2, True), (0, 1, False), (1, 0, False)]),
              "tall": ((6, 7, 8), [(-3, 2, True), (-2, 2, True), (-1, 2, True), (0, 1, False), (1, 0, False)]),
              "wide": ((5, 6), [(-2, 3, True), (-1, 2, True), (0, 2, True), (1, 1, False)]),
              "shrub": ((3, 4), [(-1, 2, True), (0, 1, False)])}


def dyna_tree(kind, height, snowy=False):
    blocks = {}
    for off, reach, cut in DYNA_TREES[kind][1]:
        for x in range(-reach, reach + 1):
            for z in range(-reach, reach + 1):
                if not (cut and reach and abs(x) == reach and abs(z) == reach): blocks[x, height + off, z] = (f"{NS}:snowy_dyna_leaves" if snowy else f"{NS}:dyna_leaves", {})
    for y in range(height): blocks[0, y, 0] = (f"{NS}:dyna_log", {"axis": "y"})
    return template(blocks)[0]


# --- the Thalic desert's bones -----------------------------------------------------------------------------------------------
# Java stands the Nether's fossils there, whose blocks are Mojang's own files; these are ours in their manner: a back of bone
# half out of the sand, its ribs bent over it. (its length, how high its back goes, how far its ribs reach, ribs up or down)
BONES = [(13, 5, 3, False), (9, 4, 3, False), (11, 1, 4, True), (7, 6, 2, False)]


def bones(length, high, reach, up):
    blocks, bone = {}, lambda axis: ("minecraft:bone_block", {"axis": axis})
    # the back rises from the sand and goes under again, upright where it is steep
    back = [round(high * (1 - (2 * z / (length - 1) - 1) ** 4)) for z in range(length)]
    for z, y in enumerate(back):
        blocks[0, y, z] = bone("z")
        for h in range(max(0, min(back[max(0, z - 1)], back[min(length - 1, z + 1)]) + 1), y): blocks[0, h, z] = bone("y")
        if z % 2 == 0 or z in (0, length - 1): continue
        for side in (-1, 1):
            for n in range(1, reach + 1): blocks[side * n, y + (n == reach and up), z] = bone("x")
            for h in (range(y + 1, y + reach) if up else range(0, y)): blocks[side * reach, h, z] = bone("y")
    return template(blocks)[0]
