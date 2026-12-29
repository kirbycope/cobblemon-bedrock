"""Java item models by the numbers Minecraft draws them with: the geometry a hat model turns into on Bedrock
(hat_geometry), and the model's icon, drawn as the inventory draws it (gui_icon). port.py's create_cobblehats uses both.

Java's rules, from BlockElement, FaceBakery and ItemTransform: an element is a box turned about an origin, by one axis and
an angle or, since 1.21.11, by x, y and z at once; a display moves the model by its translation, turns it, then scales it,
about the model's centre (8, 8, 8). Bedrock mirrors x, turns about x and y the other way and about z the same way, and
reads an up or down face's UV from its opposite corner, as Blockbench's Bedrock codec writes them."""
import math

import numpy as np

HEAD_Y = 24 + 4   # where CustomHeadLayer puts an item's centre: a quarter of a block over the neck, whose Bedrock height is 24
HEAD_K = 0.625    # and how large it draws it


def turn(x=0, y=0, z=0):
    """The matrix that turns by x, then y, then z, in degrees: an element's order in Java, and a cube's and a bone's in Bedrock."""
    (cx, sx), (cy, sy), (cz, sz) = ((math.cos(math.radians(a)), math.sin(math.radians(a))) for a in (x, y, z))
    return (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
            @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))


def display_turn(x=0, y=0, z=0):
    """A display's rotation: ItemTransform turns by z, then y, then x."""
    return turn(x) @ turn(y=y) @ turn(z=z)


def angles(m):
    """turn()'s x, y and z for a matrix."""
    y = math.asin(max(-1, min(1, -m[2, 0])))
    if abs(math.cos(y)) > 1e-6: x, z = math.atan2(m[2, 1], m[2, 2]), math.atan2(m[1, 0], m[0, 0])
    else: x, z = math.atan2(-m[1, 2], m[1, 1]), 0
    return [math.degrees(a) for a in (x, y, z)]


def element_turn(element):
    """An element's rotation as (x, y, z) degrees and its origin."""
    r = element.get("rotation") or {}
    if "axis" in r: xyz = [r.get("angle", 0) if r["axis"] == a else 0 for a in "xyz"]
    else: xyz = [r.get(a, 0) for a in "xyz"]
    return xyz, r.get("origin", [8, 8, 8])


def bedrock(xyz):
    """Java's x, y and z degrees as Bedrock writes them."""
    return [round(-xyz[0], 4) + 0, round(-xyz[1], 4) + 0, round(xyz[2], 4) + 0]


def default_uv(face, a, b):
    (x1, y1, z1), (x2, y2, z2) = a, b
    return {"north": [16 - x2, 16 - y2, 16 - x1, 16 - y1], "south": [x1, 16 - y2, x2, 16 - y1], "east": [16 - z2, 16 - y2, 16 - z1, 16 - y1],
            "west": [z1, 16 - y2, z2, 16 - y1], "up": [x1, z1, x2, z2], "down": [x1, 16 - z2, x2, 16 - z1]}[face]


def tilt(element):
    """An element's rotation as a Bedrock cube's, or None for one that stands straight."""
    xyz, _ = element_turn(element)
    return bedrock(xyz) if any(xyz) else None


def face_uv(face, info, a, b):
    """A face's UV as Bedrock's corner and size: Java's own, or the one it gives a face without from the element's corners
    a and b, and for an up or down face from the opposite corner."""
    u1, v1, u2, v2 = info.get("uv") or default_uv(face, a, b)
    if face in ("up", "down"): u1, v1, u2, v2 = u2, v2, u1, v1
    return [round(u1, 4), round(v1, 4)], [round(u2 - u1, 4), round(v2 - v1, 4)]


def sheet_of(model, open_image):
    """The model's textures side by side in one image, each made as large as the largest, and each texture key's place in it."""
    from PIL import Image
    textures = model.get("textures", {})
    def path(key):
        for _ in range(5):
            key = textures.get(str(key).lstrip("#"), key) if str(key).startswith("#") else key
        return key
    keys = sorted({f["texture"] for e in model["elements"] for f in e.get("faces", {}).values()})
    paths = list(dict.fromkeys(path(k) for k in keys))
    images = [open_image(p).convert("RGBA") for p in paths]
    side = max(i.width for i in images)
    frames = max(i.height // i.width for i in images)
    sheet = Image.new("RGBA", (side * len(images), side * frames))
    for n, image in enumerate(images): sheet.paste(image.resize((side, side * (image.height // image.width)), Image.NEAREST), (side * n, 0))
    return sheet, {k: paths.index(path(k)) for k in keys}, frames


def bounds(model):
    points = [p for face in faces(model) for p in face[0]]
    return np.min(points, axis=0), np.max(points, axis=0)


def cubes(model, places, place, k):
    """The model's elements as cubes: place(x, y, z) puts a point measured from the model's centre, x mirrored already, into
    the geometry, k is a pixel's size there, and places is each texture's column in the sheet, 16 units a column."""
    out = []
    for element in model["elements"]:
        a, b = [min(p) for p in zip(element["from"], element["to"])], [max(p) for p in zip(element["from"], element["to"])]
        cube = {"origin": place(8 - b[0], a[1] - 8, a[2] - 8), "size": [round(k * (q - p), 4) for p, q in zip(a, b)], "uv": {}}
        _, origin = element_turn(element)
        if tilt(element): cube["rotation"], cube["pivot"] = tilt(element), place(8 - origin[0], origin[1] - 8, origin[2] - 8)
        for face, info in element.get("faces", {}).items():
            (u, v), size = face_uv(face, info, a, b)
            cube["uv"][face] = {"uv": [round(u + 16 * places[info["texture"]], 4), v], "uv_size": size}
            if info.get("rotation"): cube["uv"][face]["uv_rotation"] = info["rotation"] % 360
        if cube["uv"]: out.append(cube)
    return out


def hat_geometry(identifier, model, places, held=0.5):
    """The hat as an attachable's geometry: worn, on the bone head with the display's place and turn on a bone of its own,
    hat_model, whose scale only an animation can give (the second value returned; a bone named hat would follow the
    player's own hat bone and lose its place); in a hand, on the bone held, about the
    middle of the hat, held Minecraft pixels to one of a hat worn at 1.85, the size Cobblemon's own hats are drawn at."""
    head = model.get("display", {}).get("head", {})
    (tx, ty, tz), scale = head.get("translation", [0, 0, 0]), head.get("scale", [1, 1, 1])
    centre = [-HEAD_K * tx, HEAD_Y + HEAD_K * ty, HEAD_K * tz]
    worn = lambda x, y, z: [round(c + HEAD_K * v, 4) for c, v in zip(centre, (x, y, z))]
    low, high = bounds(model)
    middle, k = (low + high) / 2, held * float(np.mean(scale)) / 1.85
    carried = lambda x, y, z: [round(k * (x + middle[0] - 8), 4), round(24 + k * (y - middle[1] + 8), 4), round(k * (z - middle[2] + 8), 4)]
    hat = {"name": "hat_model", "parent": "head", "pivot": [round(c, 4) for c in centre], "cubes": cubes(model, places, worn, HEAD_K)}
    if any(head.get("rotation", [])): hat["rotation"] = bedrock(angles(display_turn(*head["rotation"])))
    size = 16 * (max(places.values()) + 1)
    return {"format_version": "1.21.0", "minecraft:geometry": [{
        "description": {"identifier": identifier, "texture_width": size, "texture_height": 16,
                        "visible_bounds_width": 4, "visible_bounds_height": 4, "visible_bounds_offset": [0, 1.5, 0]},
        "bones": [{"name": "head", "pivot": [0, 24, 0]}, hat,
                  {"name": "held", "pivot": [0, 24, 0], "binding": "q.item_slot_to_bone_name(c.item_slot)", "cubes": cubes(model, places, carried, k)}]}]}, scale


# FaceInfo: each face's corners in the order its UVs go, as indexes into (from, to)
CORNERS = {"north": ((1, 1, 0), (1, 0, 0), (0, 0, 0), (0, 1, 0)), "south": ((0, 1, 1), (0, 0, 1), (1, 0, 1), (1, 1, 1)),
           "west": ((0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1)), "east": ((1, 1, 1), (1, 0, 1), (1, 0, 0), (1, 1, 0)),
           "up": ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)), "down": ((0, 0, 1), (0, 0, 0), (1, 0, 0), (1, 0, 1))}


def faces(model):
    """Each face as Java bakes it: its corners in the model's pixels, their UVs out of 16, its texture key."""
    for element in model["elements"]:
        ends = element["from"], element["to"]
        xyz, origin = element_turn(element)
        m, origin = turn(*xyz), np.array(origin, float)
        for face, info in element.get("faces", {}).items():
            uv, shift = info.get("uv") or default_uv(face, *ends), info.get("rotation", 0) // 90
            points = [m @ (np.array([ends[c[i]][i] for i in range(3)], float) - origin) + origin for c in CORNERS[face]]
            corners = [(uv[0] if (i + shift) % 4 in (0, 1) else uv[2], uv[1] if (i + shift) % 4 in (0, 3) else uv[3]) for i in range(4)]
            yield points, corners, info["texture"]


def draw(model, sheet, places, place, size, over=4):
    """The model drawn flat: place turns a point measured from the model's centre into (right, up, near) in pixels from the
    middle of a picture size pixels wide. Lit as the inventory lights a block, a little from the top left."""
    from PIL import Image
    texture = np.asarray(sheet.convert("RGBA"), float) / 255
    unit = sheet.width / (16 * (max(places.values()) + 1))   # a UV unit's texels
    n = size * over
    colour, depth = np.zeros((n, n, 4)), np.full((n, n), -1e9)
    light = np.array([-0.3, 0.8, 0.55]); light /= np.linalg.norm(light)
    for points, uvs, key in faces(model):
        p = np.array([place(q - 8) for q in points])
        normal = np.cross(p[1] - p[0], p[3] - p[0])
        if np.linalg.norm(normal) < 1e-9: continue
        normal /= np.linalg.norm(normal)
        if normal[2] < 0: normal = -normal
        shade = 0.55 + 0.45 * max(0, float(normal @ light))
        sx, sy = n / 2 + p[:, 0] * over, n / 2 - p[:, 1] * over
        e1, e2 = np.array([sx[1] - sx[0], sy[1] - sy[0]]), np.array([sx[3] - sx[0], sy[3] - sy[0]])
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-9: continue
        x0, x1, y0, y1 = max(0, int(sx.min())), min(n, int(sx.max()) + 2), max(0, int(sy.min())), min(n, int(sy.max()) + 2)
        if x0 >= x1 or y0 >= y1: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5 - sx[0], np.arange(y0, y1) + 0.5 - sy[0])
        s, t = (X * e2[1] - Y * e2[0]) / det, (e1[0] * Y - e1[1] * X) / det   # along the face's first edge and its last
        inside = (s >= 0) & (s <= 1) & (t >= 0) & (t <= 1)
        uv = [np.array(c, float) for c in uvs]
        U, V = (uv[0][i] + s * (uv[1][i] - uv[0][i]) + t * (uv[3][i] - uv[0][i]) for i in (0, 1))
        lo, hi = np.min(uvs, axis=0), np.max(uvs, axis=0)
        U, V = np.clip(U, lo[0], max(lo[0], hi[0] - 1e-3)) + 16 * places[key], np.clip(V, lo[1], max(lo[1], hi[1] - 1e-3))
        texel = texture[np.clip((V * unit).astype(int), 0, texture.shape[0] - 1), np.clip((U * unit).astype(int), 0, texture.shape[1] - 1)]
        near = p[0][2] + s * (p[1][2] - p[0][2]) + t * (p[3][2] - p[0][2])
        ok = inside & (texel[..., 3] > 0.1) & (near > depth[y0:y1, x0:x1])
        colour[y0:y1, x0:x1][ok] = np.concatenate([texel[..., :3] * shade, np.ones_like(texel[..., :1])], axis=2)[ok]
        depth[y0:y1, x0:x1][ok] = near[ok]
    small = colour.reshape(size, over, size, over, 4)
    alpha = small[..., 3:].sum(axis=(1, 3))
    rgb = (small[..., :3] * small[..., 3:]).sum(axis=(1, 3)) / np.maximum(alpha, 1e-9)
    return Image.fromarray(np.round(np.concatenate([rgb, alpha / over ** 2], axis=2) * 255).astype(np.uint8), "RGBA")


def gui_icon(model, sheet, places, size=64):
    """The item as an inventory slot shows it, by its gui display, moved and made to fill the icon as a hat's display often
    leaves it off to one side or past the slot's edge."""
    gui = model.get("display", {}).get("gui", {})
    m = display_turn(*gui.get("rotation", [0, 0, 0])) @ np.diag(np.array(gui.get("scale", [1, 1, 1]), float))
    points = np.array([m @ (p - 8) for face in faces(model) for p in face[0]])
    low, high = points.min(axis=0), points.max(axis=0)
    k, middle = (size - 2) / max(high[0] - low[0], high[1] - low[1]), (low + high) / 2
    return draw(model, sheet, places, lambda p: k * (m @ p - middle), size)
