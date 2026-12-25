// Legendary Monuments' buildings in the world. Java places them as jigsaw structures over a grid of the world's seed
// (RandomSpreadStructurePlacement); Bedrock's own jigsaws cannot be read from a script, cannot be fitted to the ground and
// never reach an area that is generated already. So this works out the same spots from the same seed (LegacyRandom,
// setLargeFeatureWithSalt), and when a player comes near one, holds its chunks with a ticking area, checks its biome,
// places its tiles (port.py cuts a building into structures of at most 64 blocks a side), fits the ground about it and
// sets what a structure cannot carry: its gilded chests, display cases, barrels, books and Pokemon. A spot is dealt with
// once; an old world gets the buildings its players have not walled in, as they come by.
import { world, system, BlockVolume, ItemStack } from "@minecraft/server";
import { LM_SITES } from "./monuments_data.js";
import { fitGround, FIT_SKIRT } from "./ground_fit.js";

let ask = () => Promise.reject(new Error("not connected"));
// Java runs two of the names together: kyuremcave, dragonspiraltower
export const buildingName = (name) => name.replace(/([a-z])(cave|tower)$/, "$1_$2").split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
export function setAsk(fn) { ask = fn; }
// told of each building once it stands: ({ name, dim, origin, site })
let onBuilt = () => { };
export function whenBuilt(fn) { onBuilt = fn; }

const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
const wait = (ticks) => new Promise((resolve) => system.runTimeout(resolve, ticks));

// a job's steps, as many a tick as eight milliseconds hold (system.runJob gives them only what a tick has left, which on a
// server with nobody near took minutes over one building)
function work(job) {
    return new Promise((resolve, reject) => {
        const run = system.runInterval(() => {
            try { for (const end = Date.now() + 8; Date.now() < end;) if (job.next().done) { system.clearRun(run); resolve(); return; } }
            catch (e) { system.clearRun(run); reject(e); }
        }, 1);
    });
}

// --- the grid ---------------------------------------------------------------------------------------------------------
// java.util.Random, as LegacyRandomSource has it
const MASK = (1n << 48n) - 1n, MULT = 0x5DEECE66Dn;
export class LegacyRandom {
    constructor(seed) { this.seed = (BigInt.asUintN(64, seed) ^ MULT) & MASK; }
    next(bits) { this.seed = (this.seed * MULT + 11n) & MASK; return Number(BigInt.asIntN(32, this.seed >> BigInt(48 - bits))); }
    nextInt(bound) {
        if ((bound & -bound) === bound) return Number((BigInt(bound) * BigInt(this.next(31))) >> 31n);
        for (;;) { const bits = this.next(31), value = bits % bound; if (bits - value + (bound - 1) <= 0x7fffffff) return value; }
    }
}
const floorDiv = (a, b) => Math.floor(a / b);
// the one chunk of a cell of the grid a set's building may stand in (RandomSpreadStructurePlacement.getPotentialStructureChunk)
export function spotOf(seed, site, cellX, cellZ) {
    const random = new LegacyRandom(BigInt(cellX) * 341873128712n + BigInt(cellZ) * 132897987541n + seed + BigInt(site.salt));
    const room = site.spacing - site.separation;
    const roll = () => (site.triangular ? Math.floor((random.nextInt(room) + random.nextInt(room)) / 2) : random.nextInt(room));
    const x = roll(), z = roll();
    return { x: cellX * site.spacing + x, z: cellZ * site.spacing + z, random };
}
// the sets: the four shrines share one, and the biome says which stands there
const SETS = new Map();
for (const [name, site] of Object.entries(LM_SITES)) SETS.set(site.set, [...(SETS.get(site.set) ?? []), name]);
let worldSeed;
function seed() {
    if (worldSeed === undefined) try { worldSeed = BigInt(world.seed); } catch (e) { worldSeed = 0n; }
    return worldSeed;
}

// --- what has been dealt with ----------------------------------------------------------------------------------------
// "lm:<set>:<x>,<z>" -> { n: the building, o: its corner, half: 1 while it goes up } or { no: why not }, per spot (its chunk)
const spotKey = (set, x, z) => `lm:${set}:${x},${z}`;
const known = new Map();   // the same, read once a session; a biome that is not the building's is only kept here
function outcome(set, x, z) {
    const key = spotKey(set, x, z);
    if (!known.has(key)) { try { known.set(key, JSON.parse(world.getDynamicProperty(key) ?? "null")); } catch (e) { known.set(key, null); } }
    return known.get(key);
}
function settle(set, x, z, value, keep = true) {
    known.set(spotKey(set, x, z), value);
    if (keep) try { world.setDynamicProperty(spotKey(set, x, z), JSON.stringify(value)); } catch (e) { warn("saving a spot")(e); }
}

const settled = (value) => !!value && !value.half;

// --- the ground -------------------------------------------------------------------------------------------------------
const PLANTS = /leaves|_log$|_wood$|vine|flower|grass$|fern|bush|mushroom|snow_layer|sapling|bamboo|cactus|sugar_cane|kelp|seagrass|lily|dripleaf|azalea|propagule|tulip|dandelion|poppy|orchid|allium|bluet|daisy|lilac|peony|petals|leaf_litter|pumpkin|melon|cocoa|bee_nest|moss_carpet/;
// the top block of the ground as world generation has it before anything grows: water counts for a building that stands on
// the surface (WORLD_SURFACE_WG), not for one on the sea's floor (OCEAN_FLOOR_WG)
function surface(dim, x, z, water) {
    let b;
    try { b = dim.getTopmostBlock({ x, z }); } catch (e) { return undefined; }
    for (let n = 0; n < 200 && b; n++) {
        if (!b.isAir && (b.isLiquid ? water : !PLANTS.test(b.typeId))) return b.location.y;
        try { b = b.below(); } catch (e) { return undefined; }
    }
    return undefined;
}
// a floor of the Nether with 12 blocks open over it, the nearest to a height rolled in the shrines' range
function caveFloor(dim, x, z, [low, high], random) {
    const aim = low + random.nextInt(high - low + 1);
    let best, open = 0;
    for (let y = high + 12; y >= low; y--) {
        let b;
        try { b = dim.getBlock({ x, y, z }); } catch (e) { return undefined; }
        if (!b) return undefined;
        if (b.isAir) { open++; continue; }
        if (open >= 12 && !b.isLiquid && y <= high && (best === undefined || Math.abs(y - aim) < Math.abs(best - aim))) best = y;
        open = 0;
    }
    return best;
}
// what only a village or a player leaves on the ground a building would cover
const LIVED_IN = ["minecraft:bed", "minecraft:crafting_table", "minecraft:furnace", "minecraft:lit_furnace", "minecraft:chest", "minecraft:barrel",
    "minecraft:wooden_door", "minecraft:enchanting_table", "minecraft:anvil", "cobblemon:pc", "cobblemon:healing_machine", "cobblemon:pasture"];
function livedIn(dim, origin, [sx, sy, sz], margin = 4) {
    const y0 = Math.max(dim.heightRange.min, origin.y - 4), y1 = Math.min(dim.heightRange.max - 1, origin.y + Math.max(sy, 24));
    for (let x = origin.x - margin; x < origin.x + sx + margin; x += 16) for (let z = origin.z - margin; z < origin.z + sz + margin; z += 16) {
        const volume = new BlockVolume({ x, y: y0, z }, { x: Math.min(x + 15, origin.x + sx + margin - 1), y: y1, z: Math.min(z + 15, origin.z + sz + margin - 1) });
        if (dim.containsBlock(volume, { includeTypes: LIVED_IN }, true)) return true;
    }
    return false;
}

// --- holding chunks ----------------------------------------------------------------------------------------------------
const AREA = "legendarymonuments";
async function hold(name, dim, x0, z0, x1, z1) {
    const areas = world.tickingAreaManager, id = `${AREA}:${name}`, options = { dimension: dim, from: { x: x0, y: 64, z: z0 }, to: { x: x1, y: 64, z: z1 } };
    if (areas.hasTickingArea(id)) areas.removeTickingArea(id);
    if (!areas.hasCapacity(options)) throw new Error("no ticking area is free");
    await Promise.race([areas.createTickingArea(id, options), wait(600)]);
    for (let n = 0; n < 60; n++) {
        let all = true;
        for (let x = x0; x <= x1 + 15 && all; x += 16) for (let z = z0; z <= z1 + 15 && all; z += 16)
            all = dim.isChunkLoaded({ x: Math.min(x, x1), y: 64, z: Math.min(z, z1) });
        if (all) return;
        await wait(10);
    }
    throw new Error("its chunks did not load");
}
// a building's chunks, and those about it the ground is fitted in (fitGround's skirt)
function holdSite(dim, { x, z }, { size: [sx, , sz], fit }) { const m = fit ? FIT_SKIRT : 0; return hold("build", dim, x - m, z - m, x + sx - 1 + m, z + sz - 1 + m); }
function release(name) { try { world.tickingAreaManager.removeTickingArea(`${AREA}:${name}`); } catch (e) { } }
// areas a session that ended in the middle of a building left
export function releaseAll() {
    try { for (const area of world.tickingAreaManager.getAllTickingAreas()) if (area.identifier.startsWith(`${AREA}:`)) world.tickingAreaManager.removeTickingArea(area); } catch (e) { }
}

// --- building --------------------------------------------------------------------------------------------------------
const TURNS = ["None", "Rotate90", "Rotate180", "Rotate270"];
const at = (o, x, y, z) => ({ x: o.x + x, y: o.y + y, z: o.z + z });
const CHEST_TURN = { north: 180, south: 0, east: 270, west: 90 };

export function bookStack({ title, author, pages }) {
    const stack = new ItemStack("minecraft:writable_book", 1), book = stack.getComponent("minecraft:book");
    book.setContents(pages.map((p) => p.slice(0, 256)));
    book.signBook(title.slice(0, 16), author.slice(0, 16));
    return stack;
}
function stackOf(id, count) { try { return new ItemStack(id, count); } catch (e) { warn(id)(e); return undefined; } }

async function placeTiles(dim, origin, tiles) {
    for (const [id, dx, dz, probe] of tiles) {
        const landed = () => !probe || dim.getBlock(at(origin, probe[0], probe[1], probe[2]))?.typeId === probe[3];
        for (let n = 0; n < 5; n++) {
            world.structureManager.place(id, dim, { x: origin.x + dx, y: origin.y, z: origin.z + dz }, { includeEntities: false });
            await wait(4);
            if (landed()) break;
            if (n === 4) throw new Error(`${id} did not land`);
        }
    }
}
async function fillChest(dim, origin, [x, y, z, block, facing, holds]) {
    const spot = at(origin, x + 0.5, y, z + 0.5), chest = dim.spawnEntity(`${block}_entity`, spot);
    try { chest.setRotation({ x: 0, y: CHEST_TURN[facing] ?? 0 }); } catch (e) { }
    const inv = chest.getComponent("minecraft:inventory")?.container;
    if (typeof holds === "string") {
        const manager = world.getLootTableManager(), table = manager.getLootTable(holds.replace(/^loot_tables\//, "").replace(/\.json$/, ""));
        const free = Array.from({ length: inv.size }, (_, i) => i);
        for (const stack of (table && manager.generateLootFromTable(table)) ?? []) { if (!free.length) break; inv.setItem(free.splice(Math.floor(Math.random() * free.length), 1)[0], stack); }
    } else for (const [slot, id, count] of holds) { const stack = stackOf(id, count); if (stack && slot < inv.size) inv.setItem(slot, stack); }
    chest.nameTag = (await ask("item.name", { item: block }).catch(() => undefined)) ?? "Gilded Chest";
}
async function fillCase(dim, origin, [x, y, z, item, book]) {
    const spot = at(origin, x, y, z);
    await ask("display_case.set", { dimension: dim.id, location: spot, item });
    if (!book) return;
    const holder = dim.getEntities({ type: "cobblemon:display_case_item", location: { x: spot.x + 0.5, y: spot.y + 0.5, z: spot.z + 0.5 }, maxDistance: 1 })[0];
    holder?.getComponent("minecraft:inventory")?.container?.setItem(0, bookStack(book));
}
async function furnish(dim, origin, site) {
    // what an attempt a closed world cut short had set already
    const [sx, sy, sz] = site.size, middle = at(origin, sx / 2, sy / 2, sz / 2);
    for (const chest of dim.getEntities({ families: ["gilded_chest"], location: middle, maxDistance: Math.hypot(sx, sy, sz) / 2 })) if (site.chests?.length) chest.remove();
    for (const chest of site.chests ?? []) await fillChest(dim, origin, chest).catch(warn("chest"));
    for (const one of site.cases ?? []) await fillCase(dim, origin, one).catch(warn("display case"));
    for (const [x, y, z, items] of site.fills ?? []) {
        const inv = dim.getBlock(at(origin, x, y, z))?.getComponent("minecraft:inventory")?.container;
        for (const [slot, id, count] of items) { const stack = inv && slot < inv.size && stackOf(id, count); if (stack) try { inv.setItem(slot, stack); } catch (e) { warn(id)(e); } }
    }
    for (const [x, y, z, what] of site.mobs ?? []) {
        const spot = at(origin, x + 0.5, y, z + 0.5);
        try { if (what.includes(":")) dim.spawnEntity(what, spot); else await ask("pokemon.spawn", { dimension: dim.id, location: spot, properties: what }); } catch (e) { warn(what)(e); }
    }
}

// The Frost Carrot's garden: a path or, one time in six, a trap at each of its jigsaws, turned so that its own jigsaw meets
// that one from the next block on (JigsawPlacement); one that would run into another is left out
const SIDES = ["north", "east", "south", "west"], STEP = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
export function pathAt(joint, piece) {
    const [jx, jy, jz, side] = joint, turn = (SIDES.indexOf(side) + 2 - SIDES.indexOf(piece.to) + 4) % 4, [sx, sy, sz] = piece.size;
    let [x, y, z] = piece.at, w = sx, d = sz;
    for (let n = 0; n < turn; n++) { [x, z] = [d - 1 - z, x]; [w, d] = [d, w]; }
    const corner = [jx + STEP[side][0] - x, jy - y, jz + STEP[side][1] - z];
    return { id: piece.id, turn, corner, box: [corner[0], corner[1], corner[2], corner[0] + w - 1, corner[1] + sy - 1, corner[2] + d - 1] };
}
const meet = (a, b) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];
function placePaths(dim, origin, site, random) {
    const boxes = [[0, 0, 0, site.size[0] - 1, site.size[1] - 1, site.size[2] - 1]], total = site.paths.reduce((n, p) => n + p.weight, 0);
    for (const joint of site.joints) {
        let roll = random.nextInt(total);
        const first = site.paths.find((p) => (roll -= p.weight) < 0);
        for (const piece of [first, ...site.paths.filter((p) => p !== first)]) {
            const path = pathAt(joint, piece);
            if (boxes.some((b) => meet(b, path.box))) continue;
            world.structureManager.place(path.id, dim, at(origin, ...path.corner), { includeEntities: false, rotation: TURNS[path.turn] });
            boxes.push(path.box);
            break;
        }
    }
}

// a building at its corner, whatever is there; its chunks held already
async function raise(name, dim, origin, random) {
    const site = LM_SITES[name], [sx, sy, sz] = site.size;
    await placeTiles(dim, origin, site.tiles);
    if (site.paths) placePaths(dim, origin, site, random);
    await furnish(dim, origin, site);
    if (site.fit) {
        const box = { x0: origin.x, x1: origin.x + sx - 1, z0: origin.z, z1: origin.z + sz - 1 };
        await work(fitGround(dim, box, origin.y, origin.y + 1, origin.y + sy - 1)).catch(warn(`the ground about ${name}`));
    }
    onBuilt({ name, dim, origin, site });
}

// a height the building's top stays inside the world at: Java's Nether goes on over its roof to 256, Bedrock's ends at 128,
// where a Heatran Cave with its corner at 26 is a block too tall and none of it is placed
export const below = (dim, y, [, sy]) => Math.min(y, dim.heightRange.max - sy);

const SHIFTS = [[0, 0], [4, 0], [0, 4], [-4, 0], [0, -4], [6, 6], [-6, -6]];
let busy = false;
const later = new Map();   // spot -> the tick it is looked at again
// one spot: which of its set's buildings its biome has, how high it goes, and the building. Answers its outcome, or none
// when it has to be looked at again
async function deal(set, names, dim, spot) {
    const { x: cx, z: cz } = spot, first = LM_SITES[names[0]], end = (value, keep) => { settle(set, cx, cz, value, keep); return value; };
    const half = outcome(set, cx, cz);
    try {
        // one a closed world left half built, begun again where it stands
        if (half?.half) {
            const [x, y, z] = half.o, origin = { x, y: below(dim, y, LM_SITES[half.n].size), z };
            await holdSite(dim, origin, LM_SITES[half.n]);
            await raise(half.n, dim, origin, spot.random);
            return end({ n: half.n, o: [origin.x, origin.y, origin.z] });
        }
        const mid = { x: cx * 16 + (first.size[0] >> 1), z: cz * 16 + (first.size[2] >> 1) };
        await hold("look", dim, mid.x, mid.z, mid.x, mid.z);
        const nether = first.dimension === "minecraft:nether", top = nether ? 64 : surface(dim, mid.x, mid.z, first.where !== "floor") ?? 64;
        const biome = dim.getBiome({ ...mid, y: top }).id, name = names.find((n) => LM_SITES[n].biomes.includes(biome));
        if (!name) return end({ no: "biome" }, false);
        const site = LM_SITES[name], [sx, , sz] = site.size, [low, high] = site.y;
        // where Java has it, or, with a village, a player's home or no floor there, a few chunks to a side
        for (const [dx, dz] of SHIFTS) {
            const x = (cx + dx) * 16, z = (cz + dz) * 16, centre = { x: x + (sx >> 1), z: z + (sz >> 1) };
            await holdSite(dim, { x, z }, site);
            const y = site.where === "at" ? below(dim, low + spot.random.nextInt(high - low + 1), site.size) : site.where === "cave" ? caveFloor(dim, centre.x, centre.z, site.y, spot.random)
                : surface(dim, centre.x, centre.z, site.where === "surface");
            if (y === undefined) continue;
            const origin = { x, y: site.where === "at" || site.where === "cave" ? y : y + 1 + low, z };
            if (livedIn(dim, origin, site.size)) continue;
            const inside = (p) => p.dimension.id === dim.id && p.location.x >= x - 1 && p.location.x <= x + sx + 1 && p.location.z >= z - 1 && p.location.z <= z + sz + 1;
            if (world.getAllPlayers().some(inside)) return undefined;   // not over a player's head: when they have moved on
            const o = [origin.x, origin.y, origin.z];
            end({ n: name, o, half: 1 });
            await raise(name, dim, origin, spot.random);
            return end({ n: name, o });
        }
        return end({ no: "no room" });
    } finally { release("look"); release("build"); }
}

const REACH = 11;   // chunks from a player a spot is dealt with at
export async function lookAround() {
    if (busy) return;
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        const dim = player.dimension, px = floorDiv(player.location.x, 16), pz = floorDiv(player.location.z, 16);
        for (const [set, names] of SETS) {
            const site = LM_SITES[names[0]];
            if (site.dimension !== dim.id) continue;
            for (let cellX = floorDiv(px - REACH, site.spacing); cellX <= floorDiv(px + REACH, site.spacing); cellX++) for (let cellZ = floorDiv(pz - REACH, site.spacing); cellZ <= floorDiv(pz + REACH, site.spacing); cellZ++) {
                const spot = spotOf(seed(), site, cellX, cellZ), key = spotKey(set, spot.x, spot.z);
                if (Math.max(Math.abs(spot.x - px), Math.abs(spot.z - pz)) > REACH || settled(outcome(set, spot.x, spot.z)) || (later.get(key) ?? 0) > now) continue;
                busy = true;
                try { if (!settled(await deal(set, names, dim, spot))) later.set(key, system.currentTick + 200); }
                catch (e) { warn(`${names.join("/")} at chunk ${spot.x}, ${spot.z}`)(e); later.set(key, system.currentTick + 1200); }
                finally { busy = false; }
                return;
            }
        }
    }
}

const LOOKS = 8;
// the nearest spot of a building from a place: one that stands, or one whose biome is its own (its chunk is loaded to
// see), out to so many cells; { x, z, built } or none
let looking = Promise.resolve();   // one search at a time: they share the look areas
// (cells of the grid each way: four, or as many as reach 480 chunks where they are small)
export function locate(name, from, cells = Math.max(4, Math.ceil(480 / LM_SITES[name].spacing))) { return (looking = looking.catch(() => { }).then(() => search(name, from, cells))); }
async function search(name, from, cells) {
    const site = LM_SITES[name], dim = world.getDimension(site.dimension), px = floorDiv(from.x, 16), pz = floorDiv(from.z, 16);
    const mineX = floorDiv(px, site.spacing), mineZ = floorDiv(pz, site.spacing), spots = [];
    for (let cellX = mineX - cells; cellX <= mineX + cells; cellX++) for (let cellZ = mineZ - cells; cellZ <= mineZ + cells; cellZ++) {
        const spot = spotOf(seed(), site, cellX, cellZ);
        spots.push({ ...spot, far: Math.hypot(spot.x - px, spot.z - pz) });
    }
    spots.sort((a, b) => a.far - b.far);
    // eight spots looked at together, the nearest of them that will do taken
    for (let n = 0; n < spots.length; n += LOOKS) {
        const looks = await Promise.all(spots.slice(n, n + LOOKS).map(async (spot, i) => {
            const done = outcome(site.set, spot.x, spot.z), here = { x: spot.x * 16 + (site.size[0] >> 1), z: spot.z * 16 + (site.size[2] >> 1) };
            if (done) return done.n === name && !done.half ? { ...here, y: done.o[1], built: true } : undefined;
            try {
                await hold(`look${i}`, dim, here.x, here.z, here.x, here.z);
                const y = site.dimension === "minecraft:nether" ? 64 : surface(dim, here.x, here.z, site.where !== "floor") ?? 64;
                return site.biomes.includes(dim.getBiome({ ...here, y }).id) ? { ...here, built: false, spot } : undefined;
            } catch (e) { warn(`looking for ${name}`)(e); return undefined; }
            finally { release(`look${i}`); }
        }));
        const found = looks.find((l) => l);
        if (found) return found;
    }
    return undefined;
}

// testing: the nearest spot of a building dealt with as if a player came by
export async function raiseNearest(name, from) {
    const found = await locate(name, from), site = LM_SITES[name];
    if (!found?.spot) return found;
    while (busy) await wait(5);
    busy = true;
    try { return await deal(site.set, SETS.get(site.set), world.getDimension(site.dimension), found.spot); } finally { busy = false; }
}

// testing, and an operator's /place: the building with its corner here
export async function placeHere(name, dim, origin) {
    const site = LM_SITES[name];
    if (!site) throw new Error(`no building ${name}: ${Object.keys(LM_SITES).join(", ")}`);
    while (busy) await wait(5);
    busy = true;
    try {
        await holdSite(dim, origin, site);
        await raise(name, dim, origin, new LegacyRandom(BigInt(system.currentTick)));
    } finally { release("build"); busy = false; }
}
