"""Builds the .mcaddon downloads from the packs port.py wrote, so nothing is copied into a zip by hand.

The archive is what Minecraft imports when the file is double-clicked: the behavior pack and the resource pack,
each in a folder of its own at the root with its manifest.json directly inside. Every file under the packs goes in
except the LOCAL_ONLY folders, which hold what only one machine has: the battle music tools/fetch_battle_music.py
downloads (the games' own tracks) and the hub's functions tools/build_hub.py writes for one location;
sound_definitions.json loses the sounds left out with them (present_sounds).

    python tools/build_addon.py                    # writes cobblemon-bedrock.mcaddon: Cobblemon (Vanilla)
    python tools/build_addon.py --part ex          # cobblemon-ex.mcaddon: Cobblemon EX, composed afresh into build/ex
    python tools/build_addon.py --part repel       # cobblemon-repel.mcaddon: one add-on, by its id or its file's name
    python tools/build_addon.py --all              # every one of them: Vanilla, EX and the 32 add-ons
    python tools/build_addon.py --all --check      # exits 1 if an archive on disk differs from what a build would produce

An add-on's archive is cobblemon-<slug>.mcaddon, the slug its parts.json name in lower case with a leading
"Cobblemon" dropped (Mega Showdown is cobblemon-mega-showdown.mcaddon), and holds its two packs as
<id>_behavior_pack/ and <id>_resource_pack/. EX's version is Vanilla's: every pack carries the one shared version.

What Minecraft requires of the zip (tools/build_template.py in one-block-bedrock found it out): forward slashes
in entry names, Deflate or Store, no zip64. Without zip64 an archive holds at most 65,535 entries, and EX came within
3,200 of that in 2.0.7, so only files go in: no entry for a folder (there were 4,753 of them), which unzipping makes
from the files' paths anyway. PowerShell's Compress-Archive writes backslashes in entry names and
Minecraft refuses the result, which is why this is Python's zipfile. Images and sounds, already compressed, are
stored rather than deflated, which builds faster and comes out no bigger.

The archive is made smaller than the repository without changing what is in it: every JSON file is written without
its indentation (the packs unpack about 150 MB smaller), and every PNG is re-encoded by Pillow's optimizer, kept only
where it comes out smaller and decodes to exactly the same pixels. A texture no JSON, script or lang file names is
left out (a layer only ever composited into an icon, say); the UI's and the fonts' are kept whatever, since the
scripts build UI texture names at run time and the game finds a glyph sheet by its file name. The repository keeps
its readable files.

Two things are left out to spare a phone's memory, which holds the textures as well as everything else (a 4 GB phone
drew Mega Showdown's Pokemon black and purple): an entity texture with the same pixels as another goes in once, every
entity naming it pointed at the one kept (duplicate_textures); and an animation nothing names (an entity, an
attachable, a controller or a script) is dropped from its file (played_animations). Neither touches what another
download names, since that download's entities expect it.

Cobblemon EX carries its larger entity textures a second time at half size, and its block textures of more than 128
pixels a side at 128 (Legendary Monuments' Temple Lock has faces of 1024, each 4 MB in the game's block atlas), for a phone with little memory (4 GB, where
Android ended the game while an EX world loaded): two subpacks, of which the game takes the one the device has the
memory for (SUBPACKS, small_textures). Everything else about the pack is the same in both, and the pack's settings
let a player with the memory for the full textures pick the small ones.

    python tools/build_addon.py --from build/vanilla --output build/cobblemon-vanilla.mcaddon

--from packs every file under another root's two pack folders instead of what git tracks here: Cobblemon alone,
which tools/split/build_vanilla.py assembles into the git-ignored build/vanilla.
"""

import argparse
import hashlib
import io
import json
import os
import sys
import re
import zipfile

import numpy
import pack_compaction
import pack_rigs
import pack_text

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "split"))
import compose_ex  # noqa: E402
import parts as parts_json  # noqa: E402

try:
    from PIL import Image
except ImportError:   # without Pillow the PNGs go in as they are
    Image = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKS = {   # folder in the archive -> pack in the repository
    "cobblemon_behavior_pack": "development_behavior_packs/cobblemon",
    "cobblemon_resource_pack": "development_resource_packs/cobblemon",
}
OUTPUT = os.path.join(ROOT, "cobblemon-bedrock.mcaddon")
SOURCE = ROOT   # where the packs are read from: the repository, or --from's root
STAMP = (2026, 1, 1, 0, 0, 0)   # a fixed timestamp keeps the archive byte-for-byte reproducible, so --check can compare it
STORED = {".png", ".jpg", ".jpeg", ".ogg", ".fsb"}
# the game takes the subpack with the highest memory_tier the device meets, a tier being 250 MB of RAM: 5 GB and up keeps
# the full textures, which are the pack's own files (its folder holds a note, since the game wants the folder there)
SUBPACKS = [{"folder_name": "small", "name": "Small textures", "memory_tier": 0}, {"folder_name": "full", "name": "Full textures", "memory_tier": 20}]
SMALL_FROM = 256 * 128   # an entity texture of this many pixels or more is halved in the small subpack
BLOCK_TEXTURES, SMALL_BLOCK = "textures/blocks/", 128   # a block's face larger than this is halved until it is not
LIMIT = 100 * 1024 * 1024   # GitHub refuses a file over 100 MB


def slug(name: str) -> str:
    """An add-on's archive name from its parts.json name: "Mega Showdown" is mega-showdown, "Cobblemon Pokemon Badges"
    pokemon-badges, "Trainer's Bag" trainers-bag."""
    words = re.sub(r"[^a-z0-9]+", "-", name.lower().replace("'", "")).strip("-")
    return words[len("cobblemon-"):] if words.startswith("cobblemon-") else words


def archives() -> dict[str, tuple[str, str | None, dict[str, str]]]:
    """Every download: its key (vanilla, ex, or an add-on's id) to its file, the root its packs are read from in full
    (None for what git tracks here) and its folders in the archive to its packs."""
    found = {"vanilla": ("cobblemon-bedrock.mcaddon", None, PACKS),
             "ex": ("cobblemon-ex.mcaddon", os.path.join(ROOT, "build", "ex"),
                    {"cobblemon_ex_behavior_pack": PACKS["cobblemon_behavior_pack"], "cobblemon_ex_resource_pack": PACKS["cobblemon_resource_pack"]})}
    for pid, part in sorted(parts_json.load()["parts"].items(), key=lambda item: item[1]["order"]):
        if not part.get("extracted"): continue
        found[pid] = (f"cobblemon-{slug(part['name'])}.mcaddon", None,
                      {f"{pid}_{kind}_pack": f"development_{kind}_packs/{pid}" for kind in ("behavior", "resource")})
    return found


# what a run leaves in the packs that never ships: the battle music tools/fetch_battle_music.py fetches, and the hub's
# functions tools/build_hub.py writes for the local test world
LOCAL_ONLY = ("development_resource_packs/cobblemon/sounds/battle/", "development_behavior_packs/cobblemon/functions/hub/")


def tracked(pack: str) -> list[str]:
    """The files under a pack, as paths relative to it, sorted: what port.py wrote there (the packs are not committed),
    without the LOCAL_ONLY folders; with --from, every file under that root's pack."""
    base = os.path.join(SOURCE, pack)
    if not os.path.isdir(base): return []
    files = sorted(os.path.relpath(os.path.join(d, f), base).replace(os.sep, "/") for d, _, fs in os.walk(base) for f in fs)
    return [f for f in files if not any(f"{pack}/{f}".startswith(local) for local in LOCAL_ONLY)]


def present_sounds(pack: str, files: list[str], data: bytes) -> bytes:
    """sound_definitions.json without the sounds whose files the archive leaves out, and without events left with
    none: the git-ignored battle music is defined on a machine that fetched it, and a definition naming a missing
    file is a content log error on every player's first join ("Invalid asset path sounds/battle/...")."""
    have = {os.path.splitext(f)[0] for f in files if f.startswith("sounds/")}
    definitions = json.loads(data)
    events = definitions.get("sound_definitions", definitions)
    dropped = False
    for name in list(events):
        sounds = events[name].get("sounds") if isinstance(events[name], dict) else None
        if not sounds: continue
        kept = [s for s in sounds if (s if isinstance(s, str) else s.get("name", "")) in have]
        if len(kept) == len(sounds): continue
        dropped = True
        if kept: events[name]["sounds"] = kept
        else: del events[name]
    return json.dumps(definitions, indent=2, ensure_ascii=False).encode("utf-8") if dropped else data


TEXTURE_NAME = re.compile(r"textures/[A-Za-z0-9_\-./]+")
ALWAYS_KEPT = ("textures/ui/", "textures/font/")


def named_textures(packs: dict[str, list[str]]) -> tuple[set[str], dict[str, list[str]]]:
    """Every "textures/..." string the packs' JSON, scripts and lang files hold, without .png: the names, and the same
    strings by the folder they name a start in, for names a script finishes at run time."""
    names: set[str] = set()
    for pack, files in packs.items():
        for relative in files:
            if not relative.endswith((".json", ".js", ".lang", ".material")): continue
            with open(os.path.join(SOURCE, pack, relative), encoding="utf-8", errors="ignore") as handle:
                for found in TEXTURE_NAME.findall(handle.read()):
                    found = found.rstrip("./")
                    names.add(found[:-4] if found.endswith(".png") else found)
    starts: dict[str, list[str]] = {}
    for name in names: starts.setdefault(name.rsplit("/", 1)[0], []).append(name)
    return names, starts


ANIMATION_NAME = re.compile(r"animation\.[A-Za-z0-9_\-.]+")
ANIMATION_START = re.compile(r"(animation\.[A-Za-z0-9_\-.]*)\$\{")   # a script finishing the name at run time
_animation_names: dict[tuple[str, str], tuple[set[str], set[str]]] = {}


def named_animations(packs: dict[str, list[str]]) -> tuple[set[str], set[str]]:
    """Every "animation...." name the packs name outside their own animation files: client entities, attachables,
    controllers and scripts (FX_ANIMS); and the starts of names scripts finish at run time (animation.cobblemon_fx.).
    Kept per pack, since every add-on's archive reads Cobblemon's packs again."""
    names: set[str] = set()
    starts: set[str] = set()
    for pack, files in packs.items():
        key = (SOURCE, pack)
        if key not in _animation_names:
            found: set[str] = set()
            begun: set[str] = set()
            for relative in files:
                if not relative.endswith((".json", ".js")) or relative.startswith("animations/"): continue
                with open(os.path.join(SOURCE, pack, relative), encoding="utf-8", errors="ignore") as handle: text = handle.read()
                found.update(n.rstrip(".") for n in ANIMATION_NAME.findall(text))
                begun.update(ANIMATION_START.findall(text))
            _animation_names[key] = (found, begun)
        names |= _animation_names[key][0]
        starts |= _animation_names[key][1]
    return names, starts


def played_animations(data: bytes, names: set[str], starts: set[str]) -> bytes | None:
    """A resource pack's animation file with only the animations something names (port.py writes every animation a
    model's Java file has, and the client parses and keeps every one: Mega Showdown's 787 that nothing plays, the
    emotion poses and the cries of forms that use their base form's, were 80 MB of a phone's RAM), or None when none is
    left. The file as it was when it is not plain JSON."""
    try: value = json.loads(data.decode("utf-8-sig"))
    except ValueError: return data
    animations = value.get("animations") if isinstance(value, dict) else None
    if not isinstance(animations, dict): return data
    kept = {k: v for k, v in animations.items() if k in names or any(k.startswith(s) for s in starts)}
    if len(kept) == len(animations): return data
    if not kept: return None
    value["animations"] = kept
    return json.dumps(value, indent=2, ensure_ascii=False).encode("utf-8")


def unused_texture(relative: str, names: set[str], starts: dict[str, list[str]]) -> bool:
    """A PNG under textures/ that nothing names, neither whole, nor by its folder, nor by a start of its name in it."""
    if not relative.startswith("textures/") or relative.startswith(ALWAYS_KEPT) or not relative.lower().endswith(".png"): return False
    path = relative[:-4]
    if path in names: return False
    folder = path.rsplit("/", 1)[0]
    return not (folder in names or any(path.startswith(p) for p in starts.get(folder, ())))


ENTITY_TEXTURES = "textures/entity/"


def pixel_digest(data):
    with Image.open(io.BytesIO(data)) as image:
        rgba = image.convert("RGBA")
    return hashlib.sha256(repr(rgba.size).encode() + rgba.tobytes()).digest()


def duplicate_textures(listed: dict[str, list[str]], keep: set[str], names: set[str], starts: dict[str, list[str]]) -> dict[str, str]:
    """{texture name: the name of the first texture with the same pixels} for the entity textures the archive carries:
    the client builds each texture an entity names when the world loads, by its name, so two files with one image cost
    twice, and a phone, whose textures share its RAM, holds both (Mega Showdown's 121 copies, a 4 GB phone drawing
    black and purple). The first by pack and path is kept; a texture keep holds (named by packs outside the archive)
    is never folded away, since they expect the file."""
    if Image is None: return {}
    first: dict[str, str] = {}
    folds: dict[str, str] = {}
    for pack in sorted(listed):
        for relative in listed[pack]:
            if not relative.startswith(ENTITY_TEXTURES) or not relative.endswith(".png") or unused_texture(relative, names, starts): continue
            with Image.open(os.path.join(SOURCE, pack, relative)) as image:
                rgba = image.convert("RGBA")
            digest = hashlib.md5(repr(rgba.size).encode() + rgba.tobytes()).hexdigest()
            name = relative[:-4]
            if digest in first and name not in keep: folds[name] = first[digest]
            else: first.setdefault(digest, name)
    return folds


def fold_names(data: bytes, folds: dict[str, str], pattern: re.Pattern | None) -> bytes:
    """JSON with every folded texture name pointed at the texture it is folded into."""
    if pattern is None: return data
    return pattern.sub(lambda m: b'"' + folds[m.group(1).decode()].encode() + b'"', data)


def compact_json(data: bytes) -> bytes:
    """The JSON without its whitespace, or as it was when it does not parse as plain JSON (a comment in it)."""
    try: value = json.loads(data.decode("utf-8-sig"))
    except ValueError: return data
    compact = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return compact if len(compact) < len(data) else data


def smaller_png(data: bytes) -> bytes:
    """The PNG re-encoded by Pillow's optimizer when that is smaller and decodes to the same pixels, else as it was."""
    if Image is None: return data
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            out = io.BytesIO()
            image.save(out, "PNG", optimize=True)
        if out.tell() >= len(data): return data
        with Image.open(io.BytesIO(data)) as a, Image.open(io.BytesIO(out.getvalue())) as b:
            same = a.size == b.size and a.convert("RGBA").tobytes() == b.convert("RGBA").tobytes()
        return out.getvalue() if same else data
    except Exception:
        return data


def small_block(data: bytes) -> bytes | None:
    """A block's texture larger than SMALL_BLOCK both ways, halved until it is not; none for the others (a flipbook is a
    narrow strip)."""
    if Image is None: return None
    small = None
    while True:
        with Image.open(io.BytesIO(small or data)) as image: width, height = image.size
        if min(width, height) <= SMALL_BLOCK: return small
        halved = half_size(small or data)
        if not halved: return small
        small = halved


def half_size(data: bytes) -> bytes | None:
    """An entity texture at half its width and height, or None for one too small to be worth it. A model reads its texture
    by proportion, so the smaller file fits the same model. Each four texels become the average of those that are not
    empty, or an empty one when three or four are: an empty texel (all zero) is one the glow materials leave out, and an
    average with it would tint the edges."""
    if Image is None: return None
    with Image.open(io.BytesIO(data)) as image:
        if image.width * image.height < SMALL_FROM or image.width % 2 or image.height % 2: return None
        texels = numpy.asarray(image.convert("RGBA"), dtype=numpy.float32)
    fours = numpy.stack([texels[y::2, x::2] for y in (0, 1) for x in (0, 1)])
    drawn = fours.any(axis=3, keepdims=True)
    count = drawn.sum(axis=0)
    small = numpy.where(count >= 2, (fours * drawn).sum(axis=0) / numpy.maximum(count, 1), 0)
    out = io.BytesIO()
    Image.fromarray(numpy.round(small).astype(numpy.uint8), "RGBA").save(out, "PNG", optimize=True)
    return out.getvalue()


GROUPABLE = ("animations", "animation_controllers", "render_controllers")
GROUP_FILES = 64
GROUP_BYTES = 1024 * 1024


def group_definitions(kind, files):
    """Pack unique definitions together under the first file's original path.

    Keep every file participating in a name collision separate. A single file
    can contain both shared and unique IDs. Bedrock's load order still matters.
    """
    rows, seen, repeated = [], set(), set()
    for path, data in files:
        try:
            obj = json.loads(data)
        except ValueError:
            # A commented file could define any of the same names.
            yield from files
            return
        defs = obj.get(kind) if isinstance(obj, dict) else None
        if not isinstance(defs, dict):
            yield from files
            return
        keys = [key.casefold() for key in defs]
        for key in keys:
            if key in seen: repeated.add(key)
            seen.add(key)
        rows.append((path, data, obj, keys))

    groups = {}
    for path, data, obj, keys in rows:
        version = obj.get("format_version")
        if (not isinstance(version, str) or set(obj) != {"format_version", kind}
                or not keys or any(key in repeated for key in keys)):
            yield path, data
            continue
        batches = groups.setdefault(version, [])
        if not batches or len(batches[-1]) >= GROUP_FILES or sum(len(d) for _, d, _ in batches[-1]) + len(data) > GROUP_BYTES:
            batches.append([])
        batches[-1].append((path, data, obj[kind]))
    for version, batches in groups.items():
        for batch in batches:
            path, data, _ = batch[0]
            if len(batch) > 1:
                entries = {key: value for _, _, defs in batch for key, value in defs.items()}
                data = json.dumps({"format_version": version, kind: entries}, separators=(",", ":"), ensure_ascii=False).encode()
            yield path, data


def build(packs: dict[str, str] = PACKS, names_from: dict[str, list[str]] | None = None,
          elsewhere: dict[str, list[str]] | None = None, small_textures: bool = False, part: str | None = None) -> bytes:
    """The archive of packs (folder in the archive to pack folder). A texture is kept when the packs, or names_from (the
    packs an add-on's textures may be named by: Vanilla's, whose entities name a model's texture an add-on replaces),
    name it. A texture names_from or elsewhere (every other download's packs) names is never folded into a copy, since
    an entity in another download names it by its path. With small_textures the resource pack gets SUBPACKS."""
    def add(path: str, data: bytes) -> None:
        if len(archive.filelist) >= zipfile.ZIP_FILECOUNT_LIMIT:
            raise ValueError(f"Classic ZIP entry limit exceeded at {path}. Reduce the packaged file count.")
        info = zipfile.ZipInfo(path, STAMP)
        info.external_attr = 0o666 << 16
        info.compress_type = zipfile.ZIP_STORED if os.path.splitext(path)[1].lower() in STORED else zipfile.ZIP_DEFLATED
        archive.writestr(info, data, compresslevel=9)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED, allowZip64=False) as archive:
        listed = {pack: tracked(pack) for pack in packs.values()}
        compact = pack_compaction.Compaction(ROOT, SOURCE, listed, part)
        names, starts = named_textures({**(names_from or {}), **listed})
        # named by packs outside the archive, or by a script or lang file, which the folding does not rewrite
        outside = named_textures({p: f for p, f in {**(names_from or {}), **(elsewhere or {})}.items() if p not in listed})[0]
        scripted = named_textures({p: [f for f in fs if not f.endswith((".json", ".material"))] for p, fs in listed.items()})[0]
        extras = {}

        def reader(pack):
            def read(path):
                with open(os.path.join(SOURCE, pack, path), "rb") as handle:
                    return handle.read()
            return read

        bp = next((p for p in listed if "behavior_packs/" in p), None)
        rp = next((p for p in listed if "resource_packs/" in p), None)
        if bp and rp:
            compact.replacements.update(pack_text.language_files(listed[bp], listed[rp], reader(bp), reader(rp), part == "ex"))
        if part == "ex":
            removed, edits, extras = pack_compaction.ex_files(listed[bp], listed[rp], reader(bp), reader(rp))
            compact.replacements.update(edits)
            unused, slots = pack_compaction.ex_textures(listed[rp], reader(rp), names, scripted, pixel_digest if Image else None)
            listed = {pack: [p for p in paths if p not in removed and p not in unused] for pack, paths in listed.items()}
        folds = duplicate_textures(listed, outside | scripted, names, starts)
        if part == "ex":
            folds.update(slots)
        pattern = re.compile(rb'"(' + b"|".join(re.escape(k.encode()) for k in sorted(folds, key=len, reverse=True)) + rb')(?:\.png)?"') if folds else None
        # an animation is kept when anything in this archive, Vanilla's packs or another download names it
        played, played_starts = named_animations({**(names_from or {}), **(elsewhere or {}), **listed})
        aliases, controllers = {}, {}
        if part == "ex":
            rp = packs["cobblemon_ex_resource_pack"]
            def source_file(path):
                with open(os.path.join(SOURCE, rp, path), "rb") as handle: return handle.read()
            script_names = set()
            actor_clips, shared_clips = {}, set()
            for pack, files in listed.items():
                for path in files:
                    if path.endswith(".js"):
                        with open(os.path.join(SOURCE, pack, path), "rb") as handle:
                            raw = handle.read()
                            script_names.update(n.decode() for n in pack_compaction.SCRIPT_NAME.findall(raw))
                            pack_rigs.script_clips(raw, actor_clips, shared_clips)
            controllers = pack_compaction.shared_controllers(listed[rp], source_file, script_names)
            aliases = pack_compaction.client_aliases(listed[rp], source_file, played, played_starts, script_names)
            guards = pack_rigs.rig_guards(listed[rp], source_file, aliases, shared_clips, actor_clips)
        for folder, pack in packs.items():
            files = listed[pack]
            for path, data in extras.items():
                if path.startswith("scripts/") == (pack == bp):
                    add(f"{folder}/{path}", data)
            resource = "resource_packs" in pack.replace(os.sep, "/")
            groups = {k: [] for k in (*GROUPABLE, "models")} if folder == "cobblemon_ex_resource_pack" else {}
            for relative in files:
                if relative in compact.redirects or unused_texture(relative, names, starts) or relative[:-4] in folds: continue
                with open(os.path.join(SOURCE, pack, relative), "rb") as handle: data = handle.read()
                data = compact.rewrite(relative, data)
                if resource and relative.startswith("animations/") and relative.endswith(".json"):
                    data = played_animations(data, played, played_starts)
                    if data is None: continue
                if relative == "sounds/sound_definitions.json": data = present_sounds(pack, files, data)
                # Block definitions in the behavior pack reference client geometry too.
                # Server-side animations are in a different namespace from client animations.
                if aliases and (resource or relative.startswith("blocks/")):
                    data = pack_compaction.compact_client(relative, data, aliases)
                    if data is None: continue
                if part == "ex" and resource:
                    data = pack_compaction.compact_resource(relative, data, controllers, guards)
                    if data is None: continue
                if relative.endswith(".json"): data = compact_json(fold_names(data, folds, pattern))
                elif relative.lower().endswith(".png"): data = smaller_png(data)
                if small_textures and resource and relative == "manifest.json":
                    data = compact_json(json.dumps({**json.loads(data), "subpacks": SUBPACKS}).encode())
                kind = relative.partition("/")[0]
                if kind in groups and relative.endswith(".json"):
                    groups[kind].append((relative, data))
                    continue
                add(f"{folder}/{relative}", data)
                if small_textures and relative.startswith((ENTITY_TEXTURES, BLOCK_TEXTURES)) and relative.endswith(".png"):
                    small = half_size(data) if relative.startswith(ENTITY_TEXTURES) else small_block(data)
                    if small: add(f"{folder}/subpacks/small/{relative}", small)
            for kind, candidates in groups.items():
                grouped = pack_compaction.group_models(candidates) if kind == "models" else group_definitions(kind, candidates)
                for path, data in grouped:
                    add(f"{folder}/{path}", data)
            if small_textures and resource: add(f"{folder}/subpacks/full/readme.txt", b"The full textures are the pack's own files.")
    return buffer.getvalue()


def write(data: bytes, output: str, packs: dict[str, str], check: bool) -> bool:
    """Writes one archive, or with check says whether the one on disk is it; False when it is not up to date."""
    current = os.path.exists(output) and open(output, "rb").read() == data
    if check:
        print(f"up to date: {os.path.relpath(output, ROOT)}" if current else f"out of date: {os.path.relpath(output, ROOT)}")
        return current
    with open(output, "wb") as handle: handle.write(data)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        files = [i for i in archive.infolist() if not i.is_dir()]
        versions = {f: json.loads(archive.read(f"{f}/manifest.json"))["header"]["version"] for f in packs}
    print(f"wrote {os.path.relpath(output, ROOT)}: {len(files)} files, {len(data) / 1024 / 1024:.1f} MB, "
          + ", ".join(f"{f} {'.'.join(map(str, v))}" for f, v in versions.items()))
    remaining = zipfile.ZIP_FILECOUNT_LIMIT - len(files)
    if remaining < 2000: print(f"warning: only {remaining} classic ZIP entries left")
    if len(data) > LIMIT: print(f"warning: over GitHub's {LIMIT // 1024 // 1024} MB file limit")
    return True


def build_part(key: str, output_dir: str, check: bool, output: str | None = None) -> bool:
    """One download by its key: vanilla, ex (composed first, at Vanilla's version) or an add-on's id."""
    global SOURCE
    name, source, packs = archives()[key]
    if key == "ex":
        with open(os.path.join(ROOT, PACKS["cobblemon_behavior_pack"], "manifest.json"), encoding="utf-8") as handle:
            version = json.load(handle)["header"]["version"]
        if not compose_ex.compose(None, source, version=version): return False
    SOURCE = source or ROOT
    try:
        vanilla = None
        if key not in ("vanilla", "ex"):
            SOURCE = ROOT
            vanilla = {pack: tracked(pack) for pack in PACKS.values()}
        # EX is one composed pack; every other download sits beside the others, whose entities may name its textures
        others = None if key == "ex" else {pack: tracked(pack) for k, (_, _, ps) in archives().items() if k not in ("ex", key) for pack in ps.values()}
        return write(build(packs, vanilla, others, small_textures=key == "ex", part=key), output or os.path.join(output_dir, name), packs, check)
    finally:
        SOURCE = ROOT


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="report whether the archive is up to date instead of writing it")
    parser.add_argument("--part", help="one download: ex, or an add-on by its parts.json id or its archive's name (repel)")
    parser.add_argument("--all", action="store_true", help="every download: Vanilla, EX and each add-on")
    parser.add_argument("--dir", default=ROOT, help="where --part and --all write (default: the repository's root)")
    parser.add_argument("--output", default=OUTPUT)
    parser.add_argument("--from", dest="source", help="pack another root's development_*_packs/cobblemon, every file in them")
    args = parser.parse_args()
    global SOURCE
    if args.all or args.part:
        known = archives()
        keys = list(known) if args.all else [next((k for k, (name, _, _) in known.items()
                                                   if args.part in (k, name, name[len("cobblemon-"):-len(".mcaddon")])), args.part)]
        unknown = [k for k in keys if k not in known]
        if unknown:
            print(f"no download named {unknown[0]}; known: {', '.join(known)}")
            return 2
        results = [build_part(key, os.path.abspath(args.dir), args.check) for key in keys]
        return 0 if all(results) else 1
    if not args.source:
        return 0 if build_part("vanilla", ROOT, args.check, args.output) else 1
    SOURCE = os.path.abspath(args.source)
    return 0 if write(build(), args.output, PACKS, args.check) else 1


if __name__ == "__main__":
    sys.exit(main())
