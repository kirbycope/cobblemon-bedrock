"""Writes the resource pack merge probe (docs/split_ex.md, "Open"): a behavior and resource pack pair that adds one of
each kind of shared resource file and collides with Cobblemon on three names, to load beside Vanilla on a client.

    python tools/split/rp_probe/make.py [--out build/rp_probe]

What to look for in the client, with the probe loaded beside Cobblemon:
- probe:icon_new shows a magenta P icon and the name "Probe New Item" (item_texture.json and .lang merged);
- probe:block_new shows a block flashing red and blue (terrain_texture.json and flipbook_textures.json merged);
- "PROBE UI" at the top of the HUD beside Cobblemon's party slots (ui/_ui_defs.json and hud_screen.json merged);
- Cobblemon's own items, blocks and names unchanged (merged, not replaced);
- the three collisions say which pack is higher: the Poke Ball's icon (a green square is the probe's), its name
  ("Probe Ball Override" is the probe's) and apricorn planks (yellow and black checks are the probe's).
"""
import argparse
import json
import os
import shutil

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
BP_UUID, BP_DATA, RP_UUID, RP_MODULE = ("ad640cb8-0797-4476-b4a6-49f72ea2091c", "72146844-2915-431a-81f6-a2d31c4126a1",
                                        "1a8bf9e0-ca35-4d9e-b3e2-32210880c106", "58c674a1-63b0-4cba-9ae7-43d2a30c98f5")
VERSION = [1, 0, 0]


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        file.write(data if isinstance(data, str) else json.dumps(data, indent=2) + "\n")


def square(path, colour, size=(16, 16), letter=None):
    image = Image.new("RGBA", size, colour)
    if letter:
        ImageDraw.Draw(image).text((5, 2), letter, fill=(255, 255, 255, 255))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.save(path)


def make(out):
    if os.path.isdir(out):
        shutil.rmtree(out)
    bp, rp = os.path.join(out, "rp_probe_bp"), os.path.join(out, "rp_probe_rp")
    write(f"{bp}/manifest.json", {"format_version": 2,
        "header": {"name": "RP merge probe", "description": "Resource pack merge probe 1.0.0", "uuid": BP_UUID,
                   "version": VERSION, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "data", "uuid": BP_DATA, "version": VERSION}],
        "dependencies": [{"uuid": RP_UUID, "version": VERSION}]})
    write(f"{bp}/items/icon_new.json", {"format_version": "1.21.90", "minecraft:item": {
        "description": {"identifier": "probe:icon_new", "menu_category": {"category": "items"}},
        "components": {"minecraft:icon": "probe_new"}}})
    write(f"{bp}/blocks/block_new.json", {"format_version": "1.21.90", "minecraft:block": {
        "description": {"identifier": "probe:block_new", "menu_category": {"category": "construction"}},
        "components": {"minecraft:geometry": "minecraft:geometry.full_block",
                       "minecraft:material_instances": {"*": {"texture": "probe_block", "render_method": "opaque"}}}}})
    write(f"{rp}/manifest.json", {"format_version": 2,
        "header": {"name": "RP merge probe", "description": "Resource pack merge probe 1.0.0", "uuid": RP_UUID,
                   "version": VERSION, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "resources", "uuid": RP_MODULE, "version": VERSION}]})
    square(f"{rp}/textures/probe/icon_new.png", (220, 0, 220, 255), letter="P")
    square(f"{rp}/textures/probe/poke_ball.png", (0, 200, 0, 255))
    checks = Image.new("RGBA", (16, 16), (0, 0, 0, 255))
    for x in range(16):
        for y in range(16):
            if (x // 4 + y // 4) % 2 == 0:
                checks.putpixel((x, y), (255, 220, 0, 255))
    checks.save(f"{rp}/textures/probe/planks.png")
    frames = Image.new("RGBA", (16, 32), (220, 0, 0, 255))
    frames.paste((0, 0, 220, 255), (0, 16, 16, 32))
    frames.save(f"{rp}/textures/probe/block_anim.png")
    write(f"{rp}/textures/item_texture.json", {"resource_pack_name": "rp_probe", "texture_name": "atlas.items", "texture_data": {
        "probe_new": {"textures": "textures/probe/icon_new"},
        "poke_ball": {"textures": "textures/probe/poke_ball"}}})
    write(f"{rp}/textures/terrain_texture.json", {"resource_pack_name": "rp_probe", "texture_name": "atlas.terrain",
        "padding": 8, "num_mip_levels": 4, "texture_data": {
            "probe_block": {"textures": "textures/probe/block_anim"},
            "cobblemon_block_wood_apricorn_planks": {"textures": "textures/probe/planks"}}})
    write(f"{rp}/textures/flipbook_textures.json", [
        {"flipbook_texture": "textures/probe/block_anim", "atlas_tile": "probe_block", "ticks_per_frame": 10}])
    write(f"{rp}/blocks.json", {"format_version": [1, 1, 0], "probe:block_new": {"sound": "stone"}})
    write(f"{rp}/sounds/sound_definitions.json", {"format_version": "1.14.0", "sound_definitions": {
        "probe.beep": {"category": "ui", "sounds": ["sounds/random/orb"]}}})
    write(f"{rp}/texts/en_US.lang", "item.probe:icon_new=Probe New Item\n"
                                    "tile.probe:block_new.name=Probe Block\n"
                                    "item.cobblemon:poke_ball.name=Probe Ball Override\n")
    write(f"{rp}/ui/_ui_defs.json", {"ui_defs": ["ui/probe.json"]})
    write(f"{rp}/ui/probe.json", {"namespace": "probe", "label": {
        "type": "label", "text": "PROBE UI", "color": [1, 0, 1], "shadow": True, "font_scale_factor": 2.0,
        "anchor_from": "top_middle", "anchor_to": "top_middle", "offset": [0, 4], "layer": 50}})
    write(f"{rp}/ui/hud_screen.json", {"root_panel": {"modifications": [
        {"array_name": "controls", "operation": "insert_back", "value": {"probe_label@probe.label": {}}}]}})
    return bp, rp


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "rp_probe"))
    args = parser.parse_args()
    for path in make(os.path.abspath(args.out)):
        print(path)


if __name__ == "__main__":
    main()
