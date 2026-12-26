// Legendary Monuments' buildings in the world. Java places them as jigsaw structures over a grid of the world's seed
// (RandomSpreadStructurePlacement); Bedrock's own jigsaws cannot be read from a script, cannot be fitted to the ground and
// never reach an area that is generated already. So this works out the same spots from the same seed (LegacyRandom,
// setLargeFeatureWithSalt), and when a player comes near one, holds its chunks with a ticking area, checks its biome,
// places its tiles (port.py cuts a building into structures of at most 64 blocks a side), fits the ground about it and
// sets what a structure cannot carry: its gilded chests, display cases, barrels, books and Pokemon. A spot is dealt with
// once; an old world gets the buildings its players have not walled in, as they come by.
//
// The bigger ones Java joins from pieces come joined already (port.py's LM_JOINED); one Java joins anew at each spot (a
// cave, a crypt) has a few layouts to pick from.
import { world, system, BlockPermutation, BlockVolume, ItemStack } from "@minecraft/server";
import { LM_SITES, LM_PIECES } from "./monuments_data.js";
import { fitGround, CROWN, FIT_SKIRT } from "./ground_fit.js";

let ask = () => Promise.reject(new Error("not connected"));
// Java runs two of the names together: kyuremcave, dragonspiraltower
export const buildingName = (name) => name.replace(/([a-z])(cave|tower)$/, "$1_$2").split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
export function setAsk(fn) { ask = fn; }
// told of each building once it stands, and at the start of a session of those that do: ({ name, dim, origin, site })
let onBuilt = () => { };
export function whenBuilt(fn) { onBuilt = fn; }

// awaited before a building goes up, with the box it takes: the Distortion World's islands lie there first
let beforeBuild = async () => { };
export function whenBuilding(fn) { beforeBuild = fn; }
// sets one of the Dojo's trainers: (dimension, place, who, which way it faces)
let onTrainer = () => { };
export function whenTrainer(fn) { onTrainer = fn; }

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
// a number in [0, 1) of a place's own, the same each time: the world's seed, two coordinates and which of them it is
export function hashOf(x, z, n) {
    let h = Number(BigInt.asIntN(32, seed() ^ (seed() >> 32n)));
    for (const k of [x, z, n]) { h = Math.imul(h ^ k, 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h, 0x85EBCA77); h ^= h >>> 13; }
    return (h >>> 0) / 4294967296;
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
// "lm:<set>:<x>,<z>" -> { n: the building, o: its corner, l: its layout, half: 1 while it goes up } or { no: why not }, per
// spot (its chunk)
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
// every building that stands, "lm:at:<dimension>:<x>,<y>,<z>" (its corner) -> [its name, its layout]
const STANDING = "lm:at:";
function stands(name, dim, o, layout) { try { world.setDynamicProperty(`${STANDING}${dim.id}:${o.x},${o.y},${o.z}`, JSON.stringify([name, layout])); } catch (e) { warn("saving a building")(e); } }
export function recall() {
    for (const key of world.getDynamicPropertyIds()) {
        const [, id, x, y, z] = /^lm:at:(\w+:\w+):(-?\d+),(-?\d+),(-?\d+)$/.exec(key) ?? [];
        if (!id) continue;
        try { const [name, layout] = JSON.parse(world.getDynamicProperty(key)); if (LM_SITES[name]) onBuilt({ name, dim: world.getDimension(id), origin: { x: +x, y: +y, z: +z }, site: layoutOf(name, layout) }); } catch (e) { warn(key)(e); }
    }
}
// a building's own data with one of its layouts' (the first is the data's own)
export const layoutOf = (name, n = 0) => (n ? { ...LM_SITES[name], ...LM_SITES[name].layouts[n - 1] } : LM_SITES[name]);
const layoutsOf = (name) => 1 + (LM_SITES[name].layouts?.length ?? 0);
// whether a building stands in a biome: "*" is any, "!" none of these
export const livesIn = ({ biomes }, biome) => !biomes.includes(`!${biome}`) && (biomes.includes("*") || biomes.includes(biome));
// where the ground is measured (its middle, or its entrance's), from its corner
export const middleOf = (site) => site.mid ?? [site.size[0] >> 1, site.size[2] >> 1];
// from its corner to where Java puts its first piece
const startOf = (site) => site.start ?? [0, 0];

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
// a building that asks for ground to stand on ([how high in its middle, how high eight blocks about it]): the End's, between
// whose islands is nothing, and which has nothing within a thousand blocks of its middle but the dragon's island
const FAR = 1000;
function firm(dim, x, z, [middle, about]) {
    if (dim.id === "minecraft:the_end" && Math.hypot(x, z) < FAR) return undefined;
    const y = surface(dim, x, z, true);
    if (y === undefined || y + 1 < middle) return undefined;
    for (let dx = -8; about && dx <= 8; dx += 4) for (let dz = -8; dz <= 8; dz += 4) if ((surface(dim, x + dx, z + dz, true) ?? -999) + 1 < about) return undefined;
    return y;
}
// what only a village or a player leaves on the ground a building would cover
const LIVED_IN = ["minecraft:bed", "minecraft:crafting_table", "minecraft:furnace", "minecraft:lit_furnace", "minecraft:chest", "minecraft:barrel",
    "minecraft:wooden_door", "minecraft:enchanting_table", "minecraft:anvil", "cobblemon:pc", "cobblemon:healing_machine", "cobblemon:pasture"];
function livedIn(dim, origin, [sx, sy, sz], margin = 4) {
    const y0 = Math.max(dim.heightRange.min, origin.y - 4), y1 = Math.min(dim.heightRange.max - 1, origin.y + Math.max(sy, 24));
    const last = { x: origin.x + sx - 1 + margin, z: origin.z + sz - 1 + margin };
    for (let x = origin.x - margin; x <= last.x; x += 16) for (let z = origin.z - margin; z <= last.z; z += 16) {
        const volume = new BlockVolume({ x, y: y0, z }, { x: Math.min(x + 15, last.x), y: y1, z: Math.min(z + 15, last.z) });
        if (dim.containsBlock(volume, { includeTypes: LIVED_IN }, true)) return true;
    }
    return false;
}

// --- holding chunks ----------------------------------------------------------------------------------------------------
const AREA = "legendarymonuments", held = new Map();   // what it is held for -> its area's { id, box }
// a chunk given up and held again in the same tick never loads, so an area made just after another is let go waits a little
const SETTLE = 5;
let areasMade = 0, letGo = -SETTLE;
export async function hold(name, dim, x0, z0, x1, z1) {
    const areas = world.tickingAreaManager, box = [dim.id, x0, z0, x1, z1].join(), id = `${AREA}:${++areasMade}`, options = { dimension: dim, from: { x: x0, y: 64, z: z0 }, to: { x: x1, y: 64, z: z1 } };
    if (held.get(name)?.box === box) return;
    release(name);
    while (system.currentTick - letGo < SETTLE) await wait(SETTLE);
    if (!areas.hasCapacity(options)) throw new Error("no ticking area is free");
    held.set(name, { id, box });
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
// a building with the ground about it that is fitted, all of it at once
function holdAll(dim, origin, { size: [sx, , sz], fit }) {
    const m = fit ? FIT_SKIRT : 0;
    return hold("build", dim, origin.x - m, origin.z - m, origin.x + sx - 1 + m, origin.z + sz - 1 + m);
}
export function release(name) {
    const { id } = held.get(name) ?? {};
    held.delete(name);
    if (id) try { world.tickingAreaManager.removeTickingArea(id); letGo = system.currentTick; } catch (e) { }
}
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

export async function placeTiles(dim, origin, tiles) {
    for (const [id, dx, dy, dz, , , probe] of tiles) {
        const landed = () => !probe || dim.getBlock(at(origin, probe[0], probe[1], probe[2]))?.typeId === probe[3];
        for (let n = 0; n < 5; n++) {
            world.structureManager.place(id, dim, at(origin, dx, dy, dz), { includeEntities: false });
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
    const { size: [sx, sy, sz], chests = [], cases = [], fills = [], mobs = [], carts = [], npcs = [] } = site;
    // what an attempt a closed world cut short had set already
    if (chests.length) for (const chest of dim.getEntities({ families: ["gilded_chest"], location: origin, volume: { x: sx, y: sy, z: sz } })) chest.remove();
    for (const chest of chests) await fillChest(dim, origin, chest).catch(warn("chest"));
    for (const one of cases) await fillCase(dim, origin, one).catch(warn("display case"));
    for (const [x, y, z, items] of fills) {
        const inv = dim.getBlock(at(origin, x, y, z))?.getComponent("minecraft:inventory")?.container;
        for (const [slot, id, count] of items) { const stack = inv && slot < inv.size && stackOf(id, count); if (stack) try { inv.setItem(slot, stack); } catch (e) { warn(id)(e); } }
    }
    for (const [x, y, z, items] of carts) {
        for (const old of dim.getEntities({ type: "minecraft:chest_minecart", location: at(origin, x, y, z), maxDistance: 3 })) old.remove();
        const inv = dim.spawnEntity("minecraft:chest_minecart", at(origin, x + 0.5, y, z + 0.5)).getComponent("minecraft:inventory")?.container;
        for (const [slot, id, count] of items) { const stack = inv && slot < inv.size && stackOf(id, count); if (stack) inv.setItem(slot, stack); }
    }
    for (const [x, y, z, who, yaw] of npcs) try { onTrainer(dim, at(origin, x + 0.5, y, z + 0.5), who, yaw); } catch (e) { warn(who)(e); }
    for (const [x, y, z, what] of mobs) {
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

// the Tree of Life's roots and glades, which lie on the ground as it is (StructureTemplatePool's TERRAIN_MATCHING): each
// column of a piece from the ground's top block up, the trees in its way gone
function* drape(dim, origin, [id, dx, dz, sx, sy, sz, up = 0]) {
    const piece = world.structureManager.get(id);
    if (!piece) throw new Error(`no structure ${id}`);
    for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) {
        const column = [];
        for (let y = 0; y < sy; y++) { const block = piece.getBlockPermutation({ x, y, z }); if (block && block.type.id !== "minecraft:air") column.push([y, block]); }   // what is over the ground is cleared below
        if (!column.length) continue;
        const wx = origin.x + dx + x, wz = origin.z + dz + z, g = surface(dim, wx, wz, true);
        if (g === undefined) { yield; continue; }
        try {
            const high = Math.min(Math.max(dim.getTopmostBlock({ x: wx, z: wz })?.location.y ?? g, g + CROWN), dim.heightRange.max - 1);
            dim.fillBlocks(new BlockVolume({ x: wx, y: g + 1, z: wz }, { x: wx, y: high, z: wz }), "minecraft:air");
            for (const [y, block] of column) dim.setBlockPermutation({ x: wx, y: g + up + y, z: wz }, block);
        } catch (e) { }
        yield;
    }
}
// its mushrooms and stones, each whole at the ground where its joint stands
function placeLoose(dim, origin, [id, turn, x, z, , , jx, jz, jy]) {
    const g = surface(dim, origin.x + jx, origin.z + jz, true);
    if (g !== undefined) world.structureManager.place(id, dim, { x: origin.x + x, y: g + 1 - jy, z: origin.z + z }, { includeEntities: false, rotation: TURNS[turn] });
}

// The Traditional Village, laid as Java lays it: streets on the ground as it is, column by column, and every house, garden
// and tower level, at the height of the ground where it joins what it stands by. It is far too wide to be held at once, so
// the ground is read first, a part of it at a time (undefined where a player or a village lives), and then it is built so
const CELL = 64, SPREAD = 48;   // the widest piece
function* cellsOf({ size: [sx, , sz] }) { for (let x = 0; x < sx; x += CELL) for (let z = 0; z < sz; z += CELL) yield [x, z]; }
const inCell = (x, z, cx, cz) => x >= cx && x < cx + CELL && z >= cz && z < cz + CELL;
async function survey(dim, { x, z }, site, anywhere = false) {
    const ground = new Map();
    for (const [cx, cz] of cellsOf(site)) {
        await hold("build", dim, x + cx, z + cz, x + cx + CELL - 1, z + cz + CELL - 1);
        const middle = surface(dim, x + cx + CELL / 2, z + cz + CELL / 2, true) ?? 64;
        if (!anywhere && livedIn(dim, { x: x + cx, y: middle - 12, z: z + cz }, [CELL, 40, CELL], 0)) return undefined;
        for (const [, , , ax, az] of site.pieces) if (ax !== undefined && inCell(ax, az, cx, cz)) ground.set(`${ax},${az}`, surface(dim, x + ax, z + az, true));
    }
    return ground;
}
// a level piece's ground under it, where the land falls away
function* footing(dim, { x, y, z }, [sx, , sz]) {
    for (let dx = 0; dx < sx; dx++) for (let dz = 0; dz < sz; dz++) {
        const open = (b) => !b || b.isAir || b.isLiquid || PLANTS.test(b.typeId);
        try {
            if (open(dim.getBlock({ x: x + dx, y, z: z + dz }))) continue;
            for (let n = 1; n <= 16; n++) { const b = dim.getBlock({ x: x + dx, y: y - n, z: z + dz }); if (!open(b)) break; b?.setType("minecraft:dirt"); }
        } catch (e) { }
        yield;
    }
}
async function raiseVillage(dim, origin, site, ground) {
    ground ??= await survey(dim, origin, site, true);
    const { x, z } = origin, pieces = site.pieces.map(([tag, px, pz, ax, az, up]) => ({ px, pz, up, y: ax === undefined ? undefined : (ground.get(`${ax},${az}`) ?? origin.y) + up, piece: LM_PIECES[tag] }));
    for (const lies of [1, 0]) for (const [cx, cz] of cellsOf(site)) {
        const here = pieces.filter((p) => p.piece[2] === lies && inCell(p.px, p.pz, cx, cz));
        if (!here.length) continue;
        await hold("build", dim, x + cx, z + cz, x + cx + CELL + SPREAD - 1, z + cz + CELL + SPREAD - 1);
        for (const { px, pz, y, piece: [id, size, , holds, [ox, oy, oz]] } of here) {
            if (lies) { if (id) await work(drape(dim, origin, [id, px + ox, pz + oz, ...world.structureManager.get(id) ? sizeOf(id) : size, oy])).catch(warn(id)); continue; }
            const corner = { x: x + px, y, z: z + pz };
            if (id) { try { world.structureManager.place(id, dim, at(corner, ox, oy, oz), { includeEntities: false }); } catch (e) { warn(id)(e); } if (size[0] * size[2] > 9) await work(footing(dim, corner, size)); }
            if (Object.keys(holds).length) { await wait(1); await furnish(dim, corner, { size, ...holds }); }
        }
    }
    // the lanterns that hang from the piece over theirs (the bell tower's floors), now that it stands
    for (const { px, pz, y, piece: [, [sx, , sz], , { hangs }] } of pieces) if (hangs) {
        await hold("build", dim, x + px, z + pz, x + px + sx - 1, z + pz + sz - 1);
        for (const [hx, hy, hz, id, states] of hangs) try {
            const spot = dim.getBlock({ x: x + px + hx, y: y + hy, z: z + pz + hz });
            if (spot?.isAir && !spot.above()?.isAir) spot.setPermutation(BlockPermutation.resolve(id, states));
        } catch (e) { warn(id)(e); }
    }
}
const sizeOf = (id) => { const { x, y, z } = world.structureManager.get(id).size; return [x, y, z]; };

// a building at its corner, whatever is there
async function raise(name, dim, origin, layout, random, read) {
    const site = layoutOf(name, layout), { fit } = site, [, sy] = site.size;
    if (site.village) {
        await raiseVillage(dim, origin, site, read);
        stands(name, dim, origin, layout);
        return onBuilt({ name, dim, origin, site });
    }
    await beforeBuild(dim, origin, site);
    await holdAll(dim, origin, site);
    const ground = () => {
        const [x0, z0, x1, z1] = fit.box, box = { x0: origin.x + x0, z0: origin.z + z0, x1: origin.x + x1, z1: origin.z + z1 };
        return work(fitGround(dim, box, origin.y + fit.base, origin.y + fit.floor, origin.y + sy - 1, { first: fit.first, round: fit.round })).catch(warn(`the ground about ${name}`));
    };
    if (fit?.first) await ground();
    for (const piece of site.drapes ?? []) await work(drape(dim, origin, piece));
    await placeTiles(dim, origin, site.tiles);
    for (const piece of site.loose ?? []) placeLoose(dim, origin, piece);
    if (site.paths) placePaths(dim, origin, site, random);
    await furnish(dim, origin, site);
    if (fit && !fit.first) await ground();
    stands(name, dim, origin, layout);
    onBuilt({ name, dim, origin, site });
}

// a height the building's top stays inside the world at: Java's Nether goes on over its roof to 256, Bedrock's ends at 128,
// where a Heatran Cave with its corner at 26 is a block too tall and none of it is placed
export const below = (dim, y, [, sy]) => Math.max(dim.heightRange.min, Math.min(y, dim.heightRange.max - sy));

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
            const [x, y, z] = half.o, origin = { x, y: below(dim, y, layoutOf(half.n, half.l).size), z };
            await raise(half.n, dim, origin, half.l ?? 0, spot.random);
            return end({ n: half.n, o: [origin.x, origin.y, origin.z], l: half.l });
        }
        const mid = measuredAt(first, cx, cz);
        await hold("look", dim, mid.x, mid.z, mid.x, mid.z);
        const nether = first.dimension === "minecraft:nether", top = nether ? 64 : surface(dim, mid.x, mid.z, first.where !== "floor") ?? 64;
        const biome = dim.getBiome({ ...mid, y: top }).id, able = names.filter((n) => livesIn(LM_SITES[n], biome)), name = able.length > 1 ? able[spot.random.nextInt(able.length)] : able[0];
        if (!name) return end({ no: "biome" }, false);
        const layout = layoutsOf(name) > 1 ? spot.random.nextInt(layoutsOf(name)) : 0, site = layoutOf(name, layout), [sx, , sz] = site.size, [low, high] = site.y;
        // where Java has it, or, with a village, a player's home or no floor there, a few chunks to a side
        for (const [dx, dz] of SHIFTS) {
            const [startX, startZ] = startOf(site), x = (cx + dx) * 16 - startX, z = (cz + dz) * 16 - startZ, [mx, mz] = middleOf(site), centre = { x: x + mx, z: z + mz };
            if (site.ground) {
                await hold("look", dim, centre.x - 8, centre.z - 8, centre.x + 8, centre.z + 8);
                if (firm(dim, centre.x, centre.z, site.ground) === undefined) continue;
            }
            let read;
            if (site.village) { if (!(read = await survey(dim, { x, z }, site))) continue; await hold("look", dim, centre.x, centre.z, centre.x, centre.z); }
            else await holdAll(dim, { x, z }, site);
            const y = site.where === "at" ? below(dim, low + spot.random.nextInt(high - low + 1), site.size) : site.where === "cave" ? caveFloor(dim, centre.x, centre.z, site.y, spot.random)
                : surface(dim, centre.x, centre.z, site.where === "surface");
            if (y === undefined) continue;
            const origin = { x, y: site.where === "at" || site.where === "cave" ? y : y + 1 + low, z };
            if (!site.village && livedIn(dim, origin, site.size)) continue;
            const inside = (p) => p.dimension.id === dim.id && p.location.x >= x - 1 && p.location.x <= x + sx + 1 && p.location.z >= z - 1 && p.location.z <= z + sz + 1;
            if (world.getAllPlayers().some(inside)) return undefined;   // not over a player's head: when they have moved on
            const o = [origin.x, origin.y, origin.z];
            end({ n: name, o, l: layout || undefined, half: 1 });
            await raise(name, dim, origin, layout, spot.random, read);
            return end({ n: name, o, l: layout || undefined });
        }
        return end({ no: "no room" });
    } finally { release("look"); release("build"); }
}

// where a spot's ground and biome are read, before anything of it is known but its set's first building
function measuredAt(site, cx, cz) { const [mx, mz] = middleOf(site), [x, z] = startOf(site); return { x: cx * 16 + mx - x, z: cz * 16 + mz - z }; }

const REACH = 11;   // chunks from a player a spot is dealt with at, and half a wide building's width more
const reachFor = (site) => REACH + Math.max(0, Math.ceil((Math.max(site.size[0], site.size[2]) - 64) / 32));
export async function lookAround() {
    if (busy) return;
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        const dim = player.dimension, px = floorDiv(player.location.x, 16), pz = floorDiv(player.location.z, 16);
        for (const [set, names] of SETS) {
            const site = LM_SITES[names[0]], reach = reachFor(site);
            if (site.dimension !== dim.id) continue;
            for (let cellX = floorDiv(px - reach, site.spacing); cellX <= floorDiv(px + reach, site.spacing); cellX++) for (let cellZ = floorDiv(pz - reach, site.spacing); cellZ <= floorDiv(pz + reach, site.spacing); cellZ++) {
                const spot = spotOf(seed(), site, cellX, cellZ), key = spotKey(set, spot.x, spot.z);
                if (Math.max(Math.abs(spot.x - px), Math.abs(spot.z - pz)) > reach || settled(outcome(set, spot.x, spot.z)) || (later.get(key) ?? 0) > now) continue;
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
            const done = outcome(site.set, spot.x, spot.z), here = measuredAt(site, spot.x, spot.z);
            if (done) return done.n === name && !done.half ? { ...here, y: done.o[1], built: true } : undefined;
            try {
                if (site.ground) {
                    for (const [dx, dz] of SHIFTS) {
                        const x = here.x + dx * 16, z = here.z + dz * 16;
                        if (Math.hypot(x, z) < FAR) continue;
                        await hold(`look${i}`, dim, x - 8, z - 8, x + 8, z + 8);
                        if (firm(dim, x, z, site.ground) !== undefined) return { x, z, built: false, spot };
                    }
                    return undefined;
                }
                await hold(`look${i}`, dim, here.x, here.z, here.x, here.z);
                const y = site.dimension === "minecraft:nether" ? 64 : surface(dim, here.x, here.z, site.where !== "floor") ?? 64;
                return livesIn(site, dim.getBiome({ ...here, y }).id) ? { ...here, built: false, spot } : undefined;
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
export async function placeHere(name, dim, origin, layout = 0) {
    if (!LM_SITES[name]) throw new Error(`no building ${name}: ${Object.keys(LM_SITES).join(", ")}`);
    while (busy) await wait(5);
    busy = true;
    try {
        await raise(name, dim, origin, layout, new LegacyRandom(BigInt(system.currentTick)));
    } finally { release("build"); busy = false; }
}
