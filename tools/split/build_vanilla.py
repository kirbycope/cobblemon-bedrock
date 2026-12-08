"""Builds Cobblemon itself ("vanilla") out of the single pack the repository holds, without the add-ons.

    python tools/split/build_vanilla.py scripts [--out build/vanilla]

scripts: the behavior pack's scripts without the add-ons' modules (parts.json), and with the code the add-ons have in
Cobblemon's own scripts stripped (the "// #part" markers, tools/split/parts.py). Fails when a script left imports a
module that is not there.
"""
import argparse
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import parts  # noqa: E402

SOURCE_SCRIPTS = os.path.join(ROOT, "development_behavior_packs", "cobblemon", "scripts")
IMPORT = re.compile(r"""^\s*import\s[^;]*?from\s+["'](\./[^"']+)["']""", re.M)


def addon_modules():
    owned = {}
    for pid, part in parts.load()["parts"].items():
        for module in part.get("modules", []):
            owned[module] = pid
    return owned


def build_scripts(out):
    target = os.path.join(out, "development_behavior_packs", "cobblemon", "scripts")
    if os.path.isdir(target):
        shutil.rmtree(target)
    os.makedirs(target)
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
    for name in sorted(os.listdir(target)):
        if not name.endswith(".js"):
            continue
        with open(os.path.join(target, name), encoding="utf-8") as file:
            for module in IMPORT.findall(file.read()):
                if not os.path.exists(os.path.join(target, module[2:])):
                    problems.append(f"{name} imports {module}, which is an add-on's or missing")
    for problem in problems:
        print(f"  {problem}")
    print(f"Vanilla scripts: {copied} written to {os.path.relpath(target, ROOT)}, {len(owned)} add-on modules left out, "
          f"{len(problems)} problem(s).")
    return not problems


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["scripts"])
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "vanilla"))
    args = parser.parse_args()
    ok = build_scripts(os.path.abspath(args.out))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
