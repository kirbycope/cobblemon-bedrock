"""port.egg_icon_name, the name pokemondb gives a species' icon: python -m unittest tools/test_spawn_egg_names.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import port  # noqa: E402


class EggIconName(unittest.TestCase):
    def test_plain_names_keep_their_slug(self):
        self.assertEqual(port.egg_icon_name("0001_bulbasaur"), "bulbasaur")
        self.assertEqual(port.egg_icon_name("1023_iron_crown"), "iron-crown")

    def test_hyphenated_names_get_their_hyphen_back(self):
        for folder, name in (("0772_typenull", "type-null"), ("0785_tapukoko", "tapu-koko"), ("0786_tapulele", "tapu-lele"),
                             ("0787_tapubulu", "tapu-bulu"), ("0788_tapufini", "tapu-fini"), ("1001_wochien", "wo-chien"),
                             ("1002_chienpao", "chien-pao"), ("1003_tinglu", "ting-lu"), ("1004_chiyu", "chi-yu"),
                             ("0250_hooh", "ho-oh"), ("0029_nidoranf", "nidoran-f"), ("0784_kommoo", "kommo-o")):
            self.assertEqual(port.egg_icon_name(folder), name)


if __name__ == "__main__":
    unittest.main()
