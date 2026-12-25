"""create_mixer_ui() (port.py) on a tree with no CobbleCuisine clone yet, which is what a release starts from:

    python -m unittest discover -s tools -p "test_*.py"
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402


class MixerScreen(unittest.TestCase):
    def test_the_screen_is_written_when_the_source_is_not_cloned_yet(self):
        with tempfile.TemporaryDirectory() as folder:
            clone, textures, scripts = (f"{folder}/{name}" for name in ("clone", "ui", "scripts"))
            os.makedirs(textures)
            os.makedirs(scripts)

            def fetch():
                gui = f"{clone}/src/main/resources/assets/cobblecuisine/textures/gui"
                os.makedirs(gui)
                for colour in port.CC_MIXER_COLOURS:
                    Image.new("RGBA", (256, 256), (90, 90, 90, 255)).save(f"{gui}/mixer_{colour}.png")
                return f"{clone}/src/main/resources"

            # every folder written is a temporary one, so a Bedrock server running beside the test holds none of them open
            with mock.patch.multiple(port, CC_FOLDER=clone, uiTextures=textures, scriptsBedrock=scripts, cc_source=fetch,
                                     refuse_while_server_runs=lambda: None):
                ui = port.create_mixer_ui()
            self.assertIn("cobblemon_mixer", ui)
            self.assertIn("cbm:mixer", str(ui["cobblemon_mixer"]["bindings"]))
            self.assertTrue(os.path.exists(f"{scripts}/mixer_layout.js"))
            for colour in port.CC_MIXER_COLOURS:
                self.assertTrue(os.path.exists(f"{textures}/mixer/base_{port.CC_MIXER_CODES[colour]}.png"))


if __name__ == "__main__":
    unittest.main()
