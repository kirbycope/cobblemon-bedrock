"""Composes Cobblemon EX: Cobblemon and every add-on in one pair of packs, on today's UUIDs (docs/split_ex.md).

    python tools/split/compose_ex.py [--out build/ex]                  from Cobblemon Vanilla, the add-ons and src/ex_overlay
    python tools/split/compose_ex.py --legacy <dir> [--out build/ex]   from a run of port.py with every part

Every add-on is extracted, so EX is the committed Vanilla packs (the files git tracks, as the release has them), every
add-on's packs, and src/ex_overlay/: what a run of port.py with every part has that those packs together cannot give,
since two add-ons change the same file (Mega Showdown's and MissingMons' Ogerpon) or a step is EX's alone (Fight or
Flight's health curve on every Pokemon). tools/split/ex_overlay.py writes the overlay from such a run, which is the
legacy run:
    git worktree add --detach ../cobblemon-ex-run HEAD   then, in it,   PORT_PARTS=all python port.py
With --legacy, EX is composed from that run instead, as it was while add-ons were still being extracted; this prints
how far behind it is.

The sources, merged in this order:
- the base: the committed Vanilla packs, or with --legacy the run's development_*_packs/cobblemon;
- src/static/ and src/scripts/, when they exist: what EX needs that the committed Vanilla packs lack and no step of
  port.py makes, and the scripts unstripped;
- every add-on parts.json marks "extracted", from development_*_packs/<id>, its scripts under scripts/addons/<id>/;
- src/ex_overlay/, without --legacy, over everything else.

A file at a path only one source has is copied. The same path in two sources must hold the same bytes, except the
shared lists (SHARED), which merge by key, the same key with another value being an error; an add-on's file at a path
Vanilla also has, where the add-on's stands, as a pack above Vanilla's would; a path the overlay has, which two
add-ons may both change (the later one's copy is laid, and the overlay's whole file or patch goes over it); and with --legacy, a cut add-on's file (parts.json "cut": its packs were cut from a traced run
of port.py) at a path the run also has, where the run's copy stands, since it merges every add-on. The manifests get the
"ex" entry of parts.json: today's UUIDs, the name Cobblemon EX and its version, the patch raised by one more on every
compose (build/ex_build.txt) so the client never keeps an older compose it cached. The entry becomes scripts/ex.js, which
imports main.js and then each extracted add-on's entry. It fails on a conflict, and when refs.py finds something the
legacy run defines that EX lacks.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import parts  # noqa: E402
import refs  # noqa: E402

PACKS = {"behavior": "development_behavior_packs/cobblemon", "resource": "development_resource_packs/cobblemon"}
SHARED = {  # pack-relative paths Bedrock merges across packs by key, so EX merges them the same way
    "blocks.json", "sounds.json", "sounds/sound_definitions.json", "textures/item_texture.json",
    "textures/terrain_texture.json", "textures/flipbook_textures.json", "ui/_ui_defs.json",
    "texts/languages.json", "item_catalog/crafting_item_catalog.json",
}
LIST_KEYS = ("flipbook_texture", "category", "name")   # what names an object in a shared list, first found wins


CUT = set()   # the extracted add-ons whose packs were cut from a traced run (parts.json "cut"): compose() fills it
VANILLA = "Cobblemon Vanilla"   # the base's name in owners, when it is the committed packs
OVERLAID = set()   # pack-relative paths (with the pack folder) src/ex_overlay has: compose() fills it
OVERLAY = os.path.join(ROOT, "src", "ex_overlay")
PATCHES = "patches.json"   # in OVERLAY: {path with the pack folder: {"json": [op, ...]} or {"lang": {key: text}, "drop": [key]}}
# the one script in OVERLAY: the run's spawn multipliers, which go with the run's spawn rules (two add-ons' own tables
# each fit only their own pack's rules), marked PINNED as they are laid
PINNED_TABLE = "development_behavior_packs/cobblemon/scripts/spawn_multipliers.js"


def apply_patch(data, ops):
    """A JSON patch of src/ex_overlay/patches.json: each op is [path, value] to set or [path] to delete, a path being
    the object keys down to the value (lists are replaced whole). Returns the patched data."""
    for op in ops:
        path = op[0]
        if not path:
            data = op[1]
            continue
        node = data
        for key in path[:-1]:
            node = node.setdefault(key, {})
        if len(op) == 2:
            node[path[-1]] = op[1]
        else:
            node.pop(path[-1], None)
    return data


def apply_lang(text, patch):
    """A .lang patch: every line of a key in patch["lang"] takes its text, keys in patch["drop"] go, new keys are added."""
    sets, drop = patch.get("lang", {}), set(patch.get("drop", []))
    lines, seen = [], set()
    for line in text.splitlines():
        key = line.split("=", 1)[0] if "=" in line and not line.lstrip().startswith("#") else None
        if key in drop:
            continue
        if key in sets:
            line = f"{key}={sets[key]}"
            seen.add(key)
        lines.append(line)
    lines += [f"{key}={value}" for key, value in sets.items() if key not in seen]
    return "\n".join(lines) + "\n"
CLASHES = []   # with lenient compose(), the paths two add-ons both change, the later one's copy laid: ex_overlay.py reads it
LENIENT = [False]


class Conflict(Exception):
    pass


def _list_key(item):
    if isinstance(item, dict):
        for key in LIST_KEYS:
            if isinstance(item.get(key), str):
                return (key, item[key])
        group = item.get("group")
        if isinstance(group, dict) and isinstance(group.get("name"), str):
            return ("group", group["name"])
    return ("value", json.dumps(item, sort_keys=True))


def merge_json(a, b, where="", header=False):
    """b laid over a: objects merge by key, lists by what names each item (LIST_KEYS, else the whole value), and
    anything else must be equal. With header, a's own top-level values that are not objects or lists (a file's
    resource_pack_name, texture_name, padding, format_version: what describes the file, not its entries) stand."""
    if isinstance(a, dict) and isinstance(b, dict):
        out = dict(a)
        for key, value in b.items():
            if key not in a:
                out[key] = value
            elif header and not isinstance(a[key], (dict, list)):
                continue
            else:
                out[key] = merge_json(a[key], value, f"{where}/{key}")
        return out
    if isinstance(a, list) and isinstance(b, list):
        out, index = list(a), {_list_key(item): i for i, item in enumerate(a)}
        for item in b:
            key = _list_key(item)
            if key in index:
                out[index[key]] = merge_json(out[index[key]], item, f"{where}[{key[1]}]")
            else:
                index[key] = len(out)
                out.append(item)
        return out
    if a != b:
        raise Conflict(f"{where or '/'}: {json.dumps(a)[:80]} against {json.dumps(b)[:80]}")
    return a


def lang_texts(text):
    """{key: text} of a .lang file's lines, comments left out."""
    return {line.split("=", 1)[0]: line.split("=", 1)[1] for line in text.splitlines() if "=" in line and not line.lstrip().startswith("#")}


def merge_lang(a, b, where="", english=None):
    """Two .lang files: b's keys added to a's, the same key with another text an error; a's comments and order kept.
    english is the pack's en_US.lang ({key: text}) for another language's file: a key one pack has in English and the
    other translated takes the translation (each run of port.py translates from the Java mods it fetched, so Cobblemon's
    run has Mega Clefable's entry in English where Mega Showdown's has the mod's Portuguese)."""
    lines, known = a.splitlines(), {}
    clean = lambda t: t.split("\t#", 1)[0].rstrip()
    english = {k: clean(v) for k, v in (english or {}).items()}
    for line in lines:
        if "=" in line and not line.lstrip().startswith("#"):
            known[line.split("=", 1)[0]] = line.split("=", 1)[1]
    for line in b.splitlines():
        if "=" not in line or line.lstrip().startswith("#"):
            continue
        key, text = line.split("=", 1)
        if key in known:
            if clean(known[key]) != clean(text):
                if english.get(key) == clean(known[key]):
                    lines = [f"{key}={text}" if l.split("=", 1)[0] == key and "=" in l else l for l in lines]
                    known[key] = text
                    continue
                if english.get(key) == clean(text):
                    continue
                raise Conflict(f"{where} {key}: {known[key][:60]!r} against {text[:60]!r}")
            continue
        known[key] = text
        lines.append(line)
    return "\n".join(lines) + "\n"


def is_shared(pack_relative):
    return pack_relative in SHARED or (pack_relative.startswith("texts/") and pack_relative.endswith(".lang"))


def run_merges(origin, pack_relative):
    """Whether the legacy run's copy of a file holds an add-on's changes to it. It does for a cut add-on, whose packs
    are cut from a run, all but its ui/ files; port.py writes those, and every other add-on's copy of a Cobblemon file
    (CobbleDollars' shop, CobbleCuisine's Mixer, TMCraft's villager jobs, PokeNav's wandering trader), into the
    add-on's pack alone."""
    return origin in CUT and not pack_relative.startswith("ui/")


def lay(target, source_file, pack_relative, origin, owners):
    """Puts one file into EX: copied when new, merged when shared, an error when it differs from what is there."""
    if not os.path.exists(target):
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(source_file, target)
        owners[target] = origin
        return
    if is_shared(pack_relative):
        if pack_relative.endswith(".lang"):
            english = {}
            if not pack_relative.endswith("en_US.lang"):
                for folder in (os.path.dirname(source_file), os.path.dirname(target)):
                    if os.path.exists(f"{folder}/en_US.lang"):
                        with open(f"{folder}/en_US.lang", encoding="utf-8-sig") as file: english.update(lang_texts(file.read()))
            with open(target, encoding="utf-8-sig") as f1, open(source_file, encoding="utf-8-sig") as f2:
                merged = merge_lang(f1.read(), f2.read(), pack_relative, english)
        else:
            a, b = refs.load(target), refs.load(source_file)
            if a is None or b is None:
                raise Conflict(f"{pack_relative}: not JSON in {owners.get(target)} or {origin}")
            merged = json.dumps(merge_json(a, b, pack_relative, header=True), indent=4) + "\n"
        with open(target, "w", encoding="utf-8", newline="\n") as file:
            file.write(merged)
        return
    if pack_relative.startswith(f"loot_tables/slots/{origin}/"):
        # an add-on's slot of a Cobblemon loot table (port.py loot_slot): Cobblemon holds it empty, the add-on fills it
        shutil.copyfile(source_file, target)
        owners[target] = origin
        return
    with open(target, "rb") as f1, open(source_file, "rb") as f2:
        if f1.read() != f2.read():
            if pack_relative.endswith(".json") and refs.load(target) is not None and refs.load(target) == refs.load(source_file):
                return   # the same JSON written another way (line endings, indent): the legacy run's and an add-on's copy of a table
            if owners.get(target) == "the legacy run" and not run_merges(origin, pack_relative):
                # the add-on's own copy, which port.py writes into its pack alone: the run's is Cobblemon's without it
                shutil.copyfile(source_file, target)
                owners[target] = origin
                return
            if origin in CUT and owners.get(target) == "the legacy run":
                # a cut add-on (parts.json "cut") carries whole species files its own run wrote; the legacy run's copy
                # of the same file merges every add-on's changes to it, so that one stands
                return
            if owners.get(target) == VANILLA:
                # an add-on's copy of one of Vanilla's files stands, as it does with the add-on's pack above Vanilla's
                shutil.copyfile(source_file, target)
                owners[target] = origin
                return
            if origin in CUT and owners.get(target) in CUT:
                # two cut add-ons each carry a whole file their own run wrote (Mega Showdown's and MissingMons' Ogerpon
                # portraits): the later one's copy stands, as its pack does above the other's for a player with both
                print(f"compose_ex: {pack_relative}: {origin}'s copy over {owners.get(target)}'s")
                shutil.copyfile(source_file, target)
                owners[target] = origin
                return
            if LENIENT[0] or any(target.replace(os.sep, "/").endswith("/" + rel) for rel in OVERLAID):
                # two add-ons change it: the later one's copy is laid, and the overlay (a patch over that copy, or the
                # whole file) gives what merges both
                if LENIENT[0]:
                    CLASHES.append((pack_relative, owners.get(target), origin))
                shutil.copyfile(source_file, target)
                owners[target] = origin
                return
            raise Conflict(f"{pack_relative}: {owners.get(target)} and {origin} both have it, differently")


def next_build(counter):
    """The number of this compose: one more than the file holds (none yet is 0), written back."""
    try:
        with open(counter, encoding="utf-8") as file:
            build = int(file.read().strip() or 0) + 1
    except FileNotFoundError:
        build = 1
    with open(counter, "w", encoding="utf-8") as file:
        file.write(str(build))
    return build


def write_manifest(path, kind, ex, entry):
    with open(path, encoding="utf-8") as file:
        manifest = json.load(file)
    ids, version = ex["uuids"], ex["version"]
    header = manifest["header"]
    header["name"] = ex["name"]
    header["description"] = f"{ex['name']} {'Behavior' if kind == 'behavior' else 'Resource'} Pack {'.'.join(map(str, version))}"
    header["uuid"], header["version"] = ids[f"{kind}_header"], version
    for module in manifest.get("modules", []):
        module["version"] = version
        if module.get("type") == "script":
            module["uuid"], module["entry"] = ids["behavior_script"], entry
        else:
            module["uuid"] = ids["behavior_data"] if kind == "behavior" else ids["resource_module"]
    for dependency in manifest.get("dependencies", []):
        if "uuid" in dependency:
            dependency["uuid"] = ids["resource_header" if kind == "behavior" else "behavior_header"]
            dependency["version"] = version
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(manifest, indent=4) + "\n")


SKIP = {"desktop.ini", "thumbs.db", ".ds_store"}   # what a file manager leaves in a folder


def files_under(base):
    for folder, _, names in os.walk(base):
        for name in names:
            if name.lower() in SKIP:
                continue
            full = os.path.join(folder, name)
            yield full, os.path.relpath(full, base).replace(os.sep, "/")


# what a run leaves in Vanilla's packs that never ships (as tools/build_addon.py's LOCAL_ONLY)
LOCAL_ONLY = ("development_resource_packs/cobblemon/sounds/battle/", "development_behavior_packs/cobblemon/functions/hub/")


def tracked(root, rel):
    """The files under a pack folder of the repository, what port.py wrote there, as (full path, path relative to the
    folder), without the LOCAL_ONLY folders."""
    for full, pack_rel in sorted(files_under(os.path.join(root, rel)), key=lambda f: f[1]):
        if not any(f"{rel}/{pack_rel}".startswith(local) for local in LOCAL_ONLY):
            yield full, pack_rel


def compose(legacy, out, root=ROOT, overlay=True, lenient=False, version=None):
    """EX in out: from the legacy run's tree when legacy is given, else from Vanilla and, with overlay, src/ex_overlay.
    lenient lays the later add-on's copy where two differ, in CLASHES, rather than failing. version, when given, is the
    manifests' (a release's, the shared one), in place of a new patch number for a local compose."""
    LENIENT[0] = lenient
    CLASHES.clear()
    data = parts.load()
    ex = data.get("ex")
    if not ex:
        print("compose_ex: parts.json has no \"ex\" entry (today's UUIDs and the version).")
        return False
    extracted = sorted((pid for pid, part in data["parts"].items() if part.get("extracted")), key=lambda pid: data["parts"][pid]["order"])
    CUT.clear()
    CUT.update(pid for pid in extracted if data["parts"][pid].get("cut"))
    if os.path.isdir(out):
        shutil.rmtree(out)
    overlay_dir = os.path.join(root, "src", "ex_overlay")
    OVERLAID.clear()
    patches = {}
    if legacy is None and overlay and os.path.isdir(overlay_dir):
        if os.path.exists(os.path.join(overlay_dir, PATCHES)):
            with open(os.path.join(overlay_dir, PATCHES), encoding="utf-8") as file:
                patches = json.load(file)
        OVERLAID.update(patches)
        OVERLAID.update(rel for _, rel in files_under(overlay_dir) if rel != PATCHES)
    owners, count = {}, 0
    try:
        # the base first, every file as it is: the legacy run's, or the committed Vanilla packs
        for kind, rel in PACKS.items():
            for full, pack_rel in (files_under(os.path.join(legacy, rel)) if legacy else tracked(root, rel)):
                lay(os.path.join(out, rel, pack_rel), full, pack_rel, "the legacy run" if legacy else VANILLA, owners)
                count += 1
        # src/: its scripts replace the run's (they are the unstripped sources), its static files are added
        scripts = os.path.join(root, "src", "scripts")
        if os.path.isdir(scripts):
            target = os.path.join(out, PACKS["behavior"], "scripts")
            for full, rel in files_under(scripts):
                os.makedirs(os.path.dirname(os.path.join(target, rel)), exist_ok=True)
                shutil.copyfile(full, os.path.join(target, rel))
                count += 1
        static = os.path.join(root, "src", "static")
        for full, rel in files_under(static) if os.path.isdir(static) else []:
            kind = next((k for k, r in PACKS.items() if rel.startswith(r + "/")), None)
            if kind is None:
                raise Conflict(f"src/static/{rel} is in neither pack")
            pack_rel = rel[len(PACKS[kind]) + 1:]
            lay(os.path.join(out, rel), full, pack_rel, "src/static", owners)
            count += 1
        # each extracted add-on's packs; its scripts under scripts/addons/<id>/
        entries = []
        for pid in extracted:
            for kind, rel in PACKS.items():
                base = os.path.join(root, rel.replace("/cobblemon", f"/{pid}"))
                for full, pack_rel in files_under(base):
                    if pack_rel == "manifest.json":
                        continue
                    if kind == "behavior" and pack_rel.startswith("scripts/"):
                        pack_rel = f"scripts/addons/{pid}/{pack_rel[len('scripts/'):]}"
                    lay(os.path.join(out, PACKS[kind], pack_rel), full, pack_rel, pid, owners)
                    count += 1
            if os.path.exists(os.path.join(root, PACKS["behavior"].replace("/cobblemon", f"/{pid}"), "scripts", "main.js")):
                entries.append(f"./addons/{pid}/main.js")   # an add-on of data only has no scripts
        # the overlay last, over everything: what two add-ons both change, and what is EX's alone; whole files, then the
        # patches of patches.json over the files the steps before laid
        for full, rel in sorted(files_under(overlay_dir)) if OVERLAID else []:
            if rel == PATCHES:
                continue
            if not any(rel.startswith(r + "/") for r in PACKS.values()):
                raise Conflict(f"src/ex_overlay/{rel} is in neither pack")
            os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
            shutil.copyfile(full, os.path.join(out, rel))
            if rel == PINNED_TABLE:
                # the run's spawn multipliers, whole for EX's spawn rules: the core lays no add-on's table over them
                with open(os.path.join(out, rel), "a", encoding="utf-8", newline="\n") as file:
                    file.write("// Cobblemon EX: the table above is the run's with every part present (compose_ex.py)\n"
                               "export const PINNED = true;\n")
            owners[os.path.join(out, rel)] = "src/ex_overlay"
            count += 1
        for rel, patch in sorted(patches.items()):
            target = os.path.join(out, rel)
            if not os.path.exists(target):
                raise Conflict(f"src/ex_overlay/{PATCHES} patches {rel}, which EX does not have")
            if "lang" in patch or "drop" in patch:
                with open(target, encoding="utf-8-sig") as file:
                    text = apply_lang(file.read(), patch)
            elif patch.get("json"):
                data = refs.load(target)
                if data is None:
                    raise Conflict(f"src/ex_overlay/{PATCHES} patches {rel}, which is not JSON in EX")
                text = json.dumps(apply_patch(data, patch["json"]), indent=4, ensure_ascii=False) + "\n"
            else:
                continue   # a path two add-ons both change where the later one's copy is EX's: nothing to patch
            with open(target, "w", encoding="utf-8", newline="\n") as file:
                file.write(text)
    except Conflict as e:
        print(f"compose_ex: {e}")
        return False
    with open(os.path.join(out, PACKS["behavior"], "scripts", "ex.js"), "w", encoding="utf-8", newline="\n") as file:
        file.write("// Cobblemon EX: Cobblemon, then each add-on in the order parts.json extracts them "
                   "(tools/split/compose_ex.py writes this file)\n")
        file.write("".join(f'import "{module}";\n' for module in ["./main.js"] + entries))
    # each compose a new patch version, counted in build/ex_build.txt: the client caches a pack by version, so a world
    # pointed at a second compose under the same version would go on showing the first
    ex = {**ex, "version": list(version) if version else [*ex["version"][:2], ex["version"][2] + next_build(os.path.join(os.path.dirname(out), "ex_build.txt"))]}
    for kind, rel in PACKS.items():
        write_manifest(os.path.join(out, rel, "manifest.json"), kind, ex, "scripts/ex.js")
    base = "the legacy run" if legacy else "Cobblemon Vanilla"
    print(f"Cobblemon EX: {count} files from {base}, src/ and {len(extracted)} extracted add-on(s)"
          f"{f' and {len(OVERLAID)} overlaid' if OVERLAID else ''} in {os.path.relpath(out, root)}.")
    missing = refs.dangling(out, legacy or root)
    if missing:
        for kind, ident in sorted({(k, i) for _, k, i in missing})[:40]:
            print(f"  {kind} {ident}")
        print(f"Cobblemon EX: {len(missing)} reference(s) {base} defines and EX does not (tools/split/refs.py).")
        return False
    return True


def staleness(legacy):
    """One line on how the legacy run's commit stands against this repository's: port.py changed since it means EX is
    composed from a run that no longer matches what port.py would make."""
    git = lambda *a: subprocess.run(["git", *a], capture_output=True, text=True).stdout.strip()
    theirs, ours = git("-C", legacy, "rev-parse", "--short", "HEAD"), git("-C", ROOT, "rev-parse", "--short", "HEAD")
    if not theirs or theirs == ours:
        return
    behind = git("-C", ROOT, "rev-list", "--count", f"{theirs}..HEAD")
    changed = git("-C", ROOT, "diff", "--name-only", theirs, "HEAD", "--", "port.py", "tools/split/parts.json")
    note = "port.py or parts.json changed since: run PORT_PARTS=all python port.py there" if changed else "port.py unchanged since"
    print(f"Legacy run: {legacy} at {theirs}, {behind} commit(s) behind {ours}; {note}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--legacy", help="compose from this tree's run of port.py with every part (PORT_PARTS=all) "
                        "instead of Vanilla, the add-ons and src/ex_overlay")
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "ex"))
    args = parser.parse_args()
    if args.legacy:
        staleness(os.path.abspath(args.legacy))
    return 0 if compose(os.path.abspath(args.legacy) if args.legacy else None, os.path.abspath(args.out)) else 1


if __name__ == "__main__":
    sys.exit(main())
