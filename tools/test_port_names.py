"""port.py's module-level names, each defined once, so a new table cannot replace an older one of the same name
(v2.0.19's first release run died when the add-on screen slots took ADDON_SLOTS from the held and display slots):
python -m unittest tools/test_port_names.py"""
import ast
import collections
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402

# defined more than once before this test was written; each later copy is the one that runs
KNOWN = {"create_water_platform", "STAT_KEYS"}


class PortNames(unittest.TestCase):
    def test_each_module_level_name_is_defined_once(self):
        with open(os.path.join(ROOT, "port.py"), encoding="utf-8") as file: tree = ast.parse(file.read())
        lines = collections.defaultdict(list)
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.ClassDef)): lines[node.name].append(node.lineno)
            elif isinstance(node, ast.Assign):
                for target in node.targets:
                    if isinstance(target, ast.Name): lines[target.id].append(node.lineno)
        twice = {name: at for name, at in lines.items() if len(at) > 1 and name not in KNOWN}
        self.assertEqual(twice, {})

    def test_the_slot_tables_keep_their_own_names(self):
        self.assertEqual(set(port.ADDON_SLOTS), {"held", "display"})
        self.assertEqual(port.ADDON_SCREEN_SLOTS, (port.ADDON_SCREENS, port.ADDON_SCREENS_NAV, port.ADDON_SCREENS_CARD))


if __name__ == "__main__":
    unittest.main()
