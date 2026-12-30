"""Check the final locale tables after the optional packs have been composed."""
import json
import re

from translate_texts import battle_names

SLOT = re.compile(r"%(?:(\d+)\$)?[sd]")
BROKEN_NUMBER = re.compile(r"%([1-9]\d*)(?:\$(?![sd])|(?![\d$%]))")
STATIC = re.compile(
    rb'(?:\b(?:tr|keyed)\s*\(|\btranslate["\x27]?\s*:)\s*'
    rb'["\x27\x60]([\w.:-]+)["\x27\x60]\s*(?=[,)}])'
)
NPC_NAMES = {
    "cobblemon:nurse": ("entity.minecraft.villager.nurse", "Nurse"),
    "cobblemon:poke_mart_clerk": ("", "Poké Mart Clerk"),
    "legendarymonuments:mustard": ("", "Mustard"),
    "legendarymonuments:student": ("", "Student"),
}


def slots(text):
    index = 0
    result = set()
    for match in SLOT.finditer(text.replace("%%", "")):
        if not match[1]:
            index += 1
        result.add(int(match[1]) if match[1] else index)
    return result


def safe_text(key, english, text):
    """Keep reordered arguments and escaped percent signs. Restore lost
    suffixes only when the English message actually takes those arguments.
    """
    if not text.strip() or text == english:
        return english
    if "%" not in english and "%" not in text:
        return text
    wanted = slots(english)
    if wanted and "%%" not in text:
        text = BROKEN_NUMBER.sub(lambda m: f"%{m[1]}$s" if int(m[1]) in wanted else m[0], text)
    # PokeNav appends values after these labels itself.
    if key.startswith("gui.cobblenav.spawn_data.") and not wanted and english.endswith(": "):
        text = re.sub(r"%(?:1\$)?s\s*$", "", text)
    return text if text.strip() and slots(text) == wanted else english


def lines(data):
    return dict(line.split("=", 1) for line in data.decode("utf-8-sig").splitlines()
                if "=" in line and not line.lstrip().startswith("#"))


def name_sources(files, read, english, ex):
    """Scripts use item.<id>.name even when the item declares an alternate
    key (e.g. doors, held items and loot balls) or a literal display name.
    """
    aliases = {}
    for path in files:
        if not path.endswith(".json") or not path.startswith(("items/", "entities/")):
            continue
        obj = json.loads(read(path).decode("utf-8-sig"))
        item = obj.get("minecraft:item")
        if item:
            ident = item["description"]["identifier"]
            key = f"item.{ident}.name"
            if english.get(key) or ident.startswith("minecraft:"):
                continue
            text = item.get("components", {}).get("minecraft:display_name")
            text = text.get("value") if isinstance(text, dict) else text
            if isinstance(text, str) and text.strip():
                if text in english:
                    aliases[key] = (text, english[text])
                elif not text.startswith(("item.", "tile.")):
                    aliases[key] = ("gui.rctmod.trainer_card.title" if text == "Trainer Card" else "", text)
            if ex and key not in aliases:
                raise ValueError(f"Missing item text for {key} in {path}")
        entity = obj.get("minecraft:entity", {}).get("description", {}).get("identifier", "")
        key = f"entity.{entity}.name"
        if ex and re.fullmatch(r"cobblemon:p\d{4}_\w+", entity) and not english.get(key):
            raise ValueError(f"Missing species text for {key} in {path}")
        if entity in NPC_NAMES and not english.get(key):
            aliases[key] = NPC_NAMES[entity]
    return aliases


def language_files(bp, rp, read_bp, read_rp, ex):
    paths = sorted(p for p in rp if p.startswith("texts/") and p.endswith(".lang"))
    source = "texts/en_US.lang"
    manifest = "texts/languages.json"
    if manifest in rp:
        declared = json.loads(read_rp(manifest).decode("utf-8-sig"))
        missing = sorted({f"texts/{locale}.lang" for locale in declared} - set(paths))
        if missing:
            raise ValueError(f"Missing declared locale files: {missing}")
    if source not in paths:
        if paths or manifest in rp:
            raise ValueError(f"Missing source locale {source}")
        return {}
    english = lines(read_rp(source))
    # The coordinates group has an empty upstream label in some locales.
    if "gui.cobblenav.spawn_data.coordinates" in english and not english["gui.cobblenav.spawn_data.coordinates"].strip():
        english["gui.cobblenav.spawn_data.coordinates"] = "Coordinates"
    aliases = name_sources(bp, read_bp, english, ex)
    if ex:
        blank = sorted(k for k, v in english.items() if not v.strip() and k not in aliases)
        if blank:
            raise ValueError(f"Empty EX text in {source}: {blank[:10]}")
        required = {key.decode() for p in bp if p.endswith(".js") for key in STATIC.findall(read_bp(p))}
        if "scripts/data.js" in bp:
            required.update(battle_names(read_bp("scripts/data.js").decode("utf-8-sig")))
        missing = sorted(k for k in required if not english.get(k) and k not in aliases)
        if missing:
            raise ValueError(f"Missing EX script text in {source}: {missing[:10]}")
    output = {}
    for path in paths:
        raw = read_rp(path)
        table = lines(raw)
        for key, value in english.items():
            table[key] = safe_text(key, value, table.get(key, ""))
        for key, (target, fallback) in sorted(aliases.items()):
            if not table.get(key, "").strip():
                table[key] = table.get(target) or fallback
        rendered = []
        for line in raw.decode("utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key = line.split("=", 1)[0]
                if key not in table:
                    continue
                line = f"{key}={table.pop(key)}"
            rendered.append(line)
        rendered.extend(f"{k}={v}" for k, v in table.items())
        output[path] = ("\n".join(rendered) + "\n").encode()
    return output
