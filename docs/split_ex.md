# Building Cobblemon EX while the add-ons move out

7 Dec 2026. How Cobblemon alone ("Vanilla"), each add-on's own pack and Cobblemon EX are built from one repository while
the add-ons are extracted one at a time, so that every build works after each extraction.

Decided 7 Dec 2026: the committed packs become Vanilla at the first extraction. Until then nothing in the repository
moves, and EX is today's single pack under its new name.

## The outputs

| Output | Where | UUIDs | How it is made |
| --- | --- | --- | --- |
| Vanilla | `development_*_packs/cobblemon`, committed | Vanilla's (`parts.json` "vanilla") | `PORT_PARTS=vanilla python port.py`, then `build_vanilla.py scripts --out .` writes the stripped scripts from `src/` |
| An extracted add-on | `development_*_packs/<id>`, committed | its own | cut from a traced full run (below); its scripts are hand-written in its own pack's `scripts/` |
| The legacy run | a worktree (`C:\GitHub\cobblemon-ex-run` since 9 Dec 2026), never committed | whatever the run writes | `git worktree add --detach ../cobblemon-ex-run HEAD`, then `PORT_PARTS=all python port.py` there (an extracted add-on's step writes into its own pack; a cut add-on's steps write into Cobblemon's, merged with every other part's) |
| EX's overlay | `src/ex_overlay/`, committed | | `tools/split/ex_overlay.py --run <the legacy run>`: what the legacy run's EX has that Vanilla and the add-ons do not give, as patches (`patches.json`) and a few whole files |
| Cobblemon EX | `build/ex`, git-ignored | today's (`parts.json` "ex") | `tools/split/compose_ex.py`: Vanilla, `src/`, every add-on's pack and the overlay, merged |

Every add-on has left the legacy run (9 Dec 2026), so EX is composed from the committed Vanilla packs and every
add-on's, which is also what the release workflow does without the Java sources. A legacy run is still how EX's
overlay is made: where two add-ons change the same file (Mega Showdown's and MissingMons' Ogerpon, Duraludon, Appletun
and Flapple) or a step is EX's alone (Fight or Flight's health curve on every Pokemon entity), only a run with every
part gives the merged file, and `ex_overlay.py` keeps the difference in `src/ex_overlay/`. Run it again after a change to
`port.py` that touches such a file. `compose_ex.py --legacy <dir>` still composes EX from the run itself, and
`ex_overlay.py` compares the two.

The regeneration check of 7 Dec 2026 (a full `port.py` run in the worktree compared with the committed packs) was EX's
first parity gate, and it passed: the same 58,283 files, differing only in line endings, Ogg stream serials and
Genesect's portrait render noise.

## What moves at the flip

The committed packs hold only what Vanilla holds, so whatever EX needs that Vanilla lacks, and that no step of
`port.py` makes, moves out of them first:

- **The hand-written scripts, all of them**, to `src/scripts/` with `git mv` so their history follows. Their
  `// #part` regions stay there until each add-on is extracted. The committed pack's scripts become output:
  `build_vanilla.py scripts --out .` strips them in, and a test in the Node suite fails when the two disagree. Every
  script edit is made in `src/scripts/`.
- **The add-ons' hand-placed files**: 76 by the trace of 7 Dec (31 of their script modules, which go with the rest to
  `src/scripts/`, and 45 item textures, 13 of them Trainer Battle's). The textures go to `src/static/` at their pack
  path, `src/static/development_resource_packs/cobblemon/textures/items/...`.
  Since 9 Dec 2026 the cut Mega Showdown and MissingMons packs make every one of those spawn eggs, so `src/static/`
  is gone; `compose_ex.py` still lays it when it exists.
- **The manifests** get Vanilla's UUIDs and version, `parts.json` gains an "ex" entry holding today's UUIDs, and
  `port.py`'s manifest step reads the one for the parts it runs.

`port.py` is unchanged otherwise. In the repository it always runs with `PORT_PARTS=vanilla`; a full run happens only
in the worktree.

## Cutting an add-on's pack from a traced run

`trace_port.py` records which files each step of `port.py` creates and changes, and keeps a copy of the shared files
after each step that touched them. An add-on's pack is cut from a full traced run:

- **Its own files**: those only its steps write (by the full trace of 7 Dec: CobbleFurnies 501, RCT and Radical Gyms
  3,191, TMCraft 9,532 and so on) go into its pack at the same path.
- **Its share of the shared lists**: the keys its steps added to `item_texture.json`, `terrain_texture.json`,
  `flipbook_textures.json`, `sound_definitions.json`, `sounds.json`, `blocks.json`, `en_US.lang`, `_ui_defs.json` and
  the crafting catalog, read by diffing the copies before and after its steps. Bedrock merges each of these across
  packs by key (spike section F, to be measured on a client before the first add-on ships).
- **Cobblemon's own files it changes**: these cannot move. Each becomes an extension point in Vanilla first (spike
  design consequence 11 for loot tables), or the change moves into the core when it is Cobblemon's own data.

The generator code stays in `port.py` behind `part_on`; moving it to `addons/<id>/port.py` is optional and later.

## Cutting an add-on that changes Cobblemon's data

Mega Showdown (8 Dec 2026) adds species, looks, moves and items to tables the core reads, so its pack cannot be its own
files alone. It is cut by comparing two runs of the same `port.py`, one with the add-on (`PORT_PARTS=<id>`, traced) and
one without (Vanilla), each in a worktree:

    python tools/split/cut_diff.py --run C:/GitHub/cobblemon-trace --vanilla C:/GitHub/cobblemon-vanilla-run
    python tools/split/cut_addon.py --part mega_showdown --run C:/GitHub/cobblemon-trace --vanilla C:/GitHub/cobblemon-vanilla-run

The release does this for Mega Showdown and MissingMons on every tag: `.github/workflows/release.yml` runs the three
`port.py` runs in parallel and cuts both packs, and `python tools/release_local.py` does the same on one machine, one
run after another, each add-on's run in its own copy of the working tree under `build/runs/`.

`cut_diff.py` reports what differs; `cut_addon.py` writes the add-on's packs from it. A file new in the run, or changed
from Vanilla's, goes to the add-on's pack whole (a species it changes ships its whole entity, client entity and
animations, and the add-on's pack stands above Cobblemon's). A shared list gets only the keys the add-on added, and the
language file only its lines. A definition file that holds many species' definitions (`look.animation.json`, a
species folder's `poses.animation.json`) gets only the definitions the add-on adds or changes, under
`animations/<id>/` with the rest of its path kept (Bedrock finds an animation by its name, whichever file holds it).
A script module new in the run is copied. A generated module that differs (the species,
looks, moves, items tables) goes through `content_diff.mjs`, which loads both copies and writes the add-on's
`scripts/content.js`: the entries it adds or changes, by table, for `content.register`. The manifest and the add-on's
hand-written scripts are left alone, and `build/cut/<id>_<kind>.json` records what was written so a later cut removes
what is gone. `parts.json` marks such an add-on `"cut": true`, and `compose_ex.py` lets its whole species files stand
over the legacy run's copies.

Three things had to change in `port.py` and the core first, or every index after the add-on's entries would shift:

- **Icon slots.** The held item and Display Case icons are index-based texture lists. Each list ends in a reserved
  block (`SLOT_COUNT`: 160 held, 320 display), and each add-on has a fixed range of it (`ADDON_SLOTS`). Vanilla writes
  blank placeholder PNGs at `textures/items/cobblemon_slots/{held,display}_N`; the add-on's run writes its icons there,
  and its resource pack overrides the placeholders by path. The core learns the index from `HELD_INDEX` and
  `DISPLAY_INDEX` in `content.register`, and a block of the add-on's own that draws an item asks `display.icon`.
- **Pokedex evolution trees** are keyed by a hash of their contents, not by their order.
- **The Pokedex register** is kept by national number (`cobblemon:dex_n`), not by position in the National dex, so a
  species an add-on adds keeps its entry while the add-on is away and the numbers after it do not move. A 1.x register
  (`cobblemon:dex`, one character per entry of 1.x's National dex, kept as `src/scripts/dex_v1.js`) is read into it the
  first time a player is seen, and saved.

Screens that draw the player's inventory (the cooking pot, CobbleCuisine's Mixer) look each item's icon up in
`ITEM_ICONS`, so an add-on that adds items registers them there too: `python tools/split/addon_icons.py` writes each
add-on's item icons (its `minecraft:icon`, resolved through its own `item_texture.json` or the core's) into its
`scripts/content.js`, and its `main.js` sends `content.register` once the core is ready. An add-on of items only
(Pokemon Badges) carries a script for this alone. `addon_icons.py --check` and the `addon_icons` suite fail on an item
with no icon. The pot asks add-ons for lines a processor adds to its result's lore with `pot.lore` (CobbleCuisine's
meal powers), and caches the answer per recipe and seasonings.

One caveat stays: the gilded chest's loot table states are indexes too. The add-on's tables sort after Cobblemon's and
the block keeps headroom for four, but two add-ons that both add gilded chest tables would claim the same indexes.
None does yet; the second one will need a reserved range like the icons'.

## What each add-on changes in Cobblemon's own files

From the full trace (`trace_full/steps.jsonl`, files written by Cobblemon's own steps or by no step):

| Add-on | Own files | Cobblemon's files it writes into | What it needs first |
| --- | --- | --- | --- |
| CobbleFurnies, RCT with Radical Gyms, CobbleDollars, Raid Dens, Size Variations, Trainer Battle, Counter with Unchained, Research Tasks, Spawn Notification, Pasture Loot, Capture XP, PlayerXP, Catch Rate Display, Pokerus | all | none | nothing in the JSON |
| TMCraft, Cobbleloots | all | one entity each (the villager; the display case) | an entity extension point |
| PokeNav | all | a trade table, the fishing treasure table | loot and trade slots |
| Myths and Legends, SimpleTMs | all | 20 and 26 chest loot tables | chest loot slots |
| Repel | all | Cobblemon's item tags on 135 of its items | the tags written by the core (they are Cobblemon's) |
| MissingMons | all | 58 animations, 43 models, 35 textures of the Pokemon it remodels | resource overrides (a higher pack's file wins) |
| CobbleCuisine | all | 130 item textures, 5 chest tables, a script | chest slots; the textures to check |
| Mega Showdown | all | 140 models, 108 animations | the draw layers the reference plans |
| Fight or Flight, SafePastures, Alpha Project | all | all 941 Pokemon entities | component groups and events on every Pokemon |

## Composing EX

`compose_ex.py` writes `build/ex` from the committed Vanilla packs (the files git tracks), `src/`, each add-on's pack
and `src/ex_overlay/` (with `--legacy <dir>`, from that run in place of Vanilla, without the overlay):

- Files at different paths are copied; the same path in two sources is an error unless the files are equal, with
  three exceptions: an add-on's copy of a Vanilla file wins, as the add-on's pack above Vanilla's would; at a path the
  overlay holds, two add-ons may differ and the later one's copy is laid, for the overlay to go over; and with
  `--legacy`, a cut add-on's file at a path the run has gives way to the run's, which merges every cut add-on's
  changes. Its `ui/` files and any other add-on's copy do not (`run_merges`): `port.py` writes those into the add-on's
  pack alone, so the run's copy is Cobblemon's without them. Until 23 Dec 2026 the run's copy won there too, and the
  overlay took CobbleDollars' shop, CobbleCuisine's Mixer screen, TMCraft's two villager jobs and PokeNav's wandering
  trader trade out of EX.
- The overlay goes in last. Its whole files are copied over what is there. `patches.json` maps a file (with its pack
  folder) to a patch: for JSON, a list of `[path, value]` to set and `[path]` to delete, a path being the object keys
  down to the value and lists set whole; for a `.lang` file, the keys to set (`lang`) and to remove (`drop`).
  `ex_overlay.py` writes each patch from the difference between the run's file and the one composed without the
  overlay, and fails unless applying it gives the run's file. Most are Fight or Flight's health on each Pokemon entity.
  A path two add-ons both change always has an entry, an empty one when the later add-on's copy is already right, so
  the clash is settled on purpose. Scripts are never in the overlay. The run's side takes the run's own add-on packs,
  each written with every other part present, so a file one add-on makes only beside another (Legendary Encounters'
  spawn rules for Mega Showdown's Reshiram, Zekrom, Kyurem, Solgaleo and Lunala) reaches EX this way. An add-on's data
  module that names other add-ons' species (RCT's, SimpleTMs', TMCraft's and Legendary Encounters') is
  committed as the run writes it, since an add-on leaves out (or never meets) a species the world lacks.
- A behavior entity is not merged across packs: an add-on's copy of one of Cobblemon's species replaces Cobblemon's
  whole, in a separate install as in EX. So when a step of `port.py` changes every Pokemon entity, the add-ons' copies
  (Mega Showdown's 120, MissingMons' 40) need the change too; `tools/battle_test/tests/addon_entity_override.mjs`
  fails until they have it. Mega Showdown's were rebuilt on 9 Dec 2026 from the run's copies (where its species sit in
  Cobblemon's folder after every step) with the add-on's own health, and MissingMons' own values left out of the four
  species both change.
- The shared lists merge by key; the same key with a different value is an error.
- `src/scripts/` replaces the run's hand-written scripts, unstripped. Each add-on's scripts go to
  `scripts/addons/<id>/`, and `scripts/ex.js`, the manifest's entry, imports `main.js` and then each add-on's entry. In
  one script context the API's in-process transport is used (PROTOCOL.md, "One pack").
- The manifests get today's UUIDs, the name Cobblemon EX and the shared version. Dynamic properties stay under today's
  header UUID, so existing worlds keep the add-ons' data as well as Cobblemon's.
- It runs `refs.py` on the result, so a merge that lost a definition fails.

A legacy run takes about 40 minutes, so `ex_overlay.py` and `compose_ex.py --legacy` reuse the worktree's last run
and print how many commits it is behind HEAD and whether `port.py` or `parts.json` changed since, which is when it needs
running again. `ex_overlay.py --run <dir> --check` exits 1 when the overlay no longer matches the run. `src/` is read
from this repository, so an edit to a hand-written script needs no new legacy run.

## Tests

- `node tools/battle_test/run.mjs` runs on the committed packs: Cobblemon's tests on Vanilla, and each extracted
  add-on's tests on its own pack over the simulated bus (`harness.mjs`'s `addonMod`). A test of an add-on not yet
  extracted is skipped, since Vanilla lacks its code.
- `node tools/battle_test/run.mjs --ex` runs every test on `build/ex`: the scripts and every pack file a test reads come
  from there, and an extracted add-on's scripts from `scripts/addons/<id>/`, in the one script context.

## The live world

`worlds/issue79` loads its packs by junction. From the flip on they lead to `build/ex`, so it keeps every add-on:
`python tools/deploy.py` composes EX, points the junctions there and restarts the server, and `--no-compose` reuses the
last `build/ex`. EX keeps today's UUIDs, so the world's data stays. `python tools/deploy.py --vanilla` points the same
world at the committed packs instead, Vanilla and each extracted add-on's pair, the add-ons listed first.

## Resource packs across packs

Measured on the client on 7 Dec 2026 (spike section F): every shared list merges by key, and of two packs with the same
key the one listed first in `world_resource_packs.json` wins. So an add-on's resource pack goes above Vanilla's in a
world's list (where a player's own world settings put a pack activated later is still to be checked), and an add-on that must replace one
of Cobblemon's own textures or models (MissingMons, Mega Showdown) can do it by short name, as long as it is listed
first. EX merges the same lists itself and treats a clash as an error, so nothing depends on order inside EX.
