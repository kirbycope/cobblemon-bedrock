![Cobblemon](/cobblemon-bedrock.png)

# cobblemon-bedrock

[Cobblemon](https://gitlab.com/cable-mc/cobblemon), the open-source Pokemon mod for Minecraft Java Edition, ported to
Minecraft Bedrock Edition, with 32 of the Java mods and datapacks people play it with.

Since 2.0.0 it comes in three forms:

| Download | What it is |
| --- | --- |
| [cobblemon-bedrock.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-bedrock.mcaddon) | Cobblemon on its own: Pokemon in the world, battles, Poke Balls, the party and the PC, the Pokedex, evolution, pastures, berries, apricorns and fossils |
| one per add-on, in the [table below](#add-ons) | one Java mod or datapack, ported as a pack pair of its own that works with Cobblemon |
| [cobblemon-ex.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-ex.mcaddon) | Cobblemon EX: Cobblemon with every add-on in one pack pair. It is what the 1.x releases were, and it keeps their pack ids, so a world made before 2.0.0 opens in EX with its party, PC, money and progress |

## Installing

1. Download Cobblemon (plus any addons you want), or Cobblemon EX, from the latest release
1. Double-click each file. Minecraft imports its behavior pack and its resource pack.
1. In the world's settings, under Behavior Packs, turn on Cobblemon (or Cobblemon EX), then each add-on. Each
   behavior pack brings its own resource pack with it. Keep the add-ons above Cobblemon in the active list, so the
   models and textures an add-on replaces show.
1. An add-on in the Needs column below works only with those add-ons turned on as well.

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

The packs are generated from the Java sources by [port.py](port.py), which clones Cobblemon and each mod into
git-ignored `java*/` folders. The packs are its output:

```powershell
python port.py                                  # Cobblemon
$env:PORT_PARTS = "all"; python port.py         # Cobblemon with every part, in a worktree (EX's overlay comes from it)
python tools/build_addon.py --all               # every .mcaddon: Cobblemon, EX and each add-on
python tools/build_addon.py                     # cobblemon-bedrock.mcaddon only: Cobblemon
python tools/build_addon.py --part ex           # cobblemon-ex.mcaddon only: Cobblemon EX, composed into build/ex first
python tools/build_addon.py --part repel        # one add-on's .mcaddon, by its id or its file name
python tools/build_addon.py --all --check       # exit 1 when an archive on disk is stale
```

## Testing

`node tools/battle_test/run.mjs` runs Cobblemon's scripts and every add-on's in Node, with stand-ins for Minecraft's
script modules, so a battle, a catch or a spawn can be checked without the game. `--ex` runs the same tests on Cobblemon
EX in `build/ex`. `python tools/deploy.py` puts EX on the local Bedrock Dedicated Server's world, and
`python tools/deploy.py --vanilla` puts Cobblemon and every add-on there as separate packs.
