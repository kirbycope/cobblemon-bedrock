"""The Trainer's Bag's pockets in a release: python -m unittest tools/test_bag_data.py

A release's plain run writes the bag before Mega Showdown's packs are there, so port.after_cuts() writes the bag's data
again. v2.0.31's first dry run did not, and its bag had no pocket for a Mega Stone and did not know the DNA Splicer keeps
data. Reads the built packs and the mods' tags in the java folders.
"""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port


def written(ids):
    """The pockets by name and the items that keep data, as write_bag_data writes them for packs with these items."""
    with tempfile.TemporaryDirectory() as folder, mock.patch.object(port, "addon_packs", lambda pid: (folder, folder)), \
            mock.patch.object(port, "every_pack_item_ids", lambda: ids), contextlib.redirect_stdout(io.StringIO()):
        os.mkdir(f"{folder}/scripts")
        port.write_bag_data()
        with open(f"{folder}/scripts/bag_data.js", encoding="utf-8") as file: text = file.read()
    pockets = {p["id"]: p for p in (json.loads(line.strip().rstrip(",")) for line in text.splitlines() if line.startswith("    {"))}
    return pockets, json.loads(re.search(r"KEEPS_DATA = (\[.*?\]);", text).group(1))


class BagData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ids = port.every_pack_item_ids()
        cls.plain = {i for i in cls.ids if not i.startswith("mega_showdown:")}
        assert cls.plain != cls.ids, "Mega Showdown's packs are not built here"

    def test_the_cut_packs_items_get_their_pocket(self):
        before, _ = written(self.plain)
        after, keeps = written(self.ids)
        self.assertNotIn("mega_showdown:abomasite", before["mega"]["items"])
        self.assertIn("mega_showdown:abomasite", after["mega"]["items"])
        self.assertEqual(after["mega"]["icon"], "mega_showdown:keystone")
        self.assertEqual([i for i in port.BAG_KEEPS_DATA if i not in keeps], [])

    def test_the_release_writes_them_after_the_cuts(self):
        steps = []
        names = ("write_addon_manifests", "myths_and_legends_after_cuts", "create_languages", "write_bag_data")
        with contextlib.ExitStack() as stack:
            for name in names: stack.enter_context(mock.patch.object(port, name, lambda *a, _name=name, **k: steps.append(_name)))
            port.after_cuts()
        self.assertIn("write_bag_data", steps)
        self.assertLess(steps.index("myths_and_legends_after_cuts"), steps.index("write_bag_data"))   # it writes items too

    def test_a_missing_source_stops_the_port(self):
        with mock.patch.object(port, "cobblemonResources", f"{ROOT}/no-such-folder"), self.assertRaises(AssertionError):
            port.bag_pockets(port.bag_source())


if __name__ == "__main__":
    unittest.main()
