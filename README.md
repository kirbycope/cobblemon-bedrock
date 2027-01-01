![Cobblemon](/cobblemon-bedrock.png)

# cobblemon-bedrock

[Cobblemon](https://gitlab.com/cable-mc/cobblemon), the open-source Pokémon mod for Minecraft Java Edition, ported to
Minecraft Bedrock Edition, bringing the most popular Java mods and datapacks with it (in the EX version).

Since 2.0.0, it comes as Cobblemon on its own or as Cobblemon EX, and each add-on is a download of its own in the same
release:

| Download | What it is |
| --- | --- |
| [cobblemon-bedrock.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-bedrock.mcaddon) | Cobblemon on its own: Pokemon in the world, battles, Poke Balls, the party and the PC, the Pokedex, evolution, pastures, berries, apricorns and fossils |
| [cobblemon-ex.mcaddon](https://github.com/kirbycope/cobblemon-bedrock/releases/latest/download/cobblemon-ex.mcaddon) | Cobblemon EX: Cobblemon with every add-on in one pack pair. It is what the 1.x releases were, and it keeps their pack IDs, so a world made before 2.0.0 opens in EX with its party, PC, money, and progress |

## Installing

1. Download Cobblemon (plus any addons you want), or Cobblemon EX, from the latest release
1. Double-click each file. Minecraft imports its behavior pack and its resource pack.

A world made before 2.0.0 needs Cobblemon EX: Cobblemon on its own has new pack IDs and sees none of the old world's
Pokémon data. Cobblemon EX is used on its own. Do not add Cobblemon or any separate add-on to an EX world, since EX
already holds them and the two copies conflict. An EX world lists Cobblemon EX under both Behavior Packs and Resource
Packs; Pokémon without textures mean the resource pack is not active in that world.

No experiments are needed. The scripts use the stable `@minecraft/server` 2.6.0 and `@minecraft/server-ui` 2.0.0.
Every pack's description ends with its version ("Cobblemon for Bedrock 2.0.0"), so an older copy can be told apart in
the import and pack lists; delete old copies under Settings, Storage before importing an update. The battle music is
not in any download (it is the game's own tracks), so battles are silent unless you build the packs yourself.

## Languages

The names of Pokemon, items, blocks and the rest follow the game's language setting in 22 languages besides English:
Korean, Japanese, Chinese (Simplified and Traditional), Portuguese (Brazil and Portugal), Spanish (Spain and Mexico),
French (France and Canada), German, Italian, Russian, Ukrainian, Polish, Dutch, Czech, Hungarian, Swedish, Turkish,
Greek and British English. The words are Java Cobblemon's own: [tools/translate_texts.py](tools/translate_texts.py)
writes a `.lang` file for each language beside every resource pack's `en_US.lang`, taking each English text's
translation from the Java mods' lang files (Mexican Spanish borrows Spain's where its own file has a gap, and so on).
A name the port builds from parts, such as "Spawn Pikachu" or "Poke Ball (Pikachu)", is built again from the translated
parts, and text the port borrows from vanilla Bedrock takes vanilla's translation. The port's own few words, which no
Java mod has, are in [src/lang/port_text.json](src/lang/port_text.json). Anything none of these cover stays in English.
Messages the scripts send are being moved over too. A message, action bar line or plain form (the battle's Forfeit
question, the PC's Release question, the search boxes) is written in the scripts as
`tr("cobblemon.challenge.accept.sender", "%1$s accepted the challenge!", name)` from
[src/scripts/text.js](src/scripts/text.js), which sends the player a key their own client translates. port.py reads each
`tr()` or `keyed()` call's key and English into the pack's `en_US.lang`, so every key is written out in full rather than
built from parts. A key may also be a template of string constants (PokeNav's `` `${G}spawn_data.bucket` ``) and the
English a constant object's string (`TEXT.nav`, or Mega Showdown's `DYNAMAX_TEXT.gmax_possible` from the data file port.py
writes); v2.0.18 and earlier left those 56 keys out of the PokeNav, Fight or Flight, Raid Dens and Mega Showdown
languages, so players saw the raw key. A key built from a variable (`` `moon.cobblenav.${name}` ``, Raid Dens' raid
types and cheers, PokeNav's spawn buckets and page titles) cannot be listed, so an add-on gets every Java key of that
family instead: the literal text before the variable, when it has two dots or more and is not an item, entity or core
`cobblemon.` key (`script_families`). A Java Cobblemon key takes Java's translations, and a key of the port's own (`cbm.*`) takes its words
from `src/lang/port_text.json`. Where one of Java's thinner lang files only repeats the English (Swedish, Dutch,
Hungarian, Czech, Turkish and Greek have many such gaps), the port's own entry in `port_text.json` fills it. Pokemon,
move, ability, nature, type and stat names in a message go out as Java's own keys, so they read in the player's language
too. That now covers the battle log and challenges, the chat messages (items and medicine, TMs, trades, fishing,
fossils, the healing machine, the PC and pasture, capture refusals, spectating), the plain forms (item and party
pickers, the Mart and the Nurse, the Habitat Block, bait, nicknames, the PC's Release question), the riding hints, the
toasts, the party HUD's names, and the Summary and PC screens. The HUD and these screens pack their text into
fixed-width fields, so a name or title goes there as its bare lang key (padded with backticks the screen takes off),
which the client's label shows translated, and a toast's description goes last as a translated message. The screens'
fixed words (Nature, Ability, Power, Exp. Points, Wallpaper, Recall All and the rest) are Java Cobblemon's own keys,
and a PC box's default name is a key per box (`cbm.pc.box.1` to `cbm.pc.box.40`) built from Java's "Box %1$s".
A label can't be both a key and bold, so the bold words (the Stats page's tabs, the Ride labels, the Other page's bar
names) and the Stats hexagon's tinted labels are keys of the port's own (`cbm.bold.*`, `cbm.hex.*`) whose text keeps
its colour code in front of Java's word. A mark's title ("%1$s the Alpha") puts the name in a different place in each
language, so it shows as three labels, the text before the name, the name and the text after it, each a key split
from that language's own title. The pasture list sends each row's name last, as a translated message. The Starter
and Pokedex screens do the same: names, categories, regions, filters, stat names and the move list go as keys, and a
species' Pokedex text (or its abilities) goes last as a translated message. An entry met only as a female or a shiny
keeps its species' translated name. The battle screens work the same way: each Pokemon's name on its tile, the switch
and target tiles and each move tile carry the species' or move's key in a field 40 wide (the longest key), the menu's
tiles are Java's keys (`cobblemon.battle.ui.fight` and the rest) and the log was already translated line by line. A
marked Pokemon's title in a battle line ("Go! Bulbasaur the Alpha!") uses the same split keys as the Summary, and the
flee hint is Java's `cobblemon.battle.run_prompt`. A nickname stays as typed, and so does the name and level label
over a Pokemon, since an entity's name tag is shown as written. The Pokedex's weight, height and seat count are split
keys like a mark's title (the text before and after the number, from Java's `cobblemon.ui.pokedex.weight` and the
others), its ride style line is Java's `cobblemon.ui.ride_style.*` keys, and its drop list names each item by its key
in Java's own amount and chance formats. An item's tooltip is one lore line, a key of the port's own (`cbm.tip.<item>`)
whose text in each language is Java's tooltip lines wrapped to the tooltip's width; a TM's lore names its move by key,
and the Poke Rod's bait line and the party item's hints are keys too (a party item from an older version gets the
keyed hints the next time its player spawns). The add-on packs' scripts use the same `tr()`
and `keyed()` calls, through a copy of `text.js` that port.py puts in each add-on that imports it: PokeNav, Research
Tasks, Raid Dens, Mega Showdown, SimpleTMs, TM Craft, Fight or Flight, CobbleDollars, CobbleCuisine, Radical Trainers'
Trainer Card and Trainer Association, Repel, Pokerus, Catch Rate Display, pasture breeding, Radical Gyms, the badges,
Size Variations, the Trainer's Bag, CobbleHats, CobbleLoots and CobbleFurnies, each on its Java mod's own keys where it
has them. Still in English: regional form names (Alolan Vulpix, also on the battle tiles), the spectator's Leave button, Radical Trainers'
dialogue and trainer names, research task titles, the Aprijuice and seasoned bait lore, the add-ons' admin screens and
command output.

## Adding a new add-on

Packs on Bedrock cannot call each other's scripts, so the add-ons talk to Cobblemon through
[cobblemon-api](api/README.md): a single MIT file to copy into a behavior pack, which hears Cobblemon's events (a
catch, a spawn, a battle's end), asks it for what it knows (a species, a Pokemon, a party) and registers rules and
content with it. [api/REFERENCE.md](api/REFERENCE.md) lists every event, request and rule;
[api/PROTOCOL.md](api/PROTOCOL.md) is the wire format; [api/examples/hello-cobblemon](api/examples/hello-cobblemon) is
a working add-on to start from.

## Legendary Monuments

[Legendary Monuments](https://modrinth.com/mod/legendary-monuments) adds 36 places to find, most of them where a
Legendary Pokemon can be called, with two biomes and two dimensions of their own. It needs Mega Showdown, and the four
Nether shrines need MissingMons for their Pokemon.

| Place | Where | What calls the Pokemon |
| --- | --- | --- |
| Heatran Cave | the Nether | a Magma Stone on Heatran's pedestal |
| Lugia Temple | the floor of a deep ocean | the temple's keys open its locks; then a Vortex Stone on Lugia's pedestal |
| Dragonspiral Tower | plains and meadows | the Light Stone with a Fire Gem for Reshiram, the Dark Stone with an Electric Gem for Zekrom |
| Kyurem's Cave | snowy mountains and plains | the Truth Bottle and the Ideals Bottle that Reshiram and Zekrom leave |
| Crown Shrine | snowy plains | an Iceroot Carrot for Glastrier, a Shaderoot Carrot for Spectrier |
| Frost Carrot | snowy plains, slopes and taiga | grows the Iceroot Carrots |
| Liberty Island | a deep ocean | a Liberty Pass on Victini's lock |
| Amphitheater | desert | Pigstep, 5, Creator and Relic in the four jukeboxes, then the Disc of the First Song in the fifth |
| Outskirt Stand | desert | nothing; a diner to visit |
| Firescourge, Grasswither, Groundblight and Icerend Shrines | the Nether | eight stakes of the shrine's kind, pulled anywhere in the Nether |
| Lake Acuity, Lake Valor and Lake Verity | snowy taiga, dark forest and sunflower plains | a Proof of Conquest, won from the trial spawner on the lake's island, for Uxie, Azelf or Mesprit |
| Spear Pillar | mountains | the Red Chain on Dialga's or Palkia's pedestal |
| Snowpoint Temple | snowy plains | every light in a Regi's room; then the Titan Key for Regigigas |
| Southern Island | a deep ocean | a Latias Treat or a Latios Treat |
| Final Island | the sky, away from mountains | an Old Sea Map for Mew |
| Tree of Life | forests and birch forests | sixteen Aurora Essence Jars given to the X in its trunk, then a touch, for Xerneas |
| Throne Room of Knightly Heroes | plains | a Totem of Undying with the Hero Sword for Zacian or the Hero Shield for Zamazenta |
| Turnback Cave | deep underground | nothing; its vaults hold the Origin Ingots that mend the Red Chain and the Celestica Flute |
| Pagoda Village | the Dyna Plains | a Raikou, Entei or Suicune Treat on its pedestal, and a Rainbow Feather for Ho-Oh |
| Dojo Village | the Dyna Plains | six students and Grandmaster Mustard to battle; Mustard gives a Kubfu |
| Ilex Shrine | forests, about one in 150 of their chunks | a GS Ball for Celebi |
| Yveltal Cocoon | the Thalic Desert | sixteen Soul Jars |
| Thalic Pyramid, Camp and Well | the Thalic Desert | nothing; ruins to search |
| Hoopa Pyramid | the End's outer islands | a Temple Key and a Prison Bottle on Hoopa's pedestals |
| Eternatus Cocoon | the End's outer islands | five hundred Galar Particles |
| Distortion Portal and Distortion Nexus | the Distortion World | nothing; portals home |
| Giratina's Island | the Distortion World | a Griseous Orb on Giratina's pedestal |
| Hall of Origin | a dimension of its own | the Azure Flute leads there, and Arceus comes |

The Urns of Embers, Storms and Frost call Moltres, Zapdos and Articuno once 50 Pokemon of the urn's type have fainted
in battle near the player who carries it.

Some of what they ask for is made or found on the way:

- **Red Chain**: the claw, the fang and the plume that the three lake guardians leave. It comes back from Spear Pillar
  in fragments, and ten Origin Ingots mend it.
- **Golem keys**: a gem and golem ingots, smelted from the Ancient Rubble Ore found below layer 0. Each opens one Regi's
  room in Snowpoint Temple, and the five tablets the Regis leave make the Titan Key.
- **Snowpoint Temple's button floors**: on the upper one press the ten buttons that stand on tinted glass, on the lower
  one the seven with nothing under them. The way on opens when the last is found.
- **Latias and Latios Treats**: a Poketreat Box, which the Suitcase sells for 32 emeralds and 32 Relic Coins, with
  berries.
- **Old Sea Map**: the chests of jungle temples and Liberty Island, and the throne room's trials.
- **Hero Sword and Hero Shield**: at the end of the throne room's two halls.
- **Griseous Key**: the pots and chests of the Turnback Cave, whose vaults it opens.
- **Aurora Essence**: glows on the ground in forests; a Jar gathers it. The restless souls of the Thalic Desert fill Soul
  Jars the same way.
- **Raikou, Entei and Suicune Treats**: a Poketreat Box with berries. Each of the three leaves a feather, and the three
  feathers make the Rainbow Feather.
- **GS Ball**: a Netherite Scrap among four Yellow Apricorns.
- **Hoopa Pyramid**: the button at the top opens the way in, and three levers, one right answer to each of its questions,
  drop the reward.
- **Azure Flute**: the globes that Dialga, Palkia and Giratina leave, with the Celestica Flute. It is spent once Arceus is
  caught or beaten, or gone.
- **Footprints**: fifty of Terrakion's, Cobalion's or Virizion's call the one that left them, anywhere in the overworld.
  Each gives an ingredient of the Curry of Justice, which is cooked in a Campfire Pot and calls Keldeo.
- **Cosmic Dust**: fifty of the End's, gathered with a Cosmic Catalyst, become a Cosmog.

**The Dojo.** The students battle with four Pokemon and Mustard with six, two at a time, all raised to the level of your
strongest within each trainer's bounds. A student you have beaten rests a day. Mustard battles you only while you hold a
Scroll of Water or a Scroll of Darkness from one of the towers, and only until you win.

**The Distortion World** has a third of the usual gravity, and whoever falls out of it comes back in at the top. A
Distortion Portal made from Raw Origin leads there and home from anywhere.

The trial spawners wake for a player in Survival within five blocks, call one wave after another, give what they hold
after the last and rest half an hour. A Sanctuary Block guards the blocks around it until it is switched off.

A Bedrock add-on cannot place a building this wide during world generation, so a script does it: the first time a
player comes near one of the spots Java's own spacing gives for the world's seed, the building is raised there and the
ground is fitted to it. Old worlds get them too. A spot where someone lives (a bed, a chest, a furnace, a pasture) is
left alone, and the building moves a few chunks or stays away. The Dyna Plains and the Thalic Desert take the place of some
plains and desert, so in an old world they and what stands in them are in land nobody has been to yet. Operators have a command
(`/cobblemon:monument` in Cobblemon EX, whose commands all share one name):

```
/legendarymonuments:monument locate kyuremcave     # the nearest one, raised or not
/legendarymonuments:monument build kyuremcave      # one where you stand
```

Chipped's blocks, which the Java buildings use, are not free to copy, so the closest vanilla blocks stand in for them.

Left out: the village without a Legendary Pokemon (the mod's own files lack its middle), Calyrex and the Reawakening
Sanctum (operators only in Java), the village's shopkeepers, and what is only crafted and calls nothing (the pauldrons, the
whistles, the Arc Phone, the wood sets' doors, signs and gates).

## Add-on screens

An add-on draws a screen of its own the way Cobblemon's are drawn: an action form whose title starts `cbm:`, ending with
a header element that carries the title padded to 32 bytes, so the client builds only the screens on the header route.
The screen lives in a slot file the add-on's resource pack replaces: `ui/cobblemon_addon_screens.json` holds
CobbleDollars' shop, `ui/cobblemon_addon_screens_nav.json` holds PokeNav's Location screen,
`ui/cobblemon_addon_screens_card.json` holds Radical Cobblemon Trainers' Trainer Card, and
`ui/cobblemon_addon_screens_bag.json` holds the Trainer's Bag. Cobblemon ships all four empty,
so each add-on works alone or beside the others.

PokeNav's Location screen (`cbm:pokenav`, `create_pokenav_ui`) is drawn from the mod's own GUI textures at Java's places:
the PokeNav frame, the bucket selector with both arrows, Sort and Refresh, the biome with the day or night symbol, a
scrolling table of the spawns (six to a row, each Pokemon's portrait with its chance under it, black where it is still
unknown), the help button, the Apply Bucket Chance box and the in-game clock. Java draws each Pokemon's model; a form
cannot, so each cell shows the portrait Cobblemon's own screens use. Clicking a Pokemon opens its spawn page as before.

## Building

The plain release job fetches the Mega Showdown and MissingMons species sources before generating shared add-on
tables. A fresh checkout needs access to both downloads even when building Vanilla. This lets the same TMCraft and
Radical Cobblemon Trainers downloads support the additional species and forms when installed. The release workflow
checks the composed EX trainer teams and learnsets before publishing.

The EX archive groups animations, animation controllers and render controllers by format version after removing
unused animations. Files with duplicate definition names stay separate. The editable packs, individual downloads
and the Small and Full texture choices keep their existing layouts. The builder warns with fewer than 2,000 ZIP
entries to spare and stops before writing a 65,536th entry.

The downloads share identical trainer pictures, Pokémon portraits and interaction loot tables within each
pack. You can still use Cobblemon alone or install individual add-ons above it. Install matching versions of
the base and add-ons together so their portrait codes agree. EX remains an optional download that includes
the add-ons. Keep using EX by itself in an EX world.

The pack builder keeps the default portraits used by PokéNav, paths overridden by other packs, and base loot
tables named by add-on entities. It resolves party faces before sharing images so a form can keep its own face
even when it shares a full-body picture. The original files remain in the editable pack folders. Rebuild with
`python tools/build_addon.py --all` after generating all packs, including the species add-ons.

Generated Pokémon now share `loot_tables/entities/cobblemon_empty.json` in the base behavior pack. The battle
and wild fainting scripts still roll the species-specific drops. Rebuild the base and species add-ons together
and use matching versions. Wild type gems generated on deepslate and tuff now face up and start fully grown.
Explore newly generated cave chunks to see the change. Existing clusters keep their saved orientation, and
crystal cores still grow buds on other faces.

For local play, import the base `.mcaddon` and any matching optional add-ons, or import EX on its own.
Activate the behavior pack in the world's settings. The phone runs the spawn scripts and generates the terrain
itself. The dedicated server's `--server-chunks` option has no effect here. If the first session stutters after
import, save and quit, close Minecraft fully and reopen it before trying the world again. If EX still struggles,
try the base pack in a separate world and add only the optional packs you want. Keep an existing world's
packs enabled so its blocks, items and entities remain available.

Both the base and EX downloads share repeated biome and placement rules across their spawn entries.
Herd selection looks up the species that started the herd, then checks its form and whether it is an alpha.
Each spawn selection reads inventory and party contents at most once per player. Spawn searches reuse biome
checks and light readings at the same spot and read each height once while checking a column.
Nearby players share pose updates. Structure searches limit attempts even in unloaded
chunks, so a building can take another scan to appear. Party data stays in memory after a failed write until a retry
succeeds. A departing player's cached party is released after a successful save.

Natural habitat blocks in newly generated structures now keep their Java pool and radius as Bedrock block states.
The loaded block influences eligible wild encounters within its range after the population and exclusion checks.
A habitat replaces an encounter when it has a species for that spot, time and phase. It does not guarantee a
spawn or a rare Pokémon. The current natural pools contain no fishing entries. Creative settings still work
and replace the natural settings at that block. Already generated blocks without pool information keep their
previous behavior. The saved IDs in `tools/nbt_to_mcstructure.py` must stay in order when adding pools.

Water-only swimmers now use gravity after leaving water and stop trying to breach while pathfinding. Boat
mounts keep their jump. TMCraft's Psychic Noise and Secret Power recipes each take one extra redstone dust
so that Psybeam and Nature Power can keep their original recipes.

Opening another PC box reuses the last two boxes' preview strings while the PC is open. Changes to the
stored Pokémon, stat page or cosmetic toggle invalidate that preview. The Pokédex reuses region searches
and counts across page turns. A new catch or search refreshes the results, and the TM filter always checks
current levels and learned moves.

The packaged scripts check the ground for sand only for Pokémon with poses that use it. Head submersion and
held items are still checked for all nearby Pokémon. Step counting and defense share a search for owned Pokémon.
Predators and Loot Balls are tracked as they spawn, load and unload. A scan every 100 ticks catches any
missed loads. These scripts run on the host, including the dedicated server when a phone joins it.
If an external add-on reads `cobblemon:on_sand` for an existing species, include its full entity identifier in
the `sandPoses` array in `content.register`. Species registered without a pose list keep the ground checks.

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

Cobblemon EX keeps an add-on's own copy of one of Cobblemon's files. Its overlay (`src/ex_overlay/`) used to put
Cobblemon's copy back over four of them, so EX had no CobbleDollars shop, no CobbleCuisine Mixer screen, no TMCraft
villager jobs and no PokeNav at wandering traders, though the separate add-ons did.

The released CobbleCuisine add-on had no Mixer screen either, up to v2.0.21: `create_mixer_ui()` runs
before CobbleCuisine's source is cloned, and on an empty tree it skipped the screen without a word. It now fetches the
source itself (`tools/test_mixer_ui.py`).

`translate_texts.py` skips a mod's own `build/` folder only below each Java root: it used to skip any path with
`/build/` in it, so the runs under `build/runs` lost every Java translation, and EX would not compose because the cut
packs' Czech Fire type (vanilla's fire block, Oheň) disagreed with Cobblemon's (Ohnivý).

## Testing

### First playthrough with Cobblemon EX

Use `python tools/ftue_ex.py captures/ftue/ex-run` to start or resume a checklist on PC or with screenshots from a
phone. The route covers all 37 EX add-ons. It starts with storing a Great Ball in the Trainer's Bag and trying on an
Applin Hat and a Kanto Ash Cap. It continues through a wild catch, training, the first gym and a Legendary hunt.
Each check in `ex-report.md` says what to try and what to look for. Keep separate folders for different devices or builds.

Save screenshots or logs in that folder, then record one result at a time. For example, after checking the bag twice,
run the following with your own capture names.

```powershell
python tools/ftue_ex.py captures/ftue/ex-run --record trainersbag --status pass --observed "Great Ball x3 after reopening" --evidence stored.png reopened.png
```

Pass and fail need an observation and evidence. Use `--status blocked` with a reason when a prerequisite is missing.
Untried checks stay untested. The next command reads the results from `ex-results.json`. A key-item encounter counts
for Myths and Legends. Legendary Encounters still needs a natural spawn.

For a Windows controller run, reserve the Minecraft client and local Bedrock server first. The shared FTUE runner
closes and relaunches the client, moves existing packs aside during installation and prepares a fresh server world.
Set `FTUE_EX=1` to test the latest EX release or also set `FTUE_ADDON` to a local EX archive. The runner checks the
bundled scripts against the route before installing. It supplies test items, checks the reopened bag and the head
slot, and captures the front view so you can inspect each model. The other add-ons need hands-on checks.

```powershell
$env:FTUE_EX = "1"
& ../.agents/skills/watchdog/watchdog.ps1 -Timeout 10800 -Name ftue-ex -- python3.11 ../.agents/skills/ftue/ftue.py tools/ftue_playbook.py --out captures/ftue/ex-pc
```

For a guided session, also set `$env:FTUE_GUIDED = "1"` before starting. After the starter and equipment checks, take
the controls and follow the prompts in chat in place of automatic battle and gym navigation. Use the record command
in another terminal with the same output folder to advance. The guided portion ends after an hour. Continue from the
saved checklist if there are checks left. Clear the environment variables after the run. The standalone checklist
works without starting Minecraft or a server. `python -m unittest tools.test_ftue_ex tools.test_ftue_join` covers the
route, evidence, controller checks and LAN tile selection.

### Script and content tests

Run `python -m unittest tools.test_release_species tools.test_build_addon tools.test_structure_ground` for the source
and archive checks. After building EX, run `node tools/battle_test/run.mjs --ex spawn_performance` for engine call
counts, chunk retries and party persistence, and use `--ex tmcraft` and `--ex missingmons` for the release checks.

`node tools/battle_test/run.mjs` runs Cobblemon's scripts and every add-on's in Node, with stand-ins for Minecraft's
script modules, so a battle, a catch or a spawn can be checked without the game. `--ex` runs the same tests on Cobblemon
EX in `build/ex`. `python tools/deploy.py` puts EX on the local Bedrock Dedicated Server's world, and
`python tools/deploy.py --vanilla` puts Cobblemon and every add-on there as separate packs.

The tests load the scripts from copies in the system's temporary folder. `tempFolder` in `tools/battle_test/temp.mjs` makes
each copy and deletes it when the run ends, so a new test that needs one should use it too.

### Hosting for phones

If distant terrain stutters during fast travel and your server has capacity, try
`python tools/deploy.py --server-chunks`. This sets `client-side-chunk-generation-enabled=false` in
BDS's `server.properties` so the server generates visual chunks for all clients. It keeps the existing
view and simulation distances. The server may need more processing time and bandwidth. Check movement
on your own network before using it for a busy server.

Use `python tools/deploy.py --allow-client-chunks` to allow client generation again. Without either flag,
deployment leaves the setting alone. Both flags work with the usual pack selection and `--no-restart`
options. Changes apply on the next server start. If you manage BDS yourself, edit the same property
while the server is stopped, then restart. The setting applies to the server and stays there when you
switch worlds. Installing EX on a client does not change it.

`python -m unittest tools/test_wild_roaming.py` checks that looking around ranks below walking, flying, swimming and
following a herd leader in every Pokemon's entity. In Bedrock a look goal that is running keeps the goals below it from
starting, so with looking on top a wild Pokemon stood still whenever a player or another mob was within 15 blocks.

`python -m unittest tools/test_creative_menu.py` fails when an item that is one of a set of copies is listed in the
creative menu.

`python -m unittest tools/test_recipe_tags.py` fails when a recipe asks for a tag no item or block has. Bedrock drops such
a recipe with one line in the content log, and the item can never be crafted.

`python -m unittest tools/test_java_item.py` checks `tools/java_item.py`, which turns a Java hat model into Bedrock geometry
and draws its icon: each corner of a cube has to land where Java puts it, on the head and in the hand. Blocks, worn items
and the Pokedex take the tilt of a cube and the corner a top or bottom texture starts from out of the same file. Bedrock
turns a cube the other way from Java about x and y and the same way about z, and reads those two faces from the opposite
corner.

`python -m unittest tools/test_block_shapes.py` fails when a block names a shape that is missing or has no cubes. One such
block makes the client stop drawing every custom-shaped block in its chunk.

`python -m unittest tools/test_translate_texts.py` also measures the texts on the Trainer's Bag's footer buttons. Bedrock cuts
a text wider than its button short with three dots, so each language has to stay within 62 font pixels. The title has 150 with a
pocket's name in it, and an empty bag's hint has to name the store button by the text on it.

`python tools/measure_memory.py --out captures/memory/<name>.csv` samples the Minecraft client's and the server's memory
once a second while a world loads, and prints each one's peak: how a change to the packs is checked against what the
game holds. Cobblemon EX 2.0.2 took the client to 17.1 GB on joining a world, 8.6 GB of it the Dynamax clouds, Tera hats
and crystals built once for every species; they are drawn by one entity now (`cobblemon:gimmick_look`,
[src/scripts/gimmick_looks.js](src/scripts/gimmick_looks.js)), and the same join takes 8.2 GB. The look entity `/execute as <pokemon> run scriptevent
cobblemon:gimmick_look <tera 1-19> [dynamax 0-2] [play]` puts on a Pokemon outside a battle.

It also records the client's video memory (Windows' GPU Process Memory counters), where a PC keeps the textures; a phone
has none, so there they come out of the same RAM. Mega Showdown 2.0.3 added 684 MB of RAM and 293 MB of textures to
Cobblemon's join, and a 4 GB phone drew its Pokemon black and purple. `build_addon.py` now puts an entity texture with
the same pixels as another in an archive once, and leaves out the animations nothing plays.

`--adb` measures a phone instead: Minecraft on an Android phone attached with USB debugging, read from `dumpsys meminfo`
every three seconds (its PSS, how much of that is swapped, Graphics, and the phone's free memory), and a process that
vanishes is reported with Android's kill line. [tools/phone_drive.py](tools/phone_drive.py) drives the phone: screenshots
over adb, text found with the same Windows OCR as `client_drive.py`, and taps held for 150 ms, because Minecraft ignores
`adb shell input tap`. On a Moto G Stylus 5G (3.5 GB usable, Adreno 619), joining the local BDS after a warm-up join had
cached the packs, Cobblemon alone settled at 2.76 GB with 1.8 GB of it swapped and 410 MB of graphics; adding Mega
Showdown 2.0.3 made that 3.23 GB and 710 MB, and the phone fell to about 100 MB free. Neither run was killed or drew
anything black and purple. The first join with no packs cached took over five minutes to get from the download into
the world.

For a repeatable EX travel test, start with a cached join after restarting Minecraft. Record the peak while
the phone joins, then stop the memory sampler before measuring frames. Repeated Android memory dumps can
introduce frame stalls. Use a separate pass to measure memory during travel. On the same saved terrain,
start in spectator mode, move 350 blocks along one axis every six seconds for six jumps and turn the camera
throughout. Collect presentation times from the Minecraft SurfaceView in SurfaceFlinger, remove overlapping
samples and record any gaps in collection. Compare intervals above 55 ms and 100 ms as well as frame rate.
Keep render distance, weather, time of day and server settings fixed across builds.

Held items were the larger cost. Each Pokemon used to carry an extra model and about 610 item textures so it could show
whatever it held; now the game draws the held item itself, in the Pokemon's hand slot, from the item textures it
already has, and a Pokemon holds glasses, bands and helmets in its off hand as a plain copy of the item drawn at its
face or head (Bedrock gives a mob no attachable for an item that can be worn). On the same phone that took Cobblemon
from 2.77 GB to 2.19 GB, and Cobblemon with the lean Mega Showdown settled at 2.59 GB with 670 MB of graphics, less
than Cobblemon alone used before (15-minute runs, the median of the last five minutes).

A phone hosting its own world runs the game and the server in one process, which joining the PC's server never tested.
On the Moto G, Cobblemon 2.0.22 hosted that way entered, left and entered again (2.75 GB), while Cobblemon EX 2.0.22 was
ended by Android before its world had loaded, at about 3.2 GB. Two changes are for that:

- [tools/block_rules.py](tools/block_rules.py) rewrites each block's permutation rules into the fewest that draw the same
  block, and refuses a rewrite that changes any state. A campfire pot had a rule for every lid, broth and side together,
  656 of them on each of 14 pots; all blocks went from 13,584 rules to 4,801, and a server with EX from 1,161 MB to 1,072 MB
  (`captures/memory/server_ablation.csv`). `port.py` runs it over every pack before it counts the block states. The states
  themselves are unchanged, so placed blocks keep theirs.
- `build_addon.py` gives EX's resource pack two subpacks. The game takes the one the device has the memory for: "Full
  textures" from 5 GB up, or "Small textures", which halves the width and height of entity textures of 256 x 128 and more
  (1,194 of them, 5 MB in the archive), and block textures of more than 128 a side to 128 (Legendary Monuments' Temple Lock). The game builds every texture an entity names when the world loads, so EX's 492 MB
  of them are held whether or not the Pokemon is ever met. The pack's settings let a player choose the small ones.

With both, and the small textures picked by the game itself, the same phone entered an EX world from a cold start, left it
and entered it again, at 3.06 and 3.10 GB (`captures/memory/phone_local_tier.csv`). A build with the small textures forced
did the same three times out of three. One entry failed: Android ended the game at 3.1 GB when another world had been open
earlier in the session (`captures/memory/phone_local_host.csv`). EX is still at the edge of what a 4 GB phone can host, so
Cobblemon on its own is the safer one there. The largest cost left is the models, about 730 MB of EX's resource pack on the phone,
then the textures and the animations (160 MB).

The EX packager also groups models with the same format version in small batches and shares identical
geometry and animation definitions. The builder keeps conflicting IDs separate, protects scripted names
and rewrites the corresponding references in the composed pack. EX also shares identical animation and
render controllers between actors. Controllers used together by one actor stay separate, as do those named
in scripts. For flat, unmirrored entity boxes on whole texture pixels, the packager writes just the two
visible faces with their original UV coordinates. It leaves inflated, mirrored and fractional boxes alone.
EX leaves out unreferenced textures in numbered species folders and points display-case slots at
existing item images with the same dimensions and pixels. It keeps an index of model folders with
the same license alongside the full notice. Add-ons in EX import one copy of the API factory and
still create their own instances, settings and subscriptions. Vanilla and the individual downloads
keep their own assets, controller IDs and API copies.

For EX, `tools/pack_rigs.py` checks every form sharing a species model, including moves played by
scripts. Bones that only group cubes or child bones can be removed when they have no transform,
animation, material or visibility rule, locator or attachment. Their children keep their model-space
pivots and cube coordinates. This geometry pass leaves animation data unchanged.
Run `python -m unittest tools.test_pack_rigs tools.test_pack_compaction` to check these rules.

After generating the packs, build EX with `python tools/build_addon.py --part ex`. The packager checks
the locale files listed in each pack's `texts/languages.json`. It supplies item and NPC name keys for
script lookups, reuses localized display names where available and falls back to English for missing
values or messages with incompatible arguments. EX packaging stops on empty English entries,
unresolved literal `tr` and `keyed` calls, or missing keys for items, numbered species and battle
data such as moves and abilities. When adding a new dynamic key, check it in the game too.
Run `python -m unittest tools.test_pack_compaction tools.test_pack_text tools.test_translate_texts`
for the archive and localization checks, and `python -m unittest tools.test_natural_habitats tools.test_ex_encounters`
for habitat IDs, fish movement and conflicting disc recipes.

Menus were slow to reopen on the same phone. Every box arrow, Pokedex entry and battle choice closes the form and opens
a new one, and the game built all twelve Cobblemon screens (about 10,000 controls) for each form, then slid and faded
it in. Now a form ends with one label or header after its buttons, and the game builds only the screens listed for that
kind of element (`FORM_ROUTES` in `port.py`, `scripts/form_routes.js`); script forms also open without the slide and
fade. Each screen's text reads are moved past the title once: the PC and the pasture share controls in `port.py`, 2.0.5
moved theirs two or four times, and both screens drew their fields from the wrong bytes until 2.0.6
(`tests/form_routes.mjs` checks it). Timed from the frame the form closes to the
frame it is back, the median of six reopens, release 2.0.4 against this change: pasture 2.27 s and 1.10 s, PC 2.31 s
and 1.10 s, Pokedex 2.62 s and 1.59 s, battle menu 2.05 s and 0.95 s (`captures/menutime`, recorded with
`screenrecord`).

Since January 2027 a form builds only its own screen of that list. Before, a PC form also built the pasture, trade,
starter, interact and challenge screens and hid them. Each listed screen now sits in a factory whose length is 1 when
the form's title names it and 0 otherwise (`build_on_demand` in `port.py`). The Summary and the dialogue are still built
with every form: they read `#form_text`, which Bedrock leaves empty inside a factory's item, and built on demand they
opened with no text and every tab drawn at once. The build stops if an on-demand screen reads it. On the same phone,
from one tap on a PC box arrow to the next that the server answers, the median went from 1,401 ms (13 changes) to 1,294
ms (18). The same runs showed where the rest goes: about 0.7 s is the game closing one form and opening the next, and
every control a form's definitions can reach costs a little even when it is never built, so a screen's size in
`ui/server_form.json` still counts.

A texture name that reads as a number does not draw in a form: `inf00`, Silicobra's portrait, is infinity to the game and
came out as the pink and black square. `number_safe_portraits` in `port.py` writes a copy under `i-f00` and
`scripts/main.js` asks for that one.

On that phone a battle menu sometimes opens as an empty screen: no menu, no hotbar, and taps do nothing. The phone's
Back button closes it and sneaking brings the battle back. On 26 December 2026 it happened 6 times in 319 openings, with
EX at its full textures and the phone's swap full. Marks drawn at each layer showed the game's own form screen open with
its factory (`server_form_factory`) given no form at all, so Cobblemon's layout is never reached. Waiting 4 or 10 ticks
before the next form and giving the screen back an exit animation did not stop it. The cause is not known, and it has
not been looked for on a device with more memory.

Every Pokemon has a nature, a gender and IVs, as in Java. One given by a command gets its nature with it (`nature=jolly` or
`nature=cobblemon:jolly`, else a roll), and one stored before it had rolled them, caught and never battled with, rolls them
when its PC box or pasture is first opened and keeps them.

The party HUD shows each Pokemon's face, as Cobblemon's party overlay does, and every other screen (the PC, the
Pokedex, the battle tiles) keeps the full body. `port.py`'s `party_faces` renders one face for every portrait with
`tools/render_portraits.py --frame portrait`: the PORTRAIT pose, turned and scaled the way `drawPosablePortrait` does and
cut to the picture inside the slot's frame, 64 px, named like the portrait with `f` in place of `i`.
`scripts/party_faces.js` lists them, and a Pokemon without a face keeps its full body there: a face that fills under a
third of the picture, which the offline pose frames wrong (Azurill, Vivillon, Anorith and ten of the Unown in 2.0.7's
models). An add-on's own faces (Mega Showdown's Megas, MissingMons' species) are in its resource pack, and its
`content.js` names them to the core through `content.register`'s `PARTY_FACES`, cut from its run like the rest. A face
is framed with the poser of the model drawn, an add-on's own where it has one (`poses.POSER_FOLDERS`), and a
Gigantamax form keeps its full body, since a face frame shows only a patch of a giant. For a face, the poser is the one for the model drawn (`palafin_zero.json`
for Palafin's base form, `ExeggutorModel.kt` over `exeggutor_alolan.json`). It was tried on Pikachu, Onix and Magneton
first. On the Moto G with EX, a cold start and join, then 98 party selections over
five minutes (12-minute runs, `captures/memory/phone_faces_*.csv`), the client peaked at 2,903 MB PSS and 780 MB of
graphics with their faces, 2,888 MB and 779 MB with the same build and no faces, and 2,882 MB and 779 MB with release
2.0.7. With a face for every Pokemon the same run peaked at 2,910 MB and 781 MB, and the client was never killed.
That is one run each, so a gap of 28 MB is not shown to be real.

A wild trainer is not saved with the world, as in the mod. Bedrock saves it with its chunk, and only loaded trainers
count against the 12 a player can have about, so old ones used to pile up with the new; one that comes back with its
chunk is now removed (`dropSaved` in the trainer pack's `scripts/rct_world.js`). Gym leaders and a spawner's trainer stay.

Radical Cobblemon Trainers holds a player's Pokemon at a level cap, 15 before a series, and two of the mod's settings
change that. An operator (cheats on) types them in chat, or puts them in a command block; they are kept with the world:

| Command | What it does |
| --- | --- |
| `/scriptevent rctmod:config allowOverLeveling true` | Pokemon level past the cap. The trainers of a series still refuse a party over it, as in Java; gym leader tickets do not care |
| `/scriptevent rctmod:config initialLevelCap 100` | The cap itself starts at 100 (any level from 1 to 100), so the trainers take the party too |
| `/scriptevent rctmod:config` | Lists what was changed. A setting's name alone shows it |
| `/scriptevent rctmod:config reset` | Puts both back: a cap of 15, held to |

The Trainer Card (`cbm:trainer_card`, `create_trainer_card_ui`) is Radical Cobblemon Trainers' own card with everything at
Java's places, drawn half as large again so its list can be read and tapped on a phone: the player's own face, the level
cap, the total wins and the trainers of the series in order of level. The button at the top goes through the trainer
types, the box beside it leaves out the trainers not beaten yet (the total then counts trainers instead of wins, as Java's does), and the arrows turn the list's pages, 60 trainers each.
A beaten trainer shows its name and how often it was beaten, one that is up next shows in gold as "Next: Leader" (Java
scrambles its name), and the rest show "???". Tapping a trainer opens its Overview (type, level cap, who has to be beaten
first), its Spawning page once it is up next, and its Team once it is beaten; its first row goes back to the list. Java's
progress graph is not ported, so its button is left out. The face is the game's own paper doll renderer, sized and cut so
that only the head shows, which works for any skin without a script reading it.

CobbleDollars' shop is one screen, laid out like the mod's own `ShopScreen` and drawn with its textures: the categories
in the middle, the chosen category's offers on the right with their prices (red where the balance cannot pay), the
chosen item large on the left with the amount, its arrows, the total and Buy, the Bank button and the balance along the
bottom, and the player's inventory in the grid, read only. Java's two search boxes hold the columns' names, since a
form takes no typing while it shows, and the item's name, a tooltip on Java, sits beside its picture; tapping the amount
opens a box to type one. The Bank button shows only at a Cobble Merchant. Every click shows the screen again. A player has one shop or
bank open at a time (`alone` in `cobbledollars.js`): a second right click while the first shop was still on its way used
to stack another over it, and then no click in the shop did anything.

The Trainer's Bag is a backpack with a pocket for each kind of item: balls, medicine, berries, TMs and the rest, as in the
Pokemon games. Use the bag to open it and tap an item to take it in hand. Using an item from the bag while sneaking puts it
back, and what a player picks up can go straight in. The bag's contents belong to the player, so a lost bag loses
nothing. It holds plain items by count; one with an enchantment or a record of its own (a rod with bait, a Zygarde Cube)
stays in the inventory. The relic coins in it are counted at the top, with the CobbleDollars balance beside them where
that add-on is installed. Its screen has a slot of its own, on a third route: a form that ends with a divider element.
`port.py`'s `write_bag_data` sorts the items of every add-on into the pockets by the mod's own tags, and the script is
`trainers_bag.js`. A release writes the pockets a second time in `port.after_cuts()`, since Mega Showdown's items are only
there once its packs are cut; `tools/test_bag_data.py` checks that.

Two add-ons put hats on the player. CobbleHats has 32 Pokemon hats, 23 of them with a shiny version, and they come out of a
Mystery Pokebag: craft one from red wool, iron nuggets and white wool, or now and then fish one up. Collecting 1, 10 and
25 different hats earns a reward. Poke Clothing has 17 caps, bandanas and hats worn by the games' and the show's
trainers, crafted from dyed cloth; they give one point of armor and are mended with cloth. The rest of that mod's outfits
are not ported. All of these go in the head slot. `port.py`'s `create_cobblehats` and `create_pokeclothing` build them.

Add-ons put screens of their own into Cobblemon's forms through `ui/cobblemon_addon_screens.json`. Cobblemon's copy holds
an empty `header` panel, listed in `ui/_ui_defs.json` and placed in the route that serves forms ending with a header
element. An add-on's resource pack carries its own copy of that file, with its screens in `header`, and that copy
stands over Cobblemon's, so no add-on has to change Cobblemon's `server_form.json` (or CobbleCuisine's copy of it).
The file has a namespace of its own: a second file in the `server_form` namespace, or one that modifies `server_form`'s
controls from outside, drew nothing on the phone. `port.py`'s `create_shop_ui` writes CobbleDollars' copy. The shop is
built only for forms on that route (the battle, the Pokedex, the campfire pot and the TM Machine): 593 controls, most
of them its 48 offer rows.

On a touch screen a tap on a character hits it, unless its entity has `minecraft:interact` (or `minecraft:npc`), which
shows a button. `port.py`'s `touch_button` gives every trainer, the Trainer Association, the dojo's characters and the
Cobble Merchant one, "Talk" or "Trade"; before it, a phone player could only attack them. `tools/test_touch_button.py`
fails when a character is added without one.

The creative menu lists each thing once. An item that comes once for every move or every Pokemon (the filled balls,
Cobblemon's and SimpleTMs' TMs and TRs, TMCraft's move items) is not listed: Bedrock builds the whole menu each time the
inventory opens, and thousands of near-equal items froze it for seconds. The unlisted items still craft, smelt, drop and
trade as before, but the game's `/give` does not know them, so operators have
`/cobblemon:give <player> <item> [amount]`. `UNLISTED` in `port.py` and in `scripts/rules.js` is the rule.

Pokemon Centers are placed in villages when the villagers load, and a player who builds in Creative
or far from villages may never meet one. Each center comes as a kit in the creative menu's Construction tab
(`cobblemon:pokecenter_kit_plains`, `_desert`, `_savanna`, `_snowy`, `_taiga`): a block drawn as a small copy of that
center, which turns its door toward the player who places it and shows a green outline of the full building's footprint
and height to players within 32 blocks. Using the kit builds the center there, with its chest and Nurse, and moves
anyone standing inside the outline to the doorstep; breaking it gives the kit back. `port.py`'s
`create_pokecenter_kits` makes each model from the center's `.mcstructure` with
[tools/structure_kit.py](tools/structure_kit.py): one pixel a block, each block coloured with the average of its
vanilla texture, faces between solid blocks left out. The script side is `buildKit` in `scripts/main.js` and
`kitSite` in `scripts/worldgen.js`.

The Nurse is drawn as Java draws her: the villager, her village's type, Cobblemon's nurse outfit (or Nurse Joy's, when
her name calls for it) baked by `create_pokecenters` into one texture for each type, since Bedrock's villager render
controller draws no outfit for her variant and left her a plain villager, and the badge of her trade level (stone for
a Novice to diamond for a Master) drawn over it, picked by `skin_id`, which `saveNurse` sets through
`cobblemon:level_<n>` whenever her level changes. A center's Nurse
takes its kind's type (`NURSE_TYPE` in `scripts/worldgen.js`, the snowy center's being snow) through her
`cobblemon:type_<type>` event; a Nurse from a spawn egg, or one already in a world, is plains.

Radical Gyms' gyms and Alpha Project's plains den are placed by world generation as plain Bedrock structure features,
which cannot shape the ground the way Java's `beard_thin` does, so on a slope a gym ended up half buried in the hill and
half hanging over the drop, and a den floated. Each now stands at the ground height of its middle (where Java measures
it) on a plinth of its own floor, with two fit markers in the plinth's bottom layer (`convert`'s `fit` in
[tools/nbt_to_mcstructure.py](tools/nbt_to_mcstructure.py)). [src/shared/ground_fit.js](src/shared/ground_fit.js),
which `lay_sources` copies into each pack that imports it, looks through the chunks near each player for a marker. It
works out which way the building was turned from where the other marker lies, puts both back to the plinth block above
them, and fits the ground in an 8-block skirt round the footprint. It fills under the plinth, sloping down a block for
each block out, and cuts the hill back from the walls and roof, sloping up the same way. Raised or cut ground is
topped with the column's own grass, sand or snow again. A
tree that stood in the skirt goes with its stump and with the leaves that reached past the skirt, which used to stay
hanging in the air. `/scriptevent radical_gyms:fit_log` logs each gym it fits. A
block that world generation places gets no scheduled tick, so the den's Alpha Spawner never turned into its Alpha. The
same chunk scan now finds spawners and ticks them every 40 ticks, as the block would.

Bedrock writes a feature only into its own chunk and the eight round it, and drops the rest without a word. A building 25
blocks wide that started late in its chunk therefore lost one or two sides at a chunk's edge: gyms, dens, ruins and
habitats stood sliced open. `keep_structures_whole` in `port.py` works out how far each feature's structures reach and
moves the spot its rule starts at so the whole building fits (up to 48 blocks wide); it stops the port for anything wider.
On one seed with the gyms and dens at 1 in 40, 12 of 52 buildings had 98% or more of their blocks before and 37 of 48
after; the others lost blocks to ore veins and to each other.

Bedrock also turns a structure whose `facing_direction` is `random` about its corner, so a turned one reaches the other
way. The turn goes with the rule's own chance: at 1 in 40 none was turned, at 1 in 45 all four ways came up (the plains
den is 1 in 1,225). A building small enough to fit every way may still be turned; one too wide for that is placed the
way it was built. At 1 in 45, 25 of 41 gyms and dens had under 70% of their blocks with only the unturned way worked
out, and 3 of 54 with this, where buildings that common land on one another. Chunks a world has already generated keep
what they have.

A converted structure keeps the way each block faces (`detail_states` in the same converter: ladders, doors, trapdoors,
chests, walls, vines and the rest). Bedrock tells every block of its neighbours as a structure lands, which Java does not,
so a block with nothing to hold it falls off as an item there: before this, every Gimmighoul tower lost its ladder.
`lm_settle` in `port.py` puts something that stays in place of what the legendary buildings leave hanging in Java, ends a
farm's running water where it ends in Java, and
[tools/test_structure_standing.py](tools/test_structure_standing.py) checks the ladders and lanterns of every built structure.

Cobblemon's 23 fossil formations each copy their own Java placed feature (`formation_placement` in `port.py`): rarity,
count, heightmap or height range, the `environment_scan` as a snap to a cave floor or ceiling, and the
`random_offset`s. Those offsets are constants, so the oak fossil trees sit exactly 19 blocks under the ground and
only the top of the trunk shows. The port had read them as a range of 3 to 19, so a tree could stand 8 blocks over the
ground. A scatter feature centres each template on its spot, as Cobblemon's `CobblemonFeature` does.

Mega Showdown's Megaroid and Mega site are placed underground, between y -32 and 5, where Java puts them over whatever
they meet. Their Bedrock features had allowed only plain stone, deepslate, tuff, granite, diorite, andesite, dirt,
gravel and air, so one ore, aquifer, lava or sculk block among a meteorite's 1,100 blocks refused the spot, and a
player found 2 in an hour against 23 trial chambers (issue 107). `MEGA_REPLACEABLE` in `port.py` lets them overwrite
everything natural at those depths, ice and Cobblemon's own ores included, and still keeps them off what other
structures are built of.

A level 3 cartographer can sell a **Lost map** to the nearest Megaroid for a raw Mega Stone, once per villager. Mega
Showdown sold it from 4.4.0 and has since dropped it; the trade is the one in its commit c04eeaf24. A villager who was
already level 3 before the update keeps the trades it had. Bedrock's explorer maps and `/locate` only find structures the
game itself places, so the Megaroid is one now, `mega_showdown:megaroid` (`create_megaroid` in `port.py` writes it under
`worldgen/`), and only the Mega site is still a feature. Bedrock has no `frequency` and wants a separation under half the
spacing, so Java's one in two of every 38 chunks became one in every 54.

The map also points to land that was explored before the update, where the game places nothing new. Bedrock works out a
structure's chunk, height and turn with Java's own random numbers ([src/shared/java_random.js](src/shared/java_random.js),
checked against 59 spots from `/locate` over three seeds). When a player comes near such a spot,
[megaroid.js](src/packs/development_behavior_packs/mega_showdown/scripts/megaroid.js) looks for the meteorite once and
puts it there if it is missing, or a chunk to a side if something built is in the way. Megaroids an older version placed
stay where they are, but no map leads to them.

The script API names a block's structure only under the Beta APIs, so the spawner tells a vanilla structure by its
biome and blocks (`VANILLA_STRUCTURE_SIGNS` in `port.py`). A pillager outpost needs birch planks and dark oak logs
together near the spot. Either one used to be enough, in any biome, so a player's birch plank floor drew the outpost's
heavily weighted Poochyena, Mightyena, Maschiff and Mabosstiff. A build that uses both blocks still counts as an outpost.

A Woodland Mansion is told the same way, by birch and dark oak planks together within 6 blocks across and 3 up or down in
a dark forest. Before, the biome alone stood for the mansion, so Java's outdoor mansion spawns (Maschiff at weight 900,
Furfrou, Mabosstiff, Greavard, Houndstone) came to every dark forest. On a mansion generated by the Bedrock server, 74 in
100 of the spots on its own blocks have both. A spawn that names several structures now comes at any of them, as in Java:
Alolan Meowth and Persian had needed a mansion and a swamp hut or outpost at once (`tests/mansion_signs.mjs`).

Some posers write their clips in the old form, `bedrock(klefki, ground_idle)`, with bare names. Cobblemon reads that
form with `BedrockAnimationReferenceFactory` when the Molang fails. `poses.json_animation` used to read it as unknown,
so the pose states of 20 MissingMons and Mega Showdown species had no clips at all, and each stood in its bind pose:
Klefki's ring arms stuck straight out, and Heatran, Darkrai, the Tapus, Nihilego and Flapple did not move. Those clips
now play as Java plays them.

Vanilla's electric spark particle reads `variable.direction`, so Fight or Flight's Electric-type puffs and
Cobbleloots' sparks over a hidden Loot Ball now spawn it with a `MolangVariableMap` that sets one; without it, every
spark wrote a Molang error to the content log.

A translucent layer that does not glow is drawn alpha-tested (`entity_alphatest_one_sided`), which keeps a layer's
texels only where they are at least half opaque over a part the base leaves clear. Solosis, Duosion and Reuniclus'
liquid and Dewpider's and Araquanid's water are alpha 120 everywhere, so that copy came out empty and their bubbles
were not drawn at all. When every frame of such a layer would come out empty, `resolver_variations` keeps the layer as
it is and its render controller draws it with `Material.translucent` (`entity_alphablend`).

A ride that flies by BirdBehaviour, such as Charizard, spends its stamina at half its Stamina's rate while the rider
holds a key, and at a quarter of it, less in a dive, while it glides. Java's
`tickStamina` spends the full rate only while the driver's own `deltaMovement` is over 0.1, and Minecraft zeroes a
passenger's every tick, so a Java bird never reaches it. The port had spent the full rate whenever a key was held, and
flights ended in half the time. On BDS a Charizard flown level from full stamina now stays up 72 seconds; the old rate spends the same stamina in half the time.
`/execute as <player> run scriptevent cobblemon:ride_log [seconds]` logs a ride's style, flight group, stamina, speed and
height twice a second.

A ridden flier flies at one of 16 speed tiers, each a `flying_speed` component group. On BDS a free-camera flier
flies 11.1 times its `flying_speed` in blocks a tick (a Charizard pinned at 0.0757 flew 0.84, at 0.218 flew 2.42),
and `port.py` had divided by 5.5, so every flier flew twice its Java speed. With `FLY_K = 11.1` the same Charizard
flies 0.416 blocks a tick, the speed its Speed stat asks for. `tools/test_fly_tiers.py` checks the tiers.

A zip without zip64 holds at most 65,535 entries, and Minecraft will not import one that uses zip64. EX was at
62,347 in 2.0.7 and the faces add 3,124 files, so `build_addon.py` writes no entry for a folder (unzipping makes the
folders from the files' paths). EX with every face comes to 60,840 entries, and Minecraft on the Moto G and on Windows
imported all 60,840 files from it.

`EX_DIR=build/rel-2.0.7/ex python tools/deploy.py --no-compose` points the world at another EX laid out like `build/ex` (a
release's archive unpacked), so two builds can be measured on the same world.
