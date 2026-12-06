// Cobblemon Repel (deuli/CobblemonRepel 1.8-1.4, Apache-2.0, see REPEL_LICENSE.txt): the Repel, Super Repel and Max
// Repel, blocks that stop Pokemon spawning about them. A spawn Cobblemon's spawner makes (a natural one, a herd's, the
// habitat block's) is cancelled when a Repel is near the position it spawns on; a fished one and a Poke Snack's are
// not (CobblemonRepel's POKEMON_ENTITY_SPAWN handler). How near: inside a cube of repelRange (32) each way for a Repel,
// of repelRange times superRepelRangeMultiplier (2) for a Super Repel, and for a Max Repel anywhere in the square of
// repelRange times the larger multiplier (3) about the spawn, at any height (isRepelNearby takes every Repel in that
// square from the point-of-interest storage and lets a Max Repel through without a further test). A repelRange of 0
// turns them off. Using one in the air tells the player whether a Repel is already near (RepelBlockItem.use).
//
// Bedrock keeps no points of interest, so each placed Repel is noted in a world property by 512-block region, kept as
// [x, y, z, level], when it is placed (by anyone, a command too) and dropped when it is broken; a noted Repel whose
// block is loaded and is no longer one is dropped when a check finds it. The game rules are world properties, set and
// shown by cobblemon:repelrange, cobblemon:superrepelrangemultiplier and cobblemon:maxrepelrangemultiplier.
import { world, system, Direction } from "@minecraft/server";

export const NS = "cobblemonrepel";
export const REPEL = `${NS}:repel`, SUPER_REPEL = `${NS}:super_repel`, MAX_REPEL = `${NS}:max_repel`;
export const LEVELS = { [REPEL]: 1, [SUPER_REPEL]: 2, [MAX_REPEL]: 3 };   // RepelBlock.getRepelLevel
// the game rules: [default, least, most, description] (GameRuleFactory.createIntRule's bounds)
export const RULES = {
    repelRange: [32, 0, 512, "The range that Repels prevent Pokémon spawns"],
    superRepelRangeMultiplier: [2, 1, 10, "The multiplier for Super Repels (repelRange * multiplier)"],
    maxRepelRangeMultiplier: [3, 1, 10, "The multiplier for Max Repels (repelRange * multiplier)"],
};
// en_us.json
export const TEXT = {
    info: (range) => `Prevents Pokémon spawns in a §d${range}§7 block radius`,
    rightClick: "Right click in the air to check if any Repels are nearby",
    nearby: "There's already a Repel nearby",
    notFound: "No Repels found nearby",
    disabled: "§cRepels have been disabled",
};

const ruleKey = (name) => `${NS}:rule_${name.toLowerCase()}`;
export function rule(name) {
    const fallback = RULES[name][0];
    try { const v = world.getDynamicProperty(ruleKey(name)); return typeof v === "number" ? v : fallback; } catch (e) { return fallback; }
}
// a rule at its default is not stored, so a default that changes with the add-on follows along
export function setRule(name, value) { try { world.setDynamicProperty(ruleKey(name), value === RULES[name][0] ? undefined : value); } catch (e) { } }

// --- the Repels placed ---------------------------------------------------------------------------------------------------
const REGION = 512;
const dimName = (id) => String(id).replace("minecraft:", "");
const regionKey = (dim, rx, rz) => `${NS}:at_${dimName(dim)}_${rx}_${rz}`;
const regions = new Map();   // key -> [[x, y, z, level]], as stored
function region(key) {
    if (!regions.has(key)) {
        let list = [];
        try { list = JSON.parse(world.getDynamicProperty(key) ?? "[]"); } catch (e) { }
        regions.set(key, list);
    }
    return regions.get(key);
}
function saveRegion(key, list) {
    regions.set(key, list);
    try { world.setDynamicProperty(key, list.length ? JSON.stringify(list) : undefined); } catch (e) { }
}
const keyAt = (dim, x, z) => regionKey(dim, Math.floor(x / REGION), Math.floor(z / REGION));
export function noteRepel(dim, at, level) {
    const x = Math.floor(at.x), y = Math.floor(at.y), z = Math.floor(at.z), key = keyAt(dim, x, z);
    const list = region(key).filter(([a, b, c]) => !(a === x && b === y && c === z));
    list.push([x, y, z, level]);
    saveRegion(key, list);
}
export function forgetRepel(dim, at) {
    const x = Math.floor(at.x), y = Math.floor(at.y), z = Math.floor(at.z), key = keyAt(dim, x, z), list = region(key);
    const kept = list.filter(([a, b, c]) => !(a === x && b === y && c === z));
    if (kept.length !== list.length) saveRegion(key, kept);
}
// PointOfInterestStorage.getInSquare: every Repel noted within radius across and along of the spot, at any height
export function repelsInSquare(dim, pos, radius) {
    const out = [];
    for (let rx = Math.floor((pos.x - radius) / REGION); rx <= Math.floor((pos.x + radius) / REGION); rx++) {
        for (let rz = Math.floor((pos.z - radius) / REGION); rz <= Math.floor((pos.z + radius) / REGION); rz++) {
            for (const r of region(regionKey(dim, rx, rz))) if (Math.abs(r[0] - pos.x) <= radius && Math.abs(r[2] - pos.z) <= radius) out.push(r);
        }
    }
    return out;
}

// isRepelNearby's test of the Repels found: a Repel covers less than repelRange each way, a Super Repel less than
// repelRange times its multiplier, and a Max Repel the whole square it was found in
export function repelCovers(repels, pos, range, superMultiplier) {
    return repels.some(([x, y, z, level]) => {
        const dx = Math.abs(x - pos.x), dy = Math.abs(y - pos.y), dz = Math.abs(z - pos.z);
        if (level >= 1 && dx < range && dy < range && dz < range) return true;
        const superRange = range * superMultiplier;
        if (level >= 2 && dx < superRange && dy < superRange && dz < superRange) return true;
        return level >= 3;
    });
}
// the block a noted Repel stands at, by its level now (a Repel the world no longer holds is forgotten, as the point of
// interest goes with the block); an unloaded one counts as it was noted, as the storage reads it from the save
function stillThere(dimension, r) {
    let block;
    try { block = dimension.getBlock({ x: r[0], y: r[1], z: r[2] }); } catch (e) { return r; }
    if (!block) return r;
    const level = LEVELS[block.typeId];
    if (level) return level === r[3] ? r : [r[0], r[1], r[2], level];
    forgetRepel(dimension.id, { x: r[0], y: r[1], z: r[2] });
    return null;
}
// CobblemonRepel.isRepelNearby, at a block position
export function isRepelNearby(dimension, pos) {
    const range = rule("repelRange"), superMultiplier = rule("superRepelRangeMultiplier"), maxMultiplier = rule("maxRepelRangeMultiplier");
    const p = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
    const found = repelsInSquare(dimension.id, p, range * Math.max(superMultiplier, maxMultiplier)).map((r) => stillThere(dimension, r)).filter(Boolean);
    return repelCovers(found, p, range, superMultiplier);
}
// the POKEMON_ENTITY_SPAWN handler: a spawn is cancelled when Repels are on and one is near the spawnable position, the
// block the Pokemon stands on (SingleEntitySpawnAction puts it a block above that position)
export function cancelsSpawn(dimension, location) {
    if (rule("repelRange") === 0) return false;
    return isRepelNearby(dimension, { x: location.x, y: location.y - 1, z: location.z });
}

// --- the items -----------------------------------------------------------------------------------------------------------
// RepelBlockItem.appendTooltip: the range (repelRange times the type's multiplier), or that Repels are off
export function loreOf(typeId) {
    if (!LEVELS[typeId]) return undefined;
    const multiplier = typeId === SUPER_REPEL ? rule("superRepelRangeMultiplier") : typeId === MAX_REPEL ? rule("maxRepelRangeMultiplier") : 1;
    const total = rule("repelRange") * multiplier;
    return [total > 0 ? TEXT.info(total) : TEXT.disabled, TEXT.rightClick];
}
// RepelBlockItem.use: used in the air, whether a Repel is near the player's block, on the action bar
export function checkNearby(player) {
    let text;
    try { text = isRepelNearby(player.dimension, player.location) ? TEXT.nearby : TEXT.notFound; } catch (e) { return; }
    try { player.onScreenDisplay.setActionBar(text); } catch (e) { }
}

// --- the blocks ----------------------------------------------------------------------------------------------------------
// RotationPropertyHelper.fromYaw: the sixteenth of a turn the placer faces
export function rotationFromYaw(yaw) { return Math.floor(((180 + yaw) * 16) / 360 + 0.5) & 15; }
export function registerRepelComponent(registry) {
    registry.registerCustomComponent(`${NS}:repel`, {
        // RepelBlock.getPlacementState: on a floor (or under a ceiling) turned to the placer, on a wall facing out (the
        // block_face trait gives the wall)
        beforeOnPlayerPlace(event) {
            if (event.face !== Direction.Up && event.face !== Direction.Down) return;
            let yaw = 0;
            try { yaw = event.player?.getRotation().y ?? 0; } catch (e) { }
            try { event.permutationToPlace = event.permutationToPlace.withState(`${NS}:rotation`, rotationFromYaw(yaw)); } catch (e) { }
        },
        onPlace({ block }) { const level = LEVELS[block.typeId]; if (level) noteRepel(block.dimension.id, block.location, level); },
        onBreak({ block }) { forgetRepel(block.dimension.id, block.location); },
    });
}
// the game rules' commands: shows the rule, or sets it within its bounds (an IntRule refuses a value outside them)
export function registerRepelCommands(add, ok, bad, later, P) {
    for (const [name, [, least, most, what]] of Object.entries(RULES)) {
        add(name.toLowerCase(), what, [], [{ type: P.Integer, name: "value" }], (origin, value) => {
            if (value === undefined) return ok(`${name} = ${rule(name)}`);
            if (value < least) return bad(`Integer must not be less than ${least}, found ${value}`);
            if (value > most) return bad(`Integer must not be more than ${most}, found ${value}`);
            later(() => setRule(name, value));
            return ok(`Gamerule ${name} is now set to: ${value}`);
        });
    }
}
export function initRepel() {
    // RepelBlockItem.use: in the air only (on a block it places the Repel)
    world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
        if (!LEVELS[itemStack?.typeId] || source?.typeId !== "minecraft:player") return;
        system.run(() => checkNearby(source));
    });
}
