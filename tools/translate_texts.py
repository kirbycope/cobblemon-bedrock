"""Every resource pack's texts in the languages Java Cobblemon and Bedrock both have.

port.py writes each pack's texts/en_US.lang in English, from Java's en_us.json files and the port's own words. This
writes the same keys again for each language in LOCALES, as Bedrock reads them by the player's language:

- a text that is an English text of one of the Java mods' en_us.json takes that key's text from the mod's own file
  for the language (Java's translators' words);
- a text that is one of vanilla Bedrock's own (Tap jump to exit the boat, Soul Campfire) takes vanilla's text for the
  language, from the Bedrock Dedicated Server's vanilla resource pack;
- a compound the port builds from such texts (Spawn Pikachu, Poke Ball (Pikachu), TM: Thunderbolt) is built again
  from the translated parts, by the patterns in COMPOUNDS;
- the port's own words are in src/lang/port_text.json, English text to each language's;
- anything else stays English, as Bedrock and Java show a key a language lacks.

A language Java has fewer keys for borrows its neighbour's before English (Mexican Spanish from Spain's, Canadian
French from France's), as SIBLINGS lists.
"""
import collections
import glob
import json
import os
import re

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Bedrock's language code for each Java one; Bedrock has no Thai, Vietnamese, Esperanto or Hong Kong Chinese, and Java
# Cobblemon's Greek file is el_cy
LOCALES = {
    "ko_kr": "ko_KR", "pt_br": "pt_BR", "pt_pt": "pt_PT", "es_es": "es_ES", "es_mx": "es_MX", "ja_jp": "ja_JP",
    "zh_cn": "zh_CN", "zh_tw": "zh_TW", "ru_ru": "ru_RU", "de_de": "de_DE", "fr_fr": "fr_FR", "fr_ca": "fr_CA",
    "it_it": "it_IT", "uk_ua": "uk_UA", "pl_pl": "pl_PL", "nl_nl": "nl_NL", "cs_cz": "cs_CZ", "hu_hu": "hu_HU",
    "sv_se": "sv_SE", "tr_tr": "tr_TR", "el_cy": "el_GR", "en_gb": "en_GB",
}
SIBLINGS = {
    "es_mx": ["es_es", "es_ec"], "es_es": ["es_mx", "es_ec"], "pt_pt": ["pt_br"], "pt_br": ["pt_pt"],
    "fr_ca": ["fr_fr"], "fr_fr": ["fr_ca"], "zh_tw": ["zh_hk"], "el_cy": ["el_gr"], "en_gb": ["en_us"],
}


class Java:
    """Every Java mod's lang folder under the given roots: its English texts and each language's file."""

    def __init__(self, roots):
        self.en = collections.defaultdict(list)   # English text: [(folder, key)], in the order the folders were found
        self.files = {}   # (folder, java code): {key: text}
        for root in roots:
            for path in sorted(glob.glob(f"{root}/**/lang/en_us.json", recursive=True)):
                path = path.replace("\\", "/")
                if "/build/" in path: continue
                folder = os.path.dirname(path)
                english = self._load(path)
                if english is None: continue
                for key, text in english.items():
                    if isinstance(text, str): self.en[text].append((folder, key))
                for other in glob.glob(f"{folder}/*.json"):
                    code = os.path.basename(other)[:-5].lower()
                    if code != "en_us":
                        texts = self._load(other)
                        if texts: self.files[(folder, code)] = texts

    @staticmethod
    def _load(path):
        try:
            with open(path, encoding="utf-8-sig") as file: data = json.load(file)
        except (ValueError, UnicodeDecodeError):
            return None
        return data if isinstance(data, dict) else None

    def text(self, english, code):
        """The Java translation of an English text in one Java language, its siblings after it, or None."""
        for each in [code] + SIBLINGS.get(code, []):
            for folder, key in self.en.get(english, ()):
                text = self.files.get((folder, each), {}).get(key)
                if isinstance(text, str) and text.strip() and text != english: return text
        return None

    def key_text(self, key, code):
        """A Java key's text in one language, from whichever mod has it."""
        for each in [code] + SIBLINGS.get(code, []):
            for (folder, c), texts in self.files.items():
                if c == each and isinstance(texts.get(key), str): return texts[key]
        return None


def _aprijuice(java, code, quality, juice):
    prefix = java.key_text(f"item.cobblemon.aprijuice.prefix.{quality.lower()}", code)
    form = java.key_text("item.cobblemon.aprijuice.quality_format", code) or "%1$s %2$s"
    if not prefix: return None
    return form.replace("%1$s", prefix).replace("%2$s", juice)


# a compound the port builds: its pattern, and how the translated parts make the language's text; "port:" names a
# template in port_text.json (with %s for the part), anything else is a function of (java, code, *translated parts)
COMPOUNDS = [
    (re.compile(r"^(§.)(.+?)(§r)?$"), lambda t, colour, name, end: f"{colour}{name}{end or ''}"),
    (re.compile(r"^Spawn (.+)$"), "port:Spawn %s"),
    (re.compile(r"^Potted (.+)$"), "port:Potted %s"),
    (re.compile(r"^(.+ Berry) Bush$"), "port:%s Bush"),
    (re.compile(r"^(.+) Leaf Litter$"), "port:%s Leaf Litter"),
    (re.compile(r"^(.+) Plushie$"), "port:%s Plushie"),
    (re.compile(r"^(.+) Rod$"), "rod"),
    (re.compile(r"^Tier (\d+) to (\d+)$"), "tier"),
    (re.compile(r"^Poké Ball \((.+)\)$"), lambda t, part: f"{t('Poké Ball')} ({part})"),
    (re.compile(r"^(Plain|Tasty|Delicious) (.+ Aprijuice)$"), "aprijuice"),
    (re.compile(r"^((?:TM|TR|TM-\d+|TR-\d+|EGG-\d+|TUTOR-\d+|STAR-\d+|LEGACY-\d+)): (.+)$"), lambda t, label, move: f"{label}: {move}"),
    (re.compile(r"^(.+) \(([^()]+)\)$"), lambda t, a, b: f"{a} ({b})"),
]


class Vanilla:
    """Vanilla Bedrock's texts: its resource pack's en_US.lang and each language's .lang beside it."""

    def __init__(self, texts_folder):
        self.en = {}   # English text: the first key with it
        self.files = {}
        if not texts_folder or not os.path.exists(f"{texts_folder}/en_US.lang"): return
        for key, text in self._load(f"{texts_folder}/en_US.lang").items(): self.en.setdefault(text, key)
        for code in LOCALES.values():
            path = f"{texts_folder}/{code}.lang"
            if os.path.exists(path): self.files[code] = self._load(path)

    @staticmethod
    def _load(path):
        texts = {}
        with open(path, encoding="utf-8-sig") as file:
            for line in file.read().splitlines():
                if "=" not in line or line.startswith("#"): continue
                key, text = line.split("=", 1)
                texts[key] = text.split("\t#")[0].rstrip()
        return texts

    def text(self, english, bedrock):
        key = self.en.get(english)
        found = self.files.get(bedrock, {}).get(key) if key else None
        return found if found and found != english else None


# a Bedrock language the port's own words borrow from before English
PORT_SIBLINGS = {"es_MX": "es_ES", "pt_PT": "pt_BR", "fr_CA": "fr_FR", "en_GB": None}


class Translator:
    def __init__(self, java, port_text, vanilla=None):
        self.java = java
        self.port = port_text   # English: {Bedrock code: text}
        self.vanilla = vanilla or Vanilla(None)

    def own(self, english, bedrock):
        texts = self.port.get(english, {})
        return texts.get(bedrock) or texts.get(PORT_SIBLINGS.get(bedrock) or "")

    def text(self, english, code):
        """The language's text for an English one, or None when it has none (the line stays English)."""
        bedrock = LOCALES[code]
        own = self.own(english, bedrock)
        if own: return own
        found = self.java.text(english, code) or self.vanilla.text(english, bedrock)
        if found: return found
        for pattern, build in COMPOUNDS:
            match = pattern.match(english)
            if not match: continue
            parts = [p if p is None or p.startswith("§") else (self.text(p, code) or p) for p in match.groups()]
            if build == "rod":   # a Poke Rod is made with a ball: the ball's name, in the language's word for a rod
                ball = self.text(f"{match.group(1)} Ball", code) or self.text(f"{match.group(1)} Ball".replace("Poke ", "Poké "), code)
                template = self.own("%s Rod", bedrock)
                made = template.replace("%s", ball) if ball and template else None
            elif build == "tier":
                template = self.own("Tier %1$s to %2$s", bedrock)
                made = template.replace("%1$s", match.group(1)).replace("%2$s", match.group(2)) if template else None
            elif build == "aprijuice":
                made = _aprijuice(self.java, code, match.group(1), parts[1])
            elif isinstance(build, str):
                template = self.own(build[5:], bedrock)
                made = template.replace("%s", parts[0]) if template else None
            else:
                made = build(lambda e: self.text(e, code) or e, *parts)
            if made and made != english: return made
        return None


def read_lang(path):
    with open(path, encoding="utf-8-sig") as file:
        return [line for line in file.read().splitlines()]


def write_languages(packs_root, java_roots, port_text_path, vanilla_texts=None, only=None, log=print):
    """Writes texts/<code>.lang for every language beside each pack's en_US.lang, and lists them in languages.json;
    only names the pack folders to write, all by default."""
    with open(port_text_path, encoding="utf-8") as file: port_text = json.load(file)
    translator = Translator(Java(java_roots), port_text, Vanilla(vanilla_texts))
    codes = ["en_US"] + list(LOCALES.values())
    done = collections.Counter()
    total = 0
    for english_path in sorted(glob.glob(f"{packs_root}/*/texts/en_US.lang")):
        texts = os.path.dirname(english_path)
        if only is not None and os.path.basename(os.path.dirname(texts)) not in only: continue
        lines = read_lang(english_path)
        for code, bedrock in LOCALES.items():
            out = []
            for line in lines:
                if "=" not in line or line.lstrip().startswith("#"):
                    out.append(line)
                    continue
                key, english = line.split("=", 1)
                made = translator.text(english, code)
                if made:
                    done[bedrock] += 1
                    out.append(f"{key}={' '.join(made.splitlines())}")
                else:
                    out.append(line)
            with open(f"{texts}/{bedrock}.lang", "w", encoding="utf-8", newline="\n") as file:
                file.write("".join(l + "\n" for l in out))
        total += sum(1 for l in lines if "=" in l and not l.lstrip().startswith("#"))
        with open(f"{texts}/languages.json", "w", encoding="utf-8", newline="\n") as file:
            file.write(json.dumps(codes) + "\n")
    log(f"Languages: {len(LOCALES)} beside English, {total} lines each; translated: "
        + ", ".join(f"{c} {done[c]}" for c in LOCALES.values()))
    return done, total


def untranslated(packs_root, java_roots, port_text, code="ko_kr", vanilla_texts=None):
    """The English texts of every pack that one language has no translation for, with how often each appears."""
    translator = Translator(Java(java_roots), port_text, Vanilla(vanilla_texts))
    left = collections.Counter()
    for english_path in glob.glob(f"{packs_root}/*/texts/en_US.lang"):
        for line in read_lang(english_path):
            if "=" not in line or line.lstrip().startswith("#"): continue
            english = line.split("=", 1)[1]
            if not translator.text(english, code): left[english] += 1
    return left


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    roots = sorted(glob.glob(f"{HERE}/java*"))
    path = f"{HERE}/src/lang/port_text.json"
    port_text = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    bds = os.environ.get("BDS_DIR", "C:/GitHub/bedrock-server").replace("\\", "/")
    left = untranslated(f"{HERE}/development_resource_packs", roots, port_text, sys.argv[1] if len(sys.argv) > 1 else "ko_kr",
                        f"{bds}/resource_packs/vanilla/texts")
    print(len(left), "texts left,", sum(left.values()), "lines")
    for text, n in left.most_common(int(sys.argv[2]) if len(sys.argv) > 2 else 400): print(n, text)
