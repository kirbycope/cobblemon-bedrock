"""Regression cases for text that looked complete by key count alone."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_text as t


class PackTextTests(unittest.TestCase):
    def test_parameters(self):
        english = "%1$s learned %2$s!"
        self.assertEqual(t.safe_text("test", english, "%2$s, %1$s!"), "%2$s, %1$s!")
        self.assertEqual(t.safe_text("test", english, "%1$은 %2$s"), "%1$s은 %2$s")
        self.assertEqual(t.safe_text("test", english, "%1 hoy %2."), "%1$s hoy %2$s.")
        self.assertEqual(t.safe_text("test", english, "%1$s."), english)
        self.assertEqual(t.safe_text("test", english, "%1$s %3$s"), english)
        self.assertEqual(t.safe_text("test", english, "  "), english)
        self.assertEqual(t.safe_text("test", "%s%%", "%s%%"), "%s%%")
        self.assertEqual(t.safe_text("test", "50% off", "50% weniger"), "50% weniger")
        self.assertEqual(t.safe_text("gui.cobblenav.spawn_data.depth", "Depth: ", "Profundidad: %s"), "Profundidad: ")

    def test_incomplete_archive(self):
        def check(rp, error):
            with self.assertRaisesRegex(ValueError, error):
                t.language_files({}, rp, {}.get, rp.get, True)
        check({"texts/languages.json": b'["en_US", "es_MX"]', "texts/en_US.lang": b"k=OK"}, "es_MX")
        check({"texts/es_MX.lang": b"k=OK"}, "en_US")
        check({"texts/en_US.lang": b"cbm.unknown=  "}, "cbm.unknown")
        bp = {"scripts/main.js": b"tr(\x60cbm.unknown\x60)"}
        rp = {"texts/en_US.lang": b"k=OK"}
        with self.assertRaisesRegex(ValueError, "cbm.unknown"):
            t.language_files(bp, rp, bp.get, rp.get, True)

    def test_raw_messages_and_dynamic_prefixes(self):
        bp = {"scripts/main.js": b'keyed("dynamic." + value, name); const msg = {translate: "cbm.missing"}'}
        rp = {"texts/en_US.lang": b"k=OK"}
        with self.assertRaisesRegex(ValueError, "cbm.missing"):
            t.language_files(bp, rp, bp.get, rp.get, True)
        rp["texts/en_US.lang"] = b"cbm.missing=OK\n"
        self.assertEqual(t.language_files(bp, rp, bp.get, rp.get, True), rp)

    def test_unresolved_dynamic_names(self):
        rp = {"texts/en_US.lang": b"k=OK"}
        for path, kind, name in (("items/ball.json", "item", "pack:ball"),
                                 ("entities/mon.json", "entity", "cobblemon:p0025_pikachu")):
            bp = {path: json.dumps({"minecraft:" + kind: {"description": {"identifier": name}}}).encode()}
            with self.assertRaisesRegex(ValueError, name):
                t.language_files(bp, rp, bp.get, rp.get, True)
            t.language_files(bp, rp, bp.get, rp.get, False)

    def test_dynamic_battle_names(self):
        bp = {"scripts/data.js": b'export const MOVES = {"thunderbolt":{"name":"Thunderbolt"}};\n'
                                 b'export const ABILITY_DESC = {"damp":"No explosions"};'}
        rp = {"texts/en_US.lang": b"cobblemon.move.thunderbolt=Thunderbolt\n"}
        with self.assertRaisesRegex(ValueError, "cobblemon.ability.damp.desc"):
            t.language_files(bp, rp, bp.get, rp.get, True)
        rp["texts/en_US.lang"] += b"cobblemon.ability.damp.desc=No explosions\n"
        self.assertEqual(t.language_files(bp, rp, bp.get, rp.get, True), rp)

    def test_item_aliases_and_fallbacks(self):
        def item(i, v):
            return json.dumps({"minecraft:item": {"description": {"identifier": i},
                "components": {"minecraft:display_name": {"value": v}}}}).encode()
        bp = {"items/door.json": item("pack:door", "tile.pack:door.name"),
              "items/badge.json": item("pack:badge", "Balance Badge"),
              "entities/a.json": b'{"minecraft:entity":{"description":{"identifier":"cobblemon:nurse"}}}',
              "scripts/main.js": b'keyed("item.pack:door.name", name)'}
        rp = {"texts/en_US.lang": b"tile.pack:door.name=Door\nentity.minecraft.villager.nurse=Nurse\ncbm.test=Welcome %s!\n",
              "texts/es_ES.lang": b"## Keep\nentity.minecraft.villager.nurse=Enfermera\ntile.pack:door.name=Puerta\ncbm.test= \n"}
        got = t.language_files(bp, rp, bp.get, rp.get, True)
        es = t.lines(got["texts/es_ES.lang"])
        self.assertIn(b"## Keep", got["texts/es_ES.lang"])
        self.assertEqual(es["item.pack:door.name"], "Puerta")
        self.assertEqual(es["item.pack:badge.name"], "Balance Badge")
        self.assertEqual(es["entity.cobblemon:nurse.name"], "Enfermera")
        self.assertEqual(es["cbm.test"], "Welcome %s!")
        self.assertEqual(t.language_files(bp, got, bp.get, got.get, True), got)
        bp["scripts/main.js"] = b'tr("cbm.gone", "Missing")'
        with self.assertRaisesRegex(ValueError, "cbm.gone"):
            t.language_files(bp, rp, bp.get, rp.get, True)
        # A separately installed add-on can use the base pack's keys.
        t.language_files(bp, rp, bp.get, rp.get, False)
