// Cobbleloots, an add-on in its own packs (development_*_packs/cobbleloots): cobbleloots.js's rules that choose a ball,
// the weighted pick, the spawn search, the uses, openers, cooldowns and world resets, opening (loot in, items out, the
// bonus multiplier), the empty behaviours, the creative interactions; main.js through Cobblemon's API (fishing.reeled,
// rule.item_lore, display.icon); and what the cut wrote for it (the data, the entity, the loot tables, the markers)
import { check, mod, addonMod, startAddon } from "../harness.mjs";
import { clock } from "../stub_server.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/cobbleloots/${name}`) : addonMod("cobbleloots", name));
await startAddon("cobbleloots");
const L = await own("cobbleloots.js");
const XM = await own("main.js");
const host = await mod("api_host.js");
const { CL_BALLS, CL_TEXTURES, CL_CREATIVE, CL_VALUABLES } = await own("cobbleloots_data.js");
const root = new URL("../../../", import.meta.url);
const BP = "development_behavior_packs/cobbleloots", RP = "development_resource_packs/cobbleloots", CORE = "development_behavior_packs/cobblemon";
const json = (p) => JSON.parse(readFileSync(new URL(p, root), "utf-8"));

// a loot ball as the script sees one: dynamic properties, its entity properties, a one-slot inventory
function ball(props = {}) {
    const store = new Map(Object.entries(props)), eprops = new Map([["cobbleloots:texture", 0], ["cobbleloots:invisible", false], ["cobbleloots:opening", false]]);
    let item;
    const e = { typeId: L.BALL, id: `b${Math.random()}`, isValid: true, removed: false, location: { x: 0, y: 64, z: 0 },
        dimension: { id: "minecraft:overworld", playSound() { }, spawnItem(s) { e.dropped.push(s); }, spawnParticle() { } }, dropped: [],
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)),
        getProperty: (k) => eprops.get(k), setProperty: (k, v) => eprops.set(k, v), remove() { e.removed = true; e.isValid = false; },
        getComponent: () => ({ container: { getItem: () => item, setItem: (i, s) => { item = s; } } }) };
    return e;
}
const stack = (typeId, amount = 1) => ({ typeId, amount, maxAmount: 64, localizationKey: `item.${typeId}`, clone() { return { ...this }; } });

// --- the data --------------------------------------------------------------------------------------------------------
check("cl: the 22 loot balls", Object.keys(CL_BALLS).length === 22, `${Object.keys(CL_BALLS).length}`);
check("cl: Poke's name, table, XP and texture", CL_BALLS["cobbleloots:loot_ball/poke"].table === "cobbleloots/loot_ball/poke" && CL_BALLS["cobbleloots:loot_ball/poke"].xp === 1
    && CL_TEXTURES[CL_BALLS["cobbleloots:loot_ball/poke"].texture] === "cobblemon:textures/poke_balls/poke_ball.png");
check("cl: Master gives 100 XP, its name dark purple and bold", CL_BALLS["cobbleloots:loot_ball/master"].xp === 100 && CL_BALLS["cobbleloots:loot_ball/master"].name === "§5§lMaster Loot Ball");
check("cl: the Rainbow name's letters each coloured", (CL_BALLS["cobbleloots:loot_ball/rainbow"].name.match(/§/g) ?? []).length >= 14);
check("cl: the mod's own textures (pumpkin, rainbow)", CL_TEXTURES.includes("cobbleloots:textures/loot_ball/pumpkin.png") && CL_TEXTURES[CL_BALLS["cobbleloots:loot_ball/rainbow"].texture] === "cobbleloots:textures/loot_ball/rainbow.png");
check("cl: the default texture is the Strange Ball", CL_TEXTURES[0] === "cobblemon:textures/poke_balls/strange_ball.png");
const azure = CL_BALLS["cobbleloots:loot_ball/azure"].sources;
check("cl: Azure in the oceans, coasts and rivers", azure.generation.length === 3 && azure.generation[0].biomes.includes("minecraft:ocean") && azure.generation[2].biomes.includes("minecraft:river"));
check("cl: Azure's rod rules", azure.fishing.filter((r) => r.rods?.[0] === "cobblemon:azure_rod").length === 3);
check("cl: Dive spawns only in water", CL_BALLS["cobbleloots:loot_ball/dive"].sources.generation.every((r) => r.fluid === "minecraft:water"));
check("cl: Dusk's spawning light at most 5", CL_BALLS["cobbleloots:loot_ball/dusk"].sources.spawning[0].light.block[1] === 5 && CL_BALLS["cobbleloots:loot_ball/dusk"].sources.spawning[0].light.sky[1] === 5);
check("cl: Pumpkin's dates and the Nether", CL_BALLS["cobbleloots:loot_ball/pumpkin"].sources.generation[1].dims[0] === "minecraft:nether" && CL_BALLS["cobbleloots:loot_ball/pumpkin"].sources.generation[1].date[0] === "10-01");
check("cl: Luxury only in the End", CL_BALLS["cobbleloots:loot_ball/luxury"].sources.generation[0].dims[0] === "minecraft:the_end");
check("cl: Lure only from fishing", !CL_BALLS["cobbleloots:loot_ball/lure"].sources.generation && CL_BALLS["cobbleloots:loot_ball/lure"].sources.fishing.length === 2);
check("cl: 50 creative balls, valuables' lore", Object.keys(CL_CREATIVE).length === 50 && CL_VALUABLES["cobbleloots:nugget"][0] === "§oA nugget of pure, glittering gold." && CL_VALUABLES["cobbleloots:nugget"][1].startsWith("§6"));

// --- choosing --------------------------------------------------------------------------------------------------------
const plains = { dimension: "minecraft:overworld", biome: "minecraft:plains", pos: { x: 0, y: 64, z: 0 }, time: 1000, today: new Date(2026, 5, 1), light: { block: 15, sky: 15 } };
const w = L.candidates("generation", plains);
check("cl: plains generation: Poke, Verdant, Great, Ultra, Master, Heal, Quick...", w["cobbleloots:loot_ball/poke"] === 100 && w["cobbleloots:loot_ball/verdant"] === 80 && w["cobbleloots:loot_ball/master"] === 1
    && w["cobbleloots:loot_ball/heal"] === 30 && w["cobbleloots:loot_ball/quick"] === 30, JSON.stringify(w));
check("cl: not the ocean's, the End's, or Pumpkin out of season", !w["cobbleloots:loot_ball/azure"] && !w["cobbleloots:loot_ball/luxury"] && !w["cobbleloots:loot_ball/pumpkin"]);
check("cl: Pumpkin in October in the Nether", L.candidates("generation", { ...plains, dimension: "minecraft:nether", biome: "minecraft:hell", today: new Date(2026, 9, 15) })["cobbleloots:loot_ball/pumpkin"] === 25);
check("cl: Dive needs water", !L.candidates("generation", { ...plains, biome: "minecraft:deep_ocean" })["cobbleloots:loot_ball/dive"]
    && L.candidates("generation", { ...plains, biome: "minecraft:deep_ocean", water: true })["cobbleloots:loot_ball/dive"] === 20);   // the last rule that holds: the ocean's 20
check("cl: Dusk spawns in the dark only", !L.candidates("spawning", { ...plains, biome: "minecraft:deep_dark" })["cobbleloots:loot_ball/dusk"]
    && L.candidates("spawning", { ...plains, biome: "minecraft:deep_dark", light: { block: 0, sky: 0 } })["cobbleloots:loot_ball/dusk"] === 10);
check("cl: light is only a spawning filter", L.candidates("generation", { ...plains, biome: "minecraft:deep_dark" })["cobbleloots:loot_ball/dusk"] === 10);
const fishing = L.candidates("fishing", { ...plains, rod: "cobblemon:poke_rod" });
check("cl: fishing with a Poke Rod: Poke's rod rule", fishing["cobbleloots:loot_ball/poke"] === 100 && fishing["cobbleloots:loot_ball/great"] === 5, JSON.stringify(fishing));
check("cl: the Master Ball only with the Master Rod", !fishing["cobbleloots:loot_ball/master"] && L.candidates("fishing", { ...plains, rod: "cobblemon:master_rod" })["cobbleloots:loot_ball/master"] === 1);
check("cl: dates wrap round the year", L.dateHolds(["12-01", "01-31"], new Date(2026, 0, 10)) && !L.dateHolds(["12-01", "01-31"], new Date(2026, 5, 10)) && L.dateHolds(["10-01", "11-01"], new Date(2026, 10, 1)));
check("cl: a weighted pick", L.pickWeighted({ a: 1, b: 3 }, 0.1) === "a" && L.pickWeighted({ a: 1, b: 3 }, 0.5) === "b" && L.pickWeighted({}, 0.5) === null);
L.SETTINGS.data_pack_disabled_loot_balls = ["cobbleloots:loot_ball/poke"];
check("cl: a disabled ball is never chosen", !L.candidates("generation", plains)["cobbleloots:loot_ball/poke"]);
L.SETTINGS.data_pack_disabled_loot_balls = [];
check("cl: a dimension off for a source", (L.SETTINGS.spawning_disabled_dimensions = ["minecraft:the_nether"], L.dimensionDisabled("minecraft:nether", "spawning")) && !L.dimensionDisabled("minecraft:overworld", "spawning"));
L.SETTINGS.spawning_disabled_dimensions = [];

// CobblelootsSearch: the first non-solid height drops to the solid block under it
const column = (solidBelow) => (p) => ({ typeId: p.y < solidBelow ? "minecraft:stone" : "minecraft:air", isAir: p.y >= solidBelow, isLiquid: false });
const found = L.searchSpawn(column(70), 0, 64, 0);
check("cl: the spot sits on the ground", found && found.y === 70, JSON.stringify(found));
check("cl: an all-solid section has none", L.searchSpawn(column(200), 0, 64, 0) === null);
const floating = L.searchSpawn(column(0), 0, 64, 0);
check("cl: no ground in the section: where it is", floating && floating.y >= 64 && floating.y < 80);
check("cl: grass is not solid", !L.isSolidBlock({ typeId: "minecraft:short_grass", isAir: false, isLiquid: false }) && L.isSolidBlock({ typeId: "minecraft:dirt", isAir: false, isLiquid: false }));

// --- opening ---------------------------------------------------------------------------------------------------------
clock.ticks = 1000;
const fresh = ball({ "cl:data": "cobbleloots:loot_ball/poke" });
check("cl: a new ball has one use and opens", L.uses(fresh) === 1 && L.refusal(fresh, "p", 1000, L.worldData()) === null);
check("cl: its XP is its kind's", L.xpOf(fresh) === 1 && L.xpOf(ball({ "cl:data": "cobbleloots:loot_ball/master" })) === 100 && L.xpOf(ball({ "cl:xp": 7 })) === 7);
const spent = ball({ "cl:data": "cobbleloots:loot_ball/poke", "cl:uses": 0, "cl:openers": JSON.stringify({ p: 900 }) });
check("cl: an opened one refuses the same player", L.refusal(spent, "p", 1000, L.worldData())[0] === "error.already_opened");
check("cl: and anyone once its uses are spent", L.refusal(spent, "q", 1000, L.worldData())[0] === "error.already_opened");
const timed = ball({ "cl:uses": -1, "cl:timer": 200, "cl:openers": JSON.stringify({ p: 900 }) });
const cd = L.refusal(timed, "p", 1000, L.worldData());
check("cl: a cooldown, in seconds rounded up", cd[0] === "error.cooldown" && cd[1][0] === "5", JSON.stringify(cd));
check("cl: over once the timer has run", L.refusal(timed, "p", 1100, L.worldData()) === null && L.isInfinite(timed));
// a world reset newer than the opening: the player may open it again, its uses back
const d = L.resetAll(L.worldData(), 950, true);
check("cl: reset all lets the opener in again, the uses restored", L.refusal(spent, "p", 1000, d) === null && L.uses(spent) === 1);
check("cl: undo puts it back", L.undoAll(d) && d.g === 0 && !L.undoAll(d));
const d2 = L.resetPlayers(L.worldData(), ["p"], 950, false);
check("cl: a player's reset without restoring uses", L.effectiveReset(d2, "p") === 950 && L.shouldRestoreUses(d2, "p") === false && L.effectiveReset(d2, "q") === 0);
check("cl: undo for that player", L.undoPlayers(d2, ["p"]) && !d2.p.p);
const target = ball({ "cl:uses": 0, "cl:openers": JSON.stringify({ p: 1, q: 2 }) });
L.resetForPlayer(target, "p", true);
check("cl: a ball's reset for one player", !L.isOpener(target, "p", L.worldData()) && L.isOpener(target, "q", L.worldData()) && L.uses(target) === 1);

// tryOpen: the table's first stack in the slot, shown, then given at the drop tick times the multiplier
const said = [], inv = [];
const player = { id: "p", isValid: true, location: { x: 0, y: 64, z: 0 }, dimension: { spawnItem() { } }, getGameMode: () => "Survival", playSound() { },
    addExperience(n) { player.xp = (player.xp ?? 0) + n; }, onScreenDisplay: { setActionBar: (m) => said.push(m) },
    getComponent: () => ({ container: { addItem: (s) => { inv.push(s); return undefined; } } }) };
const bonus = ball({ "cl:mult": 2.0 });
L.setContents(bonus, stack("minecraft:diamond", 3));
check("cl: a ball with an item opens", L.tryOpen(player, bonus) && L.isOpening(bonus));
check("cl: not twice at once", L.refusal(bonus, "q")?.[0] === "error.is_opening");
const empty = ball({});
check("cl: no loot: says so", !L.tryOpen(player, empty) && JSON.stringify(said.at(-1)).includes("info.no_loot"));

// the empty behaviour and the hit: a spent ball breaks to its item in survival; a creative hit drops what it holds
const broke = ball({ "cl:data": "cobbleloots:loot_ball/great", "cl:uses": 0 });
const survivor = { ...player, getGameMode: () => "Survival", getComponent: () => ({ getEquipment: () => undefined }) };
L.punch(survivor, broke);
check("cl: a spent ball punched breaks, dropping the Loot Ball", broke.removed && broke.dropped.length === 1 && broke.dropped[0].typeId === L.BALL_ITEM);
const full = ball({ "cl:uses": 1 });
L.punch(survivor, full);
check("cl: one with uses left does not", !full.removed);
L.SETTINGS.loot_ball_empty_behavior = "KEEP";
const kept = ball({ "cl:uses": 0 });
L.punch(survivor, kept);
check("cl: KEEP: broken by hand it drops nothing", kept.removed && kept.dropped.length === 0);
L.SETTINGS.loot_ball_empty_behavior = "DROP_AUTOMATIC";

// creative: an empty hand hides it, honeycomb on a hidden one its sparks, anything else goes in
const builder = { ...player, getGameMode: () => "Creative", isSneaking: false };
const c = ball({});
L.interact(builder, c, undefined);
check("cl: creative empty hand toggles visibility", L.invisible(c));
L.interact(builder, c, stack("minecraft:honeycomb"));
check("cl: honeycomb on a hidden ball toggles sparks", L.sparks(c) === false);
L.interact(builder, c, stack("minecraft:emerald", 5));
check("cl: any other item is its content", L.contents(c)?.typeId === "minecraft:emerald" && L.contents(c).amount === 5);

// placing from the item: on top exactly on the block, off a side by half the ball, so Bedrock does not drop it through
const blk = { location: { x: 31, y: 164, z: 52 } };
check("cl: placed on top sits on the block", JSON.stringify(L.placePoint(blk, { x: 0.75, y: 0.9999, z: 0.5 }, "Up")) === JSON.stringify({ x: 31.75, y: 165, z: 52.5 }));
check("cl: placed on a side stands off it", L.placePoint(blk, { x: 1, y: 0.5, z: 0.5 }, "East").x === 32.25 && L.placePoint(blk, { x: 0.5, y: 0.5, z: 0 }, "North").z === 51.75);
check("cl: placed under a block hangs below it", L.placePoint(blk, { x: 0.5, y: 0, z: 0.5 }, "Down").y === 163.5);

// the texture: a custom one over the kind's
const tex = ball({ "cl:data": "cobbleloots:loot_ball/great", "cl:texture": "cobbleloots:textures/loot_ball/rainbow.png" });
check("cl: the custom texture first", CL_TEXTURES[L.textureIndex(tex)].endsWith("rainbow.png") && CL_TEXTURES[L.textureIndex(ball({ "cl:data": "cobbleloots:loot_ball/great" }))].endsWith("great_ball.png"));
check("cl: lore for the valuables and the balls", L.loreOf("cobbleloots:comet_shard")?.length === 2 && L.loreOf(L.BALL_ITEM)?.[0] === "A mysterious ball that contains loot!" && L.loreOf("cobbleloots:loot_ball_poke")?.length === 1);

// --- what port.py wrote ----------------------------------------------------------------------------------------------
const behavior = json(`${BP}/entities/cobbleloots_loot_ball.behavior.json`)["minecraft:entity"];
check("cl: the entity: half a block, hurt by nothing, one slot", behavior.components["minecraft:collision_box"].width === 0.5 && behavior.components["minecraft:damage_sensor"].triggers[0].deals_damage === "no"
    && behavior.components["minecraft:inventory"].inventory_size === 1);
check("cl: its texture property spans the textures", behavior.description.properties["cobbleloots:texture"].range[1] === CL_TEXTURES.length - 1);
const client = json(`${RP}/entity/cobbleloots_loot_ball.entity.json`)["minecraft:client_entity"].description;
check("cl: the client entity's textures and animation", Object.keys(client.textures).length === CL_TEXTURES.length && client.animations.open === "animation.cobbleloots.loot_ball.open");
const geo = json(`${RP}/models/entity/cobbleloots/loot_ball.geo.json`)["minecraft:geometry"][0];
check("cl: the model: ball, lid hinged at the back", geo.bones.find((b) => b.name === "lid").pivot.join() === "0,4,4" && geo.bones.find((b) => b.name === "ball").cubes[1].origin.join() === "-4,0,-4");
check("cl: every ball's loot table", Object.values(CL_BALLS).every((k) => existsSync(new URL(`${BP}/loot_tables/${k.table}.json`, root))));
const poke = json(`${BP}/loot_tables/cobbleloots/loot_ball/poke.json`);
check("cl: Poke's table: a Poke Ball, apricorns, a shared medicine table", poke.pools[0].entries.some((e) => e.name === "cobblemon:poke_ball") && poke.pools[0].entries.some((e) => e.name === "loot_tables/cobbleloots/loot_ball/shared/medicine_common.json"));
check("cl: the shared tables beside it", existsSync(new URL(`${BP}/loot_tables/cobbleloots/loot_ball/shared/medicine_common.json`, root)));
check("cl: the Lure ball's Relic Coin Pouch, a block", JSON.stringify(json(`${BP}/loot_tables/cobbleloots/loot_ball/lure.json`)).includes("cobblemon:relic_coin_pouch"));
check("cl: two generation markers a chunk", ["1", "2"].every((n) => existsSync(new URL(`${BP}/feature_rules/cobbleloots_spot_${n}_rule.json`, root)))
    && json(`${BP}/feature_rules/cobbleloots_spot_1_rule.json`)["minecraft:feature_rules"].distribution.scatter_chance.denominator === Math.round(1 / 0.0513));
check("cl: the marker ticks to the script", "cobbleloots:spot" in json(`${BP}/blocks/cobbleloots_loot_ball_spot.json`)["minecraft:block"].components);
const holder = json(`${CORE}/entities/display_case_item.behavior.json`)["minecraft:entity"];
check("cl: the core's display case item scales to three quarters on cobblemon:small", holder.events["cobblemon:small"]?.add?.component_groups?.[0] === "cobblemon:small"
    && holder.component_groups["cobblemon:small"]["minecraft:scale"].value === 0.75);
check("cl: and this pack does not carry the core's holder", !existsSync(new URL(`${BP}/entities/display_case_item.behavior.json`, root)));

// --- through Cobblemon's API -----------------------------------------------------------------------------------------
const core = readFileSync(new URL("src/scripts/main.js", root), "utf-8");
check("cl: the core names nothing of Cobbleloots", !/cobbleloots/i.test(core.replace(/\/\/.*$/gm, "")));
check("cl: the core tells add-ons of a reel with a bite", /apiEmit\("fishing\.reeled", \{ player: player\.id, rod: cast\.rod \?\? null, luck: cast\.luck \?\? 0, dimension: dim\.id, at,/.test(core));
check("cl: the add-on listens for it", (XM.api.handlers.get("fishing.reeled") ?? []).length === 1 && (EX || host.apiWants("fishing.reeled")));
const lore = host.apiRule("rule.item_lore").find(([id]) => id === "cobbleloots")?.[1]?.items ?? {};
check("cl: the tooltips as rule.item_lore: valuables, the Loot Ball, the creative balls", lore["cobbleloots:comet_shard"]?.length === 2 && lore[L.BALL_ITEM]?.[0] === "A mysterious ball that contains loot!"
    && Object.keys(lore).length === Object.keys(CL_VALUABLES).length + 1 + Object.keys(CL_CREATIVE).length, `${Object.keys(lore).length}`);
// a reel's ball: with the chance at 1, a Poke Rod brings one up by the bobber, flung at the player, set to despawn
L.SETTINGS.fishing_chance = 1;
const spawned = [];
const sea = { id: "minecraft:overworld", getBiome: () => ({ id: "minecraft:plains" }), getBlock: () => ({ typeId: "minecraft:water", isWaterlogged: false }),
    getLightLevel: () => 15, getSkyLightLevel: () => 15, playSound() { },
    spawnEntity(type, at) { const e = ball({}); e.typeId = type; e.location = at; e.impulse = null; e.setRotation = () => { }; e.applyImpulse = (v) => { e.impulse = v; }; spawned.push(e); return e; } };
const angler = { id: "p", location: { x: 4, y: 64, z: 0 } };
const caught = L.onFishingSuccess(angler, sea, { x: 0.4, y: 62.7, z: 0.6 }, "cobblemon:poke_rod", 0);
check("cl: a reel brings up a Loot Ball by the bobber", caught && spawned.length === 1 && spawned[0].typeId === L.BALL && Math.floor(spawned[0].location.y) === 62 && L.dataId(spawned[0]).startsWith("cobbleloots:loot_ball/"));
check("cl: flung towards the player, with its despawn time", caught?.impulse?.x > 0 && L.despawnAt(caught) > 0);
L.SETTINGS.fishing_chance = 0.01;
L.SETTINGS.fishing_disabled_dimensions = ["minecraft:overworld"];
check("cl: none from a dimension fishing is off in", L.onFishingSuccess(angler, sea, { x: 0, y: 62, z: 0 }, "cobblemon:poke_rod", 0) === undefined);
L.SETTINGS.fishing_disabled_dimensions = [];
// the rising item: the core's display.icon picks the holder's icon, which is tagged so the core's sweep leaves it
const risen = [];
L.useIcons(async () => ({ index: 7, block: 0 }));
const shown = ball({ "cl:data": "cobbleloots:loot_ball/poke" });
shown.dimension.spawnEntity = (type, at) => { const tags = [], props = {}, events = [];
    const h = { typeId: type, location: at, isValid: true, tags, props, events, addTag: (t) => tags.push(t), triggerEvent: (n) => events.push(n), setProperty: (k, v) => { props[k] = v; } };
    risen.push(h); return h; };
L.setContents(shown, stack("cobblemon:poke_ball", 2));
L.tryOpen({ ...player, id: "r" }, shown);
await new Promise((r) => setImmediate(r));
check("cl: the item rises in the core's holder, three quarters, kept from the core's sweep", risen.length === 1 && risen[0].typeId === "cobblemon:display_case_item" && risen[0].events[0] === "cobblemon:small"
    && risen[0].tags.includes("cobblemon:display_kept") && risen[0].props["cobblemon:display_index"] === 7, JSON.stringify(risen[0] ?? {}));
const main = readFileSync(new URL(`${BP}/scripts/main.js`, root), "utf-8");
check("cl: main.js starts it, registers the spot and the command, and its settings event", /cl\.start\(\)/.test(main) && /cl\.registerComponents/.test(main) && /cl\.registerCommands/.test(main)
    && main.includes("${ns}:cobbleloots_config"));
check("cl: the licence", readFileSync(new URL(`${BP}/COBBLELOOTS_LICENSE.txt`, root), "utf-8").includes("Copyright (c) 2026 Ripio (@ResistorCat)"));

// Discovery comes from lifecycle events between occasional dimension scans.
{
    const { world, system } = await import("@minecraft/server");
    const before = world.beforeEvents, after = world.afterEvents, dimension = world.getDimension;
    const run = system.run, every = system.runInterval, tick = system.currentTick, time = clock.ticks;
    const listeners = {};
    const capture = () => new Proxy({}, { get: (_, event) => ({ subscribe(fn) { listeners[event] = fn; } }) });
    let scans = 0, step;
    try {
        world.afterEvents = capture();
        world.beforeEvents = capture();
        system.run = () => 0;
        system.runInterval = (fn, n) => { if (n === 2) step = fn; };
        world.getDimension = () => ({ getEntities() { scans++; return []; } });
        L.start();
        clock.ticks = 100;
        step();
        const cold = scans;
        const expired = ball({ "cl:despawn": 50 }), unloaded = ball({ "cl:despawn": 20 });
        listeners.entitySpawn({ entity: expired });
        listeners.entityLoad({ entity: unloaded });
        listeners.entityRemove({ removedEntity: unloaded });
        step();
        check("cl: only a loaded ball expires, without another scan", cold > 0 && scans === cold && expired.removed && !unloaded.removed);
        listeners.entityLoad({ entity: unloaded });
        step();
        check("cl: reloading a ball resumes expiry checks", unloaded.removed && scans === cold);
        system.currentTick += 100;
        step();
        check("cl: periodic reconciliation picks up missed events", scans === 2 * cold);
    } finally {
        system.run = run; system.runInterval = every; system.currentTick = tick; clock.ticks = time;
        world.afterEvents = after; world.beforeEvents = before; world.getDimension = dimension;
    }
}
