"""Compact EX's client rigs only after resolving users across the composed pack."""
from dataclasses import dataclass, field
import json
import re


SPECIES = re.compile(r"entity/\d{4}_[\w-]+\.entity\.json")
RESERVED = {"body", "body_", "head", "root", "leftitem", "rightitem", "hatitem", "faceitem"}

CLIP = re.compile(rb"animation\.[\w.-]+")
TABLE = re.compile(rb"^export const (FX_ANIMS|FX_PRIMARY|CONTENT) = (\{.*\});\r?$", re.M)


def script_clips(data, by_actor, shared):
    """Resolve only generated move tables indexed by entity type. Anything
    else might be played on any actor, including by an optional add-on."""
    def collect(match):
        try:
            obj = json.loads(match[2])
            tables = obj["tables"] if match[1] == b"CONTENT" else {match[1].decode(): obj}
            for name in ("FX_ANIMS", "FX_PRIMARY"):
                for actor, entries in tables.pop(name, {}).items():
                    clips = CLIP.findall(json.dumps(entries).encode())
                    by_actor.setdefault(actor, set()).update(c.decode() for c in clips)
            return json.dumps(obj).encode() if match[1] == b"CONTENT" else b""
        except (KeyError, ValueError, TypeError, AttributeError):
            return match[0]
    shared.update(c.decode() for c in CLIP.findall(TABLE.sub(collect, data)))


@dataclass
class RigGuard:
    protected: set = field(default_factory=set)
    selective: set = field(default_factory=set)


def rig_guards(paths, read, aliases, scripted, by_actor):
    """Map eligible geometry IDs to all joints needed by every form using them.
    A scripted clip may be played outside the actor's animation table.
    """
    animations, controllers, actors = {}, {}, []
    try:
        for path in paths:
            if not path.endswith(".json") or not path.startswith((
                    "animations/", "render_controllers/", "animation_controllers/", "entity/", "attachables/")):
                continue
            data = read(path)
            if re.search(rb"(?:q|query)\.\w*bone\w*\s*\(", data, re.I):
                return {}
            obj = json.loads(data)
            if path.startswith("animations/"):
                for name, clip in obj["animations"].items():
                    animations.setdefault(name, set()).update(k.casefold() for k in clip.get("bones", {}))
            elif path.startswith("render_controllers/"):
                for name, controller in obj["render_controllers"].items():
                    if name in controllers:
                        return {}
                    controllers[name] = {key.casefold() for field in ("part_visibility", "materials")
                                         for row in controller.get(field, []) for key in row if key != "*"}
            elif path.startswith(("entity/", "attachables/")):
                kind = "minecraft:client_entity" if path.startswith("entity/") else "minecraft:attachable"
                actors.append((path, obj[kind]["description"]))

        common = RESERVED.copy()
        for name in scripted:
            if name in animations:
                common.update(animations[name])
            elif name.endswith("."):
                for ident, keys in animations.items():
                    if ident.startswith(name):
                        common.update(keys)
        guards, skip = {}, set()
        for path, actor in actors:
            ids = {aliases.get(i, i) for i in actor.get("geometry", {}).values()}
            if not SPECIES.fullmatch(path):
                skip.update(ids)
                continue
            required = set()
            clips = set(actor.get("animations", {}).values())
            clips.update(by_actor.get(actor["identifier"], ()))
            for clip in clips:
                if clip.startswith("controller.animation."):
                    continue
                if clip not in animations:
                    skip.update(ids)
                required.update(animations.get(clip, ()))
            selective = set()
            for slot in actor.get("render_controllers", []):
                for name in ([slot] if isinstance(slot, str) else slot.keys()):
                    if name not in controllers or any("*" in k for k in controllers[name]):
                        skip.update(ids)
                    selective.update(controllers.get(name, ()))
            for ident in ids:
                guard = guards.setdefault(ident, RigGuard())
                guard.protected.update(required, common, selective)
                guard.selective.update(selective)
        return {i: guard for i, guard in guards.items() if i not in skip}
    except (ValueError, KeyError, TypeError, AttributeError):
        # Unrecognized client data is not a reason to risk dropping a joint.
        return {}


def merge_static(model, guards):
    """Splice out identity transforms. Bedrock cube origins, cube pivots and
    child pivots are in model coordinates. Never move a locator or a binding.
    """
    guard = guards.get(model["description"]["identifier"])
    bones = model.get("bones", [])
    if guard is None or not bones:
        return 0
    by_name = {b["name"]: b for b in bones}
    if len({k.casefold() for k in by_name}) != len(bones):
        return 0
    remove = set()
    for name, bone in by_name.items():
        parent = by_name.get(bone.get("parent"))
        if (not parent or name.casefold() in guard.protected or name.casefold().startswith("locator_")
                or set(bone) - {"name", "parent", "pivot", "cubes"}
                or parent.keys() & {"mirror", "inflate", "binding", "reset", "neverRender"}):
            continue
        remove.add(name)
    if not remove:
        return 0
    parents = {}
    for name, bone in by_name.items():
        parent = bone.get("parent")
        visited = {name}
        while parent in remove:
            if parent in visited:
                return 0
            visited.add(parent)
            parent = by_name[parent]["parent"]
        if parent == name:
            return 0
        # Unmasked child cubes would inherit the parent's visibility/material.
        if name in remove and bone.get("cubes") and parent.casefold() in guard.selective:
            return 0
        parents[name] = parent
    for name, parent in parents.items():
        if name in remove:
            if by_name[name].get("cubes"):
                by_name[parent].setdefault("cubes", []).extend(by_name[name]["cubes"])
        elif parent:
            by_name[name]["parent"] = parent
    model["bones"] = [b for name, b in by_name.items() if name not in remove]
    return len(remove)
