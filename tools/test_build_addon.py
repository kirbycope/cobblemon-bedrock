"""python -m unittest tools/test_build_addon.py: the downloads tools/build_addon.py makes and their names."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_addon  # noqa: E402


class Names(unittest.TestCase):
    def test_slug_drops_a_leading_cobblemon(self):
        self.assertEqual(build_addon.slug("Cobblemon Pokemon Badges"), "pokemon-badges")
        self.assertEqual(build_addon.slug("Mega Showdown"), "mega-showdown")
        self.assertEqual(build_addon.slug("Radical Gyms & Structures"), "radical-gyms-structures")

    def test_every_part_has_one_download(self):
        found = build_addon.archives()
        parts = build_addon.parts_json.load()["parts"]
        self.assertEqual(set(found), {"vanilla", "ex"} | set(parts))
        names = [name for name, _, _ in found.values()]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(found["vanilla"][0], "cobblemon-bedrock.mcaddon")
        self.assertEqual(found["ex"][0], "cobblemon-ex.mcaddon")
        self.assertTrue(all(n.startswith("cobblemon-") and n.endswith(".mcaddon") for n in names))

    def test_an_add_on_packs_its_own_folders(self):
        _, source, packs = build_addon.archives()["cobblemonrepel"]
        self.assertIsNone(source)
        self.assertEqual(packs, {"cobblemonrepel_behavior_pack": "development_behavior_packs/cobblemonrepel",
                                 "cobblemonrepel_resource_pack": "development_resource_packs/cobblemonrepel"})


if __name__ == "__main__":
    unittest.main()
