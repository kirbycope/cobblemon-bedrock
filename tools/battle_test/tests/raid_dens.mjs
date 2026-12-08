// scripts/raid_dens.js (Cobblemon Raid Dens): the arena's spiral, the crystals' boss rolls and wishes, the bosses' moves
// and shared health pool across raiders' battles, lives, cheers, the pouch's loot, the shard's charge, main.js's hooks,
// and port.py's generated blocks, items, recipes, particles, den structure and world generation
import { M, D, check, mod, flush, mon, battle } from "../harness.mjs";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const R = await mod("raid_dens.js");
const RD = await mod("raid_dens_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };

// --- the arena -------------------------------------------------------------------------------------------------------
const steps = Array.from({ length: 49 }, (_, n) => R.spiral(n).join(","));
check("the spiral starts at the centre and never repeats a step", steps[0] === "0,0" && new Set(steps).size === 49);
check("the spiral's first ring is the eight around the centre", steps.slice(1, 9).every((s) => s.split(",").every((v) => Math.abs(Number(v)) <= 1)));
const c3 = R.regionCentre(3);
check("a region's centre is its spiral step times 2000 from the arena", Math.abs(c3.x - R.ARENA.x) % 2000 === 0 && Math.abs(c3.z - R.ARENA.z) % 2000 === 0 && c3.y === R.ARENA.y);
check("the arena is the overworld's, far from spawn and up in the sky", R.inArena(R.regionCentre(0)) && R.inArena(R.regionCentre(40)) && !R.inArena({ x: 0, y: 64, z: 0 })
    && !R.inArena(R.regionCentre(0), "minecraft:nether") && !R.inArena({ ...R.regionCentre(0), y: 64 }));

// --- bosses and the crystal ----------------------------------------------------------------------------------------
const tiersWithBosses = new Set(Object.values(RD.RD_BOSSES).map((b) => b.raid_tier));
const rolled = new Set(Array.from({ length: 400 }, () => R.rollTier()));
check("a tier is drawn only among those with bosses (the mod bundles none for six and seven)", [...rolled].every((t) => tiersWithBosses.has(t)) && rolled.size === tiersWithBosses.size);
check("a boss of the tier asked for, adventures only when asked", Array.from({ length: 50 }, () => R.rollBoss({ tier: 3 })).every((k) => RD.RD_BOSSES[k].raid_tier === 3 && !RD.RD_BOSSES[k].adventure)
    && RD.RD_BOSSES[R.rollBoss({ tier: 5, adventure: true })].adventure);
check("a boss of the type asked for", Array.from({ length: 30 }, () => R.rollBoss({ tier: 4, type: "fire" })).every((k) => RD.RD_BOSSES[k].raid_type === "fire"));
const den = { key: "test-den", tier: 2, type: "water", boss: null, cycle: "CONFIG", active: false, clears: 2, cleared: ["a"], wishes: 0 };
R.generateDen(den);
check("a crystal's roll (cycle mode ALL) sets its boss, tier, type and active, and starts its clears over",
    RD.RD_BOSSES[den.boss] && den.tier === RD.RD_BOSSES[den.boss].raid_tier && den.type === RD.RD_BOSSES[den.boss].raid_type && den.active && den.clears === 0 && den.cleared.length === 0
    && den.wishes === RD.RD_COMMON.wish_uses);
const locked = { ...den, cycle: "LOCK_BOTH", tier: 4, type: "fire" };
R.generateDen(locked);
check("LOCK_BOTH keeps the crystal's tier and type", locked.tier === 4 && locked.type === "fire");
const kept = { ...den, cycle: "NONE" }, before = kept.boss;
R.generateDen(kept);
check("NONE keeps the crystal's boss", kept.boss === before);
const wished = R.setBoss({ ...den, wishes: 1 }, "absol", true);
check("a wish sets the boss and uses up a wish", wished.boss === "absol" && wished.tier === 4 && wished.type === "dark" && wished.wishes === 0);
check("the crystal's look: plain while inactive or typeless, else its type's (20 looks over two states)",
    R.lookOf({ active: false, type: "fire" }) === 0 && R.lookOf({ active: true, type: "none" }) === 0 && R.lookOf({ active: true, type: "normal" }) === 1
    && R.lookOf({ active: true, type: "stellar" }) === 19);

// --- the bosses' moves ---------------------------------------------------------------------------------------------
const abomasnow = "cobblemon:p0460_abomasnow";
const moves = R.buildBossMoves({ ...D.POKEMON[abomasnow], typeId: abomasnow }, 50, R.bossMoveSlots("abomasnow"));
check("a boss's own moves come first and its selector slots fill the rest", moves[0] === "woodhammer" && moves[1] === "iceshard" && moves.length === 4 && new Set(moves).size === 4,
    moves.join(","));
check("its coverage moves are of types not chosen yet", moves.slice(2).every((m, i) => !moves.slice(0, 2 + i).some((c) => D.MOVES[c].type === D.MOVES[m].type)), moves.join(","));
check("no blacklisted move is ever given", Object.keys(RD.RD_BOSSES).slice(0, 120).every((k) => {
    const b = RD.RD_BOSSES[k], typeId = Object.keys(D.POKEMON).find((id) => id.endsWith(`_${b.pokemon.species}`));
    return !typeId || R.buildBossMoves({ ...D.POKEMON[typeId], typeId }, 60, R.bossMoveSlots(k)).every((m) => !RD.RD_BLACKLIST.moves.includes(m));
}));
const physical = R.buildBossMoves({ ...D.POKEMON[abomasnow], stats: { atk: 120, spa: 40 }, typeId: abomasnow }, 100, [["level_up_any"], ["level_up_any"]]);
check("a physical attacker's best moves are physical, by power times accuracy", physical.every((m) => D.MOVES[m].category === "Physical"), physical.join(","));
check("a boss's own list is its moveset", R.bossMoveSlots("absol") === RD.RD_BOSSES.absol.pokemon.moves);

// --- the shared pool ------------------------------------------------------------------------------------------------
const tier1 = RD.RD_TIERS[0], tier7 = RD.RD_TIERS[6];
check("the pool is the tier's health multiplier times the boss's HP", R.poolFor(100, tier1) === 500 && R.poolFor(100, tier7) === 3000);
check("a multiplayer multiplier over one adds the share again for each player past the first", R.poolFor(100, { health_multiplier: 5, multiplayer_health_multiplier: 1.5 }, 3) === 1000);

// two raiders' battles against one boss: what either does comes off the pool, and both show it
const bossEntity = mon("Absol", { level: 30 }).entity;
bossEntity.setDynamicProperty("cobblemonraiddens:raid", "test-session");
const session = { key: "test-session", state: "in_progress", players: new Set(["p1", "p2"]), failed: new Set(), lives: new Map(), damage: new Map(), cheers: new Map(),
                  fighters: new Set(), battles: new Set(), settings: { ...R.bossSettings("absol") }, stage: { entity: bossEntity, key: "absol", settings: R.bossSettings("absol") },
                  pool: 1000, poolMax: 1000, baseHp: 200, requests: [], region: 0, centre: R.regionCentre(0) };
R.sessions_().set(session.key, session);
const b1 = battle(mon("Charizard", { level: 50 }), M.fighter(bossEntity)), b2 = battle(mon("Pikachu", { level: 50 }), M.fighter(bossEntity));
b1.player = { ...b1.player, id: "p1" }; b2.player = { ...b2.player, id: "p2" };
R.raidBattleStarted(b1); R.raidBattleStarted(b2);
check("in each raider's battle the boss's HP is the pool", b1.foe.hp === 1000 && b1.foe.stats.hp === 1000 && b2.foe.hp === 1000 && session.fighters.size === 2);
M.hurt(b1, b1.foe, 300, "test");
check("damage in one battle comes off the pool and shows in the other", session.pool === 700 && b2.foe.hp === 700 && b1.foe.hp === 700);
check("and counts as that raider's damage", session.damage.get("p1") === 300);
b2.foe.hp = 750; M.syncHealth(b2.foe);
check("a heal goes back on the pool", session.pool === 750 && b1.foe.hp === 750);
b1.foe.stages.atk = 2;
R.raidTurn(b1); R.raidTurn(b2);
check("the boss's stat stages are shared between the battles", b2.foe.stages.atk === 2);
// a raider whose battle ends while the raid goes on loses a life; with none left they are out, and when all are, it fails
M.endBattle(b2);
check("a raider whose battle ends loses their one life and is out", session.failed.has("p2") && !session.battles.has(b2) && session.state === "in_progress");
check("a raid party of one: no switching, a faint ends the battle", R.raidNoSwitch(b1));
M.hurt(b1, b1.foe, 5000, "test");
check("the pool at nothing wins the raid", session.ending === true && session.pool === 0);
check("a raid boss is never caught", R.refusesBall(Object.assign(bossEntity, { hasTag: (t) => t === R.BOSS_TAG })));
flush();
R.sessions_().delete(session.key);

// --- the pouch, shards and charm ------------------------------------------------------------------------------------
const itemsDir = new URL("development_behavior_packs/cobblemon/items/", root);
const defined = new Set();
const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".json")) { try { defined.add(JSON.parse(readFileSync(p, "utf-8"))["minecraft:item"]?.description?.identifier); } catch (e) { } } } };
walk(fileURLToPath(itemsDir));
const blocksDir = fileURLToPath(new URL("development_behavior_packs/cobblemon/blocks/", root));
const walkBlocks = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walkBlocks(p); else if (p.endsWith(".json")) { try { defined.add(JSON.parse(readFileSync(p, "utf-8"))["minecraft:block"]?.description?.identifier); } catch (e) { } } } };
walkBlocks(blocksDir);
const unknown = new Set();
for (let tier = 1; tier <= 7; tier++) for (const type of R.TYPES) for (const bonus of [false, true]) for (let n = 0; n < 6; n++) {
    for (const { id } of R.rollPouch({ tier, type, bonus, feature: "default" })) if (!id.startsWith("minecraft:") && !defined.has(id)) unknown.add(id);
}
check("every item a pouch can give is an item the add-on has", unknown.size === 0, [...unknown].slice(0, 8).join(", "));
const t1 = R.rollPouch({ tier: 1, type: "fire", feature: "default" }, seq([0.1, 0.5, 0.9, 0.3]));
check("a tier one pouch gives its loot", t1.length > 0 && t1.every((x) => x.count > 0));
const noBonus = Array.from({ length: 20 }, () => R.rollPouch({ tier: 3, type: "water", bonus: false })).flat().length;
const withBonus = Array.from({ length: 20 }, () => R.rollPouch({ tier: 3, type: "water", bonus: true })).flat().length;
check("the bonus loot comes only with a bonus pouch (a failed catch)", withBonus > noBonus);
const gems = Array.from({ length: 40 }, () => R.rollPouch({ tier: 3, type: "ghost" })).flat().filter((x) => x.id.endsWith("_gem"));
check("gem_type gives the pouch type's gem", gems.length > 0 && gems.every((x) => x.id === "cobblemon:ghost_gem"), gems.map((x) => x.id).slice(0, 3).join(","));
check("the shard's look follows its energy: plain, half, full", R.shardIdFor(0) === "cobblemonraiddens:raid_shard" && R.shardIdFor(50) === "cobblemonraiddens:raid_shard_50"
    && R.shardIdFor(100) === "cobblemonraiddens:raid_shard_100");
check("the Catching Charm's boost is read from its lore", R.charmBoost({ getLore: () => ["§7Catch rate +75%"] }) === 0.75 && R.charmBoost({ getLore: () => [] }) === 0);

// --- main.js's hooks and the generated pack --------------------------------------------------------------------------
const main = read("development_behavior_packs/cobblemon/scripts/main.js");
check("main.js asks the raid module before a battle, in syncHealth, faint, endBattle, turn and the ball",
    ["raid.mayBattle(player, foeEntity)", "raid.raidBattleStarted(battle)", "raid.raidHealth(f)", "raid.raidFoeFainted(battle)", "raid.raidNoSwitch(battle)",
     "raid.raidBattleEnded(battle)", "raid.raidTurn(battle)", "raid.refusesBall(pokemon)", "raid.registerRaidComponents(blockComponentRegistry)", "raid.initRaidDens(", "raid.start()"].every((s) => main.includes(s)));
const crystal = json("development_behavior_packs/cobblemon/blocks/raid_crystal.json")["minecraft:block"];
check("the crystal: its two look states, 20 looks, its ticking component, 15 high", crystal.description.states["cobblemonraiddens:look"].length === 16
    && crystal.permutations.length === 20 && crystal.components["minecraft:tick"] && "cobblemonraiddens:crystal" in crystal.components
    && crystal.components["minecraft:collision_box"].size[1] === 15);
const rule = json("development_behavior_packs/cobblemon/feature_rules/raid_den_rule.json")["minecraft:feature_rules"];
check("dens generate on the overworld's surface, one chunk in 256", rule.distribution.scatter_chance.denominator === 256 && rule.conditions.placement_pass === "surface_pass"
    && /heightmap/.test(rule.distribution.y));
check("the den structure, the beam and sparkle particles were generated",
    existsSync(new URL("development_behavior_packs/cobblemon/structures/cobblemon/raid_den_basic.mcstructure", root))
    && ["raid_den_beam", "raid_den_glow", "raid_adventure_beam", "raid_adventure_glow", "raid_den_sparkle"].every((p) => existsSync(new URL(`development_resource_packs/cobblemon/particles/${p}.json`, root))));
check("the items: pouch, cheers, shard and its looks, charm, raidite, wishing pieces", ["raid_pouch", "cheer_attack", "cheer_defense", "cheer_heal", "raid_shard", "raid_shard_50",
    "raid_shard_100", "catching_charm", "raidite", "wishing_piece", "wishing_piece_1_2", "wishing_piece_5_7"].every((n) => defined.has(`cobblemonraiddens:${n}`)));
const wish = json("development_behavior_packs/cobblemon/recipes/cobblemonraiddens_wishing_piece_5_7.json")["minecraft:recipe_shaped"];
check("each Wishing Piece recipe makes the piece of its tier range", wish.result.item === "cobblemonraiddens:wishing_piece_5_7");
check("raidite smelts from its ores", existsSync(new URL("development_behavior_packs/cobblemon/recipes/cobblemonraiddens_raidite_smelting_raidite_ore.json", root)));
check("the mod's licence ships with the pack", /necro50n3/.test(read("development_behavior_packs/cobblemon/RAID_DENS_LICENSE.txt")));
// a block name Bedrock does not know is a client content error ("Unknown block during Deferred BlockDescriptor
// resolution"): Java's rooted_dirt and terracotta are dirt_with_roots and hardened_clay here
const samples = new URL("java/bedrock-samples/mojang-items.json", root);   // every block's item, by its Bedrock id
if (existsSync(samples)) {
    const known = new Set(JSON.parse(readFileSync(samples, "utf-8")).data_items.map((i) => i.name));
    const named = [...read("development_behavior_packs/cobblemon/features/raid_den.json").matchAll(/"(minecraft:[a-z_]+)"/g)].map((m) => m[1])
        .filter((n) => !["minecraft:single_block_feature", "minecraft:air"].includes(n));
    const unknown = named.filter((n) => !known.has(n));
    check("every block the den's feature names is one Bedrock has", unknown.length === 0, unknown.join(", "));
}
