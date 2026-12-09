"""Finds what belongs to an add-on in a build of Cobblemon alone: an identifier in an add-on's namespace, or a file only
an add-on's steps of the port write. build_vanilla.py packs runs it on what it copies and fails when it finds anything.

    python tools/split/audit.py [--build build/vanilla] [--side <worktree>/trace_full/side_only.json]

The namespaces are each part's own (parts.json "namespaces") and its id, which is what the port names its identifiers
by when the mod has none of its own (pokerus:, fightorflight:). side_only.json is what trace_port.py's full run found
only an add-on's steps writing.
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import parts  # noqa: E402

PACKS = ("development_behavior_packs/cobblemon", "development_resource_packs/cobblemon")
TEXT = (".json", ".js", ".lang", ".mcfunction", ".material")


def namespaces():
    out = {}
    for pid, part in parts.load()["parts"].items():
        for ns in [pid, *part.get("namespaces", [])]:
            out[ns] = pid
    return out


def audit(build, side=None, own=()):
    """[(file, what)] for every add-on identifier and add-on file in build's two packs. own: files the Cobblemon run wrote
    itself, which are Cobblemon's at a path an add-on's step also writes (the Dynamax and Tera placeholders)."""
    owners = namespaces()
    ident = re.compile(r"\b(" + "|".join(sorted(map(re.escape, owners), key=len, reverse=True)) + r"):[a-z0-9_]")
    side = set(json.load(open(side, encoding="utf-8"))) if side else set()
    found = []
    for pack in PACKS:
        for folder, _, files in os.walk(os.path.join(build, pack)):
            for name in files:
                rel = os.path.relpath(os.path.join(folder, name), build).replace(os.sep, "/")
                if rel in side and rel not in own:
                    found.append((rel, "a file only an add-on's steps write"))
                if not name.endswith(TEXT):
                    continue
                with open(os.path.join(folder, name), encoding="utf-8", errors="replace") as file:
                    hits = {m.group(1) for m in ident.finditer(file.read())}
                for ns in sorted(hits):
                    found.append((rel, f"{ns}: identifiers ({owners[ns]})"))
    return found


def report(found, limit=40):
    for rel, what in found[:limit]:
        print(f"  {rel}: {what}")
    if len(found) > limit:
        print(f"  ... and {len(found) - limit} more")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--build", default=os.path.join(ROOT, "build", "vanilla"))
    ap.add_argument("--side")
    a = ap.parse_args()
    found = audit(os.path.abspath(a.build), a.side)
    report(found, limit=len(found))
    print(f"{len(found)} add-on thing(s) in {a.build}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
