"""port.fix_molang on what Cobblemon's clips carry: python -m unittest tools/test_fix_molang.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import port  # noqa: E402


class UnknownNames(unittest.TestCase):
    def test_an_unset_variable_reads_0_and_the_rest_stays(self):
        # Frillish's head scale (sf is set nowhere): dropped whole it was 0 and the head vanished (Planet Minecraft, 1 Dec 2026)
        self.assertEqual(port.fix_molang("1 -0.0125*math.sin(q.anim_time*90*sf-130)"), "1 -0.0125*math.sin(q.anim_time*90*0-130)")
        self.assertEqual(port.fix_molang("-35+ 2*math.sin(q.anim_time*90*sf*2-45-90)"), "-35+ 2*math.sin(q.anim_time*90*0*2-45-90)")

    def test_a_name_that_only_contains_the_unknown_one_is_left_alone(self):
        self.assertEqual(port.fix_molang("math.sin(q.anim_time*speed*90)*q.modified_move_speed"),
                         "math.sin(q.anim_time*0*90)*q.modified_move_speed")

    def test_a_quoted_name_is_no_identifier(self):
        self.assertEqual(port.fix_molang("q.property('cobblemon:tail') > 1 ? 0 : 1"), "q.property('cobblemon:tail') > 1 ? 0 : 1")

    def test_a_cobblemon_query_on_an_unknown_argument_reads_0(self):
        self.assertEqual(port.fix_molang("0.25+math.round(q.r.pitch_change(o)-0.7)*0.25"), "0.25+math.round(0-0.7)*0.25")


if __name__ == "__main__":
    unittest.main()
