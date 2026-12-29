"""The packs' languages: python -m unittest tools/test_translate_texts.py (the checks on real files need Cobblemon's
clone in java/, the generated packs, and the Bedrock Dedicated Server's vanilla pack; each skips without it)."""
import glob
import json
import os
import sys
import tempfile
import unicodedata
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import translate_texts as tt  # noqa: E402

COBBLEMON_LANG = os.path.join(ROOT, "java", "common", "src", "main", "resources", "assets", "cobblemon", "lang")
CORE_TEXTS = os.path.join(ROOT, "development_resource_packs", "cobblemon", "texts")
VANILLA = os.path.join(os.environ.get("BDS_DIR", "C:/GitHub/bedrock-server"), "resource_packs", "vanilla", "texts")
PORT_TEXT = os.path.join(ROOT, "src", "lang", "port_text.json")


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as file: file.write(text)


def lang(path):
    with open(path, encoding="utf-8") as file:
        return dict(l.split("=", 1) for l in file.read().splitlines() if "=" in l)


class RootUnderBuild(unittest.TestCase):
    def test_a_root_under_a_build_folder_is_read(self):
        # release_local.py runs port.py in build/runs/run-<part>: skipping any path with /build/ in it dropped every Java
        # translation there, and the Mega Showdown pack's Czech Fire type came from vanilla's fire block (19 Dec 2026)
        with tempfile.TemporaryDirectory() as t:
            lang_dir = f"{t}/build/runs/run-x/java/assets/cobblemon/lang"
            write(f"{lang_dir}/en_us.json", json.dumps({"cobblemon.type.fire": "Fire"}))
            write(f"{lang_dir}/cs_cz.json", json.dumps({"cobblemon.type.fire": "Ohnivý"}))
            write(f"{t}/build/runs/run-x/java/build/generated/lang/en_us.json", json.dumps({"x": "Fire"}))
            java = tt.Java([f"{t}/build/runs/run-x/java"])
            self.assertEqual(java.text("Fire", "cs_cz"), "Ohnivý")
            self.assertEqual(len(java.en["Fire"]), 1)   # the mod's own build/ below the root still skipped


class Fake(unittest.TestCase):
    """A Java mod, vanilla and a pack in a scratch folder."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = self.tmp.name
        mod = f"{t}/java_mod/assets/mod/lang"
        write(f"{mod}/en_us.json", json.dumps({
            "item.mod.poke_ball": "Poké Ball", "item.mod.great_ball": "Great Ball", "species.pikachu": "Pikachu",
            "move.thunderbolt": "Thunderbolt", "item.mod.oran_berry": "Oran Berry", "item.mod.fossil": "Fossil",
            "item.mod.aprijuice_red": "Red Aprijuice", "item.cobblemon.aprijuice.prefix.tasty": "Tasty",
            "item.cobblemon.aprijuice.quality_format": "%1$s %2$s", "item.mod.only_english": "Only English",
            "cobblemon.ui.pc.box.title": "Box %1$s", "cobblemon.ui.stats.ivs": "IVs"}))
        write(f"{mod}/ko_kr.json", json.dumps({
            "item.mod.poke_ball": "몬스터볼", "item.mod.great_ball": "수퍼볼", "species.pikachu": "피카츄",
            "move.thunderbolt": "10만볼트", "item.mod.oran_berry": "오렌열매", "item.mod.aprijuice_red": "빨간규드링크",
            "item.cobblemon.aprijuice.prefix.tasty": "맛있는", "item.cobblemon.aprijuice.quality_format": "%1$s %2$s",
            "cobblemon.ui.pc.box.title": "박스 %1$s", "cobblemon.ui.stats.ivs": "개체값"}))
        write(f"{mod}/es_es.json", json.dumps({"item.mod.fossil": "Fósil"}))
        write(f"{t}/vanilla/en_US.lang", "action.hint.exit.boat=Tap jump to exit the boat\t#\n")
        write(f"{t}/vanilla/ko_KR.lang", "action.hint.exit.boat=점프를 탭하여 보트에서 나오기\t#\n")
        self.port = {"Spawn %s": {"ko_KR": "%s 생성 알"}, "%s Rod": {"ko_KR": "%s 낚싯대"},
                     "%s Bush": {"ko_KR": "%s 덤불"}, "Sneak to dismount": {"ko_KR": "웅크리기로 내리기", "es_ES": "Agáchate"}}
        write(f"{t}/port_text.json", json.dumps(self.port))
        write(f"{t}/packs/core/texts/en_US.lang", "\n".join([
            "## a comment", "item.mod:poke_ball.name=Poké Ball", "entity.mod:pikachu.name=Pikachu",
            "item.spawn_egg.entity.mod:pikachu.name=Spawn Pikachu", "item.mod:poke_ball_pikachu.name=Poké Ball (Pikachu)",
            "item.tm:thunderbolt.name=TM-085: Thunderbolt", "item.mod:great_rod.name=Great Rod",
            "tile.mod:oran_bush.name=Oran Berry Bush", "item.mod:juice.name=Tasty Red Aprijuice",
            "action.hint.exit.mod:boat=Tap jump to exit the boat", "action.hint.exit.mod:pikachu=Sneak to dismount",
            "item.mod:only.name=Only English", "item.mod:coloured.name=§cPikachu§r", "item.mod:fossil.name=Fossil", "cbm.pc.box.7=Box 7", "cbm.bold.ivs=§lIVs", ""]))
        write(f"{t}/packs/other/texts/en_US.lang", "item.other:x.name=Pikachu\n")
        tt.write_languages(f"{t}/packs", [f"{t}/java_mod"], f"{t}/port_text.json", f"{t}/vanilla", log=lambda *_: None)
        self.ko = lang(f"{t}/packs/core/texts/ko_KR.lang")
        self.es_mx = lang(f"{t}/packs/core/texts/es_MX.lang")

    def tearDown(self):
        self.tmp.cleanup()

    def test_java_texts_take_the_languages_words(self):
        self.assertEqual(self.ko["item.mod:poke_ball.name"], "몬스터볼")
        self.assertEqual(self.ko["entity.mod:pikachu.name"], "피카츄")

    def test_compounds_are_built_from_translated_parts(self):
        self.assertEqual(self.ko["item.spawn_egg.entity.mod:pikachu.name"], "피카츄 생성 알")
        self.assertEqual(self.ko["item.mod:poke_ball_pikachu.name"], "몬스터볼 (피카츄)")
        self.assertEqual(self.ko["item.tm:thunderbolt.name"], "TM-085: 10만볼트")
        self.assertEqual(self.ko["item.mod:great_rod.name"], "수퍼볼 낚싯대")   # a rod is named by its ball
        self.assertEqual(self.ko["tile.mod:oran_bush.name"], "오렌열매 덤불")
        self.assertEqual(self.ko["item.mod:juice.name"], "맛있는 빨간규드링크")   # Java's quality_format
        self.assertEqual(self.ko["item.mod:coloured.name"], "§c피카츄§r")   # colour codes kept
        self.assertEqual(self.ko["cbm.pc.box.7"], "박스 7")   # a PC box's default name, from Java's "Box %1$s"
        self.assertEqual(self.ko["cbm.bold.ivs"], "§l개체값")   # a bold word: "§l" and Java's word

    def test_vanilla_words_come_from_vanilla(self):
        self.assertEqual(self.ko["action.hint.exit.mod:boat"], "점프를 탭하여 보트에서 나오기")

    def test_the_ports_own_words(self):
        self.assertEqual(self.ko["action.hint.exit.mod:pikachu"], "웅크리기로 내리기")

    def test_untranslated_texts_stay_english(self):
        self.assertEqual(self.ko["item.mod:only.name"], "Only English")

    def test_mexican_spanish_borrows_spains(self):
        self.assertEqual(self.es_mx["item.mod:fossil.name"], "Fósil")   # Java's es_es
        self.assertEqual(self.es_mx["action.hint.exit.mod:pikachu"], "Agáchate")   # the port's es_ES

    def test_every_language_has_every_key_and_is_listed(self):
        t = self.tmp.name
        english = lang(f"{t}/packs/core/texts/en_US.lang")
        for code in tt.LOCALES.values():
            self.assertEqual(set(lang(f"{t}/packs/core/texts/{code}.lang")), set(english), code)
        for pack in ("core", "other"):
            with open(f"{t}/packs/{pack}/texts/languages.json", encoding="utf-8") as file: listed = json.load(file)
            self.assertEqual(listed[0], "en_US")
            self.assertEqual(set(listed[1:]), set(tt.LOCALES.values()))

    def test_comments_kept(self):
        with open(f"{self.tmp.name}/packs/core/texts/ko_KR.lang", encoding="utf-8") as file:
            self.assertEqual(file.readline(), "## a comment\n")

    def test_only_writes_the_named_packs(self):
        t = self.tmp.name
        os.remove(f"{t}/packs/other/texts/ko_KR.lang")
        tt.write_languages(f"{t}/packs", [f"{t}/java_mod"], f"{t}/port_text.json", f"{t}/vanilla", only={"core"},
                           log=lambda *_: None)
        self.assertFalse(os.path.exists(f"{t}/packs/other/texts/ko_KR.lang"))


class ScriptText(unittest.TestCase):
    """tr() calls in a behavior pack's scripts become lines of the resource pack of the same name."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = self.t = self.tmp.name
        mod = f"{t}/java_mod/assets/mod/lang"
        # the same English under two keys, translated differently: the script's key decides which
        write(f"{mod}/en_us.json", json.dumps({"mod.accept": "%1$s accepted!", "mod.other_accept": "%1$s accepted!",
                                               "mod.rain": "It started to rain!", "mod.copied": "Copied!"}))
        # Java's thinner languages repeat the English for a key they lack (mod.copied here)
        write(f"{mod}/ko_kr.json", json.dumps({"mod.accept": "%1$s님이 수락했다!", "mod.other_accept": "다른 번역 %1$s",
                                               "mod.rain": "비가 내리기 시작했다!", "mod.copied": "Copied!"}))
        write(f"{t}/port_text.json", json.dumps({"You chose %1$s!": {"ko_KR": "%1$s(을)를 선택했다!"}, "Copied!": {"ko_KR": "복사했다!"}}))
        write(f"{t}/bp/core/scripts/main.js", 'say(tr("mod.accept", "%1$s accepted!", name));\n'
              'say(join("§a", tr("cbm.chose", "You chose %1$s!", speciesName(id))));\n'
              'say(tr("cbm.quote", "Say \\"hi\\""));\n'
              'const WEATHER = { rain: keyed("mod.rain", "It started to rain!") };\n'
              'say(tr("mod.copied", "Copied!"));\n')
        write(f"{t}/bp/core/scripts/data.js", 'export const MOVES = {"thunderbolt": {"name": "Thunderbolt", "power": 90}};\n'
              'export const ABILITY_NAMES = {"static": "Static"};\nexport const NATURES = {"adamant": {}};\n'
              'export const TYPES = {"electric": {}};\nexport const MOVE_DESC = {"thunderbolt": "A strong electric blast."};\n'
              'export const ABILITY_DESC = {"static": "May paralyze on contact."};\n')
        write(f"{t}/bp/core/scripts/sub/more.js", 'say(tr("mod.accept", "%1$s accepted!", other));\n')
        write(f"{t}/packs/core/texts/en_US.lang", "item.mod:x.name=X\nmod.accept=stale\n")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self):
        tt.write_languages(f"{self.t}/packs", [f"{self.t}/java_mod"], f"{self.t}/port_text.json", log=lambda *_: None,
                           scripts_root=f"{self.t}/bp")

    def test_script_text_reads_every_call_once(self):
        self.assertEqual(tt.script_text(f"{self.t}/bp/core/scripts"),
                         {"mod.accept": "%1$s accepted!", "cbm.chose": "You chose %1$s!", "cbm.quote": 'Say "hi"',
                          "mod.rain": "It started to rain!", "mod.copied": "Copied!"})

    def test_data_names_are_javas_keys_for_the_battle_data(self):
        self.assertEqual(tt.data_names(f"{self.t}/bp/core/scripts"), {
            "cobblemon.move.thunderbolt": "Thunderbolt", "cobblemon.ability.static": "Static",
            "cobblemon.nature.adamant": "Adamant", "cobblemon.type.electric": "Electric",
            "cobblemon.move.thunderbolt.desc": "A strong electric blast.", "cobblemon.ability.static.desc": "May paralyze on contact."})

    def test_a_screens_fixed_words_get_their_lines(self):
        tt.write_languages(f"{self.t}/packs", [f"{self.t}/java_mod"], f"{self.t}/port_text.json", log=lambda *_: None,
                           scripts_root=f"{self.t}/bp", ui_text={"core": {"cobblemon.ui.info.nature": "Nature"}})
        self.assertEqual(lang(f"{self.t}/packs/core/texts/en_US.lang")["cobblemon.ui.info.nature"], "Nature")

    def test_a_title_splits_around_the_name_in_each_language(self):
        """A mark's "%1$s the Alpha" as the text before the name and after it, from each language's own order."""
        mod = f"{self.t}/java_mod/assets/mod/lang"
        for code, title in (("en_us", "%1$s the Alpha"), ("ko_kr", "알파 %1$s")):
            with open(f"{mod}/{code}.json", encoding="utf-8") as file: data = json.load(file)
            data["mod.mark.alpha.title"] = title
            write(f"{mod}/{code}.json", json.dumps(data))
        split = {"cbm.mark.alpha.pre": ("mod.mark.alpha.title", 0, "%1$s the Alpha"), "cbm.mark.alpha.post": ("mod.mark.alpha.title", 1, "%1$s the Alpha")}
        tt.write_languages(f"{self.t}/packs", [f"{self.t}/java_mod"], f"{self.t}/port_text.json", log=lambda *_: None,
                           scripts_root=f"{self.t}/bp", ui_split={"core": split})
        en, ko = lang(f"{self.t}/packs/core/texts/en_US.lang"), lang(f"{self.t}/packs/core/texts/ko_KR.lang")
        self.assertEqual((en["cbm.mark.alpha.pre"], en["cbm.mark.alpha.post"]), ("§r§r", "§r the Alpha§r"))
        self.assertEqual((ko["cbm.mark.alpha.pre"], ko["cbm.mark.alpha.post"]), ("§r알파 §r", "§r§r"))

    def test_a_pack_with_no_resource_folder_yet_gets_its_lines(self):
        """Mega Showdown's, in an empty tree: only its behavior pack is there when the languages are written."""
        write(f"{self.t}/bp/mega/scripts/main.js", 'say(tr("mod.accept", "%1$s accepted!", other));\n')
        self.write()
        self.assertEqual(lang(f"{self.t}/packs/mega/texts/en_US.lang"), {"mod.accept": "%1$s accepted!"})
        self.assertIn("mod.accept", lang(f"{self.t}/packs/mega/texts/ko_KR.lang"))

    def test_english_in_cobblemons_data_files_is_read(self):
        """In a run Mega Showdown is cut from, its fusion_data.js is written among Cobblemon's scripts."""
        write(f"{self.t}/bp/cobblemon/scripts/fusion_data.js", 'export const FUSION_TEXT = {"ultra": "%1$s burst!"};\n')
        write(f"{self.t}/bp/mega/scripts/fusion.js", 'say(tr("mod.ultra", FUSION_TEXT.ultra, name));\n')
        self.write()
        self.assertEqual(lang(f"{self.t}/packs/mega/texts/en_US.lang"), {"mod.ultra": "%1$s burst!"})

    def test_the_cut_keeps_the_runs_own_lines(self):
        """cut_addon.py's own_text: the add-on's own language file after what the cut found in Cobblemon's, each key once."""
        sys.path.insert(0, os.path.join(ROOT, "tools", "split"))
        import cut_addon
        write(f"{self.t}/run/texts/en_US.lang", "## Script text\nmod.mega=Mega!\nitem.mod:x.name=other\n")
        write(f"{self.t}/run/texts/ko_KR.lang", "mod.mega=메가!\n")
        write(f"{self.t}/out/texts/en_US.lang", "item.mod:x.name=X\n")
        written = ["texts/en_US.lang"]
        self.assertEqual(cut_addon.own_text(f"{self.t}/run", f"{self.t}/out", written), 1)
        self.assertEqual(lang(f"{self.t}/out/texts/en_US.lang"), {"item.mod:x.name": "X", "mod.mega": "Mega!"})
        self.assertEqual(lang(f"{self.t}/out/texts/ko_KR.lang"), {"mod.mega": "메가!"})
        self.assertEqual(written, ["texts/en_US.lang", "texts/ko_KR.lang"])

    def test_keys_and_english_given_by_name_are_read(self):
        """PokeNav's `${G}true` with TEXT.yes, and Mega Showdown's DYNAMAX_TEXT from the data file port.py writes."""
        write(f"{self.t}/bp/nav/scripts/nav.js", 'export const TEXT = {\n    nav: "PokéNav", yes: "Yes",\n};\n'
              'const G = "gui.nav.";\nconst CHEER = { heal: "Healed!" };\n'
              'say(keyed("item.nav.pokenav", TEXT.nav), keyed(`${G}true`, TEXT.yes), keyed(`${G}spawn.bucket`, "Bucket"));\n'
              'say(keyed("cbm.cheer_heal", CHEER.heal), keyed("cbm.max", DYNAMAX_TEXT.dmax_level_cap));\n'
              # a key or English the scanner cannot know is skipped, not guessed
              'say(tr(`battle.cheer_${kind}`, "Cheer!"), keyed("cbm.dyn", label.text()), keyed(`${G}missing`, TEXT.none));\n')
        write(f"{self.t}/bp/nav/scripts/dynamax_data.js", 'export const DYNAMAX_TEXT = {"dmax_level_cap": "Max level reached"};\n')
        self.assertEqual(tt.script_text(f"{self.t}/bp/nav/scripts"),
                         {"item.nav.pokenav": "PokéNav", "gui.nav.true": "Yes", "gui.nav.spawn.bucket": "Bucket",
                          "cbm.cheer_heal": "Healed!", "cbm.max": "Max level reached"})

    def test_a_family_built_at_run_time_gets_every_java_key_of_it(self):
        """`moon.mod.${name}` names no key script_text can list: the pack gets each Java key of the family, translated."""
        mod = f"{self.t}/java_mod/assets/mod/lang"
        for code, words in (("en_us", ("Full Moon", "New Moon")), ("ko_kr", ("보름달", "삭"))):
            with open(f"{mod}/{code}.json", encoding="utf-8") as file: data = json.load(file)
            data.update({"moon.mod.full_moon": words[0], "moon.mod.new_moon": words[1], "item.mod.thing": "Thing"})
            write(f"{mod}/{code}.json", json.dumps(data))
        write(f"{self.t}/bp/core/scripts/moon.js", 'const G = "moon.mod.";\nsay(keyed(`${G}${name}`, name), keyed(`item.${id}.name`, id));\n')
        self.assertEqual(tt.script_families(f"{self.t}/bp/core/scripts"), {"moon.mod."})   # item. is the game's own
        self.write()
        en, ko = lang(f"{self.t}/packs/core/texts/en_US.lang"), lang(f"{self.t}/packs/core/texts/ko_KR.lang")
        self.assertEqual((en["moon.mod.full_moon"], ko["moon.mod.new_moon"]), ("Full Moon", "삭"))
        self.assertNotIn("item.mod.thing", en)

    def test_one_key_with_two_english_texts_is_an_error(self):
        write(f"{self.t}/bp/core/scripts/bad.js", 'tr("cbm.chose", "You picked %1$s!")\n')
        with self.assertRaises(ValueError): tt.script_text(f"{self.t}/bp/core/scripts")

    def test_keys_join_english_and_are_translated_by_key(self):
        self.write()
        english = lang(f"{self.t}/packs/core/texts/en_US.lang")
        self.assertEqual(english["mod.accept"], "%1$s accepted!")   # the stale line replaced
        self.assertEqual(english["item.mod:x.name"], "X")
        ko = lang(f"{self.t}/packs/core/texts/ko_KR.lang")
        self.assertEqual(ko["mod.accept"], "%1$s님이 수락했다!")   # its own key's, not the other key's
        self.assertEqual(ko["cbm.chose"], "%1$s(을)를 선택했다!")   # port_text.json
        self.assertEqual(ko["cbm.quote"], 'Say "hi"')   # none: English
        self.assertEqual(ko["mod.rain"], "비가 내리기 시작했다!")   # a keyed() table entry
        self.assertEqual(ko["mod.copied"], "복사했다!")   # Java's English copy is no translation: port_text.json's
        self.assertEqual(english["cobblemon.move.thunderbolt"], "Thunderbolt")   # data.js names get lines

    def test_writing_twice_changes_nothing(self):
        self.write()
        with open(f"{self.t}/packs/core/texts/en_US.lang", encoding="utf-8") as file: first = file.read()
        self.write()
        with open(f"{self.t}/packs/core/texts/en_US.lang", encoding="utf-8") as file: self.assertEqual(file.read(), first)


@unittest.skipUnless(os.path.isdir(COBBLEMON_LANG), "Cobblemon's clone is missing")
class CoreScripts(unittest.TestCase):
    def test_a_java_keys_english_is_javas(self):
        """A tr() naming one of Java Cobblemon's keys gives Java's English, so en_US.lang reads as Java's does."""
        with open(f"{COBBLEMON_LANG}/en_us.json", encoding="utf-8-sig") as file: java = json.load(file)
        keys = tt.script_text(os.path.join(ROOT, "src", "scripts"))
        self.assertTrue(keys)
        for key, english in keys.items():
            if key.startswith("cbm."): continue
            self.assertEqual(english, java.get(key), key)

    def test_the_ports_own_keys_are_translated(self):
        """A cbm.* key's English is in port_text.json, or for a bold word (cbm.bold.*) is "§l" and one of Java's texts,
        which the colour compound translates."""
        with open(PORT_TEXT, encoding="utf-8") as file: port = json.load(file)
        with open(f"{COBBLEMON_LANG}/en_us.json", encoding="utf-8-sig") as file: java = set(json.load(file).values())
        for key, english in tt.script_text(os.path.join(ROOT, "src", "scripts")).items():
            if key.startswith("cbm.bold."): self.assertIn(english.removeprefix("\u00a7l"), java, key)
            elif key.startswith("cbm."): self.assertIn(english, port, key)


PACKS = os.path.join(ROOT, "development_resource_packs")


@unittest.skipUnless(os.path.exists(f"{PACKS}/mega_showdown/texts/en_US.lang"), "the packs are not built")
class BuiltPacks(unittest.TestCase):
    def test_every_message_has_its_line(self):
        """Each tr() and keyed() key an add-on's scripts name is in its own pack's en_US.lang or Cobblemon's: a player is
        shown the key itself otherwise (v2.0.24's Mega Evolution, Dynamax and Z-Move lines)."""
        core = set(lang(f"{PACKS}/cobblemon/texts/en_US.lang"))
        for scripts in glob.glob(os.path.join(ROOT, "development_behavior_packs", "*", "scripts")):
            name = os.path.basename(os.path.dirname(scripts))
            texts = f"{PACKS}/{name}/texts/en_US.lang"
            known = core | (set(lang(texts)) if os.path.exists(texts) else set())
            self.assertEqual([key for key in tt.script_text(scripts) if key not in known], [], name)


class PortText(unittest.TestCase):
    def test_every_language_is_bedrocks_and_templates_keep_their_slots(self):
        with open(PORT_TEXT, encoding="utf-8") as file: port = json.load(file)
        for english, texts in port.items():
            for code, text in texts.items():
                self.assertIn(code, tt.LOCALES.values(), english)
                for slot in ("%s", "%1$s", "%2$s"):
                    self.assertEqual(english.count(slot), text.count(slot), f"{english} {code}")
                self.assertNotIn("\n", text)


@unittest.skipUnless(os.path.isdir(COBBLEMON_LANG) and os.path.exists(f"{CORE_TEXTS}/ko_KR.lang"),
                     "Cobblemon's clone or the generated packs are missing")
class CorePack(unittest.TestCase):
    """The generated core pack, as port.py's create_languages wrote it."""

    def test_korean_names_are_cobblemons_own(self):
        ko = lang(f"{CORE_TEXTS}/ko_KR.lang")
        self.assertEqual(ko["entity.cobblemon:p0025_pikachu.name"], "피카츄")
        self.assertEqual(ko["item.cobblemon:poke_ball.name"], "몬스터볼")
        self.assertEqual(ko["item.spawn_egg.entity.cobblemon:p0001_bulbasaur.name"], "이상해씨 생성 알")

    def test_script_messages_are_cobblemons_own(self):
        ko = lang(f"{CORE_TEXTS}/ko_KR.lang")
        self.assertEqual(lang(f"{CORE_TEXTS}/en_US.lang")["cobblemon.challenge.accept.sender"], "%1$s accepted the challenge!")
        self.assertEqual(ko["cobblemon.challenge.accept.sender"], "%1$s님께서 배틀을 수락하였습니다!")
        self.assertEqual(ko["cobblemon.ui.starter.alreadyselected"], "이미 스타팅을 선택하셨습니다!")

    def test_brazilian_portuguese(self):
        pt = lang(f"{CORE_TEXTS}/pt_BR.lang")
        self.assertEqual(pt["item.cobblemon:poke_ball.name"], "Pokébola")

    def test_most_lines_are_translated(self):
        english = lang(f"{CORE_TEXTS}/en_US.lang")
        # Spanish keeps the English names of most Pokemon, as its games do
        for code, least in (("ko_KR", 0.9), ("ja_JP", 0.9), ("zh_CN", 0.9), ("ru_RU", 0.85), ("es_ES", 0.7)):
            other = lang(f"{CORE_TEXTS}/{code}.lang")
            share = sum(other[k] != english[k] for k in english) / len(english)
            self.assertGreater(share, least, code)


class BagFooter(unittest.TestCase):
    """The Trainer's Bag's four footer buttons are 63 font pixels wide and end a longer text in "..."; seen in Spanish on
    a phone, where "Guardar todo" read "Guardar..."."""
    KEYS = ("cbm.bag.store", "cbm.bag.search", "screen.trainersbag.settings", "screen.trainersbag.sort.default",
            "screen.trainersbag.sort.name", "screen.trainersbag.sort.count")

    @staticmethod
    def width(text):
        """Minecraft's font: 6 pixels a letter with the gap after it, but for the thin ones and the CJK ones."""
        thin = {**dict.fromkeys("i!,.:;|'", 2), "l": 3, **dict.fromkeys("It ()", 4), "f": 5, "k": 5}
        return sum(9 if unicodedata.east_asian_width(c) in "WF" else thin.get(c, 6) for c in text)

    def test_every_language_fits_the_buttons(self):
        files = glob.glob(os.path.join(ROOT, "development_resource_packs", "trainersbag", "texts", "*.lang"))
        if not files: self.skipTest("the packs are not generated")
        wide = [(os.path.basename(f), text) for f in files for text in map(lang(f).get, self.KEYS) if self.width(text) > 62]
        self.assertEqual(wide, [])

    def test_the_title_fits_with_every_pocket(self):
        """The header gives the title 150 pixels: "Bolsa de Entrenador -..." lost the pocket's name in Spanish."""
        files = glob.glob(os.path.join(ROOT, "development_resource_packs", "trainersbag", "texts", "*.lang"))
        if not files: self.skipTest("the packs are not generated")
        titles = [(os.path.basename(f), texts["cbm.bag.title"].replace("%s", name)) for f in files for texts in [lang(f)]
                  for key, name in texts.items() if key.startswith("pocket.trainersbag.")]
        self.assertEqual([(f, title) for f, title in titles if self.width(title) > 150], [])

    def test_the_hint_names_the_button(self):
        """An empty bag's hint tells the player which button to press, by the text that button has."""
        for f in glob.glob(os.path.join(ROOT, "development_resource_packs", "trainersbag", "texts", "*.lang")):
            texts = lang(f)
            self.assertIn(texts["cbm.bag.store"], texts["cbm.bag.empty"], os.path.basename(f))


if __name__ == "__main__":
    unittest.main()
