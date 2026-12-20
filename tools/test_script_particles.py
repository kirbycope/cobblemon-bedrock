"""The hand-written scripts that spawn vanilla particles with Molang inputs give them those inputs."""
import glob
import os
import re
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = glob.glob(os.path.join(REPO, "src", "**", "*.js"), recursive=True)


class ElectricSpark(unittest.TestCase):
    """minecraft:electric_spark_particle reads variable.direction; spawned with no MolangVariableMap, every spark
    logged a Molang error in the content log (Fight or Flight's electric type puffs, Cobbleloots' hidden balls)."""

    def test_every_script_that_spawns_it_passes_a_direction(self):
        users = []
        for path in SCRIPTS:
            if path.endswith("_data.js"): continue
            with open(path, encoding="utf-8") as f: src = f.read()
            if "electric_spark_particle" not in src: continue
            users.append(path)
            self.assertIn("MolangVariableMap", src, path)
            self.assertIn('setVector3("variable.direction"', src, path)
            # every spawnParticle in such a file hands over a variable map, since the id may be the spark
            for call in re.findall(r"spawnParticle\(([^;]*?)\)\s*;", src):
                if "villager_angry" in call: continue
                self.assertGreaterEqual(call.count(","), 2, f"{os.path.basename(path)}: spawnParticle({call})")
        self.assertTrue(users, "no script spawns the spark any more; drop this test")


if __name__ == "__main__":
    unittest.main()
