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
- the scripts' messages, forms and action bar text are tr("key", "English", ...) calls (src/scripts/text.js): each
  pair is added to the pack's en_US.lang, and a key of a Java mod's takes that mod's text for the language;
- anything else stays English, as Bedrock and Java show a key a language lacks.

A language Java has fewer keys for borrows its neighbour's before English (Mexican Spanish from Spain's, Canadian
French from France's), as SIBLINGS lists.
"""
import collections
import unicodedata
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
            base = root.replace("\\", "/").rstrip("/")
            for path in sorted(glob.glob(f"{root}/**/lang/en_us.json", recursive=True)):
                path = path.replace("\\", "/")
                # a mod's own Gradle output, below the root: a run of port.py under build/runs (release_local.py) has
                # build/ above every root, and skipping on that dropped every Java translation from its packs
                if "/build/" in path[len(base):]: continue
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

    def english_keys(self, prefixes):
        """Every Java key starting with one of prefixes, and its English, {key: English}: the first mod's where two have it."""
        found = {}
        for text, places in self.en.items():
            for _, key in places:
                if key.startswith(tuple(prefixes)): found.setdefault(key, text)
        return found

    def key_text(self, key, code):
        """A Java key's text in one language, from whichever mod has it; a language file that only repeats the
        English (Java's thinner languages do) has no text for it."""
        if not hasattr(self, "_by_key"):
            self._by_key = collections.defaultdict(dict)   # key: {java code: text}, the first mod's
            for (folder, c), texts in self.files.items():
                for k, text in texts.items():
                    if isinstance(text, str): self._by_key[k].setdefault(c, text)
            self._english = {k: text for text, places in self.en.items() for _, k in places}
        found, english = self._by_key.get(key, {}), self._english.get(key)
        for each in [code] + SIBLINGS.get(code, []):
            if found.get(each) and found[each] != english: return found[each]
        return None


def _aprijuice(java, code, quality, juice):
    prefix = java.key_text(f"item.cobblemon.aprijuice.prefix.{quality.lower()}", code)
    form = java.key_text("item.cobblemon.aprijuice.quality_format", code) or "%1$s %2$s"
    if not prefix: return None
    return form.replace("%1$s", prefix).replace("%2$s", juice)


# a compound the port builds: its pattern, and how the translated parts make the language's text; "port:" names a
# template in port_text.json (with %s for the part), anything else is a function of (java, code, *translated parts)
# CobbleHats' hats are named for a Pokemon ("Goomy Hat"), and only those take the templates below: a move is a Scary Face
HAT_POKEMON = ("(?:Alolan |Galarian )?(?:Ampharos|Applin|Blaziken|Breloom|Buizel|Buneary|Chinchou|Diglett|Dratini|Flygon|Goomy|Haxorus|Hoothoot|Hoppip|"
               "Ludicolo|Magnemite|Meowth|Morelull|Nickit|Paras|Pinsir|Scorbunny|Staryu|Sylveon|Toedscool|Umbreon|Weedle|Wiglett)")
COMPOUNDS = [
    (re.compile(r"^(§.)(.+?)(§r)?$"), lambda t, colour, name, end: f"{colour}{name}{end or ''}"),
    (re.compile(r"^Spawn (.+)$"), "port:Spawn %s"),
    (re.compile(r"^Potted (.+)$"), "port:Potted %s"),
    (re.compile(r"^(.+ Berry) Bush$"), "port:%s Bush"),
    (re.compile(r"^(.+) Leaf Litter$"), "port:%s Leaf Litter"),
    (re.compile(r"^(.+) Plushie$"), "port:%s Plushie"),
    (re.compile(r"^(.+) Shiny$"), "port:%s (Shiny)"),
    *((re.compile(f"^({HAT_POKEMON}) {word}$"), f"port:%s {word}") for word in ("Hat", "Ears", "Shroom", "Cap", "Glasses", "Clip", "Buoy", "Face")),
    (re.compile(r"^(.+) Rod$"), "rod"),
    (re.compile(r"^Tier (\d+) to (\d+)$"), "tier"),
    (re.compile(r"^Box (\d+)$"), "box"),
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
            elif build == "box":   # a PC box's default name, from Java's "Box %1$s"
                template = self.java.key_text("cobblemon.ui.pc.box.title", code)
                made = template.replace("%1$s", match.group(1)) if template else None
            elif build == "aprijuice":
                made = _aprijuice(self.java, code, match.group(1), parts[1])
            elif isinstance(build, str):
                template = self.own(build[5:], bedrock)
                made = template.replace("%s", parts[0]) if template else None
            else:
                made = build(lambda e: self.text(e, code) or e, *parts)
            if made and made != english: return made
        return None


# tr("key", "English" in a script (src/scripts/text.js): the key and its English, a plain double-quoted string
SCRIPT_TEXT = re.compile(r'\b(?:tr|keyed)\(\s*"([A-Za-z0-9_.:-]+)"\s*,\s*"((?:\\.|[^"\\])*)"')


STRING = r'"((?:\\.|[^"\\])*)"'
# a call whose key is a template of string constants (`${G}spawn_data.bucket`) or whose English is a constant object's
# string (TEXT.nav, DYNAMAX_TEXT.gmax_possible)
SCRIPT_TEXT_NAMED = re.compile(r'\b(?:tr|keyed)\(\s*(?:"([A-Za-z0-9_.:-]+)"|`([A-Za-z0-9_.:${}-]+)`)\s*,\s*'
                               r'(?:' + STRING + r'|([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\b(?!\s*\())')
CONST_STRING = re.compile(r'^\s*(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*' + STRING + r'\s*;', re.M)
CONST_OBJECT = re.compile(r'^\s*(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*\{(.*?)\}\s*;', re.M | re.S)
OBJECT_STRING = re.compile(r'(?:^|[,{\s])(?:([A-Za-z_$][\w$]*)|' + STRING + r')\s*:\s*' + STRING)


def script_constants(source):
    """A script's string constants and its constant objects' string properties ({name: text}, {name: {prop: text}}), each
    split into the file's own and those it exports, for script_text to read keys and English given by name."""
    own, exported = ({}, {}), ({}, {})
    for export, name, text in CONST_STRING.findall(source):
        for table in (own, exported) if export else (own,): table[0][name] = json.loads(f'"{text}"')
    for export, name, body in CONST_OBJECT.findall(source):
        props = {bare or json.loads(f'"{quoted}"'): json.loads(f'"{text}"') for bare, quoted, text in OBJECT_STRING.findall(body)}
        if props:
            for table in (own, exported) if export else (own,): table[1][name] = props
    return own, exported


def script_text(scripts, beside=None):
    """Every tr() and keyed() call's key and English in the .js files under a pack's scripts folder, {key: English}; a key whose
    calls give it different English is an error, as only one can be the en_US.lang line. A key may be a template of string
    constants and the English a constant object's string, from the same file or exported by another in the folder (the
    data files port.py writes, such as Mega Showdown's dynamax_data.js) or in the beside folder: in a run a release
    cuts an add-on from, those data files are still in Cobblemon's own scripts. A call naming anything else is skipped."""
    paths = sorted(glob.glob(f"{scripts}/**/*.js", recursive=True))
    sources = {}
    for path in paths:
        with open(path, encoding="utf-8") as file: sources[path] = file.read()
    shared = ({}, {})
    others = []
    for path in sorted(glob.glob(f"{beside}/**/*.js", recursive=True)) if beside else []:
        with open(path, encoding="utf-8") as file: others.append(file.read())
    for source in others + list(sources.values()):   # the folder's own win
        _, exported = script_constants(source)
        shared[0].update(exported[0]); shared[1].update(exported[1])
    found = {}
    def add(path, key, english):
        if found.setdefault(key, english) != english:
            raise ValueError(f"{path}: tr(\"{key}\") has two English texts: {found[key]!r} and {english!r}")
    for path, source in sources.items():
        for key, english in SCRIPT_TEXT.findall(source):
            add(path, key, json.loads(f'"{english}"'))
        own, _ = script_constants(source)
        strings, objects = {**shared[0], **own[0]}, {**shared[1], **own[1]}
        for literal, template, english, obj, prop in SCRIPT_TEXT_NAMED.findall(source):
            if literal and english: continue   # SCRIPT_TEXT's
            key = literal
            if template:
                parts = re.split(r"\$\{([A-Za-z_$][\w$]*)\}", template)
                if any(i % 2 and part not in strings for i, part in enumerate(parts)) or "$" in "".join(parts[::2]): continue
                key = "".join(strings[part] if i % 2 else part for i, part in enumerate(parts))
                if not re.fullmatch(r"[A-Za-z0-9_.:-]+", key): continue
            text = json.loads(f'"{english}"') if english else objects.get(obj, {}).get(prop)
            if text is not None: add(path, key, text)
    return found


SCRIPT_TEMPLATE_KEY = re.compile(r'\b(?:tr|keyed)\(\s*`([^`]*)`')
# a family a script names by a prefix the game itself already names (item and entity names) or the core pack carries
# (Cobblemon's moves, types, abilities and screens): not repeated in an add-on's languages
FAMILY_SKIP = ("item.", "entity.", "tile.", "cobblemon.")


def script_families(scripts):
    """The key prefixes an add-on's scripts build keys from at run time (`moon.cobblenav.${name}`): the literal text before
    the first part that is not a string constant, where it names a family of its own (two dots or more, FAMILY_SKIP
    left out). write_languages gives such a pack every Java key of each family, which script_text cannot list."""
    prefixes = set()
    for path in sorted(glob.glob(f"{scripts}/**/*.js", recursive=True)):
        with open(path, encoding="utf-8") as file: source = file.read()
        own, _ = script_constants(source)
        for template in SCRIPT_TEMPLATE_KEY.findall(source):
            template = re.sub(r"\$\{([A-Za-z_$][\w$]*)\}", lambda m: own[0].get(m.group(1), m.group(0)), template)
            if "${" not in template: continue
            prefix = template.split("${", 1)[0]
            if prefix.count(".") >= 2 and re.fullmatch(r"[A-Za-z0-9_.:-]+", prefix) and not prefix.startswith(FAMILY_SKIP): prefixes.add(prefix)
    return prefixes


def data_names(scripts):
    """The names the scripts show from the port's battle data (scripts/data.js, which port.py writes), under Java
    Cobblemon's keys for them, {key: English}: every move (cobblemon.move.<id>), ability (cobblemon.ability.<id>), nature
    and type. text.js names them by these keys, so each has its line even where Java has no translation."""
    path = f"{scripts}/data.js"
    if not os.path.exists(path): return {}
    with open(path, encoding="utf-8") as file:
        return battle_names(file.read())


def battle_names(source):
    """Derive the same dynamic keys at generation and at final archive validation."""
    def const(name):
        found = re.search(rf"^export const {name} = (.*?);?\s*$", source, re.M)
        return json.loads(found.group(1)) if found else {}
    names = {f"cobblemon.move.{id}": move["name"] for id, move in const("MOVES").items() if move.get("name")}
    names.update({f"cobblemon.ability.{id}": name for id, name in const("ABILITY_NAMES").items()})
    # and the descriptions the Summary and PC show by key (cobblemon.move.<id>.desc), the port's text being Java's
    names.update({f"cobblemon.move.{id}.desc": text for id, text in const("MOVE_DESC").items() if text})
    names.update({f"cobblemon.ability.{id}.desc": text for id, text in const("ABILITY_DESC").items() if text})
    names.update({f"cobblemon.nature.{id}": id.capitalize() for id in const("NATURES")})
    names.update({f"cobblemon.type.{id}": id.capitalize() for id in const("TYPES") if re.fullmatch(r"[a-z]+", id)})
    return names


def add_script_text(english_path, keys):
    """Puts the scripts' keys in a pack's en_US.lang, under a heading of their own at the end, replacing any line of
    the same key; the lines as they now are."""
    heading = "## Script text: tr() calls in the pack's scripts (tools/translate_texts.py)"
    lines = read_lang(english_path) if os.path.exists(english_path) else []
    if heading in lines: lines = lines[:lines.index(heading)]
    lines = [l for l in lines if l.split("=", 1)[0] not in keys]
    while lines and not lines[-1].strip(): lines.pop()
    lines += ["", heading] + [f"{key}={english}" for key, english in sorted(keys.items())]
    os.makedirs(os.path.dirname(english_path), exist_ok=True)
    with open(english_path, "w", encoding="utf-8", newline="\n") as file:
        file.write("".join(l + "\n" for l in lines))
    return lines


def read_lang(path):
    with open(path, encoding="utf-8-sig") as file:
        return [line for line in file.read().splitlines()]


def split_text(template, side, style=""):
    """One side of a template around its "%1$s" (0 before, 1 after), between "§r" codes so the line is never empty and
    its spaces at either end stay; style is a formatting code put first (\u00a7l for bold)."""
    parts = template.split("%1$s", 1)
    return "\u00a7r" + style + (parts[side] if len(parts) == 2 else (template if side == 0 else "")) + "\u00a7r"


LINEBREAK = "~LINEBREAK~"   # Bedrock's line break inside a .lang value


def text_width(text):
    """A text's width in Latin letters: a wide character (Hangul, kana, CJK, full-width forms) counts two, a formatting
    code nothing."""
    text = re.sub("\u00a7.", "", text)
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)


def wrap_width(text, width):
    """A text's lines, each at most width wide (text_width): broken at spaces, and inside a word only where the word
    alone is wider than a line (Japanese and Chinese, which have no spaces)."""
    lines, line = [], ""
    for word in text.split(" "):
        if not word: continue
        if text_width(line) + (1 if line else 0) + text_width(word) <= width:
            line = f"{line} {word}" if line else word
        elif text_width(word) <= width:
            lines.append(line); line = word
        else:
            if line and text_width(line) + 2 > width: lines.append(line); line = ""
            elif line: line += " "
            for c in word:
                if line and text_width(line + c) > width: lines.append(line); line = ""
                line += c
    if line: lines.append(line)
    return [l for l in lines if l]


def joined_text(texts, width, prefix=""):
    """Several texts as one .lang value, each wrapped to width (wrap_width), the lines joined by Bedrock's line break,
    each line starting with prefix (a colour code)."""
    return LINEBREAK.join(prefix + line for text in texts for line in wrap_width(text, width))


def write_languages(packs_root, java_roots, port_text_path, vanilla_texts=None, only=None, log=print, scripts_root=None, ui_text=None,
                    ui_split=None, ui_join=None):
    """Writes texts/<code>.lang for every language beside each pack's en_US.lang, and lists them in languages.json;
    only names the pack folders to write, all by default. scripts_root is the behavior packs' folder: a pack whose
    behavior pack of the same name has tr() calls in its scripts gets their keys in its en_US.lang first. ui_text is
    {pack: {key: English}}, the keys a pack's screens name in their labels (port.py's UI_TEXT), written the same way.
    ui_split is {pack: {key: (Java key, side, English template[, style])}}: the text before (side 0) or after (side 1) the
    "%1$s" in each language's own text for that Java key, for a screen that shows a name between two keys.
    ui_join is {pack: {key: ([(Java key, English text), ...], width, prefix)}}: the texts of those Java keys in each language,
    each wrapped to width and joined by line breaks (joined_text), as an item's tooltip; a language without any of them
    keeps the English, and one with only some has the English for the rest."""
    with open(port_text_path, encoding="utf-8") as file: port_text = json.load(file)
    java = Java(java_roots)
    translator = Translator(java, port_text, Vanilla(vanilla_texts))
    codes = ["en_US"] + list(LOCALES.values())
    done = collections.Counter()
    total = scripted = 0
    english_paths = set(glob.glob(f"{packs_root}/*/texts/en_US.lang"))
    script_keys, split_keys, join_keys = {}, {}, {}
    for scripts in glob.glob(f"{scripts_root}/*/scripts") if scripts_root else []:
        name = os.path.basename(os.path.dirname(scripts))
        if only is not None and name not in only: continue
        splits = (ui_split or {}).get(name, {})
        joins = (ui_join or {}).get(name, {})
        families = java.english_keys(script_families(scripts)) if name != "cobblemon" else {}
        keys = {**families, **data_names(scripts), **(ui_text or {}).get(name, {}), **script_text(scripts, f"{scripts_root}/cobblemon/scripts" if name != "cobblemon" else None),
                **{k: split_text(s[2], s[1], *s[3:]) for k, s in splits.items()},
                **{k: joined_text([t for _, t in parts], width, prefix) for k, (parts, width, prefix) in joins.items()}}
        if not keys: continue
        # the resource pack may not be there yet: an empty tree has none for Mega Showdown until its manifest is written
        english_path = f"{packs_root}/{name}/texts/en_US.lang"
        add_script_text(english_path, keys)
        english_paths.add(english_path)
        script_keys[os.path.normpath(english_path)] = keys
        split_keys[os.path.normpath(english_path)] = splits
        join_keys[os.path.normpath(english_path)] = joins
        scripted += len(keys)
    for english_path in sorted(english_paths):
        texts = os.path.dirname(english_path)
        if only is not None and os.path.basename(os.path.dirname(texts)) not in only: continue
        lines = read_lang(english_path)
        keys = script_keys.get(os.path.normpath(english_path), {})
        splits = split_keys.get(os.path.normpath(english_path), {})
        joins = join_keys.get(os.path.normpath(english_path), {})
        for code, bedrock in LOCALES.items():
            out = []
            for line in lines:
                if "=" not in line or line.lstrip().startswith("#"):
                    out.append(line)
                    continue
                key, english = line.split("=", 1)
                if key in joins:
                    parts, width, prefix = joins[key]
                    found = [java.key_text(k, code) for k, _ in parts]
                    made = joined_text([f or t for f, (_, t) in zip(found, parts)], width, prefix) if any(found) else None
                elif key in splits:
                    template = java.key_text(splits[key][0], code)
                    made = split_text(template, splits[key][1], *splits[key][3:]) if template else None
                else:
                    made = (java.key_text(key, code) if key in keys else None) or translator.text(english, code)
                if made == english: made = None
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
    log(f"Languages: {len(LOCALES)} beside English, {total} lines each ({scripted} from scripts); translated: "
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
