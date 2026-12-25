"""Rewrites a block's permutations into the fewest rules that draw the same block.

Every entry of a block's "permutations" list is kept in memory by the server and by the game showing the world, and a
phone hosting its own world is both. A rule that names a whole look (this lid, this broth, facing this way) multiplies
those states together: a campfire pot had 656 rules, 14 pots 9,184. Bedrock lays every matching rule's components over
the block's own, each component on its own, so the same looks come from one short set of rules a component, over only
the states that component changes with: 4 for the way it faces, 3 for its shape, 97 for the broth.

The states stay as they are, so blocks already placed in a world keep theirs. Each rewrite is checked: every combination
of the states must give exactly the components it gave before, or the rewrite is refused.

    python tools/block_rules.py            # what a rewrite of every behavior pack's blocks would save, changing nothing
    python tools/block_rules.py --write    # rewrites them, as port.py does before it counts the block states
"""
import argparse
import glob
import itertools
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKS = os.path.join(ROOT, "development_behavior_packs")

_TERM = re.compile(r"^!?\s*(?:q|query)\.block_state\('([^']+)'\)\s*(?:(==|!=)\s*('[^']*'|true|false|-?\d+(?:\.\d+)?))?$")
_SIDES = ["down", "up", "north", "south", "east", "west"]
_TRAIT_VALUES = {"minecraft:cardinal_direction": ["south", "north", "east", "west"], "minecraft:facing_direction": _SIDES,
                 "minecraft:block_face": _SIDES, "minecraft:vertical_half": ["bottom", "top"],
                 **{f"minecraft:connection_{d}": [False, True] for d in ("north", "east", "south", "west")}}


def _key(value):
    """A state's value as a key: True is not 1, and 2.0 is 2."""
    return value if isinstance(value, (bool, str)) else float(value)


def _parse(condition):
    """[(state, wanted, value)] for a condition that is state tests joined by &&, or None for any other."""
    if not isinstance(condition, str): return None
    terms = []
    for part in condition.split("&&"):
        part = part.strip()
        if part.startswith("(") and part.endswith(")"): part = part[1:-1].strip()
        match = _TERM.match(part)
        if not match or (part.startswith("!") and match[2]): return None
        state, operator, text = match[1], match[2] or "==", match[3] or "true"
        value = text[1:-1] if text[0] == "'" else text == "true" if text in ("true", "false") else float(text)
        terms.append((state, (operator == "==") != part.startswith("!"), value))
    return terms


def state_values(description):
    """{state: its values} for a block, its traits' states among them, or None when a trait is not known here."""
    states = {}
    for state, values in (description.get("states") or {}).items():
        states[state] = values if isinstance(values, list) else list(range(values["values"]["min"], values["values"]["max"] + 1))
    for trait, config in (description.get("traits") or {}).items():
        for state in config.get("enabled_states", []):
            if state == "minecraft:multi_block_part": states[state] = list(range(config.get("parts", 2)))
            elif state in _TRAIT_VALUES: states[state] = _TRAIT_VALUES[state]
            else: return None
    return states


def looks(block, over=None):
    """(states, {component: {values of those states: the component as text, or None}}): what every combination of the
    states a block's rules name (or of the states in over) gives. None when a rule is beyond this reading."""
    states = state_values(block["description"])
    rules = [(_parse(p.get("condition")), {c: json.dumps(v, sort_keys=True) for c, v in p["components"].items()}) for p in block.get("permutations", [])]
    if states is None or any(terms is None or any(s not in states for s, _, _ in terms) for terms, _ in rules): return None
    named = over or sorted({s for terms, _ in rules for s, _, _ in terms})
    components = sorted({c for _, given in rules for c in given})
    own = {c: json.dumps(block["components"][c], sort_keys=True) if c in block["components"] else None for c in components}
    out = {c: {} for c in components}
    for values in itertools.product(*([_key(v) for v in states[s]] for s in named)):
        state, now = dict(zip(named, values)), dict(own)
        for terms, given in rules:
            if all((state[s] == value) == wanted for s, wanted, value in terms): now.update(given)
        for c in components: out[c][values] = now[c]
    return named, out


def _split(names, table):
    """[(((state, value), ...), component)]: the shortest rules for one component's table that name one state at a time."""
    if len(set(table.values())) == 1: return [((), next(iter(table.values())))]
    best = None
    for i, name in enumerate(names):
        rows = []
        for value in dict.fromkeys(key[i] for key in table):
            part = {key[:i] + key[i + 1:]: v for key, v in table.items() if key[i] == value}
            rows += [(((name, value),) + rule, v) for rule, v in _split(names[:i] + names[i + 1:], part)]
        if best is None or len(rows) < len(best): best = rows
    return best


def _test(state, value):
    text = f"'{value}'" if isinstance(value, str) else str(value).lower() if isinstance(value, bool) else f"{value:g}"
    return f"q.block_state('{state}') == {text}"


def fewer_rules(block):
    """The block's permutations as fewer rules giving the same block in every state, or None when there are none."""
    before = looks(block) if block.get("permutations") else None
    if not before: return None
    named, tables = before
    rules = {}
    for component, table in tables.items():
        names = list(named)
        for name in named:   # a state this component never changes with is left out
            i, rest = names.index(name), {}
            if all(rest.setdefault(key[:i] + key[i + 1:], v) == v for key, v in table.items()): names, table = names[:i] + names[i + 1:], rest
        own = json.dumps(block["components"][component], sort_keys=True) if component in block["components"] else None
        for rule, value in _split(names, table):
            if value == own: continue
            if value is None or not rule: return None   # nothing takes a component away again, and a rule needs a state
            rules.setdefault(tuple(sorted(rule)), {})[component] = json.loads(value)
    if len(rules) >= len(block["permutations"]): return None
    new = [{"condition": " && ".join(_test(s, v) for s, v in rule), "components": given} for rule, given in rules.items()]
    after = looks({**block, "permutations": new}, named)
    if {c: t for c, t in after[1].items()} != {c: t for c, t in tables.items() if c in after[1]} or \
            any(len(set(t.values())) > 1 for c, t in tables.items() if c not in after[1]):
        raise ValueError(f"{block['description']['identifier']}: the shorter rules draw another block")
    return new


def rewrite(folders=None, write=True):
    """(rules before, rules after, blocks rewritten) over every block JSON in the folders, by default every behavior
    pack's blocks/."""
    folders = folders or [os.path.join(PACKS, pack, "blocks") for pack in sorted(os.listdir(PACKS))]
    before = after = changed = 0
    for path in (p for folder in folders for p in sorted(glob.glob(f"{glob.escape(folder)}/**/*.json", recursive=True))):
        with open(path, encoding="utf-8-sig") as file: data = json.load(file)
        block = data.get("minecraft:block")
        if not block or not block.get("permutations"): continue
        new = fewer_rules(block)
        before += len(block["permutations"]); after += len(new or block["permutations"])
        if not new: continue
        changed += 1
        if write:
            block["permutations"] = new
            with open(path, "w", encoding="utf-8") as file: file.write(json.dumps(data, indent=2))
    return before, after, changed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--write", action="store_true", help="rewrite the files")
    parser.add_argument("folders", nargs="*", help="blocks folders, by default every behavior pack's")
    args = parser.parse_args()
    before, after, changed = rewrite(args.folders, args.write)
    print(f"Block rules: {before:,} -> {after:,} in {changed} blocks{'' if args.write else ' (nothing written)'}.")
