// Cobblemon Raid Dens by necro50n3 (MIT, github.com/necro50n3/cobblemon-raiddens), ported to Bedrock. port.py's
// create_raid_dens writes its data (raid_dens_data.js: the config, tiers, 942 bosses, tags, loot and dens), the Raid Den
// Crystal block, its beam and sparkle particles, the items, recipes and the den structure; this file is the mod's
// server side: the crystals (RaidCrystalBlockEntity), the raid sessions (RaidSession and RaidInstance), the reward
// (RewardHandler), the items' uses, the adventures (raids/adventure) and the /crd commands.
//
// Bedrock packs cannot add a dimension, so the mod's raid dimension is a reserved area of the overworld far from spawn
// (ARENA): each raid gets a region of it, allocated by RaidRegionHelper's spiral 2000 blocks apart, and the den structure
// (basic.nbt) is placed there, high in the sky; the raiders are teleported in and back home again.
//
// Each raider fights the boss in a battle of their own (battle_format SINGLES), as the mod does; the boss's health is the
// raid's shared pool (RaidInstance: the tier's health_multiplier times its HP), so damage in any of the battles comes off
// it and shows in all of them, and heals add to it. Cobblemon runs the battles in its own pack and this one works through
// the cobblemon-api (api/REFERENCE.md): the boss carries cobblemon:battle_hooks, so each battle against it is put to this
// pack's battle.starting first, which claims it; battle.turn_start, battle.after_move and battle.faint then keep the pool
// and the boss's shared state, and battle.apply carries them to the other raiders' battles.
import { world, system, ItemStack, BlockPermutation, MolangVariableMap } from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import { tr, keyed, join } from "./text.js";
import { RD_COMMON, RD_TIERS, RD_BLACKLIST, RD_BOSSES, RD_TAGS, RD_BUILDERS, RD_NEVER, RD_BAD, RD_COLOURS, RD_LOOT, RD_DENS, RD_DEN_POOL, RD_WISHING,
    RD_SUPPORT } from "./raid_dens_data.js";

// the cobblemon-api (main.js connects it), and what it told this pack once: each species' id and name, the TMs
let api = null;
const species = new Map();   // species id -> its name
let tms = [];   // { item, move, type }
export function init(given) { api = given; }
export function useSpecies(list) { species.clear(); for (const s of list ?? []) species.set(s.species, s.name); }
export function useTms(list) { tms = Array.isArray(list) ? list : []; }
const warn = (what) => (e) => console.warn(`[raid dens] ${what}: ${e?.message ?? e}`);
// a species by its name or id, as the core's speciesNamed reads one ("mr. mime", "mr_mime", "cobblemon:p0122_mrmime")
const flat = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, "");
export function speciesNamed(name) {
    if (!name) return undefined;
    if (species.has(name)) return name;
    const want = flat(String(name).replace(/^cobblemon:/, ""));
    for (const [id, n] of species) if (flat(id.split("_").slice(1).join("_")) === want || flat(n) === want) return id;
    return undefined;
}
// the item in the player's hand used up, one of the stack
function consumeHand(player) {
    try {
        const inv = player.getComponent("minecraft:inventory").container, it = inv.getItem(player.selectedSlotIndex);
        if (!it) return;
        if (it.amount > 1) { it.amount--; inv.setItem(player.selectedSlotIndex, it); } else inv.setItem(player.selectedSlotIndex);
    } catch (e) { }
}

export const CRYSTAL = "cobblemonraiddens:raid_crystal";
export const BOSS_TAG = "cobblemonraiddens:boss";
const RAID_PROP = "cobblemonraiddens:raid", HOME = "cobblemonraiddens:home", REGIONS = "cobblemonraiddens:regions", DEN_INDEX = "cobblemonraiddens:dens";
const CHEERS = { "cobblemonraiddens:cheer_attack": "attack", "cobblemonraiddens:cheer_defense": "defense", "cobblemonraiddens:cheer_heal": "heal" };
const SHARDS = ["cobblemonraiddens:raid_shard", "cobblemonraiddens:raid_shard_50", "cobblemonraiddens:raid_shard_100"];
const POUCH = "cobblemonraiddens:raid_pouch", CHARM = "cobblemonraiddens:catching_charm";
const SHARD_ENERGY = "cobblemonraiddens:energy", CHARM_BOOST = "cobblemonraiddens:catch_boost";

// RaidType in its order; the crystal's look is 0 for the plain crystal, then one per type but none: the 18 types and
// stellar, 20 looks in all (port.py's permutations)
export const TYPES = Object.keys(RD_COLOURS);
const LOOK_TYPES = TYPES.filter((t) => t !== "none");
export function lookOf(den) {
    if (!den?.active || (den.type ?? "none") === "none") return 0;
    return LOOK_TYPES.indexOf(den.type) + 1;
}

// --- the reserved arena: regions and their spiral ------------------------------------------------------------------
// RaidRegionHelper: a region per active raid, its index the first free one up the spiral (raid_allocation SPIRAL), its
// centre that spiral step times 2000 blocks, the den placed with its offset from the centre
export const ARENA = { x: 1000000, y: 280, z: 1000000 }, REGION_SPACING = 2000, REGION_RADIUS = 128;
// the square spiral's nth step from the centre: 0 is the centre, then east, south and round
export function spiral(n) {
    if (n <= 0) return [0, 0];
    const k = Math.ceil((Math.sqrt(n + 1) - 1) / 2), side = 2 * k, end = (2 * k + 1) ** 2 - 1;
    let m = end - n;
    if (m < side) return [k - m, k];
    m -= side;
    if (m < side) return [-k, k - m];
    m -= side;
    if (m < side) return [-k + m, -k];
    m -= side;
    return [k, -k + m];
}
export function regionCentre(index) {
    const [sx, sz] = spiral(index);
    return { x: ARENA.x + sx * REGION_SPACING, y: ARENA.y, z: ARENA.z + sz * REGION_SPACING };
}
// whether a place is inside the reserved arena (the spawner and block breaking leave it alone)
export function inArena(loc, dimId = "minecraft:overworld") {
    if (!loc || dimId !== "minecraft:overworld") return false;
    const half = REGION_SPACING * Math.ceil(Math.sqrt(RD_COMMON.raid_cap)) / 2 + REGION_RADIUS;
    return Math.abs(loc.x - ARENA.x) <= half && Math.abs(loc.z - ARENA.z) <= half && loc.y > ARENA.y - 40;
}
function inRegion(loc, centre) { return !!loc && Math.abs(loc.x - centre.x) <= REGION_RADIUS && Math.abs(loc.z - centre.z) <= REGION_RADIUS; }
function jsonProp(holder, key, fallback) {
    try { const v = holder.getDynamicProperty(key); return v === undefined ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
function setJson(holder, key, value) { try { holder.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value)); } catch (e) { } }
function allocateRegion(denKey) {
    const taken = jsonProp(world, REGIONS, {});
    for (let i = 0; i < RD_COMMON.raid_cap; i++) {
        if (taken[i]) continue;
        taken[i] = denKey;
        setJson(world, REGIONS, taken);
        return i;
    }
    return -1;
}
function freeRegion(index) {
    const taken = jsonProp(world, REGIONS, {});
    delete taken[index];
    setJson(world, REGIONS, taken);
}

// --- bosses ---------------------------------------------------------------------------------------------------------
const tierCfg = (tier) => RD_TIERS[Math.max(1, Math.min(7, tier)) - 1];
// the boss's settings: its own where it has them, else its tier's (RaidBoss.applyDefaults)
export function bossSettings(key) {
    const b = RD_BOSSES[key];
    return b ? { ...tierCfg(b.raid_tier), ...b, tier: b.raid_tier, type: b.raid_type ?? "none" } : undefined;
}
function weighted(list, weightOf, random = Math.random) {
    const total = list.reduce((t, x) => t + Math.max(0, weightOf(x)), 0);
    if (total <= 0) return list[Math.floor(random() * list.length)];
    let r = random() * total;
    for (const x of list) { r -= Math.max(0, weightOf(x)); if (r < 0) return x; }
    return list[list.length - 1];
}
// RaidTier.getWeightedRandom over dimension_tier_weights. A tier with no bosses (the mod bundles none for six and seven)
// rolls nothing in the mod and the crystal tries again on its next tick, which comes to the same as drawing among the
// tiers that have them
export function rollTier(random = Math.random) {
    const weights = RD_COMMON.dimension_tier_weights["minecraft:overworld"] ?? [1, 1, 1, 1, 1, 1, 1];
    const have = new Set(Object.values(RD_BOSSES).map((b) => b.raid_tier));
    const tiers = [1, 2, 3, 4, 5, 6, 7].filter((t) => have.has(t));
    return weighted(tiers, (t) => weights[t - 1] ?? 0, random);
}
// RaidRegistry.getRandomRaidBoss: a boss of that tier (and type, when one is given) by weight; adventures only when asked
export function rollBoss({ tier, type, adventure = false } = {}, random = Math.random) {
    const list = Object.keys(RD_BOSSES).filter((k) => {
        const b = RD_BOSSES[k];
        return (!tier || b.raid_tier === tier) && (!type || b.raid_type === type) && (!!b.adventure === adventure || adventure === null);
    });
    if (!list.length) return undefined;
    return weighted(list, (k) => RD_BOSSES[k].weight ?? 20, random);
}
// a species, a boss and a Pokemon the battle names, in the player's language: by the species' entity key, a nickname as it is
const speciesText = (typeId) => keyed(`entity.${typeId}.name`, species.get(typeId) ?? typeId);
function bossText(key) {
    const b = RD_BOSSES[key], typeId = speciesNamed(b?.pokemon?.species);
    return typeId ? speciesText(typeId) : (b?.pokemon?.species ?? key);
}
const monText = (p, fallback) => (p?.species && species.get(p.species) === p.name ? speciesText(p.species) : p?.name ?? fallback);
// the mod's own messages (message.cobblemonraiddens.raid.*), coloured
const M = "message.cobblemonraiddens.raid.";
const said = (colour, key, english, ...args) => join(colour, tr(key, english, ...args));
function bossName(key) {
    const b = RD_BOSSES[key], typeId = speciesNamed(b?.pokemon?.species);
    return typeId ? species.get(typeId) : (b?.pokemon?.species ?? key);
}
// the variant aspects a boss's custom_properties ask for (hisuian=true, striped=blue, dolphin_form=hero)
function formOf(props) {
    for (const p of props ?? []) {
        if (p.value === true) return p.name;
        if (typeof p.value === "string") return p.value;
    }
    return undefined;
}

// RaidMoveSelector: a moveset builder's slot is a list of selectors tried in turn; the moves it draws on are the
// level-up moves up to the level, the TM moves, or both, of the damage categories the Pokemon's attacks suit (both when
// Attack and Sp. Atk are within 10, else the higher), not chosen already; "best" is the highest power times accuracy
// (NEVER_MOVES 0, BAD_MOVES halved), coverage a weighted draw of types not yet chosen. info is species.get's answer
// (baseStats, learnset, tmMoves, types) and MOVES move.get's for the moves it names
export function buildBossMoves(info, level, slots, MOVES, random = Math.random) {
    const stats = info.baseStats ?? info.stats ?? {};
    const cats = Math.abs((stats.atk ?? 0) - (stats.spa ?? 0)) <= 10 ? ["Physical", "Special"] : (stats.atk ?? 0) > (stats.spa ?? 0) ? ["Physical"] : ["Special"];
    const levelUp = [...new Set((info.learnset ?? []).filter(([l]) => l <= level).map(([, m]) => m))];
    const tms = [...new Set(info.tmMoves ?? [])];
    const pools = { level_up: levelUp, tm: tms, move: [...new Set([...levelUp, ...tms])] };
    const chosen = [];
    const ok = (id) => MOVES[id] && cats.includes(MOVES[id].category) && !chosen.includes(id);
    const weight = (id) => (RD_NEVER.includes(id) ? 0 : (MOVES[id].power ?? 0) * (MOVES[id].accuracy === true ? 100 : MOVES[id].accuracy ?? 0) * (RD_BAD.includes(id) ? 0.5 : 1));
    const best = (list) => list.reduce((b, id) => (b === undefined || weight(id) > weight(b) ? id : b), undefined);
    const types = info.types ?? [];
    const select = (sel) => {
        const [pool, what] = sel === "offensive_tm" ? ["tm", "random"] : [sel.split("_").slice(0, -1).join("_"), sel.split("_").at(-1)];
        // move_secondary draws on level-up moves only, as the mod's BEST_MOVE_SECONDARY does
        const list = (sel === "move_secondary" ? pools.level_up : pools[pool] ?? []).filter(ok);
        if (what === "primary") return best(list.filter((id) => MOVES[id].type === types[0]));
        if (what === "secondary") return types[1] ? best(list.filter((id) => MOVES[id].type === types[1])) : undefined;
        if (what === "any") return best(list);
        const pick = what === "coverage" ? list.filter((id) => !chosen.some((c) => MOVES[c]?.type === MOVES[id].type)) : list;
        return pick.length ? weighted(pick, weight, random) : undefined;
    };
    for (const slot of slots) {
        if (typeof slot === "string") { if (MOVES[slot] && !chosen.includes(slot)) chosen.push(slot); continue; }
        for (const sel of slot) { const id = select(sel); if (id) { chosen.push(id); break; } }
    }
    return chosen.filter((id) => !RD_BLACKLIST.moves.includes(id)).slice(0, 4);
}
// the moves a boss of that species and level draws on, asked of the core: its species (with its TM moves) and each move
export async function bossMovesFor(typeId, form, level, slots) {
    const info = await api.request("species.get", { species: typeId, ...(form ? { form } : {}) });
    const ids = new Set([...(info.learnset ?? []).filter(([l]) => l <= level).map(([, m]) => m), ...(info.tmMoves ?? [])]);
    for (const slot of slots ?? []) if (typeof slot === "string") ids.add(slot);
    const moves = (await api.request("move.get", { moves: [...ids] }))?.moves ?? {};
    return { info, moves: buildBossMoves(info, level, slots, moves) };
}
// a boss's moves: its own list (ids and selector slots), else its tier's builder (raid_1 for tiers one and two, raid_2
// for three and four, raid_3 above)
export function bossMoveSlots(key) {
    const b = RD_BOSSES[key];
    return b?.pokemon?.moves ?? RD_BUILDERS[b?.raid_tier <= 2 ? "raid_1" : b?.raid_tier <= 4 ? "raid_2" : "raid_3"];
}

// --- the crystals: what each one holds, by position -------------------------------------------------------------------
// RaidCrystalBlockEntity's data (uuid, the boss, clears, wishes left, the last reset, the players who cleared it) and the
// block states the mod keeps (tier, type, active, can_reset, cycle_mode, is_natural, is_adventure), kept by position
const denKey = (dimId, at) => `cobblemonraiddens:den_${dimId.split(":")[1]}_${at.x}_${at.y}_${at.z}`.replace(/-/g, "m");
function denAt(dim, at) { return jsonProp(world, denKey(dim.id, at), undefined); }
function saveDen(den) {
    setJson(world, den.key, den);
    const index = jsonProp(world, DEN_INDEX, []);
    if (!index.includes(den.key)) { index.push(den.key); setJson(world, DEN_INDEX, index); }
}
function dropDen(key) {
    setJson(world, key, undefined);
    setJson(world, DEN_INDEX, jsonProp(world, DEN_INDEX, []).filter((k) => k !== key));
}
function newDen(dim, at, natural) {
    return { key: denKey(dim.id, at), dim: dim.id, at: { x: at.x, y: at.y, z: at.z }, uuid: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`,
             active: true, natural, canReset: true, cycle: "CONFIG", tier: 1, type: "none", boss: null, clears: 0, cleared: [], wishes: RD_COMMON.wish_uses,
             lastReset: now(), adventure: false, open: false };
}
const now = () => { try { return world.getAbsoluteTime(); } catch (e) { return system.currentTick; } };
function showDen(block, den) {
    const look = lookOf(den);
    try {
        const p = BlockPermutation.resolve(CRYSTAL, { "cobblemonraiddens:look": look % 16, "cobblemonraiddens:look_high": look >= 16 });
        if (block.typeId === CRYSTAL && (block.permutation.getState("cobblemonraiddens:look") !== look % 16 || block.permutation.getState("cobblemonraiddens:look_high") !== look >= 16)) block.setPermutation(p);
    } catch (e) { }
}
// generateRaid: the cycle mode (CONFIG is the config's) says what may change: NONE keeps the boss, LOCK_TIER keeps the
// tier and LOCK_TYPE the type, LOCK_BOTH both, ALL neither
export function generateDen(den, random = Math.random) {
    const mode = den.cycle === "CONFIG" ? RD_COMMON.cycle_mode : den.cycle;
    let key = mode === "NONE" && den.boss && RD_BOSSES[den.boss] ? den.boss : undefined;
    if (!key) {
        const tier = mode === "LOCK_TIER" || mode === "LOCK_BOTH" ? den.tier : rollTier(random);
        const type = mode === "LOCK_TYPE" || mode === "LOCK_BOTH" ? den.type : undefined;
        key = rollBoss({ tier, type, adventure: null }, random) ?? rollBoss({ tier, adventure: null }, random) ?? rollBoss({ adventure: null }, random);
    }
    setBoss(den, key, false);
    return den;
}
// generateRaidBoss: the crystal takes the boss's tier, type and adventure state, turns active, starts its reset clock
// and its clears over; wish uses are refilled unless a wish did it
export function setBoss(den, key, wishUsed) {
    const b = RD_BOSSES[key];
    if (!b) return den;
    den.boss = key; den.tier = b.raid_tier; den.type = b.raid_type ?? "none"; den.active = true; den.adventure = !!b.adventure;
    den.clears = 0; den.cleared = []; den.lastReset = now(); den.open = false;
    if (!wishUsed) den.wishes = RD_COMMON.wish_uses;
    else if (den.wishes > 0) den.wishes--;
    return den;
}

// --- the crystal's tick: chime, sparkle, beam, reset, idle raids --------------------------------------------------
const chimes = new Map(), beamHeights = new Map();
function crystalTick(block) {
    const dim = block.dimension, at = block.location;
    let den = denAt(dim, at);
    // a crystal with no record is a den world generation placed (RaidCrystalFeature): natural, its boss rolled now
    if (!den) { den = generateDen(newDen(dim, at, true)); saveDen(den); }
    const session = sessions.get(den.key);
    // RaidCrystalBlockEntity.tick: the boss again after reset_time, unless a raid is under way
    if (den.canReset && RD_COMMON.reset_time > 0 && !session && now() - (den.lastReset ?? 0) >= RD_COMMON.reset_time * 20) { generateDen(den); saveDen(den); }
    if (den.active && !den.boss) { generateDen(den); saveDen(den); }
    showDen(block, den);
    if (!den.active) return;
    // AMETHYST_BLOCK_CHIME every 120 ticks while active, and the sparkle each second
    const n = (chimes.get(den.key) ?? 0) + 1;
    chimes.set(den.key, n % 6);
    const centre = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
    try { if (n % 6 === 0) dim.playSound("block.amethyst_block.chime", centre, { volume: 0.5, pitch: 1 }); } catch (e) { }
    try { dim.spawnParticle("cobblemonraiddens:raid_den_sparkle", centre); } catch (e) { }
    beam(dim, at, den);
}
// RaidCrystalBeamRenderer: up to the first block that stops light, or 192 past the top of the world under open sky;
// the type's colour (white for an adventure) at the tier's alpha (ClientConfig.beam_strength_*)
const BEAM_ALPHA = [32, 64, 96, 128, 160, 192, 224], ADVENTURE_ALPHA = 255;
function beamHeight(dim, at) {
    const key = `${dim.id}${at.x},${at.y},${at.z}`, cached = beamHeights.get(key);
    if (cached && system.currentTick - cached.at < 100) return cached.h;
    let h = 320 - at.y + 192;
    try {
        const top = dim.getTopmostBlock({ x: at.x, z: at.z });
        if (top && top.location.y > at.y) {
            for (let y = at.y + 1; y <= top.location.y; y++) {
                const b = dim.getBlock({ x: at.x, y, z: at.z });
                if (b && !b.isAir && !b.isLiquid && b.isSolid) { h = y - at.y; break; }
            }
        }
    } catch (e) { }
    beamHeights.set(key, { h, at: system.currentTick });
    return h;
}
function beam(dim, at, den) {
    const colour = den.adventure ? 16777215 : RD_COLOURS[den.type] ?? RD_COLOURS.none;
    const alpha = (den.adventure ? ADVENTURE_ALPHA : BEAM_ALPHA[den.tier - 1] ?? 128) / 255;
    const vars = new MolangVariableMap();
    vars.setColorRGBA("variable.color", { red: ((colour >> 16) & 255) / 255, green: ((colour >> 8) & 255) / 255, blue: (colour & 255) / 255, alpha });
    vars.setFloat("variable.height", beamHeight(dim, at));
    const base = { x: at.x + 0.5, y: at.y, z: at.z + 0.5 }, kind = den.adventure ? "raid_adventure" : "raid_den";
    try { dim.spawnParticle(`cobblemonraiddens:${kind}_beam`, base, vars); dim.spawnParticle(`cobblemonraiddens:${kind}_glow`, base, vars); } catch (e) { }
}
export function registerRaidComponents(registry) {
    registry.registerCustomComponent("cobblemonraiddens:crystal", { onTick: ({ block }) => { try { crystalTick(block); } catch (e) { console.warn(`[raid dens] crystal: ${e}`); } } });
}

// --- sessions -------------------------------------------------------------------------------------------------------
// RaidSession and RaidInstance: the host, the players, those out of lives, the damage each did, the boss's shared
// health pool, the state, and the region the raid is in
const sessions = new Map();   // den key -> session
const raiderOf = new Map();   // player id -> den key
export function sessionOf(playerId) { return sessions.get(raiderOf.get(playerId)); }
export function sessions_() { return sessions; }
export function raiderOf_() { return raiderOf; }
function players(session) { return [...session.players].map((id) => world.getEntity(id)).filter((p) => p?.isValid); }
function tell(session, text) { for (const p of players(session)) try { p.sendMessage(text); } catch (e) { } }
function actionBar(player, text) { try { player.onScreenDisplay.setActionBar(text); } catch (e) { } }

// RaidInstance's pool: health_multiplier times the boss's HP, and with multiplayer_health_multiplier over 1 its share
// again for each player past the first, the fraction left kept as players join
export function poolFor(baseHp, settings, playerCount = 1) {
    let max = Math.max(1, Math.round(baseHp * (settings.health_multiplier ?? 1)));
    const mp = settings.multiplayer_health_multiplier ?? 1;
    if (mp > 1) max += Math.round(baseHp * (settings.health_multiplier ?? 1) * (mp - 1) * Math.max(0, playerCount - 1));
    return max;
}
function rescalePool(session) {
    const max = poolFor(session.baseHp, session.settings, session.players.size);
    if (max === session.poolMax) return;
    session.pool = Math.round(session.pool * (max / session.poolMax));
    session.poolMax = max;
    for (const [id, rb] of session.battles) { rb.seen = session.pool; applyTo(id, [{ hp: { pokemon: "opponent", maxHp: max, hp: session.pool } }]); }
}

function sendHome(player) {
    const home = jsonProp(player, HOME, undefined);
    raiderOf.delete(player.id);
    try { player.removeEffect("resistance"); player.removeEffect("slow_falling"); } catch (e) { }
    if (!home) return;
    try { player.teleport({ x: home.x, y: home.y, z: home.z }, { dimension: world.getDimension(home.dim) }); } catch (e) { }
    setJson(player, HOME, undefined);
}
function bringIn(session, player) {
    if (!jsonProp(player, HOME, undefined) && !inArena(player.location, player.dimension.id)) {
        setJson(player, HOME, { dim: player.dimension.id, x: player.location.x, y: player.location.y, z: player.location.z });
    }
    raiderOf.set(player.id, session.key);
    session.players.add(player.id);
    if (!session.lives.has(player.id)) session.lives.set(player.id, session.settings.lives ?? 1);
    const den = RD_DENS[session.den], c = session.centre;
    const spot = { x: c.x + den.player[0], y: c.y + den.player[1], z: c.z + den.player[2] };
    const facing = { x: c.x + den.boss[0], y: c.y + den.boss[1] + 1, z: c.z + den.boss[2] };
    try { player.addEffect("slow_falling", 200, { amplifier: 0, showParticles: false }); } catch (e) { }
    try { player.teleport(spot, { dimension: world.getDimension("overworld"), facingLocation: facing }); } catch (e) { console.warn(`[raid dens] teleport: ${e}`); }
}

// startRaid: a region, the den placed there, the host taken in; the boss comes once the area has loaded around them
export async function startRaid(player, den) {
    const settings = bossSettings(den.boss);
    if (!settings) { player.sendMessage(said("§c", "cbm.raid.no_boss", "This raid den has no boss.")); return false; }
    const party = await api.request("party.get", { player: player.id }).catch(() => null);
    if (!(Array.isArray(party) && party.some((s) => !s.fainted))) { player.sendMessage(said("§c", "cbm.raid.no_fighter", "You have no Pokemon that can fight.")); return false; }
    if (sessions.has(den.key) || !player.isValid) return false;
    const index = allocateRegion(den.key);
    if (index < 0) { player.sendMessage(said("§c", "cbm.raid.no_room", "There is no room for another raid right now.")); return false; }
    const session = { key: den.key, denAt: den.at, denDim: den.dim, uuid: den.uuid, boss: den.boss, settings, host: player.id, players: new Set(), failed: new Set(),
                      lives: new Map(), damage: new Map(), cheers: new Map(), battles: new Map(), region: index, centre: regionCentre(index),
                      den: RD_DEN_POOL[Math.floor(Math.random() * RD_DEN_POOL.length)] ?? "basic", state: "starting", idle: 0, pool: 0, poolMax: 1, baseHp: 1,
                      requests: [], adventure: settings.adventure ? { nodes: [...settings.adventure.map((n) => ({ ...n })), { type: "boss" }], at: -1 } : null,
                      stage: null };
    sessions.set(den.key, session);
    bringIn(session, player);
    player.sendMessage(said("§6", "cbm.raid.begins", "The raid against %1$s begins! §7(Tier %2$s)", bossText(den.boss), settings.tier));
    waitForArena(session, 0);
    return true;
}
// the region has to be loaded before the den can be placed in it: the host is there already, so it loads in a moment
function waitForArena(session, tries) {
    system.runTimeout(() => {
        if (!sessions.has(session.key)) return;
        const dim = world.getDimension("overworld"), c = session.centre, den = RD_DENS[session.den];
        const corners = [[0, 0], [den.size[0], 0], [0, den.size[2]], [den.size[0], den.size[2]]].map(([dx, dz]) => ({ x: c.x + den.offset[0] + dx, y: c.y, z: c.z + den.offset[2] + dz }));
        let loaded = false;
        try { loaded = corners.every((p) => dim.getBlock(p) !== undefined); } catch (e) { }
        if (!loaded) {
            if (tries > 60) { tell(session, "§cThe raid den could not be reached."); closeRaid(session, false); return; }
            for (const p of players(session)) bringIn(session, p);   // keep them where the den will be
            waitForArena(session, tries + 1);
            return;
        }
        placeDen(session);
    }, 5);
}
function placeDen(session) {
    const dim = world.getDimension("overworld"), c = session.centre, den = RD_DENS[session.den];
    const origin = { x: Math.floor(c.x + den.offset[0]), y: Math.floor(c.y + den.offset[1]), z: Math.floor(c.z + den.offset[2]) };
    clearRegionEntities(session);
    try { world.structureManager.place(`cobblemon:raid_den_${session.den}`, dim, origin, { includeEntities: false }); }
    catch (e) { console.warn(`[raid dens] den: ${e}`); tell(session, "§cThe raid den could not be built."); closeRaid(session, false); return; }
    for (const p of players(session)) bringIn(session, p);
    if (session.adventure) nextNode(session);
    else spawnStage(session, session.boss, true);
}
function clearRegionEntities(session) {
    const dim = world.getDimension("overworld"), c = session.centre;
    try {
        for (const e of dim.getEntities({ location: c, maxDistance: 64 })) if (e.typeId !== "minecraft:player") try { e.remove(); } catch (err) { }
    } catch (e) { }
}
// a boss in the den: RaidBoss.createBossEntity at the tier's level (or its own), six perfect IVs, its ability (the hidden
// one at ha_rate), its moves, shiny at shiny_rate (never, at -1); it stays where it is and nothing hurts it. The core makes
// it (pokemon.spawn) and is told how to treat it by its tags: cobblemon:battle_hooks puts each battle against it to this
// pack first, cobblemon:no_catch drops a ball thrown at it, cobblemon:own_despawn keeps the despawner off it
export const BOSS_TAGS = [BOSS_TAG, "cobblemon:battle_hooks", "cobblemon:no_catch", "cobblemon:own_despawn", "cobblemon:keep_level"];
function bossProperties(typeId, { level, shiny, form, ability, gender, ivs }) {
    return [typeId, `level=${level}`, `shiny=${shiny ? "true" : "false"}`, form ? `form=${form}` : null, ability ? `ability=${ability}` : null, gender ? `gender=${String(gender).toLowerCase()}` : null,
        ...(ivs ? Object.entries({ hp: "hp_iv", atk: "attack_iv", def: "defence_iv", spa: "special_attack_iv", spd: "special_defence_iv", spe: "speed_iv" }).map(([k, w]) => `${w}=${ivs[k]}`) : [])]
        .filter(Boolean);
}
async function spawnStage(session, key, catchable) {
    const c = session.centre, den = RD_DENS[session.den], b = RD_BOSSES[key], settings = bossSettings(key);
    const typeId = speciesNamed(b.pokemon.species);
    if (!typeId) { tell(session, `§cNo such Pokemon: ${b.pokemon.species}`); closeRaid(session, false); return; }
    const at = { x: c.x + den.boss[0], y: c.y + den.boss[1], z: c.z + den.boss[2] };
    const level = settings.boss_level ?? 50, form = formOf(b.boss?.custom_properties) ?? formOf(b.pokemon.custom_properties);
    const shiny = settings.shiny_rate > 0 && Math.random() < 1 / settings.shiny_rate;
    let e, built;
    try {
        built = await bossMovesFor(typeId, form, level, bossMoveSlots(key));
        const hidden = Math.random() < (settings.ha_rate ?? 0) ? built.info.hidden?.[0] : undefined;
        const properties = bossProperties(typeId, { level, shiny, form, ability: b.pokemon.ability ?? hidden, gender: b.pokemon.gender, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } });
        if (built.moves.length) properties.push(`moves=${built.moves.join(",")}`);
        const { entity } = await api.request("pokemon.spawn", { dimension: "minecraft:overworld", location: at, properties });
        e = world.getEntity(entity);
    } catch (err) { warn("boss")(err); }
    if (!sessions.has(session.key)) { try { e?.remove(); } catch (err) { } return; }
    if (!e?.isValid) { tell(session, "§cThe raid boss could not appear."); closeRaid(session, false); return; }
    try {
        for (const t of BOSS_TAGS) e.addTag(t);
        e.setDynamicProperty(RAID_PROP, session.key);
        e.addEffect("resistance", 20000000, { amplifier: 255, showParticles: false });
        e.addEffect("slowness", 20000000, { amplifier: 255, showParticles: false });
        e.addEffect("fire_resistance", 20000000, { amplifier: 0, showParticles: false });
        e.nameTag = `${species.get(typeId)} §c(Raid Boss)`;
    } catch (err) { warn("boss")(err); }
    // the core lays the properties on a tick after the spawn; its stats come from them
    const got = await new Promise((resolve) => system.runTimeout(resolve, 2)).then(() => api.request("pokemon.get", { entity: e.id })).catch(() => null);
    session.stage = { key, entity: e, settings, catchable, typeId, shiny, form, moves: built.moves, ability: got?.ability ?? null };
    session.baseHp = got?.maxHp ?? 100;
    session.poolMax = poolFor(session.baseHp, settings, session.players.size);
    session.pool = session.poolMax;
    session.shared = null;
    session.state = "in_progress";
    tell(session, join(said("§6", `${M}raid_start`, "A powerful %1$s has appeared!", speciesText(typeId)), " ", said("§7", "cbm.raid.use_it", "Use it to battle. (Lv %1$s, %2$s HP)", level, session.pool)));
}

// --- adventures ----------------------------------------------------------------------------------------------------
// RaidSession's adventure nodes in order, then the BossNode: a raid node offers its bosses (a #tag, an @bucket or an id)
// as two weighted options to the host, picking the first after 340 ticks; a recover node heals every party in full
function resolveRefs(refs) {
    const out = new Set();
    for (const ref of refs ?? []) {
        if (ref.startsWith("#")) for (const k of RD_TAGS[ref.slice(1).split(":").at(-1)] ?? []) out.add(k);
        else if (ref.startsWith("@")) continue;   // the bundled buckets are by tier with weight 0, and no adventure uses one
        else if (RD_BOSSES[ref.split(":").at(-1)]) out.add(ref.split(":").at(-1));
    }
    return [...out].filter((k) => RD_BOSSES[k]);
}
function nextNode(session) {
    const adv = session.adventure;
    adv.at++;
    const node = adv.nodes[adv.at];
    if (!node) { finish(session, true); return; }
    if (node.type === "recover") {
        for (const p of players(session)) api.request("party.heal", { player: p.id }).catch(warn("recover"));
        tell(session, said("§a", "cbm.raid.restored", "Your Pokemon were restored!"));
        system.runTimeout(() => nextNode(session), 40);
        return;
    }
    if (node.type === "boss") { system.runTimeout(() => { if (sessions.has(session.key)) spawnStage(session, session.boss, true).catch(warn("boss")); }, 40); return; }
    const bosses = resolveRefs(node.bosses);
    if (!bosses.length) { nextNode(session); return; }
    const one = weighted(bosses, (k) => RD_BOSSES[k].weight ?? 20);
    const others = bosses.filter((k) => k !== one), two = others.length ? weighted(others, (k) => RD_BOSSES[k].weight ?? 20) : one;
    const start = (k) => { if (!node.started && sessions.has(session.key)) { node.started = true; spawnStage(session, k, !!node.can_catch).catch(warn("boss")); } };
    const host = world.getEntity(session.host);
    if (!host?.isValid || one === two) { system.runTimeout(() => start(one), 40); return; }
    system.runTimeout(() => {
        const tile = (k) => join(bossText(k), "\n§8", tr("cbm.raid.tier", "Tier %1$s", RD_BOSSES[k].raid_tier), " ", keyed(`feature.cobblemonraiddens.${RD_BOSSES[k].raid_type}`, RD_BOSSES[k].raid_type));
        new ActionFormData().title(keyed("screen.cobblemonraiddens.adventure.title", "Choose Your Path")).body(keyed("cbm.raid.next_question", "Which Pokemon will you face next?"))
            .button(tile(one)).button(tile(two))
            .show(host).then((r) => start(r.selection === 1 ? two : one)).catch(() => start(one));
    }, 40);
    system.runTimeout(() => start(one), 340);
}

// --- joining -------------------------------------------------------------------------------------------------------
// RaidCrystalBlock.useWithoutItem: inactive, or cleared max_clears times, or busy: "not active"; cleared by this player:
// "already cleared"; in it already: back in; nobody in it: this player hosts; full: "lobby is full"; an adventure under
// way: no joining; otherwise a request goes to the host
export function useCrystal(player, block, itemId) {
    const dim = block.dimension, at = block.location;
    let den = denAt(dim, at);
    if (!den) { den = generateDen(newDen(dim, at, false)); saveDen(den); }
    if (RD_WISHING[itemId?.split(":")[1]]) { useWishingPiece(player, den, itemId); return; }
    const session = sessions.get(den.key);
    if (session?.players.has(player.id) && !session.failed.has(player.id)) { bringIn(session, player); return; }
    if (!den.active || !den.boss || (session && session.state !== "in_progress" && session.state !== "starting")) { actionBar(player, said("§c", `${M}is_not_active`, "The raid den is not active right now.")); return; }
    const settings = bossSettings(den.boss);
    if (den.clears >= settings.max_clears) { actionBar(player, said("§c", `${M}is_not_active`, "The raid den is not active right now.")); return; }
    if (settings.all_require_unique !== false && den.cleared.includes(player.id)) { actionBar(player, said("§c", `${M}player_cleared`, "You have already cleared this raid.")); return; }
    if (sessionOf(player.id) && sessionOf(player.id) !== session) { actionBar(player, said("§c", `${M}already_participating`, "You are already participating in another raid.")); return; }
    // keys: an adventure's own (raidite), or the tier's requires_key; the den stays open once a unique key is used
    const key = settings.key ?? (settings.requires_key ? "cobblemonraiddens:raidite" : undefined);
    if (key && !den.open && !session) {
        if (itemId !== key) { actionBar(player, said("§c", `${M}no_unique_key`, "You need %s to join this raid!", keyed(`item.${key}.name`, key.split(":")[1].replace(/_/g, " ")))); return; }
        consumeHand(player);
        den.open = true; saveDen(den);
    }
    if (!session) { startRaid(player, den).catch(warn("start")); return; }
    if (session.players.size >= (settings.max_players ?? 4)) { actionBar(player, said("§c", `${M}lobby_is_full`, "This lobby is already full!")); return; }
    if (session.adventure && session.adventure.at >= 0) { actionBar(player, said("§c", `${M}adventure_started`, "The raid adventure has already started.")); return; }
    requestJoin(session, player);
}
function requestJoin(session, player) {
    const host = world.getEntity(session.host);
    if (!host?.isValid) { actionBar(player, said("§c", `${M}no_host`, "The host could not be reached...")); return; }
    if (session.requests.includes(player.id)) { actionBar(player, said("§7", `${M}already_in_queue`, "You are already waiting to join a raid.")); return; }
    session.requests.push(player.id);
    actionBar(player, said("§7", "cbm.raid.request_sent", "A request to join was sent to the host."));
    new MessageFormData().title(keyed("screen.cobblemonraiddens.request.title", "New Join Request!")).body(tr("screen.cobblemonraiddens.request.description", "%s has requested to join the raid.", player.name)).button1(keyed("screen.cobblemonraiddens.request.accept", "Accept")).button2(keyed("screen.cobblemonraiddens.request.deny", "Deny")).show(host).then((r) => {
        session.requests = session.requests.filter((id) => id !== player.id);
        if (!sessions.has(session.key) || !player.isValid) return;
        if (r.selection !== 0) { player.sendMessage(said("§c", `${M}rejected_request`, "%s has rejected your join request.", host.name)); return; }
        if (session.players.size >= (session.settings.max_players ?? 4)) { player.sendMessage(said("§c", `${M}lobby_is_full`, "This lobby is already full!")); return; }
        bringIn(session, player);
        rescalePool(session);
        tell(session, said("§a", "battle.cobblemonraiddens.player_join", "%1$s has joined the raid!", player.name));
    }).catch(() => { session.requests = session.requests.filter((id) => id !== player.id); });
}
// the Wishing Piece on a crystal that can reset and has wishes left: a new boss of a tier from the piece's range
function useWishingPiece(player, den, itemId) {
    const [lo, hi] = RD_WISHING[itemId.split(":")[1]];
    if (sessions.has(den.key)) { actionBar(player, said("§c", "cbm.raid.under_way", "A raid is under way here.")); return; }
    if (!den.canReset || den.wishes === 0) { actionBar(player, said("§c", "cbm.raid.no_wish", "This crystal cannot take a wish.")); return; }
    const have = new Set(Object.values(RD_BOSSES).map((b) => b.raid_tier));
    const weights = RD_COMMON.dimension_tier_weights["minecraft:overworld"];
    const tiers = [1, 2, 3, 4, 5, 6, 7].filter((t) => t >= lo && t <= hi && have.has(t));
    if (!tiers.length) { actionBar(player, said("§c", "cbm.raid.wish_nothing", "Nothing answers the wish.")); return; }
    const key = rollBoss({ tier: weighted(tiers, (t) => weights[t - 1]), adventure: null });
    if (!key) return;
    setBoss(den, key, true);
    saveDen(den);
    consumeHand(player);
    try { player.dimension.playSound("block.amethyst_block.resonate", den.at); } catch (e) { }
    actionBar(player, said("§d", "cbm.raid.wish_holds", "The crystal now holds %1$s (Tier %2$s).", bossText(key), den.tier));
}

// --- the battles: the turn hooks this pack answers -------------------------------------------------------------------
export function isRaidBoss(e) { try { return !!e?.hasTag?.(BOSS_TAG); } catch (err) { return false; } }
function sessionOfBoss(boss) { try { return sessions.get(boss?.getDynamicProperty(RAID_PROP)); } catch (e) { return undefined; } }
function sessionOfBattle(id) { for (const s of sessions.values()) if (s.battles.has(id)) return s; return undefined; }
// effects on one of the raid's battles, through the core; one that has ended meanwhile is no matter
function applyTo(id, effects, useTurn = false) {
    return api.request("battle.apply", { battle: id, effects, ...(useTurn ? { useTurn: true } : {}) }).catch((e) => {
        if (useTurn) throw e;
        if (e?.code !== "not_found") warn("battle.apply")(e);
        return null;
    });
}
// battle.starting for a battle against a boss (cobblemon:battle_hooks): only one of its raiders with lives left, not in
// battle with it already, battles it; anyone else is told no. The battle is claimed: in it the boss's HP is the pool
// (no experience comes from it), its blacklisted ability and moves do nothing (BlacklistConfig), a raid party of one
// cannot switch, and Run ends it at once (the den has no 32 blocks to run)
export function onStarting({ battle: id, player, foe }) {
    const boss = world.getEntity(String(foe?.entity));
    if (!isRaidBoss(boss)) return [];
    const session = sessionOfBoss(boss);
    if (!session || session.stage?.entity?.id !== boss.id || session.state !== "in_progress" || session.ending) return [{ refuse: "§cThis raid is over." }];
    if (!session.players.has(player)) return [{ refuse: "§cYou are not in this raid." }];
    if (session.failed.has(player)) return [{ refuse: "§cYou are out of this raid." }];
    if ([...session.battles.values()].some((rb) => rb.player === player)) return [{ refuse: "§cYou are already battling the raid boss." }];
    session.battles.set(id, { player, seen: session.pool, snap: null });
    const name = species.get(session.stage.typeId) ?? "Raid Boss", level = session.stage.settings.boss_level ?? 50;
    return [{ claim: true }, { appeared: `§6The raid boss ${name} stands before you! §7(Lv ${level})` },
        { foe: { maxHp: session.poolMax, hp: Math.max(1, session.pool), removeMoves: RD_BLACKLIST.moves, ...(RD_BLACKLIST.abilities.includes(session.stage.ability) ? { ability: null } : {}) } },
        { rules: { noSwitch: (session.settings.raid_party_size ?? 1) <= 1, fleeAtOnce: "§7You fled from the raid battle." } }];
}
// Showdown's raidboss condition: what the boss lost in a battle since this pack last looked comes off the pool (and counts
// as this player's damage), what it healed goes back on, and the other battles move by as much. Their own changes are
// added on top (a change, not a value), so a move under way in one of them is never lost
function syncPool(session, id, rb, bossHp) {
    const delta = rb.seen - bossHp;
    rb.seen = bossHp;
    if (!delta) return;
    if (delta > 0) session.damage.set(rb.player, (session.damage.get(rb.player) ?? 0) + Math.min(delta, session.pool));
    const before = session.pool;
    session.pool = Math.max(0, Math.min(session.poolMax, session.pool - delta));
    const moved = session.pool - before;
    if (moved) for (const [other, ob] of session.battles) if (other !== id) { ob.seen += moved; applyTo(other, [{ hp: { pokemon: "opponent", change: moved } }]); }
    if (session.pool <= 0 && session.state === "in_progress") stageWon(session);
}
// the boss's stat stages, status and the battle's weather and terrain, which the raid's battles share when there are few
// enough raiders to sync (max_players_for_support): what this battle changed since it last looked goes to the raid, then
// it takes the raid's
const snapOf = (boss, field) => ({ stages: JSON.stringify(boss.stages ?? {}), status: boss.status ?? null, weather: JSON.stringify(field?.weather ?? null), terrain: JSON.stringify(field?.terrain ?? null) });
export function onTurnStart({ battle: id, sides, field }) {
    const session = sessionOfBattle(id), rb = session?.battles.get(id);
    if (!rb) return [];
    if (session.state !== "in_progress" || session.ending) return [{ hold: true }];
    const boss = sides?.opponent?.[0];
    if (!boss) return [];
    syncPool(session, id, rb, boss.hp);
    if (session.ending) return [{ hold: true }];
    const effects = [{ hp: { pokemon: "opponent", hp: session.pool } }];
    rb.seen = session.pool;
    if (session.players.size <= (RD_COMMON.max_players_for_support ?? 4)) {
        const now = snapOf(boss, field), shared = (session.shared ??= { ...now });
        if (rb.snap) for (const k of Object.keys(now)) if (now[k] !== rb.snap[k]) shared[k] = now[k];
        effects.push({ stages: { pokemon: "opponent", stages: JSON.parse(shared.stages) } }, { status: { pokemon: "opponent", status: shared.status } },
            { field: { weather: JSON.parse(shared.weather), terrain: JSON.parse(shared.terrain) } });
        rb.snap = { ...shared };
    }
    return effects;
}
// each move: the boss's HP into the pool at once, and a raider's support move (raid/support/*.json) reaching every other
// raider's Pokemon: Heal Bell's cure, Life Dew's heal, Howl's boosts
export function onAfterMove({ battle: id, side, pokemon, target, move }) {
    const session = sessionOfBattle(id), rb = session?.battles.get(id);
    if (!rb || session.state !== "in_progress" || session.ending) return [];
    const boss = side === "opponent" ? pokemon : target;
    if (boss && Number.isFinite(boss.hp)) syncPool(session, id, rb, boss.hp);
    const support = side === "player" ? RD_SUPPORT[move] : null;
    if (support && session.players.size <= (RD_COMMON.max_players_for_support ?? 4)) {
        const effects = [];
        if (support.cure) effects.push({ status: { pokemon: "player", status: null } });
        if (support.heal) effects.push({ hp: { pokemon: "player", heal: support.heal } });
        if (support.boosts) effects.push({ boost: { pokemon: "player", boosts: support.boosts } });
        effects.push({ say: said("§a", "cbm.raid.support_reached", "%1$s's %2$s reached your Pokemon!", monText(pokemon, keyed("cbm.raid.a_raider", "A raider's Pokemon")), keyed(`cobblemon.move.${move}`, moveNames.get(move) ?? move)) });
        for (const other of session.battles.keys()) if (other !== id) applyTo(other, effects);
    }
    return [];
}
const moveNames = new Map();   // the support moves' names, asked once (main.js)
export function useMoveNames(moves) { for (const [id, m] of Object.entries(moves ?? {})) moveNames.set(id, m.name); }
// the boss fainted in one of the battles: the raid is won for every raider at once (RaidInstance.queueStopInstance, 60
// ticks on), and the battle waits for that
export function onFaint({ battle: id, side, pokemon }) {
    const session = sessionOfBattle(id);
    if (!session || side !== "opponent") return [];
    if (session.state === "in_progress") { session.pool = 0; stageWon(session); }
    return [{ say: said("§a", "cbm.raid.was_defeated", "%1$s was defeated!", monText(pokemon, keyed("cbm.raid.the_boss", "The raid boss"))) }, { hold: true }];
}
// a raider's battle ended: unless the raid is over, they have lost a life (RaidInstance.removePlayer), and once every
// raider is out of lives the raid has failed
export function onBattleEnded({ battle: id }) {
    const session = sessionOfBattle(id), rb = session?.battles.get(id);
    if (!rb) return;
    session.battles.delete(id);
    if (session.state !== "in_progress" || session.ending) return;
    const pid = rb.player, player = world.getEntity(pid), shared = session.settings.players_share_lives;
    const left = shared ? (session.sharedLives = (session.sharedLives ?? session.settings.lives ?? 1) - 1) : (session.lives.get(pid) ?? 1) - 1;
    session.lives.set(pid, left);
    if (left <= 0) {
        session.failed.add(pid);
        try { player?.sendMessage(said("§c", "cbm.raid.out", "You are out of the raid.")); } catch (e) { }
    } else try { player?.sendMessage(left === 1 ? said("§e", "cbm.raid.life_left", "1 life left. Heal and battle the boss again.") : said("§e", "cbm.raid.lives_left", "%1$s lives left. Heal and battle the boss again.", left)); } catch (e) { }
    if (shared && left <= 0) for (const p of session.players) session.failed.add(p);
    if ([...session.players].every((p) => session.failed.has(p))) finish(session, false);
}

// --- cheers ----------------------------------------------------------------------------------------------------------
// The cheers (bag items, in a raid battle only, max_cheers each): Attack and Defense raise the stats of every raider's
// Pokemon (the mod's 1.5x is a stage), Heal heals each half its HP and cures its status. Used from a minimised raid
// battle, as the port's other battle items are, and it is the turn
const CHEER_TEXT = { attack: "Attack rose for everyone!", defense: "Defense rose for everyone!", heal: "Everyone's Pokemon were healed!" };
// each cheer's line: the mod's "%1$s cheered with ..." and what it did, by key
const cheerText = (kind, name) => join(tr(`battle.cobblemonraiddens.cheer.cheer_${kind}`, kind === "attack" ? '%1$s cheered with "Go All Out"!' : kind === "defense" ? '%1$s cheered with "Hang tough"!' : '%1$s cheered with "Heal up"!', name),
    " ", kind === "attack" ? keyed("cbm.raid.cheer_attack", CHEER_TEXT.attack) : kind === "defense" ? keyed("cbm.raid.cheer_defense", CHEER_TEXT.defense) : keyed("cbm.raid.cheer_heal", CHEER_TEXT.heal));
export async function useCheer(player, itemId) {
    const kind = CHEERS[itemId], session = sessionOf(player.id);
    if (!kind) return false;
    const own = session ? [...session.battles].find(([, rb]) => rb.player === player.id)?.[0] : undefined;
    if (!own) { actionBar(player, said("§c", "cbm.raid.cheer_only", "Cheers can only be used in a raid battle.")); return true; }
    const used = session.cheers.get(player.id) ?? 0;
    if (used >= (session.settings.max_cheers ?? 3)) { actionBar(player, said("§c", "battle.cobblemonraiddens.cheer.cannot", "You have no more cheers left.")); return true; }
    const effects = kind === "attack" ? [{ boost: { pokemon: "player", boosts: { atk: 1, spa: 1 } } }]
        : kind === "defense" ? [{ boost: { pokemon: "player", boosts: { def: 1, spd: 1 } } }]
        : [{ hp: { pokemon: "player", heal: 0.5 } }, { status: { pokemon: "player", status: null } }];
    effects.push({ say: join("§a", cheerText(kind, player.name)) });
    // the cheering raider's own battle first, as their turn: refused while its battle screen is open
    try { await applyTo(own, effects, true); }
    catch (e) { actionBar(player, e?.code === "busy" ? said("§7", "cbm.raid.cheer_busy", "Sneak out of the battle menu to use a Cheer.") : said("§c", "cbm.raid.cheer_only", "Cheers can only be used in a raid battle.")); return true; }
    session.cheers.set(player.id, used + 1);
    consumeHand(player);
    for (const other of session.battles.keys()) if (other !== own) applyTo(other, effects);
    return true;
}

// --- winning, losing and closing ------------------------------------------------------------------------------------
// the raid's battles ended by this pack: forgotten first, so their battle.ended takes no life
function endBattles(session, text) {
    const ids = [...session.battles.keys()];
    session.battles.clear();
    for (const id of ids) applyTo(id, [{ end: { ...(text ? { text } : {}), winner: "player" } }]);
}
function stageWon(session) {
    if (session.ending) return;
    session.ending = true;
    tell(session, said("§a", "cbm.raid.won", "The raid boss was defeated!"));
    system.runTimeout(() => {
        endBattles(session, "§aThe raid battle is over.");
        const stage = session.stage;
        try { stage?.entity?.isValid && stage.entity.remove(); } catch (e) { }
        session.ending = false;
        if (session.adventure && session.adventure.nodes[session.adventure.at]?.type !== "boss") {
            if (stage?.catchable) rewardAll(session, stage);
            session.state = "between";
            nextNode(session);
            return;
        }
        finish(session, true);
    }, 60);
}
// handleSuccess / handleFailed, then the raid closes: success clears the den for these players (clearRaid), the
// rewards go out, each one's first uncharged Raid Shard gains the tier's energy and their CobbleDollars the boss's
// currency; they are taken home ten seconds on
function finish(session, won) {
    if (session.state === "success" || session.state === "failed") return;
    session.state = won ? "success" : "failed";
    endBattles(session);
    const den = jsonProp(world, session.key, undefined);
    if (won) {
        const stage = session.stage ?? { key: session.boss, settings: session.settings, catchable: true };
        rewardAll(session, stage);
        if (den) {
            den.clears++;
            for (const p of session.players) if (!den.cleared.includes(p)) den.cleared.push(p);
            if (den.clears >= (session.settings.max_clears ?? 3)) den.active = false;
            saveDen(den);
        }
    } else {
        tell(session, said("§c", `${M}raid_fail`, "The raid boss was too strong!"));
        if (den && RD_COMMON.max_clears_include_fails) { den.clears++; if (den.clears >= (session.settings.max_clears ?? 3)) den.active = false; saveDen(den); }
        if (den && !RD_COMMON.retry_failed_raids) { for (const p of session.players) if (!den.cleared.includes(p)) den.cleared.push(p); saveDen(den); }
    }
    try { session.stage?.entity?.isValid && session.stage.entity.remove(); } catch (e) { }
    system.runTimeout(() => closeRaid(session), 200);
}
export function closeRaid(session) {
    if (!sessions.has(session.key)) return;
    sessions.delete(session.key);
    endBattles(session);
    for (const id of session.players) {
        const p = world.getEntity(id);
        if (p?.isValid) sendHome(p); else raiderOf.delete(id);
    }
    try { session.stage?.entity?.isValid && session.stage.entity.remove(); } catch (e) { }
    clearRegionEntities(session);
    freeRegion(session.region);
}
// required_damage, then RewardDistributionContext over max_catches (-1 everyone); a player who may catch it is asked
// (RewardHandler.sendRewardMessage), the rest get the pouch
function rewardAll(session, stage) {
    const settings = stage.settings, list = players(session);   // the session's active players, as handleSuccess takes them
    const eligible = list.filter((p) => !(settings.required_damage > 0) || (session.damage.get(p.id) ?? 0) / session.poolMax >= settings.required_damage);
    for (const p of list) if (!eligible.includes(p)) actionBar(p, said("§c", `${M}not_enough_damage`, "You did not deal enough damage!"));
    let catchers = settings.max_catches === 0 || !stage.catchable ? [] : [...eligible];
    if (settings.max_catches > 0 && catchers.length > settings.max_catches) catchers = catchers.sort(() => Math.random() - 0.5).slice(0, settings.max_catches);
    for (const p of eligible) {
        // RaidEvents: a win charges the first Raid Shard short of required_energy, and pays the boss's currency through
        // CobbleDollars when it is there
        chargeShard(p, settings.energy ?? 0);
        if ((settings.currency ?? 0) > 0) api.request("earn", { player: p.id, amount: settings.currency }, "cobbledollars").catch(() => { });
        if (catchers.includes(p)) offerReward(p, session, stage);
        else givePouch(p, stage, false);
    }
}
// the reward Pokemon (RaidBoss.getRewardPokemon): the boss at reward_level with the tier's perfect IVs, shininess,
// gender and moves as the boss had them (sync_rewards), as properties for party.give
export function rewardProperties(stage, ballId, random = Math.random) {
    const b = RD_BOSSES[stage.key], settings = stage.settings, typeId = stage.typeId ?? speciesNamed(b.pokemon.species);
    if (!typeId) return undefined;
    const ivs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const keys = Object.keys(ivs).sort(() => random() - 0.5);
    for (const k of Object.keys(ivs)) ivs[k] = Math.floor(random() * 32);
    for (const k of keys.slice(0, settings.ivs ?? 0)) ivs[k] = 31;
    const props = bossProperties(typeId, { level: settings.reward_level ?? 50, shiny: !!stage.shiny, form: stage.form ?? formOf(b.pokemon.custom_properties), ability: b.pokemon.ability, gender: b.pokemon.gender, ivs });
    if (stage.moves?.length) props.push(`moves=${stage.moves.join(",")}`);
    if (ballId) props.push(`pokeball=${ballId}`);
    return { typeId, properties: props, marks: settings.marks ?? [] };   // the tier's marks (seven: the Mightiest Mark)
}
function offerReward(player, session, stage) {
    const made = rewardProperties(stage);
    if (!made) { givePouch(player, stage, false); return; }
    const name = species.get(made.typeId), rate = stage.settings.catch_rate ?? 1;
    const ask = () => new MessageFormData().title(keyed("screen.cobblemonraiddens.reward.title", "Raid Success!"))
        .body(join(tr("screen.cobblemonraiddens.reward.description.1", "Would you like to catch %s?", speciesText(made.typeId)), "\n\n", said("§7", "cbm.raid.hold_ball", "Hold a Poke Ball in your main hand. Catch chance: %1$s percent", Math.round(rate * 100))))
        .button1(keyed("screen.cobblemonraiddens.reward.pokemon", "Catch")).button2(keyed("screen.cobblemonraiddens.reward.item", "Pass")).show(player).then(async (r) => {
            if (!player.isValid) return;
            // a form closed without a choice (Escape, or the trip home closing it) asks again: only Pass gives up the catch
            if (r.canceled) { system.runTimeout(ask, 20); return; }
            if (r.selection !== 0) { givePouch(player, stage, false); actionBar(player, said("§a", "message.cobblemonraiddens.reward.reward_item", "You have received the reward!")); console.warn(`[raid dens] ${player.name} passed on ${name}`); return; }
            const hand = heldItem(player), ballId = hand?.typeId;
            if (!isBall(ballId)) { actionBar(player, said("§c", "message.cobblemonraiddens.reward.reward_not_pokeball", "You need to hold a Pokeball to claim the Pokemon.")); system.runTimeout(ask, 20); return; }
            // checkCatchingCharm: a Catching Charm in the offhand multiplies the rate by one plus its boost, and is used up
            let chance = rate;
            const off = offhand(player);
            if (off?.typeId === CHARM) { chance = Math.max(0, Math.min(1, chance * (1 + charmBoost(off)))); useOffhand(player); }
            if (Math.random() < chance) {
                const { properties, marks } = rewardProperties(stage, ballId);
                let where;
                try { where = await api.request("party.give", { player: player.id, properties }); }
                catch (e) { player.sendMessage(e?.code === "denied" ? said("§c", "cbm.raid.party_full", "The party and the PC are full.") : `§c${e?.message ?? e}`); givePouch(player, stage, false); return; }
                if (marks.length) {
                    const ref = where.pid ? { owner: player.id, pid: where.pid } : { owner: player.id, box: where.box, slot: where.slot };
                    api.request("pokemon.edit", { ...ref, set: { marks } }).catch(warn("marks"));
                }
                consumeHand(player);
                try { player.playSound("cobblemon.poke_ball.capture_succeeded"); } catch (e) { }
                actionBar(player, said("§a", "message.cobblemonraiddens.reward.reward_pokemon", "You have received the Pokemon!"));
                console.warn(`[raid dens] ${player.name} caught ${name}${where.box !== undefined ? ` (box ${where.box + 1})` : ""}`);
                givePouch(player, stage, false);
            } else { actionBar(player, said("§c", "message.cobblemonraiddens.reward.failed_catch_rate", "The Pokemon broke free!")); console.warn(`[raid dens] ${name} broke free from ${player.name}`); givePouch(player, stage, true); }
        }).catch((e) => { console.warn(`[raid dens] reward form failed: ${e}`); givePouch(player, stage, false); });
    ask();
}
// a Poke Ball: Cobblemon's balls are its items named for them (cobblemon:poke_ball, cobblemon:great_ball...)
const isBall = (id) => typeof id === "string" && id.startsWith("cobblemon:") && /_ball$/.test(id);
function heldItem(player) { try { return player.getComponent("minecraft:inventory").container.getItem(player.selectedSlotIndex); } catch (e) { return undefined; } }
function offhand(player) { try { return player.getComponent("minecraft:equippable").getEquipment("Offhand"); } catch (e) { return undefined; } }
function useOffhand(player) {
    try {
        const eq = player.getComponent("minecraft:equippable"), it = eq.getEquipment("Offhand");
        if (!it) return;
        if (it.amount > 1) { it.amount--; eq.setEquipment("Offhand", it); } else eq.setEquipment("Offhand", undefined);
    } catch (e) { }
}
// the charm's catch_boost, kept in its lore as a percentage (Bedrock items keep no data components)
export function charmBoost(item) {
    const line = (item?.getLore?.() ?? []).find((l) => /Catch rate \+\d+%/.test(l));
    return line ? Number(line.match(/\+(\d+)%/)[1]) / 100 : 0;
}

// --- the Raid Pouch ------------------------------------------------------------------------------------------------
// buildRaidPouch: the boss's tier, feature, type, id and whether it carries the bonus loot (a failed catch); opening it
// rolls the tier's loot table (raid/tier/<tier>.json)
// an item into the inventory, what does not fit dropped at the player's feet
function giveItem(player, stack) {
    try {
        const left = player.getComponent("minecraft:inventory").container.addItem(stack);
        if (left) player.dimension.spawnItem(left, player.location);
    } catch (e) { }
}
function givePouch(player, stage, bonus) {
    const b = RD_BOSSES[stage.key];
    const item = new ItemStack(POUCH, 1);
    const data = { tier: b?.raid_tier ?? 1, type: b?.raid_type ?? "none", boss: stage.key, bonus: !!bonus, adventure: !!b?.adventure, feature: "default" };
    try { item.setDynamicProperty("cobblemonraiddens:pouch", JSON.stringify(data)); } catch (e) { }
    try { item.setLore([`§7Tier ${data.tier} ${data.type}`, `§7${bossName(stage.key)}${bonus ? " §6(Bonus)" : ""}`]); } catch (e) { }
    giveItem(player, item);
}
const TIER_NAMES = ["tier_one", "tier_two", "tier_three", "tier_four", "tier_five", "tier_six", "tier_seven"];
// the loot table interpreter: rolls (a number or uniform), bonus rolls, weighted entries, set_count, the pouch's
// conditions (raid_pouch_condition: tier, type, feature, adventure; bonus_loot_condition) and the mod's functions:
// gem_type (the pouch type's gem), tm_type (a TM of that type), tera_shards and max_mushrooms (Mega Showdown's), the
// Shadowed Hearts scents and shards (not ported: nothing), set_components (the charm's catch boost)
export function rollPouch(pouch, random = Math.random) {
    const table = RD_LOOT[TIER_NAMES[(pouch.tier ?? 1) - 1]] ?? [];
    const out = [];
    // NumberProvider.getInt: a uniform's whole numbers from its floored min to its floored max, both included
    const num = (v) => {
        if (typeof v === "number") return Math.floor(v);
        if (v?.type === "minecraft:uniform") { const lo = Math.floor(v.min), hi = Math.floor(v.max); return lo + Math.floor(random() * (hi - lo + 1)); }
        if (v?.type === "minecraft:binomial") return Array.from({ length: v.n }, () => random() < v.p).filter(Boolean).length;
        return Math.floor(Number(v?.value ?? v ?? 1));
    };
    const passes = (conds) => (conds ?? []).every((c) => {
        if (c.condition === "cobblemonraiddens:raid_pouch_condition") {
            if (c.tier && c.tier !== `TIER_${["ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN"][(pouch.tier ?? 1) - 1]}` && c.tier !== TIER_NAMES[(pouch.tier ?? 1) - 1]) return false;
            if (c.type && c.type.toLowerCase() !== pouch.type) return false;
            if (c.feature && c.feature.toLowerCase() !== (pouch.feature ?? "default")) return false;
            if (c.is_adventure !== undefined && !!c.is_adventure !== !!pouch.adventure) return false;
            return true;
        }
        if (c.condition === "cobblemonraiddens:bonus_loot_condition") return !!pouch.bonus;   // BonusLootCondition: the pouch's bonus component
        if (c.condition === "minecraft:random_chance") return random() < (c.chance ?? 1);
        return true;
    });
    for (const pool of table) {
        if (!passes(pool.conditions)) continue;
        const rolls = num(pool.rolls ?? 1);   // bonus_rolls count per point of luck, which a pouch's opener has none of
        const entries = (pool.entries ?? []).filter((e) => passes(e.conditions));
        for (let r = 0; r < rolls && entries.length; r++) {
            const e = weighted(entries, (x) => x.weight ?? 1, random);
            if (!e || e.type === "minecraft:empty") continue;
            let id = e.name, count = 1, boost = 0;
            for (const fn of e.functions ?? []) {
                if (!passes(fn.conditions)) continue;
                if (fn.function === "minecraft:set_count") count = fn.add ? count + Math.floor(num(fn.count)) : Math.floor(num(fn.count));
                else if (fn.function === "cobblemonraiddens:gem_type_function") id = `cobblemon:${pouch.type === "none" || pouch.type === "stellar" ? LOOK_TYPES[Math.floor(random() * 18)] : pouch.type}_gem`;
                else if (fn.function === "cobblemonraiddens:tm_type_function") id = tmOfType(pouch.type, random) ?? id;
                else if (fn.function === "cobblemonraiddens:tera_shards_function") id = `mega_showdown:${pouch.type === "none" ? "stellar" : pouch.type}_tera_shard`;
                else if (fn.function === "cobblemonraiddens:max_mushrooms_function") id = "mega_showdown:max_mushroom";
                else if (fn.function === "cobblemonraiddens:scents_function" || fn.function === "cobblemonraiddens:shadow_shards_function") id = null;
                else if (fn.function === "minecraft:set_components") boost = Number(fn.components?.["cobblemonraiddens:catch_boost"] ?? 0);
            }
            // an entry of air is a placeholder its function fills (gem_type, tm_type); air left as it is gives nothing
            if (id && id !== "minecraft:air" && count > 0) out.push({ id, count, boost });
        }
    }
    return out;
}
function tmOfType(type, random) {
    const list = tms.filter((tm) => tm.type === type);   // the core's TMs (tm.list)
    return list.length ? list[Math.floor(random() * list.length)].item : undefined;
}
// RaidPouchItem.use: the loot, the level-up sound, the pouch used up
function openPouch(player, item) {
    let data;
    try { data = JSON.parse(item.getDynamicProperty("cobblemonraiddens:pouch") ?? "null"); } catch (e) { }
    data ??= { tier: 1, type: "none", feature: "default" };
    consumeHand(player);
    for (const { id, count, boost } of rollPouch(data)) {
        let stack;
        try { stack = new ItemStack(id, Math.min(count, 64)); } catch (e) { continue; }
        if (boost) try { stack.setLore([`§7Catch rate +${Math.round(boost * 100)}%`]); } catch (e) { }
        giveItem(player, stack);
    }
    try { player.playSound("random.levelup", { volume: 0.6, pitch: 1 }); } catch (e) { }
}

// --- the Raid Shard --------------------------------------------------------------------------------------------------
// RAID_ENERGY: each won raid charges the first shard (hotbar, then the rest, then the offhand) still short of
// required_energy by the tier's energy; its icon changes at half and full; used when full, it becomes a Raid Den Crystal
export function shardIdFor(energy) {
    const need = RD_COMMON.required_energy ?? 100;
    return energy >= need ? SHARDS[2] : energy >= need / 2 ? SHARDS[1] : SHARDS[0];
}
function energyOf(item) { try { return Number(item.getDynamicProperty(SHARD_ENERGY) ?? 0); } catch (e) { return 0; } }
function chargeShard(player, energy) {
    if (!(energy > 0)) return;
    let inv;
    try { inv = player.getComponent("minecraft:inventory").container; } catch (e) { return; }
    for (let i = 0; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (!it || !SHARDS.includes(it.typeId) || energyOf(it) >= RD_COMMON.required_energy) continue;
        const value = Math.min(RD_COMMON.required_energy, energyOf(it) + energy);
        const next = new ItemStack(shardIdFor(value), 1);
        try { next.setDynamicProperty(SHARD_ENERGY, value); next.setLore([`§7Raid energy: ${value}/${RD_COMMON.required_energy}`]); } catch (e) { }
        inv.setItem(i, next);
        return;
    }
}
function useShard(player, item) {
    if (energyOf(item) < RD_COMMON.required_energy) { actionBar(player, said("§c", "message.cobblemonraiddens.raid_shard.not_fully_charged", "You have not gathered enough raid energy.")); return; }
    try {
        player.getComponent("minecraft:inventory").container.setItem(player.selectedSlotIndex, new ItemStack(CRYSTAL, 1));
        player.playSound("random.orb", { volume: 0.8, pitch: 0.8 });
    } catch (e) { }
}

// --- events ----------------------------------------------------------------------------------------------------------
export function start() {
    // a world opened with raiders still in the arena (the raid did not survive the restart): they go home, and the
    // regions are free again
    setJson(world, REGIONS, {});
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
        const { block, player, itemStack } = event;
        if (block.typeId !== CRYSTAL) return;
        if (player.isSneaking && itemStack?.typeId === CRYSTAL) return;   // placing another against it
        event.cancel = true;
        if (!event.isFirstEvent) return;
        system.run(() => { if (block.isValid !== false) useCrystal(player, block, itemStack?.typeId); });
    });
    world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
        if (source?.typeId !== "minecraft:player" || !itemStack) return;
        if (itemStack.typeId === POUCH) openPouch(source, itemStack);
        else if (SHARDS.includes(itemStack.typeId)) useShard(source, itemStack);
        else if (CHEERS[itemStack.typeId]) useCheer(source, itemStack.typeId).catch(warn("cheer"));
    });
    // a crystal a player places (from a full Raid Shard) is a den of its own, not natural, its boss rolled
    world.afterEvents.playerPlaceBlock.subscribe(({ block }) => {
        if (block.typeId !== CRYSTAL) return;
        const den = generateDen(newDen(block.dimension, block.location, false));
        saveDen(den); showDen(block, den);
    });
    // breaking one (can_break): not while its raid is under way; a natural crystal drops nothing, a placed one itself
    world.beforeEvents.playerBreakBlock.subscribe((event) => {
        const { block, player } = event;
        if (inArena(block.location, block.dimension.id) && sessionOf(player.id)) { event.cancel = true; return; }
        if (block.typeId !== CRYSTAL) return;
        const key = denKey(block.dimension.id, block.location);
        if (!RD_COMMON.can_break || sessions.has(key)) { event.cancel = true; system.run(() => actionBar(player, said("§c", "cbm.raid.under_way", "A raid is under way here."))); return; }
        const den = jsonProp(world, key, undefined), dim = block.dimension, at = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
        system.run(() => {
            dropDen(key);
            if (den && !den.natural) try { dim.spawnItem(new ItemStack(CRYSTAL, 1), at); } catch (e) { }
        });
    });
    // testing: "/execute as <player> run scriptevent cobblemonraiddens:raid use" uses the crystal within four blocks as that
    // player would, "battle" starts their battle with their raid's boss, "state" prints the raid
    system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity: player }) => {
        if (id !== "cobblemonraiddens:raid" || player?.typeId !== "minecraft:player") return;
        const session = sessionOf(player.id);
        if (message === "use") { const block = crystalNear(player); if (block) useCrystal(player, block, heldItem(player)?.typeId); else console.warn("[raid dens] no crystal near"); }
        if (message === "battle" && session?.stage?.entity?.isValid) api.request("battle.start", { player: player.id, foe: session.stage.entity.id }).catch(warn("battle"));
        if (message === "state") console.warn(`[raid dens] ${session ? JSON.stringify({ state: session.state, boss: session.stage?.key, pool: session.pool, max: session.poolMax, players: [...session.players], failed: [...session.failed], battles: [...session.battles.keys()], centre: session.centre }) : "no raid"}`);
    });
    world.afterEvents.playerLeave.subscribe(({ playerId }) => {
        const session = sessions.get(raiderOf.get(playerId));
        if (!session) return;
        for (const [id, rb] of [...session.battles]) if (rb.player === playerId) session.battles.delete(id);
        if (session.state === "in_progress") { session.failed.add(playerId); if ([...session.players].every((p) => session.failed.has(p))) finish(session, false); }
    });
    // each second: raiders kept safe (player_invulnerability), a player left in the arena with no raid sent home, a raid
    // nobody is in any more closed after 2400 ticks (RaidCrystalBlockEntity's idle check)
    system.runInterval(() => {
        for (const p of world.getAllPlayers()) {
            const session = sessionOf(p.id);
            if (session) {
                if (RD_COMMON.player_invulnerability) try { p.addEffect("resistance", 40, { amplifier: 255, showParticles: false }); } catch (e) { }
                if (session.state === "in_progress" && session.stage?.entity?.isValid && ![...session.battles.values()].some((rb) => rb.player === p.id) && !session.failed.has(p.id)) {
                    actionBar(p, join("§c", session.stage.typeId ? speciesText(session.stage.typeId) : "Raid Boss", `: ${session.pool}/${session.poolMax} HP`));
                }
                continue;
            }
            if (inArena(p.location, p.dimension.id) && jsonProp(p, HOME, undefined)) sendHome(p);
        }
        for (const session of sessions.values()) {
            // nothing wild but the boss stays in the den (the arena is no place for the spawner)
            try {
                for (const e of world.getDimension("overworld").getEntities({ location: session.centre, maxDistance: 48 })) {
                    if (e.typeId === "minecraft:player" || e.typeId === "minecraft:item" || isRaidBoss(e) || e.matches?.({ families: ["owned"] })) continue;
                    if (e.matches?.({ families: ["pokemon"] }) || e.matches?.({ families: ["monster"] })) e.remove();
                }
            } catch (e) { }
            const here = players(session).some((p) => inRegion(p.location, session.centre));
            session.idle = here ? 0 : session.idle + 20;
            if (session.idle > 2400) { if (session.state === "in_progress") finish(session, false); else closeRaid(session); }
        }
    }, 20);
}

// --- commands --------------------------------------------------------------------------------------------------------
// /crd (RaidDenCommands, RaidSpawnCommands, RaidAdminCommands): dens makes a den where the command runs (a boss, a tier
// or random), spawnboss a boss Pokemon there, resetclears lets everyone clear the den in front again, refresh rolls its
// boss again, forceclear wins the raid the player is in, cycleraids rolls every den again
export function registerRaidCommands(registry, P, level, ok, bad, ns = "cobblemonraiddens") {
    registry.registerEnum(`${ns}:crd_action`, ["dens", "spawnboss", "resetclears", "refresh", "forceclear", "cycleraids", "leave"]);
    registry.registerCommand({ name: `${ns}:crd`, description: "Cobblemon Raid Dens: dens, spawnboss, resetclears, refresh, forceclear, cycleraids, leave",
        permissionLevel: level, mandatoryParameters: [{ type: P.Enum, name: `${ns}:crd_action` }], optionalParameters: [{ type: P.String, name: "boss_or_tier" }] },
    (origin, action, arg) => {
        const src = origin.sourceEntity ?? origin.initiator;
        if (!src) return bad("Run this as a player.");
        system.run(() => {
            Promise.resolve().then(() => runCommand(src, action, arg)).then((text) => { if (text) src.sendMessage?.(text); }, (e) => src.sendMessage?.(`§c${e?.message ?? e}`));
        });
        return ok();
    });
}
function bossFromArg(arg) {
    if (!arg || arg === "random") return rollBoss({ tier: rollTier(), adventure: null });
    if (/^\d$/.test(arg) || /^tier_/.test(arg)) { const t = /^\d$/.test(arg) ? Number(arg) : TIER_NAMES.indexOf(arg) + 1; return rollBoss({ tier: t, adventure: null }); }
    return RD_BOSSES[arg.split(":").at(-1)] ? arg.split(":").at(-1) : undefined;
}
function crystalNear(src) {
    const dim = src.dimension, at = src.location;
    for (let r = 0; r <= 4; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -r; dz <= r; dz++) {
        const b = dim.getBlock({ x: Math.floor(at.x) + dx, y: Math.floor(at.y) + dy, z: Math.floor(at.z) + dz });
        if (b?.typeId === CRYSTAL) return b;
    }
    return undefined;
}
export async function runCommand(src, action, arg) {
    if (action === "dens") {
        const key = bossFromArg(arg);
        if (!key) return `§cNo raid boss ${arg}`;
        const at = { x: Math.floor(src.location.x), y: Math.floor(src.location.y), z: Math.floor(src.location.z) };
        src.dimension.getBlock(at).setPermutation(BlockPermutation.resolve(CRYSTAL));
        const den = setBoss(newDen(src.dimension, at, false), key, false);
        saveDen(den); showDen(src.dimension.getBlock(at), den);
        return `§aA Tier ${den.tier} den of ${bossName(key)}.`;
    }
    if (action === "spawnboss") {
        const key = bossFromArg(arg), b = RD_BOSSES[key], typeId = speciesNamed(b?.pokemon?.species);
        if (!typeId) return `§cNo raid boss ${arg ?? ""}`;
        const settings = bossSettings(key), form = formOf(b.pokemon.custom_properties), level = settings.boss_level ?? 50;
        const { moves } = await bossMovesFor(typeId, form, level, bossMoveSlots(key));
        const properties = bossProperties(typeId, { level, form, shiny: false });
        if (moves.length) properties.push(`moves=${moves.join(",")}`);
        await api.request("pokemon.spawn", { dimension: src.dimension.id, location: src.location, properties });
        return `§aSpawned ${bossName(key)}.`;
    }
    if (action === "forceclear") {
        const session = sessionOf(src.id);
        if (!session || session.state !== "in_progress") return "§cYou are not in a raid battle.";
        session.pool = 0; stageWon(session);
        return "§aThe raid was cleared.";
    }
    if (action === "leave") {
        const session = sessionOf(src.id);
        if (!session) return "§cYou are not in a raid.";
        session.failed.add(src.id);
        sendHome(src);
        if ([...session.players].every((p) => session.failed.has(p)) && session.state === "in_progress") finish(session, false);
        return "§7You left the raid.";
    }
    if (action === "cycleraids") {
        let n = 0;
        for (const key of jsonProp(world, DEN_INDEX, [])) {
            const den = jsonProp(world, key, undefined);
            if (!den || sessions.has(key)) continue;
            generateDen(den); saveDen(den); n++;
        }
        return `§aRolled ${n} raid dens again.`;
    }
    const block = crystalNear(src);
    if (!block) return "§cStand by a raid den crystal.";
    const den = denAt(block.dimension, block.location) ?? newDen(block.dimension, block.location, false);
    if (action === "resetclears") { den.clears = 0; den.cleared = []; den.active = true; saveDen(den); return "§aThe den's clears were reset."; }
    if (action === "refresh") { generateDen(den); saveDen(den); showDen(block, den); return `§aThe den now holds ${bossName(den.boss)} (Tier ${den.tier}).`; }
    return "§cUnknown action.";
}
