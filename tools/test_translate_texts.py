"""The packs' languages: python -m unittest tools/test_translate_texts.py (the checks on real files need Cobblemon's
clone in java/, the generated packs, and the Bedrock Dedicated Server's vanilla pack; each skips without it)."""
import json
import os
import sys
import tempfile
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
            "item.cobblemon.aprijuice.quality_format": "%1$s %2$s", "item.mod.only_english": "Only English"}))
        write(f"{mod}/ko_kr.json", json.dumps({
            "item.mod.poke_ball": "몬스터볼", "item.mod.great_ball": "수퍼볼", "species.pikachu": "피카츄",
            "move.thunderbolt": "10만볼트", "item.mod.oran_berry": "오렌열매", "item.mod.aprijuice_red": "빨간규드링크",
            "item.cobblemon.aprijuice.prefix.tasty": "맛있는", "item.cobblemon.aprijuice.quality_format": "%1$s %2$s"}))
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
            "item.mod:only.name=Only English", "item.mod:coloured.name=§cPikachu§r", "item.mod:fossil.name=Fossil", ""]))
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


if __name__ == "__main__":
    unittest.main()
