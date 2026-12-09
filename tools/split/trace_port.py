"""Runs port.py with every step of its main() traced: which files in the two packs each step creates, changes or deletes,
and how long it takes. The split of the add-on into Cobblemon and its add-ons reads it to know which step makes what.

    cd <a checkout to run the port in>
    python <path to>/tools/split/trace_port.py [--fix] [--out trace]

Run it in a separate worktree when a Bedrock server holds this checkout's packs open (set PORT_IGNORE_SERVER=1 there).
It writes <out>/steps.jsonl (one line per step, as it finishes, so a run that dies part way still leaves its record),
<out>/files.json (each file and the steps that wrote it, in order) and, for the files many parts share, a copy after each
step that changed them under <out>/snapshots/<step number>_<step>/, so what each step added can be read by diffing them.
"""
import ast
import importlib.util
import inspect
import json
import os
import shutil
import sys
import time

ROOT = os.getcwd()
OUT = os.path.join(ROOT, sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else os.path.join(ROOT, "trace")
PACKS = ["development_behavior_packs/cobblemon", "development_resource_packs/cobblemon"]
# files every part adds to, kept after each step that changes them; a few species stand in for the 1,038 entity files
SHARED = ("textures/item_texture.json", "textures/terrain_texture.json", "textures/flipbook_textures.json",
          "sounds/sound_definitions.json", "sounds.json", "blocks.json", "texts/en_US.lang", "ui/_ui_defs.json",
          "ui/server_form.json", "manifest.json", "item_catalog/crafting_item_catalog.json")
SAMPLES = ("0025_pikachu", "0006_charizard", "0445_garchomp")


def snapshot():
    files = {}
    for pack in PACKS:
        stack = [os.path.join(ROOT, pack)]
        while stack:
            folder = stack.pop()
            try:
                entries = list(os.scandir(folder))
            except FileNotFoundError:
                continue
            for entry in entries:
                if entry.is_dir(follow_symlinks=False):
                    stack.append(entry.path)
                else:
                    st = entry.stat(follow_symlinks=False)
                    files[os.path.relpath(entry.path, ROOT).replace(os.sep, "/")] = (st.st_size, st.st_mtime_ns)
    return files


def keep(relative):
    inner = relative.split("/", 2)[2] if relative.count("/") >= 2 else relative
    return inner in SHARED or any(f"/{s}." in relative for s in SAMPLES)


def main():
    sys.path.insert(0, ROOT)
    args = sys.argv[1:]
    if "--out" in args:
        i = args.index("--out")
        del args[i:i + 2]
    sys.argv = ["port.py"] + args
    spec = importlib.util.spec_from_file_location("port", os.path.join(ROOT, "port.py"))
    port = importlib.util.module_from_spec(spec)
    sys.modules["port"] = port
    spec.loader.exec_module(port)
    # the functions main() calls, in order: every call in its body, those inside "if not fix_only:" too; part_on is the
    # gate round a part's steps, not a step
    steps = []
    for node in ast.walk(ast.parse(inspect.getsource(port.main))):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id not in steps and node.func.id != "part_on" \
                and inspect.isfunction(getattr(port, node.func.id, None)):
            steps.append(node.func.id)
    if os.path.isdir(OUT): shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, "snapshots"))
    log = open(os.path.join(OUT, "steps.jsonl"), "w", encoding="utf-8")
    writers = {}
    state = {"depth": 0, "before": snapshot(), "n": 0}

    def wrap(name, fn):
        def traced(*a, **kw):
            if state["depth"]:
                return fn(*a, **kw)
            state["depth"] += 1
            started = time.time()
            error = None
            try:
                return fn(*a, **kw)
            except BaseException as e:
                error = repr(e)
                raise
            finally:
                state["depth"] -= 1
                after = snapshot()
                before = state["before"]
                created = sorted(k for k in after if k not in before)
                deleted = sorted(k for k in before if k not in after)
                changed = sorted(k for k in after if k in before and after[k] != before[k])
                state["n"] += 1
                record = {"n": state["n"], "step": name, "seconds": round(time.time() - started, 2), "error": error,
                          "created": created, "changed": changed, "deleted": deleted}
                log.write(json.dumps(record) + "\n")
                log.flush()
                for k in created + changed:
                    writers.setdefault(k, []).append(name)
                    if keep(k):
                        target = os.path.join(OUT, "snapshots", f"{state['n']:03d}_{name}", k)
                        os.makedirs(os.path.dirname(target), exist_ok=True)
                        shutil.copyfile(os.path.join(ROOT, k), target)
                for k in deleted:
                    writers.setdefault(k, []).append(f"-{name}")
                state["before"] = after
                print(f"[trace] {state['n']:3d} {name}: {record['seconds']}s, +{len(created)} ~{len(changed)} -{len(deleted)}", flush=True)
        return traced

    for name in steps:
        setattr(port, name, wrap(name, getattr(port, name)))
    started = time.time()
    try:
        port.main()
    finally:
        log.close()
        with open(os.path.join(OUT, "files.json"), "w", encoding="utf-8") as f:
            json.dump(writers, f, indent=0, sort_keys=True)
        print(f"[trace] done in {round(time.time() - started)}s; {len(writers)} files written; {OUT}", flush=True)


if __name__ == "__main__":
    main()
