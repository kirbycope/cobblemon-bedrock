"""The FTUE's pick of the server's LAN tile: python -m unittest tools/test_ftue_join.py

The lines are the OCR of the Play screen from the 19 December 2026 run that joined a family member's LAN game."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "..", ".claude", "skills", "ftue")]
try:
    import ftue_playbook  # noqa: E402
except ImportError as e:   # the runner's own imports (vgamepad, pydirectinput) are missing on this machine
    ftue_playbook = None
    reason = str(e)

NAME = "ftue-20261219-155443"
# (x, y, w, h, text): our tile on the left, a friend's LAN world in the middle, a local world on the right
PLAY = [(55, 690, 372, 34, NAME), (55, 730, 420, 34, "Dedicated Server's world"),
        (672, 690, 140, 34, "My World"), (672, 730, 412, 34, "BlueStarLord488's world"),
        (1290, 690, 140, 34, "My World"), (1290, 730, 156, 34, "12/19/26")]


@unittest.skipIf(ftue_playbook is None, "ftue runner not importable")
class ServerTile(unittest.TestCase):
    def test_picks_the_server_world_by_name(self):
        self.assertEqual(ftue_playbook.server_tile(PLAY, NAME), (241, 707))

    def test_focus_outline_hiding_the_subtitle_still_picks_it(self):
        focused = [line for line in PLAY if line[4] != "Dedicated Server's world"]
        self.assertEqual(ftue_playbook.server_tile(focused, NAME), (241, 707))

    def test_never_picks_another_lan_game(self):
        self.assertIsNone(ftue_playbook.server_tile(PLAY, "My World"))

    def test_none_when_the_name_is_not_on_screen(self):
        self.assertIsNone(ftue_playbook.server_tile(PLAY[2:], NAME))

    def test_no_name_picks_nothing(self):
        self.assertIsNone(ftue_playbook.server_tile(PLAY, ""))


if __name__ == "__main__":
    unittest.main()
