![Cobblemon](/cobblemon-bedrock.png)

# cobblemon-bedrock

[Cobblemon](https://gitlab.com/cable-mc/cobblemon), the open-source Pokemon mod for Minecraft Java Edition, ported to
Minecraft Bedrock Edition, with 32 of the Java mods and datapacks people play it with.

Since 2.0.0 it comes as Cobblemon on its own or as Cobblemon EX, and each add-on is a download of its own in the same
release:

| Download | What it is |
| --- | --- |
| [cobblemon-bedrock.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-bedrock.mcaddon) | Cobblemon on its own: Pokemon in the world, battles, Poke Balls, the party and the PC, the Pokedex, evolution, pastures, berries, apricorns and fossils |
| [cobblemon-ex.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-ex.mcaddon) | Cobblemon EX: Cobblemon with every add-on in one pack pair. It is what the 1.x releases were, and it keeps their pack ids, so a world made before 2.0.0 opens in EX with its party, PC, money and progress |

## Installing

1. Download Cobblemon (plus any addons you want), or Cobblemon EX, from the latest release
1. Double-click each file. Minecraft imports its behavior pack and its resource pack.
1. In the world's settings, under Behavior Packs, turn on Cobblemon (or Cobblemon EX), then each add-on. Each
   behavior pack brings its own resource pack with it. Keep the add-ons above Cobblemon in the active list, so the
   models and textures an add-on replaces show.
1. A few add-ons need others turned on as well: Radical Gyms and Structures needs Radical Cobblemon Trainers and
   CobbleFurnies, RCT Badges needs Radical Cobblemon Trainers and Cobblemon Pokemon Badges, Spawn Notification needs
   Tim Core, and Unchained needs Tim Core and Counter.

A world made before 2.0.0 needs Cobblemon EX: Cobblemon on its own has new pack ids and sees none of the old world's
Pokemon data. Do not add separate add-ons in an EX world: EX already holds them.

No experiments are needed. The scripts use the stable `@minecraft/server` 2.6.0 and `@minecraft/server-ui` 2.0.0.
Every pack's description ends with its version ("Cobblemon for Bedrock 2.0.0"), so an older copy can be told apart in
the import and pack lists; delete old copies under Settings, Storage before importing an update. The battle music is
not in any download (it is the games' own tracks), so battles are silent unless you build the packs yourself.

## Adding a new add-on

Packs on Bedrock cannot call each other's scripts, so the add-ons talk to Cobblemon through
[cobblemon-api](api/README.md): a single MIT file to copy into a behavior pack, which hears Cobblemon's events (a
catch, a spawn, a battle's end), asks it for what it knows (a species, a Pokemon, a party) and registers rules and
content with it. [api/REFERENCE.md](api/REFERENCE.md) lists every event, request and rule;
[api/PROTOCOL.md](api/PROTOCOL.md) is the wire format; [api/examples/hello-cobblemon](api/examples/hello-cobblemon) is
a working add-on to start from.

## Building

Nothing generated is committed. [port.py](port.py) writes every pack from the Java sources, which it clones or downloads
into git-ignored `java*/` folders, and from the hand-written files under [src/](src); [tools/build_addon.py](tools/build_addon.py)
zips the packs into the downloads. A release is [release.yml](.github/workflows/release.yml), started by pushing a
version tag (`git tag v2.0.1 && git push origin v2.0.1`): it runs the same steps from an empty tree and publishes every
archive.

```powershell
python tools/release_local.py                   # what release.yml does, on this machine: every pack, then every .mcaddon
python port.py                                  # Cobblemon and the add-ons, except Mega Showdown and MissingMons (below)
$env:PACK_VERSION = "2.0.1"; python port.py     # the same, with every pack at that version (release.yml takes it from the tag)
python tools/build_addon.py --all               # every .mcaddon from the packs on disk: Cobblemon, EX and each add-on
python tools/build_addon.py                     # cobblemon-bedrock.mcaddon only: Cobblemon
python tools/build_addon.py --part ex           # cobblemon-ex.mcaddon only: Cobblemon EX, composed into build/ex first
python tools/build_addon.py --part repel        # one add-on's .mcaddon, by its id or its file name
```

Mega Showdown and MissingMons add species to Cobblemon's own files, so their packs are cut
([tools/split/cut_addon.py](tools/split/cut_addon.py)) from a run of port.py with that add-on on
(`PORT_PARTS=mega_showdown`) against the plain run, as [docs/split_ex.md](docs/split_ex.md) describes.
`release_local.py` makes those runs in copies of the tree under `build/runs`, then cuts the two packs, runs
`port.after_cuts()` and builds every archive; `--skip-runs` cuts and builds again from the runs already there.

## Testing

`node tools/battle_test/run.mjs` runs Cobblemon's scripts and every add-on's in Node, with stand-ins for Minecraft's
script modules, so a battle, a catch or a spawn can be checked without the game. `--ex` runs the same tests on Cobblemon
EX in `build/ex`. `python tools/deploy.py` puts EX on the local Bedrock Dedicated Server's world, and
`python tools/deploy.py --vanilla` puts Cobblemon and every add-on there as separate packs.
