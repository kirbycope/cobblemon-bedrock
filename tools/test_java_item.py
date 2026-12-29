"""Java hat models as Bedrock geometry (tools/java_item.py): python -m unittest tools/test_java_item.py"""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import java_item as J

FACE = {"texture": "#0", "uv": [0, 0, 4, 2]}


def on_bedrock(xyz):
    """A Bedrock rotation's matrix in Java's space: x and y written the other way about, then x mirrored back."""
    return J.turn(-xyz[0], -xyz[1], xyz[2])


class Turns(unittest.TestCase):
    def test_angles_undo_turn(self):
        for xyz in ((10, 20, 30), (-170, 5, 60), (0, 0, -45), (30, 90, 0)):
            np.testing.assert_allclose(J.turn(*J.angles(J.turn(*xyz))), J.turn(*xyz), atol=1e-9)

    def test_a_display_turned_about_every_axis_keeps_its_turn(self):
        display = J.display_turn(26.67, 40.06, -23.98)   # the Staryu Clip's
        np.testing.assert_allclose(on_bedrock(J.bedrock(J.angles(display))), display, atol=1e-5)

    def test_one_axis_or_three(self):
        self.assertEqual(J.element_turn({"rotation": {"angle": 22.5, "axis": "z", "origin": [1, 2, 3]}}), ([0, 0, 22.5], [1, 2, 3]))
        self.assertEqual(J.element_turn({"rotation": {"x": -180, "y": -22.5, "z": 0, "origin": [1, 2, 3]}}), ([-180, -22.5, 0], [1, 2, 3]))
        self.assertEqual(J.element_turn({}), ([0, 0, 0], [8, 8, 8]))

    def test_a_tilt_is_mirrored_about_x_and_y_and_kept_about_z(self):
        # seen on a phone: the shell helmet's shell (x) and the lobaila's petals (z) against Java's
        for axis, tilt in (("x", [-45, 0, 0]), ("y", [0, -45, 0]), ("z", [0, 0, 45])):
            self.assertEqual(J.tilt({"rotation": {"angle": 45, "axis": axis, "origin": [8, 8, 8]}}), tilt)
        self.assertIsNone(J.tilt({"rotation": {"angle": 0, "axis": "y", "origin": [8, 8, 8]}}))
        self.assertIsNone(J.tilt({}))


class Geometry(unittest.TestCase):
    model = {"textures": {"0": "a:b"}, "elements": [{"from": [4, 0, 6], "to": [8, 2, 10], "faces": {"north": FACE, "up": {**FACE, "rotation": 90}}}],
             "display": {"head": {"translation": [2, 8, -4], "scale": [2, 1, 1]}}}

    def setUp(self):
        geometry, self.scale = J.hat_geometry("geometry.test", self.model, {"#0": 0})
        self.bones = {b["name"]: b for b in geometry["minecraft:geometry"][0]["bones"]}

    def test_worn_where_java_wears_it(self):
        hat = self.bones["hat_model"]
        self.assertEqual(hat["pivot"], [-0.625 * 2, 28 + 0.625 * 8, -0.625 * 4])
        self.assertEqual(self.scale, [2, 1, 1])
        # the box's right side in Java, x 8, is the model's centre: its left edge here, at the pivot
        self.assertEqual(hat["cubes"][0]["origin"], [-1.25, 33 - 0.625 * 8, -2.5 - 0.625 * 2])
        self.assertEqual(hat["cubes"][0]["size"], [2.5, 1.25, 2.5])

    def test_a_top_face_is_read_from_its_other_corner(self):
        uv = self.bones["hat_model"]["cubes"][0]["uv"]
        self.assertEqual(uv["north"], {"uv": [0, 0], "uv_size": [4, 2]})
        self.assertEqual(uv["up"], {"uv": [4, 2], "uv_size": [-4, -2], "uv_rotation": 90})

    def test_a_face_without_a_uv_takes_the_element_s_corners(self):
        self.assertEqual(J.face_uv("north", {}, (1, 2, 3), (5, 6, 7)), ([11, 10], [4, 4]))
        self.assertEqual(J.face_uv("up", {}, (1, 2, 3), (5, 6, 7)), ([5, 7], [-4, -4]))

    def test_no_bone_but_the_head_is_the_wearer_s(self):
        # the client gives an attachable's bone the place of the player's bone of the same name
        player = {"root", "waist", "body", "cape", "hat", "leftArm", "leftSleeve", "leftItem", "rightArm", "rightSleeve", "rightItem",
                  "jacket", "leftLeg", "leftPants", "rightLeg", "rightPants", "helmet"}
        self.assertFalse(player & set(self.bones))

    def test_held_about_its_middle(self):
        cube = self.bones["held"]["cubes"][0]
        self.assertEqual([round(o + s / 2, 3) for o, s in zip(cube["origin"], cube["size"])], [0, 24, 0])


if __name__ == "__main__":
    unittest.main()
