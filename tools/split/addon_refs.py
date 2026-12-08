"""Lists the places a Cobblemon-only port run (PORT_PARTS=vanilla) still reaches an add-on's sources.

    python tools/split/addon_refs.py [port.py]

Add-on names: module-level assignments whose value names a java_<mod> folder (not Cobblemon's own java/) or one of the
datapack folders, every module-level name assigned from one of those, transitively, and any such folder written into a
function's own f-string. A function is reachable when main() calls it outside a part_on(...) gate, or a reachable
function does. Code under "if part_on(...):" (the body; the else runs) and the true side of "x if part_on(...) else y"
is not counted; an early "if not part_on(...): return" is not understood, so a function guarded that way is still
listed, and each place listed is read to see whether it runs.
"""
import ast
import os
import re
import sys

SEED = re.compile(r"\{pwd\}/(java_[a-z0-9_]+|radical_gyms|rct_trainers|legendary_encounters)")


def gated(test):
    return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "part_on" for n in ast.walk(test))


def walk_ungated(node):
    """Like ast.walk, skipping what a part_on gate guards."""
    stack = [node]
    while stack:
        n = stack.pop()
        yield n
        if isinstance(n, ast.If) and gated(n.test):
            stack.extend(n.orelse)
            continue
        if isinstance(n, ast.IfExp) and gated(n.test):
            stack.append(n.orelse)
            continue
        if isinstance(n, ast.BoolOp) and isinstance(n.op, ast.And) and gated(n.values[0]):
            continue
        stack.extend(ast.iter_child_nodes(n))


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "port.py")
    src = open(path, encoding="utf-8").read()
    tree = ast.parse(src)
    addon = set()
    assigns = []
    for node in tree.body:
        if isinstance(node, ast.Assign):
            names = [t.id for t in node.targets if isinstance(t, ast.Name)]
            text = ast.unparse(node.value)
            assigns.append((names, node.value, text))
            if SEED.search(text): addon.update(names)
    changed = True
    while changed:
        changed = False
        for names, value, _ in assigns:
            if set(names) <= addon: continue
            used = {n.id for n in ast.walk(value) if isinstance(n, ast.Name)}
            if used & addon:
                addon.update(names); changed = True
    funcs = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    calls, refs = {}, {}
    for name, fn in funcs.items():
        c, r = set(), {}
        for n in walk_ungated(fn):
            if isinstance(n, ast.Name):
                if n.id in funcs and n.id != name: c.add(n.id)
                if n.id in addon: r.setdefault(n.id, []).append(n.lineno)
            elif isinstance(n, ast.JoinedStr) and SEED.search(ast.unparse(n)):
                r.setdefault(SEED.search(ast.unparse(n)).group(1), []).append(n.lineno)
        calls[name], refs[name] = c, r
    reach, todo = set(), ["main"]
    while todo:
        f = todo.pop()
        if f in reach: continue
        reach.add(f)
        todo.extend(calls.get(f, ()))
    print(f"{len(addon)} add-on names, {len(reach)} functions reachable from main() in a Cobblemon-only run\n")
    hits = 0
    for name in sorted(reach, key=lambda f: funcs[f].lineno):
        if refs[name]:
            hits += 1
            where = ", ".join(f"{k} ({', '.join(map(str, sorted(set(v))))})" for k, v in sorted(refs[name].items()))
            print(f"{name} [{funcs[name].lineno}]: {where}")
    # module-level code outside functions (runs on import, whatever the parts)
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom)): continue
        if isinstance(node, ast.Assign) and all(isinstance(t, ast.Name) and t.id in addon for t in node.targets): continue
        used = sorted({n.id for n in walk_ungated(node) if isinstance(n, ast.Name) and (n.id in addon or n.id in funcs and refs.get(n.id))})
        if used:
            hits += 1
            print(f"<module> [{node.lineno}]: {', '.join(used)}")
    print(f"\n{hits} place(s)")


if __name__ == "__main__":
    main()
