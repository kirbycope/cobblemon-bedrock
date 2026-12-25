"""Cuts an extracted add-on's packs from a traced port run (docs/split_ex.md, "Cutting an add-on's pack"): what the run
with the add-on writes that a Vanilla run of the same port.py does not.

    python tools/split/cut_addon.py --part mega_showdown --run C:\\GitHub\\cobblemon-trace --vanilla C:\\GitHub\\cobblemon-vanilla-run

Into development_*_packs/<part>, at the same paths:
- every file only the run has, and every file of Cobblemon's the run changes (a species the add-on remodels, a slot's
  icon): the add-on's resource pack is above Cobblemon's, so its copy is the one the game uses, and the same for a
  behavior pack's entity;
- of the shared lists Bedrock merges across packs by key (compose_ex.SHARED, the .lang files), only the keys the run
  adds or changes;
- of a definition file of Cobblemon's that holds many species' definitions (animations/look.animation.json, the
  evolution animations), only the definitions the run adds or changes, at <dir>/<part>/<the rest of its path>: a file at the same path
  would replace Cobblemon's whole, and a definition is found by its name whichever file holds it;
- of the scripts, the modules only the run has (the add-on's generated data); what the run changes in Cobblemon's
  generated modules goes to scripts/content.js instead (content_diff.mjs), which the add-on hands content.register.
The pack's manifest, scripts/main.js and the add-on's other hand-written scripts are left as they are; everything else
the cut wrote last time and does not write now is removed (listed in build/cut/<part>_<pack>.json, kept for that).
"""
import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from compose_ex import is_shared  # noqa: E402
from cut_diff import same, files  # noqa: E402
import refs  # noqa: E402

PACKS = {"behavior": "development_behavior_packs", "resource": "development_resource_packs"}
SKIP = {"manifest.json", "models/entity/layered.txt"}   # layered.txt is port.py's own record of what it has done
DEFINITIONS = ("animations", "animation_controllers", "render_controllers")
SPECIES_FILE = re.compile(r"^\d{4}_")


def definitions_delta(van, run):
    """A definition file's added and changed definitions, or None when the run changes all of it (a placeholder the add-on
    replaces whole) or none of it."""
    a, b = refs.load(van), refs.load(run)
    key = next((k for k in b if isinstance(b[k], dict)), None)
    if key is None or not isinstance(a.get(key), dict): return None
    mine = {name: d for name, d in b[key].items() if a[key].get(name) != d}
    if not mine or len(mine) == len(b[key]) and not set(a[key]) - set(b[key]): return None
    return json.dumps({**{k: v for k, v in b.items() if k != key}, key: mine}, indent=4) + "\n"


def json_delta(a, b):
    """What b adds to or changes in a, by key, for a shared list: objects by key, lists by the items a lacks."""
    if isinstance(a, dict) and isinstance(b, dict):
        out = {}
        for key, value in b.items():
            if key not in a: out[key] = value
            elif a[key] != value:
                if isinstance(value, (dict, list)) and isinstance(a[key], type(value)):
                    d = json_delta(a[key], value)
                    if d not in ({}, []): out[key] = d
                else: out[key] = value
        return out
    if isinstance(a, list) and isinstance(b, list):
        return [item for item in b if item not in a]
    return b


def ui_delta(van, run):
    """A JSON UI file of Cobblemon's the run changes (ui/server_form.json, where the Mixer's screen joins the forms), as the
    add-on's own copy of it: Bedrock merges a UI file across packs element by element, so a copy at the same path would put
    back every element it carries. Only the elements the run adds go in, and an element whose controls only gained some
    is given them by modifications (insert_back), as Cobblemon's own copy gives the game's long_form its bindings. Raises
    when an element of Cobblemon's changes any other way, which needs an extension point in the core first."""
    a, b = refs.load(van), refs.load(run)
    out = {"namespace": b["namespace"]} if "namespace" in b else {}
    for name, el in b.items():
        if name == "namespace" or a.get(name) == el: continue
        if name not in a: out[name] = el; continue
        old = a[name]
        if isinstance(old, dict) and isinstance(el, dict) and {k: v for k, v in old.items() if k != "controls"} == {k: v for k, v in el.items() if k != "controls"}:
            before, after = old.get("controls", []), el.get("controls", [])
            if [c for c in after if c in before] == before:
                out[name] = {"modifications": [{"array_name": "controls", "operation": "insert_back", "value": [c for c in after if c not in before]}]}
                continue
        raise SystemExit(f"{name}: an element of Cobblemon's the run changes, which a pack's copy cannot carry")
    return json.dumps(out, indent=4) + "\n" if len(out) > ("namespace" in out) else None


def shared_delta(van, run, rel):
    """The run's share of one shared list, as text, or None when it adds nothing."""
    if rel.endswith(".lang"):
        with open(van, encoding="utf-8-sig") as f: known = dict(l.split("=", 1) for l in f.read().splitlines() if "=" in l and not l.startswith("#"))
        with open(run, encoding="utf-8-sig") as f: lines = [l for l in f.read().splitlines() if "=" in l and not l.startswith("#")]
        mine = [l for l in lines if known.get(l.split("=", 1)[0]) != l.split("=", 1)[1]]
        return "\n".join(mine) + "\n" if mine else None
    a, b = refs.load(van), refs.load(run)
    delta = json_delta(a, b)
    if not delta: return None
    # the file's own header (format_version, resource_pack_name, texture_name...) comes with it, as each pack's copy needs it
    if isinstance(b, dict):
        delta = {**{k: v for k, v in b.items() if not isinstance(v, (dict, list))}, **delta}
    return json.dumps(delta, indent=4) + "\n"


def own_text(run, out, written):
    """The lines the run wrote into the add-on's own language files (its scripts' messages, create_languages), put after
    what the cut found in Cobblemon's: the cut compares only Cobblemon's packs, and until 24 Dec 2026 it left these out, so
    a Mega Evolution's or Dynamax's line showed as its key."""
    count = 0
    for path in sorted(glob.glob(os.path.join(run, "texts", "*.lang"))):
        rel = f"texts/{os.path.basename(path)}"
        target = os.path.join(out, rel)
        lines = []
        if rel in written:
            with open(target, encoding="utf-8-sig") as f: lines = f.read().splitlines()
        known = {l.split("=", 1)[0] for l in lines}
        with open(path, encoding="utf-8-sig") as f: mine = [l for l in f.read().splitlines() if "=" in l and not l.startswith("#") and l.split("=", 1)[0] not in known]
        if not mine: continue
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8", newline="\n") as f: f.write("\n".join(lines + mine) + "\n")
        count = max(count, len(mine))
        if rel not in written: written.append(rel)
    return count


def quiet_core_geometries(van, out, written):
    """Bedrock merges an add-on's client entity with the core's of the same identifier: the geometry map is the core's
    keys and then the add-on's, and the locators of every geometry in it are merged, each name placed once. A geometry
    the core lists and the add-on's entity does not (Alolan Marowak's old model, MissingMons' Lycanroc Midday) is
    never drawn under the add-on, but its locators still clash with the add-on's own models and log an error each on
    every launch. So the add-on ships a copy of each such geometry with no locators; and since the client can still
    resolve such an id to the core's own copy (Lycanroc Midday did, in December 2026), any locator the core's copy
    places is placed the same way in the add-on's own models, which is where Bedrock would have put it anyway."""
    def index(root):
        found = {}
        for path in glob.glob(os.path.join(root, "models", "**", "*.json"), recursive=True):
            try: data = json.load(open(path, encoding="utf-8"))
            except ValueError: continue
            for geo in data.get("minecraft:geometry", []):
                found[geo["description"]["identifier"]] = os.path.relpath(path, root).replace(os.sep, "/")
        return found
    ours, core = index(out), index(van)
    def geometries(path):
        return json.load(open(path, encoding="utf-8"))["minecraft:client_entity"]["description"].get("geometry", {})
    def load_geo(root, rel, gid):
        data = json.load(open(os.path.join(root, rel), encoding="utf-8"))
        return next((g for g in data.get("minecraft:geometry", []) if g["description"]["identifier"] == gid), {})
    quiet, align = {}, {}
    for rel in written:
        if not rel.startswith("entity/") or not os.path.exists(os.path.join(van, rel)): continue
        listed = set(geometries(os.path.join(out, rel)).values())
        placed = {}
        for gid in geometries(os.path.join(van, rel)).values():
            if gid in listed: continue
            source = ours.get(gid) or core.get(gid)
            if source: quiet.setdefault(source, set()).add(gid)
            if gid in core:
                for bone in load_geo(van, core[gid], gid).get("bones", []):
                    for name, at in (bone.get("locators") or {}).items(): placed.setdefault(name, at)
        for gid in listed:
            if gid in ours and placed: align.setdefault(ours[gid], {}).setdefault(gid, {}).update(placed)
    for rel, by_id in sorted(align.items()):
        path = os.path.join(out, rel)
        data = json.load(open(path, encoding="utf-8")); changed = False
        for geo in data.get("minecraft:geometry", []):
            placed = by_id.get(geo["description"]["identifier"], {})
            for bone in geo.get("bones", []):
                for name in [n for n in (bone.get("locators") or {}) if n in placed and bone["locators"][n] != placed[n]]:
                    bone["locators"][name] = placed[name]; changed = True
        if changed:
            with open(path, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(data, indent="\t"))
    for rel, ids in sorted(quiet.items()):
        source = os.path.join(out if rel in written else van, rel)
        data = json.load(open(source, encoding="utf-8")); changed = False
        for geo in data.get("minecraft:geometry", []):
            if geo["description"]["identifier"] not in ids: continue
            for bone in geo.get("bones", []):
                if bone.pop("locators", None) is not None: changed = True
        if not changed: continue
        target = os.path.join(out, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(data, indent="\t"))
        if rel not in written: written.append(rel)


FACE = re.compile(r"^textures/ui/cobblemon/icons/f[0-9a-z]{4}\.png$")


def dropped_faces(run, out, rf, vf):
    """A party face Cobblemon has that the run dropped (the add-on remodels the species and its face fills too little of
    the picture: MissingMons' Duraludon) cannot be taken out of the core's list, so the add-on's pack puts the run's
    full-body portrait under the face's name, and the slot shows the add-on's model whole."""
    out_faces = []
    for rel in sorted(vf):
        if not FACE.match(rel) or rel in rf: continue
        portrait = rel[:-9] + "i" + rel[-8:]
        if portrait not in rf: continue
        target = os.path.join(out, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(os.path.join(run, portrait), target)
        out_faces.append(rel)
    return out_faces


def keep_spawn_events(van, run):
    """A Pokemon entity the run changes, with the empty cobblemon:spawn_mult_<n> events Cobblemon's own copy has and the
    run's lacks put back: Cobblemon's spawn rules fire them, and the add-on's copy stands in for Cobblemon's. A species can
    lose them in the run only because the add-on's spawns shift a biome's weights (Mega Showdown's Oricorio in the flower
    biomes, Cutiefly and Ribombee). None when that leaves it the same as Cobblemon's, False when nothing was put back."""
    with open(van, encoding="utf-8") as f: v = json.load(f)
    with open(run, encoding="utf-8") as f: text = f.read()
    r = json.loads(text)
    ve, re_ = v.get("minecraft:entity", {}).get("events", {}), r.get("minecraft:entity", {}).get("events")
    missing = {k: val for k, val in ve.items() if k.startswith("cobblemon:spawn_mult_") and val == {} and re_ is not None and k not in re_}
    if not missing: return False
    re_.update(missing)
    if r == v: return None
    second = text.split("\n")[1] if "\n" in text else ""
    return json.dumps(r, indent=len(second) - len(second.lstrip()) or None)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--part", required=True)
    ap.add_argument("--run", required=True, help="the traced run's tree (PORT_PARTS=<part>)")
    ap.add_argument("--vanilla", required=True, help="a Vanilla run's tree of the same port.py")
    ap.add_argument("--keep-scripts", default="", help="the add-on's hand-written scripts, besides main.js, kept as they are (comma list)")
    ap.add_argument("--skip", default="", help="path prefixes the run changes that stay out of the add-on (comma list): Fight or Flight's "
                    "health curve in every entity is Cobblemon EX's alone, so its cut passes entities/")
    a = ap.parse_args()
    changed_modules, skip = [], [x for x in a.skip.split(",") if x]
    for kind, base in PACKS.items():
        run, van = os.path.join(a.run, base, "cobblemon"), os.path.join(a.vanilla, base, "cobblemon")
        out = os.path.join(ROOT, base, a.part)
        record = os.path.join(ROOT, "build", "cut", f"{a.part}_{kind}.json")
        os.makedirs(os.path.dirname(record), exist_ok=True)
        before = json.load(open(record, encoding="utf-8")) if os.path.exists(record) else []
        rf, vf = files(run), files(van)
        written, counts = [], {"new": 0, "changed": 0, "shared": 0}
        for rel in sorted(rf):
            if rel in SKIP or any(rel.startswith(x) for x in skip): continue
            src = os.path.join(run, rel)
            if kind == "behavior" and rel.startswith("scripts/"):
                if rel not in vf: pass   # the add-on's own generated module
                elif not same(src, os.path.join(van, rel)): changed_modules.append(rel[len("scripts/"):]); continue
                else: continue
            if rel in vf and same(src, os.path.join(van, rel)): continue
            if kind == "behavior" and rel in vf and rel.startswith("entities/"):
                text = keep_spawn_events(os.path.join(van, rel), src)
                if text is None: continue   # it differed only by spawn events Cobblemon's own copy keeps
                if text is not False:
                    target = os.path.join(out, rel)
                    os.makedirs(os.path.dirname(target), exist_ok=True)
                    with open(target, "w", encoding="utf-8", newline="\n") as f: f.write(text)
                    counts["changed"] += 1
                    written.append(rel)
                    continue
            target = os.path.join(out, rel)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            top, name = rel.split("/")[0], os.path.basename(rel)
            if rel in vf and top in DEFINITIONS and not SPECIES_FILE.match(name):
                text = definitions_delta(os.path.join(van, rel), src)
                if text is not None:
                    rel = f"{top}/{a.part}/{rel[len(top) + 1:]}"   # the species folder stays: 62 poses.animation.json once shared one path
                    target = os.path.join(out, rel)
                    os.makedirs(os.path.dirname(target), exist_ok=True)
                    with open(target, "w", encoding="utf-8", newline="\n") as f: f.write(text)
                    counts["shared"] += 1
                    written.append(rel)
                    continue
            if rel in vf and kind == "resource" and top == "ui" and rel != "ui/_ui_defs.json":
                text = ui_delta(os.path.join(van, rel), src)
                if text is None: continue
                with open(target, "w", encoding="utf-8", newline="\n") as f: f.write(text)
                counts["shared"] += 1
            elif rel in vf and is_shared(rel):
                text = shared_delta(os.path.join(van, rel), src, rel)
                if text is None: continue
                with open(target, "w", encoding="utf-8", newline="\n") as f: f.write(text)
                counts["shared"] += 1
            else:
                shutil.copyfile(src, target)
                counts["new" if rel not in vf else "changed"] += 1
            written.append(rel)
        if kind == "resource":
            quiet_core_geometries(van, out, written)
            faces = dropped_faces(run, out, rf, vf)
            written += faces; counts["changed"] += len(faces)
            print(f"{a.part}: {own_text(os.path.join(a.run, base, a.part), out, written)} lines of its own scripts' text")
        gone = [rel for rel in dict.fromkeys(before) if rel not in written and os.path.exists(os.path.join(out, rel))]
        for rel in gone: os.remove(os.path.join(out, rel))
        with open(record, "w", encoding="utf-8", newline="\n") as f: json.dump(written, f, indent=0)
        print(f"{base}/{a.part}: {counts['new']} new, {counts['changed']} of Cobblemon's changed, {counts['shared']} shared lists, {len(gone)} removed")
    if changed_modules:
        target = os.path.join(ROOT, PACKS["behavior"], a.part, "scripts", "content.js")
        subprocess.run(["node", os.path.join(HERE, "content_diff.mjs"), "--run", a.run, "--vanilla", a.vanilla,
                        "--modules", ",".join(changed_modules), "--out", target], check=True)


if __name__ == "__main__":
    main()
