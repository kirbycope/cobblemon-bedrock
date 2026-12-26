// The Dynamax clouds, the Tera hat and the Terastal crystals, drawn by an entity of their own (cobblemon:gimmick_look) that
// stands on the Pokemon while it wears them. Listed in every species' client entity, the client built the 21 geometries
// once for each of the 995 species, 8.6 GB of memory on joining a Cobblemon EX world (port.py, create_gimmick_look), so
// one entity draws them for whichever Pokemon needs them. Whatever sets the look (Mega Showdown's tera.js, the core's
// startDynamax) sets it on the Pokemon as before; this copies it each tick to the Pokemon's look entity, with the
// Pokemon's size and where its species wears the hat and the clouds (its cobblemon:hat_* and cobblemon:dmax_head, which
// port.py's gimmick_place_properties gives every species), and keeps the entity on the
// Pokemon until the look is gone. main.js hands over the Pokemon in battle, checked every tick, and once a second any
// Pokemon near a player that wears a look some other way (an add-on's own test, a battle that is not the core's) gets one.
import { DimensionTypes, system, world } from "@minecraft/server";

export const GIMMICK_LOOK = "cobblemon:gimmick_look";
const COPIED = ["cobblemon:dynamax", "cobblemon:tera", "cobblemon:tera_play"];
const looks = new Map();   // Pokemon entity id -> { pokemon, look, sent: { property: value }, at, yaw }
let fighters = () => [];

const read = (e, k) => { try { return e.getProperty(k); } catch (e) { return undefined; } };
// the clouds show while Dynamaxed, not Gigantamaxed (DYNAMAX_CLOUDS_SHOWN); the hat and the crystals while Terastallized
const wears = (p) => read(p, "cobblemon:dynamax") === 1 || (read(p, "cobblemon:tera") ?? 0) > 0 || !!read(p, "cobblemon:tera_play");
const baseScale = (p) => Math.max(0, Math.min(2, (read(p, "cobblemon:size") ?? 1) * (read(p, "cobblemon:intrinsic") ?? 1)));

function send(t, k, v) {
    if (t.sent[k] === v) return;
    try { t.look.setProperty(k, v); t.sent[k] = v; } catch (e) { }
}

function attach(pokemon) {
    let look;
    try { look = pokemon.dimension.spawnEntity(GIMMICK_LOOK, pokemon.location); } catch (e) { return; }
    const t = { pokemon, look, sent: {}, at: null, yaw: null };
    for (const k of ["cobblemon:hat_x", "cobblemon:hat_y", "cobblemon:hat_z", "cobblemon:dmax_head"]) send(t, k, read(pokemon, k) ?? 0);
    send(t, "cobblemon:clouds_blue", !!read(pokemon, "cobblemon:clouds_blue"));
    looks.set(pokemon.id, t);
    try { follow(t); } catch (e) { }
}

function detach(id) {
    const t = looks.get(id);
    looks.delete(id);
    try { if (t?.look?.isValid) t.look.remove(); } catch (e) { }
}

// stand on the Pokemon, turned as it is; teleported only when it has moved, so a still Pokemon sends nothing
function follow(t) {
    const p = t.pokemon, at = p.location, yaw = p.getRotation().y;
    const moved = !t.at || Math.abs(at.x - t.at.x) + Math.abs(at.y - t.at.y) + Math.abs(at.z - t.at.z) > 0.001 || t.yaw !== yaw
        || t.look.dimension.id !== p.dimension.id;
    if (!moved) return;
    try { t.look.teleport(at, { dimension: p.dimension, rotation: { x: 0, y: yaw } }); t.at = { ...at }; t.yaw = yaw; } catch (e) { }
}

// a Pokemon outside the core's battles that wears a look (scan, scriptevent cobblemon:gimmick_look), until it is taken off
const watched = new Map();
export function watchGimmickLook(pokemon) { watched.set(pokemon.id, pokemon); }

function tick() {
    for (const [id, p] of watched) if (!p.isValid || !wears(p)) watched.delete(id);
    for (const p of [...fighters(), ...watched.values()]) if (p?.isValid && !looks.has(p.id) && wears(p)) attach(p);
    for (const [id, t] of looks) {
        try {
            if (!t.pokemon.isValid || !wears(t.pokemon)) { detach(id); continue; }
            if (!t.look.isValid) { looks.delete(id); attach(t.pokemon); continue; }
            for (const k of COPIED) send(t, k, read(t.pokemon, k) ?? (k === "cobblemon:tera_play" ? false : 0));
            send(t, "cobblemon:base_scale", Math.round(baseScale(t.pokemon) * 1000) / 1000);
            follow(t);
        } catch (e) { detach(id); }
    }
}

// a look entity saved with the world, or left by a Pokemon that went while its chunk was unloaded, stands on nothing
function sweep() {
    const kept = new Set([...looks.values()].map((t) => t.look.id));
    for (const { typeId: id } of DimensionTypes.getAll()) {
        let found = [];
        try { found = world.getDimension(id).getEntities({ type: GIMMICK_LOOK }); } catch (e) { }
        for (const e of found) if (!kept.has(e.id)) try { e.remove(); } catch (err) { }
    }
}

// once a second, any Pokemon near a player that wears a look and has no entity for it: one an add-on gave the look
// outside a battle (Mega Showdown's mega_showdown:tera_look), or one whose battle is not the core's
function scan() {
    for (const player of world.getAllPlayers()) {
        let near = [];
        try { near = player.dimension.getEntities({ families: ["pokemon"], location: player.location, maxDistance: 96 }); } catch (e) { continue; }
        for (const p of near) if (!looks.has(p.id) && wears(p)) watched.set(p.id, p);
    }
}

// listFighters: () => the Pokemon entities in battle now
export function initGimmickLooks(listFighters) {
    fighters = listFighters;
    system.runInterval(tick, 1);
    system.runInterval(scan, 20);
    system.runInterval(sweep, 100);
}
