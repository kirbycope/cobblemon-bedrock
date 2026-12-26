// Alpha Project, an add-on in its own packs (development_*_packs/cobblemonalphas): alpha_project.js's rules (the level
// ranges, the alpha for a biome, the spawn roll and spot, the boosts, the herd, the despawn rule, the settings), main.js
// through Cobblemon's API (the alpha and its herd through pokemon.spawn, pokemon.get and pokemon.edit, the herd's flight,
// the despawner through pokemon.despawn, a catch with retainAlphaStatus off, the spawner block), what the core keeps for
// it (the tags and the follow and flee groups on every species) and the add-on's packs
import { M, D, check, mod, mon, flush, addonMod, startAddon } from "../harness.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { world } from "@minecraft/server";

const EX = !!process.env.COBBLEMON_EX;
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
await startAddon("cobblemonalphas");
const A = await own("cobblemonalphas", "alpha_project.js");
const XM = await own("cobblemonalphas", "main.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...A.SETTINGS, ...over });
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

// --- the data --------------------------------------------------------------------------------------------------------
{
    const all = Object.values(A.ALPHAS);
    check("the mod's 361 alphas, 24 of them underground", all.length === 361 && all.filter((a) => a.u).length === 24, `${all.length}`);
    // but for the mod's own misspellings (elektross, politoad), which PokemonSpecies.getByName cannot find either
    check("each alpha is a species the port has, but for the two the mod misspells", all.filter((a) => !(a.t && D.POKEMON[a.t])).map((a) => a.s).sort().join() === "elektross,politoad",
        all.filter((a) => !a.t).map((a) => a.s).join());
    check("an alpha's biomes are Bedrock's names (Java's snowy_plains is ice_plains, dark_forest roofed_forest)",
        A.ALPHAS.alpha_absol.b.includes("minecraft:plains") && all.some((a) => a.b.includes("minecraft:roofed_forest"))
        && all.every((a) => a.b.every((b) => /^minecraft:[a-z_]+$/.test(b))));
    check("a biome id Java 1.21.1 does not have is left out, as it never matches there",
        !all.some((a) => a.b.some((b) => ["minecraft:old_growth_birth_forest", "minecraft:basalt_delta", "minecraft:pale_garden", "minecraft:mushroom_field"].includes(b))));
    check("a herd member whose name is no species (the mod's own misspellings) is null", all.some((a) => a.h.some(([t]) => t === null)));
}

// --- levels ----------------------------------------------------------------------------------------------------------
check("an alpha's \"50-60\" is 50 to 59, max left out as Random.nextInt does", A.alphaLevel("50-60", () => 0) === 50 && A.alphaLevel("50-60", () => 0.99999) === 59);
check("a single number is that level", A.alphaLevel("42", () => 0.5) === 42);
check("anything else is 40 to 49", A.alphaLevel("1-2-3", () => 0) === 40 && A.alphaLevel("1-2-3", () => 0.99999) === 49);
check("a herd member's range likewise, and 10 to 24 when it is not one", A.herdLevel("15-20", () => 0.99999) === 19 && A.herdLevel("30", () => 0) === 10 && A.herdLevel("x", () => 0.99999) === 24);

// --- the alpha for a biome -------------------------------------------------------------------------------------------
{
    const plains = A.alphasFor("minecraft:plains", false);
    check("a biome's surface alphas", plains.includes("alpha_absol") && plains.every((k) => !A.ALPHAS[k].u));
    check("one of them is picked", plains.includes(A.pickAlpha("minecraft:plains", false, () => 0.5)));
    const anySurface = A.pickAlpha("minecraft:nowhere", false, () => 0), anyUnder = A.pickAlpha("minecraft:nowhere", true, () => 0);
    check("a biome no alpha lists gets any surface alpha, or any underground one under the sky", !A.ALPHAS[anySurface].u && A.ALPHAS[anyUnder].u);
    check("/alphaspawn random is a surface alpha; a name finds its species, any case", !A.ALPHAS[A.randomAlpha(() => 0.3)].u && A.alphaNamed("ABSOL") === "alpha_absol" && A.alphaNamed("nope") === null);
}

// --- the spawner -----------------------------------------------------------------------------------------------------
check("the chance is 1%, and 2% more for each player past the one required", Math.abs(A.spawnChance(1, S()) - 0.01) < 1e-9 && Math.abs(A.spawnChance(3, S()) - 0.05) < 1e-9);
{
    const p = ["a", "b", "c"];
    check("\"world\" tries a random player ten times", A.attemptOrder(p, S(), () => 0.5).length === 10 && A.attemptOrder(p, S(), () => 0.5).every((x) => x === "b"));
    check("\"player\" tries each player in turn on every attempt", A.attemptOrder(p, S({ spawnBehavior: "player" })).length === 30);
    check("too few players online tries nothing", A.attemptOrder([], S()).length === 0 && A.attemptOrder(p, S({ requiredPlayerAmount: 4 })).length === 0);
}
{
    const c = A.spawnColumn({ x: 0.5, y: 70.9, z: 0.5 }, S(), seq(0, 0));
    check("the spot is 30 blocks off at the least, at the player's height, truncated", c.x === 30 && c.y === 70 && c.z === 0);
    const far = A.spawnColumn({ x: 0, y: 64, z: 0 }, S(), seq(0.99999, 0.25));
    check("and 60 at the most", Math.abs(Math.hypot(far.x, far.z) - 60) < 1.5);
    const ground = (top) => (y) => y > top;   // air above the ground's top block
    check("from above the ground the spot walks down to the first air over it", A.settle(80, ground(63), -64, 319) === 64);
    check("from inside the ground it walks up to it", A.settle(40, ground(63), -64, 319) === 64);
    check("out of the world's bounds there is none", A.settle(80, () => true, -64, 319) === null);
    check("not over lava, fire or a cactus, and between y -50 and 200", A.safeSpot(64, "minecraft:grass_block") && !A.safeSpot(64, "minecraft:lava")
        && !A.safeSpot(64, "minecraft:cactus") && !A.safeSpot(-50, "minecraft:stone") && !A.safeSpot(200, "minecraft:stone"));
    check("the announcement, with the coordinates only when asked", A.announcement({ x: 1, y: 2, z: 3 }, S()) === "An Alpha Pokemon has spawned near somebody!"
        && A.announcement({ x: 1, y: 2, z: 3 }, S({ showCoordinatesInAnnouncement: true })) === "An Alpha Pokemon has spawned near somebody! (1, 2, 3)");
}

// --- the boosts ------------------------------------------------------------------------------------------------------
{
    const ivs = { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 };
    const out = A.maximizeIvs(ivs, 3, () => 0);
    check("three different IVs go to 31, the rest stay", Object.values(out).filter((v) => v === 31).length === 3 && out.spa === 4 && out.spd === 5 && out.spe === 6 && ivs.hp === 1);
    const tutor = Object.keys((await own("cobblemonalphas", "alpha_project_data.js")).AP_TUTOR_MOVES)[0];
    const moves = ["tackle", "growl"];
    const swapped = A.withTutorMove(moves, tutor, seq(0, 0)), added = A.withTutorMove(moves, tutor, seq(0.9, 0));
    check("a tutor move takes a random slot of four, added when the slot is empty", swapped.length === 2 && swapped[0] !== "tackle" && added.length === 3 && added[1] === "growl");
    check("a species with no tutor moves keeps its moves", A.withTutorMove(moves, "cobblemon:nobody") === moves);
    check("a hidden ability when the roll is 0.6 or more", A.hiddenAbility(["chlorophyll"], seq(0.6, 0)) === "chlorophyll" && A.hiddenAbility(["chlorophyll"], () => 0.59) === null && A.hiddenAbility([], () => 0.9) === null);
    check("shiny at 1 in 4096", A.shinyRoll(S(), () => 1 / 4097) && !A.shinyRoll(S(), () => 1 / 4096));
}

// --- the herd and the despawner --------------------------------------------------------------------------------------
{
    const key = Object.keys(A.ALPHAS).find((k) => A.ALPHAS[k].h.length && A.ALPHAS[k].h.every(([t]) => t));
    const draws = A.herdDraws(key, () => 0);
    check("a herd is four drawn from the alpha's members", draws.length === 4 && draws.every(([t]) => t === A.ALPHAS[key].h[0][0]));
    const bad = Object.keys(A.ALPHAS).find((k) => A.ALPHAS[k].h[0]?.[0] === null);
    check("a misspelt member stops the herd there, as spawnHerdPokemon returns", !bad || A.herdDraws(bad, () => 0).length === 0);
    check("an alpha with no herd has none", A.herdDraws("alpha_absol").length === 0);
    check("kept for the spawn interval, 6000 ticks", !A.shouldDespawn(5999, false, 999, S()) && A.shouldDespawn(6000, false, 999, S()));
    check("then gone with no player nearer than 30, unless it is busy", !A.shouldDespawn(9000, false, 29, S()) && A.shouldDespawn(9000, false, 30, S()) && !A.shouldDespawn(9000, true, 999, S()));
}

// --- the settings ----------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("a setting is changed and kept", A.configure("secondsBetweenSpawns 60", {}, save).includes("now 60") && saved.secondsBetweenSpawns === 60 && A.SETTINGS.secondsBetweenSpawns === 60);
    check("the behaviour is a word", A.configure("spawnBehavior player", { ...saved }, save).includes("now player"));
    check("reset puts them back", A.configure("reset", { ...saved }, save).includes("back to its default") && A.SETTINGS.secondsBetweenSpawns === 300 && A.SETTINGS.spawnBehavior === "world");
}

// --- main.js: an alpha and its herd, through pokemon.spawn, pokemon.get and pokemon.edit ------------------------------------
const ticks = async (n = 20) => { for (let k = 0; k < n; k++) { flush(); await new Promise((r) => setImmediate(r)); } };
function fake(typeId) {
    const e = mon(typeId).entity, tags = new Set(), events = [];
    e.isProxy = false;   // a world entity, not a party slot's stand-in
    e.addTag = (t) => tags.add(t); e.hasTag = (t) => tags.has(t); e.getTags = () => [...tags]; e.triggerEvent = (ev) => events.push(ev);
    e.events = events;
    return e;
}
const spawned = [];
const dim = { id: "minecraft:overworld", spawnEntity(t, pos) { const e = fake(t); e.at = pos; e.location = pos; e.dimension = dim; spawned.push(e); return e; } };
const saved = { getDimension: world.getDimension, getEntity: world.getEntity, getPlayers: world.getPlayers };
world.getDimension = () => dim;
world.getEntity = (x) => spawned.find((e) => e.id === x);
{
    check("a misspelt alpha spawns nothing, as AlphaGenerator returns null", await XM.spawnAlpha(Object.keys(A.ALPHAS).find((k) => !A.ALPHAS[k].t), "overworld", { x: 0, y: 0, z: 0 }, true) === null && !spawned.length);
    const key = Object.keys(A.ALPHAS).find((k) => A.ALPHAS[k].h.length >= 2 && A.ALPHAS[k].h.every(([t]) => t) && A.ALPHAS[k].lv === "50-60");
    const going = XM.spawnAlpha(key, "overworld", { x: 10, y: 64, z: -5 }, true);
    await ticks();
    const id = await going, alpha = spawned[0], herd = spawned.slice(1);
    check("the alpha comes through pokemon.spawn at the spot's centre, kept as a command's", alpha?.id === id && alpha.at.x === 10.5 && alpha.at.z === -4.5 && alpha.hasTag("cobblemon:commanded"));
    check("tagged for the despawner, to keep its level, for Cobblemon's despawner to leave and for its herd to follow",
        [A.TAG, XM.KEEP_LEVEL, XM.OWN_DESPAWN, XM.LEADER].every((t) => alpha.hasTag(t)));
    const level = alpha.getDynamicProperty("cobblemon:level");
    check("it is one of Cobblemon's alphas at its file's level", M.isAlpha(alpha) && level >= 50 && level < 60, String(level));
    const ivs = JSON.parse(alpha.getDynamicProperty("cobblemon:ivs") ?? "{}");
    check("with three IVs at 31 at the least, through pokemon.edit", Object.values(ivs).filter((v) => v === 31).length >= 3, JSON.stringify(ivs));
    const moves = JSON.parse(alpha.getDynamicProperty("cobblemon:moves")), tutor = (await own("cobblemonalphas", "alpha_project_data.js")).AP_TUTOR_MOVES[alpha.typeId] ?? [];
    check("and a tutor move among its moves", !tutor.length || moves.some((m) => tutor.includes(m)), moves.join());
    check("its herd of four, each of its members, at their level, following it", herd.length === 4 && herd.every((m) => A.ALPHAS[key].h.some(([t]) => t === m.typeId))
        && herd.every((m) => m.getDynamicProperty(A.ALPHA_ID) === alpha.id && m.hasTag(A.TAG) && m.hasTag(XM.OWN_DESPAWN) && !m.hasTag(XM.LEADER)
            && m.events.includes("cobblemon:herd_lead") && m.events.includes("cobblemon:api_follow") && !M.isAlpha(m)));
    spawned.length = 0;
    const alone = XM.spawnAlpha(key, "overworld", { x: 0, y: 64, z: 0 }, false);
    await ticks(); await alone;
    check("without the herd, only the alpha", spawned.length === 1);

    // the herd runs while its alpha battles, and the despawner
    spawned.length = 0;
    const again = XM.spawnAlpha(key, "overworld", { x: 0, y: 64, z: 0 }, true);
    await ticks(); await again;
    const [lead, ...members] = spawned, calls = [], request = XM.api.request.bind(XM.api);
    let fighting = true;
    XM.api.request = async (op, args) => {
        calls.push([op, args]);
        if (op === "pokemon.get" && args.entity === lead.id) return { inBattle: fighting, owner: null };
        if (op === "pokemon.despawn") return true;
        return request(op, args);
    };
    const inDim = (list) => ({ ...dim, getEntities: () => list.filter((e) => e.isValid) });
    world.getDimension = (d) => inDim(d.endsWith("overworld") ? spawned : []);
    world.getPlayers = () => [{ dimension: { id: "minecraft:overworld" }, location: { x: 5, y: 64, z: 0 } }];
    await XM.tickHerds();
    check("a herd member runs while its alpha battles", members.every((m) => m.events.includes("cobblemon:api_flee")));
    fighting = false;
    await XM.tickHerds();
    check("and stops once it does not", members.every((m) => m.events.includes("cobblemon:api_calm")));
    check("none goes before the spawn interval, nor with a player near", !calls.some(([op]) => op === "pokemon.despawn"));
    A.configure("secondsBetweenSpawns 0", {}, () => { });
    await XM.tickHerds();
    check("past it, not while a player is within 30 blocks", !calls.some(([op]) => op === "pokemon.despawn"));
    world.getPlayers = () => [];
    await XM.tickHerds();
    check("and with none, each goes through pokemon.despawn", calls.filter(([op]) => op === "pokemon.despawn").length === spawned.length);

    // retainAlphaStatus off: a caught alpha of this pack's is one no more
    calls.length = 0;
    XM.api.request = async (op, args) => { calls.push([op, args]); return op === "pokemon.get" ? { alpha: true } : true; };
    await XM.captured({ entity: lead.id, player: "p1", pid: 2 });
    check("a caught alpha stays one while retainAlphaStatus is on", !calls.length);
    A.configure("retainAlphaStatus false", {}, () => { });
    await XM.captured({ entity: "someone-else", player: "p1", pid: 2 });
    check("an alpha this pack did not spawn is left alone", !calls.length);
    await XM.captured({ entity: lead.id, player: "p1", box: 3, slot: 7 });
    check("off, its alpha is no more, wherever the catch went", calls.some(([op, a]) => op === "pokemon.edit" && a.owner === "p1" && a.box === 3 && a.slot === 7 && a.set.alpha === false));
    A.configure("reset", {}, () => { });
    XM.api.request = request;

    // the Alpha Spawner block
    spawned.length = 0;
    world.getDimension = () => dim;
    const block = (mode) => { const b = { dimension: { ...dim, getPlayers: () => [{ getGameMode: () => mode }], getBiome: () => ({ id: "minecraft:plains" }) },
        location: { x: 4, y: 70, z: 4 }, type: "cobblemonalphas:alpha_spawner", setType(t) { b.type = t; } }; return b; };
    const creative = block("Creative");
    XM.spawnerTick(creative); await ticks();
    check("the Alpha Spawner waits for a player not in creative or spectator", creative.type !== "minecraft:air" && !spawned.length);
    const survival = block("Survival");
    XM.spawnerTick(survival); await ticks();
    check("then turns into an alpha of its biome where it stood", survival.type === "minecraft:air" && spawned[0] && M.isAlpha(spawned[0]) && spawned[0].at.x === 4.5
        && A.alphasFor("minecraft:plains", false).some((k) => A.ALPHAS[k].t === spawned[0].typeId));
}
Object.assign(world, saved);

// --- the core: the tags and ops it keeps for the add-on, and the follow and flee groups on every species -------------------
{
    const core = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("the core carries none of Alpha Project's code now", EX || !/alphaProject|alpha_project/.test(core));
    check("an alpha with cobblemon:keep_level keeps its level, cobblemon:own_despawn is left to its add-on, and pokemon.despawn takes one away",
        EX || (core.includes(`KEEP_LEVEL = "${XM.KEEP_LEVEL}", OWN_DESPAWN = "${XM.OWN_DESPAWN}"`) && core.includes("if (e.hasTag(KEEP_LEVEL)) continue;") && core.includes('"pokemon.despawn":')));
    const bulbasaur = JSON.parse(read("development_behavior_packs/cobblemon/entities/0001_bulbasaur.behavior.json"))["minecraft:entity"];
    const follow = bulbasaur.component_groups["cobblemon:api_follower"]?.["minecraft:behavior.follow_mob"];
    check("every species can follow a wild leader tagged cobblemon:api_leader, and flee", follow?.filters.all_of[0].value === "cobblemon:api_leader" && bulbasaur.component_groups["cobblemon:api_fleeing"]
        && ["api_follow", "api_unfollow", "api_flee", "api_calm"].every((ev) => bulbasaur.events[`cobblemon:${ev}`]));
    check("a catch takes both away", ["cobblemon:api_follower", "cobblemon:api_fleeing"].every((g) => bulbasaur.events["cobblemon:caught"].remove.component_groups.includes(g)));
    // follow_mob looks no further than the follow range, 16 by default: a herd member 17 blocks off never came (9 Dec 2026)
    const BP = "development_behavior_packs/", short = [];
    for (const pack of readdirSync(new URL(`../../../${BP}`, import.meta.url))) {
        const dir = new URL(`../../../${BP}${pack}/entities/`, import.meta.url);
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir).filter((n) => n.endsWith(".behavior.json"))) {
            const g = JSON.parse(read(`${BP}${pack}/entities/${f}`))["minecraft:entity"].component_groups?.["cobblemon:api_follower"];
            if (g && !(g["minecraft:follow_range"]?.value >= g["minecraft:behavior.follow_mob"].search_range)) short.push(`${pack}/${f}`);
        }
    }
    check("a follower sees as far as it searches: the group's follow range is the 24-block search range", follow?.search_range === 24 && !short.length, short.slice(0, 3).join(", "));
}

// --- the add-on's packs ----------------------------------------------------------------------------------------------
{
    const bp = "development_behavior_packs/cobblemonalphas/", rp = "development_resource_packs/cobblemonalphas/";
    const main = read(bp + "scripts/main.js");
    check("/alphaspawn, the settings and the spawn round under the add-on's namespace", main.includes("`${ns}:alphaspawn`") && main.includes("`${ns}:alpha_project_config`") && main.includes("`${ns}:alpha_project_spawn`"));
    const block = JSON.parse(read(bp + "blocks/alpha_spawner.json"))["minecraft:block"];
    check("the Alpha Spawner keeps its id, ticks every 40 ticks through the add-on's component and drops nothing", block.description.identifier === "cobblemon:alpha_spawner"
        && block.components["minecraft:tick"].interval_range[0] === 40 && "cobblemonalphas:alpha_spawner" in block.components && !block.components["minecraft:loot"]
        && main.includes('registerCustomComponent("cobblemonalphas:alpha_spawner"') && read(rp + "texts/en_US.lang").includes("tile.cobblemon:alpha_spawner.name=Alpha Spawner")
        && JSON.parse(read(rp + "textures/terrain_texture.json")).texture_data[block.components["minecraft:material_instances"]["*"].texture]);
    check("the two dens, each with its rule", ["plains_den", "alpha_den_underground"].every((n) => existsSync(new URL(`${bp}structures/cobblemon/alpha_project_${n}.mcstructure`, root))
        && existsSync(new URL(`${bp}feature_rules/alpha_project_${n}_rule.json`, root))));
    const rule = JSON.parse(read(bp + "feature_rules/alpha_project_plains_den_rule.json"))["minecraft:feature_rules"];
    check("a den is tried once in each 35 by 35 chunk cell", rule.distribution.scatter_chance.denominator === 1225);
    check("the mod's licence notice ships with the pack", read(bp + "ALPHA_PROJECT_LICENSE.txt").includes("Cudzer") && read(bp + "ALPHA_PROJECT_LICENSE.txt").includes("MIT License"));
    const manifest = JSON.parse(read(bp + "manifest.json"));
    check("its manifests: the script module and a version", manifest.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js") && JSON.parse(read(rp + "manifest.json")).header.version);
    if (!EX) check("the core's packs have none of it", !existsSync(new URL("development_behavior_packs/cobblemon/blocks/alpha_spawner.json", root))
        && !existsSync(new URL("development_behavior_packs/cobblemon/structures/cobblemon/alpha_project_plains_den.mcstructure", root)));
}
