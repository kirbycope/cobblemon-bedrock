// Legendary Monuments, an add-on in its own packs (development_*_packs/legendarymonuments): where its buildings go (Java's
// random spread worked out from the world's seed), the garden's paths, what each pedestal, lock, stake, shrine, jukebox
// and urn does and says, the shards, the Sanctuary's reach, the couch, and what port.py wrote for its packs
import { check, addonMod, startAddon, flush, textOf, mod, D as DATA } from "../harness.mjs";
import { world, system, clock, ItemStack, BlockPermutation } from "../stub_server.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX, NS = "legendarymonuments";
const own = (name) => (EX ? mod(`addons/${NS}/${name}`) : addonMod(NS, name));
await startAddon(NS);
const S = await own("sites.js"), M = await own("monuments.js"), T = await own("trials.js"), L = await own("lands.js"), D = await own("dojo.js"), { LM_SITES, LM_SHARDS, LM_LORE, LM_TRIALS, LM_GATES, LM_PIECES, LM_TRAINERS, LM_ISLES, LM_HALL } = await own("monuments_data.js");
const VILLAGES = ["pagoda_village", "dojo_village"].flatMap((name) => [0, ...LM_SITES[name].layouts.map((l, n) => n + 1)].map((n) => [name, S.layoutOf(name, n)]));
const LAYOUTS = Object.entries(LM_SITES).filter(([, site]) => !site.village).flatMap(([name, site]) => [0, ...(site.layouts ?? []).map((l, n) => n + 1)].map((n) => [name, S.layoutOf(name, n)]));
const root = new URL("../../../", import.meta.url), BP = `development_behavior_packs/${NS}`, RP = `development_resource_packs/${NS}`;
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf-8"));
const settle = async () => { for (let n = 0; n < 6; n++) { flush(); await new Promise((r) => setImmediate(r)); } };

// --- where they go ------------------------------------------------------------------------------------------------------
const random = new S.LegacyRandom(42n);
check("lm: the seed's rolls are java.util.Random's", [0, 0, 0, 0, 0].map(() => random.nextInt(100)).join() === "30,63,48,84,70");
const below = new S.LegacyRandom(-1234567890123n);
check("lm: a seed below zero too", [0, 0, 0, 0].map(() => below.nextInt(23)).join() === "18,6,14,9");
const power = new S.LegacyRandom(42n);
check("lm: a power of two rolls its high bits, as java.util.Random does", [0, 0, 0].map(() => power.nextInt(16)).join() === "11,0,10");
for (const [name, site] of Object.entries(LM_SITES)) {
    const spots = [[0, 0], [-1, -1], [3, -7], [-12, 5]].map(([x, z]) => [x, z, S.spotOf(-1234567890123n, site, x, z)]);
    check(`lm: ${name} stands in its own cell, clear of the next by its separation`, spots.every(([x, z, s]) => s.x >= x * site.spacing && s.x < (x + 1) * site.spacing - site.separation
        && s.z >= z * site.spacing && s.z < (z + 1) * site.spacing - site.separation), JSON.stringify(spots.map(([, , s]) => [s.x, s.z])));
}
check("lm: the same seed gives the same spot, another seed another", (() => {
    const at = (seed) => { const s = S.spotOf(seed, LM_SITES.lugia_temple, 2, 3); return `${s.x},${s.z}`; };
    return at(7n) === at(7n) && at(7n) !== at(8n);
})());
check("lm: a building's name reads as words", ["kyuremcave", "dragonspiraltower", "heatran_cave", "crown_shrine"].map(S.buildingName).join() === "Kyurem Cave,Dragonspiral Tower,Heatran Cave,Crown Shrine");
check("lm: every building has its tiles, blocks that tell most of them landed, and biomes to stand in", LAYOUTS.every(([, s]) => s.tiles.length && s.tiles.filter((t) => t[6]).length * 2 > s.tiles.length && s.biomes.length));
const files = (s) => [...s.tiles.map((t) => t[0]), ...(s.drapes ?? []).map((d) => d[0]), ...(s.loose ?? []).map((l) => l[0]), ...(s.paths ?? []).map((q) => q.id)];
const lost = LAYOUTS.flatMap(([, s]) => files(s)).filter((id) => !existsSync(new URL(`${BP}/structures/${id.replace(":", "/")}.mcstructure`, root)));
check("lm: every structure of every layout is in the pack", !lost.length, lost.join());
check("lm: no tile is wider than a structure may be, and each lies inside its building", LAYOUTS.every(([, s]) => s.tiles.every(([, x, , z, sx, sz]) => sx <= 64 && sz <= 64 && x + sx <= s.size[0] && z + sz <= s.size[2])));
// a script's ticking areas hold 300 chunks, eight blocks of fitted ground about it with them, and a building needs one area
check("lm: every building's chunks fit in what a script may hold at once, however it lies on them", LAYOUTS.every(([, s]) => { const m = s.fit ? 16 : 0, n = (d) => Math.ceil((d + m - 1) / 16) + 1; return n(s.size[0]) * n(s.size[2]) <= 300; }));
check("lm: a building stands in its biomes, in any but those left out, or in any", S.livesIn({ biomes: ["minecraft:plains"] }, "minecraft:plains") && !S.livesIn({ biomes: ["minecraft:plains"] }, "minecraft:river")
    && S.livesIn({ biomes: ["*"] }, "othermod:hills") && S.livesIn({ biomes: ["*", "!minecraft:mesa"] }, "minecraft:plains") && !S.livesIn({ biomes: ["*", "!minecraft:mesa"] }, "minecraft:mesa"));
// Bedrock's Nether ends at 128, where Java's goes on over its roof: a Heatran Cave rolled at 26 was a block too tall to place
const RANGES = { "minecraft:overworld": { min: -64, max: 320 }, "minecraft:nether": { min: 0, max: 128 }, "legendarymonuments:distortion_world": { min: -64, max: 320 } };
check("lm: every building of a fixed height fits under its dimension's ceiling at each height it may roll", LAYOUTS.map(([, s]) => s).filter((s) => s.where === "at").every((s) =>
    s.y.every((y) => { const at = S.below({ heightRange: RANGES[s.dimension] }, y, s.size); return at <= y && at >= y - 5 && at + s.size[1] <= RANGES[s.dimension].max; })));
check("lm: a shrine at the top of its range does too", Object.values(LM_SITES).filter((s) => s.where === "cave").every((s) => s.y[1] + s.size[1] <= 128));
// the Traditional Village is laid piece by piece, a cell of 64 blocks and the widest piece past it held at a time
{
    const pieces = Object.entries(LM_PIECES), files = pieces.map(([, p]) => p[0]).filter(Boolean);
    check("lm: every piece of the villages is in the pack, and none is wider than what is held past its cell", files.length > 200 && files.every((id) => existsSync(new URL(`${BP}/structures/${id.replace(":", "/")}.mcstructure`, root))) && pieces.every(([, [, [sx, , sz]]]) => sx <= 48 && sz <= 48));
    check("lm: a village's pieces are known, lie inside it, and the level ones say where their ground is", VILLAGES.length === 4 && VILLAGES.every(([, v]) => v.pieces.length > 200 && v.pieces.every(([tag, x, z, ax, az, up]) => {
        const piece = LM_PIECES[tag];
        return piece && x >= 0 && z >= 0 && x + piece[1][0] <= v.size[0] && z + piece[1][2] <= v.size[2] && (piece[2] ? ax === undefined : [ax, az, up].every(Number.isInteger) && ax >= 0 && az >= 0 && ax < v.size[0] && az < v.size[2]);
    })));
    const who = (v) => v.pieces.flatMap(([tag]) => (LM_PIECES[tag][3].npcs ?? []).map((n) => n[3])).sort().join();
    const hung = pieces.filter(([, p]) => p[3].hangs);
    check("lm: a piece whose lanterns hang from the one over it has them set by the script", hung.length === 2 && hung.every(([tag, [, size, , { hangs }]]) => tag.startsWith("bell_tower_") && hangs.every(([x, y, z, id, states]) => y === size[1] - 1 && x < size[0] && z < size[2] && id === "minecraft:lantern" && states.hanging)), hung.map(([tag]) => tag).join());
    check("lm: each Dojo has its six students and Mustard", VILLAGES.filter(([name]) => name === "dojo_village").every(([, v]) => who(v) === Object.keys(LM_TRAINERS).sort().join()) && Object.keys(LM_TRAINERS).length === 7);
}
// the Distortion World's islands, the same each time a chunk is asked, none reaching past the two chunks held about it
{
    const all = []; for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) for (const i of L.isles(x, z)) all.push([x, z, ...i]);
    const sizes = [...LM_ISLES.islets, ...LM_ISLES.islands];
    check("lm: a chunk of the Distortion World always has the same islands", JSON.stringify(L.isles(5, -9)) === JSON.stringify(L.isles(5, -9)) && all.length > 6400);
    check("lm: none reaches past the chunks that are loaded with it", all.every(([cx, cz, , x, , z, , w, , d]) => x >= (cx - 2) * 16 && z >= (cz - 2) * 16 && x + w <= (cx + 3) * 16 && z + d <= (cz + 3) * 16));
    check("lm: its islands, the small and the large, and the Hall are in the pack", [...sizes.map((s) => s[0]), ...LM_ISLES.large.flatMap((l) => l.parts.map((p) => p[3])), ...LM_HALL.tiles.map((t) => t[0])].every((id) => existsSync(new URL(`${BP}/structures/${id.replace(":", "/")}.mcstructure`, root))));
}
const garden = LM_SITES.frost_carrot;
for (const joint of garden.joints) for (const piece of garden.paths) {
    const path = S.pathAt(joint, piece), [x0, , z0, x1, , z1] = path.box;
    const turned = path.turn % 2 ? [piece.size[2], piece.size[0]] : [piece.size[0], piece.size[2]];
    check(`lm: a ${piece.id.split("_").pop()} meets the garden's ${joint[3]} side and stays outside it`, x1 - x0 + 1 === turned[0] && z1 - z0 + 1 === turned[1]
        && (x1 < 0 || x0 >= garden.size[0] || z1 < 0 || z0 >= garden.size[2]), JSON.stringify(path));
}

// --- a world to click in -------------------------------------------------------------------------------------------------
const blocks = new Map(), entities = [], dim = {
    id: "minecraft:overworld", heightRange: { min: -64, max: 320 }, sounds: [], dropped: [],
    getBlock(l) {
        const key = `${l.x},${l.y},${l.z}`;
        return { dimension: dim, location: { ...l }, get typeId() { return blocks.get(key)?.type.id ?? "minecraft:air"; }, get isAir() { return !blocks.has(key); }, get permutation() { return blocks.get(key); },
            setPermutation(p) { blocks.set(key, p); }, setType(id) { if (id === "minecraft:air") blocks.delete(key); else blocks.set(key, BlockPermutation.resolve(id)); },
            above: (n = 1) => dim.getBlock({ ...l, y: l.y + n }), below: (n = 1) => dim.getBlock({ ...l, y: l.y - n }), getComponent: () => undefined };
    },
    getBlocks(volume, { includeTypes }) {
        const { from: a, to: b } = volume, out = [];
        for (const [key, p] of blocks) { const [x, y, z] = key.split(",").map(Number); if (includeTypes.includes(p.type.id) && x >= a.x && x <= b.x && y >= a.y && y <= b.y && z >= a.z && z <= b.z) out.push({ x, y, z }); }
        return { getBlockLocationIterator: () => out };
    },
    fillBlocks({ from: a, to: b }, id, { blockFilter: only } = {}) {
        for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) for (let z = a.z; z <= b.z; z++) { const at = dim.getBlock({ x, y, z }); if (!only || only.includeTypes.includes(at.typeId)) at.setType(id); }
    },
    getEntities({ type, location: l, maxDistance: d = Infinity }) { return entities.filter((e) => e.typeId === type && (!l || Math.hypot(e.location.x - l.x, e.location.y - l.y, e.location.z - l.z) <= d)); },
    spawnEntity(typeId, location) {
        let item;
        const e = { typeId, location, dimension: dim, isValid: true, tags: new Set(), props: {}, addTag(t) { e.tags.add(t); }, hasTag: (t) => e.tags.has(t), setProperty(k, v) { e.props[k] = v; }, setRotation() { },
            remove() { entities.splice(entities.indexOf(e), 1); }, getComponent: () => ({ container: { getItem: () => item, setItem(n, i) { item = i; } } }) };
        entities.push(e);
        return e;
    },
    playSound(id) { dim.sounds.push(id); }, spawnParticle() { }, spawnItem(stack) { dim.dropped.push(stack.typeId); },
};
const put = (id, x, y, z, states = {}) => { blocks.set(`${x},${y},${z}`, BlockPermutation.resolve(id.includes(":") ? id : `${NS}:${id}`, states)); return dim.getBlock({ x, y, z }); };
let ids = 0;
function player(...held) {
    const slots = Array(36).fill(undefined), props = new Map(), p = { id: `lm${ids++}`, typeId: "minecraft:player", dimension: dim, location: { x: 0, y: 64, z: 0 }, selectedSlotIndex: 0, isValid: true, said: [], bar: "",
        getGameMode: () => "Survival", getViewDirection: () => ({ x: 1, y: 0, z: 0 }), sendMessage(m) { p.said.push(textOf(m)); }, onScreenDisplay: { setActionBar(m) { p.bar = textOf(m); } },
        getDynamicProperty: (k) => props.get(k), setDynamicProperty(k, v) { props.set(k, v); },
        getComponent: (id) => (id === "minecraft:inventory" ? { container: { size: 36, getItem: (n) => slots[n], setItem(n, i) { slots[n] = i; }, addItem(i) { slots[slots.indexOf(undefined)] = i; } } } : undefined),
        hold(id, n = 1) { slots[0] = id && new ItemStack(id.includes(":") ? id : `${NS}:${id}`, n); }, has: (id) => slots.some((s) => s?.typeId === `${NS}:${id}`), slots };
    held.forEach((id) => p.hold(id));
    return p;
}
const SPECIES = ["Heatran", "Lugia", "Glastrier", "Spectrier", "Reshiram", "Zekrom", "Kyurem", "Victini", "Chi-Yu", "Wo-Chien", "Ting-Lu", "Meloetta", "Moltres", "Zapdos", "Articuno",
    "Dialga", "Palkia", "Mew", "Latias", "Latios", "Zacian", "Zamazenta", "Regice", "Regirock", "Xerneas", "Uxie", "Azelf", "Mesprit", "Celebi"];
const calls = [], edits = [];
let missing = new Set();
M.useSpecies([...SPECIES, "Chien-Pao"].map((name, n) => ({ species: `cobblemon:p${1000 + n}_${name.toLowerCase().replace(/[^a-z]/g, "")}`, name })));
M.setAsk(async (op, args) => {
    if (op === "pokemon.spawn") { if (missing.has(args.properties.split(" ")[0])) throw new Error("no species"); calls.push(args); return { entity: `e${calls.length}` }; }
    if (op === "pokemon.get") return { ivs: { hp: 31, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 } };
    if (op === "pokemon.edit") { edits.push(args.set.ivs); return {}; }
    if (op === "display.icon") return { index: 7, block: 0 };
    return {};
});
const plainRoll = Math.random;
const roll = (n) => { Math.random = () => n; };
roll(0.5);   // no shiny one unless a test asks

// --- the pedestals ------------------------------------------------------------------------------------------------------
{
    const p = player("magma_stone"), ped = put("heatran_pedestal", 10, 64, 10);
    const did = await M.usePedestal(ped, p); await settle();
    check("lm: a Magma Stone on Heatran's pedestal calls it at level 50, over the block", did === "called" && calls.at(-1).properties === "heatran level=50" && calls.at(-1).location.y === 65, JSON.stringify(calls.at(-1)));
    check("lm: the stone is used and both lines are said", !p.has("magma_stone") && /The magma begins to bubble! .*Heatran appears!/.test(p.said[0]), p.said[0]);
    check("lm: three of its IVs at least are perfect", Object.values(edits.at(-1)).filter((v) => v === 31).length === 3, JSON.stringify(edits.at(-1)));
    p.hold("magma_stone");
    const again = await M.usePedestal(ped, p);
    check("lm: the same player cannot call it there again; the stone only stands on it", again === "put" && calls.length === 1 && /already been used by you/.test(p.bar) && !p.has("magma_stone"), p.bar);
    p.hold(undefined);
    check("lm: an empty hand takes the item back", (await M.usePedestal(ped, p)) === "taken" && p.has("magma_stone") && !entities.length);
    const q = player("magma_stone");
    roll(0.001);
    await M.usePedestal(ped, q); await settle(); roll(0.5);
    check("lm: another player may, and a shiny one is said as such", / shiny=true$/.test(calls.at(-1).properties) && /The magma churns violently! .*A SHINY Heatran appears!/.test(q.said[0]), q.said[0]);
    const other = player("minecraft:stone");
    check("lm: anything else stands on it, for the display's icon and Mega Showdown's sweep to leave alone", (await M.usePedestal(ped, other)) === "put" && entities[0].tags.has("cobblemon:display_own") && entities[0].tags.has("cobblemon:display_kept"));
    await settle();
    check("lm: it is drawn with the display case's icon", entities[0].props["cobblemon:display_index"] === 7);
    M.pedestalGone(ped);
    check("lm: a pedestal taken away drops its item", dim.dropped.join() === "minecraft:stone" && !entities.length);
}
{
    const p = player("lightstone"), a = put("reshiram_pedestal", 0, 70, 0), b = put("reshiram_pedestal", 6, 70, 0), before = calls.length;
    put("zekrom_pedestal", 0, 70, 6);
    check("lm: one of a pair waits for the other pedestal", (await M.usePedestal(a, p)) === "put" && /another pedestal must be activated nearby/.test(p.bar) && calls.length === before, p.bar);
    p.hold("cobblemon:fire_gem");
    await M.usePedestal(b, p); await settle();
    check("lm: the other's gem calls Reshiram between them, at level 60", calls.at(-1).properties === "reshiram level=60" && calls.at(-1).location.x === 3.5 && calls.at(-1).location.y === 71, JSON.stringify(calls.at(-1)));
    check("lm: both pedestals are emptied and spent, and a Truth Bottle given", !entities.length && M.usedBy(a, p) && M.usedBy(b, p) && p.has("truthbottle") && p.said.some((s) => /You received a Truth Bottle!/.test(s)), p.said.join(" | "));
}
{
    const p = player("iceroot_carrot"), ped = put("steed_pedestal", 30, 64, 30);
    await M.usePedestal(ped, p);
    check("lm: a steed stands two blocks to a side with room", calls.at(-1).properties === "glastrier level=70" && calls.at(-1).location.z === 28.5, JSON.stringify(calls.at(-1).location));
    missing = new Set(["spectrier"]);
    const q = player("shaderoot_carrot");
    check("lm: a species no pack has is said, and nothing is spent", (await M.usePedestal(ped, q)) === "absent" && q.has("shaderoot_carrot") && !M.usedBy(ped, q) && /not in this world/.test(q.said[0]), q.said[0]);
    missing = new Set();
}

// --- the locks ------------------------------------------------------------------------------------------------------------
{
    const p = player("liberty_pass"), lock = put("victini_lock", 50, 64, 50, { "minecraft:cardinal_direction": "north", [`${NS}:activated`]: false });
    clock.ticks = 1000;
    check("lm: a Liberty Pass calls Victini five blocks behind the lock", (await M.useLock(lock, p)) === "called" && calls.at(-1).properties === "victini level=60" && calls.at(-1).location.z === 55.5 && calls.at(-1).location.y === 65, JSON.stringify(calls.at(-1)));
    check("lm: the lock is lit and answers nobody while it is", lock.permutation.getState(`${NS}:activated`) === true && (await M.useLock(lock, player("liberty_pass"))) === "open");
    const real = world.getDimension; world.getDimension = () => dim;
    M.darkenLocks();
    const still = lock.permutation.getState(`${NS}:activated`);
    clock.ticks = 13001; M.darkenLocks(); world.getDimension = real;
    check("lm: it goes dark after ten minutes, not before", still === true && lock.permutation.getState(`${NS}:activated`) === false);
    p.hold("liberty_pass");
    check("lm: a player's second pass is refused and kept", (await M.useLock(lock, p)) === "used" && p.has("liberty_pass"));
    const door = put("lugia_lock", 60, 64, 60, { "minecraft:cardinal_direction": "north", [`${NS}:activated`]: false });
    check("lm: a lock opens to its own key alone", (await M.useLock(door, player("temple_key"))) === "locked" && (await M.useLock(door, player("lugia_key"))) === "opened");
    await settle();
    check("lm: and is gone two seconds later", door.typeId === "minecraft:air");
}

// --- the stakes and the shrines -------------------------------------------------------------------------------------------
{
    const p = player(), shrine = put("icerend_shrine", 80, 40, 80, { [`${NS}:part`]: 4 });
    check("lm: a shrine asks for eight stakes", (await M.useShrine(shrine, p)) === "needs" && /Icerend stakes\. Current progress: 0\/8/.test(p.bar), p.bar);
    for (let n = 0; n < 8; n++) M.useStake(put("icerend_stake", 80 + n, 40, 90), p);
    check("lm: each stake is pulled and counted for the player", /The Icerend Seal Weakens\. Progress: 8\/8/.test(p.bar) && ![...blocks.values()].some((b) => b.type.id.endsWith("_stake")), p.bar);
    missing = new Set(["chienpao"]);
    check("lm: without MissingMons' Chien-Pao the stakes are kept", (await M.useShrine(shrine, p)) === "absent" && (await M.useShrine(shrine, p)) === "absent");
    missing = new Set();
    // the upper left of its nine blocks clicked: the Pokemon still stands over the middle one
    const corner = put("icerend_shrine", 79, 41, 80, { [`${NS}:part`]: 6 });
    check("lm: any of its nine blocks calls Chien-Pao over the middle", (await M.useShrine(corner, p)) === "called" && calls.at(-1).properties === "chienpao level=50" && calls.at(-1).location.x === 80.5 && calls.at(-1).location.y === 41
        && /Icerend Shrine has summoned a Chien-Pao!/.test(p.said.at(-1)), `${JSON.stringify(calls.at(-1))} ${p.said.at(-1)}`);
    check("lm: and the eight stakes are spent", (await M.useShrine(shrine, p)) === "needs" && /0\/8/.test(p.bar));
}

// --- the urns, the shards ----------------------------------------------------------------------------------------------------
{
    const p = player("urn_of_embers"), real = world.getAllPlayers; world.getAllPlayers = () => [p];
    const faint = (types, at = { x: 5, y: 64, z: 5 }) => M.chargeUrns({ dim, at, types, species: "cobblemon:p0004_charmander", name: "Charmander" });
    faint(["water"]); faint(["fire"], { x: 40, y: 64, z: 0 });
    check("lm: an urn takes nothing from another type, nor from past 32 blocks", p.bar === "");
    check("lm: an urn not full only says how far it is", (await M.useUrn(p)) === "charging" && /Progress: 0\/50/.test(p.bar), p.bar);
    for (let n = 0; n < 50; n++) faint(["fire", "flying"]);
    check("lm: fifty of its type fill it", /absorbs energy from Charmander! Progress: 50\/50/.test(p.bar) && p.said.length === 1 && /fully charged/.test(p.said[0]), `${p.bar} ${p.said}`);
    faint(["fire"]);
    check("lm: a full urn calls Moltres at level 40, three blocks ahead, and leaves a Molten Stone", (await M.useUrn(p)) === "called" && calls.at(-1).properties === "moltres level=40" && calls.at(-1).location.x === 3 && p.has("molten_stone") && !p.has("urn_of_embers"));
    world.getAllPlayers = real;
}
check("lm: a dragon drops each shard at its own chance", M.shardsOf("cobblemon:p0334_altaria", () => 0.0599).length === 2 && M.shardsOf("cobblemon:p0334_altaria", () => 0.0601).length === 0 && M.shardsOf("cobblemon:p0025_pikachu", () => 0).length === 0, JSON.stringify(LM_SHARDS.altaria));
check("lm: a Warden or a Wither drops one shard, nothing else does", M.bossShard("minecraft:warden", () => 0) === `${NS}:lightstone_shard` && M.bossShard("minecraft:wither", () => 0.9) === `${NS}:darkstone_shard` && !M.bossShard("minecraft:zombie"));

// --- the Sanctuary and the couch ------------------------------------------------------------------------------------------------
{
    const half = `${NS}:half`, active = `${NS}:active`, p = player(), low = put("sanctuary_block", 200, 64, 200, { [half]: "lower", [active]: true });
    M.sanctuaryPlaced(low);
    check("lm: a Sanctuary placed is two blocks high and guards fifty blocks about it", low.above().permutation.getState(half) === "upper" && M.guarded(dim.id, { x: 249, y: 100, z: 200 }) && !M.guarded(dim.id, { x: 251, y: 64, z: 200 }) && !M.guarded("minecraft:nether", { x: 200, y: 64, z: 200 }));
    check("lm: a click on either half turns both off, and the guard with them", M.useSanctuary(low.above(), p) === false && !low.permutation.getState(active) && !low.above().permutation.getState(active) && !M.guarded(dim.id, { x: 200, y: 64, z: 201 }) && /deactivated/.test(p.bar));
    check("lm: the next turns it on", M.useSanctuary(low, p) === true && M.guarded(dim.id, { x: 200, y: 64, z: 201 }));
    low.setType("minecraft:air"); M.sanctuaryGone(dim, low.location, "lower");
    check("lm: broken, its other half goes and the guard ends", low.above().isAir && !M.guarded(dim.id, { x: 200, y: 64, z: 201 }));
    const side = { "minecraft:cardinal_direction": "north", [`${NS}:part`]: "single" }, couch = [0, 1, 2].map((n) => put("red_couch", 300 + n, 64, 300, side));
    M.fitCouchesAbout(dim, couch[1].location);
    check("lm: three couches side by side are its two ends and a middle", couch.map((c) => c.permutation.getState(`${NS}:part`)).join() === "left,center,right" , couch.map((c) => c.permutation.getState(`${NS}:part`)).join());
}

// --- the bigger buildings' pedestals ------------------------------------------------------------------------------------------
{
    const p = player("red_chain"), ped = put("dialga_pedestal", 400, 64, 0);
    await M.usePedestal(ped, p); await settle();
    check("lm: a Red Chain calls Dialga at level 70 and comes back in pieces, with a Time Globe", calls.at(-1).properties === "dialga level=70" && !p.has("red_chain") && p.has("fragmented_red_chain") && p.has("time_globe"), p.said.join(" | "));
    const q = player("latios_treat");
    await M.usePedestal(put("latias_pedestal", 410, 64, 0), q); await settle();
    check("lm: the treat says which of the two comes to Southern Island's pedestal", calls.at(-1).properties === "latios level=50", calls.at(-1).properties);
    const chain = player("fragmented_red_chain");
    chain.slots[3] = new ItemStack(`${NS}:origin_ingot`, 4);
    check("lm: Origin Ingots mend a Fragmented Red Chain, ten in all", M.mendChain(chain) === "mended" && !chain.slots[3] && /4\/10/.test(chain.bar), chain.bar);
    chain.slots[3] = new ItemStack(`${NS}:origin_ingot`, 9);
    check("lm: with the tenth it is whole and the rest is kept", M.mendChain(chain) === "whole" && chain.has("red_chain") && chain.slots[3].amount === 3);
    const proof = player("proof_of_conquest_u");
    check("lm: a Proof of Conquest calls its lake's guardian and leaves its token", (await M.useProof(proof)) === "called" && calls.at(-1).properties === "uxie level=50" && proof.has("uxie_claw") && !proof.has("proof_of_conquest_u"));
}

// --- Snowpoint Temple -----------------------------------------------------------------------------------------------------------
{
    const lock = put("regice_lock", 500, 64, 0, { "minecraft:cardinal_direction": "north", [`${NS}:activated`]: false }), gate = LM_GATES.regice_lock;
    for (const [x, y, z] of gate) put("minecraft:blue_ice", 500 + x, 64 + y, z);
    const wall = put("minecraft:blue_ice", 500, 64, 40);
    check("lm: a Regi's lock opens to its own golem's key alone", (await M.useLock(lock, player("rock_golem_key"))) === "locked" && (await M.useLock(lock, player("ice_golem_key"))) === "opened");
    await settle();
    check("lm: its gate goes and the wall like it stays", gate.length > 0 && gate.every(([x, y, z]) => dim.getBlock({ x: 500 + x, y: 64 + y, z }).isAir) && !wall.isAir);
    check("lm: either of two keys opens the lock of Regieleki and Regidrago", await (async () => {
        for (const [n, key] of ["electric_golem_key", "dragon_golem_key"].entries()) if ((await M.useLock(put("elekidrago_lock", 600 + n * 200, 64, 0, { "minecraft:cardinal_direction": "north", [`${NS}:activated`]: false }), player(key))) !== "opened") return false;
        return true;
    })());
    await settle();
    const on = `${NS}:lit`, p = player(), real = world.getAllPlayers; p.location = { x: 700, y: 64, z: 3 }; world.getAllPlayers = () => [p];
    const statue = put("regi_statue", 700, 64, 0, { [`${NS}:regi`]: "regirock", [`${NS}:half`]: "lower", [`${NS}:activated`]: false });
    put("regi_statue", 700, 65, 0, { [`${NS}:regi`]: "regirock", [`${NS}:half`]: "upper", [`${NS}:activated`]: false });
    const lights = [1, 2, 3].map((n) => put("correct_regi_light", 700 + n, 64, 4, { [on]: false })), before = calls.length;
    const first = [M.stepOnLight(lights[0]), M.stepOnLight(lights[1])].flat();
    check("lm: a statue sleeps until every light about it is on", !first.length && lights[0].permutation.getState(on) === true && calls.length === before);
    M.stepOnLight(lights[0]);
    check("lm: a light stepped on again goes out", lights[0].permutation.getState(on) === false && !M.stepOnLight(lights[2]).length);
    check("lm: with the last of them the statue wakes, once", M.stepOnLight(lights[0]).join() === "regirock" && statue.permutation.getState(`${NS}:activated`) === true);
    await settle();
    check("lm: and its Regi stands where it did, its tablet to who is by", calls.length === before + 1 && calls.at(-1).properties === "regirock level=70" && statue.isAir && statue.above().isAir && p.has("regirock_tablet"), JSON.stringify(calls.at(-1)));
    // what is stepped on: both are too thin for Bedrock's own onStepOn
    const far = player(), light = put("correct_regi_light", 740, 64, 4, { [on]: false }), lit = () => light.permutation.getState(on);
    const steps = (who, x, y) => { who.location = { x: x + 0.5, y, z: 4.5 }; M.watchFeet(); };
    far.location = { x: 0, y: 64, z: 0 }; world.getAllPlayers = () => [p, far];
    steps(p, 740, 64.0625); const once = lit(); M.watchFeet(); M.watchFeet();
    check("lm: a player's feet on a light turn it once, however long they stand there", once === true && lit() === true);
    steps(p, 741, 64); steps(p, 740, 64.9); const over = lit(); steps(p, 740, 64.0625);
    check("lm: a jump over it does nothing, and the next step on it turns it again", over === true && lit() === false);
    const powered = `${NS}:powered`, plate = put("sandstone_pressure_plate", 750, 64, 4, { [powered]: false }), down = () => plate.permutation?.getState(powered);
    put("minecraft:sand", 750, 63, 4);
    steps(p, 750, 64.0625); steps(far, 750, 64.0625); const both = down(); steps(p, 751, 64); const one = down(); world.getAllPlayers = () => [p]; M.watchFeet();
    check("lm: a plate is down while anyone is on it, and up when the last has gone or left the game", both === true && one === true && down() === false, [both, one, down()].join());
    steps(p, 750, 64.0625); blocks.delete("750,63,4"); steps(p, 751, 64);
    check("lm: a plate whose sand fell in goes too", plate.isAir);
    world.getAllPlayers = real;
}

// --- Snowpoint Temple's floors of buttons ------------------------------------------------------------------------------------------
{
    const o = { x: 2000, y: 0, z: 2000 }, p = player(), size = [150, 60, 130];
    const button = (x, y, z, onto, under, side = 1) => {
        put("minecraft:piston", o.x + x, y - 2, o.z + z); if (under) put(under, o.x + x, y - 3, o.z + z); put(onto, o.x + x, y - 1, o.z + z);
        return put("minecraft:stone_button", o.x + x, y, o.z + z, { facing_direction: side });
    };
    const tinted = "minecraft:light_gray_stained_glass", first = button(5, 14, 5, tinted, "minecraft:stone"), type = (x, y, z) => dim.getBlock({ x: o.x + x, y, z: o.z + z }).typeId;
    check("lm: a button outside a Snowpoint Temple is the world's own", M.pushButton(first, p) === undefined && type(5, 11, 5) === "minecraft:stone");
    put("minecraft:sticky_piston", o.x + 71, 34, o.z + 30);
    M.addTemple(dim, o, size, true);
    check("lm: its hall's two gates stand shut, their pistons stone", [30, 86].every((z) => [73, 74, 75].every((x) => [33, 34, 35, 36].every((y) => type(x, y, z) === "minecraft:chiseled_stone_bricks"))) && type(71, 34, 30) === "minecraft:chiseled_stone_bricks");
    const hidden = put("minecraft:polished_blackstone_button", o.x + 75, 34, o.z + 35, { facing_direction: 4 });
    check("lm: the button in the wall opens its own for good", M.pushButton(hidden, p) === "opened" && [73, 74, 75].every((x) => [33, 34, 35, 36].every((y) => type(x, y, 30) === "minecraft:air"))
        && type(74, 34, 86) !== "minecraft:air" && type(72, 34, 30) !== "minecraft:air" && type(74, 32, 30) !== "minecraft:air" && M.pushButton(hidden, p) === "open");
    check("lm: one on the floor powers the piston under its glass, and lets it go", M.pushButton(first, p) === "found" && type(5, 11, 5) === "minecraft:redstone_block" && (flush(), type(5, 11, 5) === "minecraft:stone"));
    check("lm: it counts, and once", /1\/10/.test(p.bar) && M.pushButton(first, p) === "found" && /1\/10/.test(p.bar), p.bar);
    check("lm: a button on another pane, or on a wall, does not", M.pushButton(button(6, 14, 5, "minecraft:glass", "minecraft:stone"), p) === "nothing" && M.pushButton(button(7, 14, 5, tinted, "minecraft:stone", 3), p) === undefined);
    const rest = Array.from({ length: 9 }, (_, n) => M.pushButton(button(20 + n, 14, 5, tinted, "minecraft:stone"), p));
    check("lm: the tenth opens the upper floor for good", rest.slice(0, 8).every((r) => r === "found") && rest[8] === "opened" && type(116, 11, 69) === "minecraft:redstone_block" && M.pushButton(first, p) === "open", rest.join());
    flush();
    put("minecraft:slime", o.x + 123, 3, o.z + 62);
    const bare = (n) => { const b = button(20 + n, 3, 9, "minecraft:glass", "minecraft:stone"); blocks.delete(`${o.x + 20 + n},1,${o.z + 9}`); return b; };
    const lower = Array.from({ length: 7 }, (_, n) => M.pushButton(bare(n), p)), wired = type(100, 0, 59);
    check("lm: the seventh with nothing under it feeds the lower floor's door", lower[6] === "opened" && wired === "minecraft:redstone_block" && !dim.getBlock({ x: o.x + 123, y: 3, z: o.z + 62 }).isAir, lower.join());
    flush();
    check("lm: and what jammed in its way goes", dim.getBlock({ x: o.x + 123, y: 3, z: o.z + 62 }).isAir);
    M.addTemple(dim, o, size, false);
    check("lm: a temple of an earlier session keeps its floors open, one raised anew starts over", M.pushButton(first, p) === "open" && (M.addTemple(dim, o, size, true), M.pushButton(first, p)) === "found");
}

// --- the Tree of Life, the Suitcase -------------------------------------------------------------------------------------------------
{
    const p = player("jar"), essence = put("aurora_essence", 900, 64, 0), x = put("aurora_x_log", 920, 64, 0, { "minecraft:cardinal_direction": "west" });
    check("lm: an aurora essence goes into a jar", M.useEssence(essence, p) === "filled" && p.has("aurora_essence_jar") && !p.has("jar") && essence.isAir);
    p.hold("aurora_essence_jar", 10);
    check("lm: the X counts the jars offered and gives the empty ones back", (await M.useAuroraX(x, p)) === "offered" && /10\/16/.test(p.bar) && p.slots.find((s) => s?.typeId === `${NS}:jar`)?.amount === 10, p.bar);
    p.hold("aurora_essence_jar", 10);
    check("lm: sixteen wake it, no more are taken, and it faces as it did", (await M.useAuroraX(x, p)) === "awake" && p.slots[0].amount === 4 && x.typeId === `${NS}:aurora_x_log_activated` && x.permutation.getState("minecraft:cardinal_direction") === "west");
    check("lm: a click then calls Xerneas over it", (await M.useAuroraX(x, p)) === "called" && calls.at(-1).properties === "xerneas level=70" && calls.at(-1).location.y === 65);
    const box = put("suitcase_block", 950, 64, 0), q = player("minecraft:emerald");
    check("lm: the Suitcase says its price", M.useSuitcase(box, q) === "price" && /32 Emeralds and 32 Relic Coins/.test(q.bar), q.bar);
    q.slots[0].amount = 40; q.slots[1] = new ItemStack("cobblemon:relic_coin", 32);
    check("lm: and sells a Poketreat Box for it", M.useSuitcase(box, q) === "sold" && q.slots[0].amount === 8 && q.has("poketreat_box") && !q.slots.some((s) => s?.typeId === "cobblemon:relic_coin"));
}

// --- the Pokemon Trial Spawners -----------------------------------------------------------------------------------------------------
{
    const TRIAL = `${NS}:trial`, real = { get: world.getEntity, props: world.setDynamicProperty }, out = new Map();
    let gone = [], n = 0;
    T.setAsk(async (op, args) => { if (op === "pokemon.spawn") { const id = `t${n++}`; out.set(id, { id, isValid: true, properties: args.properties, addTag() { }, getComponent: () => undefined }); return { entity: id }; } gone.push(args.entity); out.delete(args.entity); return {}; });
    world.getEntity = (id) => out.get(id);
    const trial = { waves: [[["bidoof level=5", 2]], [["bibarel level=9", 1]]], gives: [["minecraft:emerald", 2, 2, 1]] }, l = { x: 1000, y: 64, z: 0 };
    const block = put("pokemon_trial_spawner", l.x, l.y, l.z, { [TRIAL]: "inactive" }), who = { typeId: "minecraft:player", location: { x: 1003, y: 64, z: 0 }, mode: "Creative", getGameMode() { return who.mode; } };
    const step = async () => { const state = T.stepTrial("k", { l, trial }, dim, [who]); await T.trialRun("k")?.called; return state; };
    check("lm: a trial leaves a player in Creative alone", (await step()) === "inactive");
    who.mode = "Survival";
    check("lm: one in Survival within five blocks wakes it and its first wave comes", (await step()) === "waiting" && (await step()) === "active" && [...out.values()].map((e) => e.properties).join() === "bidoof level=5,bidoof level=5");
    who.location.x = 1040;
    check("lm: with nobody within thirty blocks it takes them back and waits", (await step()) === "waiting" && gone.length === 2 && !out.size);
    who.location.x = 1003; await step(); out.clear();
    for (let i = 0; i < 6 && !out.size; i++) await step();
    check("lm: the next wave comes when the last is beaten", [...out.values()].map((e) => e.properties).join() === "bibarel level=9");
    out.clear(); dim.dropped.length = 0; clock.ticks = 50000;
    let state; for (let i = 0; i < 8 && state !== "cooldown"; i++) state = await step();
    check("lm: after the last it gives what it holds and rests half an hour", state === "cooldown" && dim.dropped.join() === "minecraft:emerald", `${state} ${dim.dropped}`);
    clock.ticks = 85999; const rests = await step(); clock.ticks = 86000;
    check("lm: and is ready again after it, not before", rests === "cooldown" && (await step()) === "waiting");
    world.getEntity = real.get;
    const kinds = new Set(readdirSync(new URL("development_behavior_packs/cobblemon/entities", root)).map((f) => f.replace(/^p\d+_|\.json$/g, "")));
    const called = [...LM_TRIALS, T.PLAIN].flatMap((t) => t.waves.flat().map(([what]) => what.split(" ")[0]));
    check("lm: every trial has waves and gifts, and nobody can catch what it calls", LM_TRIALS.every((t) => t.waves.length && t.gives.length) && [...LM_TRIALS, T.PLAIN].every((t) => t.waves.flat().every(([what]) => /uncatchable=true/.test(what))), [...new Set(called)].filter((c) => !kinds.has(c)).join());
    check("lm: every spawner of a building has its trial", LAYOUTS.every(([, s]) => (s.trials ?? []).every((t) => LM_TRIALS[t[3]])) && LAYOUTS.some(([, s]) => s.trials?.length));
}
// --- the End's, the Distortion World's and the village's Pokemon, the cocoons, what is gathered ----------------------------------------
M.useSpecies(["Hoopa", "Giratina", "Raikou", "Entei", "Suicune", "Ho-Oh", "Eternatus", "Yveltal", "Celebi", "Terrakion", "Cobalion", "Virizion", "Keldeo", "Cosmog"].map((name, n) => ({ species: `cobblemon:p${2000 + n}_${name.toLowerCase().replace(/[^a-z]/g, "")}`, name })));
const lastCall = () => calls.at(-1).properties;
{
    let x = 3000;
    for (const [pokemon, held, back, level] of [["raikou", "raikou_treat", "yellow_feather", 40], ["entei", "entei_treat", "red_feather", 40], ["suicune", "suicune_treat", "blue_feather", 40], ["ho_oh", "rainbow_feather", null, 60], ["giratina", "mega_showdown:griseous_orb", "antimatter_globe", 70]]) {
        const p = player(held), ped = put(`${pokemon}_pedestal`, x += 100, 64, 0), did = await M.usePedestal(ped, p); await settle();
        check(`lm: ${pokemon}'s pedestal takes its own item and calls it`, did === "called" && lastCall() === `${pokemon.replace("_", "")} level=${level}` && !p.slots.some((i) => i?.typeId.endsWith(held.split(":").at(-1))) && (!back || p.has(back)), `${did} ${lastCall()}`);
    }
    const p = player("mythsandlegends:griseous_orb"), ped = put("giratina_pedestal", x + 100, 64, 0);
    check("lm: Myths and Legends' orb does as well as Mega Showdown's", (await M.usePedestal(ped, p)) === "called"); await settle();
}
{
    const p = player(), cell = (x, y, z) => put("eternatus_cocoon", 4000 + x, 64 + y, z, { [`${NS}:x`]: x, [`${NS}:y`]: y, [`${NS}:z`]: z });
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) cell(x, y, z);
    const at = (x, y, z) => dim.getBlock({ x: 4000 + x, y: 64 + y, z });
    check("lm: Eternatus' cocoon wants Galar Particles", (await M.useEternatusCocoon(at(2, 0, 1), p)) === "needs" && /galar particles/.test(p.bar));
    p.slots.fill(undefined); for (let n = 0; n < 8; n++) p.slots[n] = new ItemStack(`${NS}:galar_particle`, 60);
    check("lm: it takes all that is carried at a click, whichever part is clicked", (await M.useEternatusCocoon(at(0, 2, 2), p)) === "offered" && !p.has("galar_particle") && /480\/500/.test(p.bar), p.bar);
    p.slots[0] = new ItemStack(`${NS}:galar_particle`, 60);
    const jobs = system.runJob; system.runJob = (job) => { for (const step of job); };   // the stub's runs nothing
    const did = await M.useEternatusCocoon(at(1, 1, 0), p); system.runJob = jobs;
    check("lm: at five hundred it hatches, the rest is kept and the cocoon is gone", did === "called" && lastCall() === "eternatus level=70" && p.slots[0]?.amount === 40 && [[0, 0, 0], [1, 1, 1], [2, 2, 2]].every((c) => at(...c).isAir), `${did} ${lastCall()} ${p.slots[0]?.amount}`);
}
for (const half of ["lower", "upper"]) {
    const x = half === "lower" ? 4100 : 4200, low = put("yveltal_cocoon", x, 64, 0, { [`${NS}:half`]: "lower" }), top = put("yveltal_cocoon", x, 65, 0, { [`${NS}:half`]: "upper" }), p = player("minecraft:stick"), clicked = half === "lower" ? low : top;
    check(`lm: Yveltal's cocoon waits for Soul Jars (${half} half)`, (await M.useYveltalCocoon(clicked, p)) === "waits");
    p.hold("soul_jar", 10);
    const back = () => p.slots.filter((i) => i?.typeId === `${NS}:jar`).reduce((n, i) => n + i.amount, 0), first = await M.useYveltalCocoon(clicked, p), ten = back(); p.hold("soul_jar", 10);
    const then = await M.useYveltalCocoon(clicked, p);
    check(`lm: sixteen wake it, the jars come back and both halves go (${half} half)`, first === "offered" && then === "called" && lastCall() === "yveltal level=70" && p.slots[0].amount === 4 && ten === 10 && back() === 6 && low.isAir && top.isAir, `${first} ${then} ${low.isAir} ${top.isAir}`);
}
{
    const p = player("minecraft:stick"), soul = put("restless_soul", 4300, 64, 0);
    check("lm: a restless soul needs a jar", M.useSoul(soul, p) === "jar" && !soul.isAir);
    p.hold("jar", 1);
    check("lm: and goes into it", M.useSoul(soul, p) === "filled" && p.has("soul_jar") && soul.isAir);
    let last;
    for (let n = 0; n < 50; n++) last = await M.useFootprints(put("terrakion_footprints", 4300 + n, 64, 5), p);
    check("lm: fifty footprints call the one that left them, which gives its ingredient", lastCall() === "terrakion level=40" && p.has("special_spices") && /all Terrakion footprints/.test(p.said.join()), `${last} ${lastCall()}`);
    const before = calls.length;
    await M.useFootprints(put("terrakion_footprints", 4300, 64, 6), p);
    check("lm: the count begins again", calls.length === before && /1\/50/.test(p.bar), p.bar);
    p.hold("minecraft:stick");
    const dust = put("cosmic_dust_block", 4300, 64, 7);
    check("lm: cosmic dust stays without a Cosmic Catalyst", (await M.useDust(dust, p)) === "needs" && !dust.isAir);
    p.hold("cosmic_bag");
    for (let n = 0; n < 50; n++) await M.useDust(put("cosmic_dust_block", 4300 + n, 64, 8), p);
    check("lm: fifty of it are a Cosmog, and the catalyst is kept", lastCall() === "cosmog level=5" && p.has("cosmic_bag"), lastCall());
    p.hold("curry_of_justice");
    check("lm: the Curry of Justice calls Keldeo and is eaten", (await M.useCurry(p)) === "called" && /^keldeo level=50 .*secretsword/.test(lastCall()) && !p.has("curry_of_justice"), lastCall());
}
// --- the Hoopa Pyramid's machines, the Ilex Shrine, the Dojo ------------------------------------------------------------------------
{
    const o = { x: 2000, y: 60, z: 0 }, at = (id, x, y, z, states) => put(`minecraft:${id}`, o.x + x, o.y + y, o.z + z, states), p = player();
    for (const y of [11, 12, 13]) for (const x of [23, 24]) at("iron_trapdoor", x, y, 17);
    for (const y of [35, 36, 37]) { at("sticky_piston", 27, y, 35); at("sticky_piston", 32, y, 35); for (const x of [29, 30]) at("end_stone", x, y, 35); }
    const right = [[20, 10, 20], [21, 11, 19], [27, 10, 22]], lever = (a, on) => at("lever", ...a, { open_bit: on });
    right.forEach((a) => lever(a, false));
    const wrong = lever([20, 11, 22], true);
    check("lm: a wrong answer in Hoopa's Pyramid does nothing", M.pullLever(wrong) === undefined);
    lever(right[0], true);
    check("lm: one right answer of the three waits for the others", M.pullLever(dim.getBlock({ x: o.x + 20, y: o.y + 10, z: o.z + 20 })) === "waiting");
    right.forEach((a) => lever(a, true));
    check("lm: the three open the hatch under the reward", M.pullLever(dim.getBlock({ x: o.x + 27, y: o.y + 10, z: o.z + 22 })) === "opened" && dim.getBlock({ x: o.x + 23, y: o.y + 12, z: o.z + 17 }).isAir);
    check("lm: the button at the top clears the way in, another button nothing", M.pushButton(at("crimson_button", 5, 5, 5), p) === undefined && M.pushButton(at("crimson_button", 32, 36, 27), p) === "opened" && dim.getBlock({ x: o.x + 29, y: o.y + 36, z: o.z + 35 }).isAir && dim.getBlock({ x: o.x + 27, y: o.y + 36, z: o.z + 35 }).typeId === "minecraft:sticky_piston");
}
{
    const low = put("ilex_shrine", 2100, 64, 0, { [`${NS}:half`]: "lower" }), top = put("ilex_shrine", 2100, 65, 0, { [`${NS}:half`]: "upper" }), p = player("minecraft:stick");
    check("lm: the Ilex Shrine asks for its ball", (await M.useMonument(top, p)) === "waits" && /special pokeball/.test(p.bar) && !low.isAir);
    p.hold("gs_ball", 2);
    missing = new Set(["celebi"]);
    check("lm: without Celebi in the world it stands and nothing is spent", (await M.useMonument(top, p)) === "absent" && p.slots[0].amount === 2 && !low.isAir);
    missing = new Set();
    check("lm: a GS Ball calls Celebi from either half, and the shrine crumbles", (await M.useMonument(top, p)) === "called" && calls.at(-1).properties === "celebi level=40" && p.slots[0].amount === 1 && low.isAir && top.isAir && /Celebi emerges/.test(p.said.at(-1)));
}
{
    const all = (id) => id, level = (who, n) => D.partyFor(who, n, all).map((m) => m.level);
    check("lm: a student's party goes by the player's strongest, within its bounds", level("water_kouhai", 45)[0] === 44 && level("water_kouhai", 5)[0] === 34 && level("water_kouhai", 100)[0] === 54, [level("water_kouhai", 45), level("water_kouhai", 5), level("water_kouhai", 100)].join(" / "));
    check("lm: Mustard brings six, a student four", D.partyFor("mustard", 80, all).length === 6 && ["water", "darkness"].every((k) => ["kouhai", "senpai", "shihandai"].every((r) => D.partyFor(`${k}_${r}`, 60, all).length === 4)));
    check("lm: a Pokemon this world lacks is left out", D.partyFor("mustard", 80, (id) => (id === "luxray" ? id : undefined)).every((m) => m.species === "luxray"));
    const sent = D.partyFor("water_shihandai", 70, all);
    check("lm: each has its perfect IVs, and its own moves", sent.every((m, n) => Object.values(m.ivs).filter((v) => v === 31).length >= Math.max(...LM_TRAINERS.water_shihandai.team[n].map((c) => c.perfect ?? 0)) && m.moves.length === 4), JSON.stringify(sent.map((m) => m.ivs)));
    const moves = JSON.stringify([...new Set(Object.values(LM_TRAINERS).flatMap((t) => t.team.flat().flatMap((m) => m.moves)))]), bad = JSON.parse(moves).filter((m) => !DATA.MOVES[m]);
    check("lm: every move of theirs is a move", !bad.length, bad.join());
    const asked = [], p = player(), npc = { id: "npc1", typeId: `${NS}:student`, getDynamicProperty: () => "water_kouhai" };
    D.setAsk(async (op, args) => { asked.push([op, args]); return op === "party.get" ? [{ level: 40 }, { level: 12 }] : {}; });
    M.useSpecies([...new Set(Object.values(LM_TRAINERS).flatMap((t) => t.team.flat().map((m) => m.s)))].map((s) => ({ species: `cobblemon:p1_${s}`, name: s })));
    // a trainer takes the click: what is in the hand (the Distortion Portal) is not used by it too
    const click = (target) => { const event = { player: p, target, cancel: false }; return [D.takeClick(event), event.cancel]; };
    check("lm: a click on something else is left alone", !D.spokeNow(p) && click({ typeId: "minecraft:cow" }).join() === "false,false" && !D.spokeNow(p));
    check("lm: a trainer takes the click, and only that one", click({ ...npc, isValid: false }).join() === "true,true" && D.spokeNow(p) && (() => { system.currentTick += 5; return !D.spokeNow(p); })());
    await D.battle(p, npc);
    check("lm: a student is fought one on one, Mustard two on two", asked[1][0] === "battle.start" && asked[1][1].trainer.format === "singles" && asked[1][1].team[0].level === 39 && (await D.battle(p, npc, "mustard"), asked.at(-1)[1].trainer.format === "doubles"));
}
Math.random = plainRoll;

// --- the packs ----------------------------------------------------------------------------------------------------------------------
{
    const kinds = Object.fromEntries(readdirSync(new URL(`${BP}/features`, root)).map((f) => { const [kind, body] = Object.entries(json(`${BP}/features/${f}`)).find(([k]) => k !== "format_version"); return [body.description.identifier, { kind, ...body }]; }));
    const named = (f) => [f.places_feature, ...(f.features ?? []).map((n) => (Array.isArray(n) ? n[0] : n))].filter(Boolean);
    const lost = Object.values(kinds).flatMap(named).filter((n) => !kinds[n]);
    check("lm: every feature another one places is in the pack", !lost.length, lost.join());
    const spot = kinds["cobblemon:lm_thalic_bones_spot"];
    check("lm: the bones' spot is tried without leaving a block of its own", spot.may_replace.join() === spot.places_block && kinds["cobblemon:lm_thalic_fossil_here"].features[0] === spot.description.identifier);
}
const items = readdirSync(new URL(`${BP}/items`, root)).map((f) => json(`${BP}/items/${f}`)["minecraft:item"].description.identifier);
check("lm: every item with a tooltip is an item of the pack", Object.keys(LM_LORE).every((id) => items.includes(id)));
const known = (id) => !id.startsWith(`${NS}:`) || items.includes(id) || existsSync(new URL(`${BP}/blocks/${NS}_${id.split(":")[1]}.json`, root));
const held = LAYOUTS.map(([, s]) => s).flatMap((s) => [...(s.chests ?? []).flatMap((c) => (Array.isArray(c[5]) ? c[5].map((i) => i[1]) : [])), ...(s.cases ?? []).map((c) => c[3]), ...(s.fills ?? []).flatMap((f) => f[3].map((i) => i[1]))]).concat(LM_TRIALS.flatMap((t) => t.gives.map((g) => g[0])));
check("lm: what the buildings hold of the add-on's own is in it", held.every(known), held.filter((i) => !known(i)).join());
const tables = [...new Set(LAYOUTS.map(([, s]) => s).flatMap((s) => (s.chests ?? []).map((c) => c[5]).filter((t) => typeof t === "string")))];
const loot = tables.flatMap((t) => json(`${BP}/${t}`).pools.flatMap((p) => p.entries.map((e) => e.name).filter(Boolean)));
check("lm: so is what its chests roll", tables.length > 5 && loot.length > 20 && loot.every(known), loot.filter((i) => !known(i)).join());
const terrain = json(`${RP}/textures/terrain_texture.json`).texture_data, atlas = json(`${RP}/textures/item_texture.json`).texture_data;
check("lm: every texture its atlases name is there", [...Object.entries(terrain), ...Object.entries(atlas)].every(([key, t]) => { const p = [t.textures].flat()[0]; return (p.path ?? p) === "textures/blocks/magma" || key.startsWith("cobblemon_vanilla_") || existsSync(new URL(`${RP}/${p.path ?? p}.png`, root)); }));
