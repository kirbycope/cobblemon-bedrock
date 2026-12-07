// scripts/alpha_project.js (Cobblemon Alpha Project): the level ranges, the alpha for a biome, the spawn roll and spot,
// the boosts, the herd, the despawn rule, the settings, main.js's spawning of an alpha and its herd, the spawner block
// and /alphaspawn, and what port.py writes for it
import { M, D, check, mod, mon, flush } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const A = await mod("alpha_project.js");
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
    check("a misspelt alpha spawns nothing, as AlphaGenerator returns null", M.apSpawnAlpha(Object.keys(A.ALPHAS).find((k) => !A.ALPHAS[k].t), { spawnEntity: () => { throw new Error("spawned"); } }, { x: 0, y: 0, z: 0 }, true) === null);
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
    const tutor = Object.keys((await mod("alpha_project_data.js")).AP_TUTOR_MOVES)[0];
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

// --- main.js: an alpha and its herd ----------------------------------------------------------------------------------
function fake(typeId) {
    const e = mon(typeId).entity, tags = new Set(), events = [];
    e.isProxy = false;   // a world entity, not a party slot's stand-in
    e.addTag = (t) => tags.add(t); e.hasTag = (t) => tags.has(t); e.getTags = () => [...tags]; e.triggerEvent = (ev) => events.push(ev);
    e.events = events;
    return e;
}
{
    const spawned = [];
    const dim = { spawnEntity(t, pos) { const e = fake(t); e.at = pos; spawned.push(e); return e; } };
    const key = Object.keys(A.ALPHAS).find((k) => A.ALPHAS[k].h.length >= 2 && A.ALPHAS[k].h.every(([t]) => t) && A.ALPHAS[k].lv === "50-60");
    const alpha = M.apSpawnAlpha(key, dim, { x: 10, y: 64, z: -5 }, true);
    flush();
    const herd = spawned.slice(1);
    check("the alpha comes at the spot's centre, tagged for the despawner and kept as a command's", alpha && alpha.at.x === 10.5 && alpha.at.z === -4.5
        && alpha.hasTag(A.TAG) && alpha.hasTag("cobblemon:commanded"));
    const level = alpha.getDynamicProperty("cobblemon:level");
    check("it is one of Cobblemon's alphas at its file's level", M.isAlpha(alpha) && level >= 50 && level < 60, String(level));
    const ivs = JSON.parse(alpha.getDynamicProperty("cobblemon:ivs"));
    check("with three IVs at 31 at the least", Object.values(ivs).filter((v) => v === 31).length >= 3);
    const moves = JSON.parse(alpha.getDynamicProperty("cobblemon:moves")), tutor = (await mod("alpha_project_data.js")).AP_TUTOR_MOVES[alpha.typeId] ?? [];
    check("and a tutor move among its moves", !tutor.length || moves.some((m) => tutor.includes(m)), moves.join());
    check("its herd of four, each of its members, at their level, following it", herd.length === 4 && herd.every((m) => A.ALPHAS[key].h.some(([t]) => t === m.typeId))
        && herd.every((m) => m.getDynamicProperty(A.ALPHA_ID) === alpha.id && m.hasTag(A.TAG) && m.events.includes("cobblemon:ap_herd_follow") && !M.isAlpha(m)));
    const none = [];
    M.apSpawnAlpha(key, { spawnEntity(t, pos) { const e = fake(t); none.push(e); return e; } }, { x: 0, y: 64, z: 0 }, false);
    flush();
    check("without the herd, only the alpha", none.length === 1);
}

// --- main.js: the spawner, the block, the command and the pack -------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("the timed spawner counts down secondsBetweenSpawns and stops with doAlphaSpawning off", main.includes("if (alphaProject.SETTINGS.doAlphaSpawning) apAttemptSpawn();"));
    check("a herd member runs while its alpha battles", main.includes('m.triggerEvent(flee ? "cobblemon:ap_herd_flee" : "cobblemon:ap_herd_calm")'));
    check("the despawner holds its alphas and herds to the AlphaDespawner's rule", main.includes("alphaProject.shouldDespawn(age, busy.has(e.id), near)"));
    check("their level is their file's: the alpha level matching passes them by", main.includes("e.hasTag(alphaProject.TAG) || battleOf(e)"));
    check("/alphaspawn and the settings event", main.includes('add("alphaspawn"') && main.includes('"cobblemon:alpha_project_config"') && main.includes("alphaProject.loadSettings()"));
    check("the spawner block's component", main.includes('registerCustomComponent("cobblemon:alpha_spawner"'));
    const bp = "development_behavior_packs/cobblemon/";
    const block = JSON.parse(read(bp + "blocks/alpha_spawner.json"))["minecraft:block"];
    check("the Alpha Spawner ticks every 40 ticks and drops nothing", block.components["minecraft:tick"].interval_range[0] === 40 && !block.components["minecraft:loot"]
        && read("development_resource_packs/cobblemon/texts/en_US.lang").includes("tile.cobblemon:alpha_spawner.name=Alpha Spawner"));
    check("the two dens, each with its rule", ["plains_den", "alpha_den_underground"].every((n) => existsSync(new URL(`${bp}structures/cobblemon/alpha_project_${n}.mcstructure`, root))
        && existsSync(new URL(`${bp}feature_rules/alpha_project_${n}_rule.json`, root))));
    const rule = JSON.parse(read(bp + "feature_rules/alpha_project_plains_den_rule.json"))["minecraft:feature_rules"];
    check("a den is tried once in each 35 by 35 chunk cell", rule.distribution.scatter_chance.denominator === 1225);
    const venusaur = JSON.parse(read(bp + "entities/0001_bulbasaur.behavior.json"))["minecraft:entity"];
    check("a herd member's species can follow and flee, and a catch takes both away", venusaur.component_groups["cobblemon:ap_herd_follower"] && venusaur.component_groups["cobblemon:ap_herd_fleeing"]
        && venusaur.events["cobblemon:caught"].remove.component_groups.includes("cobblemon:ap_herd_follower"));
    check("the mod's licence notice ships with the pack", read(bp + "ALPHA_PROJECT_LICENSE.txt").includes("Cudzer") && read(bp + "ALPHA_PROJECT_LICENSE.txt").includes("MIT License"));
}
