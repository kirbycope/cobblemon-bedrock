# Split spike: several script packs in one Bedrock world

This spike measured how behavior packs with scripts behave when they share one world, to decide the design of cobblemon-api, the public API through which separate add-on packs talk to cobblemon-bedrock. Sections A to E were measured on a Bedrock Dedicated Server on 2026-12-07. Section F concerns resource packs, which only the game client renders, so it is researched, not measured.

## Setup

The server was Bedrock Dedicated Server 1.26.66.1 (Build ID 53696234, branch r/26_u6), copied from `C:\GitHub\bedrock-server` without its worlds into `C:\GitHub\bedrock-server-spike`. It listened on 19142/19143 with `server-udp-ports=19142` and `enable-lan-visibility=false`, so it ran beside the main server on 19132 without sharing a port or appearing in the LAN list; the transport stayed `nethernet`. The server generated a fresh world, `spike`, with no experiments (its log has no "Experiment(s) active" line), and a ticking area `0 0 0 31 0 31` kept the test chunks loaded. No player joined. Every test was started from the server console with `scriptevent spikectl:run <pack> <test>` and read back from the scripts' `console.warn` lines in `bds.out.log`.

Each throwaway pack has a format 2 manifest with a data module and a script module and depends on `@minecraft/server` 2.6.0, the version cobblemon-bedrock uses; the server accepted it without the Beta APIs experiment. Packs spike_a, spike_b and spike_c run the same test harness. spike_dep and spike_base test manifest dependencies, and spike_n01 to spike_n33 are trivial packs for the cost tests.

`Date.now()` on this Windows host advances in steps of about 15.6 ms, so a single tick reads as 47 or 63 ms. Use the means over 200 or 600 ticks; 20 ticks per second is 50 ms per tick.

To re-run: the sources are in `C:\GitHub\bedrock-server-spike\spike_packs\`. `spike.py deploy <scenario>` builds a scenario's packs into `worlds\spike` and writes `world_behavior_packs.json` (scenarios: main, swap, a_script, a_header, a_orig, dep_only, dep_missing, dep_both, n0, n1, n10, n33, n33big), and `spike.py run -- "<command>"` types console commands through `bds.cmd` and prints the new log lines. `src\harness.js` holds the tests, `uuids.json` the pack UUIDs, and `measure_e.ps1` takes the section E numbers. The server is hosted with `BDS=C:\GitHub\bedrock-server-spike` and `python C:\GitHub\cobblemon-bedrock\tools\bds_host.py` under the watchdog. The output of every run is kept in `C:\GitHub\bedrock-server-spike\spike_logs\` (`01_main.log` to `15_main_again.log`). BDS writes its content log files to `%APPDATA%\Minecraft Bedrock Server\logs` whatever its own folder is; the spike's files were moved from there to `spike_logs\contentlogs\`.

## A. Script events between packs

| Question | Answer | Evidence |
| --- | --- | --- |
| A1. Does `system.sendScriptEvent` from A reach B's `scriptEventReceive`? Does A get its own event? Which tick? | Yes. Every subscribed pack receives it, the sender included, in the same tick as the send. This held for sends from a `scriptEventReceive` handler, from `system.run` and from `runTimeout`. `sourceType` is `Server` and there is no `sourceEntity`. Delivery is queued: a `system.run` callback scheduled by the sending handler ran before the event was delivered. | `01_main.log` 16:02:19: `A\|a1\|send from scriptEventReceive handler tick=480`, then `A\|a1\|send from system.run tick=480`, then `A\|a1\|recv spike:ping how=handler sendTick=480 recvTick=480 sourceType=Server sourceEntity=none` and the same in B and C; `how=timeout sendTick=485 recvTick=485` in A, B and C. |
| A2. 100 events sent in one tick with sequence numbers | All 100 arrived in each of the three packs, in order, in the tick they were sent. | `A\|a2\|sent 100 events at tick=631`; `B\|a2\|recv count=100 inOrder=true first=0 last=99 sendTick=631 recvTicks=631`, A and C identical. |
| A3. Round trip A to B to A, 200 iterations | 0 ticks for every round trip (min 0, median 0, max 0), whether B replied inside its handler (200 round trips in 38 ms), from `system.run` (35 ms), or both sides used `system.run` (39 ms). That is about 0.19 ms per round trip. The event queue is drained within the tick, so a chain of requests and replies finishes in one tick. | `A\|a3\|mode=direct n=200 roundtrip_ticks n=200 min=0 median=0 mean=0.00 p95=0 max=0`, `mode=direct total_ticks=0 wall_ms=38`; `mode=run ... wall_ms=35`; `mode=runboth ... wall_ms=39`. |
| A4. Longest id and message | The script API has no limit at any size tried. All 28 fixed cases (id and message of 256, 1024, 2048, 2049, 4096, 8192 and 32767 characters, ASCII and U+20AC) were accepted and arrived with the exact length, up to 32,767 characters of U+20AC (98,301 UTF-8 bytes). A binary search then sent an id and a message of 4,194,304 characters each, ASCII and U+20AC (the U+20AC message is 12,582,912 bytes), without an exception, and B received all four intact. U+20AC is accepted inside an id. The `/scriptevent` command is different: a 2,049-character message is refused and nothing is delivered. | `case=27 kind=msg cs=euro N=32767 ... msgBytes=98301 send=OK`, `B\|a4\|recv head=spikemsg:c27 ... msgLen=32767 msgBytes=98301`; `search kind=msg ch=U+20AC accepted even 4194304 chars`; `B\|a4\|probe receipts (idLen/msgLen) count=4: 4194304/1 4194304/1 12/4194304 12/4194304`; console: `ERROR] Message length exceeds (2048) character limit!` |
| A5. `subscribe(cb, { namespaces: ["x"] })` | It filters as documented, on the exact text before the colon, case-sensitive. `["x"]` received `x:one` and `x:five` but not `xx:three`, `X:four`, `x.y:six`, `y:two` or `spike:seven`. `["y", "X"]` received `y:two` and `X:four`. An empty list subscribes without error and receives nothing. Unfiltered handlers received all seven. | `B\|a5\|filtered[x] recv id=x:one`, `B\|a5\|filtered[x] recv id=x:five`, `C\|a5\|filtered[y,X] recv id=y:two`, `C\|a5\|filtered[y,X] recv id=X:four`; no `filtered[empty list]` line. |
| A6. Early execution and before-events | At the top level of a script and inside `system.beforeEvents.startup` it throws. From `world.afterEvents.worldLoad` it works and every pack receives the event in that tick. Inside before-event handlers (`world.beforeEvents.weatherChange`, `world.beforeEvents.entityRemove`) it is allowed and delivered in the same tick. `world.setDynamicProperty` at the top level throws the same early-execution error. | `A\|a6\|toplevel sendScriptEvent THROW\|ReferenceError: Native function [System::sendScriptEvent] cannot be used in early execution.`; the same for `startup`; `A\|a6\|worldLoad sendScriptEvent OK tick=0`, `B\|a6\|recv spike:early msg=worldLoad tick=0`; `A\|a6\|beforeEvents.weatherChange sendScriptEvent OK tick=1834`, `C\|a6\|recv spike:early msg=beforeEvents.weatherChange tick=1834`; `A\|a6\|beforeEvents.entityRemove sendScriptEvent OK tick=1866`. |
| A7. Events per tick before the tick slows (1 KB each, three subscribed packs) | No slowdown up to 2,000 events per tick. The tick slowed at 5,000 and 10,000, at about 21.7 microseconds per event (one send and three deliveries). Every event reached all three packs. Numbers below. | `A\|a7\|k=2000 ticks=200 wall_ms_per_tick n=200 min=38 median=47 mean=50.02 p95=63 max=69`; `A\|a7\|k=10000 ticks=100 wall_ms_per_tick ... mean=217.07`; `B\|a7\|recv k=2000 count=400000 bytes=409600000`. |

A7 in numbers (A sends k events of 1,024 characters every tick; A, B and C each count what they receive):

| Events per tick | Ticks | Mean wall ms per tick | p95 / max ms | Mean ms spent in the send loop | Received per pack |
| --- | --- | --- | --- | --- | --- |
| 0 | 200 | 50.03 | 63 / 64 | 0.00 | 0 |
| 50 | 200 | 49.99 | 63 / 64 | 0.19 | 10,000 |
| 500 | 200 | 50.02 | 63 / 75 | 1.26 | 100,000 |
| 2,000 | 200 | 50.02 | 63 / 69 | 5.32 | 400,000 |
| 5,000 (extra) | 100 | 112.80 | 131 / 138 | 13.90 | 500,000 |
| 10,000 (extra) | 100 | 217.07 | 247 / 253 | 27.59 | 1,000,000 |

## B. Shared state between packs

| Question | Answer | Evidence |
| --- | --- | --- |
| B1. World and entity dynamic properties across packs | Not visible. B and C read `undefined` for A's world property `spike:k` and get an empty `getDynamicPropertyIds()`. After B wrote its own `spike:k = "b"`, A still read `"a"`: the same key name holds separate values per pack. Entity dynamic properties on an armor stand behave the same way. JavaScript globals are not shared either: `globalThis.spikeShared` set in A is `undefined` in B and C. | `B\|b1\|read world spike:k=undefined worldIds=[] globalThis.spikeShared=undefined`; `B\|b1\|read entity found=true spike:e=undefined entityIds=[]`; `A\|b1\|after B wrote: world spike:k="a" entity spike:e="fromA"`. |
| B2. Keyed by header UUID or script module UUID? | By the pack header UUID. Changing only A's script module UUID kept A's world and entity values. Changing only the header UUID lost both. Restoring the original header brought the data back, including a value written while the script module UUID was changed, so the data stays stored under the old header UUID. | `03_a_script.log`: `world spike:k="a" ... entity spike:e="fromA"`; `04_a_header.log`: `world spike:k=undefined worldIds=[] taggedEntities=1 entity spike:e=`; `05_a_orig.log`: `world spike:k="a-scriptuuid" ... entity spike:e="a-scriptuuid"`. |
| B3. Entity properties, tags and scoreboards across packs | All three are shared and writable by every pack. B read `spike:count=5` and `spike:flag=true` set by A on `spike:thing` (defined in A only), wrote 42 and false, and A read them. `setProperty` is applied at the end of the tick: a read in the same tick returns the old value. Tags change at once in both directions. Objectives and scores are shared at once: B set `fakeA` to 99 and added an objective, and A saw both in the same tick. | `A\|b3\|... set count=5 flag=true ...; same-tick read: count=0 flag=false`; `B\|b3\|read: count=5 flag=true tags=["tagA"] spike_obj.fakeA=11`; `A\|b3\|A reads after B wrote (tick 4065): count=5 flag=true tags=["tagA","tagB"] spike_obj.fakeA=99 objectives=["spike_objb","spike_obj"]`; `A\|b3\|A reads 2 ticks later: count=42 flag=false`. |
| B4. Most entity properties one entity may define | 32. With 33 or 64 the content log reports an error, and the entity still loads and spawns but has no properties at all: `getProperty` returns `undefined` for every one, without an exception. 32 properties load normally. | `ERROR] [Actor] ... spike:p33 \| minecraft:entity \| description \| Error loading properties - Too many properties on the definition (Limit is 32)` and `Error loading Actor Properties` (same for spike:p64); `A\|b4\|spike:p32 ... readableProperties=32/32`; `spike:p33 typeRegistered=true spawned readableProperties=0/33`; `spike:p64 ... 0/64`. |
| B5 (extra). Item dynamic properties and lore, on an item in a chest | Item dynamic properties are private per pack like the others; lore is shared. When B took the item out with `getItem`, set its own property and lore and put it back with `setItem`, A's hidden property survived. | `15_main_again.log`: `B\|b5\|read item=minecraft:diamond_sword spike:item=undefined itemIds=[] lore=["loreA"]`; `A\|b5\|after B rewrote the item: spike:item="fromA" itemIds=["spike:item"] lore=["loreA","loreB"]`. |

## C. Registries shared between packs

| Question | Answer | Evidence |
| --- | --- | --- |
| C1. Custom commands from two packs in one namespace | Different names work: A's `spike:alpha` and B's `spike:beta` both register and run, from the console and from another pack's `runCommand`; the bare names `alpha` and `beta` also resolve. The same name in a second pack throws, and the first pack in the pack order keeps the command (A in order A, B, C; B in order B, A, C). `runCommand` on another pack's custom command runs its handler synchronously, before `runCommand` returns, but the caller only gets `successCount`, not the handler's message. The handler runs in restricted execution: a scoreboard write throws, while `sendScriptEvent` and the handler pack's own `world.setDynamicProperty` work. A string parameter carried 32,767 characters. `/reload` re-runs registration but refuses new or changed commands. | `B\|c1\|registerCommand spike:same THROW\|CustomCommandError: Custom Command 'spike:same' was already registered.`; console `spike:same handled by pack A` (main), `spike:same handled by pack B` (swap); `B\|c1\|rpc handler payloadLen=32767 tick=7429 scoreboard.setScore THROW ReferenceError: Native function [ScoreboardObjective::setScore] cannot be used in restricted execution.; sendScriptEvent OK; world.setDynamicProperty OK` printed before `A\|c1\|rpc n=32767 runCommand returned successCount=1`; after `reload`: `Custom Command reload failed, cannot change parameters for 'spike:rpc' during reload.` |
| C2. Custom block components across packs | Components are global by name. B's block `spike:block_b` using A's `spike:comp` ran A's `onPlace` (from `/setblock`) and `onTick`, with the parameters from B's JSON; A's block using B's component ran B's handler. The same component name registered by a second pack throws, and the first pack in the pack order keeps it. A block that names a component no pack registered fails to load completely, and `/setblock` then rejects its name. With B absent, A's block that uses B's component failed the same way. Block definitions are parsed after every pack's `startup` handler has run. | `A\|c2\|spike:comp onPlace block=spike:block_b at=4,100,4 params={"from":"B-json"}`, `A\|c2\|spike:comp onTick#1 block=spike:block_b`; `B\|c2\|spike:compb onPlace block=spike:block_a`; `B\|c2\|registerCustomComponent spike:dupcomp THROW\|BlockCustomComponentAlreadyRegisteredError: Block custom component 'spike:dupcomp' was already registered.`; `ERROR] [Blocks] ... spike:block_orphan \| components \| spike:nobody \| child 'spike:nobody' not valid here.` then `Block definition parsing failed`; `Syntax error: Unexpected "spike:block_orphan"`; startup lines at 16:01:52:586 to :588, block errors at 16:01:52:613. |
| C3. Which pack's script runs first; does `startup` fire in every pack? | The order of `world_behavior_packs.json`, which is also the Pack Stack index. All top-level code runs first, in that order, then every `startup` handler in that order, then every `worldLoad` handler in that order. Swapping the list swapped the order; 33 packs ran N01 to N33 in list order. `startup` fired in every pack (A, B, C, DEP, BASE). `/reload` re-runs top level, `startup` and `worldLoad` in every pack. | `01_main.log`: `Pack Stack - [00] spike_a`, `[01] spike_b`, `[02] spike_c`; `A\|toplevel` 16:01:52:500, `B\|toplevel` :544, `C\|toplevel` :586, then `A\|startup`, `B\|startup`, `C\|startup`; `02_swap.log`: `[00] spike_b`, `B\|toplevel` before `A\|toplevel`. |

## D. Content shared between packs (behavior side)

| Question | Answer | Evidence |
| --- | --- | --- |
| D1. A's loot table references B's table; B present or absent; same path in both packs | With B present, A's `spike_a/main` dropped a stick and B's 3 diamonds. With B absent it dropped only the stick: the missing reference gives nothing, with no content log error at load or at roll, and `getLootTable("spike_b/extra")` returns `undefined`. When both packs ship `loot_tables/spike_shared/extra.json`, the first pack in `world_behavior_packs.json` wins and replaces the other file whole: in order A, B, A's empty placeholder won (0 items); in order B, A, B's 5 emeralds won. A direct `/loot` of the path and a `loot_table` entry in another table resolve to the same winning file. | Order A, B: console `2 items were dropped.` and `A\|d1\|item entities ... [minecraft:stickx1,minecraft:diamondx3]`; `spike_shared/extra -> (nothing)`, `0 items were dropped.`; order B, A: `spike_shared/extra -> minecraft:emeraldx5`, `spike_a/main2 -> minecraft:stickx1,minecraft:emeraldx5`; B absent (`03_a_script.log`): `spike_a/main -> minecraft:stickx1`, `spike_b/extra getLootTable=undefined`, `1 items were dropped.` |
| D2. Same item or entity identifier in two packs | The first pack in `world_behavior_packs.json` wins. Items log a warning; entities log nothing. | Order A, B: `spike:dup maxAmount=7`, `spike:dupe health effectiveMax=7 families=["from_a","spike"]`, `WARN] [Item] Item 'spike:dup' has already been overridden by a pack higher in the pack stack!`; order B, A: `maxAmount=13`, `effectiveMax=13 families=["from_b","spike"]`. |
| D3. B depends on A's header UUID and only B is listed | Here B is spike_dep and A is spike_base. BDS loaded A as well and placed it below B (`[00] spike_dep`, `[01] spike_base`), with no message, and did not change `world_behavior_packs.json`. With A missing from the folder, B loaded alone with no error or warning. A dependency does not change script order: the dependent pack, listed first, ran its top level, `startup` and `worldLoad` before the pack it depends on, both when only it was listed and when both were. | `06_dep_only.log`: `Pack Stack - [00] spike_dep`, `[01] spike_base`, `DEP\|toplevel` 16:10:41:460 before `BASE\|toplevel` :496; `07_dep_missing.log`: only `[00] spike_dep`, no error lines; `08_dep_both.log`: `DEP\|toplevel` :227 before `BASE\|toplevel` :258. |

## E. Cost of many script packs

Each trivial pack subscribes to `scriptEventReceive` and runs an empty `runInterval` every 20 ticks. Memory is that of the spike `bedrock_server.exe`, read 60 seconds after "Server started"; tick time is measured by spike_n01 over 600 ticks.

| Packs | Working set | Private bytes | Wall ms per tick (mean / max) | First to last top-level line |
| --- | --- | --- | --- | --- |
| none | 353.3 MB | 272.9 MB | not measured (no script) | |
| 1 trivial | 384.3 MB | 283.8 MB | 50.01 / 65 | |
| 10 trivial | 465.5 MB | 366.6 MB | 50.00 / 73 | 225 ms |
| 33 trivial | 686.0 MB | 591.1 MB | 49.98 / 64 | 786 ms |
| 33, each importing a 1 MB data module, default settings | did not start (see below); 745.3 MB at the stall | 688.3 MB at the stall | | 30 packs in 4.25 s, then nothing |
| 33, each importing a 1 MB data module, `script-watchdog-memory-limit=2000` | 969.4 MB | 884.5 MB | 49.95 / 65 | 4.45 s |

| Question | Answer | Evidence |
| --- | --- | --- |
| E1. 1, 10 and 33 trivial script packs | Each additional trivial script pack added about 9.4 MB of working set and 9.6 MB of private memory (1 to 33 packs); the first one added 31 MB of working set over no packs. Idle packs cost no measurable tick time. Loading took about 25 ms per pack. | `RESULT n33 working_set_MB=686.0 private_MB=591.1`; `SPIKE\|N01\|e\|wall_ms_per_tick n=600 min=35 median=47 mean=49.98 p95=63 max=64`; `12_n33.log`: `N01\|toplevel` 16:17:41:853, `N33\|toplevel` 16:17:42:639. |
| E2. 33 packs each importing a 1 MB generated object literal | With default settings the server never finished starting. Packs 1 to 30 loaded in 4.25 s; pack 31's module evaluation then used one full CPU core for almost six minutes with no output, and the server did not act on `stop`. About 30 s after `stop` the log printed `[spike_n31] InternalError: interrupted`, and the process had to be killed by PID. No script memory warning was printed, although the default warning threshold is 100 MB. The server's defaults include `script-watchdog-memory-limit=250` ("Saves and shuts down the world when the combined script memory usage exceeds the given threshold (in megabytes)"). With that limit raised to 2000 the same packs started in 5.8 s, so the stall comes from that limit; about 8 MB of script memory per module times 30 modules is near 250 MB (an estimate). With the limit raised, each 1 MB module added about 8.6 MB of working set and 8.9 MB of private memory, and tick time stayed at 50 ms. | `13_n33big_hung.log`: last line before `stop` is `SPIKE\|N30\|toplevel` 16:19:48:387, then `ERROR] [Scripting] [spike_n31] InternalError: interrupted at <anonymous> (@minecraft/server:2)` at 16:25:34; CPU sample: 4.92 s of CPU in 5 s; `14_n33big_limit2000.log`: `N33\|toplevel` 16:26:01:149, `Server started.` 16:26:01:990; `RESULT n33big_limit2000 working_set_MB=969.4 private_MB=884.5`. |

## F. Resource packs (measured on the client, 7 Dec 2026)

Measured with `tools/split/rp_probe/make.py`: a pack pair beside Vanilla on BDS 1.26.52, joined from the Windows client
26.65, the probe's resource pack listed first and then second in `world_resource_packs.json`. Captures are
`captures/rp_*.png` (git-ignored).

- **Everything merged.** In both orders the probe's new item icon (`item_texture.json`), its block's texture
  (`terrain_texture.json`) cycling through its frames (`flipbook_textures.json`), its item and block names (`.lang`) and
  its HUD label (`ui/_ui_defs.json` naming a new file, inserted into `hud_screen.json`'s `root_panel` with
  `insert_back`) all showed, and so did all of Cobblemon's: its starter form, party HUD, items, blocks and names.
- **The first resource pack in the list is the higher one.** Listed first, the probe won all three collisions: the
  Poke Ball's icon short name `poke_ball`, its name key `item.cobblemon:poke_ball.name`, and the terrain short name
  `cobblemon_block_wood_apricorn_planks`. Listed second, Cobblemon won all three. The same rule as behavior packs
  (sections C and D).
- Not seen: `sound_definitions.json`, `sounds.json` and `blocks.json` (a block's sound) were in the probe and raised no
  content log error, but nothing on screen shows them.
- Unrelated to merging: `/give`'s chat line shows the raw keys (`item.probe:icon_new`, `item.cobblemon:poke_ball.name`)
  while the hotbar shows the names, for Cobblemon's items as for the probe's.

The research below stands; the table's merge column is now measured for every row but the three not seen.

### F as researched before the measurement

These answers come from documentation; no client was run. Which of two resource packs counts as "higher" was not measured. For behavior packs, the first pack in the world's list won every conflict in sections C and D.

| File | Merged or replaced | Source |
| --- | --- | --- |
| `textures/item_texture.json` | Merged. Entries in `texture_data` combine across packs; a higher pack's entry replaces a lower pack's entry with the same short name. | Microsoft Learn, Overwriting Vanilla Assets, "Catalog File" list; wiki.bedrock.dev, Overwriting Assets, "Overwriting via Reference File" (its sugar example merges with vanilla and overrides one short name) |
| `textures/terrain_texture.json` | Merged, per short name. | Same two pages |
| `sounds/sound_definitions.json` | Merged, per sound name. | Same two pages |
| `sounds.json` | Merged. | Same two pages |
| `blocks.json` | Merged per block identifier, by inference: Microsoft's page tells creators to change a vanilla block's textures by adding entries to `RP/blocks.json`, which only works if the file merges with vanilla's, but neither page puts it in its list of merged files. | Microsoft Learn, Overwriting Vanilla Assets, "Overwriting Blocks"; Microsoft Learn, Add-Ons Reference: blocks.json |
| `texts/en_US.lang` | Merged per translation key; a higher pack's value for a key wins. | Both pages list "All language files" as merged. Microsoft's cooperative add-on guidelines say not to override the words of vanilla strings through `.lang` files. |
| `textures/flipbook_textures.json` | Merged. | Both pages list it |
| `ui/_ui_defs.json` | Merged. Each pack lists only its own new UI files. | wiki.bedrock.dev, Intro to JSON UI, "UI Defs": "You don't need to reference vanilla files nor other third-party JSON UI files, as it automatically gets merged with other packs."; Microsoft Learn, JSON UI Documentation: ui_defs |
| `ui/server_form.json` and other JSON UI files | Merged element by element and property by property, not replaced as a file. A pack may give only `"shadow": false` for a vanilla element and keep the rest of it. A property given by a higher pack replaces that property whole, so redefining an array such as `controls` drops what lower packs put there. `modifications` operations (`insert_back`, `insert_front`, `insert_after`, `insert_before`, `move_*`, `swap`, `replace`, `remove`) can target elements defined by lower packs, including other add-ons. For server forms, each pack inserts its own uniquely named factory into `main_screen_content` with `insert_back` and shows its form only for titles it recognizes, so several packs' forms can coexist. | wiki.bedrock.dev, JSON UI Best Practices: "The changes you make are strategically merged with the vanilla UI" and "Modifications using the modifications array are strategically merged with the vanilla UI, and any other packs you are using"; Intro to JSON UI, "Modifications": "modify previously existing JSON UI elements from other packs"; Modifying Server Forms. Microsoft's cooperative add-on guidelines say "Do not override UI files". |

Pages read for this section:

- <https://learn.microsoft.com/en-us/minecraft/creator/documents/overwritingassets>
- <https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blocksjsonfilestructure>
- <https://learn.microsoft.com/en-us/minecraft/creator/reference/content/jsonuireference/examples/jsonuicomponents/ui_defs>
- <https://learn.microsoft.com/en-us/minecraft/creator/documents/practices/guidelinesforbuildingcooperativeaddons>
- <https://wiki.bedrock.dev/concepts/overwriting-assets>
- <https://wiki.bedrock.dev/json-ui/json-ui-intro>
- <https://wiki.bedrock.dev/json-ui/best-practices>
- <https://wiki.bedrock.dev/json-ui/modifying-server-forms>

## Design consequences

1. Script events can carry the API. They reach every pack in the tick they are sent, in order, and size is no constraint (4,194,304 characters went through). Every unfiltered subscriber sees every event, so the core and each add-on should subscribe with `{ namespaces: [...] }` limited to their own API namespace.
2. A request and its reply complete in the same tick but never inside the call, so the API has to be asynchronous: callbacks or promises that resolve when the reply event arrives.
3. Nothing can be sent before `worldLoad`. Every pack's top-level code runs before any pack's `worldLoad`, so a handshake works in any pack order: subscribe at the top level, then send "hello" or "ready" from `worldLoad`.
4. An add-on cannot read the core's dynamic properties (world, entity or item), and the core cannot read an add-on's. Shared Pokemon state has to be exposed by the core through events, or mirrored into entity properties, tags or scoreboards, which every pack can read and write.
5. The core's behavior pack header UUID must never change: all of its dynamic properties are stored under it, and a new UUID starts empty (the old data returns only if the old UUID comes back). The script module UUID can change.
6. Entity properties are the only per-entity state every pack can read. An entity type has at most 32, the core defines all of them (an add-on cannot add properties to the core's entities), and going over 32 removes every property of that entity with only a content log error. Writes land at the end of the tick, and any pack can write them, so the core should treat them as a published copy of its own state and not as its source of truth.
7. Add-ons may move Poke Ball items between containers without destroying the core's item data, but they cannot read it. Data an add-on needs from an item has to come from the core or from lore.
8. Custom commands do not reserve a namespace: two packs can both register under `cobblemon:`, the first registrant of a name wins and the other pack throws. Add-ons should register commands under their own namespace. A custom command can act as a synchronous call into the core, but it returns no data and its handler cannot write scoreboards, so it does not replace events.
9. Block custom components are global by name, so an add-on block can use a component the core registers. If the core is missing, that add-on block fails to load entirely; add-ons that use core components need the core present, and the second registrant of a name throws.
10. Pack order decides every collision (entity and item identifiers, files at the same path, command and component names): the first pack in `world_behavior_packs.json` wins. Add-ons must not reuse the core's identifiers or paths, and the core cannot rely on its position in the list.
11. Loot tables cannot be extended by shipping a file at the core's path; the winner replaces the file whole. A `loot_table` entry that points at a missing table yields nothing and logs nothing, so the core can reference an optional table at a path that only an add-on ships. The core must not ship a placeholder at that path: if the core is listed above the add-on, the placeholder hides the add-on's table.
12. A manifest dependency enforces nothing on BDS: a missing core is ignored silently and the core's scripts do not run first. An add-on has to detect the core at run time, for example by waiting a few ticks after `worldLoad` for the core's "ready" event.
13. Every script pack costs about 9.4 MB of server memory even when idle, and script heap counts against a 250 MB limit shared by all packs on BDS by default. Reaching that limit during startup hung this server and did not shut it down. A 1 MB object literal costs about 8.6 MB, so large tables such as species data should exist once, in the core, with add-ons querying the core.
14. At API rates throughput is no limit: 2,000 events of 1 KB per tick fit in a tick with three subscribers. The cost is about 22 microseconds per event at three subscribers, so high-frequency traffic should still be batched.
15. On the resource side, an add-on's textures, sounds, translation keys and UI elements merge with the core's as long as their names differ; same names collide and the higher pack wins. Changes to server form UI have to go through `modifications` with unique element names, and Microsoft's cooperative guidelines advise add-ons not to override UI files at all.

## Not determined

- Resource pack merging (section F) and which resource pack counts as higher were measured on the client on 7 Dec 2026: merged by key, the first listed is higher.
- Whether the client (local worlds and Realms) has the same 250 MB script memory limit and the same stall at the limit was not tested.
- How much of a trivial pack's 9.4 MB counts as script memory toward that limit is not known; 33 trivial packs started under the default limit, so it is not most of it.
- Item custom components (`itemComponentRegistry`) were not tested; they are expected to match block components.
- The longest string a custom command parameter accepts was not searched; 32,767 characters worked.
- Event cost with more than three subscribed packs was not measured.
