// Cobblemon Repel, an add-on in its own packs (development_*_packs/cobblemonrepel): the three Repels' reach, the game
// rules, the placed Repels kept by region, the zones Cobblemon is told (rule.spawn_exclusion) and that Cobblemon's check
// of them vetoes exactly what the mod's did, where main.js checks, the tooltip, the check in the air, the placement turn,
// the add-on's own main.js, and the port's outputs
import { check, mod, addonMod } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const R = await addonMod("cobblemonrepel", "repel.js");
const host = await mod("api_host.js");   // the core's, as main.js started it
const core = globalThis[Symbol.for("cobblemon-api")];
// Cobblemon told the zones for these Repels, under the rules as they stand
const tellCore = (repels) => core.request("cobblemonrepel", "rule.spawn_exclusion", {
    zones: R.zonesOf(repels, R.rule("repelRange"), R.rule("superRepelRangeMultiplier"), R.rule("maxRepelRangeMultiplier")) });
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the packs read are build/ex's

// a dimension whose blocks are a map of "x,y,z" -> type; an unlisted spot is air, a spot in `unloaded` throws
function dimension(id = "minecraft:overworld", blocks = {}, unloaded = new Set()) {
    return { id, getBlock: ({ x, y, z }) => { const k = `${x},${y},${z}`; if (unloaded.has(k)) throw new Error("unloaded"); return { typeId: blocks[k] ?? "minecraft:air" }; } };
}
const reset = () => { for (const name of Object.keys(R.RULES)) R.setRule(name, R.RULES[name][0]); };
const place = (dim, x, y, z, id) => { dim.blocks ??= {}; R.noteRepel(dim.id, { x, y, z }, R.LEVELS[id]); };

// --- the reach -----------------------------------------------------------------------------------------------------------
{
    const at = { x: 0, y: 64, z: 0 };
    check("a Repel covers less than 32 each way: 31 off is covered, 32 is not",
        R.repelCovers([[31, 64, -31, 1]], at, 32, 2) && !R.repelCovers([[32, 64, 0, 1]], at, 32, 2) && !R.repelCovers([[0, 96, 0, 1]], at, 32, 2));
    check("a Super Repel covers less than 64 each way, height too",
        R.repelCovers([[63, 127, 63, 2]], at, 32, 2) && !R.repelCovers([[64, 64, 0, 2]], at, 32, 2) && !R.repelCovers([[0, 128, 0, 2]], at, 32, 2));
    check("a Max Repel covers whatever it was found in, at any height", R.repelCovers([[96, 300, -96, 3]], at, 32, 2));
    check("nothing found, nothing covered", !R.repelCovers([], at, 32, 2));
}

// --- the rules -----------------------------------------------------------------------------------------------------------
reset();
check("the rules start at the mod's defaults: 32, 2 and 3", R.rule("repelRange") === 32 && R.rule("superRepelRangeMultiplier") === 2 && R.rule("maxRepelRangeMultiplier") === 3);
R.setRule("repelRange", 10);
check("a rule set is kept in the world", R.rule("repelRange") === 10 && world.getDynamicProperty("cobblemonrepel:rule_reperange") === undefined
    && world.getDynamicProperty("cobblemonrepel:rule_repelrange") === 10);
R.setRule("repelRange", 32);
check("a rule set back to its default is not stored", world.getDynamicProperty("cobblemonrepel:rule_repelrange") === undefined);
{
    const added = {}, said = [];
    const add = (name, what, mandatory, optional, run) => { added[name] = run; };
    const ok = (m) => ({ ok: true, m }), bad = (m) => ({ ok: false, m }), later = (fn) => fn();
    R.registerRepelCommands(add, ok, bad, later, { Integer: "int" });
    check("a command for each rule, by its name in lower case", Object.keys(added).sort().join() === "maxrepelrangemultiplier,repelrange,superrepelrangemultiplier");
    check("with no value it shows the rule", added.repelrange({}).m === "repelRange = 32");
    check("a value past the bounds is refused (0 to 512, 1 to 10)", !added.repelrange({}, 513).ok && !added.repelrange({}, -1).ok
        && !added.superrepelrangemultiplier({}, 0).ok && !added.maxrepelrangemultiplier({}, 11).ok && R.rule("repelRange") === 32);
    check("a value in them is set", added.maxrepelrangemultiplier({}, 4).ok && R.rule("maxRepelRangeMultiplier") === 4);
    reset();
}

// --- the Repels placed, and the veto -------------------------------------------------------------------------------------
{
    reset();
    const blocks = { "100,64,100": R.REPEL, "700,70,100": R.SUPER_REPEL };
    const dim = dimension("minecraft:overworld", blocks);
    R.noteRepel(dim.id, { x: 100, y: 64, z: 100 }, 1);
    R.noteRepel(dim.id, { x: 700, y: 70, z: 100 }, 2);
    check("a Repel is kept in its 512-block region", JSON.parse(world.getDynamicProperty("cobblemonrepel:at_overworld_0_0")).length === 1
        && JSON.parse(world.getDynamicProperty("cobblemonrepel:at_overworld_1_0")).length === 1);
    check("noting one again does not double it", (R.noteRepel(dim.id, { x: 100, y: 64, z: 100 }, 1), JSON.parse(world.getDynamicProperty("cobblemonrepel:at_overworld_0_0")).length === 1));
    check("the square search reaches across regions", R.repelsInSquare(dim.id, { x: 520, y: 64, z: 100 }, 200).length === 1 && R.repelsInSquare(dim.id, { x: 400, y: 64, z: 100 }, 300).length === 2);
    check("a spawn 31 blocks from a Repel is cancelled, 32 is not", R.isRepelNearby(dim, { x: 131, y: 64, z: 100 }) && !R.isRepelNearby(dim, { x: 132, y: 64, z: 100 }));
    check("a spawn 63 blocks from a Super Repel is cancelled", R.isRepelNearby(dim, { x: 637, y: 64, z: 100 }) && !R.isRepelNearby(dim, { x: 636, y: 64, z: 100 }));
    check("another dimension is not the overworld", !R.isRepelNearby(dimension("minecraft:nether", blocks), { x: 100, y: 64, z: 100 }));
    await tellCore([[dim.id, [100, 64, 100, 1]]]);
    check("Cobblemon tests the block under the Pokemon: a spawn at 96 stands on 95, 31 above the Repel", host.spawnExcluded(dim, { x: 100.5, y: 96, z: 100.5 })
        && !host.spawnExcluded(dim, { x: 100.5, y: 97, z: 100.5 }));
    check("and only in the zone's dimension", !host.spawnExcluded({ id: "minecraft:nether" }, { x: 100.5, y: 65, z: 100.5 }));
    R.setRule("repelRange", 0);
    check("a range of 0 turns the Repels off: no zones", R.zonesOf([[dim.id, [100, 64, 100, 3]]], 0, 2, 3).length === 0);
    await core.request("cobblemonrepel", "rule.spawn_exclusion", { clear: true });
    check("zones cleared, nothing is excluded", !host.spawnExcluded(dim, { x: 100.5, y: 65, z: 100.5 }));
    reset();
    delete blocks["100,64,100"];
    check("a Repel no longer there is forgotten when a check finds its block", !R.isRepelNearby(dim, { x: 101, y: 64, z: 100 })
        && world.getDynamicProperty("cobblemonrepel:at_overworld_0_0") === undefined);
    // a Max Repel in a chunk that is not loaded still counts, as the storage reads it from the save
    const far = dimension("minecraft:overworld", {}, new Set(["2000,64,2000"]));
    R.noteRepel(far.id, { x: 2000, y: 64, z: 2000 }, 3);
    check("a Max Repel covers 96 across, at any height, unloaded or not", R.isRepelNearby(far, { x: 2096, y: 300, z: 1904 }) && !R.isRepelNearby(far, { x: 2097, y: 64, z: 2000 }));
    R.setRule("superRepelRangeMultiplier", 5);
    check("the square is repelRange times the larger multiplier", R.isRepelNearby(far, { x: 2160, y: 64, z: 2000 }));
    reset();
    R.forgetRepel(far.id, { x: 2000, y: 64, z: 2000 });
    check("a Repel broken is forgotten", R.repelsInSquare(far.id, { x: 2000, y: 64, z: 2000 }, 10).length === 0);
    R.forgetRepel(dim.id, { x: 700, y: 70, z: 100 });
}

// --- the zones Cobblemon checks veto what isRepelNearby did --------------------------------------------------------------
{
    reset();
    let seed = 7;
    const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (const [range, superMultiplier, maxMultiplier] of [[32, 2, 3], [5, 3, 2], [1, 1, 1], [12, 10, 4]]) {
        R.setRule("repelRange", range); R.setRule("superRepelRangeMultiplier", superMultiplier); R.setRule("maxRepelRangeMultiplier", maxMultiplier);
        const blocks = {}, placed = [];
        for (let n = 0; n < 12; n++) {
            const at = [rand(400) - 200, rand(120), rand(400) - 200], level = 1 + rand(3);
            blocks[at.join()] = Object.keys(R.LEVELS)[level - 1];
            placed.push(at);
            R.noteRepel("minecraft:overworld", { x: at[0], y: at[1], z: at[2] }, level);
        }
        const dim = dimension("minecraft:overworld", blocks);
        await tellCore(R.allRepels());
        let same = 0, differ = [];
        for (let n = 0; n < 3000; n++) {
            const spot = { x: rand(500) - 250 + 0.5, y: rand(160) + 1, z: rand(500) - 250 + 0.5 };   // where the Pokemon would stand
            const mod = R.isRepelNearby(dim, { x: spot.x, y: spot.y - 1, z: spot.z }), zones = host.spawnExcluded(dim, spot);
            if (mod === zones) same++; else differ.push(JSON.stringify(spot));
        }
        check(`range ${range}, multipliers ${superMultiplier} and ${maxMultiplier}: the zones veto the same 3000 spawns as the mod`, differ.length === 0, differ.slice(0, 3).join(" "));
        for (const at of placed) R.forgetRepel("minecraft:overworld", { x: at[0], y: at[1], z: at[2] });
    }
    reset();
    await core.request("cobblemonrepel", "rule.spawn_exclusion", { clear: true });
}
{
    reset();
    const blocks = { "5,64,5": R.REPEL, "9,64,9": R.SUPER_REPEL }, dim = dimension("minecraft:overworld", blocks);
    R.noteRepel(dim.id, { x: 5, y: 64, z: 5 }, 1);
    R.noteRepel(dim.id, { x: 9, y: 64, z: 9 }, 2);
    R.noteRepel("minecraft:the_end", { x: -3, y: 50, z: 7 }, 3);
    const all = R.allRepels().map(([d, r]) => `${d}:${r.join()}`).sort().join(" ");
    check("every Repel noted is found, in every dimension", all === "minecraft:overworld:5,64,5,1 minecraft:overworld:9,64,9,2 minecraft:the_end:-3,50,7,3", all);
    blocks["5,64,5"] = "minecraft:air";
    blocks["9,64,9"] = R.MAX_REPEL;
    const end = dimension("minecraft:the_end", {}, new Set(["-3,50,7"]));
    check("the sweep forgets a Repel gone, takes a changed one's level, keeps an unloaded one", R.sweep((id) => (id === "minecraft:the_end" ? end : dim))
        && R.allRepels().map(([d, r]) => `${d}:${r.join()}`).sort().join(" ") === "minecraft:overworld:9,64,9,3 minecraft:the_end:-3,50,7,3");
    check("and says nothing changed when nothing did", !R.sweep((id) => (id === "minecraft:the_end" ? end : dim)));
    R.forgetRepel(dim.id, { x: 9, y: 64, z: 9 });
    R.forgetRepel("minecraft:the_end", { x: -3, y: 50, z: 7 });
}

// --- the items -----------------------------------------------------------------------------------------------------------
reset();
check("the tooltip: the range in light purple and the right click line", JSON.stringify(R.loreOf(R.REPEL)) === JSON.stringify(["Prevents Pokémon spawns in a §d32§7 block radius", "Right click in the air to check if any Repels are nearby"]));
check("a Super Repel's range is 64, a Max Repel's 96", R.loreOf(R.SUPER_REPEL)[0].includes("§d64§7") && R.loreOf(R.MAX_REPEL)[0].includes("§d96§7"));
R.setRule("repelRange", 0);
check("with the range 0 the tooltip says they are off, in red", R.loreOf(R.REPEL)[0] === "§cRepels have been disabled");
reset();
check("no tooltip for other items", R.loreOf("cobblemon:poke_ball") === undefined);
{
    const blocks = { "10,64,10": R.REPEL }, dim = dimension("minecraft:overworld", blocks);
    R.noteRepel(dim.id, { x: 10, y: 64, z: 10 }, 1);
    const shown = [], player = { dimension: dim, location: { x: 20.7, y: 64, z: 10.2 }, onScreenDisplay: { setActionBar: (t) => shown.push(t) } };
    R.checkNearby(player);
    player.location = { x: 60, y: 64, z: 10 };
    R.checkNearby(player);
    check("used in the air: whether a Repel is near, on the action bar", shown.join("|") === "There's already a Repel nearby|No Repels found nearby", shown.join("|"));
    R.forgetRepel(dim.id, { x: 10, y: 64, z: 10 });
}
check("the placement turn is RotationPropertyHelper.fromYaw: facing north 0, east 4, south 8, west 12",
    R.rotationFromYaw(180) === 0 && R.rotationFromYaw(-180) === 0 && R.rotationFromYaw(-90) === 4 && R.rotationFromYaw(0) === 8 && R.rotationFromYaw(90) === 12 && R.rotationFromYaw(101) === 12 && R.rotationFromYaw(102) === 13);

// --- Cobblemon's main.js and the add-on's -------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("Cobblemon checks the exclusion zones at a natural spawn, a herd and its members, the habitat block's, the script spawner's and spawn.force's",
        (main.match(/spawnExcluded\(/g) ?? []).length === 7);
    const body = (name) => { const at = main.indexOf(`\nfunction ${name}(`); return at < 0 ? null : main.slice(at, main.indexOf("\n}", at)); };
    check("but not at a fished one (reel) or a Poke Snack's (snackTick)", body("reel") !== null && body("snackTick") !== null
        && !body("reel").includes("spawnExcluded") && !body("snackTick").includes("spawnExcluded"));
    check("nothing of Repel's is left in Cobblemon's scripts", !/repel\.|repel\.js|cobblemonrepel/.test(main)
        && !existsSync(new URL("development_behavior_packs/cobblemon/scripts/repel.js", root)));
    const own = read("development_behavior_packs/cobblemonrepel/scripts/main.js");
    check("the add-on registers its zones and tooltips with Cobblemon, its commands, block component and check in the air",
        own.includes('"rule.spawn_exclusion", { zones }') && own.includes('"rule.item_lore", { items }') && own.includes("repel.registerRepelCommands(")
        && own.includes("repel.registerRepelComponent(blockComponentRegistry") && own.includes("repel.initRepel()") && own.includes("repel.sweep()"));
    check("its copy of the cobblemon-api library is the published one", read("development_behavior_packs/cobblemonrepel/scripts/cobblemon-api.js") === read("api/cobblemon-api.js"));
}

// --- the port's outputs ------------------------------------------------------------------------------------------------
{
    const BP = "development_behavior_packs/cobblemonrepel", RP = "development_resource_packs/cobblemonrepel", CORE = "development_behavior_packs/cobblemon";
    for (const name of ["repel", "super_repel", "max_repel"]) {
        const block = json(`${BP}/blocks/cobblemonrepel_${name}.json`)["minecraft:block"];
        check(`${name}: the block, its skin, strength 2.5 and 3.5, and the repel component`, block.description.identifier === `cobblemonrepel:${name}`
            && block.components["minecraft:material_instances"]["*"].texture === `cobblemonrepel_${name}`
            && block.components["minecraft:destructible_by_mining"].seconds_to_destroy === 2.5
            && block.components["minecraft:destructible_by_explosion"].explosion_resistance === 3.5 && "cobblemonrepel:repel" in block.components);
        check(`${name}: 16 floor turns and 4 walls`, block.permutations.length === 20 && block.description.states["cobblemonrepel:rotation"].length === 16);
        check(`${name}: its skin is in the pack`, existsSync(new URL(`${RP}/textures/blocks/cobblemonrepel/${name}.png`, root)));
        check(`${name}: a recipe`, existsSync(new URL(`${BP}/recipes/cobblemonrepel_${name}.json`, root)));
    }
    const repelRecipe = json(`${BP}/recipes/cobblemonrepel_repel.json`)["minecraft:recipe_shaped"];
    check("the Repel's recipe: any Apricorn, iron, any Berry and rotten flesh", repelRecipe.pattern.join("/") === "ANA/IBI/IRI"
        && repelRecipe.key.A.tag === "cobblemon:apricorns" && repelRecipe.key.B.tag === "cobblemon:berries" && repelRecipe.key.R.item === "minecraft:rotten_flesh");
    const maxRecipe = json(`${BP}/recipes/cobblemonrepel_max_repel.json`)["minecraft:recipe_shaped"];
    check("the Max Repel's: a Super Repel in diamonds and evolution items", maxRecipe.key.R.item === "cobblemonrepel:super_repel" && maxRecipe.key.E.tag === "cobblemon:evolution_items");
    const tags = (path) => json(path)["minecraft:item"].components["minecraft:tags"]?.tags ?? [];
    check("the items carry the tags the recipes take", tags(`${CORE}/items/apricorns/black_apricorn.json`).includes("cobblemon:apricorns")
        && tags(`${CORE}/items/berries/oran_berry.json`).includes("cobblemon:berries") && tags(`${CORE}/items/general/rare_candy.json`).includes("cobblemon:experience_candies")
        && tags(`${CORE}/items/evolution/link_cable.json`).includes("cobblemon:evolution_items") && tags(`${CORE}/items/evolution/fire_stone.json`).includes("cobblemon:evolution_items"));
    const geos = json(`${RP}/models/blocks/cobblemonrepel_heads.geo.json`)["minecraft:geometry"].map((g) => g.description.identifier);
    check("the head geometry: four floor turns and the wall", geos.join() === "geometry.cobblemonrepel.head_0,geometry.cobblemonrepel.head_1,geometry.cobblemonrepel.head_2,geometry.cobblemonrepel.head_3,geometry.cobblemonrepel.wall_head");
    const lang = read(`${RP}/texts/en_US.lang`);
    check("the names", lang.includes("tile.cobblemonrepel:repel.name=Repel") && lang.includes("tile.cobblemonrepel:super_repel.name=Super Repel") && lang.includes("tile.cobblemonrepel:max_repel.name=Max Repel"));
    check("the licence goes with it", read(`${BP}/REPEL_LICENSE.txt`).includes("Apache License"));
    const bpm = json(`${BP}/manifest.json`), rpm = json(`${RP}/manifest.json`), core = json(`${CORE}/manifest.json`);
    check("its own manifests: Cobblemon Repel, its own UUIDs, Cobblemon's version, scripts/main.js, its resource pack",
        bpm.header.name === "Cobblemon Repel" && bpm.header.uuid === "3faa5c82-fa4e-4629-9f21-b195ee03b25b" && rpm.header.uuid === "11d99146-c64e-4ea2-ba0c-87ebe78146a1"
        && (EX || bpm.header.version.join() === core.header.version.join()) && bpm.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js")
        && bpm.dependencies.some((d) => d.uuid === rpm.header.uuid) && bpm.header.description.endsWith(bpm.header.version.join(".")));
    const coreLang = read("development_resource_packs/cobblemon/texts/en_US.lang"), terrain = read("development_resource_packs/cobblemon/textures/terrain_texture.json");
    if (EX)   // EX is Cobblemon with every add-on merged in: its packs hold Repel's, scripts and all
        check("EX holds all of it", coreLang.includes("tile.cobblemonrepel:repel.name=Repel") && terrain.includes("cobblemonrepel")
            && existsSync(new URL(`${CORE}/blocks/cobblemonrepel_repel.json`, root)) && existsSync(new URL(`${CORE}/scripts/addons/cobblemonrepel/main.js`, root))
            && read(`${CORE}/scripts/ex.js`).includes('import "./addons/cobblemonrepel/main.js"'));
    else
        check("Cobblemon's packs hold none of it", !coreLang.includes("cobblemonrepel") && !terrain.includes("cobblemonrepel")
            && !existsSync(new URL(`${CORE}/blocks/cobblemonrepel_repel.json`, root)) && !existsSync(new URL(`${CORE}/REPEL_LICENSE.txt`, root)));
}
