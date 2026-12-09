![Cobblemon](/cobblemon-bedrock.png)

# cobblemon-bedrock

[Cobblemon](https://gitlab.com/cable-mc/cobblemon), the open-source Pokemon mod for Minecraft Java Edition, ported to
Minecraft Bedrock Edition, with 33 of the Java mods and datapacks people play it with.

Since 2.0.0 it comes in three forms:

| Download | What it is |
| --- | --- |
| [cobblemon-bedrock.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-bedrock.mcaddon) | Cobblemon on its own: Pokemon in the world, battles, Poke Balls, the party and the PC, the Pokedex, evolution, pastures, berries, apricorns and fossils |
| one per add-on, in the [table below](#add-ons) | one Java mod or datapack, ported as a pack pair of its own that works with Cobblemon |
| [cobblemon-ex.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-ex.mcaddon) | Cobblemon EX: Cobblemon with every add-on in one pack pair. It is what the 1.x releases were, and it keeps their pack ids, so a world made before 2.0.0 opens in EX with its party, PC, money and progress |

## Installing

1. Download Cobblemon, or Cobblemon EX, from the latest release, plus any add-ons you want.
1. Double-click each file. Minecraft imports its behavior pack and its resource pack.
1. In the world's settings, under Behavior Packs, turn on Cobblemon (or Cobblemon EX), then each add-on. Each
   behavior pack brings its own resource pack with it. Keep the add-ons above Cobblemon in the active list, so the
   models and textures an add-on replaces show.
1. An add-on in the Needs column below works only with those add-ons turned on as well.

A world made before 2.0.0 needs Cobblemon EX: Cobblemon on its own has new pack ids and sees none of the old world's
Pokemon data. Do not turn separate add-ons on in an EX world: EX already holds them. An add-on that finds itself
beside EX turns its scripts off and says so in chat, but its blocks and models would still load. An add-on turned on
without Cobblemon says in chat that Cobblemon is missing.

No experiments are needed. The scripts use the stable `@minecraft/server` 2.6.0 and `@minecraft/server-ui` 2.0.0.
Every pack's description ends with its version ("Cobblemon for Bedrock 2.0.0"), so an older copy can be told apart in
the import and pack lists; delete old copies under Settings, Storage before importing an update. The battle music is
not in any download (it is the games' own tracks), so battles are silent unless you build the packs yourself.

## Add-ons

Every add-on is a port of the Java mod named, at its default settings, under that mod's licence; the licence or credits file ships
in the add-on's behavior pack.

| Add-on | Download | Original mod by | Licence | Needs |
| --- | --- | --- | --- | --- |
| [Alpha Project](https://modrinth.com/mod/cobblemon-alpha-project) | [cobblemon-alpha-project.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-alpha-project.mcaddon) | Cudzer | MIT |  |
| [Capture XP](https://modrinth.com/mod/cobblemon-capture-xp) | [cobblemon-capture-xp.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-capture-xp.mcaddon) | timinc (Timothy Metcalfe) | MIT |  |
| [Catch Rate Display](https://modrinth.com/mod/catch-rate-display) | [cobblemon-catch-rate-display.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-catch-rate-display.mcaddon) | Akkiruk | MIT |  |
| [CobbleCuisine](https://modrinth.com/mod/cobblecuisine) | [cobblemon-cobblecuisine.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-cobblecuisine.mcaddon) | Fyre520, tredevelops and EasyMochi | MIT |  |
| [CobbleDollars](https://modrinth.com/mod/cobbledollars) | [cobblemon-cobbledollars.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-cobbledollars.mcaddon) | Harmex | All Rights Reserved (ported with credit) |  |
| [CobbleFurnies](https://modrinth.com/mod/cobblefurnies) | [cobblemon-cobblefurnies.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-cobblefurnies.mcaddon) | LunazStudios | MIT (art All Rights Reserved, ported with credit) |  |
| [Cobbleloots](https://modrinth.com/mod/cobbleloots) | [cobblemon-cobbleloots.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-cobbleloots.mcaddon) | Ripio (ResistorCat) | MIT |  |
| [Cobblemon Pokemon Badges](https://modrinth.com/mod/cobblemon-pokemon-badges) | [cobblemon-pokemon-badges.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-pokemon-badges.mcaddon) | Jamesssssssssssssss (designs by SireSolo) | All Rights Reserved (ported with credit) |  |
| [Cobbreeding](https://modrinth.com/mod/cobbreeding) | [cobblemon-cobbreeding.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-cobbreeding.mcaddon) | Ludichat and Fuzuki | Cobbreeding's own licence |  |
| [Counter](https://modrinth.com/mod/cobblemon-counter) | [cobblemon-counter.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-counter.mcaddon) | timinc (Timothy Metcalfe) | MIT |  |
| [Fight or Flight](https://modrinth.com/mod/cobblemon-fight-or-flight-reborn) | [cobblemon-fight-or-flight.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-fight-or-flight.mcaddon) | LyquidQrystal (continuing rufia's mod) | MIT |  |
| [Legendary Encounters](https://www.curseforge.com/minecraft/data-packs/cobblemon-legendary-encounters) | [cobblemon-legendary-encounters.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-legendary-encounters.mcaddon) | Yagiz (kurbagayagiz) | MIT |  |
| [Mega Showdown](https://modrinth.com/mod/cobblemon-mega-showdown) | [cobblemon-mega-showdown.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-mega-showdown.mcaddon) | Yajat Kaul | the mod's own (in the pack); assets CC BY-NC-SA 4.0 |  |
| [MissingMons](https://modrinth.com/mod/missingmons-cobblemon) | [cobblemon-missingmons.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-missingmons.mcaddon) | RedRibbon | the author's own licence, ported with permission |  |
| [Myths and Legends](https://modrinth.com/mod/cobblemon-myths-and-legends-sidemod) | [cobblemon-myths-and-legends.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-myths-and-legends.mcaddon) | D0ctorLeon (Leon Rudolph) | the author's own licence, ported with permission |  |
| [Pasture Loot](https://modrinth.com/mod/cobblemon-pasture-loot) | [cobblemon-pasture-loot.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-pasture-loot.mcaddon) | DrEmixam | DrEmixam's Lab License |  |
| [PlayerXP](https://modrinth.com/mod/cobblemon-playerxp) | [cobblemon-playerxp.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-playerxp.mcaddon) | chadlymasterson | MIT |  |
| [PokeNav](https://modrinth.com/mod/cobblemon-pokenav) | [cobblemon-pokenav.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-pokenav.mcaddon) | gatekeep06 | MPL-2.0 |  |
| [Pokerus](https://modrinth.com/mod/pokerus) | [cobblemon-pokerus.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-pokerus.mcaddon) | timinc (Timothy Metcalfe) | MIT |  |
| [Radical Cobblemon Trainers](https://gitlab.com/srcmc/rct/mod) | [cobblemon-radical-cobblemon-trainers.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-radical-cobblemon-trainers.mcaddon) | HDainester | MCOML |  |
| [Radical Gyms and Structures](https://modrinth.com/datapack/radical-gyms-cobblemon) | [cobblemon-radical-gyms-and-structures.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-radical-gyms-and-structures.mcaddon) | JayOnline | MIT | Radical Cobblemon Trainers, CobbleFurnies |
| [Raid Dens](https://modrinth.com/mod/cobblemonraiddens) | [cobblemon-raid-dens.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-raid-dens.mcaddon) | necro50n3 | MIT |  |
| [RCT Badges](https://modrinth.com/datapack/rct-badges-cobblemonpokemonbadges) | [cobblemon-rct-badges.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-rct-badges.mcaddon) | hd42 | LGPL-3.0-or-later | Radical Cobblemon Trainers, Cobblemon Pokemon Badges |
| [Repel](https://modrinth.com/mod/cobblemon-repel) | [cobblemon-repel.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-repel.mcaddon) | deuli | Apache-2.0 |  |
| [Research Tasks](https://modrinth.com/mod/zoP5qy7S) | [cobblemon-research-tasks.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-research-tasks.mcaddon) | JorgaoMC | MIT |  |
| [SafePastures](https://modrinth.com/mod/cobblemon-safepastures) | [cobblemon-safepastures.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-safepastures.mcaddon) | chadlymasterson | MIT |  |
| [SimpleTMs](https://modrinth.com/mod/simpletms-tms-and-trs-for-cobblemon) | [cobblemon-simpletms.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-simpletms.mcaddon) | Dragomordor | MPL-2.0 |  |
| [Size Variations](https://modrinth.com/mod/cobblemon-size-variations) | [cobblemon-size-variations.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-size-variations.mcaddon) | Cudzer | MIT |  |
| [Spawn Notification](https://modrinth.com/mod/cobblemon-spawn-notification) | [cobblemon-spawn-notification.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-spawn-notification.mcaddon) | timinc (Timothy Metcalfe) | MIT | Tim Core |
| [Tim Core](https://modrinth.com/mod/cobblemon-tim-core) | [cobblemon-tim-core.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-tim-core.mcaddon) | timinc (Timothy Metcalfe) | MIT |  |
| [TMCraft](https://github.com/KiwiFlavoredApollo/tm-craft) | [cobblemon-tmcraft.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-tmcraft.mcaddon) | KiwiFlavoredApollo | GPL-3.0 (assets CC BY-NC-SA 4.0) |  |
| [Trainer Battle](https://modrinth.com/mod/cobblemon-trainer-battle) | [cobblemon-trainer-battle.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-trainer-battle.mcaddon) | KiwiFlavoredApollo | GPL-3.0 |  |
| [Unchained](https://modrinth.com/mod/cobblemon-unchained) | [cobblemon-unchained.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-unchained.mcaddon) | timinc (Timothy Metcalfe) | MIT | Tim Core, Counter |

Two pairs of add-ons change the same Pokemon: Mega Showdown and MissingMons both remodel Ogerpon, Duraludon, Appletun
and Flapple. With both turned on, the one higher in the pack list decides those four; Cobblemon EX merges the two.
Fight or Flight's health curve for wild Pokemon is in Cobblemon EX only, since a separate pack cannot change every
Pokemon's entity without replacing Cobblemon's.

The detailed notes on each feature (what was ported, the numbers it uses, its commands) are in
[docs/readme-1.x.md](docs/readme-1.x.md), the README of the 1.x releases, until each add-on has its own page.

## Licence

Cobblemon on its own is this repository's code under the MIT licence ([LICENSE](LICENSE)), with Cobblemon's models,
textures, animations and sounds under Cobblemon's CC BY-NC-SA 4.0. Each add-on is under its Java mod's licence, as the
table says. Cobblemon EX holds Trainer Battle and TMCraft, which are GPL-3.0, so EX as a whole is offered under the
[GNU General Public License 3.0](https://www.gnu.org/licenses/gpl-3.0.html).

Some licences limit use: Myths and Legends bars any server that takes money in any form; MissingMons bars
redistribution elsewhere, derivative work on its models and textures, and commercial use without RedRibbon's leave;
TMCraft's textures and Mega Showdown's assets are CC BY-NC-SA 4.0, so not for commercial use. Both Myths and Legends and
MissingMons are ported with their authors' permission.

## Making an add-on

Packs on Bedrock cannot call each other's scripts, so the add-ons talk to Cobblemon through
[cobblemon-api](api/README.md): a single MIT file to copy into a behavior pack, which hears Cobblemon's events (a
catch, a spawn, a battle's end), asks it for what it knows (a species, a Pokemon, a party) and registers rules and
content with it. [api/REFERENCE.md](api/REFERENCE.md) lists every event, request and rule;
[api/PROTOCOL.md](api/PROTOCOL.md) is the wire format; [api/examples/hello-cobblemon](api/examples/hello-cobblemon) is
a working add-on to start from.

## Building

The packs are generated from the Java sources by [port.py](port.py), which clones Cobblemon and each mod into
git-ignored `java*/` folders. The committed packs are its output:

| Folder | What it is |
| --- | --- |
| `development_behavior_packs/cobblemon`, `development_resource_packs/cobblemon` | Cobblemon |
| `development_behavior_packs/<id>`, `development_resource_packs/<id>` | each add-on (its id is in `tools/split/parts.json`) |
| `src/scripts`, `src/static` | Cobblemon's hand-written scripts unstripped, and what only EX needs |
| `src/ex_overlay` | what EX takes from a run with every part, as patches and a few whole files: where two add-ons change one file, and Fight or Flight's health curve |
| `build/ex` (git-ignored) | Cobblemon EX, composed by `tools/split/compose_ex.py` |
| `api/` | cobblemon-api |

```powershell
python port.py                                  # Cobblemon
$env:PORT_PARTS = "all"; python port.py         # Cobblemon with every part, in a worktree (EX's overlay comes from it)
python tools/build_addon.py --all               # every .mcaddon: Cobblemon, EX and each add-on
python tools/build_addon.py --part ex           # one of them
python tools/build_addon.py --all --check       # exit 1 when an archive on disk is stale
```

Pushing a version tag runs `.github/workflows/release.yml`, which checks the block permutation budget across every
pack, builds every `.mcaddon` and attaches them to the release. Every pack carries the one shared version.
[docs/split_ex.md](docs/split_ex.md) explains how the add-ons were split out of the single pack and how EX is composed.

## Testing

`node tools/battle_test/run.mjs` runs Cobblemon's scripts and every add-on's in Node, with stand-ins for Minecraft's
script modules, so a battle, a catch or a spawn can be checked without the game. `--ex` runs the same tests on Cobblemon
EX in `build/ex`. `python tools/deploy.py` puts EX on the local Bedrock Dedicated Server's world, and
`python tools/deploy.py --vanilla` puts Cobblemon and every add-on there as separate packs.
