"""The party HUD's face close-ups: python -m unittest tools/test_party_faces.py (needs java/ and the generated pack)."""
import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render_portraits  # noqa: E402

REPO = os.path.dirname(HERE)
MAIN_JS = os.path.join(REPO, "src", "scripts", "main.js")


@unittest.skipUnless(os.path.isdir(render_portraits.POSERS) and os.path.isdir(os.path.join(render_portraits.PACK, "entity")),
                     "Cobblemon's sources or the generated resource pack are missing")
class PortraitFrame(unittest.TestCase):
    def test_portrait_takes_the_portrait_pose_and_its_numbers(self):
        # Onix has a pose of its own for PORTRAIT and PROFILE; the portrait frame reads portraitScale and portraitTranslation
        info = render_portraits.find_animations("0095_onix", "onix", portrait=True)
        self.assertIn("animation.onix.summary_idle", [k for k, _ in info["clips"]])
        self.assertEqual(info["portraitScale"], 0.83)
        self.assertEqual(info["portraitTranslation"], [-1.2, 2.49, 0])

    def test_profile_framing_is_unchanged(self):
        info = render_portraits.find_animations("0025_pikachu", "pikachu")
        self.assertFalse(info["portrait"])
        self.assertTrue(np.allclose(render_portraits.view_matrix(), render_portraits.view_matrix(False)))
        self.assertFalse(np.allclose(render_portraits.view_matrix(), render_portraits.view_matrix(True)))

    def test_a_face_fills_the_slot_and_a_profile_does_not(self):
        # the close-up is cut by the frame, so it covers most of the picture; the full body sits inside it
        face, _ = render_portraits.render_species("0025_pikachu", 32, 2, 0, "portrait")
        body, _ = render_portraits.render_species("0025_pikachu", 32, 2, 0, "fit")
        cover = lambda img: (np.asarray(img)[..., 3] > 0).mean()
        self.assertGreater(cover(face), 0.6)
        self.assertLess(cover(body), cover(face))

    def test_old_jobs_still_render_full_body(self):
        # port.py's render_all passes four-part jobs, which keep the full-body frame
        import tempfile
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "p.png")
            self.assertIsNone(render_portraits._render_to(("0025_pikachu", path, 32, 0)))
            body, _ = render_portraits.render_species("0025_pikachu", 32, 4, 0, "fit")
            self.assertTrue(np.array_equal(np.asarray(Image.open(path)), np.asarray(body)))


class FaceSet(unittest.TestCase):
    """port.party_faces with a stand-in renderer: a variant that does not render takes its base face, a species with no
    face is left out of scripts/party_faces.js (its party slot keeps the full body), and so is a Gigantamax look."""

    def test_missing_faces_fall_back(self):
        import json
        import tempfile
        sys.path.insert(0, REPO)
        import port

        class Renderer:
            @staticmethod
            def render_all(folder, naming, size=128, processes=None, variants=None, frame="fit", posers=None):
                self.assertEqual((size, frame), (64, "portrait"))
                from PIL import Image
                Image.new("RGBA", (64, 64), (255, 220, 0, 255)).save(os.path.join(folder, naming("0025_pikachu", 0)))
                # Magneton's face is a sliver in a corner, framed wrong: dropped, so it keeps the full body
                sliver = Image.new("RGBA", (64, 64)); sliver.paste((90, 90, 90, 255), (0, 48, 64, 64))
                sliver.save(os.path.join(folder, naming("0082_magneton", 0)))
                return [("0095_onix", "no renderable layer")]

        with tempfile.TemporaryDirectory() as tmp:
            icons, scripts = os.path.join(tmp, "icons"), os.path.join(tmp, "scripts")
            os.makedirs(icons); os.makedirs(scripts)
            # Pikachu's fourth look is Mega Showdown's Gigantamax one
            forms = {"0025_pikachu": ["", "", "", "gmax"], "0095_onix": ["", ""]}
            old = (port.scriptsBedrock, port.fix_only, port.resolver_variations)
            port.scriptsBedrock, port.fix_only = scripts, False
            port.resolver_variations = lambda name: [{"form": f} for f in forms[name]]
            try:
                count = port.party_faces(icons, {"0025_pikachu": 4, "0082_magneton": 1, "0095_onix": 2}, Renderer)
            finally:
                port.scriptsBedrock, port.fix_only, port.resolver_variations = old
            self.assertEqual(sorted(os.listdir(icons)), ["f0p00.png", "f0p01.png", "f0p02.png"])
            with open(os.path.join(scripts, "party_faces.js"), encoding="utf-8") as f:
                listed = json.loads(f.read().split("= ", 1)[1].rstrip().rstrip(";"))
            self.assertEqual((count, listed), (3, ["f0p00", "f0p01", "f0p02"]))


class PartyRecord(unittest.TestCase):
    def test_party_slot_swaps_in_a_face_by_its_code(self):
        with open(MAIN_JS, encoding="utf-8") as f:
            src = f.read()
        self.assertIn('import { PARTY_FACES } from "./party_faces.js";', src)
        self.assertRegex(src, r"pictureCode\(partyIcon\(portraitCode\(e\.typeId, variantOf\(e\)\)\)\)")
        # the field stays five bytes: "f" for "i" and the same four base-36 digits
        self.assertIn('function partyIcon(icon) { return FACES.has("f" + icon.slice(1)) ? "f" + icon.slice(1) : icon; }', src)


class NumberSafePortraits(unittest.TestCase):
    def test_silicobra_gets_copies_no_screen_reads_as_infinity(self):
        import tempfile
        sys.path.insert(0, REPO)
        import port
        self.assertEqual(port.portrait_code(843, 0), "inf00")
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("inf00", "inf01", "ine00"):
                with open(os.path.join(tmp, f"{name}.png"), "w", encoding="utf-8") as f: f.write(name)
            port.number_safe_portraits(tmp)
            self.assertEqual(sorted(os.listdir(tmp)), ["i-f00.png", "i-f01.png", "ine00.png", "inf00.png", "inf01.png"])
            with open(os.path.join(tmp, "i-f01.png"), encoding="utf-8") as f: self.assertEqual(f.read(), "inf01")

    def test_no_other_portrait_code_starts_like_a_number(self):
        sys.path.insert(0, REPO)
        import port
        codes = [port.portrait_code(n, 0) for n in range(1296)]
        self.assertEqual([c for c in codes if c.startswith(("inf", "nan"))], ["inf00"])


MM_POSERS = os.path.join(REPO, "java_missingmons", "res", "assets", "cobblemon", "bedrock", "pokemon", "posers")


@unittest.skipUnless(os.path.isdir(os.path.join(MM_POSERS, "0649_genesect")), "MissingMons is not unpacked in java_missingmons")
class AddonPosers(unittest.TestCase):
    def test_a_face_reads_the_add_on_s_poser(self):
        # MissingMons' Genesect: without its poser the face took Cobblemon's defaults and framed its legs
        try:
            render_portraits.use_posers({"0649_genesect": os.path.join(MM_POSERS, "0649_genesect")})
            info = render_portraits.find_animations("0649_genesect", "genesect", portrait=True)
            self.assertEqual(info["portraitScale"], 1.7)
            self.assertEqual(info["portraitTranslation"][:2], [-0.2, 1.6])
        finally:
            render_portraits.POSER_FOLDERS.clear()


class DroppedFaces(unittest.TestCase):
    def test_a_face_the_run_dropped_shows_the_run_s_full_body(self):
        # MissingMons remodels Duraludon and its run drops the face; the core still lists Cobblemon's, so the add-on's pack
        # puts its own full-body portrait under the face's name
        import shutil, tempfile
        sys.path.insert(0, os.path.join(HERE, "split"))
        import cut_addon
        root = tempfile.mkdtemp()
        try:
            icons = "textures/ui/cobblemon/icons/"
            run, out = os.path.join(root, "run"), os.path.join(root, "out")
            os.makedirs(os.path.join(run, icons))
            for name, body in (("iok00.png", b"run body"), ("i0p00.png", b"pikachu"), ("f0p00.png", b"pikachu face")):
                with open(os.path.join(run, icons, name), "wb") as f: f.write(body)
            rf = cut_addon.files(run)
            vf = rf | {icons + "fok00.png", icons + "fzz00.png", icons + "iok00.png"}
            self.assertEqual(cut_addon.dropped_faces(run, out, rf, vf), [icons + "fok00.png"])
            with open(os.path.join(out, icons, "fok00.png"), "rb") as f: self.assertEqual(f.read(), b"run body")
        finally:
            shutil.rmtree(root)


if __name__ == "__main__":
    unittest.main()
