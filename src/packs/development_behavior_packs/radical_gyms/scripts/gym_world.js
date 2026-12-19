// Radical Gyms & Structures by JayOnline (MIT, see RADICAL_GYMS_LICENSE.txt) in the world: the gym markers' jobs (the
// doorway plate that calls a building's trainer, the lift plates, the rematch button), where each gym trainer stands for
// the Trainer Card, the Kanto League placed tile by tile over its seed, the buildings' display cases and their mob-free
// boxes. The trainers are Radical Cobblemon Trainers' (another add-on, asked through `ask`); the Display Cases are
// Cobblemon's (asked to fill one). main.js wires `ask` to the cobblemon-api.
import { world, system, BlockVolume, EntityComponentTypes } from "@minecraft/server";
import { GYM_CASES, GYM_LEAGUE, GYM_TRAINER_IDS, GYM_TRAINER_NAMES, GYM_GEMS, GYM_PLATES } from "./gyms.js";
import { tr, keyed, join } from "./text.js";

// ask(op, args, to): a request to Cobblemon (to none) or another add-on; main.js sets it
let ask = () => Promise.reject(new Error("not connected"));
export function setAsk(fn) { ask = fn; }

const GYM_BOXES = "cobblemon:gym_boxes", CASES_DONE = "cobblemon:gym_cases_done";
function jsonWorld(key, fallback) { try { return JSON.parse(world.getDynamicProperty(key) ?? "null") ?? fallback; } catch (e) { return fallback; } }
function setWorld(key, value) { try { world.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value)); } catch (e) { console.warn(`[radical_gyms] ${key}: ${e}`); } }
const posKey = (dim, at) => `${dim.id}:${Math.floor(at.x)},${Math.floor(at.y)},${Math.floor(at.z)}`;
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);

// --- the display cases and boxes -----------------------------------------------------------------------------------------
// The gyms' display cases (Radical Gyms saves an evolution item in each gym's and medicine in the League's, which a
// converted structure cannot carry) and their boxes, from the door plate and trainer spot the structure's markers
// stand at: the template's door-to-spot line turned onto the world's gives the building's rotation
const ROTATIONS = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]];   // x' = a x + b z, z' = c x + d z
export function gymTransform(trainer, spot, entrance) {
    const g = GYM_CASES[String(trainer)];
    if (!g || !spot || !entrance) return undefined;
    const dt = [g.spot[0] - g.entrance[0], g.spot[2] - g.entrance[2]], dw = [Math.floor(spot.x) - Math.floor(entrance.x), Math.floor(spot.z) - Math.floor(entrance.z)];
    const r = ROTATIONS.find(([a, b, c, d]) => a * dt[0] + b * dt[1] === dw[0] && c * dt[0] + d * dt[1] === dw[1]);
    if (!r) return undefined;
    const ex = Math.floor(entrance.x), ey = Math.floor(entrance.y), ez = Math.floor(entrance.z);
    const map = (x, y, z) => ({ x: ex + r[0] * (x - g.entrance[0]) + r[1] * (z - g.entrance[2]), y: ey + (y - g.entrance[1]), z: ez + r[2] * (x - g.entrance[0]) + r[3] * (z - g.entrance[2]) });
    const corners = [[0, 0], [g.size[0] - 1, 0], [0, g.size[2] - 1], [g.size[0] - 1, g.size[2] - 1]].map(([x, z]) => map(x, 0, z));
    const box = [Math.min(...corners.map((c) => c.x)), ey - 1, Math.min(...corners.map((c) => c.z)), Math.max(...corners.map((c) => c.x)), ey + g.size[1], Math.max(...corners.map((c) => c.z))];
    return { map, box, cases: g.cases.map(([x, y, z, item]) => [map(x, y, z), item]) };
}
function recordBox(dimId, box) {
    const boxes = jsonWorld(GYM_BOXES, []), entry = [dimId, ...box];
    if (boxes.some((b) => b.join() === entry.join())) return;
    boxes.push(entry); setWorld(GYM_BOXES, boxes.slice(-64));
}
// each case filled through Cobblemon's display_case.set; a case whose chunk is not loaded is tried again on a later tick,
// and a building done once is not filled again
const filling = new Set();
export async function fillCases(dim, key, cases) {
    if (jsonWorld(CASES_DONE, []).includes(key) || filling.has(key)) return true;
    filling.add(key);
    try {
        const answers = await Promise.all(cases.map(([at, item]) => ask("display_case.set", { dimension: dim.id, location: at, item }).catch(() => ({ loaded: false }))));
        if (!answers.every((a) => a?.loaded)) return false;
        const done = jsonWorld(CASES_DONE, []);
        if (!done.includes(key)) { done.push(key); setWorld(CASES_DONE, done.slice(-64)); }
        return true;
    } finally { filling.delete(key); }
}
// a gym found (its spot marker ticked, or a trainer called): its box recorded and its cases filled once. The door
// plate is looked for only until the gym is handled, since the search is a wide one (findMarker)
const gymsNoted = new Set();   // spot markers handled this session
export function noteGym(trainer, dim, spot, entrance) {
    const key = posKey(dim, spot);
    if (gymsNoted.has(key)) return;
    const t = gymTransform(trainer, spot, typeof entrance === "function" ? entrance() : entrance);
    if (!t) return;
    recordBox(dim.id, t.box);
    fillCases(dim, key, t.cases).then((all) => { if (all) gymsNoted.add(key); }, () => { });
}
// the League, placed by the script facing north from its origin: its box and its cases at their offsets
export function noteLeague(dim, origin) {
    const [sx, sy, sz] = GYM_LEAGUE.size;
    recordBox(dim.id, [origin.x, origin.y, origin.z, origin.x + sx - 1, origin.y + sy - 1, origin.z + sz - 1]);
    fillCases(dim, `${dim.id}:league:${origin.x},${origin.y},${origin.z}`, (GYM_LEAGUE.cases ?? []).map(([x, y, z, item]) => [{ x: origin.x + x, y: origin.y + y, z: origin.z + z }, item]));
}

// rgs/worldgen/structure/*.json: no mob spawns inside a building (spawn_overrides empty in every category). A monster
// that spawns inside a known gym box goes at once, and a sweep every five seconds takes any that wandered in
const inBox = (b, dimId, at) => b[0] === dimId && at.x >= b[1] && at.x <= b[4] + 1 && at.y >= b[2] && at.y <= b[5] + 1 && at.z >= b[3] && at.z <= b[6] + 1;
export function inGymBox(dimId, at) { return jsonWorld(GYM_BOXES, []).some((b) => inBox(b, dimId, at)); }
const isMonster = (e) => { try { return e.getComponent(EntityComponentTypes.TypeFamily)?.hasTypeFamily("monster") ?? false; } catch (err) { return false; } };
world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    try {
        if (cause !== "Spawned" || !isMonster(entity) || !inGymBox(entity.dimension.id, entity.location)) return;
        entity.remove();
    } catch (e) { }
});
system.runInterval(() => {
    for (const b of jsonWorld(GYM_BOXES, [])) {
        let dim;
        try { dim = world.getDimension(b[0]); } catch (e) { continue; }
        const centre = { x: (b[1] + b[4] + 1) / 2, y: (b[2] + b[5] + 1) / 2, z: (b[3] + b[6] + 1) / 2 };
        const reach = Math.hypot(b[4] + 1 - b[1], b[5] + 1 - b[2], b[6] + 1 - b[3]) / 2 + 1;
        let mobs = [];
        try { mobs = dim.getEntities({ families: ["monster"], location: centre, maxDistance: reach }); } catch (e) { continue; }
        for (const mob of mobs) if (inBox(b, b[0], mob.location)) { try { mob.remove(); } catch (e) { } }
    }
}, 100);

// --- the markers ------------------------------------------------------------------------------------------------------
// the markers' jobs (port.py's GYM_ROLES), when the plate or button above one is used
export function gymMarker(block) {
    if (block?.typeId !== "cobblemon:gym_marker") return undefined;
    const p = block.permutation;
    return { block, role: p.getState("cobblemon:role"), trainer: p.getState("cobblemon:trainer"), rise: p.getState("cobblemon:rise") };
}
function findMarker(dimension, at, role, trainer, reach, height) {
    for (let r = 0; r <= reach; r++) {
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            for (let dy = -height; dy <= height; dy++) {
                let m;
                try { m = gymMarker(dimension.getBlock({ x: at.x + dx, y: at.y + dy, z: at.z + dz })); } catch (e) { }
                if (m && m.role === role && m.trainer === trainer) return m;
            }
        }
    }
    return undefined;
}
// where each gym trainer stands, remembered (cobblemon:gym_sites) from a random tick of its spot marker while the building
// is loaded, since a trainer only comes out once a player steps on the doorway plate, and told to RCT (trainer.sites) for
// the Trainer Card to point at the nearest remembered gym of a trainer up next when no trainer is out
export const GYM_SITES = "cobblemon:gym_sites";
const SITES_PER_TRAINER = 16;
export function gymSites() { try { return JSON.parse(world.getDynamicProperty(GYM_SITES) ?? "{}"); } catch (e) { return {}; } }
function saveSites(sites) {
    try { world.setDynamicProperty(GYM_SITES, JSON.stringify(sites)); } catch (e) { console.warn(`[radical_gyms] gym sites: ${e}`); }
    tellSites();
}
// the sites, with any whose chunk is loaded and holds no marker any more forgotten, to RCT
export function tellSites() {
    const sites = gymSites();
    let gone = false;
    for (const [tid, list] of Object.entries(sites)) {
        sites[tid] = list.filter(([dim, x, y, z]) => {
            let here;
            try { here = world.getDimension(dim).getBlock({ x, y, z }); } catch (e) { }
            if (here && here.typeId !== "cobblemon:gym_marker") { gone = true; return false; }
            return true;
        });
    }
    if (gone) try { world.setDynamicProperty(GYM_SITES, JSON.stringify(sites)); } catch (e) { }
    ask("trainer.sites", { sites }, "rctmod").catch(() => { });
}
export function noteGymSite(trainer, dimension, at) {
    const id = GYM_TRAINER_IDS[trainer];
    if (!id) return;
    // the building's display cases filled and its box kept mob-free, once its door plate is found too
    try { noteGym(trainer, dimension, at, () => findMarker(dimension, at, "entrance", trainer, 30, 3)?.block.location); } catch (e) { console.warn(`[radical_gyms] gym cases: ${e}`); }
    const sites = gymSites(), here = [dimension.id, Math.floor(at.x), Math.floor(at.y), Math.floor(at.z)];
    const old = sites[id] ?? [];
    if (old[0]?.join() === here.join()) return;
    // one entry per building: a site within 64 blocks of this one is the same gym
    sites[id] = [here, ...old.filter((s) => s[0] !== here[0] || Math.hypot(s[1] - here[1], s[3] - here[3]) > 64)].slice(0, SITES_PER_TRAINER);
    saveSites(sites);
}
// a gym's spot marker is remembered on its random tick, which can take minutes: the FTUE stood two minutes at Pewter's
// door with the card saying no gym was found. While a card held in a series has nothing to point at, RCT asks
// (gym.scan) and the blocks around the player are searched for spot markers instead, 32 blocks out and 12 up and down
const gymScanAt = new Map();   // player id -> tick of their last search
export function scanForGyms(player) {
    if (system.currentTick - (gymScanAt.get(player.id) ?? -Infinity) < 100) return;
    gymScanAt.set(player.id, system.currentTick);
    const dim = player.dimension, x = Math.floor(player.location.x), y = Math.floor(player.location.y), z = Math.floor(player.location.z);
    try {
        const found = dim.getBlocks(new BlockVolume({ x: x - 32, y: y - 12, z: z - 32 }, { x: x + 32, y: y + 12, z: z + 32 }), { includeTypes: ["cobblemon:gym_marker"] }, true);
        for (const at of found.getBlockLocationIterator()) {
            const m = gymMarker(dim.getBlock(at));
            if (m?.role === "spot") noteGymSite(m.trainer, dim, at);
        }
    } catch (e) { }
}
// the building's trainer (RCT's trainer.spawn): a rematch calls it back fresh, the one already there making way (replace);
// the door plate leaves one already out where it is (keep)
function summonGymTrainer(marker, how = { replace: 48 }) {
    const id = GYM_TRAINER_IDS[marker.trainer], { dimension, location } = marker.block;
    if (!id) return Promise.resolve(undefined);
    noteGymSite(marker.trainer, dimension, location);
    return ask("trainer.spawn", { dimension: dimension.id, location: { x: location.x + 0.5, y: location.y + marker.rise, z: location.z + 0.5 }, trainer: id, ...how }, "rctmod")
        .catch((e) => { console.warn(`[radical_gyms] trainer ${id}: ${e?.message ?? e}`); return undefined; });
}
// The doorway plate calls the building's trainer for a player who has not beaten it, unless it is out already. Radical
// Gyms' command block took the plate away once used (setblock ~ ~3 ~ air), and RCT despawns a trainer no player is near,
// so a player who lost had no way to call the trainer again (issue #87). The plate stays; a player who has won calls the
// trainer back with the rematch button and a gem, as in Radical Gyms.
const doorTold = new Map();   // "player trainer" -> tick the player was last told to use the rematch button
export async function callFromDoor(entrance, player) {
    const spot = findMarker(entrance.block.dimension, entrance.block.location, "spot", entrance.trainer, 30, 3);
    const id = spot && GYM_TRAINER_IDS[spot.trainer];
    if (!id) return "no spot";
    const beaten = await ask("defeats", { player: player.id }, "rctmod").catch(() => ({}));
    if ((beaten?.[id] ?? 0) > 0) {
        const key = `${player.id} ${id}`, gem = GYM_GEMS[spot.trainer];
        if (gem && system.currentTick - (doorTold.get(key) ?? -Infinity) >= 600) {
            doorTold.set(key, system.currentTick);
            const gemName = gem.slice(gem.indexOf(":") + 1).split("_").map(cap).join(" ");
            try { player.sendMessage(join("§7", tr("cbm.gym.call_back_hint", "You have beaten %1$s. Press the button by the sign with a %2$s to call them back.", GYM_TRAINER_NAMES[spot.trainer], keyed(`item.${gem}.name`, gemName)))); } catch (e) { }
        }
        return "beaten";
    }
    const got = await summonGymTrainer(spot, { keep: 48 });
    return got?.kept ? "out" : "called";
}
// a doorway plate taken by an earlier version (or by Radical Gyms' own command block) comes back on a random tick of its
// marker: the plate three blocks over it, where the command block set air, on the floor it stood on
export function restorePlate(entrance) {
    const plate = GYM_PLATES[String(entrance.trainer)], { dimension, location: at } = entrance.block;
    if (!plate) return false;
    try {
        const where = dimension.getBlock({ x: at.x, y: at.y + 3, z: at.z }), floor = dimension.getBlock({ x: at.x, y: at.y + 2, z: at.z });
        if (where?.typeId !== "minecraft:air" || !floor || floor.typeId === "minecraft:air") return false;
        where.setType(plate);
        return true;
    } catch (e) { return false; }
}
// a plate over a marker: a lift's carries the player up, the doorway's calls the building's trainer
world.afterEvents.pressurePlatePush.subscribe(({ block, source }) => {
    const player = source?.typeId === "minecraft:player" ? source : undefined;
    for (const dy of [2, 3]) {
        let m;
        try { m = gymMarker(block.dimension.getBlock({ x: block.x, y: block.y - dy, z: block.z })); } catch (e) { }
        if (!m) continue;
        if (m.role === "lift" && player) {
            const { x, y, z } = m.block.location;
            system.run(() => player.teleport({ x: x + 0.5, y: y + m.rise, z: z + 0.5 }));
        } else if (m.role === "entrance" && player) {
            callFromDoor(m, player).catch((e) => console.warn(`[radical_gyms] door plate: ${e?.message ?? e}`));
        }
        return;
    }
});
// the rematch button: one of the building's gems calls its trainer back
world.afterEvents.buttonPush.subscribe(({ block, source }) => {
    if (source?.typeId !== "minecraft:player") return;
    let m;
    for (const dy of [2, 3]) for (let dx = -1; dx <= 1 && !m; dx++) for (let dz = -1; dz <= 1 && !m; dz++) {
        try { const here = gymMarker(block.dimension.getBlock({ x: block.x + dx, y: block.y - dy, z: block.z + dz })); if (here?.role === "rematch") m = here; } catch (e) { }
    }
    if (!m) return;
    const name = GYM_TRAINER_NAMES[m.trainer], gem = GYM_GEMS[m.trainer];
    if (!name || !gem) return;
    const inv = source.getComponent(EntityComponentTypes.Inventory)?.container;
    let slot = -1;
    for (let i = 0; i < (inv?.size ?? 0); i++) if (inv.getItem(i)?.typeId === gem) { slot = i; break; }
    const gemName = gem.slice(gem.indexOf(":") + 1).split("_").map(cap).join(" ");
    if (slot < 0) { source.sendMessage(join("§7", tr("cbm.gym.need_gem", "You need a %1$s to call %2$s back.", keyed(`item.${gem}.name`, gemName), name))); return; }
    const item = inv.getItem(slot);
    if (item.amount > 1) { item.amount--; inv.setItem(slot, item); } else inv.setItem(slot);
    const spot = findMarker(block.dimension, m.block.location, "rematch_spot", m.trainer, 2, 1);
    if (spot) system.run(() => summonGymTrainer(spot));
});

// --- the League -------------------------------------------------------------------------------------------------------
// The Kanto League is wider than a Bedrock structure can be, so worldgen places only a seed of it (port.py's
// create_gyms): a gym-sized corner of its bottom layers with anchor blocks in them. The first random tick of an anchor
// places every tile of the League over the seed. A structure placed into chunks that are not ticking is silently left
// out, so a ticking area holds the League's chunks while the tiles go in; each tile is checked by a block of its own,
// the first tile (which covers the anchors, putting their own blocks back) last, and a later tick retries what failed.
const leagueBuilding = new Set();   // "x y z" of each League being placed
export function completeLeague(block) {
    const a = GYM_LEAGUE?.anchors[block.permutation.getState("cobblemon:anchor")];
    if (!a) return;
    const o = { x: block.x - a[0], y: block.y - a[1], z: block.z - a[2] }, dim = block.dimension, key = `${o.x} ${o.y} ${o.z}`;
    if (leagueBuilding.has(key)) return;
    leagueBuilding.add(key);
    const [sx, sy, sz] = GYM_LEAGUE.size, area = `cbl_${o.x}_${o.z}`.replace(/-/g, "m");
    try { dim.runCommand(`tickingarea add ${o.x} ${o.y} ${o.z} ${o.x + sx - 1} ${o.y + sy - 1} ${o.z + sz - 1} ${area}`); } catch (e) { }
    system.runTimeout(() => {
        try {
            for (const [id, dx, dz, px, py, pz, probe] of GYM_LEAGUE.tiles) {
                const at = dim.getBlock({ x: o.x + px, y: o.y + py, z: o.z + pz });
                if (at?.typeId === probe) continue;   // placed already
                world.structureManager.place(id, dim, { x: o.x + dx, y: o.y, z: o.z + dz }, { includeEntities: false });
                if (dim.getBlock({ x: o.x + px, y: o.y + py, z: o.z + pz })?.typeId !== probe) throw new Error(`${id} did not land`);
            }
            // the League's Shopkeeper, a CobbleDollars merchant in RGS's structure: Cobblemon's Poke Mart clerk, held in
            // place as in the hub, tagged as the League's for CobbleDollars to sell Radical Gyms' stock
            for (const [x, y, z, name] of GYM_LEAGUE.npcs ?? []) {
                const at = { x: o.x + x + 0.5, y: o.y + y, z: o.z + z + 0.5 };
                if (dim.getEntities({ type: "cobblemon:poke_mart_clerk", location: at, maxDistance: 2 }).length) continue;
                const clerk = dim.spawnEntity("cobblemon:poke_mart_clerk", at);
                clerk.nameTag = name || "Shopkeeper"; clerk.addTag("poke_mart_clerk"); clerk.addTag("cobblemon:league_shop");
                clerk.addEffect("slowness", 20000000, { amplifier: 255, showParticles: false });
            }
            // the League's display cases filled with Radical Gyms' medicine, and its box kept mob-free
            noteLeague(dim, o);
        } catch (e) { console.warn(`[radical_gyms] league at ${key}: ${e}`); }
        try { dim.runCommand(`tickingarea remove ${area}`); } catch (e) { }
        leagueBuilding.delete(key);
    }, 60);
}
