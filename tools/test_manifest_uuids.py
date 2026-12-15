"""Every pack's UUIDs are its own (issue 97): python -m unittest tools/test_manifest_uuids.py"""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import port  # noqa: E402

with open(os.path.join(ROOT, "tools", "split", "parts.json"), encoding="utf-8") as file:
    PARTS = json.load(file)


class ManifestUuids(unittest.TestCase):
    def test_no_two_packs_share_a_uuid(self):
        packs = {"vanilla": PARTS["vanilla"]["uuids"], "ex": PARTS["ex"]["uuids"]}
        packs.update({pid: part["uuids"] for pid, part in PARTS["parts"].items() if "uuids" in part})
        seen = {}
        for pack, ids in packs.items():
            for key, uuid in ids.items():
                self.assertNotIn(uuid, seen, f"{pack} {key} is also {seen.get(uuid)}")
                seen[uuid] = f"{pack} {key}"

    def test_cobblemon_script_module_is_its_own(self):
        with tempfile.TemporaryDirectory() as folder:
            with open(f"{folder}/manifest.json", "w", encoding="utf-8") as file:
                json.dump({"header": {"version": [2, 0, 6]}, "modules": [{"type": "data", "uuid": "x"},
                           {"type": "script", "uuid": PARTS["ex"]["uuids"]["behavior_script"]}]}, file)
            saved, port.behaviorPack = port.behaviorPack, folder
            try:
                port.ensure_script_module()
            finally:
                port.behaviorPack = saved
            with open(f"{folder}/manifest.json", encoding="utf-8") as file:
                scripts = [m["uuid"] for m in json.load(file)["modules"] if m["type"] == "script"]
        self.assertEqual(scripts, [PARTS["vanilla"]["uuids"]["behavior_script"]])


if __name__ == "__main__":
    unittest.main()
