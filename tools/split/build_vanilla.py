"""Builds Cobblemon itself ("vanilla") out of the single pack the repository holds, without the add-ons.

    python tools/split/build_vanilla.py scripts [--out build/vanilla]
    python tools/split/build_vanilla.py scripts --out .            the committed Vanilla pack's, after an edit in src/scripts
    python tools/split/build_vanilla.py scripts --out . --check    whether the committed ones are the stripped src/scripts
    python tools/split/build_vanilla.py packs --from <worktree> [--out build/vanilla]

scripts: the hand-written scripts (src/scripts since the committed packs became Vanilla, the pack's own before) without
the add-ons' modules (parts.json), and with the code the add-ons have in Cobblemon's own scripts stripped (the "// #part"
markers, tools/split/parts.py). Fails when a script left imports a module that is not there. Into the repository itself
(--out .) it writes over the committed pack's copies and leaves the modules port.py generates there alone.

packs: both packs, from a worktree where port.py has generated Cobblemon alone (PORT_PARTS=vanilla) under
tools/split/trace_port.py --out trace_vanilla, after a full traced run whose static.json (the pack files no step of the
port writes) is in trace_full/. A file goes in when the Cobblemon run wrote it or no step writes it, so what the single
pack's run left behind and Cobblemon's does not make stays out; the add-ons' own static files (Trainer Battle's item
art, the spawn eggs of species Cobblemon lacks) stay out too. The scripts are the ones "scripts" builds, with the
modules the run generated. The manifests get Cobblemon's own UUIDs and version (parts.json's "vanilla"). It fails when
tools/split/audit.py finds an add-on's identifier or file in what it copied, or tools/split/refs.py something it names
that only the single pack defines.
"""
import argparse
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import audit  # noqa: E402
import parts  # noqa: E402
import refs  # noqa: E402

# the hand-written scripts with every add-on's code still marked in them: src/scripts once the committed packs are Vanilla
SOURCE_SCRIPTS = os.path.join(ROOT, "src", "scripts")
if not os.path.isdir(SOURCE_SCRIPTS):
    SOURCE_SCRIPTS = os.path.join(ROOT, "development_behavior_packs", "cobblemon", "scripts")
COBBLEMON_ONLY_STEPS = {"copy_animations", "copy_models", "copy_textures", "copy_particles", "create_model_blocks"}
IMPORT = re.compile(r"""^\s*import\s[^;]*?from\s+["'](\./[^"']+)["']""", re.M)


def addon_modules():
    owned = {}
    for pid, part in parts.load()["parts"].items():
        for module in part.get("modules", []):
            owned[module] = pid
    return owned


def build_scripts(out, check=False, imports=True):
    target = os.path.join(out, "development_behavior_packs", "cobblemon", "scripts")
    in_place = os.path.abspath(out) == ROOT   # the committed pack, whose generated modules stay
    if check:
        return check_scripts(target)
    if os.path.isdir(target) and not in_place:
        shutil.rmtree(target)
    os.makedirs(target, exist_ok=True)
    owned, known, problems = addon_modules(), parts.part_ids(), []
    copied = 0
    for name in sorted(os.listdir(SOURCE_SCRIPTS)):
        source = os.path.join(SOURCE_SCRIPTS, name)
        if os.path.isdir(source) or name in owned:
            continue
        if not name.endswith(".js"):
            shutil.copyfile(source, os.path.join(target, name))
            continue
        with open(source, encoding="utf-8") as file:
            text = file.read()
        try:
            parts.regions(text, known)
        except parts.MarkerError as e:
            problems.append(f"{name}: {e}")
            continue
        with open(os.path.join(target, name), "w", encoding="utf-8", newline="\n") as file:
            file.write(parts.strip(text))
        copied += 1
    if imports:
        problems += import_problems(target)
    for problem in problems:
        print(f"  {problem}")
    print(f"Vanilla scripts: {copied} written to {os.path.relpath(target, ROOT)}, {len(owned)} add-on modules left out, "
          f"{len(problems)} problem(s).")
    return not problems


def import_problems(target):
    """A script that imports a module not beside it: an add-on's, or one missing."""
    problems = []
    for name in sorted(os.listdir(target)):
        if not name.endswith(".js"):
            continue
        with open(os.path.join(target, name), encoding="utf-8") as file:
            for module in IMPORT.findall(file.read()):
                if not os.path.exists(os.path.join(target, module[2:])):
                    problems.append(f"{name} imports {module}, which is an add-on's or missing")
    return problems


def check_scripts(target):
    """Whether each of Cobblemon's own hand-written scripts in target is its stripped src/scripts copy."""
    owned, known, differ = addon_modules(), parts.part_ids(), []
    for name in sorted(os.listdir(SOURCE_SCRIPTS)):
        if name in owned or not name.endswith(".js"):
            continue
        with open(os.path.join(SOURCE_SCRIPTS, name), encoding="utf-8") as file:
            want = parts.strip(file.read())
        path = os.path.join(target, name)
        have = open(path, encoding="utf-8").read() if os.path.exists(path) else None   # text mode: line endings folded
        if have != want:
            differ.append(name)
    for name in differ:
        print(f"  {name}: not the stripped src/scripts/{name}")
    print(f"Vanilla scripts: {len(differ)} of Cobblemon's own differ from src/scripts"
          + ("; python tools/split/build_vanilla.py scripts --out . writes them" if differ else "."))
    return not differ


PACKS = {"behavior": "development_behavior_packs/cobblemon", "resource": "development_resource_packs/cobblemon"}
ADDON_STATIC = re.compile(r"^development_resource_packs/cobblemon/textures/items/trainerbattle/")
SPAWN_EGG = re.compile(r"^development_resource_packs/cobblemon/textures/items/(\d{4}_[a-z0-9_]+)_spawn_egg\.png$")


def write_manifest(path, kind, vanilla):
    import json
    with open(path, encoding="utf-8") as file:
        manifest = json.load(file)
    ids, version = vanilla["uuids"], vanilla["version"]
    header = manifest["header"]
    header["name"] = "Cobblemon"
    header["description"] = f"Cobblemon for Bedrock {'.'.join(map(str, version))}"
    header["version"] = version
    header["uuid"] = ids[f"{kind}_header"]
    for module in manifest.get("modules", []):
        module["version"] = version
        module["uuid"] = ids["behavior_script"] if module.get("type") == "script" else ids["behavior_data"] if kind == "behavior" else ids["resource_module"]
    for dependency in manifest.get("dependencies", []):
        if "uuid" in dependency:   # the other pack of the pair
            dependency["uuid"] = ids["resource_header" if kind == "behavior" else "behavior_header"]
            dependency["version"] = version
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(manifest, indent=4) + "\n")


def build_packs(source, out):
    import json
    trace_files = os.path.join(source, "trace_vanilla", "files.json")
    static_path = os.path.join(source, "trace_full", "static.json")
    with open(trace_files, encoding="utf-8") as file:
        written = set(json.load(file))
    with open(static_path, encoding="utf-8") as file:
        static = set(json.load(file))
    # a file the Cobblemon run made but the trace did not see it write: these steps make Cobblemon's files alone, from
    # its own assets whatever PORT_PARTS says, and the trace (size and mtime) misses a copy2 over a file with the same
    # bytes and mtime, and create_model_blocks skips a block already there
    with open(os.path.join(source, "trace_full", "files.json"), encoding="utf-8") as file:
        full_writers = json.load(file)
    with open(os.path.join(source, "trace_vanilla", "steps.jsonl"), encoding="utf-8") as file:
        ran = {json.loads(line)["step"] for line in file if line.strip()}
    # (an add-on step that writes over it in the full run, MissingMons' remodels, did not run in this one, so it is Cobblemon's)
    unseen = lambda rel: any(s.lstrip("-") in COBBLEMON_ONLY_STEPS and s.lstrip("-") in ran for s in full_writers.get(rel, []))
    # the hand-written scripts first; the modules the run generated come with the rest, and the imports are checked after
    if not build_scripts(out, imports=False):
        return False
    scripts_rel = f"{PACKS['behavior']}/scripts/"
    copied, skipped = 0, 0
    for kind, rel in PACKS.items():
        target = os.path.join(out, rel)
        for name in os.listdir(target) if os.path.isdir(target) else []:
            if name != "scripts":
                path = os.path.join(target, name)
                shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
        for folder, _, files in os.walk(os.path.join(source, rel)):
            for name in files:
                full = os.path.join(folder, name)
                relative = os.path.relpath(full, source).replace(os.sep, "/")
                if relative.startswith(scripts_rel):
                    # a module Cobblemon's run generated replaces the single pack's copy "scripts" took; the hand-written
                    # ones are the stripped scripts already there
                    if relative in written and name not in addon_modules():
                        shutil.copyfile(full, os.path.join(out, relative))
                    continue
                if relative not in written and not unseen(relative) and (relative not in static or ADDON_STATIC.match(relative)):
                    skipped += 1
                    continue
                egg = SPAWN_EGG.match(relative)
                if egg and not os.path.exists(os.path.join(source, PACKS["behavior"], "entities", f"{egg.group(1)}.behavior.json")):
                    skipped += 1
                    continue
                os.makedirs(os.path.dirname(os.path.join(out, relative)), exist_ok=True)
                shutil.copyfile(full, os.path.join(out, relative))
                copied += 1
    missing_modules = import_problems(os.path.join(out, PACKS["behavior"], "scripts"))
    if missing_modules:
        for problem in missing_modules:
            print(f"  {problem}")
        print(f"Vanilla packs: {len(missing_modules)} script import(s) of a module that is not there.")
        return False
    vanilla = parts.load()["vanilla"]
    for kind, rel in PACKS.items():
        write_manifest(os.path.join(out, rel, "manifest.json"), kind, vanilla)
    print(f"Vanilla packs: {copied} files copied to {os.path.relpath(out, ROOT)}, {skipped} left out (the single pack's, or an add-on's).")
    found = audit.audit(out, os.path.join(source, "trace_full", "side_only.json"), own=written)
    if found:
        audit.report(found)
        print(f"Vanilla packs: {len(found)} add-on thing(s) found in them (tools/split/audit.py).")
        return False
    missing = refs.dangling(out, ROOT)
    if missing:
        for kind, ident in sorted({(k, i) for _, k, i in missing})[:40]:
            print(f"  {kind} {ident}")
        print(f"Vanilla packs: {len(missing)} reference(s) to what only the single pack defines (tools/split/refs.py).")
        return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["scripts", "packs"])
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "vanilla"))
    parser.add_argument("--from", dest="source", help="packs: the worktree Cobblemon was generated in")
    parser.add_argument("--check", action="store_true", help="scripts: only say whether the scripts in --out are the stripped src/scripts")
    args = parser.parse_args()
    if args.what == "packs":
        if not args.source:
            parser.error("packs needs --from <worktree>")
        ok = build_packs(os.path.abspath(args.source), os.path.abspath(args.out))
    else:
        ok = build_scripts(os.path.abspath(args.out), check=args.check)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
