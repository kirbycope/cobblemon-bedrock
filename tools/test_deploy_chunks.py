"""BDS terrain generation is opt-in and independent of the world's pack stack."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools import deploy


class TerrainSettings(unittest.TestCase):
    def test_existing_deploy_commands_leave_properties_alone(self):
        for args in ([], ["--vanilla"], ["--no-restart", "--no-compose"]):
            self.assertIsNone(deploy.chunk_setting(args))
            deploy.configure_chunks("does-not-need-to-exist", deploy.chunk_setting(args))

    def test_switch_both_ways_without_touching_other_settings(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "server.properties"
            for newline in (b"\n", b"\r\n"):
                original = newline.join([b"# client-side-chunk-generation-enabled=false",
                                         b"view-distance=32", b"client-side-chunk-generation-enabled=true",
                                         b"server-name=Pok\xc3\xa9mon", b"tick-distance=4"])
                path.write_bytes(original)
                for args in (["--server-chunks"], ["--vanilla", "--server-chunks", "--no-restart"]):
                    deploy.configure_chunks(path, deploy.chunk_setting(args))
                    self.assertEqual(path.read_bytes(), original.replace(b"enabled=true", b"enabled=false"))
                deploy.configure_chunks(path, deploy.chunk_setting(["--allow-client-chunks"]))
                self.assertEqual(path.read_bytes(), original)

    def test_refuse_conflicting_requests_or_unknown_property_file(self):
        with self.assertRaises(SystemExit):
            deploy.chunk_setting(["--server-chunks", "--allow-client-chunks"])
        with TemporaryDirectory() as folder:
            path = Path(folder) / "server.properties"
            for data in (b"view-distance=32\n", b"client-side-chunk-generation-enabled=maybe\n",
                         b"client-side-chunk-generation-enabled=true\n" * 2):
                path.write_bytes(data)
                with self.assertRaises(SystemExit):
                    deploy.configure_chunks(path, False)
                self.assertEqual(path.read_bytes(), data)
