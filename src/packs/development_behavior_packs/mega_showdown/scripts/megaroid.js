// The Megaroid in land that was there before it. The game places a Megaroid where land is generated (port.py's
// worldgen/structures), and the cartographer's Lost map marks its spot whether or not that land already existed: in a world
// played before the map came, the spot could be bare stone. So when a player comes near one, this looks once for the
// meteorite, and puts it there where it is missing, at the height and turn the game would have given it (java_random.js).
import { world, system, BlockTypes, BlockVolume } from "@minecraft/server";
import { spotOf, structureRandom } from "./java_random.js";
import { MEGAROID } from "./megaroid_data.js";

const TURNS = ["None", "Rotate90", "Rotate180", "Rotate270"];
const REACH = 6;   // chunks from a player a spot is looked at from: past the four a world ticks, so before it can be dug
let worldSeed;
const seed = () => (worldSeed ??= BigInt(world.seed));

// where the Megaroid of a chunk lies: its lowest corner, its turn, and its size as turned
export function megaroidAt(seed, chunkX, chunkZ) {
    const random = structureRandom(seed, chunkX, chunkZ), [low, high] = MEGAROID.y, [sx, sy, sz] = MEGAROID.size;
    // its bottom layer lies one under the height rolled (a piece's ground level is its second layer)
    const y = low + random.nextInt(high - low + 1) - 1, turn = random.nextInt(4);
    // a piece turns about its first corner, which stays on the chunk's
    const [dx, dz] = [[0, 0], [1 - sz, 0], [1 - sx, 1 - sz], [0, 1 - sx]][turn];
    return { turn, corner: { x: chunkX * 16 + dx, y, z: chunkZ * 16 + dz }, size: turn % 2 ? [sz, sy, sx] : [sx, sy, sz] };
}
const boxOf = ({ x, y, z }, [sx, sy, sz]) => new BlockVolume({ x, y, z }, { x: x + sx - 1, y: y + sy - 1, z: z + sz - 1 });
const loaded = (dim, { x, y, z }, [sx, , sz]) => [[0, 0], [sx - 1, 0], [0, sz - 1], [sx - 1, sz - 1]].every(([dx, dz]) => dim.isChunkLoaded({ x: x + dx, y, z: z + dz }));

// Where it is put when something stands on its spot: a chunk to a side, which the map's mark still covers. First only
// through what the world itself makes, then through a mineshaft or the like, never through a home
const SHIFTS = [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16], [16, 16], [-16, 16], [16, -16], [-16, -16]];
const known = (list) => list.filter((id) => BlockTypes.get(id));   // a filter throws on a block this world lacks
// every ore is the world's, whichever add-on's it is (Raid Dens' raidite ore once moved a Megaroid a chunk off its mark)
let natural, home;
const CLEAR = [(dim, box) => !dim.containsBlock(box, { excludeTypes: natural ??= [...new Set([...known(MEGAROID.natural), ...BlockTypes.getAll().map((t) => t.id).filter((id) => id.endsWith("_ore"))])] }),
    (dim, box) => !dim.containsBlock(box, { includeTypes: home ??= known(MEGAROID.home) })];

// one spot: "there" (the game's own), "placed" or "no room", or nothing while its land is not loaded
export function deal(dim, chunkX, chunkZ) {
    const { turn, corner, size } = megaroidAt(seed(), chunkX, chunkZ);
    if (!loaded(dim, corner, size)) return undefined;
    // a new Megaroid at the edge of old land has only the part of it in the new chunks
    if (dim.getBlocks(boxOf(corner, size), { includeTypes: MEGAROID.blocks }).getCapacity() >= MEGAROID.count / 2) return "there";
    for (const clear of CLEAR) for (const [dx, dz] of SHIFTS) {
        const at = { x: corner.x + dx, y: corner.y, z: corner.z + dz };
        if (!loaded(dim, at, size)) return undefined;
        if (!clear(dim, boxOf(at, size))) continue;
        world.structureManager.place(MEGAROID.structure, dim, at, { rotation: TURNS[turn], includeEntities: false });
        return "placed";
    }
    return "no room";
}

const done = new Set();   // the spots settled this session, and in "msd:megaroid:<x>,<z>" for good: a Megaroid dug out stays so
const later = new Map();   // spot -> the tick it is looked at again after an error
export function lookNear(dim, location) {
    const px = Math.floor(location.x / 16), pz = Math.floor(location.z / 16), cell = (chunk) => Math.floor(chunk / MEGAROID.spacing);
    for (let cx = cell(px - REACH); cx <= cell(px + REACH); cx++) for (let cz = cell(pz - REACH); cz <= cell(pz + REACH); cz++) {
        const { x, z } = spotOf(seed(), MEGAROID, cx, cz), key = `msd:megaroid:${x},${z}`;
        if (Math.max(Math.abs(x - px), Math.abs(z - pz)) > REACH || done.has(key) || (later.get(key) ?? 0) > system.currentTick) continue;
        try {
            const known = world.getDynamicProperty(key), outcome = known ?? deal(dim, x, z);
            if (!outcome) continue;
            if (!known) world.setDynamicProperty(key, outcome);
            done.add(key);
        } catch (e) { console.warn(`[mega_showdown] the Megaroid at chunk ${x}, ${z}: ${e?.message ?? e}`); later.set(key, system.currentTick + 1200); }
    }
}
export function watchMegaroids() {
    system.runInterval(() => { for (const player of world.getAllPlayers()) if (player.dimension.id === "minecraft:overworld") lookNear(player.dimension, player.location); }, 40);
}
