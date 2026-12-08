"""Finds what a build of Cobblemon alone names but no longer defines: a render controller, animation, animation
controller, geometry, texture, particle or sound a client entity, attachable or behavior entity names, an item's icon,
a block's texture or geometry, an entity's loot table, the language key an item's, block's or entity's name reads, a
JSON UI control another names by "@namespace.control" (a form's screen left in server_form's list, say). A
Bedrock server never loads the resource pack, so these fail only on a client, once per entity, and this check is how
they are found before then.

    python tools/split/refs.py [--build build/vanilla] [--single .]

The check is a difference: an id the single pack (the repository's own packs, every add-on in) defines and the build
does not. An id neither defines is Minecraft's own (controller.render.default, geometry.humanoid) and is left alone.
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BP, RP = "development_behavior_packs/cobblemon", "development_resource_packs/cobblemon"


def load(path):
    try:
        with open(path, encoding="utf-8-sig") as file:
            text = file.read()
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return json.loads(re.sub(r"^\s*//.*$", "", text, flags=re.M))
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None


def walk(root, sub, suffix=".json"):
    base = os.path.join(root, sub)
    for folder, _, files in os.walk(base):
        for name in files:
            if name.endswith(suffix):
                yield os.path.join(folder, name)


def definitions(root):
    """{kind: set of ids} a pair of packs defines."""
    d = {k: set() for k in ("render_controller", "animation", "geometry", "texture", "particle", "sound", "item_icon",
                            "terrain", "loot_table", "bp_animation", "ui")}
    rp, bp = os.path.join(root, RP), os.path.join(root, BP)
    for path in walk(rp, "render_controllers"):
        d["render_controller"] |= set((load(path) or {}).get("render_controllers", {}))
    for sub in ("animations", "animation_controllers"):
        for path in walk(rp, sub):
            data = load(path) or {}
            d["animation"] |= set(data.get("animations", {})) | set(data.get("animation_controllers", {}))
        for path in walk(bp, sub):
            data = load(path) or {}
            d["bp_animation"] |= set(data.get("animations", {})) | set(data.get("animation_controllers", {}))
    for path in walk(rp, "models"):
        data = load(path) or {}
        for g in data.get("minecraft:geometry", []) if isinstance(data.get("minecraft:geometry"), list) else []:
            d["geometry"].add(g.get("description", {}).get("identifier"))
        for key in data:
            if key.startswith("geometry."):
                d["geometry"].add(key.split(":")[0])
    for folder, _, files in os.walk(os.path.join(rp, "textures")):
        for name in files:
            if name.endswith((".png", ".tga", ".jpg")):
                d["texture"].add(os.path.relpath(os.path.join(folder, name), rp).replace(os.sep, "/").rsplit(".", 1)[0])
    for path in walk(rp, "particles"):
        d["particle"].add(((load(path) or {}).get("particle_effect") or {}).get("description", {}).get("identifier"))
    sounds = load(os.path.join(rp, "sounds", "sound_definitions.json")) or {}
    d["sound"] = set(sounds.get("sound_definitions", sounds))
    d["item_icon"] = set((load(os.path.join(rp, "textures", "item_texture.json")) or {}).get("texture_data", {}))
    d["terrain"] = set((load(os.path.join(rp, "textures", "terrain_texture.json")) or {}).get("texture_data", {}))
    for path in walk(bp, "loot_tables"):
        d["loot_table"].add(os.path.relpath(path, bp).replace(os.sep, "/"))
    for path in walk(rp, "ui"):
        data = load(path) or {}
        ns = data.get("namespace")
        d["ui"] |= {f"{ns}.{key.split('@')[0]}" for key in data if key != "namespace"} if ns else set()
    d["lang"] = set()
    lang = os.path.join(rp, "texts", "en_US.lang")
    if os.path.exists(lang):
        with open(lang, encoding="utf-8-sig", errors="replace") as file:
            d["lang"] = {line.split("=", 1)[0].strip() for line in file if "=" in line and not line.startswith("#")}
    return d


def references(root):
    """[(file, kind, id)] the build's packs name."""
    out = []
    rp, bp = os.path.join(root, RP), os.path.join(root, BP)
    for sub, key in (("entity", "minecraft:client_entity"), ("attachables", "minecraft:attachable")):
        for path in walk(rp, sub):
            desc = ((load(path) or {}).get(key) or {}).get("description", {})
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            for rc in desc.get("render_controllers", []):
                out.append((rel, "render_controller", rc if isinstance(rc, str) else next(iter(rc))))
            out += [(rel, "animation", a) for a in desc.get("animations", {}).values()]
            out += [(rel, "geometry", g) for g in desc.get("geometry", {}).values()]
            out += [(rel, "texture", t) for t in desc.get("textures", {}).values()]
            out += [(rel, "particle", p) for p in desc.get("particle_effects", {}).values()]
            out += [(rel, "sound", s.get("effect") if isinstance(s, dict) else s) for s in desc.get("sound_effects", {}).values()]
    for path in walk(bp, "entities"):
        data = (load(path) or {}).get("minecraft:entity") or {}
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        out += [(rel, "bp_animation", a) for a in (data.get("description") or {}).get("animations", {}).values()]
        for loot in re.findall(r'"table"\s*:\s*"([^"]+)"', json.dumps(data)):
            out.append((rel, "loot_table", loot))
        ident = (data.get("description") or {}).get("identifier")
        if ident:
            out += [(rel, "lang", f"entity.{ident}.name"), (rel, "lang", f"item.spawn_egg.entity.{ident}.name")]
    for path in walk(bp, "items"):
        item = (load(path) or {}).get("minecraft:item") or {}
        comps = item.get("components", {})
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        icon = comps.get("minecraft:icon")
        icon = icon if isinstance(icon, str) else (icon or {}).get("texture") or ((icon or {}).get("textures") or {}).get("default")
        if icon:
            out.append((rel, "item_icon", icon))
        name = (comps.get("minecraft:display_name") or {}).get("value")
        ident = (item.get("description") or {}).get("identifier")
        out.append((rel, "lang", name or f"item.{ident}.name"))
    for path in walk(bp, "blocks"):
        data = load(path) or {}
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        text = json.dumps(data)
        for tex in re.findall(r'"texture"\s*:\s*"([^"]+)"', text):
            out.append((rel, "terrain", tex))
        for geo in re.findall(r'"(?:identifier|minecraft:geometry)"\s*:\s*"(geometry\.[^"]+)"', text):
            out.append((rel, "geometry", geo))
        ident = ((data.get("minecraft:block") or {}).get("description") or {}).get("identifier")
        if ident:
            out.append((rel, "lang", f"tile.{ident}.name"))
    for path in walk(rp, "ui"):
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        out += [(rel, "ui", ref) for ref in re.findall(r'@([A-Za-z0-9_]+\.[A-Za-z0-9_]+)', json.dumps(load(path) or {}))]
    return out


def dangling(build, single):
    have, full = definitions(build), definitions(single)
    return [(f, k, i) for f, k, i in references(build) if i and i not in have[k] and i in full[k]]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--build", default=os.path.join(ROOT, "build", "vanilla"))
    ap.add_argument("--single", default=ROOT)
    a = ap.parse_args()
    found = dangling(os.path.abspath(a.build), os.path.abspath(a.single))
    by_id = {}
    for f, k, i in found:
        by_id.setdefault((k, i), []).append(f)
    for (k, i), files in sorted(by_id.items()):
        print(f"  {k} {i}: named by {len(files)} file(s), e.g. {files[0]}")
    print(f"{len(by_id)} id(s) named and not defined, in {len(found)} reference(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
