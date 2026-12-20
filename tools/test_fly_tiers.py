"""The ridden fliers' speed tiers: python -m unittest tools/test_fly_tiers.py

A ridden free-camera flier flies FLY_K times its flying_speed in blocks a tick, so each tier's flying_speed is its
speed over FLY_K. At 5.5 every flier flew twice its Java speed (a Charizard asked for 0.416 flew 0.84 on BDS)."""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402


class FlyTiers(unittest.TestCase):
    def setUp(self):
        self.groups, self.events = {}, {}
        port.air_riding_groups(self.groups, self.events)

    def test_factor_is_the_measured_one(self):
        self.assertAlmostEqual(port.FLY_K, 11.1)

    def test_each_tier_flies_at_its_speed(self):
        for n, speed in enumerate(port.FLY_TIERS):
            value = self.groups[f"cobblemon:fly_{n}"]["minecraft:flying_speed"]["value"]
            self.assertAlmostEqual(value * port.FLY_K, speed, places=3, msg=f"tier {n}")

    def test_tier_events_keep_one_tier_on(self):
        event = self.events["cobblemon:fly_3"]
        self.assertEqual(event["add"]["component_groups"], ["cobblemon:fly_3"])
        self.assertNotIn("cobblemon:fly_3", event["remove"]["component_groups"])
        self.assertEqual(len(event["remove"]["component_groups"]), len(port.FLY_TIERS) - 1)


if __name__ == "__main__":
    unittest.main()
