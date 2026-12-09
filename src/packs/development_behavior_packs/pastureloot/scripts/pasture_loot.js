// Pasture Loot: a port of Cobblemon Pasture Loot by DrEmixam (https://modrinth.com/mod/cobblemon-pasture-loot,
// https://github.com/dremixam/CobblemonPastureLoot), 2.x for Cobblemon 1.8, at its default settings. A modified version of
// that mod, under DrEmixam's Lab License (PASTURE_LOOT_LICENSE.txt). Each Pokemon in a pasture rolls its drop table now
// and then (PastureTicker): about 3 times an hour, up to twice as often at full friendship, never while too many items
// lie around the pasture, and never the items a Pokemon only gives by dying. The table is the one a wild Pokemon of its
// form would drop where the pasture stands (CobblemonBridge.rollDrops), which Cobblemon rolls (pokemon.drops: a Nether
// spawn's own table in a Nether pasture, else its form's). Not carried: the settings and override files and the
// /pastureloot commands.
//
// Cobblemon runs in another pack (or the same one in Cobblemon EX), so what this knows of a Pokemon it asks the
// cobblemon-api: a Pokemon is followed from Cobblemon's cobblemon:pasture event (or, loaded already pastured, from
// pokemon.get), and only when the second's roll at the best odds passes does it ask pokemon.get for the Pokemon's
// friendship, fainting and pasture, and keep the roll at its own odds' share of the best: the same chance a second, with
// a request about six times an hour a Pokemon instead of every second.
import { world, ItemStack } from "@minecraft/server";

// Settings.DEFAULTS: drops.per_hour 3, friendship.max_bonus 1, anti_lag.max_items_nearby 32
export const DROPS_PER_HOUR = 3, FRIENDSHIP_MAX_BONUS = 1, MAX_ITEMS_NEARBY = 32, MAX_FRIENDSHIP = 255;
const TICKS_PER_HOUR = 72000, TICKS_PER_PASS = 20;
// pastureMaxWanderDistance, the area whose items are counted (Cobblemon's tether)
const WANDER = 32;
export const PASTURE_EVENT = "cobblemon:pasture";
// Settings.DEFAULT_FILTER_ITEMS, the items a Pokemon gives by dying and those already harvested from Pokemon, in Bedrock
// ids: #c:foods/raw_meat (the game's raw meats and Cobblemon's Tasty Tail), #c:foods/cooked_meat, #c:foods/raw_fish,
// #c:foods/cooked_fish and the rest by name
export const FILTERED = new Set([
    "minecraft:beef", "minecraft:porkchop", "minecraft:chicken", "minecraft:mutton", "minecraft:rabbit", "cobblemon:tasty_tail",
    "minecraft:cooked_beef", "minecraft:cooked_porkchop", "minecraft:cooked_chicken", "minecraft:cooked_mutton", "minecraft:cooked_rabbit",
    "minecraft:cod", "minecraft:salmon", "minecraft:tropical_fish", "minecraft:cooked_cod", "minecraft:cooked_salmon",
    "minecraft:pufferfish", "minecraft:leather", "minecraft:rabbit_hide", "minecraft:rabbit_foot", "minecraft:bone",
    "minecraft:bone_block", "minecraft:bone_meal", "minecraft:spider_eye", "minecraft:rotten_flesh", "minecraft:honey_bottle",
    "minecraft:white_wool", "cobblemon:sharp_beak"]);

// FriendshipBonus.multiplier: 1 at friendship 0, rising in a straight line to 1 + the bonus at 255
export function friendshipMultiplier(friendship, maxBonus = FRIENDSHIP_MAX_BONUS) {
    const f = Math.max(0, Math.min(MAX_FRIENDSHIP, Number(friendship) || 0));
    return 1 + Math.max(0, maxBonus) * f / MAX_FRIENDSHIP;
}
// DropRate.chancePerTick, rolled once a second: the chance that at least one of the second's 20 tick rolls passes
export function chancePerPass(friendship, perHour = DROPS_PER_HOUR) {
    const perTick = Math.min(perHour * friendshipMultiplier(friendship), 3600) / TICKS_PER_HOUR;
    return 1 - Math.pow(1 - perTick, TICKS_PER_PASS);
}
export const BEST = chancePerPass(MAX_FRIENDSHIP);
// DropLimit.allowsDrop
export function allowsDrop(itemsNearby, max = MAX_ITEMS_NEARBY) { return max <= 0 || itemsNearby < max; }

export function itemsNear(dimension, home) {
    try {
        return dimension.getEntities({ type: "minecraft:item", location: { x: home.x - WANDER, y: home.y - WANDER, z: home.z - WANDER },
            volume: { x: 2 * WANDER + 1, y: 2 * WANDER + 1, z: 2 * WANDER + 1 } }).length;
    } catch (e) { return 0; }
}

// the pastured Pokemon followed, by entity id
export const tracked = new Map();
export function track(entity) { try { if (entity?.isValid) tracked.set(entity.id, entity); } catch (e) { } }

// PastureDrops.dropFor: one roll of the table, the filtered items left out, each dropped where the Pokemon stands
export async function dropFor(api, entity) {
    const { items } = await api.request("pokemon.drops", { entity: entity.id });
    if (!entity.isValid) return 0;
    const at = { ...entity.location, y: entity.location.y + 0.5 };
    let n = 0;
    for (const { item, count } of items) {
        if (FILTERED.has(item) || count <= 0) continue;
        try { entity.dimension.spawnItem(new ItemStack(item, count), at); n++; } catch (err) { }
    }
    return n;
}

// a Pokemon's roll, once the best odds have passed (keep: the share of them its own odds are; 1 rolls it outright):
// Cobblemon says whether it is still pastured, fainted, its friendship and its pasture, then the item limit decides
export async function rollFor(api, entity, keep = (f) => chancePerPass(f) / BEST, random = Math.random) {
    let state;
    try { state = await api.request("pokemon.get", { entity: entity.id }); } catch (e) { tracked.delete(entity.id); return false; }
    if (!state?.pastured || !state.pasture) { tracked.delete(entity.id); return false; }
    if (state.fainted || !entity.isValid || state.pasture.dimension !== entity.dimension.id) return false;
    if (random() >= keep(state.friendship)) return false;
    if (!allowsDrop(itemsNear(entity.dimension, state.pasture))) return false;
    await dropFor(api, entity);
    return true;
}

// PastureTicker.tick: every pastured Pokemon that is out, once a second at the best odds
export function tick(api, random = Math.random) {
    if (!api.connected) return;
    for (const [id, entity] of tracked) {
        let valid = false;
        try { valid = entity.isValid; } catch (e) { }
        if (!valid) { tracked.delete(id); continue; }
        if (random() < BEST) rollFor(api, entity).catch(() => { });
    }
}

// testing ("/execute as <player> run scriptevent pastureloot:roll"): one roll now for each followed Pokemon within 32
// blocks of the player, the item limit still in force
export async function rollNear(api, source, range = 32) {
    let n = 0;
    for (const entity of [...tracked.values()]) {
        try {
            if (!entity.isValid || entity.dimension.id !== source.dimension.id) continue;
            const d = entity.location, s = source.location;
            if ((d.x - s.x) ** 2 + (d.y - s.y) ** 2 + (d.z - s.z) ** 2 > range * range) continue;
        } catch (e) { continue; }
        if (await rollFor(api, entity, () => 1)) n++;
    }
    return n;
}

// one loaded already pastured: only an owned Pokemon can be, and Cobblemon says
export function followLoaded(api, entity) {
    try { if (!entity?.isValid || tracked.has(entity.id) || !entity.matches({ families: ["pokemon", "owned"] })) return; } catch (e) { return; }
    api.request("pokemon.get", { entity: entity.id }).then((state) => { if (state?.pastured) track(entity); }).catch(() => { });
}
