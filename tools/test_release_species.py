"""The plain release run needs both data sources before writing shared tables."""
from pathlib import Path
import json
import tempfile
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import port


class ReleaseSpecies(unittest.TestCase):
    def test_one_empty_loot_table_for_scripted_drops(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp, "loot_tables", "entities")
            with (patch.object(port, "lootTablesBedrock", str(folder)), patch.object(port, "pokemons", ["a", "b"]),
                  patch.object(port, "fresh", lambda _: folder.mkdir(parents=True))):
                port.create_loot_tables()
            table = Path(tmp, port.POKEMON_LOOT_TABLE)
            self.assertEqual(list(folder.iterdir()), [table])
            self.assertEqual(json.loads(table.read_text()), {"pools": []})

    def test_wild_gem_has_floor_face_and_mature_stage(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(port, "featuresBedrock", tmp):
            port.write_wild_gem_cluster("fire")
            data = json.loads(Path(tmp, "gem_cluster_fire_wild.json").read_text())["minecraft:single_block_feature"]
            self.assertEqual(data["places_block"], {"name": "cobblemon:fire_gem_cluster",
                "states": {"minecraft:block_face": "up", "cobblemon:stage": 3}})
            self.assertEqual(data["may_attach_to"]["bottom"], port.DEEPSLATE_REPLACEABLES)
            self.assertFalse(data["may_attach_to"]["auto_rotate"])

    def test_clean_plain_run_fetches_both_before_merging_and_restores_state(self):
        calls = []
        def fetch(key):
            return lambda: calls.append(key)

        def check_path(path):
            self.assertEqual(calls, ["msd", "mm"])
            return True

        plain = set()
        with (patch.object(port, "PARTS", plain), patch.object(port, "pokemons", ["base"], create=True),
              patch.object(port, "get_mega_showdown", fetch("msd")), patch.object(port, "fetch_missingmons", fetch("mm")),
              patch.object(port.os.path, "isdir", check_path),
              patch.object(port, "merge_msd_species", fetch("forms")), patch.object(port, "merge_mm_additions", fetch("extra")),
              patch.object(port, "mm_species", return_value=["missing"]), patch.object(port, "species_for", return_value=True)):
            with port.every_species() as species:
                self.assertIn("base", species)
                self.assertIn("missing", species)
                self.assertIn("0646_kyurem", species)
                self.assertEqual(calls, ["msd", "mm", "forms", "extra"])
            self.assertIs(port.PARTS, plain)

    def test_missing_inputs_fail_the_build(self):
        with (patch.object(port, "get_mega_showdown"), patch.object(port, "fetch_missingmons"),
              patch.object(port.os.path, "isdir", return_value=False)):
            with self.assertRaisesRegex(FileNotFoundError, "Incomplete species sources"), port.every_species():
                self.fail("must not generate incomplete tables")
