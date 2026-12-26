"""Tests for the clip an icon is posed with (tools/render_portraits.py). The same Ogerpon was drawn holding its Teal Mask in
v2.0.27 and without it in v2.0.28: it has an idle clip for each mask, and the first one the disk listed was taken. Run:
python -m unittest tools.test_icon_pose"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_portraits as rp  # noqa: E402

GROUPS = ("ogerpon_teal", "ogerpon", "ogerpon_cornerstone")


class IconPose(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        pack = os.path.join(self.folder.name, "animations", "1017_ogerpon")
        os.makedirs(pack)
        for group in GROUPS:
            with open(os.path.join(pack, f"{group}.animation.json"), "w", encoding="utf-8") as file:
                json.dump({"animations": {f"animation.{group}.ground_idle": {"bones": {}}}}, file)
        for name, value in (("PACK", self.folder.name), ("POSERS", os.path.join(self.folder.name, "none")), ("POSER_FOLDERS", {})):
            patch = mock.patch.object(rp, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def clips(self, model, portrait=False):
        return [key for key, _ in rp.find_animations("1017_ogerpon", "ogerpon", portrait, model)["clips"]]

    def test_the_order_the_disk_lists_files_in_does_not_change_the_clip(self):
        listed = rp.glob.glob
        for order in (sorted, lambda files: sorted(files, reverse=True)):
            with mock.patch.object(rp.glob, "glob", lambda pattern, order=order: order(listed(pattern))):
                self.assertEqual(self.clips("geometry.ogerpon"), ["animation.ogerpon.ground_idle"])

    def test_a_form_takes_its_own_models_clip(self):
        self.assertEqual(self.clips("geometry.ogerpon_cornerstone"), ["animation.ogerpon_cornerstone.ground_idle"])

    def test_a_model_without_a_clip_takes_the_species(self):
        self.assertEqual(self.clips("geometry.ogerpon_other"), ["animation.ogerpon.ground_idle"])

    def test_a_poser_may_name_its_clip_without_quotes(self):
        posers = os.path.join(self.folder.name, "posers")
        os.makedirs(posers)
        for line in ("bedrock(ogerpon_teal, ground_idle)", "q.bedrock('ogerpon_teal', 'ground_idle')", "bedrock(ogerpon_teal, ground_idle, 1)"):
            with open(os.path.join(posers, "ogerpon.json"), "w", encoding="utf-8") as file:
                json.dump({"poses": {"standing": {"poseTypes": ["PROFILE", "PORTRAIT"], "animations": ["look", line]}}}, file)
            rp.use_posers({"1017_ogerpon": posers})
            for portrait in (False, True):
                self.assertEqual(self.clips("geometry.ogerpon", portrait), ["animation.ogerpon_teal.ground_idle"], line)


if __name__ == "__main__":
    unittest.main()
