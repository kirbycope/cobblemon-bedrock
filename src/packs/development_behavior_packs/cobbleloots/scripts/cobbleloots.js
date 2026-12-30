// Cobbleloots 2.5.0-alpha.4 by Ripio / ResistorCat (https://github.com/ResistorCat/cobbleloots, MIT; COBBLELOOTS_LICENSE.txt),
// ported. Loot Balls: Poke Ball shaped containers found in the world. Each kind (data/cobbleloots/loot_ball, as
// cobbleloots_data.js carries them) has its loot table, texture, XP and the rules for where it may turn up: as chunks
// generate (a marker block a feature places, cobbleloots:spot, makes the try where it ticks), near a player now and
// then, or fished up with a Poke Rod. Opening one (CobblelootsLootBall.tryOpen) rolls its table, shakes the ball and
// opens its lid with the first item rising out, and gives the items half way through; a bonus ball (one in ten,
// hidden) doubles them. Uses, a per-player cooldown, despawning and what an emptied ball does (drop itself, break, stay)
// are the entity's own, as are the creative editing (an item put in, visibility, sparks, the edit form) and the
// /cobbleloots reset and debug commands. The ten valuables are plain items with their lore.
import { DimensionTypes, world, system, ItemStack, EntityComponentTypes, EquipmentSlot, GameMode, MolangVariableMap } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { CL_BALLS, CL_TEXTURES, CL_CREATIVE, CL_VALUABLES, CL_LOOT_BALL_LORE, CL_CUSTOM_LORE } from "./cobbleloots_data.js";
import { makeSettings } from "./settings.js";
import { keyed, join } from "./text.js";

// the core's display.icon: which of the Display Case holder's icons an item is (set by main.js once connected)
let iconOf = async () => ({ index: 0, block: 0 });
export function useIcons(lookup) { iconOf = lookup; }

export const BALL = "cobbleloots:loot_ball";
export const BALL_ITEM = "cobbleloots:loot_ball";
export const SPOT = "cobbleloots:loot_ball_spot";
// the rising item lives in the core's Display Case holder, tagged so the core's sweep leaves it to this script
const HOLDER = "cobblemon:display_case_item", HOLDER_TAG = "cobbleloots_display", KEPT = "cobblemon:display_kept";
// CobblelootsLootBall: the opening's length and the tick its items are given at, counted down
export const OPENING_TICKS = 50, DROP_TICK = 25;
const PARTICLE_SPAWN_CHANCE = 0.05, PARTICLE_OFFSET = 0.1, PARTICLE_Y = 0.5, PARTICLE_VELOCITY = 0.1;

// CobblelootsConfig's defaults. generation_chance can only lower the chance the markers were placed at (0.0513 a try,
// two tries a chunk, port.py's feature rules); the dimension lists take Java's or Bedrock's ids
export const DEFAULTS = {
    loot_ball_empty_behavior: "DROP_AUTOMATIC", loot_ball_bonus_chance: 0.1, loot_ball_bonus_multiplier: 2.0, loot_ball_bonus_invisible: true,
    loot_ball_effects_enabled: true, loot_ball_xp_enabled: true, data_pack_disabled_loot_balls: [],
    loot_ball_default_xp: 0, loot_ball_default_uses: 1, loot_ball_default_multiplier: 1.0, loot_ball_default_player_cooldown: 0, loot_ball_default_despawn_tick: 0,
    generation_enabled: true, generation_chance: 0.0513, generation_disabled_dimensions: [],
    spawning_enabled: true, spawning_chance: 0.25, spawning_cooldown_min: 6000, spawning_cooldown_max: 36000, spawning_despawn_time: 24000, spawning_disabled_dimensions: [],
    fishing_enabled: true, fishing_chance: 0.01, fishing_luck_of_the_sea_multiplier: 1.25, fishing_despawn_time: 24000, fishing_disabled_dimensions: [],
};
export const BASE_GENERATION_CHANCE = 0.0513;
const config = makeSettings("Cobbleloots", "cobbleloots:config", DEFAULTS);
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

const DIMS = { "minecraft:the_nether": "minecraft:nether" };
const dimId = (id) => DIMS[id] ?? id;
export function dimensionDisabled(dimension, source) {
    return (SETTINGS[`${source}_disabled_dimensions`] ?? []).some((d) => dimId(d) === dimension);
}

// --- the entity's data -----------------------------------------------------------------------------------------------
const get = (e, k, d) => { try { const v = e.getDynamicProperty(k); return v === undefined ? d : v; } catch (err) { return d; } };
const put = (e, k, v) => { try { e.setDynamicProperty(k, v); } catch (err) { } };
export const dataId = (e) => get(e, "cl:data", "");
export const variantId = (e) => get(e, "cl:variant", "");
export const kindOf = (e) => CL_BALLS[dataId(e)];
export const uses = (e) => get(e, "cl:uses", SETTINGS.loot_ball_default_uses);
export const isInfinite = (e) => uses(e) <= -1;
export const multiplier = (e) => get(e, "cl:mult", SETTINGS.loot_ball_default_multiplier);
export const despawnAt = (e) => get(e, "cl:despawn", SETTINGS.loot_ball_default_despawn_tick);
export const playerTimer = (e) => get(e, "cl:timer", SETTINGS.loot_ball_default_player_cooldown);
export const sparks = (e) => get(e, "cl:sparks", true);
export const invisible = (e) => { try { return !!e.getProperty("cobbleloots:invisible"); } catch (err) { return false; } };
// Java draws neither an invisible ball nor its shadow; the render controller hides the ball, the effect its shadow
export function setInvisible(e, on) {
    try { e.setProperty("cobbleloots:invisible", !!on); } catch (err) { }
    hideShadow(e, on);
}
function hideShadow(e, on) {
    try { if (on) e.addEffect("invisibility", 20000000, { showParticles: false }); else e.removeEffect("invisibility"); } catch (err) { }
}
// getXP: the ball's own when set, else its kind's when it has one, else the default
export function xpOf(e) {
    const own = get(e, "cl:xp", SETTINGS.loot_ball_default_xp);
    if (own !== SETTINGS.loot_ball_default_xp) return own;
    return (kindOf(e)?.xp ?? 0) > 0 ? kindOf(e).xp : own;
}
const openersOf = (e) => { try { return JSON.parse(get(e, "cl:openers", "{}")); } catch (err) { return {}; } };
const setOpeners = (e, o) => put(e, "cl:openers", JSON.stringify(o));
// the texture: the custom one (a Java path) first, else the kind's
export function textureIndex(e) {
    const custom = get(e, "cl:texture", "");
    if (custom && CL_TEXTURES.includes(custom)) return CL_TEXTURES.indexOf(custom);
    return kindOf(e)?.texture ?? 0;
}
export const textureId = (e) => CL_TEXTURES[textureIndex(e)] ?? "";
export function refreshLook(e) { try { e.setProperty("cobbleloots:texture", textureIndex(e)); } catch (err) { } }
const slot = (e) => { try { return e.getComponent(EntityComponentTypes.Inventory)?.container; } catch (err) { return undefined; } };
export const contents = (e) => slot(e)?.getItem(0);
export function setContents(e, stack) { try { slot(e)?.setItem(0, stack); } catch (err) { } }
// getLootTableLocation: the kind's table (the port has no variants with their own)
export const lootTable = (e) => kindOf(e)?.table ?? "";

const now = () => world.getAbsoluteTime();
const rand = (n) => Math.floor(Math.random() * n);
const between = (lo, hi) => lo + rand(hi - lo + 1);
const gaussian = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const isCreative = (p) => { try { return p.getGameMode() === GameMode.Creative; } catch (err) { return false; } };
const isSpectator = (p) => { try { return p.getGameMode() === GameMode.Spectator; } catch (err) { return false; } };
// a message over the hotbar (sendSystemMessage(.., true)), a Java key translated with its arguments
function bar(player, key, colour, args = []) {
    // an empty "with" makes the client show nothing at all, so a message without arguments has none
    const line = { translate: `cobbleloots.loot_ball.${key}` };
    if (args.length) line.with = { rawtext: args.map((a) => typeof a === "string" ? { text: a } : a) };
    try { player.onScreenDisplay.setActionBar({ rawtext: [{ text: colour }, line] }); } catch (err) { }
}
const itemText = (stack) => stack.nameTag ? { text: stack.nameTag } : { translate: stack.localizationKey };
function sound(e, id, volume = 1, pitch = 1) { try { e.dimension.playSound(id, e.location, { volume, pitch }); } catch (err) { } }
function playerSound(player, id, volume = 1, pitch = 1) { try { player.playSound(id, { volume, pitch }); } catch (err) { } }

// --- the world's resets (CobblelootsWorldData) ---------------------------------------------------------------------
const WORLD = "cobbleloots:world";
export function worldData() {
    let d = {};
    try { d = JSON.parse(world.getDynamicProperty(WORLD) ?? "{}"); } catch (err) { }
    return { g: 0, gr: true, p: {}, pg: 0, pgr: true, pp: {}, ...d };
}
const saveWorld = (d) => world.setDynamicProperty(WORLD, JSON.stringify(d));
export function effectiveReset(d, id) { return Math.max(d.g, d.p[id]?.[0] ?? 0); }
export function shouldRestoreUses(d, id) {
    const p = d.p[id];
    if (p && p[0] >= d.g) return p[1];
    return d.gr;
}
export function resetAll(d, t, restore) { Object.assign(d, { pg: d.g, pgr: d.gr, pp: { ...d.p }, g: t, gr: restore, p: {} }); return d; }
export function resetPlayers(d, ids, t, restore) { d.pp = { ...d.p }; for (const id of ids) d.p[id] = [t, restore]; return d; }
export function undoAll(d) {
    if (d.g === d.pg && JSON.stringify(d.p) === JSON.stringify(d.pp)) return false;
    Object.assign(d, { g: d.pg, gr: d.pgr, p: { ...d.pp } });
    return true;
}
export function undoPlayers(d, ids) {
    let changed = false;
    for (const id of ids) {
        if (d.pp[id]) { if (JSON.stringify(d.p[id]) !== JSON.stringify(d.pp[id])) { d.p[id] = d.pp[id]; changed = true; } }
        else if (d.p[id]) { delete d.p[id]; changed = true; }
    }
    return changed;
}

// --- opening ---------------------------------------------------------------------------------------------------------
export function isOpener(e, playerId, d = worldData()) {
    const last = openersOf(e)[playerId];
    if (last === undefined) return false;
    return last > effectiveReset(d, playerId);
}
function restoreUsesIfDepleted(e, restore) { if (restore && !isInfinite(e) && uses(e) <= 0) put(e, "cl:uses", SETTINGS.loot_ball_default_uses); }
// reconcileResetState: a reset newer than this player's last opening gives a spent ball its uses back
function reconcile(e, playerId, d) {
    const reset = effectiveReset(d, playerId);
    if (reset <= 0) return;
    const last = openersOf(e)[playerId];
    if (last !== undefined && reset > last) restoreUsesIfDepleted(e, shouldRestoreUses(d, playerId));
}
export function resetForPlayer(e, playerId, restore) { const o = openersOf(e); delete o[playerId]; setOpeners(e, o); restoreUsesIfDepleted(e, restore); }
export function resetForAll(e, restore) { setOpeners(e, {}); restoreUsesIfDepleted(e, restore); }

const opening = new Map();   // ball id: {player, ticks, was (invisible before), holder}
export const isOpening = (e) => opening.has(e.id);

// canPlayerOpenLootBall: why a player may not open it now, or null
export function refusal(e, playerId, t = now(), d = worldData()) {
    reconcile(e, playerId, d);
    if (opening.has(e.id)) return ["error.is_opening"];
    if (isOpener(e, playerId, d)) {
        const timer = playerTimer(e);
        if (timer > 0) {
            const diff = t - (openersOf(e)[playerId] ?? 0);
            if (diff < timer) return ["error.cooldown", [String(Math.ceil((timer - diff) / 20))]];
        } else return ["error.already_opened"];
    }
    if (uses(e) === 0) return ["error.already_opened"];
    return null;
}

function rollLoot(e) {
    const table = lootTable(e);
    if (!table || contents(e)) return;
    try {
        const manager = world.getLootTableManager(), loot = manager.generateLootFromTable(manager.getLootTable(table)) ?? [];
        // LootTable.fill into the one slot: the first stack goes in, any more find no room
        if (loot.length) setContents(e, loot[0]);
    } catch (err) { console.warn(`[cobbleloots] loot ${table}: ${err}`); }
}

export function tryOpen(player, e) {
    const why = refusal(e, player.id);
    if (why) { bar(player, why[0], "§c", why[1]); return false; }
    rollLoot(e);
    const shown = contents(e);
    if (!shown) { bar(player, "info.no_loot", "§7"); return false; }
    startOpening(player, e, shown);
    return true;
}

function startOpening(player, e, shown) {
    const st = { player, ticks: OPENING_TICKS, was: invisible(e), holder: undefined };
    opening.set(e.id, st);
    setInvisible(e, false);
    try { e.setProperty("cobbleloots:opening", true); } catch (err) { }
    if (despawnAt(e) > 0) put(e, "cl:despawn", now() + OPENING_TICKS * 5);
    // the item rising out of the ball: a display case's item entity, at three quarters (the core's cobblemon:small)
    iconOf(shown.typeId).then(({ index, block: cube }) => {
        const flat = cube ? 0 : index ?? 0;
        if ((!cube && !flat) || opening.get(e.id) !== st || st.ticks <= DROP_TICK || !e.isValid) return;
        try {
            const holder = e.dimension.spawnEntity(HOLDER, { x: e.location.x, y: e.location.y + 0.1, z: e.location.z });
            holder.addTag(HOLDER_TAG); holder.addTag(KEPT);
            holder.triggerEvent("cobblemon:small");
            holder.setProperty("cobblemon:display_block", cube ?? 0); holder.setProperty("cobblemon:display_index", flat);
            st.holder = holder;
        } catch (err) { }
    }).catch(() => { });
}

function dropHolder(st) { try { if (st.holder?.isValid) st.holder.remove(); } catch (err) { } st.holder = undefined; }

// open: the items to the player (times the multiplier), the XP, a use spent, the slot emptied when a table fills it
function open(player, e) {
    if (!player?.isValid) return;
    const stack = contents(e);
    if (stack) {
        const mult = multiplier(e), count = Math.ceil(stack.amount * mult);
        if (mult > 1) bar(player, "open.success.bonus", "§b", [String(mult), itemText(stack), String(count)]);
        else bar(player, "open.success", "§b", [itemText(stack), String(count)]);
        give(player, stack, count);
        const o = openersOf(e); o[player.id] = now(); setOpeners(e, o);
        sound(e, "trial_spawner.eject_item");
        playerSound(player, "cobbleloots.loot_ball_open");
    }
    if (SETTINGS.loot_ball_xp_enabled && xpOf(e) > 0) try { player.addExperience(xpOf(e)); } catch (err) { }
    if (!isInfinite(e)) put(e, "cl:uses", uses(e) - 1);
    if (lootTable(e)) setContents(e, undefined);
}

function give(player, stack, count) {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    while (count > 0) {
        const part = stack.clone(), n = Math.min(count, stack.maxAmount);
        part.amount = n; count -= n;
        let left = part;
        try { left = inv?.addItem(part); } catch (err) { }
        if (left) try { player.dimension.spawnItem(left, player.location); } catch (err) { }
    }
}

function finish(e, st) {
    opening.delete(e.id);
    dropHolder(st);
    try { e.setProperty("cobbleloots:opening", false); } catch (err) { }
    setInvisible(e, st.was);
    sound(e, "cobblemon.block.gilded_chest.close");
    const spent = !isInfinite(e) && uses(e) <= 0;
    if (SETTINGS.loot_ball_empty_behavior === "DESTROY" && spent) { e.remove(); return; }
    if (SETTINGS.loot_ball_empty_behavior === "DROP_AUTOMATIC" && spent) {
        try { e.dimension.spawnItem(survivalItem(e), e.location); } catch (err) { }
        sound(e, "block.itemframe.remove_item");
        e.remove();
    }
}

function openingTick() {
    for (const [id, st] of opening) {
        const e = world.getEntity(id);
        if (!e?.isValid) { dropHolder(st); opening.delete(id); continue; }
        if (st.ticks > 0) {
            if (st.ticks === OPENING_TICKS) {
                sound(e, "cobblemon.block.gilded_chest.open");
                if (SETTINGS.loot_ball_effects_enabled) openingParticles(e);
            } else if (st.ticks === DROP_TICK) {
                open(st.player, e);
                dropHolder(st);
            }
            st.ticks--;
            if (st.holder?.isValid) {
                // the renderer's rise: 0.1 up and half a block more over the opening, turning 4 degrees a tick
                const progress = (OPENING_TICKS - st.ticks) / OPENING_TICKS, at = e.location;
                try { st.holder.teleport({ x: at.x, y: at.y + 0.1 + progress * 0.5, z: at.z }, { rotation: { x: 0, y: (system.currentTick * 4) % 360 } }); } catch (err) { }
            }
        } else finish(e, st);
    }
}

function openingParticles(e) {
    const at = e.location;
    for (let i = 0; i < 10; i++) spark(e, "minecraft:endrod", { x: at.x + gaussian() * 0.2, y: at.y + 0.5 + gaussian() * 0.2, z: at.z + gaussian() * 0.2 });
    for (let i = 0; i < 5; i++) spark(e, "minecraft:villager_happy", { x: at.x + gaussian() * 0.3, y: at.y + 0.5 + gaussian() * 0.3, z: at.z + gaussian() * 0.3 });
}
// vanilla's electric_spark_particle reads variable.direction, which only a MolangVariableMap can give it; spawned
// without one every spark logs a Molang error (19 Dec 2026)
function sparkVars() {
    const vars = new MolangVariableMap();
    vars.setVector3("variable.direction", { x: Math.random() - 0.5, y: Math.random() * 0.5, z: Math.random() - 0.5 });
    return vars;
}
function spark(e, id, at) { try { e.dimension.spawnParticle(id, at, sparkVars()); } catch (err) { } }

// --- the loot ball item ----------------------------------------------------------------------------------------------
const nameOf = (e) => kindOf(e)?.name ?? "";
// getSurvivalLootBallItem: the ball's kind and texture, no uses left, visible, never despawning
export function survivalItem(e) {
    const item = new ItemStack(BALL_ITEM, 1);
    try { item.setDynamicProperty("cl:item", JSON.stringify({ data: dataId(e), variant: variantId(e), texture: textureId(e), invisible: false, uses: 0, despawn: 0 })); } catch (err) { }
    if (nameOf(e)) item.nameTag = `§r${nameOf(e)}`;
    try { item.setLore([`§7${CL_LOOT_BALL_LORE}`]); } catch (err) { }
    return item;
}
export function loreOf(id) {
    if (CL_VALUABLES[id]) return CL_VALUABLES[id];
    if (id === BALL_ITEM) return [CL_LOOT_BALL_LORE];
    if (CL_CREATIVE[id] !== undefined) return [CL_CUSTOM_LORE];
    return undefined;
}

// readAdditionalSaveData from an item's data: what it names, the rest its default (sparks off, as an absent tag reads)
function applyItemData(e, d) {
    if (d.data) put(e, "cl:data", d.data);
    if (d.variant) put(e, "cl:variant", d.variant);
    if (d.texture) put(e, "cl:texture", d.texture);
    put(e, "cl:sparks", !!d.sparks);
    setInvisible(e, !!d.invisible);
    if (d.uses !== undefined) put(e, "cl:uses", d.uses);
    if (d.mult !== undefined) put(e, "cl:mult", d.mult);
    if (d.despawn !== undefined) put(e, "cl:despawn", d.despawn);
    if (d.timer !== undefined) put(e, "cl:timer", d.timer);
    if (d.xp !== undefined) put(e, "cl:xp", d.xp);
    refreshLook(e);
}

// placeLootBall: at the clicked point, facing the player, with the item's data; lantern placing sound. Java pushes a
// ball that overlaps the block out of it; Bedrock lets it fall through, so the point is moved off the face clicked by
// half the ball (on top, exactly the top)
const FACE_OUT = { Up: [0, 0, 0], Down: [0, -0.5, 0], North: [0, 0, -0.25], South: [0, 0, 0.25], West: [-0.25, 0, 0], East: [0.25, 0, 0] };
export function placePoint(block, face, blockFace) {
    const at = { x: block.location.x + face.x, y: block.location.y + face.y, z: block.location.z + face.z };
    const out = FACE_OUT[blockFace];
    if (!out) return at;
    if (blockFace === "Up") at.y = block.location.y + 1;
    if (blockFace === "Down") at.y = block.location.y;
    return { x: at.x + out[0], y: at.y + out[1], z: at.z + out[2] };
}
function placeFromItem(player, block, face, stack, blockFace) {
    const at = placePoint(block, face, blockFace);
    let e;
    try { e = block.dimension.spawnEntity(BALL, at); } catch (err) { return; }
    try { e.setRotation({ x: 0, y: player.getRotation().y - 180 }); } catch (err) { }
    sound(e, "block.lantern.place", 0.75, 0.8);
    let d = {};
    try { d = JSON.parse(stack.getDynamicProperty?.("cl:item") ?? "{}"); } catch (err) { }
    if (CL_CREATIVE[stack.typeId] !== undefined) d = { texture: CL_TEXTURES[CL_CREATIVE[stack.typeId]] };
    applyItemData(e, d);
    if (!isCreative(player)) {
        const inv = player.getComponent(EntityComponentTypes.Inventory)?.container, i = player.selectedSlotIndex, held = inv?.getItem(i);
        if (held?.typeId === stack.typeId) { if (held.amount > 1) { held.amount--; inv.setItem(i, held); } else inv.setItem(i, undefined); }
    }
}

// --- choosing and spawning -------------------------------------------------------------------------------------------
// isSolid, roughly: anything but air, a liquid and the plants and such a ball may sit in (loot_ball_spawnable's kind)
const SOFT = /(^minecraft:(short_grass|tall_grass|fern|large_fern|deadbush|seagrass|kelp|kelp_plant|vine|snow_layer|torch|.*_carpet|.*_sapling|.*_flower|.*_tulip|poppy|dandelion|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|sunflower|lilac|rose_bush|peony|pink_petals|.*_mushroom|sugar_cane|.*_coral|.*_coral_fan|sea_pickle|glow_lichen|hanging_roots|.*_roots|nether_sprouts|.*_fungus|cave_vines.*|weeping_vines.*|twisting_vines.*|bush|firefly_bush|short_dry_grass|tall_dry_grass|leaf_litter|wildflowers|structure_void|light_block.*))$|^cobbleloots:/;
export function isSolidBlock(b) { return !!b && !b.isAir && !b.isLiquid && !SOFT.test(b.typeId); }
const isWater = (b) => !!b && (b.typeId === "minecraft:water" || b.typeId === "minecraft:flowing_water" || (() => { try { return b.isWaterlogged; } catch (err) { return false; } })());

// CobblelootsSearch.searchRandomValidLootBallSpawn: a random column of the 16-block section at (x0, y0, z0), its heights
// in random order; the first not solid drops to the solid block under it within the section, or stays put
export function searchSpawn(getBlock, x0, y0, z0) {
    const x = x0 + rand(16), z = z0 + rand(16), ys = Array.from({ length: 16 }, (_, i) => i);
    for (let i = 0; i < 16; i++) {
        const r = between(i, 15), b = getBlock({ x, y: y0 + ys[r], z });
        if (b === undefined) return null;
        if (!isSolidBlock(b)) {
            for (let j = ys[r]; j >= 0; j--) if (isSolidBlock(getBlock({ x, y: y0 + j, z }))) return { x, y: y0 + j + 1, z };
            return { x, y: y0 + ys[r], z };
        }
        ys[r] = ys[i];
    }
    return null;
}

// a rule's filters (CobblelootsFilterEvaluator.testFilter), with what the place is like as ctx: dimension, biome, block
// (for the fluid), light {block, sky}, time of day, raining/thundering, the date, the rod
function inRange(v, [lo, hi]) { return v >= lo && v <= hi; }
export function dateHolds([from, to], today = new Date()) {
    const md = (s) => { const [m, d] = s.split("-").map(Number); return m * 100 + d; };
    const day = (today.getMonth() + 1) * 100 + today.getDate();
    if (from && to) return md(from) > md(to) ? day >= md(from) || day <= md(to) : day >= md(from) && day <= md(to);
    if (from) return day >= md(from);
    if (to) return day <= md(to);
    return true;
}
export function ruleHolds(rule, source, ctx) {
    if (rule.dims && !rule.dims.includes(ctx.dimension)) return false;
    if (rule.biomes && !rule.biomes.includes(ctx.biome)) return false;
    if (rule.fluid && !(rule.fluid.endsWith("water") ? ctx.water : ctx.lava)) return false;
    if (rule.position) for (const k of ["x", "y", "z"]) { const r = rule.position[k]; if (r && !inRange(ctx.pos[k], [r.min ?? -Infinity, r.max ?? Infinity])) return false; }
    if (source === "spawning" && rule.light && !(inRange(ctx.light?.block ?? 0, rule.light.block) && inRange(ctx.light?.sky ?? 0, rule.light.sky))) return false;
    if (rule.time) { const [lo, hi, period] = rule.time, t = period > 0 ? ctx.time % period : ctx.time; if (!inRange(t, [lo, hi])) return false; }
    if (rule.weather) {
        const w = rule.weather, state = ctx.thunder ? "thunder" : ctx.rain ? "rain" : "clear";
        if (w[state] === false) return false;
    }
    if (rule.date && !dateHolds(rule.date, ctx.today)) return false;
    if (source === "fishing" && rule.rods?.length && !rule.rods.includes(ctx.rod)) return false;
    return true;
}
// getRandomLootBallData: each kind whose rule holds, by that rule's weight (the last that holds), then a weighted pick
export function candidates(source, ctx) {
    const out = {};
    for (const [id, kind] of Object.entries(CL_BALLS)) {
        if ((SETTINGS.data_pack_disabled_loot_balls ?? []).includes(id)) continue;
        for (const rule of kind.sources?.[source] ?? []) if (ruleHolds(rule, source, ctx)) out[id] = rule.w;
    }
    return out;
}
export function pickWeighted(weights, roll = Math.random()) {
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (total <= 0) return null;
    let r = roll * total;
    for (const [id, w] of Object.entries(weights)) { r -= w; if (r < 0) return id; }
    return Object.keys(weights).at(-1) ?? null;
}

let weather = { rain: false, thunder: false };
export function contextAt(dimension, pos, extra = {}) {
    const ctx = { dimension: dimension.id, pos, time: 0, today: new Date(), ...weather, ...extra };
    try { ctx.biome = dimension.getBiome(pos).id; } catch (err) { }
    try { ctx.time = world.getTimeOfDay(); } catch (err) { }
    try { const b = dimension.getBlock(pos); ctx.water = isWater(b); ctx.lava = /lava$/.test(b?.typeId ?? ""); } catch (err) { }
    try { ctx.light = { block: dimension.getLightLevel(pos), sky: dimension.getSkyLightLevel(pos) }; } catch (err) { }
    return ctx;
}

// spawnLootBall: a kind whose rules hold here, the ball a little off the block's middle turned any way, a bonus one
// (bonus_chance) hidden and with the multiplier
export function spawnLootBall(dimension, pos, source, extra = {}) {
    const id = pickWeighted(candidates(source, contextAt(dimension, pos, extra)));
    if (!id) return undefined;
    let e;
    try { e = dimension.spawnEntity(BALL, { x: pos.x + 0.25 + Math.random() * 0.5, y: pos.y, z: pos.z + 0.25 + Math.random() * 0.5 }); } catch (err) { return undefined; }
    try { e.setRotation({ x: 0, y: Math.random() * 360 }); } catch (err) { }
    put(e, "cl:data", id);
    refreshLook(e);
    if (Math.random() < SETTINGS.loot_ball_bonus_chance) {
        if (SETTINGS.loot_ball_bonus_invisible) setInvisible(e, true);
        put(e, "cl:mult", SETTINGS.loot_ball_bonus_multiplier);
    }
    return e;
}

const heights = (dimension) => { try { return dimension.heightRange; } catch (err) { return { min: -64, max: 320 }; } };
// a section holds more than air when the chunk's ground reaches it (five columns' tops)
function sectionsWithBlocks(dimension, cx, cz) {
    let top = -Infinity;
    for (const [dx, dz] of [[8, 8], [1, 1], [14, 1], [1, 14], [14, 14]]) {
        try { const b = dimension.getTopmostBlock({ x: cx * 16 + dx, z: cz * 16 + dz }); if (b) top = Math.max(top, b.location.y); } catch (err) { }
    }
    return top;
}

// generateLootBallOnChunk, from a marker: a random section that is not all air (up to five tries), a spot in it
export function generateInChunk(dimension, cx, cz) {
    if (!SETTINGS.generation_enabled || dimensionDisabled(dimension.id, "generation")) return undefined;
    if (Math.random() > SETTINGS.generation_chance / BASE_GENERATION_CHANCE) return undefined;
    const { min, max } = heights(dimension), count = Math.floor((max - min) / 16), top = sectionsWithBlocks(dimension, cx, cz);
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = 0; i < Math.min(5, count); i++) {
        const r = between(i, count - 1), base = min + order[r] * 16;
        if (base <= top) {
            const pos = searchSpawn((p) => dimension.getBlock(p), cx * 16, base, cz * 16);
            return pos ? spawnLootBall(dimension, pos, "generation") : undefined;
        }
        order[r] = order[i];
    }
    return undefined;
}

// spawnLootBallNearRandomPlayer: a chunk next to a random player's, at the player's own section
export function spawnNearRandomPlayer() {
    if (Math.random() > SETTINGS.spawning_chance) return undefined;
    const players = world.getPlayers();
    if (!players.length) return undefined;
    const player = players[rand(players.length)], dimension = player.dimension;
    if (dimensionDisabled(dimension.id, "spawning")) return undefined;
    const { min } = heights(dimension), loc = player.location;
    const cx = Math.floor(loc.x / 16) + between(-1, 1), cz = Math.floor(loc.z / 16) + between(-1, 1);
    const base = min + Math.floor((Math.floor(loc.y) - min) / 16) * 16;
    const pos = searchSpawn((p) => dimension.getBlock(p), cx * 16, base, cz * 16);
    if (!pos) return undefined;
    const e = spawnLootBall(dimension, pos, "spawning");
    if (e && SETTINGS.spawning_despawn_time > 0) put(e, "cl:despawn", now() + SETTINGS.spawning_despawn_time);
    return e;
}

// CobblelootsFishingEvents.onFishingSuccess: a Poke Rod's catch may come with a ball (Luck of the Sea raises the
// chance), flung at the player from the bobber
export function onFishingSuccess(player, dimension, at, rod, luck = 0) {
    if (!SETTINGS.fishing_enabled || dimensionDisabled(dimension.id, "fishing")) return undefined;
    let chance = SETTINGS.fishing_chance;
    if (luck > 0) chance *= Math.pow(SETTINGS.fishing_luck_of_the_sea_multiplier, luck);
    if (Math.random() > chance) return undefined;
    const pos = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
    const e = spawnLootBall(dimension, pos, "fishing", { rod });
    if (!e) return undefined;
    if (SETTINGS.fishing_despawn_time > 0) put(e, "cl:despawn", now() + SETTINGS.fishing_despawn_time);
    const p = player.location, l = e.location, dx = p.x - l.x, dy = p.y - l.y, dz = p.z - l.z;
    try { e.applyImpulse({ x: dx * 0.1, y: dy * 0.1 + Math.sqrt(Math.sqrt(dx * dx + dy * dy + dz * dz)) * 0.08, z: dz * 0.1 }); } catch (err) { }
    return e;
}

// --- players and the ball --------------------------------------------------------------------------------------------
function heldItem(player) {
    try { return player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Mainhand); } catch (err) { return undefined; }
}

export function interact(player, e, stack) {
    if (isCreative(player)) {
        if (player.isSneaking) { editForm(player, e); return; }
        if (!stack) {
            bar(player, "toggle.visibility", "§b");
            playerSound(player, "mob.wanderingtrader.drink_potion", 0.5);
            setInvisible(e, !invisible(e));
        } else if (stack.typeId === "minecraft:honeycomb" && invisible(e)) {
            bar(player, "toggle.sparks", "§b");
            playerSound(player, sparks(e) ? "copper.wax.off" : "copper.wax.on", 0.5);
            put(e, "cl:sparks", !sparks(e));
        } else {
            setContents(e, stack.clone());
            bar(player, "set.item", "§b", [itemText(stack), String(stack.amount)]);
            playerSound(player, "block.decorated_pot.insert", 0.5);
        }
        return;
    }
    if (!isSpectator(player)) tryOpen(player, e);
}

// hurt by an empty hand: in survival only once it is spent and not opening; it breaks, dropping its item (creative:
// what it holds) as the empty behaviour says
export function punch(player, e) {
    if (heldItem(player)) return;
    const creative = isCreative(player);
    if ((!creative && uses(e) !== 0) || opening.has(e.id)) { playerSound(player, "item.shield.block", 0.3); return; }
    const held = contents(e);
    if (held && creative) try { e.dimension.spawnItem(held, e.location); } catch (err) { }
    if (!creative && ["DROP_MANUAL", "DROP_AUTOMATIC"].includes(SETTINGS.loot_ball_empty_behavior)) try { e.dimension.spawnItem(survivalItem(e), e.location); } catch (err) { }
    sound(e, "mob.armor_stand.break", 0.5);
    e.remove();
}

// CobblelootsLootBallScreen: a creative player's form for every field (Type, Variant, Texture, Invisible, Sparks, Uses,
// Mult., XP, Player Timer, DespawnTick, Item ID, Qty., and Get Hand, which takes the held item)
function editForm(player, e) {
    const kinds = ["", ...Object.keys(CL_BALLS)], texs = ["", ...CL_TEXTURES];
    const held = contents(e), custom = get(e, "cl:texture", "");
    const form = new ModalFormData().title("Edit Loot Ball")
        .dropdown("Type", kinds.map((k) => k || "(none)"), { defaultValueIndex: Math.max(0, kinds.indexOf(dataId(e))) })
        .textField("Variant", "", { defaultValue: variantId(e) })
        .dropdown("Texture", texs.map((t) => t || "(the type's)"), { defaultValueIndex: Math.max(0, texs.indexOf(custom)) })
        .toggle("Invisible", { defaultValue: invisible(e) })
        .toggle("Sparks", { defaultValue: sparks(e) })
        .textField("Uses", "-1 for infinite", { defaultValue: String(uses(e)) })
        .textField("Mult.", "", { defaultValue: String(multiplier(e)) })
        .textField("XP", "", { defaultValue: String(get(e, "cl:xp", SETTINGS.loot_ball_default_xp)) })
        .textField("Player Timer", "ticks", { defaultValue: String(playerTimer(e)) })
        .textField("DespawnTick", "0 = never", { defaultValue: String(despawnAt(e)) })
        .textField("Item ID", "minecraft:diamond", { defaultValue: held?.typeId ?? "" })
        .textField("Qty.", "", { defaultValue: String(held?.amount ?? 1) })
        .toggle("Get Hand", { defaultValue: false });
    form.show(player).then((r) => {
        if (r.canceled || !r.formValues || !e.isValid || !isCreative(player)) return;
        const [kind, variant, tex, inv, spk, u, m, xp, timer, despawn, itemId, qty, hand] = r.formValues;
        const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
        put(e, "cl:data", kinds[kind]); put(e, "cl:variant", String(variant)); put(e, "cl:texture", texs[tex]);
        setInvisible(e, inv); put(e, "cl:sparks", !!spk);
        put(e, "cl:uses", Math.trunc(num(u, uses(e)))); put(e, "cl:mult", num(m, multiplier(e))); put(e, "cl:xp", Math.trunc(num(xp, 0)));
        put(e, "cl:timer", Math.trunc(num(timer, 0))); put(e, "cl:despawn", Math.trunc(num(despawn, 0)));
        const fromHand = hand ? heldItem(player) : undefined;
        if (fromHand) setContents(e, fromHand.clone());
        else if (!String(itemId).trim()) setContents(e, undefined);
        else try { setContents(e, new ItemStack(String(itemId).trim(), Math.max(1, Math.trunc(num(qty, 1))))); } catch (err) { setContents(e, undefined); }
        refreshLook(e);
        try { player.sendMessage(join("§a", keyed("gui.cobbleloots.loot_ball.save.success", "Loot ball data updated successfully!"))); } catch (err) { }
    }).catch(() => { });
}

// --- the world tick --------------------------------------------------------------------------------------------------
let nextSpawn = 0;
const cooldown = () => between(SETTINGS.spawning_cooldown_min, SETTINGS.spawning_cooldown_max);
function balls() {
    const out = [];
    for (const { typeId: id } of DimensionTypes.getAll()) {
        try { out.push(...world.getDimension(id).getEntities({ type: BALL })); } catch (err) { }
    }
    return out;
}
// baseTick's particles: sparks round a hidden ball that has them, bubbles under water; and the despawn time
function ballTick(all) {
    const t = now();
    for (const e of all) {
        if (!e.isValid) continue;
        if (despawnAt(e) > 0 && t >= despawnAt(e) && !opening.has(e.id)) { e.remove(); continue; }
        try { if (invisible(e) && !e.getEffect("invisibility")) hideShadow(e, true); } catch (err) { }
        if (Math.random() > PARTICLE_SPAWN_CHANCE * 2) continue;   // every other tick, so twice the chance
        const at = e.location, p = { x: at.x + gaussian() * PARTICLE_OFFSET, y: at.y + PARTICLE_Y + gaussian() * PARTICLE_OFFSET, z: at.z + gaussian() * PARTICLE_OFFSET };
        if (invisible(e) && sparks(e)) spark(e, "minecraft:electric_spark_particle", p);
        try { if (isWater(e.dimension.getBlock(at))) spark(e, "minecraft:bubble_column_up_particle", p); } catch (err) { }
    }
}

export function registerComponents(registry) {
    const spot = ({ block }) => {
        try {
            const dimension = block.dimension, { x, z } = block.location;
            block.setType("minecraft:air");
            system.run(() => { try { generateInChunk(dimension, Math.floor(x / 16), Math.floor(z / 16)); } catch (err) { console.warn(`[cobbleloots] generation: ${err}`); } });
        } catch (err) { }
    };
    registry.registerCustomComponent("cobbleloots:spot", { onTick: spot, onRandomTick: spot });
}

// /cobbleloots: reset loot_ball <all | target | entity "<selector>" | undo> [all | * | player] [restore_uses]
// (LootBallResetCommand), and debug weights <source> / debug check <id> <source> at the player (CobblelootsDebugCommand)
export function registerCommands(registry, P, level, ok, bad, ns = "cobblemon") {
    registry.registerEnum(`${ns}:cl_action`, ["reset", "debug"]);
    registry.registerCommand({ name: `${ns}:cobbleloots`, description: "Cobbleloots: reset loot_ball (all, target, entity, undo), debug (weights, check)",
        permissionLevel: level, mandatoryParameters: [{ type: P.Enum, name: `${ns}:cl_action` }],
        optionalParameters: [1, 2, 3, 4].map((n) => ({ type: P.String, name: `arg${n}` })) },
    (origin, action, ...args) => {
        const src = origin.sourceEntity ?? origin.initiator;
        system.run(() => {
            let text;
            try { text = runCommand(src, action, args.filter((a) => a !== undefined)); } catch (e) { text = `§c${e}`; }
            if (src?.sendMessage) src.sendMessage(text); else console.warn(`[cobbleloots] ${text}`);
        });
        return ok();
    });
}

function selected(src, selector) {
    // an entity selector, resolved by the game: the matching entities tagged for a moment
    const tag = `cl_sel_${system.currentTick}`;
    try { src.runCommand(`tag ${selector} add ${tag}`); } catch (err) { return []; }
    const found = balls().filter((e) => { try { return e.hasTag(tag); } catch (err) { return false; } });
    try { src.runCommand(`tag ${selector} remove ${tag}`); } catch (err) { }
    return found;
}
function targetsOf(src, word) {
    if (word === "all" || word === "*") return { all: true, desc: "all players" };
    if (word) {
        const players = world.getPlayers().filter((p) => p.name === word || (word === "@s" && p.id === src?.id));
        if (!players.length) return null;
        return { ids: players.map((p) => p.id), desc: players.length === 1 ? players[0].name : `${players.length} players` };
    }
    if (src?.typeId === "minecraft:player") return { ids: [src.id], desc: src.name };
    return null;
}
function lookedAt(src) {
    try { return src.getEntitiesFromViewDirection({ maxDistance: 16, type: BALL })[0]?.entity; } catch (err) { return undefined; }
}

export function runCommand(src, action, args) {
    if (action === "reset") {
        const [what, mode, ...rest] = args;
        if (what !== "loot_ball") return "§cUsage: /cobbleloots reset loot_ball <all|target|entity|undo> ...";
        let selector;
        if (mode === "entity") selector = rest.shift();
        const restoreWord = rest.find((w) => /^(true|false)$/i.test(w)), who = rest.find((w) => !/^(true|false)$/i.test(w));
        const restore = restoreWord ? /^true$/i.test(restoreWord) : true;
        const targets = targetsOf(src, who);
        if (!targets) return "§cA player is required to execute this command without explicit targets.";
        const d = worldData(), t = now();
        if (mode === "all") {
            if (targets.all) resetAll(d, t, restore); else resetPlayers(d, targets.ids, t, restore);
            saveWorld(d);
            return `§aReset all loot balls for ${targets.desc} (${balls().length} loaded balls reset).`;
        }
        if (mode === "undo") {
            const changed = targets.all ? undoAll(d) : undoPlayers(d, targets.ids);
            if (!changed) return `§cNo previous world reset action found to undo for ${targets.desc}. ('undo' only reverts world resets from 'all'; 'target' and 'entity' resets are permanent).`;
            saveWorld(d);
            return `§aReverted loot ball reset for ${targets.desc}.`;
        }
        const chosen = mode === "target" ? [lookedAt(src)].filter(Boolean) : mode === "entity" && selector ? selected(src, selector) : null;
        if (!chosen) return "§cUsage: /cobbleloots reset loot_ball <all|target|entity|undo> ...";
        if (!chosen.length) return mode === "target" ? "§cNo loot ball found in line of sight within 16 blocks." : "§cNo loot balls matched the entity selector.";
        for (const e of chosen) { if (targets.all) resetForAll(e, restore); else for (const id of targets.ids) resetForPlayer(e, id, restore); }
        return mode === "target" ? `§aReset targeted loot ball for ${targets.desc}.` : `§aReset ${chosen.length} selected loot balls for ${targets.desc}.`;
    }
    if (action === "debug") {
        const [what, a, b] = args, source = what === "check" ? b : a;
        if (!["spawning", "generation", "fishing", "archaeology"].includes(source ?? "")) return `§cInvalid source type '${source}'. Valid types: spawning, generation, fishing, archaeology.`;
        const at = src.location, pos = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
        const rod = heldItem(src)?.typeId, ctx = contextAt(src.dimension, pos, { rod });
        if (what === "weights") {
            const w = candidates(source, ctx), total = Object.values(w).reduce((x, y) => x + y, 0);
            if (!total) return `No candidate Loot Balls found for ${source} at this position.`;
            const lines = Object.entries(w).sort((x, y) => y[1] - x[1]).map(([id, n]) => `- ${id} | Weight: ${n} | ${(100 * n / total).toFixed(2)}%`);
            return [`--- [Cobbleloots] Weights (${source}) @ [${pos.x}, ${pos.y}, ${pos.z}] (${ctx.biome}) ---`, ...lines, `Total candidates: ${lines.length} | Total weight: ${total}`].join("\n");
        }
        if (what === "check") {
            const id = a?.includes(":") ? a : `cobbleloots:loot_ball/${a}`, kind = CL_BALLS[id];
            if (!kind) return `§cLoot Ball '${a}' does not exist.`;
            const rules = kind.sources?.[source] ?? [];
            if (!rules.length) return `Loot Ball '${id}' has no rules for source type '${source}'.`;
            return [`--- [Cobbleloots] Check: ${id} (${source}) @ [${pos.x}, ${pos.y}, ${pos.z}] ---`,
                ...rules.map((r, i) => `Rule #${i + 1} (Weight: ${r.w}) -> ${ruleHolds(r, source, ctx) ? "§aELIGIBLE" : "§cINELIGIBLE"}`)].join("\n");
        }
        return "§cUsage: /cobbleloots debug <weights <source> | check <id> <source>>";
    }
    return "§cUsage: /cobbleloots <reset|debug> ...";
}

export function start() {
    system.run(() => { try { loadSettings(); } catch (err) { } });
    world.afterEvents.weatherChange.subscribe(({ newWeather }) => { weather = { rain: newWeather !== "Clear", thunder: newWeather === "Thunder" }; });
    // an opening a restart cut short is over; the rising items it left behind go
    system.run(() => {
        for (const e of balls()) try { e.setProperty("cobbleloots:opening", false); } catch (err) { }
        for (const { typeId: id } of DimensionTypes.getAll()) {
            try { for (const h of world.getDimension(id).getEntities({ type: HOLDER, tags: [HOLDER_TAG] })) h.remove(); } catch (err) { }
        }
    });
    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
        if (event.target?.typeId !== BALL) return;
        event.cancel = true;
        const { player, target, itemStack } = event;
        system.run(() => { try { if (target.isValid) interact(player, target, itemStack); } catch (err) { console.warn(`[cobbleloots] interact: ${err}`); } });
    });
    world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
        if (hitEntity?.typeId !== BALL || damagingEntity?.typeId !== "minecraft:player") return;
        try { punch(damagingEntity, hitEntity); } catch (err) { console.warn(`[cobbleloots] punch: ${err}`); }
    });
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
        const stack = event.itemStack;
        if (!stack || (stack.typeId !== BALL_ITEM && CL_CREATIVE[stack.typeId] === undefined)) return;
        event.cancel = true;
        if (!event.isFirstEvent) return;
        const { player, block, faceLocation, blockFace } = event, copy = stack.clone();
        system.run(() => { try { placeFromItem(player, block, faceLocation, copy, String(blockFace)); } catch (err) { console.warn(`[cobbleloots] place: ${err}`); } });
    });
    system.runInterval(openingTick, 1);
    // Keep two-tick effects and expiry, even for balls in newly loaded chunks.
    const loaded = new Map();
    const remember = ({ entity }) => { if (entity?.typeId === BALL) loaded.set(entity.id, entity); };
    world.afterEvents.entitySpawn.subscribe(remember);
    world.afterEvents.entityLoad.subscribe(remember);
    world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => loaded.delete(removedEntity.id));
    let refresh = 0;
    system.runInterval(() => {
        if (system.currentTick >= refresh) {
            refresh = system.currentTick + 100;
            for (const e of balls()) loaded.set(e.id, e);
        }
        for (const [id, e] of loaded) if (!e.isValid) loaded.delete(id);
        try { ballTick(loaded.values()); } catch (err) { }
    }, 2);
    // CobblelootsEventManager.onServerTick: a try near a random player every 6000 to 36000 ticks
    system.runInterval(() => {
        if (!nextSpawn) nextSpawn = system.currentTick + cooldown();
        if (system.currentTick > nextSpawn && SETTINGS.spawning_enabled) {
            try { spawnNearRandomPlayer(); } catch (err) { console.warn(`[cobbleloots] spawning: ${err}`); }
            nextSpawn = system.currentTick + cooldown();
        }
    }, 20);
}
