"""Writes src/ex_overlay/: what Cobblemon EX needs over Cobblemon Vanilla and every add-on's packs (docs/split_ex.md).

    python tools/split/ex_overlay.py --run C:\\GitHub\\cobblemon-ex-run [--check]

--run is a tree in which port.py ran with every part (PORT_PARTS=all python port.py, in a worktree of this repository at
HEAD). EX is composed twice into build/overlay/: from that run (compose_ex.py --legacy, with the run's add-on packs, each
written with every other part present), which merges every part's changes to a file, and from the committed Vanilla packs and the add-ons alone, without the overlay, the later add-on's
copy laid where two differ. What the first has that the second does not give goes into src/ex_overlay/:

- patches.json, for a JSON or .lang file both have: the keys the run sets or removes (compose_ex.apply_patch and
  apply_lang), checked here to give the run's file exactly. Most are Fight or Flight's health curve on every Pokemon,
  which its add-on leaves out, and the files two add-ons both change (Mega Showdown's and MissingMons' Ogerpon,
  Duraludon, Appletun and Flapple), where a separate install keeps only the higher pack's copy. Every such path gets an
  entry, an empty one when the later add-on's copy is already the run's, so compose_ex.py knows the clash is settled.
- the whole file, for one only the run has, a binary two add-ons both change, and any other text file that differs.

Scripts are left out: EX's are src/scripts and each add-on's own, and its data reaches the core through
content.register. All but one: the run's spawn_multipliers.js (compose_ex.PINNED_TABLE), the keep factors of the run's
spawn rules, which no add-on's table matches where two add-ons change one species' weights. The manifests and scripts/ex.js are compose_ex.py's own. JSON files that parse equal count as the
same, as do .lang files with the same keys and texts. A binary file (a texture, a sound) both sides have counts as the
same unless two add-ons clash on it: a rerun of port.py writes new Ogg stream serials and re-renders the portraits with
noise (the parity check of 7 Dec 2026), and no step changes a picture for EX alone. --check writes nothing and exits 1
when the overlay differs from what the run gives.
"""
import argparse
import copy
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import compose_ex  # noqa: E402

OWN = {"manifest.json", "scripts/ex.js"}   # what compose_ex.py writes itself, in each pack
TEXT = (".json", ".lang", ".js", ".txt", ".material", ".mcfunction")


def lang(path):
    with open(path, encoding="utf-8-sig") as file:
        return lang_text(file.read())


def lang_text(text):
    return {line.split("=", 1)[0]: line.split("=", 1)[1].split("\t#", 1)[0].rstrip()
            for line in text.splitlines() if "=" in line and not line.lstrip().startswith("#")}


def diff(a, b, path=()):
    """The ops that turn a into b: objects key by key, anything else (lists included) set whole."""
    if isinstance(a, dict) and isinstance(b, dict):
        ops = []
        for key, value in b.items():
            if key not in a:
                ops.append([[*path, key], value])
            elif a[key] != value:
                ops += diff(a[key], value, (*path, key))
        ops += [[[*path, key]] for key in a if key not in b]
        return ops
    return [] if a == b else [[list(path), b]]


def binary_same(a, b):
    with open(a, "rb") as f1, open(b, "rb") as f2:
        return f1.read() == f2.read()


def needs(want, have, rel, clashed):
    """What the overlay holds for one file of the run: None (nothing), ("patch", patch) or ("whole", None)."""
    if have is None or rel == compose_ex.PINNED_TABLE:   # the table goes in even when Vanilla's is the same, to pin it
        return "whole", None
    tail = rel.split("/", 2)[2]
    if binary_same(want, have):
        return ("patch", {"json": []}) if tail in clashed else (None, None)
    if rel.endswith(".lang"):
        a, b = lang(have), lang(want)
        if a == b:
            return None, None
        patch = {"lang": {k: v for k, v in b.items() if a.get(k) != v}, "drop": sorted(k for k in a if k not in b)}
        with open(have, encoding="utf-8-sig") as file:
            if lang_text(compose_ex.apply_lang(file.read(), patch)) != b:
                raise SystemExit(f"ex_overlay: the patch of {rel} does not give the run's file")
        return "patch", patch
    if rel.endswith(".json"):
        a, b = compose_ex.refs.load(have), compose_ex.refs.load(want)
        if a is not None and b is not None:
            ops = diff(a, b)
            if compose_ex.apply_patch(copy.deepcopy(a), ops) != b:
                raise SystemExit(f"ex_overlay: the patch of {rel} does not give the run's file")
            if ops or tail in clashed:
                return "patch", {"json": ops}
            return None, None
    if not rel.lower().endswith(TEXT) and tail not in clashed:
        return None, None
    return "whole", None


def files(tree):
    found = {}
    for kind, rel in compose_ex.PACKS.items():
        for full, pack_rel in compose_ex.files_under(os.path.join(tree, rel)):
            if pack_rel not in OWN and (not pack_rel.startswith("scripts/") or f"{rel}/{pack_rel}" == compose_ex.PINNED_TABLE):
                found[f"{rel}/{pack_rel}"] = full
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--run", required=True, help="a tree where PORT_PARTS=all python port.py ran")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    work = os.path.join(ROOT, "build", "overlay")
    full_run, parts_only = os.path.join(work, "from_run"), os.path.join(work, "from_parts")
    compose_ex.staleness(os.path.abspath(args.run))
    # the run's add-on packs too: each was written there with every other part present (Legendary Encounters' spawn
    # rules for Mega Showdown's legendaries exist only so)
    if not compose_ex.compose(os.path.abspath(args.run), full_run, root=os.path.abspath(args.run), run_wins=True):
        return 1
    if not compose_ex.compose(None, parts_only, overlay=False, lenient=True):
        return 1
    clashes = sorted({(rel, a, b) for rel, a, b in compose_ex.CLASHES})
    clashed = frozenset(rel for rel, _, _ in clashes)
    have, want = files(parts_only), files(full_run)
    patches, whole = {}, {}
    for rel, full in sorted(want.items()):
        kind, patch = needs(full, have.get(rel), rel, clashed)
        if kind == "patch":
            patches[rel] = patch
        elif kind == "whole":
            whole[rel] = full
    unsettled = sorted(c for c in clashed if not any(r.endswith("/" + c) for r in list(patches) + list(whole)))
    if unsettled:
        print(f"ex_overlay: the run lacks {len(unsettled)} file(s) two add-ons both change, e.g. {unsettled[0]}")
        return 1
    extra = sorted(rel for rel in have if rel not in want)
    overlay = compose_ex.OVERLAY
    patches_file = os.path.join(overlay, compose_ex.PATCHES)
    present = {rel: full for full, rel in compose_ex.files_under(overlay) if rel != compose_ex.PATCHES} if os.path.isdir(overlay) else {}
    old_patches = {}
    if os.path.exists(patches_file):
        with open(patches_file, encoding="utf-8") as file:
            old_patches = json.load(file)
    stale = sorted(rel for rel in present if rel not in whole)
    changed = sorted(rel for rel, full in whole.items() if rel not in present or not binary_same(full, present[rel]))
    patch_changes = sum(1 for rel in set(patches) | set(old_patches) if patches.get(rel) != old_patches.get(rel))
    for rel, a, b in clashes:
        print(f"  both {a} and {b} change {rel}")
    for rel in extra[:20]:
        print(f"  only without the run: {rel}")
    print(f"ex_overlay: {len(patches)} patch(es) ({patch_changes} new or changed) and {len(whole)} whole file(s) "
          f"({len(changed)} new or changed, {len(stale)} no longer needed); {len(clashes)} clash(es) between add-ons; "
          f"{len(extra)} file(s) only without the run.")
    if args.check:
        return 1 if changed or stale or patch_changes else 0
    for rel in changed:
        target = os.path.join(overlay, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(whole[rel], target)
    for rel in stale:
        os.remove(os.path.join(overlay, rel))
    for folder, dirs, names in sorted(os.walk(overlay, topdown=False), reverse=True) if os.path.isdir(overlay) else []:
        if folder != overlay and not os.listdir(folder):
            os.rmdir(folder)
    os.makedirs(overlay, exist_ok=True)
    with open(patches_file, "w", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(patches, indent=0, sort_keys=True, ensure_ascii=False) + "\n")
    shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
