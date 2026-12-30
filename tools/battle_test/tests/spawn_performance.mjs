// Counts of engine calls during one synchronous spawn pass, retries and party saves.
import { check, M, mod } from "../harness.mjs";
import { world, system } from "@minecraft/server";

{
    let reads = 0, hands = 0, stock = 2;
    const p = { id: "inventory-snapshot", getComponent(type) {
        if (type === "Inventory") return { container: { size: 36, getItem(i) {
            reads++;
            if (i === 1 || i === 8) return { typeId: "a", amount: stock };
        } } };
        return { getEquipment() { hands++; return { typeId: "a", amount: 1 }; } };
    } };
    const pass = {};
    check("no item requirement leaves the inventory alone", M.fitsPlayer(p, {}, pass) && !reads && !hands);
    const rule = { items: [["a", 2], ["a", 3]] };
    check("split stacks and offhand meet a repeated requirement",
        Array.from({ length: 149 }, () => M.fitsPlayer(p, rule, pass)).every(Boolean));
    check("one inventory and offhand read per selection", reads === 36 && hands === 1, [reads, hands]);
    stock = 1;
    check("a new roll sees the changed inventory", !M.fitsPlayer(p, rule) && reads === 72);
    const broken = { getComponent() { throw Error("unavailable"); } };
    check("an unreadable inventory cannot grant an item", !M.fitsPlayer(broken, rule));
}

{
    let sky = 0, block = 0;
    const spot = { location: { x: 1, y: 70, z: 3 }, dimension: {
        getSkyLightLevel() { sky++; return 12; }, getLightLevel() { block++; return 4; }
    } };
    const light = {};
    const allowed = (rule, cache) => M.spawnAllowed(rule, {}, spot, [], cache);
    check("light is read only for rolls that need it", allowed({}, light) && !sky && !block);
    check("light thresholds differ at a shared spot", allowed({ minSkyLight: 10, maxLight: 5 }, light)
        && !allowed({ maxSkyLight: 8 }, light) && !allowed({ minLight: 6 }, light) && sky === 1 && block === 1);
    check("a new spot reads its own light", allowed({ minSkyLight: 1 }, {}) && sky === 2);
}

{
    const air = { typeId: "minecraft:air", isAir: true };
    const water = { typeId: "minecraft:water", isLiquid: true };
    const stone = { typeId: "minecraft:stone" };
    const random = Math.random, centre = { x: 0, y: 64, z: 0 };
    try {
        Math.random = () => 0;
        for (const [pos, level, expected] of [["grounded", 62, 63], ["surface", 65, 66],
            ["submerged", 65, 64], ["seafloor", 65, 63]]) {
            const reads = [];
            const dim = { getBlock({ y }) {
                reads.push(y);
                return y > level ? air : y > 62 ? water : stone;
            } };
            const spot = M.spawnSpot(dim, centre, 4, pos);
            check(pos + " searches downward, reading each height once",
                spot?.y === expected && spot.x === -3.5 && spot.z === -3.5
                && new Set(reads).size === reads.length && reads.length === 72 - expected, reads);
        }
        let columns = 0;
        const dim = { getBlock({ y }) {
            if (y === 68) columns++;
            if (columns === 1 && y === 67) return undefined;
            if (columns === 2 && y === 67) throw Error("unloaded");
            return y === 66 ? stone : air;
        } };
        const spot = M.spawnSpot(dim, centre, 4, "grounded", () => columns > 3);
        check("unloaded or rejected columns leave no cached blocks for the next attempt", columns === 4 && spot?.y === 67);
    } finally { Math.random = random; }
}

{
    const { watchBlocks } = await mod("chunk_scan.js");
    const oldPlayers = world.getPlayers, oldInterval = system.runInterval;
    let pass, calls = 0, found = 0, loaded = false;
    const dim = { id: "test", heightRange: { min: 0, max: 128 },
        containsBlock({ from }) {
            calls++;
            if (!loaded && from.x === 0 && from.z === 0) throw Error("unloaded");
            return from.x === 0 && from.z === 0;
        },
        getBlocks() { return { getBlockLocationIterator: () => [{}] }; }, getBlock() { return {}; }
    };
    const players = [{ id: "a", dimension: dim, location: { x: 0, z: 0 } }];
    try {
        world.getPlayers = () => players;
        system.runInterval = fn => { pass = fn; };
        watchBlocks(["marker"], () => ++found >= 2, 1);
        pass();
        check("an unloaded volume spends one of the two attempts", calls === 2);
        for (let i = 0; i < 4; i++) pass();
        loaded = true;
        for (let i = 0; i < 6; i++) pass();
        check("unloaded chunks and unfinished structures are retried, then cached", found === 2 && calls === 12, [calls, found]);
        calls = 0;
        dim.containsBlock = () => { calls++; throw Error("unloaded"); };
        watchBlocks(["marker"], () => true);
        pass();
        check("all unloaded still costs only two queries", calls === 2);
        for (let i = 1; i < 20; i++) players.push({ ...players[0], id: String(i), location: { x: i * 256, z: 0 } });
        calls = 0; pass();
        check("a crowd cannot exceed the per-watcher budget", calls === 12, calls);
    } finally { world.getPlayers = oldPlayers; system.runInterval = oldInterval; }
}

{
    const write = world.setDynamicProperty, tick = system.currentTick;
    const id = "test-retry", key = "cobblemon:party_" + id;
    let attempts = 0;
    try {
        world.setDynamicProperty = (k, v) => {
            if (k === key && [1, 3].includes(++attempts)) throw Error("simulated failed write");
            return write.call(world, k, v);
        };
        M.partyOf(id).push({ pid: "real" });
        M.saveParty(id);
        M.flushParties(); M.flushParties();
        check("a failed party save is rate limited", attempts === 1);
        system.currentTick += 40;
        M.flushParties();
        check("the next retry persists the pending party", attempts === 2 && JSON.parse(world.getDynamicProperty(key))[0].pid === "real");
        M.partyOf(id).push({ pid: "new catch" });
        const own = M.swapParty(id, [{ pid: "rental" }]);
        system.currentTick += 40;
        M.saveParty(id); M.flushParties();
        check("even a pending retry cannot write the rental party",
            attempts === 3 && JSON.parse(world.getDynamicProperty(key))[0].pid === "real");
        M.restoreParty(id, own);
        M.flushParties(); M.flushParties();
        check("after rentals the unsaved catch is persisted once", attempts === 4
            && JSON.parse(world.getDynamicProperty(key))[1]?.pid === "new catch");
    } finally {
        world.setDynamicProperty = write;
        world.setDynamicProperty(key, undefined);
        system.currentTick = tick;
    }
}

// Discovery should recover a missed load without polling every type every pass.
{
    const saved = world.getDimension, tick = system.currentTick;
    let scans = 0, nearby = 0;
    const dim = { id: "test:another_world", getEntities(query) {
        if (query.type) scans++;
        else nearby++;
        return [];
    } };
    const hunter = { typeId: "cobblemon:p0336_seviper", id: "test-seviper", dimension: dim, isValid: true,
        location: { x: 0, y: 0, z: 0 }, getProperty: () => false, getDynamicProperty: () => undefined };
    try {
        system.currentTick = tick + 1000;
        world.getDimension = () => dim;
        M.predation();
        const first = scans;
        M.trackPredator({ entity: hunter });
        M.trackPredator({ entity: hunter });
        M.trackPredator({ entity: { ...hunter, typeId: "minecraft:cow", id: "other" } });
        system.currentTick += 4;
        M.predation();
        check("one newly loaded predator hunts once without another dimension scan", first > 0 && scans === first && nearby === 1, [first, scans, nearby]);
        hunter.isValid = false;
        M.predation();
        hunter.isValid = true;
        M.predation();
        check("an invalid predator is dropped until reloaded", nearby === 1);
        system.currentTick += 100;
        M.predation();
        check("periodic predator reconciliation still scans all dimensions", scans === 2 * first);
    } finally {
        system.currentTick = tick;
        world.getDimension = saved;
    }
}

{
    const { HERDS } = await mod("herds.js");
    const seeds = new Map();
    for (const herd of HERDS) {
        const leaders = herd.members.filter((m) => m.leader);
        const firsts = leaders.length ? leaders : herd.members.filter((m) => m.follower);
        for (const member of firsts) {
            const key = JSON.stringify([member.entity, member.event ?? null, !!herd.boss]);
            if (!seeds.has(key)) seeds.set(key, new Set());
            seeds.get(key).add(herd);
        }
    }
    check("each seed keeps every eligible herd once, in draw order", seeds.size > 0 && [...seeds].every(([key, expected]) => {
        const actual = M.seedHerds(...JSON.parse(key));
        return actual.length === expected.size && [...expected].every((h, i) => h === actual[i]);
    }));
    check("unknown species cannot start a herd", !M.seedHerds("test:missing", null, false).length);
}

{
    let tests = 0;
    const tags = { includes(key) { tests++; return key === "forest"; } };
    const forest = { test: "has_biome_tag", value: "forest" };
    const sea = { test: "has_biome_tag", value: "ocean" };
    const rule = { biome: forest, notBiome: sea };
    const spot = { biomes: new Map() };
    check("shared biome conditions including false are tested once per spot",
        M.spawnAllowed(rule, {}, {}, tags, spot) && M.spawnAllowed(rule, {}, {}, tags, spot) && tests === 2);
    check("the next biome uses fresh conditions", !M.spawnAllowed(rule, {}, {}, ["ocean"], { biomes: new Map() }));
}

{
    const all = M.spawnLists().flat().filter((sp) => sp?.id);
    const ids = new Map(all.map((sp) => [sp.id, sp]));
    check("spawn ids preserve first position and last definition", ids.size > 0 &&
        JSON.stringify(M.apiSpawnIds({})) === JSON.stringify([...ids.keys()]) &&
        [...ids].every(([key, sp]) => M.spawnById(key) === sp));
}
