"""Every add-on item's icon in that add-on's content.register tables (ITEM_ICONS in scripts/content.js), so the screens
that draw the player's inventory (the campfire pot, CobbleCuisine's Mixer) show it instead of a '?'.

A traced run carries the icons into content.js by itself (port.py writes pot.js's ITEM_ICONS again once every item
exists, and content_diff.mjs cuts them); this fills them in from each add-on's own packs without a run, and --check
says which add-on items have none.

    python tools/split/addon_icons.py            # write them
    python tools/split/addon_icons.py --check    # report only, non-zero if any item lacks one
"""
import argparse, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BP, RP = os.path.join(ROOT, "development_behavior_packs"), os.path.join(ROOT, "development_resource_packs")
HEADER = ("// Written by tools/split/content_diff.mjs from a traced run: what this add-on adds to the core's tables, lists and\n"
          "// Pokedex, which main.js hands the core through content.register\n")


def load(path):
    with open(path, encoding="utf-8") as f: return json.loads(re.sub(r"^\s*//.*$", "", f.read(), flags=re.M))


def first(entry):
    tex = (entry or {}).get("textures")
    tex = tex[0] if isinstance(tex, list) else tex
    return tex.get("path") if isinstance(tex, dict) else tex


def textures(pack):
    path = os.path.join(pack, "textures", "item_texture.json")
    return load(path)["texture_data"] if os.path.exists(path) else {}


def resource_pack(bp):
    """The add-on's resource pack: the one whose header its behavior pack depends on, else the folder of the same name."""
    deps = {d.get("uuid") for d in load(os.path.join(bp, "manifest.json")).get("dependencies", [])}
    for rp in glob.glob(os.path.join(RP, "*")):
        m = os.path.join(rp, "manifest.json")
        if os.path.exists(m) and load(m)["header"]["uuid"] in deps: return rp
    same = os.path.join(RP, os.path.basename(bp))
    return same if os.path.isdir(same) else None


def core_icons():
    text = open(os.path.join(BP, "cobblemon", "scripts", "pot.js"), encoding="utf-8").read()
    return json.loads(re.search(r"export const ITEM_ICONS = (\{.*?\});\r?\n", text, re.S).group(1))


def read_content(path):
    if not os.path.exists(path): return None, {}
    text = open(path, encoding="utf-8").read()
    at = text.index("export const CONTENT = ")
    return text[:at], json.loads(text[at + len("export const CONTENT = "):].rstrip().rstrip(";"))


def icons_of(bp, core):
    rp = resource_pack(bp)
    own, base = textures(rp) if rp else {}, textures(os.path.join(RP, "cobblemon"))
    found, missing = {}, []
    for path in sorted(glob.glob(os.path.join(bp, "items", "**", "*.json"), recursive=True)):
        item = load(path)["minecraft:item"]
        ident = item["description"]["identifier"]
        if ident in core: continue
        icon = item.get("components", {}).get("minecraft:icon")
        key = icon if isinstance(icon, str) else (icon or {}).get("texture") or (icon or {}).get("textures", {}).get("default")
        tex = first(own.get(key)) or first(base.get(key))
        if tex and tex.startswith("textures/"): tex = tex[len("textures/"):]
        if tex: found[ident] = tex
        else: missing.append(ident)
    return found, missing


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    core, bad = core_icons(), 0
    for bp in sorted(glob.glob(os.path.join(BP, "*"))):
        name = os.path.basename(bp)
        if name == "cobblemon" or not os.path.isdir(os.path.join(bp, "items")): continue
        found, missing = icons_of(bp, core)
        if not found and not missing: continue
        path = os.path.join(bp, "scripts", "content.js")
        head, content = read_content(path)
        have = content.get("tables", {}).get("ITEM_ICONS", {})
        lacking = [i for i in found if have.get(i) != found[i]]
        print(f"{name}: {len(found)} icon(s), {len(lacking)} not registered, {len(missing)} with no texture"
              + (f" ({', '.join(missing[:3])})" if missing else ""))
        bad += len(lacking)
        if a.check or not lacking: continue
        content.setdefault("tables", {}).setdefault("ITEM_ICONS", {}).update(found)
        content.setdefault("lists", {})
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write((head or HEADER) + "export const CONTENT = " + json.dumps(content, ensure_ascii=False, separators=(",", ":")) + ";\n")
    if a.check and bad: sys.exit(1)


if __name__ == "__main__":
    main()
