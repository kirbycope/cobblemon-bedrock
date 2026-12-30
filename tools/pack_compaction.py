"""Pack-local aliases for generated files. Never fold a path another pack replaces."""
import hashlib
import json
from pathlib import Path
import re

import pack_rigs

ICONS = "textures/ui/cobblemon/icons/"
DIALOGUE = "textures/ui/cobblemon/dialogue/"
LOOT = "loot_tables/interactions/"
ICON = re.compile(re.escape(ICONS) + r"([if][0-9a-z]{4})\.png")
TRAINER = re.compile(re.escape(DIALOGUE) + r"face_rct_(\d+)\.png")
TABLE = re.compile(re.escape(LOOT) + r"[0-9]{4}_[a-z0-9_]+\.json")
CLIENT = re.compile(r"entity/[0-9]{4}_[a-z0-9_]+\.entity\.json")
TABLE_REF = re.compile(rb'"(loot_tables/interactions/[\w]+\.json)"')


def compact(value):
    return json.dumps(value, separators=(",", ":"), sort_keys=True).encode()


def owners(root):
    """Include the uncomposed sources even when packaging EX."""
    result = {}
    for kind, folders in (("resource", (ICONS, DIALOGUE)), ("behavior", (LOOT,))):
        for pack in (Path(root) / f"development_{kind}_packs").glob("*"):
            for folder in folders:
                for path in (pack / folder).glob("*"):
                    key = folder + path.name
                    result[key] = None if key in result else pack.name
    return result


def aliases(paths, read, owner):
    """Both endpoints must have the same sole owner. Keep all default portraits
    addressable by PokeNav and external consumers. Faces and bodies are separate.
    """
    first, redirects = {}, {}
    for path in sorted(paths):
        pack = owner.get(path)
        icon, trainer = ICON.fullmatch(path), TRAINER.fullmatch(path)
        if icon and pack in ("cobblemon", "mega_showdown", "missingmons"):
            kind = icon[1][0]
        elif trainer and pack == "rctmod":
            kind = "trainer"
        elif TABLE.fullmatch(path) and pack == "cobblemon":
            kind = "loot"
        else:
            continue
        key = pack, kind, hashlib.sha256(read(path)).digest()
        target = first.setdefault(key, path)
        if path != target and not (kind == "i" and icon[1].endswith("00")):
            redirects[path] = target
    return redirects


def external_loot(root):
    """An optional pack may replace an entity and still point at its base table."""
    for folder in (Path(root) / "development_behavior_packs").glob("*/entities"):
        if folder.parent.name == "cobblemon":
            continue
        for path in folder.rglob("*.json"):
            for name in TABLE_REF.findall(path.read_bytes()):
                yield name.decode()


def pose_users(paths, read):
    users = []
    for path in sorted(paths):
        if not CLIENT.fullmatch(path):
            continue
        raw = read(path)
        if b"cobblemon:on_sand" in raw:
            users.append(json.loads(raw)["minecraft:client_entity"]["description"]["identifier"])
    return users


# Share only read-only fields of generated spawn records. Keep the rows and
# export arrays independent: other packs extend these lists at runtime.
SPAWN_EXPORT = re.compile(rb"^export const (FISHING_SPAWNS|SNACK_SPAWNS|WORLD_SPAWNS|SPECIAL_SPAWNS|HERDS) = (\[.*\]);\r?$", re.M)
SHARED_FIELDS = {"biome", "notBiome", "near", "base", "structures", "fishStructures", "wm", "members"}


def share_spawn_rules(data):
    """Emit one copy per module. Keep member arrays whole so two equal
    members of a herd still count independently against their limits.
    """
    counts = {}
    tables = {}

    def literal(value):
        return json.dumps(value, separators=(",", ":")).encode()

    for match in SPAWN_EXPORT.finditer(data):
        rows = json.loads(match[2])
        tables[match.start()] = rows
        for row in rows:
            for key, value in row.items():
                if key in SHARED_FIELDS and isinstance(value, (dict, list)):
                    raw = literal(value)
                    if len(raw) > 24:
                        counts[raw] = counts.get(raw, 0) + 1

    pool = [raw for raw, count in counts.items() if count > 1]
    if not pool:
        return data
    refs = {raw: f"_rules[{i}]".encode() for i, raw in enumerate(pool)}

    def field(key, value):
        raw = literal(value)
        return literal(key) + b":" + (refs.get(raw, raw) if key in SHARED_FIELDS else raw)

    def replace(match):
        rows = (b"{" + b",".join(field(k, v) for k, v in row.items()) + b"}"
                for row in tables[match.start()])
        return b"export const " + match[1] + b" = [" + b",".join(rows) + b"];"

    result = b"const _rules = [" + b",".join(pool) + b"];\n" + SPAWN_EXPORT.sub(replace, data)
    return result if len(result) < len(data) else data


class Compaction:
    """Compute aliases once per archive and update only the script that uses them."""
    def __init__(self, root, source, listed, key):
        self.replacements = {}
        self.redirects = {}
        if key not in ("vanilla", "ex", "mega_showdown", "missingmons", "rctmod"):
            return
        bp = next(pack for pack in listed if "behavior_packs/" in pack)
        rp = next(pack for pack in listed if "resource_packs/" in pack)

        def read(path):
            folder = bp if path.startswith(("scripts/", LOOT)) else rp
            return (Path(source) / folder / path).read_bytes()

        self.redirects = aliases(listed[bp] + listed[rp], read, owners(root))
        if key == "vanilla":
            for path in external_loot(root):
                self.redirects.pop(path, None)
        icons = {ICON.fullmatch(k)[1]: ICON.fullmatch(v)[1] for k, v in self.redirects.items() if k.startswith(ICONS)}
        faces = {TRAINER.fullmatch(k)[1]: int(TRAINER.fullmatch(v)[1]) for k, v in self.redirects.items() if k.startswith(DIALOGUE)}

        def inject(path, marker, value):
            raw = self.replacements[path] if path in self.replacements else read(path)
            if raw.count(marker) != 1:
                raise ValueError(f"Rebuild {path} before packaging: missing or ambiguous {marker!r}")
            self.replacements[path] = raw.replace(marker, value)

        if faces:
            path = "scripts/addons/rctmod/rct.js" if key == "ex" else "scripts/rct.js"
            inject(path, b"const TRAINER_FACES = {};", b"const TRAINER_FACES = " + compact(faces) + b";")
        if key == "rctmod":
            return
        sand = pose_users(listed[rp], read)
        if key in ("vanilla", "ex"):
            for path in ("scripts/fishing.js", "scripts/herds.js"):
                if path in listed[bp]:
                    self.replacements[path] = share_spawn_rules(read(path))
            inject("scripts/main.js", b"const PORTRAIT_ALIASES = {};", b"const PORTRAIT_ALIASES = " + compact(icons) + b";")
            inject("scripts/main.js", b"const SAND_POSES = null;", b"const SAND_POSES = new Set(" + compact(sand) + b");")
        else:
            # Optional species packs register their own codes alongside their own content.
            path = "scripts/content.js"
            self.replacements[path] = (read(path) + b"\nCONTENT.portraitAliases = " + compact(icons)
                                       + b";\nCONTENT.sandPoses = " + compact(sand) + b";\n")

    def rewrite(self, path, data):
        if path in self.replacements:
            return self.replacements[path]
        if path.startswith("entities/") and b"loot_tables/interactions/" in data:
            def table(match):
                name = match[1].decode()
                return compact(self.redirects[name]) if name in self.redirects else match[0]
            return TABLE_REF.sub(table, data)
        return data


# EX has a closed set of definitions. Never replace a name in a standalone
# download, where a different pack can override either end of the redirect.
DEFINITION = re.compile(rb'"((?:geometry|animation)\.[A-Za-z0-9_.-]+)"')
# Scripts can use single quotes or template strings as well as JSON strings.
SCRIPT_NAME = re.compile(rb'(?:controller\.render|controller\.animation|geometry|animation)\.[A-Za-z0-9_.-]+')


def client_aliases(files, read, played, dynamic, scripted):
    """Only fold unique IDs with identical payloads in the same directory tree
    and format. Script-based lookups and ambiguous definitions keep their IDs."""
    rows, seen, collisions = [], set(), set()
    for path in sorted(files):
        if not path.endswith(".json") or not path.startswith(("models/", "animations/")):
            continue
        try:
            obj = json.loads(read(path))
        except ValueError:
            return {}
        if not isinstance(obj, dict) or not isinstance(obj.get("format_version"), str):
            return {}
        category = path.split("/", 2)
        group = (category[0], category[1] if category[0] == "models" else "", obj["format_version"])
        if category[0] == "animations":
            items = obj.get("animations")
            if not isinstance(items, dict) or set(obj) != {"format_version", "animations"}: return {}
        else:
            items = {}
            models = obj.get("minecraft:geometry")
            if not valid_models(models) or set(obj) != {"format_version", "minecraft:geometry"}: return {}
            for model in models:
                ident = model["description"].pop("identifier")
                if ident in items: return {}
                items[ident] = model
            if not items: return {}
        for name, definition in items.items():
            key = name.casefold()
            if key in seen: collisions.add(key)
            seen.add(key)
            if name in scripted or not DEFINITION.fullmatch(compact(name)):
                continue
            if category[0] == "animations" and (name not in played or any(name.startswith(s) for s in dynamic)):
                continue
            rows.append((name, group, hashlib.sha256(compact(definition)).digest()))
    first, aliases = {}, {}
    for name, group, digest in rows:
        if name.casefold() in collisions: continue
        target = first.setdefault((group, digest), name)
        if name != target: aliases[name] = target
    return aliases


def compact_client(path, data, aliases):
    if not aliases or not path.endswith(".json"): return data
    if path.startswith(("animations/", "models/")):
        obj = json.loads(data)
        if path.startswith("animations/"):
            entries = obj["animations"]
            kept = {name: value for name, value in entries.items() if name not in aliases}
            obj["animations"] = kept
        else:
            entries = obj["minecraft:geometry"]
            kept = [m for m in entries if m["description"]["identifier"] not in aliases]
            obj["minecraft:geometry"] = kept
        if not kept: return None
        if len(entries) != len(kept):
            data = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()
    if b'"geometry.' not in data and b'"animation.' not in data:
        return data

    def redirect(match):
        target = aliases.get(match[1].decode())
        return compact(target) if target else match[0]
    return DEFINITION.sub(redirect, data)


def valid_models(models):
    return isinstance(models, list) and bool(models) and all(
        isinstance(m, dict) and isinstance(m.get("description"), dict) and
        isinstance(m["description"].get("identifier"), str) for m in models)


def group_models(files, max_files=32, max_bytes=524288):
    """Batch within models/blocks and models/entity. Keep collisions separate."""
    batches, seen, repeated, rows = {}, set(), set(), []
    for path, data in files:
        try:
            obj = json.loads(data)
        except ValueError:
            yield from files
            return
        if (not isinstance(obj, dict) or set(obj) != {"format_version", "minecraft:geometry"}
                or not valid_models(obj["minecraft:geometry"]) or not isinstance(obj["format_version"], str)):
            yield from files
            return
        models = obj["minecraft:geometry"]
        names = [m["description"]["identifier"].casefold() for m in models]
        for name in names:
            if name in seen: repeated.add(name)
            seen.add(name)
        rows.append((path, data, obj["format_version"], models, names))
    for path, data, version, models, names in rows:
        if not names or repeated.intersection(names):
            yield path, data
            continue
        key = (path.split("/")[1], version)
        chunks = batches.setdefault(key, [])
        if not chunks or len(chunks[-1]) >= max_files or sum(len(c[1]) for c in chunks[-1]) + len(data) > max_bytes:
            chunks.append([])
        chunks[-1].append((path, data, models))
    for (_, version), chunks in batches.items():
        for chunk in chunks:
            path, data, _ = chunk[0]
            if len(chunk) > 1:
                joined = [model for _, _, models in chunk for model in models]
                data = json.dumps({"format_version": version, "minecraft:geometry": joined}, separators=(",", ":"), ensure_ascii=False).encode()
            yield path, data


def box_uv_faces(cube):
    """A GeckoLib cube's box UV as per-face UVs, so the cube can be scaled without its texture moving."""
    u, v = cube["uv"]; w, h, d = cube["size"]
    return {"north": {"uv": [u + d, v + d], "uv_size": [w, h]}, "east": {"uv": [u, v + d], "uv_size": [d, h]},
            "south": {"uv": [u + d + w + d, v + d], "uv_size": [w, h]}, "west": {"uv": [u + d + w, v + d], "uv_size": [d, h]},
            "up": {"uv": [u + d, v], "uv_size": [w, d]}, "down": {"uv": [u + d + w, v + d], "uv_size": [w, -d]}}


def trim_planes(model):
    """Keep both sides of planar boxes. The four edge faces have zero area.
    Leave fractional UVs, mirrored cubes and inflation to the engine."""
    changed = 0
    for bone in model.get("bones", []):
        if bone.get("mirror") or bone.get("inflate"):
            continue
        for cube in bone.get("cubes", []):
            size, uv = cube.get("size"), cube.get("uv")
            if (not isinstance(size, list) or len(size) != 3 or size.count(0) != 1
                    or not isinstance(uv, list) or len(uv) != 2
                    or any(type(n) not in (int, float) or n < 0 or int(n) != n for n in size + uv)
                    or cube.get("inflate") or cube.get("mirror")):
                continue
            cube["uv"] = {face: rect for face, rect in box_uv_faces(cube).items()
                          if 0 not in rect["uv_size"]}
            changed += 1
    return changed


CONTROLLER = re.compile(rb'"(controller\.(?:animation|render)\.[\w.-]+)"')


def shared_controllers(files, read, protected):
    """Identical controllers can be shared across actors, never between slots
    of a single actor. Preserve order inside states and transitions."""
    owners, entries, seen, repeated = {}, [], set(), set()
    for path in sorted(files):
        if not path.endswith(".json"):
            continue
        kind = path.partition("/")[0]
        if kind in ("entity", "attachables"):
            for name in CONTROLLER.findall(read(path)):
                owners.setdefault(name.decode(), set()).add(path)
        elif kind in ("animation_controllers", "render_controllers"):
            try:
                obj = json.loads(read(path))
            except ValueError:
                return {}
            if (not isinstance(obj, dict) or set(obj) != {"format_version", kind}
                    or not isinstance(obj[kind], dict) or not isinstance(obj["format_version"], str)):
                return {}
            for name, value in obj[kind].items():
                key = name.casefold()
                if key in seen:
                    repeated.add(key)
                seen.add(key)
                raw = json.dumps(value, separators=(",", ":")).encode()
                if CONTROLLER.search(raw):
                    return {}
                entries.append((name, (kind, obj["format_version"], hashlib.sha256(raw).digest())))
    first, aliases = {}, {}
    for name, key in entries:
        if (name not in owners or name in protected or name.casefold() in repeated
                or not CONTROLLER.fullmatch(compact(name))):
            continue
        target = first.setdefault(key, name)
        if target != name and owners[name].isdisjoint(owners[target]):
            owners[target].update(owners[name])
            aliases[name] = target
    return aliases


def compact_resource(path, data, controllers, guards=None):
    if not path.endswith(".json"):
        return data
    kind = path.partition("/")[0]
    if controllers and kind in ("entity", "attachables"):
        return CONTROLLER.sub(lambda m: compact(controllers[m[1].decode()])
                              if m[1].decode() in controllers else m[0], data)
    if controllers and kind in ("animation_controllers", "render_controllers"):
        obj = json.loads(data)
        obj[kind] = {k: v for k, v in obj[kind].items() if k not in controllers}
        if not obj[kind]:
            return None
    elif path.startswith("models/entity/"):
        try:
            obj = json.loads(data)
        except ValueError:
            return data
        if not isinstance(obj, dict) or not valid_models(obj.get("minecraft:geometry")):
            return data
        changes = 0
        for model in obj["minecraft:geometry"]:
            if guards:
                changes += pack_rigs.merge_static(model, guards)
            changes += trim_planes(model)
        if not changes:
            return data
    else:
        return data
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()


# A composed EX pack can resolve every numbered species texture locally.
# A static texture called "foo" does not keep foo_flame1 and foo_flame2.
SPECIES_PNG = re.compile(r"textures/entity/\d{4}_[\w-]+/[\w.-]+\.png")
SLOT = re.compile(r"textures/items/cobblemon_slots/[\w-]+\.png")
MODEL_LICENSE = re.compile(r"models/entity/[^/]+/license")
API_COPY = re.compile(r"scripts/addons/[^/]+/cobblemon-api\.js")


def ex_files(bp, rp, read_bp, read_rp):
    """Removed paths, replacements and new files, relative to their own pack."""
    removed, replacements, extras = set(), {}, {}
    notices = {}
    for path in sorted(rp):
        if MODEL_LICENSE.fullmatch(path):
            notices.setdefault(read_rp(path), []).append(path)
    root_license = "models/entity/license"
    if root_license in rp:
        text = read_rp(root_license)
        paths = notices.get(text, [])
        if paths:
            removed.update(paths)
            replacements[root_license] = (text + b"\n\nThe same license also accompanied these model folders:\n" +
                                          b"".join(p.removesuffix("license").encode() + b"\n" for p in paths))

    # Only the API factory is stateless. Each add-on still calls createAddon
    # and owns its instance, settings, localization and subscriptions.
    copies = sorted(path for path in bp if API_COPY.fullmatch(path))
    api = "scripts/addons/cobblemon-api.js"
    if len(copies) > 1 and api not in bp and len({read_bp(p) for p in copies}) == 1:
        imports = {}
        for path in bp:
            if not path.endswith(".js") or path in copies:
                continue
            raw = read_bp(path)
            if not re.search(rb"""["'][^"'\n]*cobblemon-api\.js["']""", raw):
                continue
            sibling = path.rsplit("/", 1)[0] + "/cobblemon-api.js"
            if sibling not in copies or raw.count(b'"./cobblemon-api.js"') != raw.count(b"cobblemon-api.js"):
                break
            imports[path] = raw.replace(b'"./cobblemon-api.js"', b'"../cobblemon-api.js"')
        else:
            if imports:
                removed.update(copies)
                replacements.update(imports)
                extras[api] = read_bp(copies[0])
    return removed, replacements, extras


def ex_textures(files, read, names, scripted, pixels):
    """Keep dynamic script names, sidecars and non-species textures. Only
    redirect reserved display-case slots in the closed, composed pack."""
    removed, slots = set(), {}
    present = set(files)
    folded = {s.casefold() for s in names}
    dynamic = tuple(s.casefold() for s in scripted if s.startswith("textures/entity"))
    first = {}
    for path in sorted(files):
        if path[:-4] + ".texture_set.json" in present or path + ".json" in present:
            continue
        if SPECIES_PNG.fullmatch(path):
            name = path[:-4].casefold()
            if name not in folded and not name.startswith(dynamic):
                removed.add(path)
        if (pixels and path.startswith("textures/items/") and path.endswith(".png")
                and path[:-4] in names and not SLOT.fullmatch(path)):
            first.setdefault(pixels(read(path)), path[:-4])
    if first:
        for path in sorted(files):
            if (SLOT.fullmatch(path) and not any(path.startswith(s) for s in scripted if s.startswith("textures/items/cobblemon_slots"))
                    and path[:-4] + ".texture_set.json" not in present and path + ".json" not in present):
                target = first.get(pixels(read(path)))
                if target:
                    slots[path[:-4]] = target
    return removed, slots
