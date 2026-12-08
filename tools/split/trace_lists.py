"""Writes the two file lists the Vanilla build reads, side_only.json and static.json, from a full traced run of port.py.

    python tools/split/trace_lists.py --trace <worktree>/trace_parity --trace <worktree>/trace_full --out <worktree>/trace_full

- side_only.json: every pack file that only add-on steps write in the full run. The add-on steps are the calls port.py's
  main() makes behind a part_on(...) test, read from port.py itself, so the list follows port.py as it changes.
- static.json: every file the repository's Cobblemon packs hold at HEAD that no step of the full run writes (hand-placed
  files: the bridge's art, licences kept by hand, the hand-written scripts).

A copy step leaves a file it would write unchanged alone, so a run over packs that are already up to date records fewer
writes than one over a fresh checkout: give every full run there is, and a file any of them saw written counts as written.

They were made by hand once, from a run at an older commit; a Vanilla build from a newer commit then missed what had been
added since (review item 6 of the split plan). Run this after each full traced run.
"""
import argparse
import ast
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PACKS = ("development_behavior_packs/cobblemon/", "development_resource_packs/cobblemon/")


def addon_steps(port_py):
    """The functions main() calls inside an `if part_on(...)` (or a test naming part_on) block."""
    tree = ast.parse(open(port_py, encoding="utf-8").read())
    main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "main")
    steps = set()
    for node in ast.walk(main):
        if isinstance(node, ast.If) and any(isinstance(c, ast.Call) and getattr(c.func, "id", None) == "part_on" for c in ast.walk(node.test)):
            for inner in node.body:
                for call in ast.walk(inner):
                    if isinstance(call, ast.Call) and isinstance(call.func, ast.Name):
                        steps.add(call.func.id)
    return steps


def lists(traces, repo):
    written = {}
    for trace in traces:
        with open(os.path.join(trace, "files.json"), encoding="utf-8") as file:
            for path, steps in json.load(file).items():
                written.setdefault(path, set()).update(steps)
    addon = addon_steps(os.path.join(repo, "port.py"))
    side = sorted(path for path, steps in written.items() if steps and all(s in addon for s in steps))
    tracked = subprocess.run(["git", "-C", repo, "ls-files", "--", *PACKS], capture_output=True, text=True, check=True).stdout.split("\n")
    static = sorted(p for p in tracked if p and p not in written)
    return addon, side, static


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--trace", required=True, action="append", help="a full traced run's folder (its files.json); give each run there is")
    ap.add_argument("--out", required=True, help="where to write the two lists")
    ap.add_argument("--repo", default=ROOT)
    a = ap.parse_args()
    addon, side, static = lists([os.path.abspath(t) for t in a.trace], os.path.abspath(a.repo))
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    for name, data in (("side_only.json", side), ("static.json", static)):
        with open(os.path.join(out, name), "w", encoding="utf-8") as file:
            json.dump(data, file, indent=0)
    print(f"{len(addon)} add-on steps; {len(side)} files only they write; {len(static)} files at HEAD no step writes; in {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
