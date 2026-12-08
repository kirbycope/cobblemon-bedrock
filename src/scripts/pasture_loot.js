// Pasture Loot: a port of Cobblemon Pasture Loot by DrEmixam (https://modrinth.com/mod/cobblemon-pasture-loot,
// https://github.com/dremixam/CobblemonPastureLoot), 2.x for Cobblemon 1.8, at its default settings. A modified version of
// that mod, under DrEmixam's Lab License (PASTURE_LOOT_LICENSE.txt). Each Pokemon in a pasture rolls its drop table now
// and then (PastureTicker): about 3 times an hour, up to twice as often at full friendship, never while too many items
// lie around the pasture, and never the items a Pokemon only gives by dying. The table is the one a wild Pokemon of its
// form would drop where the pasture stands (CobblemonBridge.rollDrops): a Nether spawn's own table in a Nether pasture
// (SpawnDrops.at), else its form's. Not carried: the settings and override files and the /pastureloot commands.
// main.js hands over what this needs (initPastureLoot) and ticks it every second (tickPastureLoot).
import { world, ItemStack } from "@minecraft/server";
import { WORLD_SPAWNS, BIOME_TAGS } from "./fishing.js";

let D = null;   // main.js's functions and constants
export function initPastureLoot(deps) { D = deps; }
const DIMENSIONS = ["overworld", "nether", "the_end"];

// Settings.DEFAULTS: drops.per_hour 3, friendship.max_bonus 1, anti_lag.max_items_nearby 32
export const DROPS_PER_HOUR = 3, FRIENDSHIP_MAX_BONUS = 1, MAX_ITEMS_NEARBY = 32, MAX_FRIENDSHIP = 255;
const TICKS_PER_HOUR = 72000, TICKS_PER_PASS = 20;
// pastureMaxWanderDistance, the area whose items are counted (storage_npc.js's TETHER)
const WANDER = 32;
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
// DropLimit.allowsDrop
export function allowsDrop(itemsNearby, max = MAX_ITEMS_NEARBY) { return max <= 0 || itemsNearby < max; }
// SpawnDrops.at: the first natural spawn of this Pokemon with its own drops whose biomes take the pasture's spot
export function placeTable(typeId, tags, filterPasses) {
    for (const spawn of WORLD_SPAWNS) {
        if (spawn.entity !== typeId || !spawn.drops) continue;
        if (filterPasses(spawn.biome, tags) && !(spawn.notBiome && filterPasses(spawn.notBiome, tags))) return spawn.drops;
    }
    return null;
}

function itemsNear(dimension, home) {
    try {
        return dimension.getEntities({ type: "minecraft:item", location: { x: home.x - WANDER, y: home.y - WANDER, z: home.z - WANDER },
            volume: { x: 2 * WANDER + 1, y: 2 * WANDER + 1, z: 2 * WANDER + 1 } }).length;
    } catch (e) { return 0; }
}

// PastureDrops.dropFor: one roll of the table, the filtered items left out, each dropped where the Pokemon stands
function dropFor(e, home) {
    let tags = [];
    try { tags = BIOME_TAGS[e.dimension.getBiome(home).id] ?? []; } catch (err) { }
    const table = placeTable(e.typeId, tags, D.filterPasses) ?? D.formInfo(e.typeId, D.variantOf(e))?.drops;
    if (!table) return;
    const at = { ...e.location, y: e.location.y + 0.5 };
    for (const [item, , qlo, qhi] of D.getDrops(table)) {
        if (FILTERED.has(item)) continue;
        const count = qlo + Math.floor(Math.random() * (qhi - qlo + 1));
        if (count > 0) try { e.dimension.spawnItem(new ItemStack(item, count), at); } catch (err) { }
    }
}

function pastured(e) {
    const home = D.parsePastureKey(D.prop(e, D.PASTURE_AT));
    return home && home.dim === e.dimension.id && !D.prop(e, D.FAINTED) ? home : null;
}

// testing (main.js's cobblemon:pasture_loot_roll): one roll now for each pastured Pokemon within range of the source
export function rollPastureLootNear(source, range = 32) {
    if (!D || !source?.dimension) return 0;
    let n = 0;
    for (const e of source.dimension.getEntities({ families: ["owned"], location: source.location, maxDistance: range })) {
        try {
            const home = pastured(e);
            if (!home || !allowsDrop(itemsNear(e.dimension, home))) continue;
            dropFor(e, home); n++;
        } catch (err) { }
    }
    return n;
}

// PastureTicker.tick: every pastured Pokemon that is out and not fainted, at its own chance
export function tickPastureLoot() {
    if (!D) return;
    for (const dim of DIMENSIONS) {
        let owned = [];
        try { owned = world.getDimension(dim).getEntities({ families: ["owned"] }); } catch (e) { continue; }
        for (const e of owned) {
            try {
                const home = pastured(e);
                if (!home) continue;
                if (Math.random() >= chancePerPass(D.friendshipOf(e))) continue;
                if (!allowsDrop(itemsNear(e.dimension, home))) continue;
                dropFor(e, home);
            } catch (err) { }
        }
    }
}
