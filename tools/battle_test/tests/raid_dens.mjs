// Cobblemon Raid Dens, an add-on in its own packs (development_*_packs/cobblemonraiddens, MIT): the arena's spiral, the
// crystals' boss rolls and wishes, the bosses' moves, the battles it claims through the turn hooks (battle.starting, the
// shared HP pool across raiders' battles by battle.turn_start, battle.after_move and battle.apply, the boss's shared
// state, support moves, the win on battle.faint, lives on battle.ended, Cheers), the reward Pokemon, the pouch's loot,
// the shard's charge, and what the cut wrote for its packs
import { M, D, blockLook, check, mod, addonMod, startAddon, flush, mon } from "../harness.mjs";
import { world } from "../stub_server.mjs";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/cobblemonraiddens/${name}`) : addonMod("cobblemonraiddens", name));
await startAddon("cobblemonraiddens");
const R = await own("raid_dens.js");
const RD = await own("raid_dens_data.js");
const XM = await own("main.js");
await XM.welcome.done;
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };
const BP = "development_behavior_packs/cobblemonraiddens", RP = "development_resource_packs/cobblemonraiddens";

// --- the arena -------------------------------------------------------------------------------------------------------
const steps = Array.from({ length: 49 }, (_, n) => R.spiral(n).join(","));
check("rd: the spiral starts at the centre and never repeats a step", steps[0] === "0,0" && new Set(steps).size === 49);
check("rd: the spiral's first ring is the eight around the centre", steps.slice(1, 9).every((s) => s.split(",").every((v) => Math.abs(Number(v)) <= 1)));
const c3 = R.regionCentre(3);
check("rd: a region's centre is its spiral step times 2000 from the arena", Math.abs(c3.x - R.ARENA.x) % 2000 === 0 && Math.abs(c3.z - R.ARENA.z) % 2000 === 0 && c3.y === R.ARENA.y);
check("rd: the arena is the overworld's, far from spawn and up in the sky", R.inArena(R.regionCentre(0)) && R.inArena(R.regionCentre(40)) && !R.inArena({ x: 0, y: 64, z: 0 })
    && !R.inArena(R.regionCentre(0), "minecraft:nether") && !R.inArena({ ...R.regionCentre(0), y: 64 }));

// --- bosses and the crystal ----------------------------------------------------------------------------------------
const tiersWithBosses = new Set(Object.values(RD.RD_BOSSES).map((b) => b.raid_tier));
const rolled = new Set(Array.from({ length: 400 }, () => R.rollTier()));
check("rd: a tier is drawn only among those with bosses (the mod bundles none for six and seven)", [...rolled].every((t) => tiersWithBosses.has(t)) && rolled.size === tiersWithBosses.size);
check("rd: a boss of the tier asked for, adventures only when asked", Array.from({ length: 50 }, () => R.rollBoss({ tier: 3 })).every((k) => RD.RD_BOSSES[k].raid_tier === 3 && !RD.RD_BOSSES[k].adventure)
    && RD.RD_BOSSES[R.rollBoss({ tier: 5, adventure: true })].adventure);
check("rd: a boss of the type asked for", Array.from({ length: 30 }, () => R.rollBoss({ tier: 4, type: "fire" })).every((k) => RD.RD_BOSSES[k].raid_type === "fire"));
const den = { key: "test-den", tier: 2, type: "water", boss: null, cycle: "CONFIG", active: false, clears: 2, cleared: ["a"], wishes: 0 };
R.generateDen(den);
check("rd: a crystal's roll (cycle mode ALL) sets its boss, tier, type and active, and starts its clears over",
    RD.RD_BOSSES[den.boss] && den.tier === RD.RD_BOSSES[den.boss].raid_tier && den.type === RD.RD_BOSSES[den.boss].raid_type && den.active && den.clears === 0 && den.cleared.length === 0
    && den.wishes === RD.RD_COMMON.wish_uses);
const locked = { ...den, cycle: "LOCK_BOTH", tier: 4, type: "fire" };
R.generateDen(locked);
check("rd: LOCK_BOTH keeps the crystal's tier and type", locked.tier === 4 && locked.type === "fire");
const kept = { ...den, cycle: "NONE" }, before = kept.boss;
R.generateDen(kept);
check("rd: NONE keeps the crystal's boss", kept.boss === before);
const wished = R.setBoss({ ...den, wishes: 1 }, "absol", true);
check("rd: a wish sets the boss and uses up a wish", wished.boss === "absol" && wished.tier === 4 && wished.type === "dark" && wished.wishes === 0);
check("rd: the crystal's look: plain while inactive or typeless, else its type's (20 looks over two states)",
    R.lookOf({ active: false, type: "fire" }) === 0 && R.lookOf({ active: true, type: "none" }) === 0 && R.lookOf({ active: true, type: "normal" }) === 1
    && R.lookOf({ active: true, type: "stellar" }) === 19);
check("rd: species named as the core names them, from species.list", R.speciesNamed("abomasnow") === "cobblemon:p0460_abomasnow" && R.speciesNamed("mr_mime") === "cobblemon:p0122_mrmime"
    && R.speciesNamed("cobblemon:p0025_pikachu") === "cobblemon:p0025_pikachu" && R.speciesNamed("nothing") === undefined);

// --- the bosses' moves, from species.get and move.get --------------------------------------------------------------
const abomasnow = "cobblemon:p0460_abomasnow";
const { info, moves } = await R.bossMovesFor(abomasnow, null, 50, R.bossMoveSlots("abomasnow"));
check("rd: a boss's own moves come first and its selector slots fill the rest", moves[0] === "woodhammer" && moves[1] === "iceshard" && moves.length === 4 && new Set(moves).size === 4,
    moves.join(","));
check("rd: its coverage moves are of types not chosen yet", moves.slice(2).every((m, i) => !moves.slice(0, 2 + i).some((c) => D.MOVES[c].type === D.MOVES[m].type)), moves.join(","));
check("rd: species.get gave it the TM moves the core has for it", info.tmMoves.length > 0 && info.tmMoves.every((m) => D.MOVES[m]));
const allMoves = Object.fromEntries(Object.entries(D.MOVES).map(([id, m]) => [id, { id, ...m }]));
check("rd: no blacklisted move is ever given", Object.keys(RD.RD_BOSSES).slice(0, 120).every((k) => {
    const b = RD.RD_BOSSES[k], typeId = Object.keys(D.POKEMON).find((id) => id.endsWith(`_${b.pokemon.species}`));
    return !typeId || R.buildBossMoves({ ...D.POKEMON[typeId], baseStats: D.POKEMON[typeId].stats }, 60, R.bossMoveSlots(k), allMoves).every((m) => !RD.RD_BLACKLIST.moves.includes(m));
}));
const physical = R.buildBossMoves({ ...D.POKEMON[abomasnow], baseStats: { atk: 120, spa: 40 } }, 100, [["level_up_any"], ["level_up_any"]], allMoves);
check("rd: a physical attacker's best moves are physical, by power times accuracy", physical.every((m) => D.MOVES[m].category === "Physical"), physical.join(","));
check("rd: a boss's own list is its moveset", R.bossMoveSlots("absol") === RD.RD_BOSSES.absol.pokemon.moves);

// --- the battles: what the hooks answer, with the core's requests recorded ------------------------------------------
const tier1 = RD.RD_TIERS[0], tier7 = RD.RD_TIERS[6];
check("rd: the pool is the tier's health multiplier times the boss's HP", R.poolFor(100, tier1) === 500 && R.poolFor(100, tier7) === 3000);
check("rd: a multiplayer multiplier over one adds the share again for each player past the first", R.poolFor(100, { health_multiplier: 5, multiplayer_health_multiplier: 1.5 }, 3) === 1000);
{
    const asked = [];
    const fake = { id: "cobblemonraiddens", request: async (op, args) => { asked.push([op, args]); if (op === "battle.apply" && fake.busy && args.useTurn) { const e = new Error("busy"); e.code = "busy"; throw e; } return { applied: true }; } };
    R.init(fake);
    const settle = () => new Promise((r) => setImmediate(r));
    const boss = mon("Absol", { level: 30 }).entity, tags = new Set(R.BOSS_TAGS);
    boss.hasTag = (t) => tags.has(t);
    boss.setDynamicProperty("cobblemonraiddens:raid", "test-session");
    const getEntity = world.getEntity;
    world.getEntity = (id) => (id === boss.id ? boss : getEntity(id));
    const session = { key: "test-session", state: "in_progress", players: new Set(["p1", "p2", "p3"]), failed: new Set(["p3"]), lives: new Map(), damage: new Map(), cheers: new Map(),
                      battles: new Map(), settings: { ...R.bossSettings("absol") }, stage: { entity: boss, key: "absol", settings: R.bossSettings("absol"), typeId: boss.typeId, ability: "pressure" },
                      pool: 1000, poolMax: 1000, baseHp: 200, requests: [], region: 0, centre: R.regionCentre(0) };
    R.sessions_().set(session.key, session);
    try {
        const start = (player, id) => R.onStarting({ battle: id, player, foe: { entity: boss.id } });
        const s1 = start("p1", "b1");
        check("rd: battle.starting claims a raider's battle, the boss's HP the pool", s1.some((fx) => fx.claim) && s1.find((fx) => fx.foe)?.foe.maxHp === 1000 && s1.find((fx) => fx.foe).foe.hp === 1000
            && s1.find((fx) => fx.foe).foe.removeMoves === RD.RD_BLACKLIST.moves && /raid boss/.test(s1.find((fx) => fx.appeared)?.appeared), JSON.stringify(s1));
        check("rd: a raid party of one: no switching, and Run ends it at once", s1.find((fx) => fx.rules)?.rules.noSwitch === true && /fled/.test(s1.find((fx) => fx.rules).rules.fleeAtOnce));
        check("rd: anyone not in the raid, out of it, or battling it already is refused", /not in this raid/.test(start("p9", "b9")[0].refuse) && /out of this raid/.test(start("p3", "b3")[0].refuse)
            && /already/.test(start("p1", "b1x")[0].refuse));
        const plain = mon("Pidgey").entity;
        plain.hasTag = () => false;   // untagged, as a real one is, and found by its id as the boss is
        const found = world.getEntity;
        world.getEntity = (id) => (id === plain.id ? plain : found(id));
        check("rd: a Pokemon that is no boss is none of its business", R.onStarting({ battle: "x", player: "p1", foe: { entity: plain.id } }).length === 0);
        start("p2", "b2");
        const side = (hp, extra = {}) => ({ hp, stages: {}, status: null, name: "Absol", ...extra });
        asked.length = 0;
        R.onAfterMove({ battle: "b1", side: "player", pokemon: { name: "Charizard", hp: 100 }, target: side(700), move: "flamethrower" });
        await settle();
        const applied = asked.filter(([op]) => op === "battle.apply");
        check("rd: damage in one battle comes off the pool and moves the other battles by as much", session.pool === 700 && session.damage.get("p1") === 300
            && applied.length === 1 && applied[0][1].battle === "b2" && applied[0][1].effects[0].hp.change === -300, JSON.stringify(applied));
        const t2 = R.onTurnStart({ battle: "b2", sides: { opponent: [side(700, { stages: { atk: 2 } })] }, field: { weather: { kind: "rain", turns: 4 }, terrain: null } });
        check("rd: battle.turn_start sets that battle's boss to the pool", t2[0].hp.hp === 700 && session.pool === 700, JSON.stringify(t2));
        const t1 = R.onTurnStart({ battle: "b1", sides: { opponent: [side(700)] }, field: { weather: null, terrain: null } });
        check("rd: the boss's stages and the weather one battle changed are shared with the others", t1.find((fx) => fx.stages)?.stages.stages.atk === 2
            && t1.find((fx) => fx.field)?.field.weather.kind === "rain", JSON.stringify(t1));
        asked.length = 0;
        R.onTurnStart({ battle: "b2", sides: { opponent: [side(750)] }, field: { weather: null, terrain: null } });
        await settle();
        check("rd: a heal goes back on the pool", session.pool === 750 && asked.some(([op, a]) => op === "battle.apply" && a.battle === "b1" && a.effects[0].hp.change === 50));
        asked.length = 0;
        R.onAfterMove({ battle: "b1", side: "player", pokemon: { name: "Charizard", hp: 100 }, target: side(750), move: "healbell" });
        await settle();
        const bell = asked.find(([op, a]) => op === "battle.apply" && a.battle === "b2");
        check("rd: a raider's support move reaches every other raider's Pokemon", !!bell && bell[1].effects.some((fx) => fx.status?.status === null && fx.status.pokemon === "player"), JSON.stringify(bell));
        asked.length = 0;
        fake.busy = true;
        const player = { id: "p1", name: "Ash", isValid: true, onScreenDisplay: { setActionBar: (t) => player.bar = t }, getComponent: () => undefined };
        R.raiderOf_().set("p1", session.key);
        await R.useCheer(player, "cobblemonraiddens:cheer_attack");
        check("rd: a Cheer with the battle screen open is refused, and not spent", /Sneak out/.test(player.bar) && !session.cheers.get("p1"));
        fake.busy = false;
        await R.useCheer(player, "cobblemonraiddens:cheer_attack");
        await settle();
        const own = asked.find(([op, a]) => op === "battle.apply" && a.battle === "b1" && a.useTurn), others = asked.find(([op, a]) => op === "battle.apply" && a.battle === "b2" && !a.useTurn);
        check("rd: a Cheer is the raider's turn and raises every raider's Pokemon", !!own && !!others && own[1].effects[0].boost.boosts.atk === 1 && session.cheers.get("p1") === 1, JSON.stringify(asked));
        // a raider whose battle ends while the raid goes on loses a life; with none left they are out
        R.onBattleEnded({ battle: "b2" });
        check("rd: a raider whose battle ends loses their one life and is out", session.failed.has("p2") && !session.battles.has("b2") && session.state === "in_progress");
        asked.length = 0;
        const won = R.onFaint({ battle: "b1", side: "opponent", pokemon: { name: "Absol" } });
        check("rd: the boss fainting wins the raid for everyone, and the battle waits for it", won.some((fx) => fx.hold) && session.ending === true && session.pool === 0);
        check("rd: a raider's own Pokemon fainting is the core's to settle", R.onFaint({ battle: "b1", side: "player", pokemon: {} }).length === 0);
        flush();
        await settle();
        check("rd: once won, the raid's battles are ended through battle.apply", asked.some(([op, a]) => op === "battle.apply" && a.battle === "b1" && a.effects[0].end) && session.battles.size === 0);
        const reward = R.rewardProperties({ key: "absol", settings: { ...R.bossSettings("absol"), ivs: 3, reward_level: 40, marks: ["cobblemon:mark_mightiest"] }, typeId: boss.typeId, moves: ["slash", "nightslash"], shiny: true },
            "cobblemon:ultra_ball", seq([0.1, 0.9, 0.5, 0.3, 0.7, 0.2, 0.6, 0.4, 0.8, 0.05, 0.95, 0.45]));
        const props = reward.properties.join(" ");
        check("rd: the reward Pokemon as party.give's properties: its level, shininess, moves, ball, and three perfect IVs", /level=40/.test(props) && /shiny=true/.test(props)
            && /moves=slash,nightslash/.test(props) && /pokeball=cobblemon:ultra_ball/.test(props) && (props.match(/_iv=31/g) ?? []).length >= 3 && reward.marks[0] === "cobblemon:mark_mightiest", props);
    } finally {
        R.sessions_().delete(session.key); R.raiderOf_().clear();
        world.getEntity = getEntity;
        R.init(XM.api);
    }
}

// --- the pouch, shards and charm ------------------------------------------------------------------------------------
const defined = new Set();
const walk = (dir, kind) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, kind); else if (p.endsWith(".json")) { try { defined.add(JSON.parse(readFileSync(p, "utf-8"))[kind]?.description?.identifier); } catch (e) { } } } };
for (const pack of ["development_behavior_packs/cobblemon", BP]) {
    walk(fileURLToPath(new URL(`${pack}/items/`, root)), "minecraft:item");
    walk(fileURLToPath(new URL(`${pack}/blocks/`, root)), "minecraft:block");
}
const unknown = new Set();
R.useTms((await XM.api.request("tm.list")).tms);
for (let tier = 1; tier <= 7; tier++) for (const type of R.TYPES) for (const bonus of [false, true]) for (let n = 0; n < 6; n++) {
    for (const { id } of R.rollPouch({ tier, type, bonus, feature: "default" })) if (!id.startsWith("minecraft:") && !id.startsWith("mega_showdown:") && !defined.has(id)) unknown.add(id);
}
check("rd: every item a pouch can give is the core's or the add-on's (Mega Showdown's when it is there)", unknown.size === 0, [...unknown].slice(0, 8).join(", "));
const t1 = R.rollPouch({ tier: 1, type: "fire", feature: "default" }, seq([0.1, 0.5, 0.9, 0.3]));
check("rd: a tier one pouch gives its loot", t1.length > 0 && t1.every((x) => x.count > 0));
const noBonus = Array.from({ length: 20 }, () => R.rollPouch({ tier: 3, type: "water", bonus: false })).flat().length;
const withBonus = Array.from({ length: 20 }, () => R.rollPouch({ tier: 3, type: "water", bonus: true })).flat().length;
check("rd: the bonus loot comes only with a bonus pouch (a failed catch)", withBonus > noBonus);
const gems = Array.from({ length: 40 }, () => R.rollPouch({ tier: 3, type: "ghost" })).flat().filter((x) => x.id.endsWith("_gem"));
check("rd: gem_type gives the pouch type's gem", gems.length > 0 && gems.every((x) => x.id === "cobblemon:ghost_gem"), gems.map((x) => x.id).slice(0, 3).join(","));
check("rd: the shard's look follows its energy: plain, half, full", R.shardIdFor(0) === "cobblemonraiddens:raid_shard" && R.shardIdFor(50) === "cobblemonraiddens:raid_shard_50"
    && R.shardIdFor(100) === "cobblemonraiddens:raid_shard_100");
check("rd: the Catching Charm's boost is read from its lore", R.charmBoost({ getLore: () => ["§7Catch rate +75%"] }) === 0.75 && R.charmBoost({ getLore: () => [] }) === 0);

// --- the core and the API --------------------------------------------------------------------------------------------
const core = read("development_behavior_packs/cobblemon/scripts/main.js");
check("rd: the core names nothing of Raid Dens", !/raid_dens|cobblemonraiddens|raid\./.test(core));
check("rd: the add-on answers battle.starting and the claimed hooks, and hears battle.ended",
    ["battle.starting", "battle.turn_start", "battle.after_move", "battle.faint"].every((op) => XM.api.answers.has(op)) && (XM.api.handlers.get("battle.ended") ?? []).length === 1);

// --- what the cut wrote for its packs ---------------------------------------------------------------------------------
const crystal = json(`${BP}/blocks/raid_crystal.json`)["minecraft:block"];
const crystalLooks = new Set([false, true].flatMap((high) => crystal.description.states["cobblemonraiddens:look"].map((look) =>
    blockLook(crystal, { "cobblemonraiddens:look": look, "cobblemonraiddens:look_high": high })["minecraft:material_instances"]["*"].texture)));
check("rd: the crystal: its two look states, 20 looks, its ticking component, 15 high", crystal.description.states["cobblemonraiddens:look"].length === 16
    && crystalLooks.size === 20 && crystal.components["minecraft:tick"] && "cobblemonraiddens:crystal" in crystal.components
    && crystal.components["minecraft:collision_box"].size[1] === 15, `${crystalLooks.size} looks`);
const rule = json(`${BP}/feature_rules/raid_den_rule.json`)["minecraft:feature_rules"];
check("rd: dens generate on the overworld's surface, one chunk in 256", rule.distribution.scatter_chance.denominator === 256 && rule.conditions.placement_pass === "surface_pass"
    && /heightmap/.test(rule.distribution.y));
check("rd: the den structure, the beam and sparkle particles are in its packs",
    existsSync(new URL(`${BP}/structures/cobblemon/raid_den_basic.mcstructure`, root))
    && ["raid_den_beam", "raid_den_glow", "raid_adventure_beam", "raid_adventure_glow", "raid_den_sparkle"].every((p) => existsSync(new URL(`${RP}/particles/${p}.json`, root))));
check("rd: the items: pouch, cheers, shard and its looks, charm, raidite, wishing pieces", ["raid_pouch", "cheer_attack", "cheer_defense", "cheer_heal", "raid_shard", "raid_shard_50",
    "raid_shard_100", "catching_charm", "raidite", "wishing_piece", "wishing_piece_1_2", "wishing_piece_5_7"].every((n) => defined.has(`cobblemonraiddens:${n}`)));
const wish = json(`${BP}/recipes/cobblemonraiddens_wishing_piece_5_7.json`)["minecraft:recipe_shaped"];
check("rd: each Wishing Piece recipe makes the piece of its tier range", wish.result.item === "cobblemonraiddens:wishing_piece_5_7");
check("rd: raidite smelts from its ores", existsSync(new URL(`${BP}/recipes/cobblemonraiddens_raidite_smelting_raidite_ore.json`, root)));
check("rd: the mod's licence ships with the pack", /necro50n3/.test(read(`${BP}/RAID_DENS_LICENSE.txt`)));
if (!EX) check("rd: the core's packs carry none of it", !existsSync(new URL("development_behavior_packs/cobblemon/blocks/raid_crystal.json", root))
    && !existsSync(new URL("development_behavior_packs/cobblemon/RAID_DENS_LICENSE.txt", root)));
// a block name Bedrock does not know is a client content error ("Unknown block during Deferred BlockDescriptor
// resolution"): Java's rooted_dirt and terracotta are dirt_with_roots and hardened_clay here
const samples = new URL("java/bedrock-samples/mojang-items.json", root);   // every block's item, by its Bedrock id
if (existsSync(samples)) {
    const known = new Set(JSON.parse(readFileSync(samples, "utf-8")).data_items.map((i) => i.name));
    const named = [...read(`${BP}/features/raid_den.json`).matchAll(/"(minecraft:[a-z_]+)"/g)].map((m) => m[1])
        .filter((n) => !["minecraft:single_block_feature", "minecraft:air"].includes(n));
    const unknownBlocks = named.filter((n) => !known.has(n));
    check("rd: every block the den's feature names is one Bedrock has", unknownBlocks.length === 0, unknownBlocks.join(", "));
}
