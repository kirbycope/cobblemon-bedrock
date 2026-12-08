# cobblemon-api reference

What the core sends, answers and checks, for API 1.0. Every entry names the add-ons that need it, taken from the code
each port has in the core's scripts today. Entries marked 2.0 are designed with the add-ons that need them and are
not in 1.0.

Pokemon are named as [PROTOCOL.md](PROTOCOL.md) says: `entity` (an entity id) for one in the world, `owner` and `pid`
for one in a party or the PC. A request that takes a Pokemon accepts either.

## Events

Sent by the core to every add-on that asks for them in its hello.

| Event | When | Data | Needed by |
| --- | --- | --- | --- |
| `pokemon.spawned` | the core puts a wild Pokemon in the world: a natural spawn kept, a habitat, a Poke Snack, a rod, a herd member, a fossil machine, a command | `entity`, `species`, `cause` (`natural`, `habitat`, `snack`, `fished`, `herd`, `fossil`, `command`), `player` (the player it came about, when there is one), `bucket`, `spawn` (the spawn entry's id) | Tim Core, Unchained, Counter, Spawn Notification, PokeNav, Size Variations, CobbleCuisine, Myths and Legends, Research Tasks |
| `pokemon.captured` | a ball catches a Pokemon, after it is the player's | `player`, `pid` (its party slot's) or `box` (the PC box it went to), `species`, `ball`, `battle` (the battle's id, or none) | Counter, Research Tasks, Unchained, Spawn Notification, Capture XP, PlayerXP, Alpha Project |
| `pokemon.fainted` | a Pokemon faints in a battle | `battle`, `species`, `side` (`ally` or `foe`), `wild`, `entity`, `by` (the pids that faced it) | Counter, Research Tasks, Spawn Notification, SimpleTMs |
| `pokemon.leveled_up` | a Pokemon gains levels | `owner`, `pid`, `from`, `to` | Research Tasks |
| `pokemon.evolved` | a Pokemon evolves | `owner`, `pid`, `from`, `to` | Research Tasks |
| `pokemon.held_item_changed` | a held item is given or taken | `player`, `entity`, `old`, `new` | Mega Showdown, Myths and Legends |
| `pokemon.sent_out` | a party member is sent out | `owner`, `pid`, `entity` | Trainer Battle |
| `battle.started` | a battle begins | `battle`, `kind` (`wild`, `npc`, `pvp`), `players`, `foe` (an entity) | PokeNav, Raid Dens |
| `battle.ended` | a battle ends | `battle`, `kind`, `players`, `winners` (player ids), `defeated` (the levels of the losing side's Pokemon), `captured`, `wiped` (the sides with none left) | CobbleDollars, PlayerXP, Pokerus, Trainer Battle |
| `fishing.reeled` | a rod reels in with a bite | `player`, `rod`, `luck`, `at`, `caught` (a species or an item) | Cobbleloots |
| `party.healed` | a party is healed fully | `player` | Mega Showdown |
| `pasture.broken` | a pasture block is broken | `dimension`, `location` | Cobbreeding |
| `pokemon.reservation_refused` | the core refuses a player's ball or attack on a wild Pokemon reserved for another (`cobblemon:reserved:<id>`) | `player`, `entity`, `holder` (the player id it is reserved for), `species`, `name` (its display name), `by` (`ball` or `attack`) | Tim Core |

## Requests to the core

| Operation | Arguments | Value | Needed by |
| --- | --- | --- | --- |
| `core.info` | | `api`, `version`, `addons` | every add-on |
| `species.get` | `species` (`cobblemon:pikachu` or a dex number), `form` (a look's aspect, `alolan`) | name, types, base stats, abilities, hidden ability, `eggGroups`, `labels` (`gen1`, `legendary`, `paradox`...), `formName` (Cobblemon's name for the form, `Alola`; `Normal` for the species itself), catch rate, experience group, forms; a form's own egg groups and labels where it has them | Tim Core, Spawn Notification, Counter, Trainer Battle, SimpleTMs, TMCraft, Size Variations |
| `move.get` | `move` | name, type, category, power, accuracy, PP, flags | SimpleTMs, TMCraft, Trainer Battle |
| `item.name` | `item` | its display name | CobbleDollars, Research Tasks |
| `pokemon.get` | a Pokemon | species, form, level, experience, IVs, EVs, nature, ability, gender, shiny, held item, moves, benched moves, friendship, nickname, original trainer, marks, status, fainted, its entity if out | Tim Core, Unchained, SimpleTMs, TMCraft, Trainer Battle, Pokerus |
| `pokemon.matches` | a Pokemon, `properties` (words as `/givepokemon` takes them: `pikachu shiny level=5`) | whether it has them all | Tim Core |
| `pokemon.edit` | a Pokemon, `set` (any of: level, IVs, EVs, nature, ability, shiny, form, held item, moves, benched moves, friendship, nickname, marks, size) | the Pokemon after | Unchained, SimpleTMs, TMCraft, Size Variations, Alpha Project, Pokerus |
| `pokemon.data.get` | a Pokemon, `key` | the add-on's value | Pokerus, Cobbreeding, Size Variations |
| `pokemon.data.set` | a Pokemon, `key`, `value` (JSON, or none to clear) | | Pokerus, Cobbreeding, Size Variations |
| `pokemon.experience` | a Pokemon, `amount`, `evs` (a yield to add) | the levels gained | Capture XP, Fight or Flight |
| `party.get` | `player` | each slot: `pid`, species, level, fainted, its entity if out | Tim Core, SimpleTMs, TMCraft, Trainer Battle, Research Tasks |
| `party.give` | `player`, `properties` (as `/givepokemon` takes them) | `pid`, and where it went (`party` or `pc`) | Raid Dens, Cobbreeding, Myths and Legends |
| `pokemon.spawn` | `dimension`, `location`, `properties` (as `/spawnpokemon`) | `entity` | Alpha Project, Myths and Legends, Mega Showdown |
| `catch.chance` | `player`, `entity`, `ball` | `percent`, `guaranteed`, the ball's multiplier | Catch Rate Display |
| `battle.start` | `player`, and `foe` (an entity) or `team` (specs) with `trainer` (`name`, `actor`: the id of the add-on choosing its moves) | `battle` | RCT, Trainer Battle, Raid Dens |

## Rules

Data an add-on registers with a request, which the core checks synchronously where it needs the answer. A rule stays
until the add-on changes it or the world closes; an add-on registers its rules again after each welcome.

| Request | Arguments | What the core does | Needed by |
| --- | --- | --- | --- |
| `rule.spawn_exclusion` | `zones`: each `dimension` (`minecraft:overworld`), `x`, `y`, `z` (a block), `radius`, and `height` or none | a spawn from the core's natural spawner, a herd, a habitat or the script spawner is cancelled when the block the Pokemon would stand on (its place floored, one block down) is less than `radius` from a zone's block across and along, and less than `height` up and down (any height when a zone gives none); fished Pokemon and a Poke Snack's are not | Repel |
| `rule.item_lore` | `items`: item id to lines | shows the lines as the item's tooltip | SimpleTMs, TMCraft, Trainer Battle, Repel, Cobbleloots |
| `rule.item_use` | `items`, `party` (the party screen offers them too) | a use of one on a Pokemon goes to the add-on as `item.use` | CobbleCuisine, Mega Showdown |
| `rule.shop` | `entities` | a click on one goes to the add-on as `shop.open` instead of opening the Poke Mart | CobbleDollars |

## Tags and scores

Shared state the core reads synchronously. Any pack may set these.

| Name | Kind | On | Meaning | Set by |
| --- | --- | --- | --- | --- |
| `cobblemon:no_catch` | tag | a Pokemon | a ball thrown at it drops without a capture | Fight or Flight, Raid Dens |
| `cobblemon:reserved:<player id>` | tag | a wild Pokemon | only that player may catch or hurt it: another player's ball drops and their damage is undone, and the core sends `pokemon.reservation_refused` | Tim Core |
| `cobblemon:keep_level` | tag | a wild Pokemon | the core does not roll its level | Alpha Project |
| `cobblemon_api.level_cap` | score | a player | their Pokemon gain no experience past this level | RCT |

## Requests the core sends to add-ons

Answered by the add-ons that list them in their hello's `answers`.

| Operation | Arguments | Value | Answered by |
| --- | --- | --- | --- |
| `item.use` | `player`, a Pokemon, `item` | `consume` (whether the item is spent), `message` | CobbleCuisine, Mega Showdown |
| `shop.open` | `player`, `entity`, `sneaking` | | CobbleDollars |
| `battle.choose` (2.0) | `battle` (a snapshot of both sides and the field), `side` | an action: a move and its target, a switch or an item | RCT, Trainer Battle |
| `battle.next` (2.0) | `battle`, `side` | the party index to send out | RCT, Trainer Battle |

## Requests add-ons answer for each other

An add-on's requests to another add-on go to it by its id (`api.request(op, args, "tim_core")`).

| Add-on | Operation | Arguments | Value | Asked by |
| --- | --- | --- | --- | --- |
| `tim_core` | `match` | a Pokemon, and `matcher` (one Tim Core matcher: `labels=legendary any_label shiny`) or `matchers` (a list), `bucket` (to use instead of the one kept) | whether it matches, or a list of answers in the order of `matchers` | Unchained, Spawn Notification |
| `tim_core` | `reserve` | `entity`, `player` (an id, or none to free it) | | Unchained |
| `tim_core` | `bucket` | `entity` | `bucket`: the one it spawned from, or null | Spawn Notification |

## Planned for 2.0

- Battle extensions: hook points in the battle engine (turn start, action choice, before a move, move modifiers, form
  change, end of turn, switch, faint) that an add-on joins when a battle starts, so the core awaits its answers there.
  Mega Showdown, Raid Dens and Fight or Flight run on these.
- Content registration: what an add-on adds to the core's own tables: species, forms and spawns (MissingMons, Mega
  Showdown's forms, Myths and Legends, Legendary Encounters), marks (Pokerus), the items a Pokemon may hold (Mega
  Showdown's Mega Stones, Z-Crystals and Ogerpon's masks), campfire pot recipes (CobbleCuisine, Mega Showdown's Max
  Honey and Max Soup) and gilded chest loot tables (the Wishing Weald's).
- Screen slots: buttons an add-on adds to the Summary, the PC, the pasture and the interaction wheel, and the battle
  screen's gimmick buttons.
- Spawn filters that depend on a player (CobbleCuisine's meals, Myths and Legends' settings).

## The core's blocks and entities

An add-on cannot add states to a block or properties to an entity another pack defines. Cobblemon's pasture has
Cobblemon's own states only, and Cobbreeding shows a laid egg as an entity of its own sitting on the pasture, keeping
each pasture's breeding switch and egg in its own dynamic properties, keyed by the pasture's place. Mega Showdown's
Dynamax and Terastallization change how every Pokemon is drawn, so for 2.0 the core's Pokemon will carry their four
properties (`cobblemon:dynamax`, `cobblemon:tera`, `cobblemon:tera_rgb`, `cobblemon:tera_play`) and draw layers that
are empty until Mega Showdown's resource pack fills them.

## Built so far

The core answers `core.info`, `item.name`, `species.get`, `pokemon.get`, `pokemon.matches`, `party.get` and every
`rule.` request, applies `rule.item_lore` and `rule.spawn_exclusion` (Repel, the first add-on out of the core's packs,
uses both), enforces the reservation tag, and sends `pokemon.captured`, `pokemon.spawned` (natural spawns, with no
bucket yet), `pokemon.reservation_refused`, `battle.started` (single battles) and `battle.ended`. Tim Core, the second
add-on out, answers `match`, `reserve` and `bucket`.
The rest of this reference is built as the add-ons that need it move onto the API, in the order of the split plan.
