"""Natural pool and radius survive Bedrock structure placement as block states."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nbt_to_mcstructure as n


class NaturalHabitats(unittest.TestCase):
    def test_saved_ids_fit_and_round_trip(self):
        block = {"description": {"states": {}}, "components": {}}
        n.configure_habitat(block)
        pools = {pool: {} for pool, _ in n.NATURAL_HABITATS}
        n.register_habitats(pools)
        self.assertEqual(len(set(n.NATURAL_HABITATS)), len(n.NATURAL_HABITATS))
        for pool, radius in n.NATURAL_HABITATS:
            config = {"SpawningStyle": "cobblemon:natural", "PoolId": "cobblemon:" + pool,
                      "RangeOfInfluence": radius, "ReplaceSpawns": 1}
            states = n.habitat_states(config)
            low, high = [states["cobblemon:pool_" + key].value for key in ("low", "high")]
            self.assertIn(low, block["description"]["states"]["cobblemon:pool_low"])
            self.assertIn(high, block["description"]["states"]["cobblemon:pool_high"])
            self.assertIn([low + 16 * high, radius], pools[pool]["natural"])
        self.assertEqual(pools["exposed_geode"]["natural"], [[18, 16]])
        self.assertEqual(n.habitat_states({"SpawningStyle": "cobblemon:activated"}), {})

    def test_preserve_individual_blocks_even_if_they_share_a_palette_entry(self):
        habitat = "cobblemon:habitat_block"
        template = {"size": [3, 1, 1], "palette": [{"Name": habitat}], "blocks": [
            {"state": 0, "pos": [i, 0, 0], "nbt": {"SpawningStyle": "cobblemon:natural",
             "PoolId": "cobblemon:abandoned_fortress", "RangeOfInfluence": radius, "ReplaceSpawns": 1}}
            for i, radius in enumerate((16, 20))] + [{"state": 0, "pos": [2, 0, 0]}]}
        with TemporaryDirectory() as temp, patch.object(n, "PACK_BLOCKS", {"habitat_block"}):
            dest = str(Path(temp) / "demo.mcstructure")
            n.convert(template, dest, invalid=set())
            s = n.read_nbt(Path(dest).read_bytes(), little=True)["structure"]
            palette = s["palette"]["default"]["block_palette"]
            blocks = [palette[i]["states"].get("cobblemon:pool_low", 0) for i in s["block_indices"][0]]
            self.assertEqual(blocks, [1, 2, 0])
            # A structure processor can deliberately replace excess habitat blocks.
            rule = {"limit": 1, "rules": [(habitat, {}, 1, ("minecraft:stone", {}, None))]}
            n.convert(template, dest, invalid=set(), processors=[rule])
            s = n.read_nbt(Path(dest).read_bytes(), little=True)["structure"]
            palette = s["palette"]["default"]["block_palette"]
            self.assertEqual(sum(palette[i]["name"] == habitat for i in s["block_indices"][0]), 2)
