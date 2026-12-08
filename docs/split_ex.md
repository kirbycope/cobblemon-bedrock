# Building Cobblemon EX while the add-ons move out

7 Dec 2026. How Cobblemon alone ("Vanilla"), each add-on's own pack and Cobblemon EX are built from one repository while
the 33 add-ons are extracted one at a time, so that every build works after each extraction.

Decided 7 Dec 2026: the committed packs become Vanilla at the first extraction. Until then nothing in the repository
moves, and EX is today's single pack under its new name.

## The outputs

| Output | Where | UUIDs | How it is made |
| --- | --- | --- | --- |
| Vanilla | `development_*_packs/cobblemon`, committed | Vanilla's (`parts.json` "vanilla") | `PORT_PARTS=vanilla python port.py`, then `build_vanilla.py scripts --out .` writes the stripped scripts from `src/` |
| An extracted add-on | `development_*_packs/<id>`, committed | its own | cut from a traced full run (below); its scripts from `addons/<id>/scripts` |
| The legacy run | the worktree `C:\GitHub\cobblemon-trace`, never committed | whatever the run writes | `prep_worktree.py` at HEAD, then `port.py` with `PORT_PARTS` = Cobblemon and every add-on not yet extracted |
| Cobblemon EX | `build/ex`, git-ignored | today's (`parts.json` "ex") | `tools/split/compose_ex.py`: the legacy run, `src/`, and every extracted add-on's pack, merged |

The legacy run shrinks as add-ons leave it. When the last one has left, EX is Vanilla plus every add-on's pack, and the
legacy run is no longer needed.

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

## What each add-on changes in Cobblemon's own files

From the full trace (`trace_full/steps.jsonl`, files written by Cobblemon's own steps or by no step):

| Add-on | Own files | Cobblemon's files it writes into | What it needs first |
| --- | --- | --- | --- |
| CobbleFurnies, RCT with Radical Gyms, CobbleDollars, Raid Dens, Size Variations, Trainer Battle, Counter with Unchained, Research Tasks, Spawn Notification, Pasture Loot, Capture XP, PlayerXP, Catch Rate Display, Pokerus | all | none | nothing in the JSON |
| TMCraft, Cobbleloots | all | one entity each (the villager; the display case) | an entity extension point |
| PokeNav | all | a trade table, the fishing treasure table | loot and trade slots |
| Cobbreeding | all | 4 pasture UI textures | the pasture screen slot |
| Myths and Legends, SimpleTMs | all | 20 and 26 chest loot tables | chest loot slots |
| Repel | all | Cobblemon's item tags on 135 of its items | the tags written by the core (they are Cobblemon's) |
| MissingMons | all | 58 animations, 43 models, 35 textures of the Pokemon it remodels | resource overrides (a higher pack's file wins) |
| CobbleCuisine | all | 130 item textures, 5 chest tables, a script | chest slots; the textures to check |
| Mega Showdown | all | 140 models, 108 animations | the draw layers the reference plans |
| Fight or Flight, SafePastures, Alpha Project | all | all 941 Pokemon entities | component groups and events on every Pokemon |

## Composing EX

`compose_ex.py` writes `build/ex` from the legacy run, `src/` and each extracted add-on's pack:

- Files at different paths are copied; the same path in two sources is an error unless the files are equal.
- The shared lists merge by key; the same key with a different value is an error.
- `src/scripts/` replaces the run's hand-written scripts, unstripped. Each add-on's scripts go to
  `scripts/addons/<id>/`, and `scripts/ex.js`, the manifest's entry, imports `main.js` and then each add-on's entry. In
  one script context the API's in-process transport is used (PROTOCOL.md, "One pack").
- The manifests get today's UUIDs, the name Cobblemon EX and the shared version. Dynamic properties stay under today's
  header UUID, so existing worlds keep the add-ons' data as well as Cobblemon's.
- It runs `refs.py` on the result, so a merge that lost a definition fails.

A legacy run takes about 39 minutes, so `compose_ex.py` reuses the worktree's last run when HEAD's `port.py`,
`src/` and `PORT_PARTS` match the ones it was made from, and says it is stale otherwise.

## Tests

- The core tests run on Vanilla's scripts (`run.mjs --vanilla`), as now.
- A not yet extracted add-on's tests run on `src/scripts/`, which holds their code; `run.mjs` reads the scripts from
  there instead of the pack, so they need no build first.
- An extracted add-on's tests run on EX's scripts (in-process) and on Vanilla's scripts with the add-on as a separate
  module over the simulated bus (`tests/api.mjs`'s bus).

## The live world

`worlds/issue79` loads the committed packs by junction. From the flip on it points at `build/ex` instead, so it keeps
every add-on; `tools/deploy.py` composes EX before a restart. EX keeps today's UUIDs, so the world's data stays.

## Resource packs across packs

Measured on the client on 7 Dec 2026 (spike section F): every shared list merges by key, and of two packs with the same
key the one listed first in `world_resource_packs.json` wins. So an add-on's resource pack goes above Vanilla's in a
world's list (where a player's own world settings put a pack activated later is still to be checked), and an add-on that must replace one
of Cobblemon's own textures or models (MissingMons, Mega Showdown) can do it by short name, as long as it is listed
first. EX merges the same lists itself and treats a clash as an error, so nothing depends on order inside EX.
