# cobblemon-api reference

What the core sends, answers and checks, for API 1.0. Every entry names the add-ons that need it, taken from the code
each port has in the core's scripts today. Entries marked 2.0 are designed with the add-ons that need them and are
not in 1.0.

Pokemon are named as [PROTOCOL.md](PROTOCOL.md) says: `entity` (an entity id) for one in the world, `owner` and `pid`
for one in a party, `owner`, `box` and `slot` (both from 0) for one in a PC box while its owner is online. A request that
takes a Pokemon accepts any of them.

## Events

Sent by the core to every add-on that asks for them in its hello.

| Event | When | Data | Needed by |
| --- | --- | --- | --- |
| `content.registered` | an add-on's `content.register` has been laid into the core's tables | `registered` (how many entries each table and list took), `species` (the species ids its `POKEMON` entries named) | every add-on that keeps `species.list` (RCT, Myths and Legends, Raid Dens, Trainer Battle, Fight or Flight, PokeNav, Research Tasks, CobbleCuisine), which asks again when `species` is not empty: MissingMons may connect after them |
| `pokemon.spawned` | the core puts a wild Pokemon in the world: a natural spawn kept, a habitat, a Poke Snack, a rod, a herd member, a fossil machine (one it revives for a player, or lets out wild when it is broken), a command, a spawn an add-on forced (`spawn.force`) | `entity`, `species`, `form` and `formName` (its look, below), `cause` (`natural`, `habitat`, `snack`, `fished`, `herd`, `fossil`, `command`, `forced`), `player` (the player it came about, when there is one), `bucket`, `spawn` (the spawn entry's id), `bait` (for `fished`: the bait on the rod, or none), `herd` (for `herd`: `id`, the herd's seed's entity id, which every member carries, `leader` and `alpha`) | Tim Core, Unchained, Counter, Spawn Notification, PokeNav, Size Variations, CobbleCuisine, Myths and Legends, Research Tasks |
| `pokemon.captured` | a ball catches a Pokemon, after it is the player's | `player`, `pid` (its party slot's) or `box` and `slot` (the PC box it went to, and where in it), `entity` (the wild Pokemon's id, which still answers for it a while), `species`, `form`, `formName`, `ball`, `battle` (the battle's id, or none), `level` (its level when caught), `by` (when it was the battle's foe, the pids of the catcher's party that faced it; else none) | Counter, Research Tasks, Unchained, Spawn Notification, Capture XP, PlayerXP, Alpha Project |
| `pokemon.fainted` | a Pokemon faints in a battle | `battle`, `species`, `form`, `formName`, `side` (`ally` or `foe`, from the battle's player), `wild` (no owner and no trainer), `entity`, `by` (the pids that faced it), `players` (the battle's players), `types` (the fainted Pokemon's, in its form), `knockedOutBy` (the Pokemon whose move knocked it out: `owner`, `pid`, `species`; none when it knocked itself out or no move did) | Counter, Research Tasks, Spawn Notification, SimpleTMs |
| `pokemon.despawned` | the core's despawner takes a wild Pokemon out of the world | `entity` (its id, which still answers for it a while), `species`, `form`, `formName`, `dimension`, `location` | Spawn Notification |
| `pokemon.hatched` | an egg hatches: an add-on's `party.give` with `hatched` | `player`, `pid` or `box` and `slot`, `entity` (an id that answers for the new Pokemon a while, though it has no entity), `species`, `form`, `formName` | Spawn Notification, Unchained, Size Variations |
| `pokemon.starter_chosen` | a player picks their starter, once it is theirs and out | `player`, `entity`, `species`, `form`, `formName` | Size Variations |
| `pokemon.leveled_up` | a Pokemon gains levels from experience (a battle, a candy) | `owner`, `pid`, `entity` (none for one in its ball), `species`, `form`, `formName`, `from`, `to` | Research Tasks |
| `pokemon.evolved` | a Pokemon evolves, out or in its ball | `owner`, `pid`, `entity` (its new entity; none for one in its ball), `from`, `to` (species), `form`, `formName` (its look now) | Research Tasks |
| `pokemon.held_item_changed` | a held item is given or taken | `player`, `entity` (none for one in its ball), `owner`, `pid`, `old`, `new` (item ids, or none) | Mega Showdown, Myths and Legends |
| `pokemon.sent_out` | a party member is sent out | `owner`, `pid`, `entity` | Trainer Battle |
| `pokemon.engage` | the core picks a foe for a pastured, defending or hunting Pokemon to fight outside battle while an add-on has `rule.combat`; again every 10 ticks while that fight goes on | `pokemon`, `foe` (entity ids), `dimension` | Fight or Flight |
| `pokemon.broke_free` | a wild Pokemon breaks out of a player's ball outside battle | `pokemon`, `player` | Fight or Flight |
| `battle.started` | a battle begins | `battle`, `kind` (`wild`, `npc`, `pvp`), `players`, `foe` (an entity: the first one out) | PokeNav, Raid Dens, Capture XP |
| `battle.ended` | a battle ends | `battle`, `kind`, `players`, `winners` (player ids), `defeated` (the levels of the losing side's Pokemon knocked out: the foe's, or between players the side wiped), `captured`, `capturedLevel` (the level of the wild Pokemon caught, or none), `wiped` (the sides with none left: `foe`, and `player` when the player's team is beaten in a wild or trainer battle; between players, `player` for the one who started it and `opponent` for the other), `trainer` (`name`, `entity`, `actor`, `data` as `battle.start` gave them; none in a wild or player battle) | CobbleDollars, PlayerXP, Pokerus, Trainer Battle, RCT, RCT Badges |
| `fishing.reeled` | a rod reels in with a bite (a Pokemon or an item) | `player`, `rod` (its item id), `luck` (its Luck of the Sea level), `dimension`, `at` (the bobber), `caught` (the species when a Pokemon bites, else null) | Cobbleloots |
| `party.healed` | a party is healed fully | `player` | Mega Showdown |
| `pasture.broken` | a pasture block is broken | `dimension`, `location` | Pasture Breeding |
| `pokemon.loot_dropped` | a wild Pokemon slain drops its loot (CobblemonEvents.LOOT_DROPPED) | `entity`, `species`, `form`, `formName`, `types`, `dimension`, `location` (where the loot falls) | Mega Showdown (a Tera Shard now and then) |
| `pokemon.reservation_refused` | the core refuses a player's ball or attack on a wild Pokemon reserved for another (`cobblemon:reserved:<id>`) | `player`, `entity`, `holder` (the player id it is reserved for), `species`, `name` (its display name), `by` (`ball` or `attack`) | Tim Core |

A Pokemon's look in an event or in `pokemon.get` is `form`, its form's aspect as `/givepokemon` takes it (`alolan`, or null for
the species itself), and `formName`, the form's name in Cobblemon's species data (`FormData.name`: `Alola`, `Normal` for the
species itself), which is what Counter counts by.

A Pokemon the core has just taken out of the world (despawned, caught, slain, or knocked out and gone) still answers
`pokemon.get` and `pokemon.matches` by its entity id for 30 seconds, read-only, so an add-on told of it can still ask
about it; `entity` in `pokemon.get`'s answer is then none. A hatched Pokemon's id in `pokemon.hatched` answers the same way.

## Requests to the core

| Operation | Arguments | Value | Needed by |
| --- | --- | --- | --- |
| `core.info` | | `api`, `version`, `addons` | every add-on |
| `species.list` | | every species: `species`, `name`, `dex` (its national number), `icon` (its party icon's texture), `types`, `labels`, `evYield`, `eggGroups`, `width` and `height` (its hitbox, in blocks; height in tenths as Cobblemon's species files give it), `baseExp`, `cry` (its sound id), `baseStats` | Research Tasks, PokeNav, CobbleCuisine, Fight or Flight |
| `species.get` | `species` (`cobblemon:pikachu` or a dex number), `form` (a look's aspect, `alolan`) | name, types, base stats, abilities, hidden ability, `eggGroups`, `labels` (`gen1`, `legendary`, `paradox`...), `formName` (Cobblemon's name for the form, `Alola`; `Normal` for the species itself), catch rate, experience group, forms; a form's own egg groups and labels where it has them; `dex`, `learnset` (`[level, move]` pairs), `eggMoves`, `evolutionMoves`, `tmMoves` (the moves it learns by TM) | Tim Core, Spawn Notification, Counter, Trainer Battle, SimpleTMs, TMCraft, Size Variations, PokeNav, CobbleCuisine, Pasture Breeding |
| `move.get` | `move`, or `moves` (a list) | `id`, `name`, `type`, `category` (`Physical`, `Special`, `Status`), `power`, `accuracy` (`true` for one that never misses), `pp`, `priority`, `flags`; for `moves`, `moves`: the ones it knows by id | SimpleTMs, TMCraft, Trainer Battle, PokeNav, CobbleCuisine |
| `item.name` | `item` | its display name | CobbleDollars, CobbleCuisine |
| `item.icons` | `items` (item ids) | `icons`: each item's icon as the campfire pot's screen draws it (a texture path; the pot's unknown icon for one with none) | CobbleCuisine (the Mixer's screen) |
| `item.info` | `items` (item ids) | `items`: each item's `icon` (as `item.icons`), `name` (its display name) and `lore` (the tooltip Cobblemon gives a new one) | Trainer's Bag |
| `pot.seasonings` | | `items` (every item a campfire pot's seasoning slot takes) and `filters` (each recipe seasoning tag to the items it takes) and `flavours` (each seasoning's flavours), an add-on's registered ones with them | CobbleCuisine (the Mixer) |
| `pot.season` | `out` (an item id), `count`, `proc` (a recipe's seasoning processors), `seasonings` (the item ids in its seasoning slots that its tag takes) | the result as the campfire pot makes it: `item` (an Aprijuice's quality item), `count`, `name` (or none), `lore` (its seasonings' effects, nutrition, names, bait or ride boosts), `consumes` (the seasonings its processors use up, an add-on's `POT_PROCESSORS` with them) | CobbleCuisine (the Mixer) |
| `pokemon.get` | a Pokemon | species, form, formName, level, experience, IVs, EVs, nature, ability (a wild Pokemon's rolled the first time it is asked for, as the Summary rolls it), `abilityName`, `hiddenAbility`, gender, shiny, held item, moves, benched moves, friendship, nickname, original trainer, marks, `activeMark` (or none), status, fainted, its entity if out, `teraType`, `dmaxLevel` (0 to 10), `gmaxFactor`, `pastured`, `pasture` (the pasture block it is tethered to, `{ dimension, x, y, z }`, or null), `size` (its scaleModifier), `ball` (the ball it was caught in), `alpha`, `regionBias` (or null), `hp` and `maxHp` (in battle HP, its entity's share of its HP stat; 0 when fainted), `fullness` and `maxFullness`, `pp` (each move's `left`, `max` and `ups`, the PP Ups used), `stats` (its six stats at its level, or none for one not out), `types` (its form's), `staying` (told to stay where it is), `evolutionReady` (a player's Pokemon that could evolve by level now) | Tim Core, Unchained, SimpleTMs, TMCraft, Trainer Battle, Pokerus, SafePastures, Size Variations, PokeNav, Pasture Loot, Fight or Flight |
| `pokemon.get_many` | `entities` (up to 64 entity ids) | each one's `pokemon.get`, or null for one that is not a Pokemon in the world | Fight or Flight, Pasture Breeding |
| `pokemon.moves` | a Pokemon | `moves`, `benched`, and `accessible`: every move it knows or can relearn (its moveset, its benched moves and its learnset to its level) | TMCraft |
| `pasture.list` | | each pasture with Pokemon out in it: `pasture` (`{ dimension, x, y, z }`, its bottom block) and `pokemon` (their entity ids) | Pasture Breeding |
| `pokemon.drops` | a Pokemon, `location` (optional) | `items`: one roll of the drop table a wild Pokemon of its form would drop at its pasture, else where it stands, or at `location` (the place's own spawn table where it has one, a Nether Gastly's ghast tears, else its form's), each `{ item, count }` | Pasture Loot |
| `pokemon.matches` | a Pokemon, `properties` (words as `/givepokemon` takes them: `pikachu shiny level=5`) | whether it has them all | Tim Core, PokeNav |
| `pokemon.edit` | a Pokemon, `set` (any of: level, IVs, EVs, nature, ability, shiny, `form` (a look's aspect, null for the species' own: the look with that form and the same gender and shininess, its ability keeping its slot; refused in battle), `heldItem` (an item id, or null), moves, benched moves, friendship, nickname, `marks` (mark ids: one it gains must be known, Cobblemon's or an add-on's registered with `content.register`; one taken away stops being active), `activeMark` (one of its marks, or null), `size` (0.05 to 10; a wild Pokemon resized after it spawned takes the Mini or Jumbo Mark its new size gives), `teraType`, `dmaxLevel`, `gmaxFactor`, `staying` (true holds a player's Pokemon out in the world where it is, false has it follow its trainer again, as the interaction wheel's Stay and Follow), `tradeable` (false keeps it from trades), `alpha` (true makes it one of Cobblemon's alphas; false makes it one no more, keeping the Alpha Mark), `friendship` (0 to 255), `evs` (any stats, each 0 to 252, 510 in all after the change; its health follows its new HP), `nature`, `hp` (1 to its `maxHp`; refused while it has fainted), `feed` (portions, as a berry feeds it, to its most fullness), `pp` (a move it knows to the PP left, 0 to its most), `ppUps` (a move it knows to the PP Ups used, 0 to 3), `status` (`par`, `brn`, `frz`, `slp`, `psn` or `tox`, as a battle leaves it, wearing off out of battle; null cures it; refused in battle, and while it has fainted)) | the Pokemon after | Unchained, SimpleTMs, TMCraft, Size Variations, Alpha Project, Pokerus, Mega Showdown, CobbleCuisine, Trainer Battle, Pasture Breeding |
| `pokemon.data.get` | a Pokemon, `key` | the add-on's value (null for none); each add-on's keys are its own, and kept with the Pokemon through its ball, the PC and trades; a Myths and Legends fusion made while the add-on was a part of Cobblemon is read as its `fusion` until it writes that key | Pokerus, Size Variations |
| `pokemon.data.set` | a Pokemon, `key`, `value` (JSON, or none to clear) | | Pokerus, Size Variations |
| `pokemon.experience` | a Pokemon (one of a player's), and `amount` (experience as it is), `levels` (the experience to that many levels on, to 100 at most, from where it stands, as a Rare Candy pays it) or `defeated` (`species`, `form`, `level`: Cobblemon's battle experience for beating it, StandardExperienceCalculator) with `share` (its participation term: 1 for one that faced it, 0.5 for an Exp. Share's) and `scale` (multiplies the result); `evs`: `true` for the defeated one's EV yield and a power item's 8, or a yield of its own (`{ "hp": 1 }`) | `gained`, `level`; the levels, moves and evolutions follow and are said to the owner | Capture XP, Fight or Flight, CobbleCuisine |
| `party.get` | `player` | each slot: `pid`, species, level, fainted, its entity if out, `friendship`, `ability`, `rental` (true for every slot while a Trainer Battle has the party swapped for its rental or flat-level clones), `selected` (true for the slot the player has selected) | Tim Core, SimpleTMs, TMCraft, Trainer Battle, Research Tasks, CobbleCuisine, Fight or Flight, Pasture Breeding |
| `party.take` | `player`, a Pokemon of their party (out, or `owner` and `pid`) | `record`: the Pokemon, whole, for `party.give`; refused in battle or in a pasture | Mega Showdown (a fusion item holds the partner) |
| `party.give` | `player`, `properties` (as `/givepokemon` takes them) or `record` (from `party.take`); `hatched` (sends `pokemon.hatched`), `sheared` (a Wooloo or Mareep comes shorn), `regionBias` | `pid`, and where it went (`party`, or `pc` with `box` and `slot`) | Raid Dens, Myths and Legends, Mega Showdown, Pasture Breeding |
| `pokemon.spawn` | `dimension`, `location`, `properties` (as `/spawnpokemon`: level 1 unless they give one; `alpha` makes it one of Cobblemon's alphas) | `entity` | Alpha Project, Myths and Legends, Mega Showdown |
| `pokemon.despawn` | a wild Pokemon in the world | true, once the core has taken it away as its despawner does; refused (`denied`) for one owned, in a battle or being caught | Alpha Project, CobbleCuisine |
| `pokemon.recall` | a player's Pokemon out in the world | `recalled`: it went back to its ball, as the trainer's recall does; refused (`denied`) for any other | Fight or Flight |
| `pokemon.used_move` | a player's Pokemon out in the world, `move` | `counted`: the use counts toward its evolutions' move requirements, as one in battle does | Fight or Flight |
| `catch.chance` | `player`, `ball` (an item id), and `entity` (a Pokemon; none for the player's wild battle foe) | `battle` (whether the player is in a battle), `ball` (false for an item that is no ball); for a Pokemon the player could throw at (their wild battle's foe, or out of battle a wild one that is no one's, no trainer's and not refusing balls) also `entity`, `species`, `name`, `level`, `percent` (all four shake checks passing, as Cobblemon's capture roll works them out), `guaranteed`, `multiplier` and `rate` (the modified catch rate; both null for a guaranteed ball), `hp`, `maxHp`, `status`, `ballName`, `rule` (the ball's condition: `quick`, `timer`, `dusk`...), `ancient`, `turn`, `speed` and `weight` (the species'), `light` (for a Dusk Ball), `moonPhase` (a Moon Ball), `love` (a Love Ball in battle: both genders), `caught` (the species the player's Pokedex has caught, for the critical capture chance), `encountered` | Catch Rate Display |
| `spawn.nearby` | `player`, `snack` (a Poke Snack's block `{ x, y, z }`, for its own draw) | what may spawn about the player as Cobblemon's spawner weighs it: `biome` (its name), `snack`, `buckets` (each bucket's weight), `samples` (spots sampled across the spawning zone, or within the snack's radius: each a list of `[key, weight]`, the weight there with its multipliers), `spawns` (each key's spawn entry, as Cobblemon's spawn tables keep it: `id`, `entity`, `bucket`, `level`, `weight`, `pos`, the conditions); refused for a snack that is not there | PokeNav |
| `spawn.fishing` | `player` | null while the bobber flies, else what may bite at the bobber (or where the player stands): `rod` and `rodName` (the rod cast, or the first in the inventory), `bait` and `baitName`, `bobber`, `factor` (the rarity a lure and Luck of the Sea add, as an exponent on the bucket weights), `pokemonChance` (0.85, a reel bringing a Pokemon), `buckets`, `sample` (a list of `[key, weight]`), `spawns` | PokeNav |
| `spawn.ids` | `species` (optional: its name as a spawn writes it, `pikachu`, or its identifier) | the spawn detail ids Cobblemon's spawn tables carry, every one or the species' | PokeNav |
| `pokedex.get` | `player`, `species` (optional, a list) | each species the player has seen (1) or caught (2); with `species`, each of those, 0 for neither | PokeNav |
| `spawn.natural` | `species`: species id to `levels` (`[low, high]`) and `conditions` (at most four, each `{ top, wm }`: the share a spawn is kept in, as Cobblemon's own natural spawns keep theirs) | `taken` and `refused` (a species Cobblemon spawns naturally itself, or one with more conditions than it keeps events for). The add-on's spawn rule for a taken species fires `cobblemon:spawn_mult_<n>`, which Cobblemon's entity holds empty for it, and Cobblemon keeps the spawn by condition n and rolls its level in `levels` | Legendary Encounters |
| `spawn.force` | `player`, `spawns` (spawn ids: Cobblemon's or `PLAYER_SPAWNS`'), `width` and `height` (the square about the player it looks in, 100 and 50 unless given) | `entity` and `spawn` (the one that came), or `entity` null and `reason`: `no_match` (none of them holds for the player: its items, party, weather or `cobblemon:no_legendary_spawns`) or `no_context` (no place among 64 tried took one); the spawn's `pokemon.spawned` has the cause `forced` | Myths and Legends |
| `battle.start` | `player`, and `foe` (a wild Pokemon's entity, with `lead`, the party Pokemon (pid or entity id) to send out first) or `team` and `trainer` (see [Battles](#battles)), or `opponent` (another player, a battle between the two) | `battle`, once it has begun (for a foe tagged `cobblemon:battle_hooks`, once `battle.starting` has let it; `refused` when it did not) | RCT, Trainer Battle, Raid Dens, Fight or Flight |
| `battle.end` | `player` or `battle`, and `text` (a line for its players) | `ended`: the battle is over now, lost by the player; a trainer battle only by the add-on its `battle.start` named the actor (`denied` otherwise) | Trainer Battle (fleeing, a trainer killed) |
| `hud.toast` | `player`, `icon` (a texture path), `title` (text, or a lang key of up to 48 characters, which shows in the player's language), `description`, `ticks` (how long it shows; 100) | `shown`: the toast in the corner of the player's HUD, as Cobblemon's own TM and wallpaper toasts | Trainer Battle (its advancements) |
| `battle.apply` | `battle` (its id), `effects` (as the turn hooks answer them), `useTurn` (true: it is the player's action for the turn, as an item used from the minimised battle is) | `applied`, `ended`; refused (`denied`) unless the add-on claimed the battle in `battle.starting`, and with `useTurn` (`busy`) while the player's battle screen is open | Raid Dens (the shared HP pool, support moves and Cheers in the other raiders' battles) |
| `party.heal` | `player` | `healed`: the party healed fully and cured, as a healing machine does (`party.healed` is sent) | Raid Dens (an adventure's recover node) |
| `tm.list` | | `tms`: each of Cobblemon's TMs, `item` (`cobblemon:tm_<move>`), `move` and `type` | Raid Dens (a pouch's TM of its type) |
| `type.chart` | | `types`, and `chart`: attacking type to defending type to its multiplier | RCT, Trainer Battle |
| `display.icon` | `item` | `index` (the item's slot in the Display Case's item icons, 0 for none) and `block` (its slot among block icons, 0 for none), for a block of the add-on's own that draws an item as the case does | Mega Showdown (the Pedestal) |
| `content.register` | `tables` (table name to entries, laid in by key; an entry given as `null` is taken out), `lists` (list name to items, the ones missing appended; an item with an `id` replaces the core's item with that id), `dex` (`regions`: region name to species ids in that region's order) | how many entries each table and list took. The tables it extends: `POKEMON`, `MOVES`, `VARIANT_LOOKS`, `VARIANT_FORMS`, `SHINY_VARIANTS`, `DEX_INFO`, `DEX_VARIATIONS`, `DEX_EVO_TREES`, `DEX_EVO_OF`, `ABILITY_NAMES`, `ABILITY_DESC`, `MOVE_DESC`, `HELD_INDEX`, `DISPLAY_INDEX`, `ITEM_ICONS`, `TOOLTIPS`, `MEDICINE`, `COSMETICS`, `TM_SPECIES`, `RIDES`, `FX_ANIMS`, `FX_BONES`, `FX_PRIMARY`, `SENDOUT_WATER`, `MARKS` (mark id to `[code, name, title, colour, description, group, chance, order]`, the code naming its picture, `textures/ui/cobblemon/summary/mk_<code>.png`, three characters starting with `k` and clear of Cobblemon's, which count up from `k00`), `EV_BOOSTS` (a name to `marks`, `multiplier` and `battleOnly`: every EV a Pokemon with any of those marks gains is multiplied, only from battle when `battleOnly` is true); `SEASONINGS` (an item to what it adds to a pot, in the shape of the core's own entries: `flavours`, `mobEffects` and the rest), `SEASONING_FILTERS` (a recipe to the seasonings it takes), `POT_PROCESSORS` (a processor named in a pot recipe's `proc` to `consumes`, the seasonings it uses up), `COMPOSTABLES` (an item to its chance of raising a composter), `FISH_EGG_GROUPS` (a species to the egg groups the fishing baits read), `SPAWN_MULTIPLIERS` (a species to its natural spawns' shares and weight multipliers, as port.py's create_spawn_rules writes them), `LAYER_FEATURES` (a species to its independent layer features: MissingMons' Klefki's keys), `PLAYER_SPAWNS` (a spawn id to a spawn in the form of Cobblemon's special spawns that comes about one player only: while they carry its `items` (`[item, count, ...]`, all of them, in the inventory or the off hand), have its `party` (`[species name, count]`, the name as `pikachu`) and, with `thunder` true or false, while it does or does not thunder; one with `legend` never about a player tagged `cobblemon:no_legendary_spawns`. The core's spawner draws them with its own about each player; the add-on takes what a spawn costs on its `pokemon.spawned`); the lists: `HELD_ITEMS`, `POT_SHAPED`, `POT_SHAPELESS`, `CHEST_LOOT`, `DEFENDERS`, `WORLD_SPAWNS`, `SPECIAL_SPAWNS` and `SNACK_SPAWNS` (spawn details, by `id`), `SHOULDER` (the species that ride a shoulder), `BED_SLEEPERS` (the species that sleep on a bed), `PARTY_FACES` (the face pictures the party HUD draws in place of the full body, `f` and the portrait's code after its `i`, from `textures/ui/cobblemon/icons/`: a Mega's or an add-on species'); any other name is refused. The add-on's species join the National dex by number and each region after the species they follow there; the core then works out again what it derives from the tables (pre-evolutions, evolution moves, the recipe book). Every add-on is then told `content.registered`. An add-on's `content.js` is made by `tools/split/cut_addon.py`, not by hand | Mega Showdown, Pokerus, CobbleCuisine, Myths and Legends, MissingMons |
| `display_case.set` | `dimension`, `location` (a block), `item` (an item id, or none to empty it) | `loaded` (false when the block's chunk is not loaded, so the add-on tries again later), `set` (false when the block is no Display Case) | Radical Gyms |

## Rules

Data an add-on registers with a request, which the core checks synchronously where it needs the answer. A rule stays
until the add-on changes it or the world closes; an add-on registers its rules again after each welcome.

| Request | Arguments | What the core does | Needed by |
| --- | --- | --- | --- |
| `rule.spawn_exclusion` | `zones`: each `dimension` (`minecraft:overworld`), `x`, `y`, `z` (a block), `radius`, and `height` or none | a spawn from the core's natural spawner, a herd, a habitat or the script spawner is cancelled when the block the Pokemon would stand on (its place floored, one block down) is less than `radius` from a zone's block across and along, and less than `height` up and down (any height when a zone gives none); fished Pokemon and a Poke Snack's are not | Repel |
| `rule.item_lore` | `items`: item id to lines | shows the lines as the item's tooltip | SimpleTMs, TMCraft, Trainer Battle, Repel, Cobbleloots |
| `rule.item_use` | `items`, `sneaking` (those of them that go to the add-on when the player sneaks too, in place of the interaction wheel), `party` (planned: the party screen offers them too) | a use of one on a Pokemon goes to the add-on as `item.use` instead of the core's own use (the last add-on to register an item has it) | SimpleTMs, TMCraft, CobbleCuisine, Mega Showdown |
| `rule.shop` | `entities` | a click on one goes to the add-on as `shop.open` instead of opening the Poke Mart (the last add-on to register an entity has it) | CobbleDollars |
| `rule.held_locked` | `items` (kept by any holder), `species` (item id to the species that keep it) | no move takes, swaps, gives or knocks off such an item (Showdown's `onTakeItem` false) | Mega Showdown (Z-Crystals, Ogerpon's masks) |
| `rule.battle_items` | `items`: item id to its effect, of the core's own kinds (`boost`, `focus`, `mist`, `clearBoost`, `confusion`, `attract`, `boostAll`) | the item works from the bag in battle as the core's X items do | Mega Showdown (Max Mushrooms) |
| `rule.crops` | `blocks`: block id to `chance` (each random tick), `light` (false: grows in the dark), `maxAge`, `boneMeal` (`[least, most]` ages one use of bone meal gives; 1 when none) | a block of the add-on's carrying Cobblemon's `cobblemon:grows` component grows as the core's crops do, and bone meal ages it | Mega Showdown (Max Mushrooms), CobbleCuisine (Bean Crop) |
| `rule.boosts` | `players`: player id to `exp` and `catch` (multipliers), `expMessage` (a line said when `exp` raises a gain: `%1$s` the Pokemon's name, `%2$s` the experience it added) | every experience gain of that player's Pokemon and every ball they throw is multiplied by the product of the add-ons' multipliers | CobbleCuisine (its meals) |
| `rule.wheel` | `options`: each `id`, `place` (`southeast` or `southwest`, the two Cobblemon leaves free), `icon`, `tip`, `species` (those it shows on), `held` (offered only while the Pokemon holds one of these; any time with none), `hand` (shown only while the player's main hand holds one of these items) | the interaction wheel shows the option, its texture `textures/ui/cobblemon/interact/<place>_<icon>` (and `_off`, `_hover`), which the add-on's resource pack supplies; a click sends `wheel.use` | Mega Showdown (Ultra Burst), Myths and Legends |
| `rule.size_limits` | `shoulder` (`max`, `message`), `ride` (`min`, `max`, `tooBig`, `tooSmall`) | a Pokemon bigger than the shoulder's `max` stays down, and one outside the ride's sizes cannot be ridden, the player told the message | Size Variations |
| `rule.size_labels` | `labels` (each `from`, `to` and `text`, in order of size), `min`, `max` | the Summary's size tooltip shows, after Cobblemon's own category, the label a Pokemon's size falls in: past `max` the last's, under `min` the first's, in a gap between two none | Size Variations |
| `rule.combat` | `owned` (true) | the add-on fights for Pokemon outside battle from its own script, the core's own strike and defence left out: it picks a trainer's Pokemon's foes itself, and is sent `pokemon.engage` for each foe the core picks for a pastured, defending or hunting Pokemon | Fight or Flight |

## Tags and scores

Shared state the core reads synchronously. Any pack may set these.

| Name | Kind | On | Meaning | Set by |
| --- | --- | --- | --- | --- |
| `cobblemon:no_catch` | tag | a Pokemon | a ball thrown at it drops without a capture, and `catch.chance` has none for it | Fight or Flight, Raid Dens |
| `cobblemon:battle_hooks` | tag | a wild Pokemon | a battle against it is put to the add-ons answering `battle.starting` first, which may claim it for their turn hooks (see [Turn hooks](#turn-hooks)) | Raid Dens |
| `cobblemon:reserved:<player id>` | tag | a wild Pokemon | only that player may catch or hurt it: another player's ball drops and their damage is undone, and the core sends `pokemon.reservation_refused` | Tim Core |
| `cobblemon:pasture_safe` | tag | a pastured Pokemon | every hit on it is blocked by the damage sensor each species carries, and the blocked hit fires the entity event `cobblemon:pasture_safe` (on which the add-on clears its fire and effects); the tag goes with the entity when the Pokemon is recalled | SafePastures |
| `cobblemon:keep_level` | tag | a wild Pokemon | the core does not roll its level, nor match a wild alpha's to the nearest player | Alpha Project, Raid Dens |
| `cobblemon:own_despawn` | tag | a wild Pokemon | the core's despawner leaves it: the add-on that tagged it takes it away itself (with `pokemon.despawn`) | Alpha Project, Raid Dens |
| `cobblemon:api_leader` | tag | a wild Pokemon | a Pokemon given the `cobblemon:api_follow` entity event follows the nearest one with this tag (The core's blocks and entities) | Alpha Project |
| `cobblemon:display_kept` | tag | an entity of the Display Case's item holder type | the core's sweep leaves it alone: an add-on that shows an item on a block of its own with the same holder keeps and clears it itself | Mega Showdown (the Pedestal), Cobbleloots |
| `cobblemon:small` | entity event | the Display Case's item holder (`cobblemon:display_case_item`) | it draws its item at three quarters the size | Cobbleloots |
| `cobblemon:scripted_combat` | entity property (bool) | a wild Pokemon | an add-on fights or runs for it from a script: the species' own panic and retaliation (Cobblemon's willFlee and willDefendSelf, and an alpha's) are taken away whenever an event gives them back, and the entity events `cobblemon:fof_flee` and `cobblemon:fof_calm` start and end the add-on's run (the `cobblemon:fof_fleeing` group: away from players, 9 blocks, for up to 30 seconds) | Fight or Flight |
| `cobblemon:no_legendary_spawns` | tag | a player | no legendary or mythical Pokemon spawns about them: the core's spawner cancels one it draws for them (a `PLAYER_SPAWNS` one with `legend` is not drawn at all) and takes back a natural one whose nearest player they are; a player's `/mal legendary false` from before the split becomes this tag on their next join | Myths and Legends |
| `cobblemon_api.level_cap` | score | a player | their Pokemon gain no experience past this level, and the battle log says so; a score outside 1 to 99, or none, is no cap (RCT sets 100 while its `allowOverLeveling` setting is on). The objective is made by whichever pack sets a score first | RCT |

## Screens

The core's resource pack lays out some server forms by their title, so any pack can open them with `@minecraft/server-ui`
and needs no request (a form waits on the player, far past a request's timeout).

| Title | Body | Buttons | Used by |
| --- | --- | --- | --- |
| `cbm:dialogue` and the speaker's name | the face's key padded with spaces to 16 bytes of UTF-8, one layout letter (`n` no options, `h` two side by side, `v` a column), then the text, `%` written `%%` | the options, in order; the form's answer is the chosen index | RCT, Radical Gyms |

A dialogue's face is the texture `textures/ui/cobblemon/dialogue/face_<key>`, which the add-on's own resource pack
supplies (RCT's are `face_rct_0` and on, one for each trainer).

The core's HUD also draws panels from a title that starts with a marker, which it keeps off the screen as a title, so any
pack can show one with `player.onScreenDisplay.setTitle` (stay 1, no fades; the HUD keeps the last one up until another
replaces it, and ignores one the same as it holds).

| Title marker | What follows | Used by |
| --- | --- | --- |
| `cbm:money` | two fields of 13 bytes (the balance, then the difference), each spaces then `§r` and the text; `y` or `n` for a difference shown; `g` or `r` for its colour | CobbleDollars |
| `cbm:catch` | `y` to show it (`n` alone hides it), the width class (`a` to `d`: 100, 130, 160, 190 pixels), the number of lines as a letter (`a` for 1 to `i` for 9), then the lines joined by newlines, `%` written `%%`; a box with an orange border, bottom centre above the hotbar | Catch Rate Display |

## Requests the core sends to add-ons

Answered by the add-ons that list them in their hello's `answers`.

| Operation | Arguments | Value | Answered by |
| --- | --- | --- | --- |
| `item.use` | `player`, `entity` (the Pokemon's), `item`, `sneaking` | `consume` (whether the core spends one of the held item, never in creative), `message` (for the action bar) | SimpleTMs, TMCraft, CobbleCuisine, Mega Showdown |
| `shop.open` | `player`, `entity`, `sneaking` | | CobbleDollars |
| `wheel.use` | `player`, `entity`, `option` (its `id`) | | Mega Showdown |
| `battle.choose` | the view of a battle the add-on is the actor of (see [Battles](#battles)) | an action: `move` (and `target`), `switch` or `item` | RCT, Trainer Battle |
| `battle.next` | the same view, `reason` (`faint` or `pivot`), `choices` (the party indexes that may come in) | `switch`: the one to send in | RCT, Trainer Battle |
| `pasture.use` | `player`, `pasture` (`{ dimension, x, y, z }`), `part` (`bottom` or `top`) | `handled`: the add-on took the use, and the pasture screen does not open (the first add-on to answer wins) | Pasture Breeding |
| `pasture.buttons` | `player`, `pasture` | one button for the pasture screen's free slot: `id`, `label`, `icon` (a texture, with an `_hover` beside it) | Pasture Breeding |
| `pasture.button` | `player`, `pasture`, `id` | (the screen opens again after) | Pasture Breeding |
| `summary.buttons` | `player`, `pokemon` (a Pokemon), `own` (whether it is the player's) | one button for the Summary's free slot, as `pasture.buttons` | |
| `summary.button` | `player`, `pokemon`, `id` | (the Summary opens again after) | |
| `pot.lore` | `out` (the item a campfire pot makes), `proc` (its recipe's seasoning processors, one of them the add-on's `POT_PROCESSORS`), `seasonings` (the item ids in its seasoning slots) | the lines the add-on's processor writes on it, which the pot shows on its result; asked once for each result and seasonings and kept, and not for `pot.season` | CobbleCuisine (a meal's powers) |

## Requests add-ons answer for each other

An add-on's requests to another add-on go to it by its id (`api.request(op, args, "tim_core")`).

| Add-on | Operation | Arguments | Value | Asked by |
| --- | --- | --- | --- | --- |
| `tim_core` | `match` | a Pokemon, and `matcher` (one Tim Core matcher: `labels=legendary any_label shiny`) or `matchers` (a list), `bucket` (to use instead of the one kept) | whether it matches, or a list of answers in the order of `matchers` | Unchained, Spawn Notification |
| `tim_core` | `reserve` | `entity`, `player` (an id, or none to free it) | | Unchained |
| `tim_core` | `bucket` | `entity` | `bucket`: the one it spawned from, or null | Spawn Notification |
| `cobbled_counter` | `scores` | `player`, `species`, `form` (its form name, `Normal` for the species') | each counter type (`capture`, `ko`, `resurrection`, `fish`, `hatch`, `snack`) with its `count` and `streak` for that species and form | Unchained |
| `cobbled_counter` | `break_streak` | `player`, `types` (counter types) | the types whose streak was broken | Unchained |
| `cobbledollars` | `earn` | `player`, `amount` (whole CobbleDollars) | `balance`: the player's new balance, as a string | Raid Dens |
| `cobbledollars` | `balance` | `player` | `balance` (as a string) and `text` (as the HUD writes it, `1.2M`) | Trainer's Bag |
| `rctmod` | `trainer.spawn` | `dimension`, `location`, `trainer` (an RCT trainer id), `replace` (blocks: the same trainer within it is removed first), `keep` (blocks: the same trainer within it stays and none is spawned) | `entity`, `kept` | Radical Gyms |
| `rctmod` | `trainer.sites` | `sites`: trainer id to a list of `[dimension, x, y, z]` where that trainer stands before it is called out, replacing what was told before | | Radical Gyms |
| `rctmod` | `defeats` | `player` | each RCT trainer id the player has beaten, with how many times (the win `battle.ended` just told of counted) | RCT Badges |
| `radical_gyms` | `gym.scan` | `player` | (searches the blocks around the player for gyms, and tells RCT any it finds with `trainer.sites`) | RCT |

## Battles

### Actors

A trainer battle an add-on starts with `battle.start` can name an actor: the add-on that chooses the trainer's side.
Its arguments are `player`, `team` and `trainer`:

- `team`: one to six specs, each `species` (`cobblemon:pikachu`, or Cobblemon's own id), `level`, and any of `form` (a
  look's aspect), `moves` (the ones it knows at its level when none are given), `ability`, `nature`, `ivs`, `evs`,
  `heldItem`, `gender`, `shiny` and `ball`.
- `trainer`: `entity` (the trainer in the world, whom its Pokemon come out from; with none, they come out 4 blocks ahead
  of the player), `name`, `actor` (an add-on's
  id), `data` (any JSON, handed back in every view and in `battle.ended`), `format` (`singles`, `doubles` or `triples`),
  `skill` (0 to 5, the skill of Cobblemon's StrongBattleAI when it chooses instead; 5 when none is given) and `cooldown`
  (the ticks before the trainer battles again).
- `party` (optional): the player battles with clones instead of their own party. `{ level }` clones their party at that
  level (1 to 100), healed; `{ team }` gives them one to six specs as `team` takes them. Their own party is put aside and
  not saved while the clones stand in (`party.get` says `rental`), then put back as it was when the battle ends, when it
  does not start, and when the player leaves. The clones teach no TMs, and one left in the world by a reload goes.

It resolves to `{ battle }` once the trainer's Pokemon are out, or fails with `busy` (the player is battling already),
`not_found`, `bad_args` or `refused`.

Showdown asks both sides for their choices at once, from the same state, so the core asks the actor `battle.choose` for
each of the trainer's Pokemon out at the moment it shows the player their choices, and the turn goes on once both have
answered. A Pokemon locked into its move (recharging, charging, rolling, Outrage's lock) is not asked about. After a faint,
and after a pivot (U-turn, Volt Switch, Baton Pass), the core asks `battle.next`. Whatever the actor answers that the
trainer may not do (a move it does not know or cannot pick now, a switch to one out or fainted, while trapped, a medicine
that would do nothing), no answer, an error, or an actor that is not there or takes more than a second, leaves that
choice to Cobblemon's StrongBattleAI, and the core warns once a battle in the log.

The view an actor gets:

| Field | What it holds |
| --- | --- |
| `battle`, `turn`, `format`, `slot` | the battle's id, its turn, the format, and the slot of the Pokemon choosing |
| `trainer` | `name`, and `data` as `battle.start` gave it |
| `turnsOut` | the turns the Pokemon choosing has been out, this one counted |
| `self` | the Pokemon choosing (below) |
| `allies` | its partners out, in a double or triple battle |
| `opponents` | the player's Pokemon out |
| `opponentBench` | how many of the player's Pokemon could still come in |
| `bench` | the trainer's party members not out: `index`, `key`, `species`, `form`, `level`, `types`, `ability`, `heldItem`, `nature`, `ivs`, `evs`, `stats` (at its level), `hp`, `maxHp`, `status`, `fainted`, and `moves` (`id`, `type`, `category`, `power`, `accuracy`, `priority`) |
| `field` | `weather`, `terrain`, `trickRoom`, `gravity`, `magicRoom`, `wonderRoom` (the turns left), and `own` and `opponent`: each side's conditions (`reflect`, `lightscreen`, `auroraveil`, `tailwind`, `safeguard`, `mist`, `spikes`, `toxicspikes`, `stealthrock`, `stickyweb`, `wish`, with their turns or layers) |

A Pokemon out is `key` (the same across its switches), `entity`, `slot`, `partyIndex`, `species`, `form`, `name`, `level`,
`types`, `ability`, `heldItem`, `lastItem`, `hp`, `maxHp`, `status`, `stats` (`atk`, `def`, `spa`, `spd`, `spe`, before
stages), `stages`, `volatiles` (`confused`, `attracted`, `seeded`, `taunt`, `yawn`, `cursed`, `ingrain`, `aquaring`,
`encore`, `disabled`, `torment`, `nightmare`, `trapped`, `bound`, `magnetrise`, `telekinesis`, `substitute`,
`focusenergy`, `charging`, `recharging`), `protectChain`, `grounded`, `trapped` (it cannot switch out), and `moves`:
`id`, `name`, `type`, `category`, `power`, `accuracy`, `priority`, `target`, `pp`, `left`, `usable` (it may pick it now),
`stab`, and `against`: for each opponent its `key`, the move's `effectiveness` and the core's `damage` estimate (Gen V's
formula on stats and stages, STAB and type, no roll or critical hit).

An action is one of:

- `{ move: "flamethrower", target: 1 }`: a move, `target` the slot of the player's Pokemon it goes at in a double or
  triple battle (any it can reach when none is given);
- `{ switch: 2 }`: the party member at that index comes in, before any move;
- `{ item: "cobblemon:hyper_potion" }`: a medicine on the Pokemon choosing, as `MEDICINE` heals and cures, said in the
  battle as the trainer's; the actor keeps count of its own bag. `heal` (HP) replaces a healing item's own amount (RCT's
  Hyper Potion heals 200).

`battle.next` answers `{ switch: index }`, one of its `choices`. The actor hears the battle's end as `battle.ended`, whose
`trainer` names it and whose `winners` say who won.

### Turn hooks (2.0; built so far: all but `battle.turn_end`)

Requests the core sends, in every battle, to the add-ons that list them in their hello's `answers`, at the points where
the engine already waits: each gets the battle's view and answers a list of effects, applied in the order the add-ons
connected. An add-on with nothing to do answers an empty list.

| Hook | When | Effects it may answer | For |
| --- | --- | --- | --- |
| `battle.starting` | before a wild battle against a Pokemon tagged `cobblemon:battle_hooks` begins | `refuse`, `claim`, `appeared`, `foe`, `rules`, `say` | Raid Dens (only its raiders battle a boss, whose HP is the raid's pool) |
| `battle.gimmicks` | the move screen opens for the player's Pokemon, once a turn for each | the buttons it offers (below) | Mega Showdown |
| `battle.turn_start` | before the choices are asked, once a turn, in a battle the add-on claimed | `hp`, `status`, `stages`, `boost`, `field`, `hold`, `end`, `say` | Raid Dens (the shared pool and the boss's shared state) |
| `battle.before_moves` | the choices made, before anyone moves | `form` (a Pokemon's form, with its stats, types and ability), `state`, `move`, `say` | Mega Showdown (Mega Evolution, Terastallization, Dynamax, Ultra Burst, Z-Moves) |
| `battle.after_move` | after each move in a single battle the add-on claimed | `hp`, `status`, `stages`, `boost`, `field`, `say`, `end` | Raid Dens (support moves, the shared HP pool) |
| `battle.switch_in` | a Pokemon comes in, after what it kept for the battle is back | `form`, `state`, `say` (`hp` planned) | Mega Showdown (Terapagos' Tera Shift) |
| `battle.faint` | a Pokemon faints, in a battle the add-on claimed | `hold`, `end` (the add-on settles the battle), `say` | Raid Dens (the raid won for every raider) |
| `battle.turn_end` | after the turn's end effects | `hp`, `status`, `form`, `say`, `end` | none yet (Dynamax's three turns and G-Max effects are the core's) |

`end` carries `text` and `winner` (`player`, `trainer` or `none`). The gimmicks' effects inside a move (Tera's STAB and
60 power floor, Max and Z-Moves in place of a move, Tera Shell's resistance) cannot wait on another pack in the middle of
the damage formula, so they are the core's own mechanics (`scripts/gimmicks.js`), keyed by `state` an add-on sets on a
Pokemon (its Tera Type, its Dynamax) and by its ability and form (Tera Shell, Embody Aspect, Ivy Cudgel, Tera Starstorm,
Teraform Zero).

What the built hooks are shown and may answer:

- Every hook is shown `battle` (its id, as in `battle.started`), `turn`, `format` and `player`; `battle.gimmicks` and
  `battle.switch_in` also `side` (`player` or `opponent`), `pokemon` (the Pokemon, as an actor sees one out: `entity`,
  `key`, `species`, `form`, `types`, `ability`, `heldItem`, `hp`, `moves` and the rest) and `used` (the gimmicks its side
  picked so far in the battle). `battle.before_moves` is shown `picks`: each Pokemon about to move, as above, with the
  `gimmick` its trainer picked (or null) and its `move`'s id.
- `battle.gimmicks` answers an object of the buttons the move screen draws: `mega`, `ultra` and `terastal` as `true`,
  `zmove` as `{ moves: { <move id>: <Z-Move id> }, signature }` (with Z-Power on, each move shows the Z-Move it becomes,
  and one with none cannot be picked; `signature` keeps a signature Z-Move's own power) and `max` as `{ gmax, gmaxMove }`
  (with Dynamax on, the moves show as Max Moves, those of the Pokemon's type as `gmaxMove`). Several add-ons' answers are
  merged, the first to offer a button keeping it. Nothing is offered in a battle between players, Dynamax not beside Mega
  Evolution, and in a double battle a gimmick another Pokemon of the side picked this turn is not offered again.
- The effects, each naming its Pokemon by entity id in `pokemon`:
  - `{ say: "text" }`: a line in the battle.
  - `{ form: { pokemon, form, ability, keep, text } }`: the form (a look's aspect, as `pokemon.get` names it; null for its
    own) for the battle; `ability: true` gives it that form's ability, which then starts as on entering; `keep: true`
    brings the form back each time it comes in; `text` is said.
  - `{ state: { pokemon, tera, keep } }`: Terastallized into that Tera Type (`stellar` too); `keep` as above.
  - `{ state: { pokemon, dynamax: { level, gmax, gmaxMove } } }`: Dynamaxed at that Dynamax Level for three turns (a
    `gmax` one's moves of its type become `gmaxMove`); the form a Gigantamax takes is a `form` effect before it.
  - `{ move: { pokemon, move, signature } }` (`battle.before_moves` only): the move it uses this turn becomes that one,
    built as a Z-Move from it.
- `battle.starting` is asked only for a wild Pokemon tagged `cobblemon:battle_hooks`, so no other battle waits on it.
  It is shown `battle` (the id the battle will have), `player`, `kind` (`wild`) and `foe` (`entity`, `species`, `form`,
  `formName`, `level`), and may answer:
  - `{ refuse: "text" }`: the battle does not begin, and the text shows over the player's hotbar;
  - `{ claim: true }`: the add-on gets `battle.turn_start`, `battle.after_move` and `battle.faint` for this battle, and may
    send it `battle.apply`;
  - `{ appeared: "text" }`: said in place of "A wild ... appeared!";
  - `{ foe: { maxHp, hp, ability, removeMoves } }`: the foe's HP for this battle (a raid's pool), its ability (null:
    none) and moves it may not use;
  - `{ rules: { noSwitch, fleeAtOnce } }`: `noSwitch` takes Switch away, and a faint of the player's Pokemon ends their
    battle; `fleeAtOnce` (a line) makes Run end the battle at once, with that line, instead of the 32 blocks a wild battle
    asks.
- `battle.turn_start`, `battle.after_move` and `battle.faint` go only to the add-ons that claimed the battle.
  `battle.turn_start` is shown `battle`, `turn` (the one about to start), `format`, `player`, `sides` (`player` and
  `opponent`: each a list of the Pokemon out, as an actor sees them) and `field` (`weather` and `terrain`, each
  `{ kind, turns }` or null); it is asked once a turn, and the turn waits for it. `battle.after_move` is shown what
  `battle.switch_in` is (the user as `pokemon`), `target` and `move`; it does not hold the battle. `battle.faint` is
  shown the fainted Pokemon as `battle.switch_in` shows one; it holds the faint until it is answered.
- The effects these answer, each naming its Pokemon by entity id in `pokemon` or by its side (`"player"` or
  `"opponent"`: every Pokemon of that side still standing):
  - `{ hp: { pokemon, hp, change, heal, maxHp } }`: its HP set (`hp`), moved by an amount (`change`) or by a share of its
    most (`heal`: 0.5 is half), and its most HP for the battle (`maxHp`);
  - `{ status: { pokemon, status } }`: `par`, `brn`, `frz`, `slp`, `psn` or `tox`; null cures it;
  - `{ stages: { pokemon, stages } }` and `{ boost: { pokemon, boosts } }`: its stat stages (`atk`, `def`, `spa`, `spd`,
    `spe`, `accuracy`, `evasion`) set, or raised and lowered, each kept between -6 and 6;
  - `{ field: { weather, terrain } }`: each `{ kind, turns }` or null, set quietly;
  - `{ hold: true }`: the battle waits for the add-on to end it (`battle.apply` with `end`);
  - `{ end: { text, winner } }`: the battle is over, with that line; `winner: "opponent"` counts it lost.
- Effects are applied in the order the add-ons connected. `battle.before_moves` holds the turn until every add-on has
  answered (or failed, or let a second pass); `battle.switch_in` does not hold the battle, and its effects come a moment
  after the Pokemon is out. An add-on that fails is passed over, with one warning a battle in the log.

## Planned for 2.0

- Screen slots: buttons an add-on adds to the PC (the pasture's and the Summary's one free slot, the interaction
  wheel and the battle screen's gimmick buttons are built).
- Spawn filters that depend on a player (CobbleCuisine's meals; Myths and Legends' items, party and legendary switch
  are `PLAYER_SPAWNS` and `cobblemon:no_legendary_spawns`).

## Loot slots

Bedrock lets one pack own a loot table, and an add-on's pack stands above Cobblemon's, so an add-on that put its items
into a chest by shipping the chest's table would drop every other pack's additions to it. Instead Cobblemon's table of
that chest carries one pool more, `{"rolls": 1, "entries": [{"type": "loot_table", "name":
"loot_tables/slots/<add-on>/<table>.json"}]}`, and Cobblemon's pack holds that slot empty (`{"pools": []}`); the
add-on's pack ships the same file with its pools. Without the add-on the slot rolls nothing. The slots are written by
`port.py`'s `loot_slot`, for the tables of Cobblemon and of vanilla the add-on adds to, and Cobblemon EX lays an
add-on's filled slot over the empty one. SimpleTMs is the first to use them, in 34 chests.

## The core's blocks and entities

An add-on cannot add states to a block or properties to an entity another pack defines. Cobblemon's pasture has
Cobblemon's own states only, so an add-on that puts something on a pasture shows it as an entity of its own, keeping
what it knows of each pasture in its own dynamic properties, keyed by the pasture's place. Mega Showdown's
Dynamax and Terastallization change how every Pokemon is drawn, so for 2.0 the core's Pokemon will carry their four
properties (`cobblemon:dynamax`, `cobblemon:tera`, `cobblemon:tera_rgb`, `cobblemon:tera_play`) and draw layers that
are empty until Mega Showdown's resource pack fills them.

Every species carries two component groups for the add-ons, which only an add-on's script turns on, with these entity
events: `cobblemon:api_follow` (and `cobblemon:api_unfollow`) makes a wild Pokemon follow the nearest wild Pokemon
tagged `cobblemon:api_leader` within 24 blocks, to 3 blocks off (Bedrock's follow behaviour cannot follow one entity
by its id), and `cobblemon:api_flee` (and `cobblemon:api_calm`) makes it run to random blocks 12 round. Being caught,
released or sent into a battle, which take a Pokemon's wild behaviours away, takes both away too. Alpha Project's herds
are the first to use them.

Every species also carries the scripted combat hook: the `cobblemon:scripted_combat` property (false), an environment
sensor that sends the entity event `cobblemon:scripted_combat` while the property is true and the Pokemon, wild, has
its species' panic or a retaliation in place, that event, which takes them away, and the `cobblemon:fof_fleeing` group
with `cobblemon:fof_flee` and `cobblemon:fof_calm`. Without an add-on the species' own behaviour is Cobblemon's: one
that `willFlee` runs from what hurt it, one that `willDefendSelf` hits back, an alpha hits back. Fight or Flight sets
the property on each wild Pokemon it sees.

## Built so far

The core answers `core.info`, `item.name`, `species.get`, `move.get`, `pokemon.get`, `pokemon.matches`, `pokemon.edit`
(the moves, benched moves, Tera Type, Dynamax Level, Gigantamax Factor, form, held item, trade lock, ability, IVs,
shiny, marks and active mark so far; any other
field is refused as `bad_args`), `party.get` and every `rule.` request, applies `rule.item_lore` and `rule.spawn_exclusion` (Repel, the first add-on out of the core's packs,
uses both), enforces the reservation tag, and sends `pokemon.captured`, `pokemon.spawned` (natural spawns, with the
bucket and spawn the core draws for them, fossils revived, Pokemon fished up and drawn by a snack), `pokemon.fainted`, `pokemon.despawned`, `pokemon.hatched` (in Cobblemon EX), `pokemon.reservation_refused`, `battle.started`
and `battle.ended`, and answers for a Pokemon just gone from the world a while. Tim Core, the second add-on out, answers
`match`, `reserve` and `bucket`. The battle extension's actors are built: `battle.start` (a trainer's team, or a wild
Pokemon), `type.chart`, and the core's `battle.choose` and `battle.next` to an actor, with StrongBattleAI in its place
when it gives no usable answer; the turn hooks are not built yet. The core caps experience at the
`cobblemon_api.level_cap` score and ends a trainer battle when its trainer entity dies. Radical Cobblemon Trainers, the
third add-on out, is the first actor: it starts its trainers' battles with `battle.start`, chooses their side with
RCT's own battle AI over the views, keeps the level cap score, and speaks on the `cbm:dialogue` screen. Counter, the
fourth, records from `pokemon.captured`, `pokemon.fainted` and `pokemon.spawned` by each Pokemon's `formName`; inside
Cobblemon EX the core records into it in place instead, so Unchained's boosters read each record just after it is made. Badges, the fifth, is items only and CobbleFurnies, the sixth, blocks and their scripts; neither uses the API.
Spawn Notification, the seventh, tells of a wild Pokemon from its own spawn and death listeners and from
`pokemon.spawned`, `pokemon.captured`, `pokemon.fainted`, `pokemon.despawned` and `pokemon.hatched`, asking `pokemon.get`
and `species.get` of the core, and Tim Core's `match` (every matcher its situations name, in one request) and `bucket`.
CobbleDollars, the eighth, pays from `battle.ended` (with `capturedLevel`), registers `rule.shop` for the Poke Mart clerk
and answers `shop.open` (the core routes the clerk's clicks to it), and answers `earn` for the others.
Radical Gyms, the ninth, fills its buildings' cases with the core's `display_case.set`, calls RCT's trainers out with
`trainer.spawn`, tells RCT where they stand with `trainer.sites` for the Trainer Card, and answers RCT's `gym.scan`.
SimpleTMs, the tenth, reads its moves with `move.get`, its Pokemon with `party.get`, `pokemon.get` and `species.get`,
and teaches with `pokemon.edit`; it registers `rule.item_lore` for its items and `rule.item_use` for those used on a
Pokemon (the cases while sneaking too), answers `item.use`, drops TMs and TRs from `pokemon.fainted`, and fills its
slots of the chests (see [Loot slots](#loot-slots)).
Mega Showdown, the eleventh, is the first cut from a run of `port.py` (`tools/split/cut_addon.py`): it lays its species,
looks, moves and items into the core with `content.register` and answers the turn hooks `battle.gimmicks`,
`battle.before_moves` and `battle.switch_in` for Mega Evolution, Z-Moves, Dynamax, Terastallization and Ultra Burst. It
registers `rule.held_locked`, `rule.item_use`, `rule.wheel`, `rule.battle_items` and `rule.crops`, answers `item.use` and
`wheel.use`, changes Pokemon out of battle with `pokemon.edit`'s form, held item and trade lock, `pokemon.data`,
`party.take`, `party.give` and `pokemon.spawn`, listens for `pokemon.held_item_changed`, `party.healed`,
`pokemon.loot_dropped` and `pokemon.spawned`, and draws its Pedestal's item with `display.icon`.
Unchained, the twelfth, boosts from `pokemon.spawned` (the core now tells of a habitat's spawn too, with the player it
came about), `pokemon.captured` and `pokemon.hatched`, which give a Pokemon sent to the PC by its `box` and `slot`; it
reads `pokemon.get` and `species.get`, Counter's `scores` and Tim Core's `match`, and changes the Pokemon with
`pokemon.edit`'s ability, IVs and shiny (on a wild Pokemon, a party member or one in a PC box), then Counter's
`break_streak` and Tim Core's `reserve`.
RCT Badges, the thirteenth, listens for `battle.ended` and, for a battle RCT ran (`trainer.actor` `rctmod`), asks RCT
for the player's `defeats`, then gives a leader's badge itself (an item of the Cobblemon Pokemon Badges add-on).
Capture XP, the fourteenth, pays a catch from `pokemon.captured` (whose `level` and `by` are new for it), reading the
party with `party.get` and `pokemon.get` and paying each one with `pokemon.experience`, now built; it follows
`battle.started` and `battle.ended` to know who is in a battle.
Pokerus, the fifteenth, registers its two marks (`MARKS`, whose pictures its resource pack holds under codes of its
own) and its EV boost (`EV_BOOSTS`, which the core applies to every EV gained) with `content.register`, again when its
settings change. After a wild battle's `battle.ended` (whose `wiped` now names the player's side too) it reads the party
with `party.get`, `pokemon.get` (now with `activeMark`) and `species.get`, keeps each one's strain with `pokemon.data`,
and gives and takes the marks with `pokemon.edit`'s new `marks` and `activeMark`.
PlayerXP, the sixteenth, pays the player from `pokemon.captured`'s `level` and from `battle.ended`'s `winners` and
`defeated`, which now name a battle between players' sides (`player`, `opponent`) instead of carrying its battle objects,
which could not be sent to another pack.
SafePastures, the seventeenth, tags a pastured Pokemon `cobblemon:pasture_safe` on the entity event `cobblemon:pasture`,
which the damage sensor on every species now honours. An owned Pokemon that loads untagged is tagged when `pokemon.get`
says it is `pastured`: the script API cannot see `minecraft:home`, and the core's dynamic properties are its own.
Catch Rate Display, the eighteenth, asks `catch.chance` (new for it) for the odds on its player's wild battle foe, or on
the Pokemon it finds the player looking at, and draws them with the HUD's `cbm:catch` title.
Size Variations, the nineteenth, resizes a Pokemon on `pokemon.spawned`, `pokemon.starter_chosen` (new for it) and
`pokemon.hatched` with `pokemon.edit`'s `size` (and reads it in `pokemon.get`, both new for it), registers `rule.size_limits`
and `rule.size_labels` (new) for the shoulder and ride refusals and the Summary's category, and takes its essences' use
on a Pokemon through `rule.item_use`.
Research Tasks, the twentieth, counts its tasks from `pokemon.captured`, `pokemon.evolved` and `pokemon.leveled_up` (both
now sent), `pokemon.fainted`'s `knockedOutBy` and `types` and `pokemon.spawned`'s `bait` (all three new), scans
`party.get`'s `friendship` and `rental` (new) every half second, reads the Pokemon a player rides itself, and lists the
book's species with `species.list` (new). Its records are its own: a world that ran Research Tasks inside Cobblemon 1.x
starts it over.
PokeNav, the twenty-first, asks `spawn.nearby`, `spawn.fishing` and `spawn.ids` (all new) what may spawn and bite,
`pokedex.get` (new) what a player has registered, and `species.list` (now with types, labels and EV yields) for its
names, icons and PokeFinder filters; its Finder reads the wild Pokemon with `pokemon.get` (now rolling a wild one's ability
and giving `abilityName` and `hiddenAbility`), `species.get` (now with the learnset, egg moves and evolution moves) and
`move.get`, and its radar's properties filter with `pokemon.matches`. Its catalogue fills from `pokemon.spawned`, which
now also tells of the Pokemon Cobblemon's own spawner draws about a player (a special spawn, a Myths and Legends
encounter) with that player, and `battle.started`. The catalogue and each Pokemon's spawn are kept in its own dynamic
properties, so a world that ran PokeNav inside Cobblemon 1.x starts its catalogue over.
Legendary Encounters, the twenty-second, is spawn rules and data: its legendaries' rules sit in its own behavior pack,
weighed against Cobblemon's pools when the port writes them, and on load it hands each one's level range and conditions
to `spawn.natural` (new). A species without natural spawns of its own keeps four empty `cobblemon:spawn_mult_<n>` events
in Cobblemon's pack for that.
Pasture Loot, the twenty-third, follows the Pokemon Cobblemon's `cobblemon:pasture` event names (and those `pokemon.get`
says are pastured as they load), reads each one's friendship, fainting and `pasture` (new) from `pokemon.get` when its roll
comes up, and has `pokemon.drops` (new) roll the table.
Cobbreeding, the twenty-fourth, was removed from the project in December 2026. The requests and events it brought
stay in the core for any add-on: `pasture.list`, `pokemon.moves`, `pasture.use`, `pasture.buttons` and `pasture.button`,
`summary.buttons` and `summary.button`, `pasture.broken`, `party.give`'s `hatched`, `sheared` and `regionBias`, and
`party.get`'s `ability`.
Alpha Project, the twenty-fifth, spawns its alphas and herds with `pokemon.spawn` (whose `alpha` property makes one of
Cobblemon's alphas), then gives the alpha its best IVs, a tutor move and now and then a hidden ability with
`pokemon.edit`, read from `pokemon.get` and `species.get`. It tags them `cobblemon:keep_level`, `cobblemon:own_despawn`
and `cobblemon:api_leader` (both new) and starts each herd member following with `cobblemon:api_follow` (new, on every
species), runs a herd while `pokemon.get`'s `inBattle` says its alpha battles, takes them away with `pokemon.despawn`
(new), and with retainAlphaStatus off makes a caught alpha one no more with `pokemon.edit`'s `alpha` (new). The Alpha
Spawner block keeps its id, `cobblemon:alpha_spawner`, so the dens already generated still turn into alphas. Its
settings are its own pack's: a world that changed them inside Cobblemon 1.x is back at the defaults, and its alphas'
herds spawned before stop following them.
TMCraft, the twenty-sixth, reads the party with `party.get`, each Pokemon with `pokemon.get` and `pokemon.moves` (what
it knows and can relearn) and its species' name with `species.get`, the moves with `move.get`, and teaches with
`pokemon.edit`; it registers `rule.item_lore` for its items and `rule.item_use` for its move items and Move Recorders
used on a Pokemon, and hears `battle.started` and `battle.ended`. Its Move Tutor and Pokemon Breeder professions are on
its own villager_v2, which is Cobblemon's (the farmer gathering berries and seeds) with the two professions added, so its
pack must sit above Cobblemon's in a world's pack list; below it, villagers never take its tables. Its
`consumeMoveItemOnUse` game rule is its own setting now (`/scriptevent tmcraft:tmcraft_config`), back at its default in
a world that changed it. The mod's recipes that turn its items into SimpleTMs' are left out: a pack cannot load a recipe
only when another pack is there.

CobbleCuisine, the twenty-seventh, hands the campfire pot its recipes, seasonings and seasoning filters with
`content.register` (now taking `POT_SHAPELESS`, `SEASONINGS` and `SEASONING_FILTERS`), with `POT_PROCESSORS` for its meal
processor's seasonings and `COMPOSTABLES` for its crops (both new). The pot lists a meal's seasonings by name and keeps
lore lines it does not know through its slots (new); the add-on adds the meal's powers under them when the meal comes
into a player's inventory, reading the names back with `item.name`. Its meals' catch and EXP powers are `rule.boosts`
(new), sent again whenever a player's meals change. A treat used on a Pokemon comes as `item.use` (`rule.item_use`);
in the air the add-on lists the party with `party.get` and `pokemon.get`, and feeds through `pokemon.get`'s new `hp`,
`maxHp`, `fullness` and `pp`, `pokemon.edit`'s new `friendship`, `evs`, `nature`, `hp`, `feed`, `pp` and `ppUps`, and
`pokemon.experience`'s new `levels`, with `species.get` for egg moves and `move.get` for the moves' base PP. On
`pokemon.spawned` (now telling of each herd member, with the herd) it takes a natural spawn or a whole herd back with
`pokemon.despawn` at its share of a nearby player's meal, and boosts the ones kept with `pokemon.edit` (IVs, Tera Type,
nature, size, shininess, alpha, hidden ability), reading every species from `species.list` (now with `eggGroups`). Its
bean crop grows by `rule.crops` (now with `boneMeal`). The Mixer is the add-on's own block, screen and state, its
results seasoned by `pot.season`, its slots filled by `pot.seasonings` and drawn with `item.icons` (all three new); its
screen joins Cobblemon's forms through its resource pack's `ui/server_form.json`, which inserts it into
`cobblemon_forms` by `modifications`. Its meals and settings are its own pack's properties now, so a world's active meals
and changed settings start again, and so do the contents of its Mixers.

Cobbleloots, the twenty-eighth, spawns, opens and edits its Loot Balls in its own pack. A Poke Rod reeled in with a bite
now sends `fishing.reeled` (new to the core, though listed before), on which the add-on may bring a ball up by the bobber.
Its items' tooltips are `rule.item_lore`. The item rising out of an opened ball is the Display Case's holder, its icon
from `display.icon`, tagged `cobblemon:display_kept` and made smaller by the holder's new `cobblemon:small` event. Its
command, its marker block's component and its settings event (`<namespace>:cobbleloots_config`) are its own. Its
settings, its world resets and each ball's data are its own pack's properties now, so a world's changed settings and
resets start again, and a ball already in a world keeps its look and any item put in it but forgets its kind, uses and
openers: one holding no item says it has no loot.

Trainer Battle, the twenty-ninth, keeps its trainers, mannequins, tickets, VS Seekers, rental Pokemon, advancements and
commands in its own pack, and its AI as the actor of the battles it starts: `battle.choose` and `battle.next` answer
with the mod's Generation 5 or random AI from the view the core gives, where the core used to ask its script directly.
Its battles go through `battle.start`, with no `entity` for the ones its commands start and with `party` for its flat
and rental battles, which the core swaps in and back; `battle.ended` settles them, and the new `battle.end` ends one the
player fled or whose trainer died. A trainer's hit sets a status with `pokemon.edit`'s new `status`; its advancements are
`hud.toast`'s; its VS Seekers' tooltips are `rule.item_lore`. Its commands and settings event
(`<namespace>:trainerbattle_config`) are its own. Its settings, each player's battle history and advancements, and each
trainer's preset are its own pack's properties now, so they start again: a trainer or mannequin already in a world keeps
its skin but battles with a new random preset when next used.

Raid Dens, the thirtieth, keeps its crystals, the raids in the reserved arena, its bosses, rewards, pouches, Cheers,
shards, adventures and commands in its own pack, and it is the first add-on on the turn hooks. Its boss is made with
`pokemon.spawn` (the species, moves and TM moves read with `species.get`'s new `tmMoves` and `move.get`) and tagged
`cobblemon:battle_hooks`, `cobblemon:no_catch`, `cobblemon:own_despawn` and `cobblemon:keep_level`; each raider's battle
against it is put to its `battle.starting`, which claims the battle and gives the boss the raid's pool as its HP, and
`battle.turn_start`, `battle.after_move` and `battle.faint` keep the pool, the boss's shared stages, status, weather and
terrain, the support moves and the win, carried to the other raiders' battles by `battle.apply`; `battle.ended` takes a
raider's life. An adventure's recover node is `party.heal`, a pouch's TM of its type comes from `tm.list`, the reward
Pokemon is `party.give` (with `pokemon.edit` for the Mightiest Mark), the boss's currency is CobbleDollars' `earn`, and
`rule.spawn_exclusion` keeps the spawner out of the arena. The core's ball now drops off any Pokemon tagged
`cobblemon:no_catch`, as this reference always said it did. Its command is `/<namespace>:crd` and its test event
`<namespace>:raid`. Each crystal's record (its boss, clears and wishes), the arena's regions, a raider's way home, and
a Raid Shard's charge and a Raid Pouch's contents are its own pack's properties now, so they start again: a crystal
already in a world rolls a new boss on its next tick, an old shard has no charge and an old pouch opens as a tier one pouch.

Fight or Flight, the thirty-first, decides each wild Pokemon's fight or flight and fights for Pokemon outside battle
from its own pack. It keeps a view of each Pokemon near a player from `pokemon.get_many` (with `pokemon.get`'s new
`stats`, `types`, `staying` and `evolutionReady`), the species from `species.list` (now with their sizes, base
experience, cry and base stats), the moves from `move.get` and the type chart from `type.chart`. It registers
`rule.combat`, so the core leaves its own strike and defence out: the add-on picks a trainer's Pokemon's foes itself, and
is sent `pokemon.engage` for the foes the core picks in a pasture. A failed capture reaches it as `pokemon.broke_free`;
an angry Pokemon carries `cobblemon:no_catch` while it would refuse a ball; each wild Pokemon it sees gets
`cobblemon:scripted_combat`, which takes the species' own panic and retaliation away. A kill's experience and EVs are
`pokemon.experience`, a move used counts toward evolutions with `pokemon.used_move`, Emergency Exit is
`pokemon.recall`, the Poke Staff's hold is `pokemon.edit`'s `staying` and its target is `party.get`'s `selected`, and
the forced battles (off by default) are `battle.start`'s `lead` and `opponent`. The Oran Lucky Egg is a held item by
`content.register`. Its settings event is `fightorflight:config` and its test event `fightorflight:fof`, both
`cobblemon:` before. Its settings, a Pokemon's chosen move and a Poke Staff order are its own pack's properties now, so
they start again. Its health curve (each species' entity health over its HP stat) is written into the species' entity
files, which only Cobblemon EX can do: with the separate packs a Pokemon keeps Cobblemon's own health. The same change
gave Cobblemon itself back the wild Pokemon's own panic and retaliation, which the single pack had swapped for Fight or
Flight's in every install.

Myths and Legends, the thirty-second, keeps its spawns, items, form changes and `/mal` in its own pack. Its spawns are
the core's `PLAYER_SPAWNS` (new in `content.register`): the core's spawner checks the items, party and weather each one
needs against the player it spawns about and draws them with its own, and the add-on takes their items on
`pokemon.spawned`. A key item used in the air is `spawn.force` (new), its cooldown the add-on's own. `/mal legendary`
sets the tag `cobblemon:no_legendary_spawns`, which the core's spawner honours, natural spawns included. Its broadcast
listens to `pokemon.spawned` and asks `pokemon.get` for the level and shininess. A held item's form is
`pokemon.held_item_changed` and `pokemon.edit` (`form`, `tradeable`); Change Form and Fuse are `rule.wheel` options with
the new `hand`, used through `wheel.use`; a fusion takes its partner with `party.take`, keeps it in `pokemon.data` and
gives it back with `party.give`. Mega Showdown, when it is there too, treats the mod's three Ogerpon masks as its own and
the add-on leaves those to it. Its command is `/mythsandlegends:mal` on its own (`/cobblemon:mal` in Cobblemon EX) and
its settings event `mythsandlegends:config` (`cobblemon:mal_config` before). Its settings and the item cooldowns start
again in the separate packs; a Zygarde Cube's charge is read back from its lore.

MissingMons, the thirty-third, is content alone: its 26 species, its models of thirteen of Cobblemon's (Alolan Marowak,
Klefki, Rockruff, Lycanroc, Minior, Applin and its four evolutions, Duraludon, Archaludon and Ogerpon) and its five cosmetics are
files of its own packs, which take the place of Cobblemon's where they share a path, and its species, Pokedex entries,
looks, spawn details, spawn weights, shoulder and bed riders, move clips and Klefki's keys reach the core through
`content.register` (`content.js`, cut from a traced run), which now takes the spawn lists, `SPAWN_MULTIPLIERS`,
`FISH_EGG_GROUPS`, `LAYER_FEATURES`, `SHOULDER` and `BED_SLEEPERS`, takes out an entry given as `null` (the move clips
Cobblemon's models had and its own lack) and replaces a spawn detail by its `id`. The core then tells every add-on
`content.registered`. RCT's trainers and SimpleTMs' learnsets are written with its species in
(their data comes from a run with MissingMons on); RCT leaves out what the world lacks and looks again
on `content.registered`, so a trainer brings its Magearna only when MissingMons is installed. Bedrock merges an add-on's
client entity with the core's of the same name, locators and all, so a model the core lists and the add-on does
not (Alolan Marowak's old one, Lycanroc Midday) ships in the add-on without locators, and the add-on's own models
place a shared locator where the core's copy does (`cut_addon.py`; `addon_entity_merge.mjs` checks every add-on).

Pasture Breeding, the thirty-fourth, is this repository's own, written from how Cobbreeding plays and none of its code
(docs/pasture_breeding.md). It uses only what the core already had: `pasture.list` and `pokemon.get_many` for the
Pokemon in each pasture, `species.get` for their egg groups, abilities and egg moves, `pokemon.edit`'s
`benchedMoves` for a Mirror Herb, `party.get`'s `ability` for Flame Body, `party.give` with `hatched` for the hatch,
and the pasture hooks (`pasture.use`, `pasture.buttons`, `pasture.button`, `pasture.broken`) for its nest and its switch.

The rest of this reference is built as the add-ons that need it move onto the API, in the order of the split plan.
