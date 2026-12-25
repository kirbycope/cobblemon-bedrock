// Legendary Monuments, an add-on in its own packs (development_*_packs/legendarymonuments): where its buildings go (Java's
// random spread worked out from the world's seed), the garden's paths, what each pedestal, lock, stake, shrine, jukebox
// and urn does and says, the shards, the Sanctuary's reach, the couch, and what port.py wrote for its packs
import { check, addonMod, startAddon, flush, textOf, mod } from "../harness.mjs";
import { world, clock, ItemStack, BlockPermutation } from "../stub_server.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX, NS = "legendarymonuments";
const own = (name) => (EX ? mod(`addons/${NS}/${name}`) : addonMod(NS, name));
await startAddon(NS);
const S = await own("sites.js"), M = await own("monuments.js"), { LM_SITES, LM_SHARDS, LM_LORE } = await own("monuments_data.js");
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
check("lm: every building has its tiles, a block that tells each landed, and biomes to stand in", Object.values(LM_SITES).every((s) => s.tiles.length && s.tiles.every((t) => t[3]) && s.biomes.length));
check("lm: no tile is wider than a structure may be, and every one is in the pack", Object.values(LM_SITES).every((s) => s.tiles.every(([id]) => existsSync(new URL(`${BP}/structures/${id.replace(":", "/")}.mcstructure`, root)))
    && s.size[0] <= 64 * Math.ceil(s.size[0] / 64)));
// Bedrock's Nether ends at 128, where Java's goes on over its roof: a Heatran Cave rolled at 26 was a block too tall to place
const RANGES = { "minecraft:overworld": { min: -64, max: 320 }, "minecraft:nether": { min: 0, max: 128 } };
check("lm: every building of a fixed height fits under its dimension's ceiling at each height it may roll", Object.values(LM_SITES).filter((s) => s.where === "at").every((s) =>
    s.y.every((y) => { const at = S.below({ heightRange: RANGES[s.dimension] }, y, s.size); return at <= y && at >= y - 2 && at + s.size[1] <= RANGES[s.dimension].max; })));
check("lm: a shrine at the top of its range does too", Object.values(LM_SITES).filter((s) => s.where === "cave").every((s) => s.y[1] + s.size[1] <= 128));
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
            above: () => dim.getBlock({ ...l, y: l.y + 1 }), below: () => dim.getBlock({ ...l, y: l.y - 1 }), getComponent: () => undefined };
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
const SPECIES = ["Heatran", "Lugia", "Glastrier", "Spectrier", "Reshiram", "Zekrom", "Kyurem", "Victini", "Chi-Yu", "Wo-Chien", "Ting-Lu", "Meloetta", "Moltres", "Zapdos", "Articuno"];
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
Math.random = plainRoll;

// --- the packs ----------------------------------------------------------------------------------------------------------------------
const items = readdirSync(new URL(`${BP}/items`, root)).map((f) => json(`${BP}/items/${f}`)["minecraft:item"].description.identifier);
check("lm: every item with a tooltip is an item of the pack", Object.keys(LM_LORE).every((id) => items.includes(id)));
const known = (id) => !id.startsWith(`${NS}:`) || items.includes(id) || existsSync(new URL(`${BP}/blocks/${NS}_${id.split(":")[1]}.json`, root));
const held = Object.values(LM_SITES).flatMap((s) => [...(s.chests ?? []).flatMap((c) => (Array.isArray(c[5]) ? c[5].map((i) => i[1]) : [])), ...(s.cases ?? []).map((c) => c[3]), ...(s.fills ?? []).flatMap((f) => f[3].map((i) => i[1]))]);
check("lm: what the buildings hold of the add-on's own is in it", held.every(known), held.filter((i) => !known(i)).join());
const tables = [...new Set(Object.values(LM_SITES).flatMap((s) => (s.chests ?? []).map((c) => c[5]).filter((t) => typeof t === "string")))];
const loot = tables.flatMap((t) => json(`${BP}/${t}`).pools.flatMap((p) => p.entries.map((e) => e.name).filter(Boolean)));
check("lm: so is what its chests roll", tables.length === 5 && loot.length > 20 && loot.every(known), loot.filter((i) => !known(i)).join());
const terrain = json(`${RP}/textures/terrain_texture.json`).texture_data, atlas = json(`${RP}/textures/item_texture.json`).texture_data;
check("lm: every texture its atlases name is there", [...Object.values(terrain), ...Object.values(atlas)].every((t) => { const p = [t.textures].flat()[0]; return (p.path ?? p) === "textures/blocks/magma" || existsSync(new URL(`${RP}/${p.path ?? p}.png`, root)); }));
