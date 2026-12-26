// Legendary Monuments' own two dimensions. The Distortion World: its islands, which Java's chunk generator makes and
// Bedrock's void dimensions have no features for, laid as a player's chunks load; the portals and the item that lead there
// and back; its low gravity and its fall without an end. The Hall of Origin: the Azure Flute that leads there, and Arceus.
import { world, system, ItemStack } from "@minecraft/server";
import { LM_HALL, LM_ISLES } from "./monuments_data.js";
import { hold, release, placeTiles, hashOf } from "./sites.js";
import { summon, absent, drift } from "./monuments.js";
import { tr, join } from "./text.js";

const NS = "legendarymonuments";
export const DISTORTION = `${NS}:distortion_world`, HALL = `${NS}:hall_of_origin_world`;
const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
const bag = (player) => player.getComponent("minecraft:inventory")?.container;
const playersIn = (id) => world.getAllPlayers().filter((p) => { try { return p.dimension.id === id; } catch (e) { return false; } });

// --- the Distortion World's islands ------------------------------------------------------------------------------------------
// a chunk's own numbers, the same each time it is asked: [structure, x, y, z, turn] of each island that is laid with it. The
// small ones stand about a spot in the chunk, whole; of a large one, one to a square of sixteen chunks, only the chunk's slice
const TURNS = ["None", "Rotate90", "Rotate180", "Rotate270"], SQUARE = 16, floorDiv = (a, b) => Math.floor(a / b);
export function isles(cx, cz, roll = hashOf) {
    const out = [], next = ((n) => () => roll(cx, cz, ++n))(0);
    const about = ([id, sx, sy, sz], y) => {
        const turn = Math.floor(next() * 4), [w, d] = turn % 2 ? [sz, sx] : [sx, sz];
        out.push([id, cx * 16 + Math.floor(next() * 16) - (w >> 1), y, cz * 16 + Math.floor(next() * 16) - (d >> 1), turn, w, sy, d]);
    };
    const one = (list) => list[Math.floor(next() * list.length)];
    for (let n = 1 + (next() < 0.26); n > 0; n--) about(one(LM_ISLES.islets), Math.floor(next() * 9) * 40 - 26);
    if (next() < 0.3) about(one(LM_ISLES.islands), 30 + Math.floor(next() * 151));
    const a = floorDiv(cx, SQUARE), b = floorDiv(cz, SQUARE), its = (n) => roll(a, b, 1000 + n);
    const x = cx - a * SQUARE - 6 - Math.floor(its(3) * 5), z = cz - b * SQUARE - 6 - Math.floor(its(5) * 5), share = its(1);
    for (const { low, high, since, until, parts } of LM_ISLES.large) if (share >= since && share < until) {
        const y = low + Math.floor(its(7) * (high - low + 1));
        for (const [px, pz, up, id, tall] of parts) if (px === x && pz === z) out.push([id, cx * 16, y + up, cz * 16, 0, 16, tall, 16]);
    }
    return out;
}
// which chunks have theirs, a bit each: "lm:isles:<x>,<z>" of a square of sixteen chunks -> 64 hexadecimal digits
const laid = new Map();
function squareOf(cx, cz) {
    const key = `lm:isles:${floorDiv(cx, SQUARE)},${floorDiv(cz, SQUARE)}`;
    if (!laid.has(key)) { let had = ""; try { had = String(world.getDynamicProperty(key) ?? ""); } catch (e) { } laid.set(key, Array.from({ length: 64 }, (_, i) => parseInt(had[i] ?? "0", 16) || 0)); }
    return [key, laid.get(key), (cx - floorDiv(cx, SQUARE) * SQUARE) * SQUARE + cz - floorDiv(cz, SQUARE) * SQUARE];
}
const isLaid = (cx, cz) => { const [, bits, n] = squareOf(cx, cz); return !!(bits[n >> 2] & (1 << (n & 3))); };
function lay(dim, cx, cz) {
    const { min, max } = dim.heightRange;
    for (const [id, x, y, z, turn, , tall] of isles(cx, cz))
        try { world.structureManager.place(id, dim, { x, y: Math.max(min, Math.min(y, max - tall)), z }, { includeEntities: false, rotation: TURNS[turn] }); } catch (e) { warn(id)(e); }
    const [key, bits, n] = squareOf(cx, cz);
    bits[n >> 2] |= 1 << (n & 3);
    try { world.setDynamicProperty(key, bits.map((b) => b.toString(16)).join("")); } catch (e) { warn("saving islands")(e); }
}
// chunks about a player, the nearest first; one is laid once every chunk its islands reach into is loaded
const VIEW = 12, SPAN = 2, PART = 8;
const RINGS = [];
for (let x = -VIEW; x <= VIEW; x++) for (let z = -VIEW; z <= VIEW; z++) if (Math.hypot(x, z) <= VIEW) RINGS.push([x, z]);
RINGS.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
export function layIsles() {
    const players = playersIn(DISTORTION);
    if (!players.length) return;
    const dim = world.getDimension(DISTORTION), end = Date.now() + 10, loaded = new Map();
    const there = (x, z) => { const k = `${x},${z}`; if (!loaded.has(k)) loaded.set(k, dim.isChunkLoaded({ x: x * 16, y: 64, z: z * 16 })); return loaded.get(k); };
    const ready = (cx, cz) => { for (let x = -SPAN; x <= SPAN; x++) for (let z = -SPAN; z <= SPAN; z++) if (!there(cx + x, cz + z)) return false; return true; };
    for (const player of players) {
        const px = floorDiv(player.location.x, 16), pz = floorDiv(player.location.z, 16);
        for (const [x, z] of RINGS) {
            if (isLaid(px + x, pz + z) || !ready(px + x, pz + z)) continue;
            lay(dim, px + x, pz + z);
            if (Date.now() > end) return;
        }
    }
}
// every island that reaches into a box laid now: before a building goes up there, or a player arrives
export async function layFor(name, dim, x0, z0, x1, z1) {
    const [a, b, c, d] = [floorDiv(x0, 16) - SPAN, floorDiv(z0, 16) - SPAN, floorDiv(x1, 16) + SPAN, floorDiv(z1, 16) + SPAN];
    try {
        // a part at a time: a script holds no more than about 255 chunks
        for (let px = a; px <= c; px += PART) for (let pz = b; pz <= d; pz += PART) {
            const ex = Math.min(px + PART - 1, c), ez = Math.min(pz + PART - 1, d), left = [];
            for (let x = px; x <= ex; x++) for (let z = pz; z <= ez; z++) if (!isLaid(x, z)) left.push([x, z]);
            if (!left.length) continue;
            await hold(name, dim, (px - SPAN) * 16, (pz - SPAN) * 16, (ex + SPAN) * 16, (ez + SPAN) * 16);
            for (const [x, z] of left) if (!isLaid(x, z)) lay(dim, x, z);
            await system.waitTicks(4);
        }
    } finally { release(name); }
}

// --- there and back ------------------------------------------------------------------------------------------------------------
const leaving = new Set();   // players on their way
export async function enterDistortion(player) {
    if (leaving.has(player.id)) return;
    leaving.add(player.id);
    try {
        const dim = world.getDimension(DISTORTION), { min, max } = dim.heightRange, x = Math.floor(player.location.x), z = Math.floor(player.location.z);
        await layFor(`in:${player.id}`, dim, x, z, x, z);
        await hold(`in:${player.id}`, dim, x, z, x, z);
        // where they stood, or as far over it as the island there goes
        let y = Math.max(min + 50, Math.min(Math.floor(player.location.y), max - 4));
        const open = (h) => { const b = dim.getBlock({ x, y: h, z }); return !b || b.isAir; };
        while (y < max - 4 && !(open(y) && open(y + 1))) y++;
        easy(player);
        player.teleport({ x: x + 0.5, y, z: z + 0.5 }, { dimension: dim });
    } finally { release(`in:${player.id}`); leaving.delete(player.id); }
}
// their bed, or the world's spawn
export function goHome(player) {
    const over = world.getDimension("overworld"), own = player.getSpawnPoint();
    let to = own?.dimension?.id === "minecraft:overworld" ? own : world.getDefaultSpawnLocation();
    if (to.y > over.heightRange.max || to.y < over.heightRange.min) to = { ...to, y: over.heightRange.max - 1 };   // Bedrock's "wherever the ground is"
    const falls = to.y >= over.heightRange.max - 1;
    player.addEffect("slow_falling", falls ? 1200 : 60, { showParticles: false });
    player.teleport({ x: Math.floor(to.x) + 0.5, y: to.y, z: Math.floor(to.z) + 0.5 }, { dimension: over });
    if (falls) system.runTimeout(() => {
        const ground = over.getTopmostBlock({ x: Math.floor(to.x), z: Math.floor(to.z) });
        if (ground) player.teleport({ x: Math.floor(to.x) + 0.5, y: ground.location.y + 1, z: Math.floor(to.z) + 0.5 }, { dimension: over });
        player.removeEffect("slow_falling");
    }, 20);
}
export function usePortalItem(player) { return player.dimension.id === DISTORTION ? goHome(player) : enterDistortion(player); }
// a third of the gravity (EntityMixin), and no harm in a fall
const easy = (player) => { player.addEffect("slow_falling", 100, { showParticles: false }); player.addEffect("jump_boost", 100, { amplifier: 1, showParticles: false }); };
const LOOP = -20, TOP = 300;

// --- the portals ---------------------------------------------------------------------------------------------------------------
// where the buildings have them; one whose entity is gone (or that an earlier version of this pack left out) is set again
const PORTAL = `${NS}:distortion_portal`, portals = new Map();
export function addPortals(dim, origin, spots) { for (const [x, y, z] of spots) { const at = { x: origin.x + x + 0.5, y: origin.y + y, z: origin.z + z + 0.5 }; portals.set(`${dim.id}:${at.x},${at.y},${at.z}`, { id: dim.id, at }); } }
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export function keepPortals() {
    for (const { id, at } of portals.values()) {
        if (!playersIn(id).some((p) => far(p.location, at) < 40)) continue;
        const dim = world.getDimension(id);
        try { if (dim.isChunkLoaded(at) && !dim.getEntities({ type: PORTAL, location: at, maxDistance: 2 }).length) dim.spawnEntity(PORTAL, at); } catch (e) { warn("a portal")(e); }
    }
}
export function throughPortals() {
    for (const player of world.getAllPlayers()) {
        const l = player.location, dim = player.dimension;
        for (const portal of dim.getEntities({ type: PORTAL, location: l, maxDistance: 24 })) {
            const p = portal.location;
            for (let n = 0; n < 3; n++) try { dim.spawnParticle("minecraft:blue_flame_particle", { x: p.x + (Math.random() - 0.5) * 3, y: p.y + Math.random() * 0.5, z: p.z + (Math.random() - 0.5) * 3 }, drift()); } catch (e) { }
            if (leaving.has(player.id) || Math.abs(l.x - p.x) > 1.8 || Math.abs(l.z - p.z) > 1.8 || l.y > p.y + 1.5 || l.y < p.y - 3.3) continue;
            Promise.resolve(usePortalItem(player)).catch(warn("a portal"));
            break;
        }
    }
}

// --- the Hall of Origin --------------------------------------------------------------------------------------------------------
const AT = { x: 1, y: 75, z: 1 }, ARRIVE = { x: 13.5, y: 76, z: 74.5 }, FLUTE = `${NS}:azure_flute`, WAIT = 60, COOL = 40;
const ARCEUS = { x: AT.x + LM_HALL.arceus[0] + 0.5, y: AT.y + LM_HALL.arceus[1], z: AT.z + LM_HALL.arceus[2] + 0.5 };
// who has called Arceus: a player's id -> { flute, entity (once it is there), at (the tick it comes) }; kept with the world
let calls;
const encounters = () => (calls ??= (() => { try { return JSON.parse(world.getDynamicProperty("lm:hall:calls") ?? "{}"); } catch (e) { return {}; } })());
const saveCalls = () => { try { world.setDynamicProperty("lm:hall:calls", JSON.stringify(encounters())); } catch (e) { warn("the Hall of Origin")(e); } };
// flutes whose Arceus was met, which are gone from the hand of whoever has them
const usedUp = () => { try { return JSON.parse(world.getDynamicProperty("lm:hall:used") ?? "[]"); } catch (e) { return []; } };
const setUsedUp = (list) => { try { world.setDynamicProperty("lm:hall:used", JSON.stringify(list)); } catch (e) { } };
function dropFlute(player, id) {
    const inv = bag(player);
    for (let i = 0; i < (inv?.size ?? 0); i++) if (inv.getItem(i)?.typeId === FLUTE && inv.getItem(i).getDynamicProperty("lm:flute") === id) { inv.setItem(i, undefined); return true; }
    return false;
}
const cooling = new Map();
export async function useFlute(player) {
    if ((cooling.get(player.id) ?? 0) > system.currentTick || leaving.has(player.id)) return undefined;
    cooling.set(player.id, system.currentTick + COOL);
    const inv = bag(player), slot = player.selectedSlotIndex, stack = inv.getItem(slot);
    if (stack?.typeId !== FLUTE) return undefined;
    let id = stack.getDynamicProperty("lm:flute");
    if (!id) { id = `${player.id}:${system.currentTick}:${Math.floor(Math.random() * 1e6)}`; stack.setDynamicProperty("lm:flute", id); inv.setItem(slot, stack); }
    if (usedUp().includes(id)) { inv.setItem(slot, undefined); setUsedUp(usedUp().filter((u) => u !== id)); return "spent"; }
    if (player.dimension.id === HALL) { leaveHall(player); return "home"; }
    leaving.add(player.id);
    try {
        player.addEffect("blindness", 100, { amplifier: 4, showParticles: false });
        const dim = world.getDimension(HALL);
        await holdHall();
        if (!world.getDynamicProperty("lm:hall:built")) { await placeTiles(dim, AT, LM_HALL.tiles); world.setDynamicProperty("lm:hall:built", true); }
        player.teleport(ARRIVE, { dimension: dim });
        player.onScreenDisplay.setActionBar(tr("cbm.lm.hall_enter", "A faint melody carries you to the Hall of Origin..."));
        encounters()[player.id] = { flute: id, at: system.currentTick + WAIT }; saveCalls();
        return "there";
    } finally { leaving.delete(player.id); }
}
const holdHall = () => hold("hall", world.getDimension(HALL), AT.x, AT.z, AT.x + LM_HALL.size[0] - 1, AT.z + LM_HALL.size[2] - 1);
function leaveHall(player) {
    endCall(player.id);
    goHome(player);
    system.runTimeout(() => { try { player.onScreenDisplay.setActionBar(tr("cbm.lm.hall_leave", "You return from the Hall of Origin.")); } catch (e) { } }, 10);
}
function endCall(id) {
    const call = encounters()[id];
    if (!call) return;
    delete encounters()[id]; saveCalls();
    if (call.entity) try { world.getEntity(call.entity)?.remove(); } catch (e) { }
}
let watching = false;
export async function watchHall() {
    if (watching) return;
    watching = true;
    try {
        for (const player of playersIn(HALL)) if (player.location.y < 0) {
            player.addEffect("slow_falling", 20, { showParticles: false });
            player.teleport(ARRIVE);
            player.onScreenDisplay.setActionBar(tr("cbm.lm.hall_void", "You feel a guiding presence and are returned to the Hall's center."));
        }
        const all = Object.entries(encounters());
        if (!all.length) { release("hall"); return; }
        await holdHall();   // so that an Arceus that is not found is one that is gone
        for (const [id, call] of all) {
            const player = world.getAllPlayers().find((p) => p.id === id);
            if (leaving.has(id)) continue;
            if (player?.dimension.id !== HALL) { endCall(id); continue; }
            if (!call.entity) {
                if (call.at > system.currentTick && call.at - system.currentTick <= WAIT) continue;
                const came = await summon(world.getDimension(HALL), ARCEUS, "arceus", 90, () => 1, " moves=punishment,judgment,refresh,cosmicpower").catch((e) => { warn("arceus")(e); return undefined; });
                if (!came) { player.sendMessage(join("§c", absent("arceus"))); endCall(id); continue; }
                call.entity = came.entity; saveCalls();
            } else if (!world.getEntity(call.entity)?.isValid) {
                if (!call.gone) { call.gone = system.currentTick; continue; }   // a battle's last words
                if (system.currentTick - call.gone < 60) continue;
                if (!dropFlute(player, call.flute)) setUsedUp([...usedUp(), call.flute]);
                leaveHall(player);
            } else delete call.gone;
        }
    } finally { watching = false; }
}

// ten times a second or less: what the two dimensions do to whoever is there
export function start() {
    system.runInterval(() => { try { layIsles(); } catch (e) { warn("the islands")(e); } }, 2);
    system.runInterval(() => { try { throughPortals(); } catch (e) { warn("the portals")(e); } }, 5);
    system.runInterval(() => {
        for (const player of playersIn(DISTORTION)) try {
            if (player.location.y >= LOOP) continue;
            easy(player);
            player.teleport({ x: player.location.x, y: TOP, z: player.location.z });
            player.onScreenDisplay.setActionBar(tr("cbm.lm.distortion_loop", "You fell in the void and were brought back up"));
        } catch (e) { warn("the void")(e); }
        watchHall().catch(warn("the Hall of Origin"));
    }, 10);
    system.runInterval(() => {
        for (const player of playersIn(DISTORTION)) try { easy(player); } catch (e) { }
        keepPortals();
    }, 40);
}
