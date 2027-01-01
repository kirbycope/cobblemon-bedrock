// Ground fit, shared by the add-ons whose world generation places a building with a plain Bedrock structure feature
// (Radical Gyms' gyms, Alpha Project's dens); port.py copies it into each pack whose scripts import it. Java fits the
// ground to those buildings (terrain_adaptation beard_thin: ground raised under and round the building, the hill cut back
// from its walls and roof), which a Bedrock structure feature cannot do, so a gym in the mountains stood half buried in
// the hill and half over a drop, and a den on a slope floated.
//
// port.py's converter puts two fit markers in the bottom layer of the building's plinth (tools/nbt_to_mcstructure.py,
// convert's fit): the block with cobblemon:corner 0 at one spot and 1 at another, cobblemon:site naming the building's
// entry in the pack's table (its size, the two spots, its plinth's depth). The chunks near each player are looked
// through once for a marker, as a block world generation places gets no scheduled tick; one found whose partner is in
// reach and loaded has the building's turn worked out from where the partner lies, the markers put back to the plinth
// block over them, and the ground fitted round the building's footprint, a few columns a tick.
import { system, world, BlockVolume } from "@minecraft/server";

export const FIT_BEARD = 12;   // how far under its floor the ground is raised at most (a Java beard fades out over about that)
export const FIT_SKIRT = 8;    // how far round the footprint the ground is sloped to the floor, a block a block out
// how far over the ground a tree's leaves are looked for: Bedrock's topmost block of a column passes over leaves, so a
// column under a crown, beside its trunk, reads as bare ground and its leaves were left hanging
export const CROWN = 34;
// the ground cut back round a building: what Java's density would have moved, rock, soil, snow, and what grows on it
const NATURAL = ["dirt", "grass_block", "podzol", "coarse_dirt", "mycelium", "dirt_with_roots", "mud", "moss_block", "clay", "gravel", "sand", "red_sand",
    "sandstone", "red_sandstone", "stone", "granite", "diorite", "andesite", "deepslate", "tuff", "calcite", "dripstone_block", "snow", "powder_snow",
    "packed_ice", "ice", "hardened_clay", "white_terracotta", "orange_terracotta", "yellow_terracotta", "brown_terracotta", "red_terracotta",
    "light_gray_terracotta", "coal_ore", "iron_ore", "copper_ore", "gold_ore", "emerald_ore", "lapis_ore", "redstone_ore", "short_grass", "tall_grass",
    "fern", "large_fern", "snow_layer", "dandelion", "poppy", "cornflower", "allium", "azure_bluet", "oxeye_daisy", "lily_of_the_valley", "red_tulip",
    "orange_tulip", "white_tulip", "pink_tulip", "sunflower", "lilac", "rose_bush", "peony", "pink_petals", "wildflowers", "leaf_litter", "bush",
    "firefly_bush", "deadbush", "short_dry_grass", "tall_dry_grass", "sweet_berry_bush", "azalea", "flowering_azalea", "vine", "glow_lichen",
    "brown_mushroom", "red_mushroom", "pumpkin", "oak_leaves", "spruce_leaves", "birch_leaves", "jungle_leaves", "acacia_leaves", "dark_oak_leaves",
    "mangrove_leaves", "cherry_leaves", "azalea_leaves", "azalea_leaves_flowered", "pale_oak_leaves", "oak_log", "spruce_log", "birch_log", "jungle_log",
    "acacia_log", "dark_oak_log", "mangrove_log", "cherry_log", "pale_oak_log"].map((n) => `minecraft:${n}`);
const LEAVES = NATURAL.filter((t) => /leaves/.test(t)), LOGS = NATURAL.filter((t) => /_log$/.test(t));
// what the raised ground may fill: the open air and water under and round the building, and the plants in it
const OPEN = ["air", "water", "short_grass", "tall_grass", "fern", "large_fern", "snow_layer", "seagrass", "kelp", "dandelion", "poppy", "vine",
    "deadbush", "short_dry_grass", "tall_dry_grass", "bush", "leaf_litter", "glow_lichen"].map((n) => `minecraft:${n}`);
// the surface blocks a column is topped with again once its ground is raised or cut back
const SKIN = ["grass_block", "podzol", "mycelium", "sand", "red_sand", "snow", "moss_block", "mud", "coarse_dirt"].map((n) => `minecraft:${n}`);
const NOT_GROUND = /leaves|_log$|_wood$|vine|flower|grass$|fern|bush|mushroom|snow_layer|sapling|bamboo|cactus|sugar_cane|kelp|seagrass|lily|dripleaf|azalea|propagule|tulip|dandelion|poppy|orchid|allium|bluet|daisy|lilac|rose|peony|cornflower|petals|litter|pumpkin|melon|bee_nest|cobblemon:/;

// the ground's top block at a column, trees and plants left out; undefined where the column is not loaded
export function groundTop(dim, x, z) {
    let b;
    try { b = dim.getTopmostBlock({ x, z }); } catch (e) { return undefined; }
    for (let n = 0; n < 96 && b; n++) {
        if (!(b.isAir || b.isLiquid || NOT_GROUND.test(b.typeId))) return b.location.y;
        try { b = b.below(); } catch (e) { return undefined; }
    }
    return b?.location.y;
}
// the block raised ground is made of: the column's own, its grass and the like as dirt
function groundFill(dim, x, y, z) {
    let id;
    try { id = dim.getBlock({ x, y, z })?.typeId; } catch (e) { }
    return !id || !NATURAL.includes(id) || /grass_block|podzol|mycelium|moss_block|snow|leaves|_log$|grass$|fern|flower|bush/.test(id) ? "minecraft:dirt" : id;
}

// the first block down from y that is not open (air, water, plants): the ground under a building's plinth
function groundBelow(dim, x, y, z) {
    for (let n = 0; n < 96; n++, y--) {
        let b;
        try { b = dim.getBlock({ x, y, z }); } catch (e) { return undefined; }
        if (!b) return undefined;
        if (!OPEN.includes(b.typeId)) return y;
    }
    return y;
}
// a footprint (x0..x1, z0..z1), its plinth's bottom (base), its floor's height (the building's own bottom layer) and its
// top: the ground raised to under the floor where it falls away and sloped down from there, and cut back to the floor
// beside the walls and away over the roof, sloping up a block a block out; one column at a time, for system.runJob. first:
// the building is not there yet, and the ground inside the footprint is made level with its floor for it; round: the
// footprint is a disc of this radius about the box's middle
export function* fitGround(dim, box, base, floorY, top, { first = false, round = 0 } = {}) {
    const mx = (box.x0 + box.x1) / 2, mz = (box.z0 + box.z1) / 2, lowest = (first ? base : floorY) - 1 - FIT_BEARD;
    for (let x = box.x0 - FIT_SKIRT; x <= box.x1 + FIT_SKIRT; x++) for (let z = box.z0 - FIT_SKIRT; z <= box.z1 + FIT_SKIRT; z++) {
        const out = round ? Math.max(0, Math.ceil(Math.hypot(x - mx, z - mz) - round)) : Math.max(box.x0 - x, x - box.x1, box.z0 - z, z - box.z1, 0);
        if (out > FIT_SKIRT) continue;
        const under = out === 0 && !first;
        // under the building, the ground below its plinth (the building's own blocks are not ground); round it, the top
        const g = under ? groundBelow(dim, x, base - 1, z) : groundTop(dim, x, z);
        if (g === undefined) { yield; continue; }
        const raise = floorY - 1 - out, cut = under ? top : floorY - 1 + out;
        // the column's skin (grass, sand, snow), which the ground raised or cut back is topped with again
        let skin;
        try { skin = dim.getBlock({ x, y: g, z })?.typeId; } catch (e) { }
        if (!SKIN.includes(skin)) skin = undefined;
        try {
            if (g < raise) {
                dim.fillBlocks(new BlockVolume({ x, y: Math.max(g + 1, lowest), z }, { x, y: raise, z }), groundFill(dim, x, g, z),
                    { blockFilter: { includeTypes: OPEN } });
                if (skin && out > 0) dim.setBlockType({ x, y: raise, z }, skin);
            }
            let high;
            try { high = dim.getTopmostBlock({ x, z })?.location.y; } catch (e) { }
            // a trunk that goes over the cut goes from its foot, or a stump was left standing
            if (high > cut && cut > g && LOGS.includes(dim.getBlock({ x, y: high, z })?.typeId))
                dim.fillBlocks(new BlockVolume({ x, y: g + 1, z }, { x, y: cut, z }), "minecraft:air", { blockFilter: { includeTypes: LOGS } });
            const last = Math.min(Math.max(high ?? g, Math.max(g, cut) + CROWN), cut + 64, dim.heightRange.max - 1);
            if (last > cut) dim.fillBlocks(new BlockVolume({ x, y: cut + 1, z }, { x, y: last, z }), "minecraft:air", { blockFilter: { includeTypes: NATURAL } });
            if (high !== undefined && high > cut) {
                const bare = dim.getBlock({ x, y: cut, z });
                if (skin && out > 0 && bare && /dirt|stone|deepslate|granite|diorite|andesite|tuff|gravel/.test(bare.typeId)) bare.setType(skin);
            }
        } catch (e) { }
        yield;
    }
    yield* dropHanging(dim, box, lowest, top + CROWN);
}
// how far past the skirt the crown of a tree that stood in it can reach
const DROOP = 10;
// the leaves of a tree the fit felled that lay past the skirt, left hanging in the air: every clump of leaves about the
// building that touches no log is taken away. A clump that runs on out of the volume looked through, or that a player put
// there (persistent_bit), stays
export function* dropHanging(dim, box, y0, y1) {
    const out = FIT_SKIRT + DROOP, x0 = box.x0 - out, x1 = box.x1 + out, z0 = box.z0 - out, z1 = box.z1 + out;
    y0 = Math.max(y0, dim.heightRange.min); y1 = Math.min(y1, dim.heightRange.max - 1);
    const leaves = new Map(), logs = new Set();
    for (let x = x0; x <= x1; x += 16) for (let z = z0; z <= z1; z += 16) for (let y = y0; y <= y1; y += 32) {
        const part = new BlockVolume({ x, y, z }, { x: Math.min(x + 15, x1), y: Math.min(y + 31, y1), z: Math.min(z + 15, z1) });
        try {
            for (const at of dim.getBlocks(part, { includeTypes: LEAVES }).getBlockLocationIterator()) leaves.set(`${at.x},${at.y},${at.z}`, at);
            for (const at of dim.getBlocks(part, { includeTypes: LOGS }).getBlockLocationIterator()) logs.add(`${at.x},${at.y},${at.z}`);
        } catch (e) { return; }   // not all of it is loaded: a trunk could be missed, and its crown taken for a hanging one
        yield;
    }
    let n = 0;
    while (leaves.size) {
        const [first] = leaves.values(), clump = [first];
        let held = false;
        leaves.delete(`${first.x},${first.y},${first.z}`);
        for (let i = 0; i < clump.length; i++) {
            const { x, y, z } = clump[i];
            if (x === x0 || x === x1 || z === z0 || z === z1 || y === y0 || y === y1) held = true;
            for (const key of [`${x + 1},${y},${z}`, `${x - 1},${y},${z}`, `${x},${y + 1},${z}`, `${x},${y - 1},${z}`, `${x},${y},${z + 1}`, `${x},${y},${z - 1}`]) {
                if (logs.has(key)) held = true;
                const next = leaves.get(key);
                if (next) { leaves.delete(key); clump.push(next); }
            }
            if (++n % 200 === 0) yield;
        }
        if (held) continue;
        for (const at of clump) {
            try {
                const b = dim.getBlock(at);
                if (b && !b.permutation.getState("persistent_bit")) b.setType("minecraft:air");
            } catch (e) { }
            if (++n % 50 === 0) yield;
        }
    }
}
// whether every chunk under a footprint and its skirt is loaded
function areaLoaded(dim, box, y) {
    for (let x = box.x0 - FIT_SKIRT; x <= box.x1 + FIT_SKIRT + 15; x += 16) for (let z = box.z0 - FIT_SKIRT; z <= box.z1 + FIT_SKIRT + 15; z += 16) {
        try { if (!dim.getBlock({ x: Math.min(x, box.x1 + FIT_SKIRT), y, z: Math.min(z, box.z1 + FIT_SKIRT) })) return false; } catch (e) { return false; }
    }
    return true;
}

// the four quarter turns of a step (dx, dz) in the template
const turned = (dx, dz) => [[dx, dz], [-dz, dx], [-dx, -dz], [dz, -dx]];
// a corner 0 marker found: its building's footprint, plinth bottom, floor and top from its partner's place, once the
// partner and the ground round the building are loaded (undefined till then), the markers put back to the plinth block
// over each; null when no partner is there (a building cut short), the marker put back alone
export function fitSite(marker, sites) {
    let site, corner;
    try { site = sites[marker.permutation.getState("cobblemon:site")]; corner = marker.permutation.getState("cobblemon:corner"); } catch (e) { return null; }
    if (!site || corner !== 0) return null;
    const dim = marker.dimension, p = marker.location, [sx, sy, sz] = site.size, [px, , pz] = site.p, [qx, , qz] = site.q;
    const putBack = (at) => { try { dim.getBlock(at).setPermutation(dim.getBlock({ ...at, y: at.y + 1 }).permutation); } catch (e) { } };
    let unloaded = false;
    for (const [r, [dx, dz]] of turned(qx - px, qz - pz).entries()) {
        const q = { x: p.x + dx, y: p.y, z: p.z + dz };
        let partner;
        try { partner = dim.getBlock(q); } catch (e) { }
        if (!partner) { unloaded = true; continue; }
        if (partner.typeId !== marker.typeId || partner.permutation.getState("cobblemon:corner") !== 1) continue;
        // the template's corners, (0, 0) and (sx - 1, sz - 1), turned the same way from the corner 0 marker
        const [ax, az] = turned(-px, -pz)[r], [bx, bz] = turned(sx - 1 - px, sz - 1 - pz)[r];
        const box = { x0: p.x + Math.min(ax, bx), x1: p.x + Math.max(ax, bx), z0: p.z + Math.min(az, bz), z1: p.z + Math.max(az, bz) };
        if (!areaLoaded(dim, box, p.y)) return undefined;
        putBack(p); putBack(q);
        return { dim, box, base: p.y, floorY: p.y + site.plinth, top: p.y + sy - 1 };
    }
    if (unloaded) return undefined;
    putBack(p);
    return null;
}

import { watchBlocks } from "./chunk_scan.js";
export { watchBlocks };

// the fit markers of a pack's buildings: each building fitted once both its markers are loaded
export function watchFits(type, sites, log = () => { }) {
    watchBlocks([type], (block) => {
        let corner;
        try { corner = block.permutation.getState("cobblemon:corner"); } catch (e) { return; }
        if (corner !== 0) return;   // the corner 1 marker is put back by its partner
        const fit = fitSite(block, sites);
        if (fit === undefined) return false;
        if (!fit) return;
        log(fit);
        system.runJob(fitGround(fit.dim, fit.box, fit.base, fit.floorY, fit.top));
    }, 6);
}
