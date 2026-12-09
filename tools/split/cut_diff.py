"""What a traced port run with an add-on writes that Cobblemon Vanilla does not: the files only it has, and Cobblemon's
own files it changes, grouped by folder, for cutting the add-on's packs (docs/split_ex.md, "Cutting an add-on's pack").

    python tools/split/cut_diff.py --run C:\\GitHub\\cobblemon-trace [--vanilla .] [--out build/cut_diff.json]

JSON files compare by their parsed content, Ogg sounds are skipped (each encode differs in its stream serial), and
everything else byte for byte.
"""
import argparse
import json
import os
from collections import Counter

PACKS = ["development_behavior_packs/cobblemon", "development_resource_packs/cobblemon"]


def same(a, b):
    if a.endswith(".ogg"): return True
    with open(a, "rb") as fa, open(b, "rb") as fb: x, y = fa.read(), fb.read()
    if x == y: return True
    if a.endswith(".json"):
        try: return json.loads(x.decode("utf-8-sig")) == json.loads(y.decode("utf-8-sig"))
        except ValueError: return False
    return x.replace(b"\r\n", b"\n") == y.replace(b"\r\n", b"\n")


def files(root):
    out = set()
    for dirpath, _, names in os.walk(root):
        for n in names: out.add(os.path.relpath(os.path.join(dirpath, n), root).replace("\\", "/"))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--vanilla", default=".")
    ap.add_argument("--out", default="build/cut_diff.json")
    a = ap.parse_args()
    report = {}
    for pack in PACKS:
        run, van = os.path.join(a.run, pack), os.path.join(a.vanilla, pack)
        rf, vf = files(run), files(van)
        new = sorted(rf - vf)
        gone = sorted(vf - rf)
        changed = sorted(p for p in rf & vf if not same(os.path.join(run, p), os.path.join(van, p)))
        report[pack] = {"new": new, "changed": changed, "gone": gone}
        top = lambda paths: Counter("/".join(p.split("/")[:2]) if p.count("/") > 1 else p for p in paths)
        print(f"== {pack}: {len(new)} new, {len(changed)} changed, {len(gone)} gone")
        for label, paths in (("new", new), ("changed", changed), ("gone", gone)):
            for folder, n in sorted(top(paths).items(), key=lambda x: -x[1]): print(f"  {label:8} {n:6}  {folder}")
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w", encoding="utf-8", newline="\n") as file: json.dump(report, file, indent=1)


if __name__ == "__main__":
    main()
