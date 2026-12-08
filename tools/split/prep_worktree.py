"""Puts the trace worktree back to the base a Cobblemon-only port run starts from.

    python tools/split/prep_worktree.py [--worktree C:\\GitHub\\cobblemon-trace] [--repo C:\\GitHub\\cobblemon-bedrock]

The worktree is a git worktree of this repository (git worktree add --detach <path>) in which trace_port.py has made a
full run (trace_full/, with side_only.json and static.json) and makes each Cobblemon-only one. The packs go back to the
worktree's commit (git checkout and clean of the two pack folders), the files only an add-on's steps write
(trace_full/side_only.json) are deleted, port.py and tools/split come from the repository, and the behavior pack's
scripts are replaced by the repository's stripped ones (build_vanilla.py scripts, run first). Then, in the worktree:

    PORT_PARTS=vanilla PORT_IGNORE_SERVER=1 python tools/split/trace_port.py --out trace_vanilla

and in the repository, build_vanilla.py packs --from <worktree>.
"""
import argparse
import json
import os
import shutil
import subprocess

PACKS = ["development_behavior_packs/cobblemon", "development_resource_packs/cobblemon"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--worktree", default=r"C:\GitHub\cobblemon-trace")
    ap.add_argument("--repo", default=r"C:\GitHub\cobblemon-bedrock")
    a = ap.parse_args()
    wt, repo = a.worktree, a.repo
    subprocess.run(["git", "-C", wt, "checkout", "-q", "--", *PACKS], check=True)
    subprocess.run(["git", "-C", wt, "clean", "-fdq", "--", *PACKS], check=True)
    side = json.load(open(os.path.join(wt, "trace_full", "side_only.json"), encoding="utf-8"))
    removed = 0
    for rel in side:
        path = os.path.join(wt, rel)
        if os.path.isfile(path):
            os.remove(path); removed += 1
    shutil.copyfile(os.path.join(repo, "port.py"), os.path.join(wt, "port.py"))
    for name in os.listdir(os.path.join(repo, "tools", "split")):
        src = os.path.join(repo, "tools", "split", name)
        if os.path.isfile(src): shutil.copyfile(src, os.path.join(wt, "tools", "split", name))
    scripts = os.path.join(wt, PACKS[0], "scripts")
    shutil.rmtree(scripts)
    shutil.copytree(os.path.join(repo, "build", "vanilla", PACKS[0], "scripts"), scripts)
    print(f"worktree reset: {removed} add-on-only files deleted, port.py, tools/split and the stripped scripts copied in")


if __name__ == "__main__":
    main()
