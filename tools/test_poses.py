"""Which poser poses a species: python -m unittest tools/test_poses.py (needs the Cobblemon clone in java/)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import poses  # noqa: E402


class LegacyBedrockClips(unittest.TestCase):
    def test_bare_names_read_as_a_clip(self):
        # MissingMons' Klefki poser: "bedrock(klefki, ground_idle)", which Cobblemon's BedrockAnimationReferenceFactory
        # reads; taken as unknown, its ring arms stood straight out (Planet Minecraft, 19 Dec 2026)
        self.assertEqual(poses.json_animation("bedrock(klefki, ground_idle)"), ("bedrock", "klefki", "ground_idle"))
        self.assertEqual(poses.json_animation("bedrock(tapu_koko,battle_idle)"), ("bedrock", "tapu_koko", "battle_idle"))
        self.assertEqual(poses.json_animation("q.bedrock('klefki', 'ground_idle')"), ("bedrock", "klefki", "ground_idle"))

    def test_the_pose_states_get_the_clips(self):
        found = {"poses": [{"name": "standing", "types": {"STAND"}, "condition": "1", "parts": [], "blend": 0.5,
                            "animations": [(poses.json_animation("bedrock(klefki, ground_idle)"), None)]}], "parts": []}
        plan = poses.to_bedrock("0707_klefki", found, {"animation.klefki.ground_idle"}, {"head"}, "hover", True)
        self.assertIn("ground_idle", plan["keys"])
        self.assertTrue(plan["states"]["standing"].get("animations"))


@unittest.skipUnless(os.path.isdir(poses.POSERS), "Cobblemon's sources are not cloned into java/")
class PoserChoice(unittest.TestCase):
    def source(self, pokemon):
        return poses.poser(pokemon)["source"]

    def test_regional_poser_does_not_pose_a_kotlin_base_form(self):
        # the base Avalugg stood splayed in the Hisuian one's idle (Planet Minecraft, 1 Dec 2026)
        for pokemon, model in (("0713_avalugg", "AvaluggModel.kt"), ("0028_sandslash", "SandslashModel.kt"),
                               ("0103_exeggutor", "ExeggutorModel.kt"), ("0105_marowak", "MarowakModel.kt")):
            with self.subTest(pokemon=pokemon):
                self.assertTrue(self.source(pokemon).endswith(model))

    def test_the_regional_form_keeps_its_own_poser(self):
        # the Hisuian Avalugg splayed on AvaluggModel.kt's clips, so it is posed by avalugg_hisuian.json
        self.assertEqual([f for f, _ in poses.regional_posers("0713_avalugg")], ["hisuian"])
        self.assertEqual([f for f, _ in poses.regional_posers("0105_marowak")], ["alolan"])
        self.assertEqual(poses.regional_posers("0037_vulpix"), [])   # a base JSON poser: unchanged

    def test_a_form_plan_keeps_its_names_apart(self):
        (form, found), = poses.regional_posers("0713_avalugg")
        plan = poses.to_bedrock("0713_avalugg", found, set(), {"head"}, False, True, form=form)
        self.assertTrue(plan["pre_animation"][1].startswith("v.pose_hisuian = "))
        self.assertTrue(all(k.startswith("hisuian_pose_") for k in plan["keys"] if "pose_" in k))
        transitions = [t for s in plan["states"].values() for t in s["transitions"]]
        self.assertTrue(transitions and all("v.pose_hisuian ==" in next(iter(t.values())) for t in transitions))

    def test_base_json_poser_still_wins(self):
        self.assertTrue(self.source("0037_vulpix").endswith("posers/0037_vulpix/vulpix.json"))

    def test_form_posers_without_a_regional_suffix_still_pose(self):
        # male and female posers stand for the base form; a Kotlin model of the same name does not replace them
        self.assertIn("posers/0521_unfezant/", self.source("0521_unfezant"))
        self.assertIn("posers/0678_meowstic/", self.source("0678_meowstic"))


if __name__ == "__main__":
    unittest.main()
