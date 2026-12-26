"""Joins a Java jigsaw structure's pieces into one template, as JigsawPlacement does, for a building the port places whole
(Legendary Monuments' lakes, temples and caves). Bedrock's own jigsaws cannot be read from a script or fitted to the
ground, so the pieces are laid here: the start piece, then at each jigsaw a piece of its pool whose own jigsaw fits,
turned and kept clear of the pieces already there, and the pool's fallback where none fits. One seed gives one layout; a
building with random pools is laid several times over with several seeds.

    layout = join(start_pool, load_pool, load_template, seed=1, depth=7, reach=116)

load_pool(name) answers a template pool's JSON, load_template(name) a template as nbt_to_mcstructure.read_template has it
(None for a file the mod does not ship, which Java takes as an empty piece). The answer is a template of the same kind
(size, palette, blocks, entities) with what is not there left out, and "start": where the start piece's corner landed."""
import random

STEP = {"north": (0, 0, -1), "south": (0, 0, 1), "west": (-1, 0, 0), "east": (1, 0, 0), "up": (0, 1, 0), "down": (0, -1, 0)}
ROUND = ["north", "east", "south", "west"]
OPPOSITE = {"north": "south", "south": "north", "east": "west", "west": "east", "up": "down", "down": "up"}


def turn_side(side, turns):
    return ROUND[(ROUND.index(side) + turns) % 4] if side in ROUND else side


def turn_spot(spot, size, turns):
    """A spot of a piece turned clockwise a quarter at a time, in the turned piece's own corner."""
    x, y, z = spot
    sx, _, sz = size
    for _ in range(turns % 4):
        x, z = sz - 1 - z, x
        sx, sz = sz, sx
    return [x, y, z]


def turn_state(props, turns):
    """A block's Java properties once the block is turned: its facing, axis, sixteenths, arms and jigsaw orientation."""
    turns %= 4
    if not turns or not props: return props
    out = {}
    for key, value in props.items():
        if key in ROUND: out[turn_side(key, turns)] = value
        elif key == "facing" or (key == "orientation" and "_" not in value): out[key] = turn_side(value, turns)
        elif key == "axis" and value in ("x", "z") and turns % 2: out[key] = "z" if value == "x" else "x"
        elif key == "rotation": out[key] = str((int(value) + 4 * turns) % 16)
        elif key == "orientation": out[key] = "_".join(turn_side(side, turns) for side in value.split("_"))
        elif key == "shape" and "_" in value and value.split("_")[-1] in ROUND:   # a rail's: two sides, or the one it climbs to
            a, b = value.split("_")
            if a == "ascending": out[key] = f"ascending_{turn_side(b, turns)}"
            else:
                a, b = turn_side(a, turns), turn_side(b, turns)
                straight = {frozenset(("north", "south")): "north_south", frozenset(("east", "west")): "east_west"}
                out[key] = straight.get(frozenset((a, b))) or (f"{a}_{b}" if a in ("north", "south") else f"{b}_{a}")
        else: out[key] = value
    return out


def state_of(text):
    """("minecraft:oak_stairs", {"facing": "north"}) of "minecraft:oak_stairs[facing=north]"."""
    name, _, rest = text.partition("[")
    return (name if ":" in name else f"minecraft:{name}"), dict(pair.split("=") for pair in rest.rstrip("]").split(",") if pair)


class Space:
    """Where pieces may stand: a box, less the pieces in it."""
    def __init__(self, bounds): self.bounds, self.taken = bounds, []

    def fits(self, box):
        inside = all(self.bounds[i] <= box[i] and box[i + 3] <= self.bounds[i + 3] for i in range(3))
        return inside and not any(all(box[i] <= other[i + 3] and other[i] <= box[i + 3] for i in range(3)) for other in self.taken)


def _jigsaws(template, turns):
    out = []
    for block in template["blocks"]:
        entry = template["palette"][block["state"]]
        if entry["Name"] != "minecraft:jigsaw": continue
        nbt = block.get("nbt") or {}
        front, top = entry["Properties"]["orientation"].split("_")
        out.append({"at": turn_spot(block["pos"], template["size"], turns), "front": turn_side(front, turns), "top": turn_side(top, turns),
                    "name": nbt.get("name"), "target": nbt.get("target"), "pool": nbt.get("pool"),
                    "rolls": nbt.get("joint", "aligned" if front in ROUND else "rollable") == "rollable",
                    "first": int(nbt.get("selection_priority", 0)), "queue": int(nbt.get("placement_priority", 0))})
    return out


def _attaches(a, b):
    """JigsawBlock.canAttach: the two face each other, stand the same way up unless the joint rolls, and a wants b's name."""
    return a["front"] == OPPOSITE[b["front"]] and (a["rolls"] or a["top"] == b["top"]) and a["target"] == b["name"]


def join(start_pool, load_pool, load_template, seed=0, depth=7, reach=116):
    rng = random.Random(seed)
    templates = {}

    def template(name):
        if name not in templates: templates[name] = load_template(name)
        return templates[name]

    def drawn(pool):
        """A pool's pieces in the order a weighted shuffle has them; None is an empty one."""
        pieces = [e["element"].get("location") for e in pool["elements"] for _ in range(e["weight"])]
        rng.shuffle(pieces)
        return pieces

    pieces, waiting = [], []

    def put(name, turns, corner, level, space, link=None):
        size = template(name)["size"]
        wide, deep = (size[2], size[0]) if turns % 2 else (size[0], size[2])
        box = [*corner, corner[0] + wide - 1, corner[1] + size[1] - 1, corner[2] + deep - 1]
        piece = {"name": name, "turns": turns, "corner": corner, "box": box, "space": space, "level": level, "link": link}
        pieces.append(piece)
        return piece

    first = next(name for name in drawn(load_pool(start_pool)) if name)
    start = put(first, 0, [0, 0, 0], 0, None)
    middle = [(start["box"][i] + start["box"][i + 3]) // 2 for i in range(3)]
    start["space"] = Space([m - reach for m in middle] + [m + reach for m in middle])
    start["space"].taken.append(start["box"])
    waiting.append((0, 0, start))
    count = 0
    while waiting:
        waiting.sort(key=lambda w: (-w[0], w[1]))
        _, _, piece = waiting.pop(0)
        inner = None
        joints = _jigsaws(template(piece["name"]), piece["turns"])
        rng.shuffle(joints)
        joints.sort(key=lambda j: -j["first"])
        for joint in joints:
            if joint["pool"] in (None, "minecraft:empty"): continue
            pool = load_pool(joint["pool"])
            if not pool: continue
            step = STEP[joint["front"]]
            meets = [piece["corner"][i] + joint["at"][i] + step[i] for i in range(3)]
            if all(piece["box"][i] <= meets[i] <= piece["box"][i + 3] for i in range(3)):
                inner = inner or Space(piece["box"])   # a piece that stands inside this one (a spawner in its room)
                space = inner
            else: space = piece["space"]
            names = drawn(pool) if piece["level"] != depth else []
            fallback = load_pool(pool.get("fallback", "minecraft:empty"))
            names += drawn(fallback) if fallback else []
            if _place(piece, joint, meets, space, names, template, rng, put, waiting, count, depth): count += 1
    return merged(pieces, template)


def _place(piece, joint, meets, space, names, template, rng, put, waiting, count, depth):
    for name in names:
        if name is None: return False   # an empty piece ends the search: nothing there
        found = template(name)
        if found is None: continue   # named by the pool but not in the mod
        for turns in rng.sample(range(4), 4):
            theirs = _jigsaws(found, turns)
            rng.shuffle(theirs)
            for other in theirs:
                if not _attaches(joint, other): continue
                corner = [meets[i] - other["at"][i] for i in range(3)]
                sx, sy, sz = found["size"]
                wide, deep = (sz, sx) if turns % 2 else (sx, sz)
                box = [*corner, corner[0] + wide - 1, corner[1] + sy - 1, corner[2] + deep - 1]
                if not space.fits(box): continue
                space.taken.append(box)
                new = put(name, turns, corner, piece["level"] + 1, space, (piece, meets, other["at"][1]))
                if piece["level"] + 1 <= depth: waiting.append((joint["queue"], count + 1, new))
                return True
    return False


def merged(pieces, template):
    """The pieces as one template, each over the ones before it; a jigsaw leaves its final state, a structure void nothing."""
    low = [min(p["box"][i] for p in pieces) for i in range(3)]
    high = [max(p["box"][i + 3] for p in pieces) for i in range(3)]
    palette, places, cells, entities = [], {}, {}, []

    def index(name, props):
        key = (name, tuple(sorted(props.items())))
        if key not in places:
            places[key] = len(palette)
            palette.append({"Name": name, **({"Properties": props} if props else {})})
        return places[key]

    for piece in pieces:
        source, turns = template(piece["name"]), piece["turns"]
        off = [piece["corner"][i] - low[i] for i in range(3)]
        turned = [(e["Name"], turn_state(e.get("Properties", {}), turns)) for e in source["palette"]]
        for block in source["blocks"]:
            name, props = turned[block["state"]]
            nbt = block.get("nbt")
            if name == "minecraft:jigsaw":
                name, props = state_of((nbt or {}).get("final_state", "minecraft:air"))
                props, nbt = turn_state(props, turns), None
            if name == "minecraft:structure_void": continue
            spot = turn_spot(block["pos"], source["size"], turns)
            at = tuple(spot[i] + off[i] for i in range(3))
            cells[at] = {"pos": list(at), "state": index(name, props), **({"nbt": nbt} if nbt else {})}
        for entity in source.get("entities", []):
            sx, _, sz = source["size"]
            x, y, z = entity["pos"]
            for _ in range(turns % 4): x, z, sx, sz = sz - z, x, sz, sx
            nbt = dict(entity["nbt"])
            block = turn_spot(entity["blockPos"], source["size"], turns)
            if "Facing" in nbt and nbt["Facing"] in (2, 3, 4, 5):   # an item frame's side, as Java numbers them
                sides = {2: "north", 3: "south", 4: "west", 5: "east"}
                nbt["Facing"] = next(n for n, side in sides.items() if side == turn_side(sides[nbt["Facing"]], turns))
            entities.append({"pos": [x + off[0], y + off[1], z + off[2]], "blockPos": [block[i] + off[i] for i in range(3)], "nbt": nbt})
    return {"size": [high[i] - low[i] + 1 for i in range(3)], "palette": palette, "blocks": list(cells.values()), "entities": entities,
            "start": [pieces[0]["corner"][i] - low[i] for i in range(3)], "pieces": [[p["name"], p["turns"], [p["corner"][i] - low[i] for i in range(3)]] for p in pieces],
            # what each is joined to: the piece, where (across) their jigsaws meet, and how high the jigsaw is in it
            "links": [p.get("link") and [next(n for n, q in enumerate(pieces) if q is p["link"][0]), p["link"][1][0] - low[0], p["link"][1][2] - low[2], p["link"][2]] for p in pieces]}
