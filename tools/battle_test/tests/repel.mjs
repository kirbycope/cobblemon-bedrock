// scripts/repel.js (Cobblemon Repel): the three Repels' reach, the game rules, the placed Repels kept by region, the
// spawn veto and where main.js asks for it, the tooltip, the check in the air, the placement turn, and the port's outputs
import { check, mod } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const R = await mod("repel.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));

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
    check("the spawn's position is the block under the Pokemon", R.cancelsSpawn(dim, { x: 100.5, y: 96, z: 100.5 }) && !R.cancelsSpawn(dim, { x: 100.5, y: 97, z: 100.5 }));
    R.setRule("repelRange", 0);
    check("a range of 0 turns the Repels off", !R.cancelsSpawn(dim, { x: 100.5, y: 65, z: 100.5 }));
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

// --- main.js ------------------------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("main.js vetoes a natural spawn, a herd and its members, the habitat block's and the script spawner's",
        (main.match(/repel\.cancelsSpawn\(/g) ?? []).length === 6);
    const body = (name) => { const at = main.indexOf(`\nfunction ${name}(`); return at < 0 ? null : main.slice(at, main.indexOf("\n}", at)); };
    check("but not a fished one (reel) or a Poke Snack's (snackTick)", body("reel") !== null && body("snackTick") !== null
        && !body("reel").includes("repel.") && !body("snackTick").includes("repel."));
    check("the tooltip, the block component, the commands and the check in the air are wired",
        main.includes("repel.loreOf(item.typeId)") && main.includes("repel.registerRepelComponent(blockComponentRegistry)")
        && main.includes("repel.registerRepelCommands(add, ok, bad, later, P)") && main.includes("repel.initRepel()"));
}

// --- the port's outputs ------------------------------------------------------------------------------------------------
{
    const BP = "development_behavior_packs/cobblemon", RP = "development_resource_packs/cobblemon";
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
    check("the items carry the tags the recipes take", tags(`${BP}/items/apricorns/black_apricorn.json`).includes("cobblemon:apricorns")
        && tags(`${BP}/items/berries/oran_berry.json`).includes("cobblemon:berries") && tags(`${BP}/items/general/rare_candy.json`).includes("cobblemon:experience_candies")
        && tags(`${BP}/items/evolution/link_cable.json`).includes("cobblemon:evolution_items") && tags(`${BP}/items/evolution/fire_stone.json`).includes("cobblemon:evolution_items"));
    const geos = json(`${RP}/models/blocks/cobblemonrepel_heads.geo.json`)["minecraft:geometry"].map((g) => g.description.identifier);
    check("the head geometry: four floor turns and the wall", geos.join() === "geometry.cobblemonrepel.head_0,geometry.cobblemonrepel.head_1,geometry.cobblemonrepel.head_2,geometry.cobblemonrepel.head_3,geometry.cobblemonrepel.wall_head");
    const lang = read(`${RP}/texts/en_US.lang`);
    check("the names", lang.includes("tile.cobblemonrepel:repel.name=Repel") && lang.includes("tile.cobblemonrepel:super_repel.name=Super Repel") && lang.includes("tile.cobblemonrepel:max_repel.name=Max Repel"));
    check("the licence goes with it", read(`${BP}/REPEL_LICENSE.txt`).includes("Apache License"));
}
