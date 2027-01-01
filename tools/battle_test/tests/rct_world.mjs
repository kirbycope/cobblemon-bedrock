// Radical Cobblemon Trainers in the world: the full series graph and its stepped level cap, a trainer's own record
// against a player (rematches), the cooldown growth, RCT's dialogue by context, the spawner's weights and biome rules,
// the loot's defeat count and the level cap as the score Cobblemon reads (the rctmod add-on's rct.js and rct_world.js)
import { readFileSync } from "node:fs";
import { M, mon, battle, check, addonMod, textOf } from "../harness.mjs";
import { system, world } from "../stub_server.mjs";

// rct.js imports rct_world.js from the same copy, so both are the same instances here
const R = await addonMod("rctmod", "rct.js");
const W = await addonMod("rctmod", "rct_world.js");
const { RCT_TRAINERS, RCT_TRAINER_IDS, RCT_TYPES, RCT_DIALOG, RCT_BIOMES, RCT_LOOT, RCT_SPAWN } = await addonMod("rctmod", "rct_trainers.js");

// a stand-in player: its dynamic properties, a party of one Pokemon at a level
function player(series, defeats = {}, level = 10) {
    const store = new Map([["cobblemon:rct_series", series], ["cobblemon:rct_defeats", JSON.stringify(defeats)]]);
    return { id: "p1", name: "Tester", isValid: true, level, getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)), sendMessage() { }, playSound() { } };
}
// a stand-in trainer entity: the property is the trainer's index, its record a dynamic property
function trainer(id) {
    const store = new Map(), n = RCT_TRAINER_IDS.indexOf(id);
    return { id: `npc-${id}`, typeId: "cobblemon:rct_trainer", isValid: true, nameTag: "", location: { x: 0, y: 64, z: 0 }, getProperty: () => n, setProperty() { },
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)), triggerEvent() { } };
}
// rct.js's own hooks ask Cobblemon for the party, which nothing answers here; the level cap and the requirements need
// only the player, and gymCanBattle takes the party as an argument
W.initRctWorld({ level: () => 1, series: R.rctSeries, levelCap: R.rctLevelCap, unlocked: R.rctUnlocked, next: R.rctNext, canBattle: () => null, startBattle() { }, inBattle: () => false });

{
    const all = RCT_TRAINER_IDS.length, withTeams = RCT_TRAINER_IDS.filter((id) => RCT_TRAINERS[id].team.length).length;
    check("RCT's trainers are all in the table, nearly every one with a team", all > 1500 && withTeams > all - 10, `${withTeams} of ${all}`);
    check("a trainer with no series belongs to every series, a leader to its own", R.rctInSeries("leader_brock_019e", "radicalred") && !R.rctInSeries("leader_brock_019e", "bdsp")
        && RCT_TRAINER_IDS.some((id) => !RCT_TRAINERS[id].series.length && R.rctInSeries(id, undefined) && R.rctInSeries(id, "unbound")));
    check("Brock's Radical Gyms data: no natural spawning, three wins at most", RCT_TRAINERS.leader_brock_019e.swf === 0 && RCT_TRAINERS.leader_brock_019e.maxWins === 3);
    check("types carry RCT's names, symbols and colours", RCT_TYPES.leader.name === "Leader" && RCT_TYPES.leader.symbol === "[L]" && RCT_TYPES.leader.colour === "a" && RCT_TYPES.e4.colour === "3");
    check("a leader's name is green, a champion's purple", W.rctName("leader_brock_019e").startsWith("§aLeader Brock") && W.rctName("champion_terry_01b8").startsWith("§5"));
}
{
    // the series graph: the cap climbs in steps through Radical Red's key trainers, not leader to leader
    const fresh = player("radicalred");
    const cap0 = R.rctLevelCap(fresh), next0 = R.rctNext(fresh);
    check("a fresh Radical Red player faces Brock first, at the initial cap of 15", next0.includes("leader_brock_019e") && cap0 === 15, `${cap0} ${next0.join(",")}`);
    const afterBrock = player("radicalred", { leader_brock_019e: 1 });
    const cap1 = R.rctLevelCap(afterBrock), next1 = R.rctNext(afterBrock);
    check("after Brock the next key trainer is not Misty yet (Archer and the rival come first)", !next1.includes("leader_misty_019f") && next1.length > 0, next1.join(","));
    check("so the cap rises in a step below Misty's level", cap1 >= cap0 && cap1 < RCT_TRAINERS.leader_misty_019f.level, `${cap1} < ${RCT_TRAINERS.leader_misty_019f.level}`);
    check("Misty is unlocked once one of Terry's three first teams is beaten", !R.rctUnlocked(afterBrock, "leader_misty_019f") && R.rctUnlocked(player("radicalred", { leader_brock_019e: 1, rival_terry_014d: 1 }), "leader_misty_019f"));
    check("the initial cap of 15 before a series (RCT's empty series), none in Freeroam", R.rctLevelCap(player(undefined)) === 15 && R.rctLevelCap(player("freeroam")) === 100,
        `${R.rctLevelCap(player(undefined))} ${R.rctLevelCap(player("freeroam"))}`);
    const graph = R.rctGraph("radicalred"), everyone = player("radicalred", Object.fromEntries(graph.map((id) => [id, 1])));
    check("the series is done once every key trainer is beaten, and the cap is 100", graph.length > 14 && !R.rctSeriesDone(fresh) && R.rctSeriesDone(everyone) && R.rctLevelCap(everyone) === 100, String(graph.length));
    check("bdsp and unbound have graphs of their own", R.rctGraph("bdsp").length > 5 && R.rctGraph("unbound").length > 5 && !R.rctGraph("bdsp").includes("leader_brock_019e"));
    // the three Champion Terry teams are siblings (one group of a later requirement), so beating one counts for the others
    check("Terry is key only once the Elite Four are beaten", !R.rctNext(fresh).includes("champion_terry_01b8") && R.rctNext(player("radicalred", Object.fromEntries(graph.filter((id) => !id.startsWith("champion_terry")).map((id) => [id, 1])))).includes("champion_terry_01b8"));
}
{
    // TrainerMob.canBattleAgainst as the port asks it: the entity's own record, the series, the requirements
    const brock = trainer("leader_brock_019e"), p = player("radicalred");
    check("a trainer in no series refuses with wrong_series", R.gymCanBattle(player(undefined), brock) === "wrong_series");
    check("Misty names the leader requirement first", R.gymCanBattle(player("radicalred"), trainer("leader_misty_019f")).startsWith("missing_required_trainer"));
    W.addRecord(brock, p, 0, 1);
    check("a trainer beaten by the player (its own record) says trainer_lost", R.gymCanBattle(p, brock) === "trainer_lost" && W.record(brock, p)[1] === 1);
    const fresh = trainer("leader_brock_019e");
    check("a fresh Brock, called back by the button, battles a player who beat another", R.gymCanBattle(p, fresh) !== "trainer_lost" && R.gymCanBattle(p, fresh) !== "wrong_series");
    W.addRecord(fresh, p, 3, 0);
    check("three wins over the player (Radical Gyms' maxTrainerWins) and it says trainer_won", R.gymCanBattle(p, fresh) === "trainer_won");
    const agatha = trainer("elite_four_agatha_0054"), done = player("radicalred", Object.fromEntries(R.rctGraph("radicalred").filter((id) => !id.startsWith("champion")).map((id) => [id, 1])));
    // the stub player has no party, so the answer here is missing_pokemon, past the record, series and requirement checks
    check("Agatha's rematch team can still be fought once her first was beaten", R.gymCanBattle(done, agatha) === "missing_pokemon", String(R.gymCanBattle(done, agatha)));
    check("every refusal has RCT's lines to speak", ["trainer_busy", "trainer_lost", "trainer_won", "on_cooldown", "player_busy", "wrong_series", "missing_required_trainer_leader", "over_level_cap", "missing_pokemon", "on_battle_start", "on_battle_won", "on_battle_lost"].every((c) => RCT_DIALOG[c]?.length >= 16));
    check("rctLine draws one of them", RCT_DIALOG.on_battle_start.includes(W.rctLine("on_battle_start", "x")) && W.rctLine("no_such_context", "fallback") === "fallback");
}
{
    // TrainerMob.finishBattle: the rest grows with each battle in a row and wears off afterwards (no player given, so
    // only the rest is taken, not the record that would answer trainer_lost first)
    const npc = trainer("leader_erika_01a1"), p = player("radicalred", { leader_brock_019e: 1 });
    const battle = { gym: { npc, won: true, id: "leader_erika_01a1" }, player: p, doubles: false, foe: {} };
    system.currentTick = 1000;
    R.finishBattle(undefined, battle.gym.npc, battle.gym.id, true);
    check("after one battle the trainer rests 240 ticks", R.gymCanBattle(p, npc) === "on_cooldown" && (system.currentTick = 1239, R.gymCanBattle(p, npc) === "on_cooldown") && (system.currentTick = 1240, R.gymCanBattle(p, npc) !== "on_cooldown"));
    system.currentTick = 1240; R.finishBattle(undefined, battle.gym.npc, battle.gym.id, true);   // straight away again: 240 + the extra 240
    system.currentTick = 1240 + 479;
    const stillResting = R.gymCanBattle(p, npc) === "on_cooldown";
    system.currentTick = 1240 + 480;
    check("the next battle in a row rests 480, the extra carried over", stillResting && R.gymCanBattle(p, npc) !== "on_cooldown");
    system.currentTick = 1240 + 480 + 10000;   // long after: the extra has worn off
    R.finishBattle(undefined, battle.gym.npc, battle.gym.id, true); system.currentTick += 241;
    check("the extra wears off a tick at a time once the rest is over", R.gymCanBattle(p, npc) !== "on_cooldown");
    const lost = { gym: { npc: trainer("leader_koga_01a2"), won: false, id: "leader_koga_01a2" }, player: p, doubles: false, foe: {} };
    R.finishBattle(lost.player, lost.gym.npc, lost.gym.id, lost.gym.won);
    check("a battle the player lost is a win on the trainer's record", W.record(lost.gym.npc, p)[0] === 1);
    const winner = player("radicalred"), brock = trainer("leader_brock_019e");
    winner.onScreenDisplay = { setTitle() { } };
    R.finishBattle(winner, brock, "leader_brock_019e", true);
    check("a win counts the defeat, marks the entity's record and moves the cap score on", R.rctDefeats(winner).leader_brock_019e === 1 && W.record(brock, winner)[1] === 1
        && world.scoreboard.getObjective("cobblemon_api.level_cap")?.getScore(winner) === R.rctLevelCap(winner) && R.rctLevelCap(winner) > 15, String(R.rctLevelCap(winner)));
    system.currentTick = 0;
}
{
    // TrainerSpawner's numbers
    const brock = RCT_TRAINERS.leader_brock_019e, generic = RCT_TRAINER_IDS.map((id) => RCT_TRAINERS[id]).find((t) => !t.series.length && t.swf === 1 && t.team.length);
    check("a key trainer at the player's level weighs 64 times its factor", Math.abs(W.spawnWeight({ ...generic, level: 20 }, true, 20) - 26 * 64) < 1e-9);
    // at player level 20 the allowance is max(4, 25 * 20 / 100) = 5 levels either way
    check("a trainer too far in level weighs nothing, the allowance scaling with the player's level (never under 4)", W.spawnWeight({ ...generic, level: 30 }, false, 20) === 0 && W.spawnWeight({ ...generic, level: 25 }, false, 20) > 0 && W.spawnWeight({ ...generic, level: 26 }, false, 20) === 0
        && W.spawnWeight({ ...generic, level: 9 }, false, 5) > 0 && W.spawnWeight({ ...generic, level: 10 }, false, 5) === 0);
    check("Brock's weight factor of 0 keeps him out of the wild", W.spawnWeight(brock, true, 14) === 0);
    check("the Trainer Spawner block's direct chance is 0.42 for a key trainer at level, a quarter of it otherwise",Math.abs(W.spawnChance({ ...generic, level: 20 }, true, 20) - 0.42) < 1e-9 && Math.abs(W.spawnChance({ ...generic, level: 20 }, false, 20) - 0.105) < 1e-9);
    check("biome tags map to Bedrock biomes: a mountain trainer spawns in jagged peaks, not in the Nether", W.biomeOk(brock, "minecraft:jagged_peaks") && !W.biomeOk(brock, "minecraft:nether_wastes") && !W.biomeOk(brock, "minecraft:plains"));
    check("a trainer with no whitelist spawns anywhere not blacklisted", W.biomeOk({ biomes: [], noBiomes: ["is_nether"] }, "minecraft:plains") && !W.biomeOk({ biomes: [], noBiomes: ["is_nether"] }, "minecraft:crimson_forest"));
    check("RCT_BIOMES knows the tags the trainers use", ["is_plains", "is_cold", "is_end", "has_structure/end_city", "is_peak"].every((t) => RCT_BIOMES[t]?.length > 0) && RCT_BIOMES.is_peak.includes("minecraft:stony_peaks"));
    check("a trainer with no series spawns for a player in any series or none", W.inSeries(generic, undefined) && W.inSeries(generic, "bdsp") && !W.inSeries(brock, undefined) && W.inSeries(brock, "radicalred"));
    // Radical Gyms' own leader files carry no signature item, so the gym leaders cannot be attuned; Terry and the rest can
    check("signature items attune the Trainer Spawner: Terry's is a Life Orb, the gym leaders have none", RCT_TRAINERS.champion_terry_01b8.sig === "cobblemon:life_orb" && RCT_TRAINERS.leader_brock_019e.sig === null && RCT_TRAINER_IDS.filter((id) => RCT_TRAINERS[id].sig).length > 100);
}
{
    // TrainerSpawner.nextPos, isUnique and attemptSpawnFor(player), the Trainer Spawner block's reach, and the despawns
    const random = Math.random;
    // a column of air with solid floors at the heights given; heights the world cannot reach throw, as getBlock does
    const column = (floors, ceiling = Infinity) => {
        const block = (y) => { if (y >= ceiling) throw new Error("out of bounds"); return { y, isAir: !floors.includes(y), isLiquid: false, above: () => block(y + 1) }; };
        return { id: "overworld", getBlock: ({ y }) => block(y) };
    };
    // the draws: two for each axis's offset, then the coin for which end the column is scanned from
    Math.random = () => 0.3;
    const down = W.nextPos(column([40, 80]), { x: 0, y: 60, z: 0 });
    Math.random = () => 0.7;
    const up = W.nextPos(column([40, 80]), { x: 0, y: 60, z: 0 });
    check("nextPos scans from 30 above down on one coin, finding the higher ground", down?.y === 81 && down.x === -37.5, JSON.stringify(down));
    check("and from 30 below up on the other, finding the lower ground", up?.y === 41 && up.x === 56.5, JSON.stringify(up));
    Math.random = () => 0.3;
    check("a height the world cannot reach is passed over, not the end of the scan", W.nextPos(column([40], 70), { x: 0, y: 60, z: 0 })?.y === 41);
    check("ground 29 above is out of the scan (its body would reach past 30), 28 above is in", W.nextPos(column([89]), { x: 0, y: 60, z: 0 }) === undefined && W.nextPos(column([88]), { x: 0, y: 60, z: 0 })?.y === 89);
    Math.random = random;
    check("nextPos makes one draw: attemptSpawnFor's 8 retries are all there are", RCT_SPAWN.retries === 8 && !String(W.nextPos).includes("retries"));

    // isUnique: AABB.ofSize(pos, 2r, 2r, 2r) reaches r = 500 blocks either way, not 1000
    const id = RCT_TRAINER_IDS.find((t) => RCT_TRAINERS[t].team.length && RCT_TRAINERS[t].swf > 0), dim = { id: "overworld" };
    const at = (x) => Object.assign(trainer(id), { dimension: dim, location: { x, y: 64, z: 0 } });
    check("a trainer of the same identity 400 blocks off stops another; 600 off does not", !W.unique(id, dim, { x: 0, y: 64, z: 0 }, [at(400)]) && W.unique(id, dim, { x: 0, y: 64, z: 0 }, [at(600)]));

    // attemptSpawnFor(player): the candidate drawn spawns with no computeChance roll after it
    const spawned = [];
    const world = { ...column([63]), getBiome: () => ({ id: "minecraft:plains" }),
        spawnEntity: (type, where) => { const npc = Object.assign(trainer(id), { location: where }); spawned.push(npc); return npc; } };
    const hiker = { ...player(undefined), dimension: world, location: { x: 0, y: 64, z: 0 } };
    W.initRctWorld({ level: () => 20, series: () => undefined, levelCap: () => 100, unlocked: () => true, next: () => [], canBattle: () => null, startBattle() { }, inBattle: () => false });
    Math.random = () => 0.5;   // under the 0.85 global chance, over any non-key trainer's computeChance (0.105 at most)
    const npc = W.attemptSpawnFor(hiker, []);
    Math.random = random;
    check("attemptSpawnFor spawns the trainer it draws, with no computeChance roll after (that roll is the spawner block's)", !!npc && spawned.length === 1 && W.isWild(npc) && npc.location.y === 64, `${spawned.length}`);

    // the Trainer Spawner's players: within 46.67 blocks of its box, none if the nearest is within 1.41 of its centre
    const p = (x, y = 64.5) => ({ location: { x, y, z: 0.5 } }), block = { x: 0, y: 64, z: 0 };
    check("the spawner's reach is 46.67 blocks (two thirds of the 70 a wild trainer spawns within)", Math.abs(RCT_SPAWN.spawnerMax - 70 * 2 / 3) < 1e-9
        && W.spawnerPlayers(block, [p(47.5)]).length === 1 && W.spawnerPlayers(block, [p(48)]).length === 0 && W.spawnerPlayers(block, [p(30), p(-50)]).length === 1);
    check("a player 1.5 blocks off is served (the minimum is 1.41, not 2); one within 1.41 stops it for all", W.spawnerPlayers(block, [p(2)]).length === 1 && W.spawnerPlayers(block, [p(1.5), p(20)]).length === 0);

    // shouldDespawn: 600 ticks with no player within 128 blocks, looked at every 20; checkDespawnIfUnseen: line of sight
    // within 128 every 40 ticks, gone once unseen for more than 6000
    const stand = (players, wall) => {
        const npc = Object.assign(trainer(id), { removed: false, remove() { this.removed = true; }, getHeadLocation: () => ({ x: 0, y: 65.6, z: 0 }) });
        npc.rays = [];
        npc.dimension = { id: "overworld", getPlayers: () => players, getBlockFromRay: (from, dir, opts) => { npc.rays.push(opts); return wall ? { typeId: "minecraft:stone" } : undefined; } };
        return npc;
    };
    const watcher = (x) => ({ dimension: { id: "overworld" }, location: { x, y: 64, z: 0 }, getHeadLocation: () => ({ x, y: 65.6, z: 0 }) });
    const alone = stand([]);
    let gone = 0;
    for (let n = 0; n < 29; n++) if (W.despawnFar(alone, 20)) gone++;
    const before = alone.removed;
    W.despawnFar(alone, 20);
    check("a trainer with no player within 128 blocks goes after 600 ticks, not before", !before && gone === 0 && alone.removed && RCT_SPAWN.despawnDistance === 128 && RCT_SPAWN.despawnTicks === 600);
    const visited = stand([]);
    for (let n = 0; n < 20; n++) W.despawnFar(visited, 20);
    visited.dimension.getPlayers = () => [watcher(10)]; W.despawnFar(visited, 20);
    visited.dimension.getPlayers = () => [];
    for (let n = 0; n < 20; n++) W.despawnFar(visited, 20);
    check("a player coming near starts the 600 over", !visited.removed);
    const walled = stand([watcher(20)], true);
    walled.setDynamicProperty("cobblemon:rct_near", 1000);
    W.despawnUnseen(walled, 7000);
    const kept = !walled.removed;
    W.despawnUnseen(walled, 7001);
    check("a trainer no player can see goes once unseen for more than 6000 ticks", kept && walled.removed && RCT_SPAWN.despawnUnseen === 6000 && RCT_SPAWN.unseenInterval === 40);
    check("the look is a ray that stops at solid blocks only, not liquids or grass", walled.rays.length > 0 && walled.rays.every((o) => o.includeLiquidBlocks === false && o.includePassableBlocks === false && Math.abs(o.maxDistance - 20) < 1e-9));
    const seen = stand([watcher(20)], false);
    seen.setDynamicProperty("cobblemon:rct_near", 1000);
    W.despawnUnseen(seen, 7001);
    const far = stand([watcher(129)], false);
    far.setDynamicProperty("cobblemon:rct_near", 1000);
    W.despawnUnseen(far, 7001);
    check("a player with a clear line within 128 blocks keeps it, one 129 off does not", !seen.removed && seen.getDynamicProperty("cobblemon:rct_near") === 7001 && far.removed);
    const leader = stand([watcher(20)], true);
    W.despawnUnseen(leader, 9000);
    check("a summoned leader from before (no lastTimeSeen) starts its count rather than going", !leader.removed && leader.getDynamicProperty("cobblemon:rct_near") === 9000);
    // shouldBeSaved: a wild trainer that comes back with its chunk goes; a leader, a spawner's and one in a battle stay
    const back = (wild) => { const npc = Object.assign(stand([]), { typeId: W.TRAINER }); if (wild) npc.setDynamicProperty("cobblemon:rct_wild", true); return npc; };
    const saved = back(true), summoned = back(false), fighting = back(true);
    check("a wild trainer saved with its chunk goes as the chunk loads, as RCT saves none", W.dropSaved(saved) && saved.removed);
    check("a building's leader or a spawner's trainer stays as its chunk loads", !W.dropSaved(summoned) && !summoned.removed);
    W.initRctWorld({ inBattle: () => true });
    check("a wild trainer in a battle stays", !W.dropSaved(fighting) && !fighting.removed);
    W.initRctWorld({ inBattle: () => false });
    const behavior = JSON.parse(readFileSync(new URL("../../../development_behavior_packs/rctmod/entities/rct_trainer.behavior.json", import.meta.url), "utf8"));
    check("the trainer entity has no minecraft:despawn (no simulation edge): the script's despawns are the only ones", !JSON.stringify(behavior).includes("minecraft:despawn"));
    W.initRctWorld({ level: () => 1, series: R.rctSeries, levelCap: R.rctLevelCap, unlocked: R.rctUnlocked, next: R.rctNext, canBattle: () => null, startBattle() { }, inBattle: () => false });
}
{
    // the loot's defeat_count condition: an entry for the first defeat only
    const tables = Object.entries(RCT_LOOT.tables).filter(([, pools]) => pools.some((p) => p.entries.some((e) => e.d)));
    check("RCT's loot carries defeat_count conditions", tables.length > 0, tables.map(([t]) => t).join(" "));
    const [table] = tables[0] ?? [];
    if (table) {
        const random = Math.random; Math.random = () => 0;
        const first = R.rollRctLoot(table, 60, 0, [], 1), third = R.rollRctLoot(table, 60, 0, [], 3);
        Math.random = random;
        const gated = RCT_LOOT.tables[table].flatMap((p) => p.entries).filter((e) => e.d).map((e) => e.i);
        check("the gated item drops on the first defeat and not the third", first.some(([i]) => gated.includes(i)) && !third.some(([i]) => gated.includes(i)), `${first.map((d) => d[0])} | ${third.map((d) => d[0])}`);
    }
}
{
    // RCT's onExperienceGained: past the level cap the gain is cut to what reaches it, and the message says that much
    const a = mon("Raticate", { level: 14 }), p = player("radicalred"), lines = [];
    p.sendMessage = (t) => lines.push(textOf(t).replace(/§./g, ""));
    p.location = { x: 0, y: 0, z: 0 }; p.getComponent = () => ({ container: { size: 0, addItem() { } } }); p.onScreenDisplay = { setActionBar() { } };
    const b = battle(a, mon("Pidgey", { level: 5 }), { player: p });
    // a new player, with no score on the board yet (Bedrock's getScore throws for one) and no series: the sync still sets
    // the cap, RCT's initial 15 (PMC report 10895665: experience went uncapped while trainers refused the party)
    const newcomer = { ...player(undefined), id: "newcomer" };
    R.rctSyncCap(newcomer);
    let newScore; try { newScore = world.scoreboard.getObjective("cobblemon_api.level_cap")?.getScore(newcomer); } catch (e) { newScore = String(e.message); }
    check("a new player with no score gets the cap set, 15 before a series", newScore === 15, String(newScore));
    R.rctSyncCap(p);   // RCT keeps the cobblemon_api.level_cap score the core reads
    check("RCT's level cap is in the score", world.scoreboard.getObjective("cobblemon_api.level_cap")?.getScore(p) === R.rctLevelCap(p), `${world.scoreboard.getObjective("cobblemon_api.level_cap")?.getScore(p)} for ${R.rctLevelCap(p)}`);
    M.gainExperience(b, a, null, 5000);
    const expOf = (f) => M.prop(f.entity, "cobblemon:exp") ?? 0, allowed = M.expFor("medium_fast", 15) - M.expFor("medium_fast", 14);
    check("the level cap stops the gain at the cap", expOf(a) === M.expFor("medium_fast", 15) && a.level === 15, `${expOf(a)} Lv ${a.level}`);
    check("and the gain said is the part let through", lines.some((l) => l.includes("level cap (Lv. 15)")) && lines.some((l) => l.includes(`gained ${allowed} Exp. Points`)), lines.join(" / "));
    M.gainExperience(b, a, null, 5000); M.gainExperience(b, a, null, 5000);
    const capLines = () => lines.filter((l) => l.includes("level cap (Lv. 15)")).length;
    check("the cap is said once a battle for a Pokemon, not once a foe", capLines() === 1, lines.join(" / "));
    M.gainExperience(battle(a, mon("Pidgey", { level: 5 }), { player: p }), a, null, 5000);
    check("and again in the next battle", capLines() === 2, lines.join(" / "));
}
{
    // RCT's initialLevelCap and allowOverLeveling (IServerConfig), "/scriptevent rctmod:config", over the same scene
    const board = () => world.scoreboard.getObjective("cobblemon_api.level_cap");
    const p = { ...player("radicalred"), id: "configured" }, lines = [], over = { level: 16, count: 1 };
    p.sendMessage = (t) => lines.push(textOf(t).replace(/§./g, "")); p.location = { x: 0, y: 0, z: 0 };
    p.getComponent = () => ({ container: { size: 0, addItem() { } } }); p.onScreenDisplay = { setActionBar() { } };
    const npc = { ...trainer("leader_brock_019e"), id: "npc-configured" }, players = world.getPlayers;   // no cooldown from above
    world.getPlayers = () => [p];
    try {
        R.rctSyncCap(p);
        check("the settings start at Java's: a cap of 15, held to", R.rctInitialCap() === 15 && board().getScore(p) === 15 && R.gymCanBattle(p, npc, over) === "over_level_cap");
        const said = R.configure("allowOverLeveling true");
        check("allowOverLeveling lifts the score at once, with no wait for the sync", board().getScore(p) === 100 && said.includes("allowOverLeveling is now true"), `${board().getScore(p)} ${said}`);
        const a = mon("Raticate", { level: 15 }), b = battle(a, mon("Pidgey", { level: 5 }), { player: p });
        M.gainExperience(b, a, null, 5000);
        check("and a Pokemon at the cap levels past it", a.level > 15 && !lines.some((l) => l.includes("level cap")), `Lv ${a.level} ${lines.join(" / ")}`);
        check("while a series trainer still refuses a party over the cap, as Java's does", R.rctLevelCap(p) === 15 && R.gymCanBattle(p, npc, over) === "over_level_cap", String(R.gymCanBattle(p, npc, over)));
        R.configure("reset allowOverLeveling");
        check("reset puts the cap back", board().getScore(p) === 15, String(board().getScore(p)));
        R.configure("initialLevelCap 30");
        check("initialLevelCap raises the cap itself, so the trainer takes that party", board().getScore(p) === 30 && R.rctLevelCap(p) === 30 && R.gymCanBattle(p, npc, over) === null, `${board().getScore(p)} ${R.gymCanBattle(p, npc, over)}`);
        check("before a series too, and never past Freeroam's 100", R.rctLevelCap(player(undefined)) === 30 && R.rctLevelCap(player("freeroam")) === 100);
        R.loadSettings();
        check("the settings are kept with the world", R.rctInitialCap() === 30);
        R.configure("initialLevelCap 500"); const high = R.rctInitialCap(); R.configure("initialLevelCap 0"); const low = R.rctInitialCap();
        check("a cap out of 1 to 100 is held to that range", high === 100 && low === 1, `${high} ${low}`);
        check("a value that is no number is refused", R.configure("initialLevelCap high").includes("takes a number") && R.rctInitialCap() === 1);
    } finally { R.configure("reset"); world.getPlayers = players; }
    check("reset puts every setting back", R.rctInitialCap() === 15);
}
{
    // the trainer table is port.py's compact form, decoded by rct_trainers.js itself ("dbl" becomes doubles); RCT's full
    // set has 50 doubles trainers, Lorelei among them
    const doubles = RCT_TRAINER_IDS.filter((id) => RCT_TRAINERS[id].doubles).length;
    check("Lorelei fights a Double Battle (RCT's GEN_9_DOUBLES), as do some 50 others", RCT_TRAINERS.elite_four_lorelei_004e?.doubles === true && doubles >= 40 && doubles <= 60, String(doubles));
}
