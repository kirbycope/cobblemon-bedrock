"""What .github/workflows/release.yml does, on this machine and one run after another: port.py with Mega Showdown on
and with MissingMons on, each in its own copy of the working tree, then the plain run here, the two packs cut from
their runs, Myths and Legends again, the block permutation check and every .mcaddon.

    python tools/release_local.py                     # the whole release, about three port.py runs long
    python tools/release_local.py --skip-runs         # cut and build from the runs already in build/runs
    python tools/release_local.py --parts missingmons # one add-on run only (the other's pack is left as it is)

Run it under the watchdog. Each copy holds the working tree's tracked files, uncommitted edits included, and links
to this checkout's java* clones rather than cloning them again. The packs it writes here are the release's.
"""
import argparse
import os
import shutil
import stat
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = ["mega_showdown", "missingmons"]


def is_link(path):
    """A symlink or, on Windows, a junction: removing one must never reach through it."""
    try: st = os.lstat(path)
    except FileNotFoundError: return False
    return stat.S_ISLNK(st.st_mode) or bool(getattr(st, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def clear(run):
    """Deletes a run's copy, unlinking its links to the java* clones first so rmtree cannot empty them."""
    if not os.path.isdir(run): return
    for name in os.listdir(run):
        path = os.path.join(run, name)
        if is_link(path): os.rmdir(path) if os.name == "nt" else os.unlink(path)
    shutil.rmtree(run)


def link(target, path):
    if os.name == "nt": subprocess.run(["cmd", "/c", "mklink", "/J", path, target], check=True, stdout=subprocess.DEVNULL)
    else: os.symlink(target, path)


def copy_tree(run):
    """The working tree's tracked files (as they are now, edits included), and links to the java* clones."""
    clear(run)
    files = subprocess.run(["git", "-C", ROOT, "ls-files", "-z"], check=True, capture_output=True).stdout.decode().split("\0")
    for rel in filter(None, files):
        source = os.path.join(ROOT, rel)
        if not os.path.isfile(source): continue   # deleted in the working tree
        os.makedirs(os.path.dirname(os.path.join(run, rel)), exist_ok=True)
        shutil.copy2(source, os.path.join(run, rel))
    for name in sorted(os.listdir(ROOT)):
        if name.startswith("java") and os.path.isdir(os.path.join(ROOT, name)): link(os.path.join(ROOT, name), os.path.join(run, name))


def port(cwd, parts):
    print(f"\n=== port.py, PORT_PARTS={parts}, in {cwd}", flush=True)
    env = dict(os.environ, PORT_PARTS=parts, PYTHONUNBUFFERED="1")
    subprocess.run([sys.executable, "port.py"], cwd=cwd, env=env, check=True)


def step(*args):
    print(f"\n=== {' '.join(args)}", flush=True)
    subprocess.run([sys.executable, *args], cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", nargs="+", choices=PARTS, default=PARTS, help="the add-ons to cut (default both)")
    parser.add_argument("--skip-runs", action="store_true", help="reuse build/runs and the packs already here")
    parser.add_argument("--keep", action="store_true", help="keep build/runs afterwards")
    args = parser.parse_args()
    runs = os.path.join(ROOT, "build", "runs")
    if not args.skip_runs:
        for part in args.parts:
            run = os.path.join(runs, f"run-{part}")
            copy_tree(run)
            port(run, part)
        port(ROOT, "vanilla")
    for part in args.parts:
        step("tools/split/cut_addon.py", "--part", part, "--run", os.path.join(runs, f"run-{part}"), "--vanilla", ".")
    step("-c", "import port; port.myths_and_legends_after_cuts()")
    step("tools/check_block_permutations.py")
    step("tools/build_addon.py", "--all")
    if not args.keep:
        for part in args.parts: clear(os.path.join(runs, f"run-{part}"))
    print("\nDone: cobblemon-*.mcaddon", flush=True)


if __name__ == "__main__":
    main()
