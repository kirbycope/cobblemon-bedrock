"""The shorter block rules (tools/block_rules.py) draw every block exactly as the long ones did.

    python -m unittest tools.test_block_rules
"""
import glob
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import block_rules
import check_block_permutations

FACING = ("south", "west", "north", "east")


def pot(broths=20):
    """A block like the campfire pot: a rule for every lid, broth and side together."""
    rules = []
    for lid in (True, False):
        for n in [None, *range(broths)]:
            for turn, side in enumerate(FACING):
                rules.append({"condition": f"q.block_state('t:lid') == {str(lid).lower()} && q.block_state('t:full') == {str(n is not None).lower()} && q.block_state('minecraft:cardinal_direction') == '{side}'"
                              + (f" && q.block_state('t:hi') == {n // 16} && q.block_state('t:lo') == {n % 16}" if n is not None else ""),
                              "components": {"minecraft:geometry": f"geometry.{'closed' if lid else 'open'}{'' if n is None else '_broth'}",
                                             "minecraft:material_instances": {"*": {"texture": "empty" if n is None else f"broth_{n}"}},
                                             "minecraft:transformation": {"rotation": [0, -90 * turn % 360, 0]}}})
    return {"description": {"identifier": "t:pot", "states": {"t:lid": [False, True], "t:full": [False, True], "t:hi": {"values": {"min": 0, "max": 1}}, "t:lo": {"values": {"min": 0, "max": 15}}},
                            "traits": {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"]}}},
            "components": dict(rules[0]["components"]), "permutations": rules}


def drawn(block, state):
    """The block's components in one state, by Bedrock's rule: every rule that matches, laid over the block's own in order."""
    out = dict(block["components"])
    for rule in block["permutations"]:
        if all((state[s] == value) == wanted for s, wanted, value in block_rules._parse(rule["condition"])): out.update(rule["components"])
    return out


class BlockRulesTest(unittest.TestCase):
    def test_pot_keeps_its_looks_in_fewer_rules(self):
        block = pot()
        new = block_rules.fewer_rules(block)
        self.assertLess(len(new), len(block["permutations"]) // 3)
        for lid in (False, True):
            for full in (False, True):
                for n in range(32):
                    for side in FACING:
                        state = {"t:lid": lid, "t:full": full, "t:hi": n // 16, "t:lo": n % 16, "minecraft:cardinal_direction": side}
                        self.assertEqual(drawn(block, state), drawn({**block, "permutations": new}, state), state)

    def test_the_states_stay(self):
        """A block placed before keeps its states, so only the rules may change."""
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "pot.json")
            with open(path, "w", encoding="utf-8") as file: json.dump({"format_version": "1.21.90", "minecraft:block": pot()}, file)
            before = check_block_permutations.count(folder)
            old, new, changed = block_rules.rewrite([folder])
            self.assertEqual(changed, 1); self.assertLess(new, old)
            self.assertEqual(check_block_permutations.count(folder), before)
            self.assertEqual(block_rules.rewrite([folder])[2], 0, "a second run finds nothing more to do")

    def test_a_later_rule_still_wins(self):
        block = {"description": {"identifier": "t:b", "states": {"t:a": [0, 1, 2], "t:b": [False, True]}}, "components": {"minecraft:light_emission": 0},
                 "permutations": [{"condition": "q.block_state('t:a') == 1", "components": {"minecraft:light_emission": 5}},
                                  {"condition": "q.block_state('t:a') == 1 && q.block_state('t:b')", "components": {"minecraft:light_emission": 5}},
                                  {"condition": "q.block_state('t:a') != 0 && !q.block_state('t:b')", "components": {"minecraft:light_emission": 9}},
                                  {"condition": "q.block_state('t:a') == 2 && q.block_state('t:b') == false", "components": {"minecraft:light_emission": 9}}]}
        new = block_rules.fewer_rules(block)
        for a in range(3):
            for b in (False, True): self.assertEqual(drawn({**block, "permutations": new}, {"t:a": a, "t:b": b}), drawn(block, {"t:a": a, "t:b": b}))

    def test_a_condition_it_cannot_read_is_left_alone(self):
        block = pot(); block["permutations"][0]["condition"] = "q.block_state('t:lo') > 3 || q.block_state('t:lid')"
        self.assertIsNone(block_rules.fewer_rules(block))

    def test_the_built_packs_need_no_rewrite(self):
        """port.py rewrites every pack's blocks, so a built tree has none left to shorten."""
        folders = [f for f in glob.glob(os.path.join(block_rules.PACKS, "*", "blocks")) if os.path.isdir(f)]
        if not folders: self.skipTest("the packs are not built")
        before, after, changed = block_rules.rewrite(folders, write=False)
        self.assertEqual(changed, 0, f"{before} rules could be {after}: run python tools/block_rules.py --write")


if __name__ == "__main__":
    unittest.main()
