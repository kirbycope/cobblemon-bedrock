// Worldgen helpers for scripts/main.js, from Cobblemon's world package: the height range a jigsaw piece must stand in
// (HeightRangeStructureProcessor, which StructureMixin tests on every piece of a start), a gravity processor's offset
// to the ground (GravityProcessor on a rigid piece), and how many Pokemon Centers a village draws
// (CobblemonStructures.addPokecenters: weight 35 in each village's houses pool).
import { BlockVolume } from "@minecraft/server";

export const SEA_LEVEL = 63;   // the Overworld's sea level, the height_range processors' reference

// true when the piece carries no height range, or its bottom lies within sea level plus [min, max] (StructureMixin tests
// the piece's bounding box minY); a start with a piece outside is discarded (INVALID_START). Java's start stands on the
// heightmap, the air over the top block, where the port's box starts on the top block itself, so the box is a block low
export function heightRangeOk(piece, box) {
    const hr = piece?.hr;
    if (!hr || !box) return true;
    const bottom = box.y0 + 1;
    return bottom >= SEA_LEVEL + hr[0] && bottom <= SEA_LEVEL + hr[1];
}

// a pool entry's third field (jigsaw.js): 1 for a terrain_matching piece, which Java drapes with a GravityProcessor on
// the surface heightmap at offset -1 (its bottom layer on the top block); a negative number for a rigid piece whose own
// gravity processor names another offset (a sandpit clearing's -6 sinks its dip into the ground); the offset to the
// heightmap (the air over the top block) where the piece's bottom layer goes
export function groundOffset(flag) { return typeof flag === "number" && flag < 0 ? flag : -1; }

// vanilla's village/<type>/houses pools, about, which Cobblemon adds its center to at 35 and its two berry farms at 1 each
export const VILLAGE_HOUSES_WEIGHT = { plains: 86, desert: 71, savanna: 86, snowy: 66, taiga: 69 }, POKECENTER_WEIGHT = 35;

// how many centers a village gets beyond the one placed anyway: for each of its other houses, Java's chance that the
// house drawn from the pool is a center, at most four more
export function pokecenterRolls(kind, houses, rng = Math.random) {
    const share = POKECENTER_WEIGHT / ((VILLAGE_HOUSES_WEIGHT[kind] ?? VILLAGE_HOUSES_WEIGHT.plains) + POKECENTER_WEIGHT + 2);
    let more = 0;
    for (let n = 1; n < houses; n++) if (rng() < share) more++;
    return Math.min(more, 4);
}

// the village's houses, counted by its beds within 40 blocks of the bell (a bed is two blocks), 4 to 24
export function villageHouses(dim, bell) {
    let beds = 0;
    try {
        const volume = new BlockVolume({ x: bell.x - 40, y: bell.y - 12, z: bell.z - 40 }, { x: bell.x + 40, y: bell.y + 12, z: bell.z + 40 });
        for (const _ of dim.getBlocks(volume, { includeTypes: ["minecraft:bed"] }, true).getBlockLocationIterator()) beds++;
    } catch (e) { return 4; }
    return Math.max(4, Math.min(24, Math.round(beds / 2)));
}

// Pokemon Center kits (port.py's create_pokecenter_kits): a kit's door faces its block's minecraft:cardinal_direction
// state, which placement sets toward the player. The village piece's turn that puts its west side (the door) that way:
// west, north, east, south are 0 to 3, clockwise, as villageSite turns a center toward its bell
export const KIT_TURN = { west: 0, north: 1, east: 2, south: 3 };
export const KIT_OUTLINE_RANGE = 32;   // the outline is drawn while a player is this near
// the center a kit builds: its footprint centred on the kit's block, the door side toward the facing, its door's floor
// (doorY, the door's lower half in the piece) on the kit's own level; bottom is the piece's lowest layer
export function kitSite(at, facing, size, doorY) {
    const turn = KIT_TURN[facing] ?? KIT_TURN.north;
    const w = turn % 2 ? size.z : size.x, d = turn % 2 ? size.x : size.z;
    const ground = at.y - 1;
    return { ox: at.x - Math.floor(w / 2), oz: at.z - Math.floor(d / 2), w, d, turn, ground, bottom: ground - (doorY - 1), h: size.y };
}
// points every step blocks along the twelve edges of the site's box, corners once each
export function kitOutline(site, step = 0.5) {
    const x0 = site.ox, x1 = site.ox + site.w, y0 = site.bottom, y1 = site.bottom + site.h, z0 = site.oz, z1 = site.oz + site.d;
    const seen = new Set(), points = [];
    const add = (x, y, z) => { const k = `${x},${y},${z}`; if (!seen.has(k)) { seen.add(k); points.push({ x, y, z }); } };
    const along = (from, to, put) => { const n = Math.max(1, Math.round((to - from) / step)); for (let i = 0; i <= n; i++) put(from + ((to - from) * i) / n); };
    for (const y of [y0, y1]) for (const z of [z0, z1]) along(x0, x1, (x) => add(x, y, z));
    for (const x of [x0, x1]) for (const z of [z0, z1]) along(y0, y1, (y) => add(x, y, z));
    for (const x of [x0, x1]) for (const y of [y0, y1]) along(z0, z1, (z) => add(x, y, z));
    return points;
}
// where a player inside the box is put once the center stands: two blocks out from the middle of its door side
export function kitDoorstep(site) {
    const mx = site.ox + site.w / 2, mz = site.oz + site.d / 2, y = site.ground + 1;
    return [{ x: site.ox - 2, y, z: mz }, { x: mx, y, z: site.oz - 2 }, { x: site.ox + site.w + 2, y, z: mz }, { x: mx, y, z: site.oz + site.d + 2 }][site.turn];
}
// a Pokemon Center's Nurse wears its village's type (cobblemon:nurse's cobblemon:type_<type> events): Java's villager
// types by the center's kind
export const NURSE_TYPE = { plains: "plains", desert: "desert", savanna: "savanna", snowy: "snow", taiga: "taiga" };
