"""Composes Cobblemon EX: Cobblemon and every add-on in one pair of packs, on today's UUIDs (docs/split_ex.md).

    python tools/split/compose_ex.py [--legacy <dir>] [--out build/ex]

The legacy run lives in its own worktree, C:\GitHub\cobblemon-legacy by default (beside this repository), made with
    git worktree add ../cobblemon-legacy HEAD   then, in it,   PORT_PARTS=all python port.py
and run again there whenever port.py or a generated add-on changes; this prints how far behind it is.

The sources, merged in this order:
- the legacy run: a tree holding development_*_packs/cobblemon made by port.py with Cobblemon and every add-on not yet
  extracted (the committed packs are Cobblemon Vanilla, so this is a worktree);
- src/static/ and src/scripts/, when they exist: what EX needs that the committed Vanilla packs lack and no step of
  port.py makes, and the scripts unstripped;
- every add-on parts.json marks "extracted", from development_*_packs/<id>, its scripts under scripts/addons/<id>/.

A file at a path only one source has is copied. The same path in two sources must hold the same bytes, except the
shared lists (SHARED), which merge by key, the same key with another value being an error, and a cut
add-on's file (parts.json "cut": its packs were cut from a traced run of port.py) at a path the legacy run also has,
where the legacy run's copy stands, since it merges every add-on. The manifests get the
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


def merge_lang(a, b, where=""):
    """Two .lang files: b's keys added to a's, the same key with another text an error; a's comments and order kept."""
    lines, known = a.splitlines(), {}
    for line in lines:
        if "=" in line and not line.lstrip().startswith("#"):
            known[line.split("=", 1)[0]] = line.split("=", 1)[1]
    for line in b.splitlines():
        if "=" not in line or line.lstrip().startswith("#"):
            continue
        key, text = line.split("=", 1)
        if key in known:
            if known[key].split("\t#", 1)[0].rstrip() != text.split("\t#", 1)[0].rstrip():
                raise Conflict(f"{where} {key}: {known[key][:60]!r} against {text[:60]!r}")
            continue
        known[key] = text
        lines.append(line)
    return "\n".join(lines) + "\n"


def is_shared(pack_relative):
    return pack_relative in SHARED or (pack_relative.startswith("texts/") and pack_relative.endswith(".lang"))


def lay(target, source_file, pack_relative, origin, owners):
    """Puts one file into EX: copied when new, merged when shared, an error when it differs from what is there."""
    if not os.path.exists(target):
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(source_file, target)
        owners[target] = origin
        return
    if is_shared(pack_relative):
        if pack_relative.endswith(".lang"):
            with open(target, encoding="utf-8-sig") as f1, open(source_file, encoding="utf-8-sig") as f2:
                merged = merge_lang(f1.read(), f2.read(), pack_relative)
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
            if origin in CUT and owners.get(target) == "the legacy run":
                # a cut add-on (parts.json "cut") carries whole species files its own run wrote; the legacy run's copy
                # of the same file merges every add-on's changes to it, so that one stands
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


def compose(legacy, out, root=ROOT):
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
    owners, count = {}, 0
    try:
        # the legacy run first, every file as it is
        for kind, rel in PACKS.items():
            for full, pack_rel in files_under(os.path.join(legacy, rel)):
                lay(os.path.join(out, rel, pack_rel), full, pack_rel, "the legacy run", owners)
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
                entries.append(f"./addons/{pid}/main.js")   # an add-on of items only (Badges) has no scripts
    except Conflict as e:
        print(f"compose_ex: {e}")
        return False
    with open(os.path.join(out, PACKS["behavior"], "scripts", "ex.js"), "w", encoding="utf-8", newline="\n") as file:
        file.write("// Cobblemon EX: Cobblemon, then each add-on in the order parts.json extracts them "
                   "(tools/split/compose_ex.py writes this file)\n")
        file.write("".join(f'import "{module}";\n' for module in ["./main.js"] + entries))
    # each compose a new patch version, counted in build/ex_build.txt: the client caches a pack by version, so a world
    # pointed at a second compose under the same version would go on showing the first
    ex = {**ex, "version": [*ex["version"][:2], ex["version"][2] + next_build(os.path.join(os.path.dirname(out), "ex_build.txt"))]}
    for kind, rel in PACKS.items():
        write_manifest(os.path.join(out, rel, "manifest.json"), kind, ex, "scripts/ex.js")
    print(f"Cobblemon EX: {count} files from the legacy run, src/ and {len(extracted)} extracted add-on(s) in "
          f"{os.path.relpath(out, root)}.")
    missing = refs.dangling(out, legacy)
    if missing:
        for kind, ident in sorted({(k, i) for _, k, i in missing})[:40]:
            print(f"  {kind} {ident}")
        print(f"Cobblemon EX: {len(missing)} reference(s) the legacy run defines and EX does not (tools/split/refs.py).")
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
    parser.add_argument("--legacy", default=os.path.join(os.path.dirname(ROOT), "cobblemon-legacy"),
                        help="the tree holding the legacy run's packs (default: the cobblemon-legacy worktree beside this one)")
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "ex"))
    args = parser.parse_args()
    staleness(os.path.abspath(args.legacy))
    return 0 if compose(os.path.abspath(args.legacy), os.path.abspath(args.out)) else 1


if __name__ == "__main__":
    sys.exit(main())
