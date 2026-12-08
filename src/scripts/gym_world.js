// The Radical Gyms buildings' display cases and mob-free boxes (Radical Gyms & Structures by JayOnline, MIT), out of
// rct_world.js since RCT is an add-on of its own: they belong to the gyms, which are Cobblemon EX's.
import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { GYM_CASES, GYM_LEAGUE } from "./gyms.js";

const GYM_BOXES = "cobblemon:gym_boxes", CASES_DONE = "cobblemon:gym_cases_done";
function jsonWorld(key, fallback) { try { return JSON.parse(world.getDynamicProperty(key) ?? "null") ?? fallback; } catch (e) { return fallback; } }
function setWorld(key, value) { try { world.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value)); } catch (e) { console.warn(`[cobblemon] ${key}: ${e}`); } }
const posKey = (dim, at) => `${dim.id}:${Math.floor(at.x)},${Math.floor(at.y)},${Math.floor(at.z)}`;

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
function fillCases(dim, key, cases, setCaseItem) {
    const done = jsonWorld(CASES_DONE, []);
    if (done.includes(key)) return true;
    let all = true;
    for (const [at, item] of cases) {
        let block;
        try { block = dim.getBlock(at); } catch (e) { all = false; continue; }
        if (!block) { all = false; continue; }   // not loaded yet: tried again on a later tick
        if (block.typeId !== "cobblemon:display_case") continue;
        try { setCaseItem(block, new ItemStack(item, 1)); } catch (e) { }
    }
    if (all) { done.push(key); setWorld(CASES_DONE, done.slice(-64)); }
    return all;
}
// a gym found (its spot marker ticked, or a trainer called): its box recorded and its cases filled once. The door
// plate is looked for only until the gym is handled, since the search is a wide one (findMarker)
const gymsNoted = new Set();   // spot markers handled this session
export function noteGym(trainer, dim, spot, entrance, setCaseItem) {
    const key = posKey(dim, spot);
    if (gymsNoted.has(key)) return;
    const t = gymTransform(trainer, spot, typeof entrance === "function" ? entrance() : entrance);
    if (!t) return;
    recordBox(dim.id, t.box);
    if (fillCases(dim, key, t.cases, setCaseItem)) gymsNoted.add(key);
}
// the League, placed by the script facing north from its origin: its box and its cases at their offsets
export function noteLeague(dim, origin, setCaseItem) {
    const [sx, sy, sz] = GYM_LEAGUE.size;
    recordBox(dim.id, [origin.x, origin.y, origin.z, origin.x + sx - 1, origin.y + sy - 1, origin.z + sz - 1]);
    fillCases(dim, `${dim.id}:league:${origin.x},${origin.y},${origin.z}`, (GYM_LEAGUE.cases ?? []).map(([x, y, z, item]) => [{ x: origin.x + x, y: origin.y + y, z: origin.z + z }, item]), setCaseItem);
}
// the League's Shopkeeper sells what Radical Gyms' CobbleDollars merchant sold, kept on the clerk (completeLeague)
export function leagueStock(entity) { try { return JSON.parse(entity?.getDynamicProperty("cobblemon:shop") ?? "null") ?? undefined; } catch (e) { return undefined; } }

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
