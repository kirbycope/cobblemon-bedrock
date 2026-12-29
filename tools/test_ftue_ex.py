import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import Mock, patch

if __package__:
    from . import ftue_ex as ex
else:
    import ftue_ex as ex


class ExRoute(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_catalog_and_coverage(self):
        rows = ex.plan()
        self.assertTrue(all(r["action"] and r["expect"] and r["status"] == "untested" for r in rows.values()))
        self.assertIn("Reopen", rows["trainersbag"]["action"])
        self.assertIn("hat", rows["cobblehats"]["action"].lower())
        parts = json.loads(ex.PARTS.read_text(encoding="utf-8"))
        parts["parts"]["new_pack"] = {"extracted": True, "name": "New"}
        path = self.root / "parts.json"
        path.write_text(json.dumps(parts))
        with self.assertRaisesRegex(ValueError, "new_pack"):
            ex.plan(path)

    def test_checks_real_imports_and_files(self):
        path = self.root / "ex.mcaddon"
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("bp/scripts/ex.js", "\n".join(f'import "./addons/{k}/main.js";' for k in ex.plan()))
            for key in ex.plan():
                if key != "cobblefurnies":
                    z.writestr(f"bp/scripts/addons/{key}/main.js", "export {};")
        with self.assertRaisesRegex(ValueError, "cobblefurnies"):
            ex.check_archive(path)
        with zipfile.ZipFile(path, "a") as z:
            z.writestr("bp/scripts/addons/cobblefurnies/main.js", "export {};")
        ex.check_archive(path)
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("bp/scripts/main.js", "")
        with self.assertRaisesRegex(ValueError, "entry point"):
            ex.check_archive(path)

    def test_observations_are_independent(self):
        shot = self.root / "capture.png"
        record = dict(status="pass", observed="Hat equipped", evidence=[shot.name])
        with self.assertRaisesRegex(ValueError, "evidence"):
            ex.write(self.root, {"cobblehats": record})
        shot.write_bytes(b"test")
        counts = ex.write(self.root, {"cobblehats": record, "pokerus": dict(status="blocked", observed="No infection")})
        self.assertEqual(counts, {"pass": 1, "blocked": 1, "fail": 0, "untested": len(ex.plan()) - 2})
        self.assertIn("Hat equipped", (self.root / "ex-report.md").read_text(encoding="utf-8"))
        saved = json.loads((self.root / "ex-results.json").read_text())
        self.assertEqual(saved["pokeclothing"]["status"], "untested")
        for files in ([], [str(ex.PARTS)]):
            with self.assertRaisesRegex(ValueError, "evidence"):
                ex.report(self.root, {"cobblehats": dict(record, evidence=files)})

    def test_resume_and_validate_before_replacing(self):
        (self.root / "proof.log").write_text("capture")
        ex.record(self.root, "trainersbag", "pass", "Reopened", ["proof.log"])
        ex.record(self.root, "pokerus", "blocked", "No infected party member", [])
        with self.assertRaisesRegex(ValueError, "evidence"):
            ex.record(self.root, "trainersbag", "fail", "Missing stack", ["missing.png"])
        counts = ex.write(self.root, ex.recorded(self.root))
        self.assertEqual((counts["pass"], counts["blocked"]), (1, 1))
        self.assertEqual(ex.recorded(self.root)["trainersbag"]["observed"], "Reopened")


class ExController(unittest.TestCase):
    def setUp(self):
        tools = Path(__file__).resolve().parent
        with patch.object(sys, "path", [str(tools), str(tools.parents[1] / ".agents/skills/ftue"), *sys.path]):
            try:
                import ftue_playbook
            except ImportError as error:
                self.skipTest(f"Windows FTUE runner unavailable: {error}")
        self.book = ftue_playbook
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.t = Mock(dir=temp.name, data={"player": "Trainer"}, current_shots=[])

        def shot(name):
            path = self.folder / (name + ".png")
            path.write_bytes(b"shot")
            self.t.current_shots.append(path.name)
            return str(path)
        self.t.client.shot.side_effect = shot
        sleeper = patch.object(self.book.time, "sleep")
        sleeper.start()
        self.addCleanup(sleeper.stop)

    def test_toggle_sneak_and_bag_ocr(self):
        # Pixel font as read in the PC screenshots. The stack is dark until highlighted.
        panel = [(10, 110, 1900, 35, "Inventory [7,trainersbag:trainers_bag]"),
                 (440, 200, 550, 30, "Trainer'sBa9-FokeBals"), (1280, 920, 190, 40, "Settings")]
        self.t.client.ocr.side_effect = [[], panel, panel]
        self.t.client.find.side_effect = [None, True, True, True]
        with (patch.object(self.book, "ex_supply"), patch.object(self.book, "hotbar_slot", return_value=None),
              patch.object(self.book.pyautogui, "moveTo") as hover):
            self.book.ex_bag(self.t)
        hover.assert_called_once_with(715, 396, duration=0.15)
        self.t.connect_pad().press.assert_any_call("b", "lt")
        row = ex.recorded(self.folder)["trainersbag"]
        self.assertEqual(row["status"], "pass")
        self.assertIn("bag_reopened.png", row["evidence"])

    def test_item_in_hotbar_is_not_a_pass(self):
        with patch.object(self.book, "ex_supply"), patch.object(self.book, "hotbar_slot", return_value=6):
            with self.assertRaisesRegex(Exception, "still in the hotbar"):
                self.book.ex_bag(self.t)
        self.assertEqual(ex.recorded(self.folder)["trainersbag"]["status"], "fail")

    def test_hat_requires_head_slot(self):
        bridge = self.t.connect_bridge()
        with patch.object(self.book, "ex_supply"):
            bridge.command.return_value = "successCount: 0"
            with self.assertRaisesRegex(Exception, "head slot"):
                self.book.ex_hat(self.t)
            self.assertEqual(ex.recorded(self.folder)["cobblehats"]["status"], "fail")
            bridge.command.return_value = "successCount: 1"
            self.book.ex_hat(self.t)
            self.assertEqual(ex.recorded(self.folder)["cobblehats"]["status"], "pass")
            self.assertIn("location=slot.armor.head", bridge.command.call_args.args[0])
            self.assertEqual(self.t.client.key.call_count, 3)

    def test_guide_reaches_each_remaining_addon(self):
        (self.folder / "proof.log").write_text("test")
        pending = iter(ex.plan())

        def observe(prompt):
            key = next(pending)
            self.assertIn(ex.plan()[key]["action"], prompt)
            ex.record(self.folder, key, "pass", "Observed", ["proof.log"])

        self.t.say.side_effect = observe
        with patch("builtins.print"):
            self.book.ex_guided(self.t)
        self.assertEqual(self.t.say.call_count, len(ex.plan()))


if __name__ == "__main__":
    unittest.main()
