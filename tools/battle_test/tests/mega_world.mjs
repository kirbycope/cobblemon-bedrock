// Where Mega Showdown's Mega items come from in a world (port.py's create_mega_blocks and create_mega_structures): the
// Megaroid with its Key Stone ore and the Mega site with its Mega Crystal, underground in the Overworld, their blocks and
// what each drops, the cartographer's map to a Megaroid and the one filled into land older than it, and the recipes that turn a Key Stone into a Mega Bracelet and a raw Mega Stone into a Mega Stone
import { check, addonMod } from "../harness.mjs";
import { world, blockIds } from "../stub_server.mjs";
import { existsSync, readFileSync } from "node:fs";

// in the add-on's own packs, or in Cobblemon's when its pack has none there (Cobblemon EX composes them into one)
const inPack = (kind) => (rel) => ["mega_showdown", "cobblemon"].map((p) => new URL(`../../../development_${kind}_packs/${p}/${rel}`, import.meta.url)).find(existsSync)
    ?? new URL(`../../../development_${kind}_packs/mega_showdown/${rel}`, import.meta.url);
const bp = inPack("behavior"), rp = inPack("resource");
const json = (url) => JSON.parse(readFileSync(url, "utf-8"));
const drops = (name) => json(bp(`loot_tables/mega_showdown/blocks/${name}.json`)).pools.flatMap((p) => p.entries).map((e) => e.name);

for (const name of ["megaroid", "mega_site"]) check(`the ${name} is a structure`, existsSync(bp(`structures/cobblemon/mega_showdown_${name}.mcstructure`)));
const rule = json(bp("feature_rules/mega_showdown_mega_site_rule.json"))["minecraft:feature_rules"];
check("the Mega site is placed underground in the Overworld", rule.conditions.placement_pass === "underground_pass" && rule.distribution.y.extent[1] <= 5, JSON.stringify(rule.distribution.y));
const { MEGAROID } = await addonMod("mega_showdown", "megaroid_data.js"), G = await addonMod("mega_showdown", "megaroid.js"), { spotOf } = await addonMod("mega_showdown", "java_random.js");

// --- the Megaroid, a structure the game itself knows ---------------------------------------------------------------------
{
    const set = json(bp("worldgen/structure_sets/megaroid.json"))["minecraft:structure_set"], { spacing, separation, salt } = set.placement;
    const jigsaw = json(bp("worldgen/structures/megaroid.json"))["minecraft:jigsaw"], pool = json(bp("worldgen/template_pools/megaroid.json"))["minecraft:template_pool"];
    check("the Megaroid's grid is one Bedrock takes (separation under half the spacing), as thick as Java's (one in two of every 38 chunks)",
        separation < spacing / 2 && Math.abs(spacing ** 2 - 38 ** 2 / 0.5) < 60, `${spacing}/${separation}`);
    check("the set, the structure and its pool name one another, and the piece is there", set.structures[0].structure === jigsaw.description.identifier && jigsaw.start_pool === pool.description.identifier
        && existsSync(bp(`structures/${pool.elements[0].element.location}.mcstructure`)));
    check("nothing places a second one by a feature rule", !existsSync(bp("feature_rules/mega_showdown_megaroid_rule.json")));
    check("the script goes by the same grid", MEGAROID.spacing === spacing && MEGAROID.separation === separation && MEGAROID.salt === salt
        && MEGAROID.y.join() === [jigsaw.start_height.min.absolute, jigsaw.start_height.max.absolute].join());
    const trades = json(bp("trading/economy_trades/cartographer_trades.json")).tiers[2].groups[0], text = JSON.stringify(trades.trades.at(-1));
    check("a level 3 cartographer sells the map to it for a raw Mega Stone, once", trades.trades.at(-1).wants[0].item === "mega_showdown:mega_stone" && trades.trades.at(-1).max_uses === 1
        && text.includes(`"destination":"${jigsaw.description.identifier}"`), text);
    check("two of the level's four trades are picked, as in Java, and the game's own three stay", trades.num_to_select === 2 && trades.trades.length === 4, JSON.stringify(trades).slice(0, 300));
    check("in the Overworld only, as the game's own maps", trades.trades.at(-1).gives[0].filters?.test === "in_overworld");
}
// where BDS 1.26.71 put them in a world of seed 12345 (26 December 2026), one for each turn
for (const [cell, chunk, turn, corner] of [[[-1, 0], [-27, 14], 0, [-432, -28, 224]], [[0, 0], [21, 9], 1, [324, -25, 144]], [[0, -1], [18, -39], 2, [276, -32, -636]], [[0, 1], [29, 64], 3, [464, -25, 1012]]]) {
    const spot = spotOf(12345n, MEGAROID, ...cell), at = G.megaroidAt(12345n, ...chunk);
    check(`the Megaroid of cell ${cell} is where the game put it`, [spot.x, spot.z].join() === chunk.join() && at.turn === turn && Object.values(at.corner).join() === corner.join(), JSON.stringify([spot.x, spot.z, at]));
}
check("the far side of the world and a seed of 64 bits too", (() => { const s = spotOf(8765432109876n, MEGAROID, 0, -2); return `${s.x},${s.z}` === "33,-85"; })());

// --- filled into land older than it ----------------------------------------------------------------------------------------
{
    world.seed = "12345";
    for (const id of [...MEGAROID.natural, ...MEGAROID.home]) if (id !== "cobblemon:pc") blockIds.add(id);
    blockIds.add("cobblemonraiddens:deepslate_raidite_ore");
    const placed = [], asked = [];
    world.structureManager = { place: (id, dim, at, options) => placed.push([id, at.x, at.y, at.z, options.rotation].join()) };
    // land with so much of a Megaroid in it, and what stands in a box from its corner's x and z
    const land = ({ ours = 0, holds = () => undefined, isLoaded = () => true } = {}) => ({
        id: "minecraft:overworld", isChunkLoaded: isLoaded,
        getBlocks: () => ({ getCapacity: () => ours }),
        containsBlock: (box, { includeTypes, excludeTypes }) => { asked.push(...(includeTypes ?? excludeTypes)); const b = holds(box.from.x, box.from.z); return !!b && (includeTypes ? includeTypes.includes(b) : !excludeTypes.includes(b)); },
    });
    const run = (dim) => { placed.length = 0; return [G.deal(dim, 21, 9), ...placed].join(" "); };
    const here = "cobblemon:mega_showdown_megaroid,324,-25,144,Rotate90";
    check("old land with none gets it where the map points, turned as the game turns it", run(land()) === `placed ${here}`, placed.join());
    check("the game's own is left alone", run(land({ ours: MEGAROID.count })) === "there");
    check("one cut off at the edge of old land is made whole", run(land({ ours: 21 })) === `placed ${here}`);
    check("land not loaded yet waits", run(land({ isLoaded: () => false })) === "");
    check("a home on the spot moves it a chunk to a side", run(land({ holds: (x) => (x === 324 ? "minecraft:chest" : undefined) })) === "placed cobblemon:mega_showdown_megaroid,340,-25,144,Rotate90", placed.join());
    check("it goes through a mineshaft rather than nowhere", run(land({ holds: () => "minecraft:rail" })) === `placed ${here}`);
    check("and never over homes all about", run(land({ holds: () => "minecraft:bed" })) === "no room");
    check("an iceberg, Cobblemon's own ores and another add-on's are the world's", ["minecraft:packed_ice", "cobblemon:deepslate_dawn_stone_ore", "cobblemonraiddens:deepslate_raidite_ore"].every((b) => run(land({ holds: () => b })) === `placed ${here}`));
    check("a block this world lacks is not asked for, which Bedrock throws on", !asked.includes("cobblemon:pc") && MEGAROID.home.includes("cobblemon:pc"));
    // a player comes near, digs it all out, and comes back
    placed.length = 0;
    G.lookNear(land(), { x: 330, y: 64, z: 1500 });
    check("one out of reach is not looked at", !placed.length && world.getDynamicProperty("msd:megaroid:21,9") === undefined);
    G.lookNear(land(), { x: 330, y: 64, z: 150 });
    G.lookNear(land(), { x: 330, y: 64, z: 150 });
    check("each spot is dealt with once, so a Megaroid dug out stays dug out", placed.join(" ") === here && world.getDynamicProperty("msd:megaroid:21,9") === "placed", placed.join(" "));
    delete world.structureManager; delete world.seed;
}
const piece = readFileSync(bp("structures/cobblemon/mega_showdown_megaroid.mcstructure")).toString("latin1");
check("the Megaroid holds the Key Stone ore", piece.includes("mega_showdown:keystone_ore"));
check("the Mega site holds the Mega Crystal", readFileSync(bp("structures/cobblemon/mega_showdown_mega_site.mcstructure")).toString("latin1").includes("mega_showdown:mega_stone_crystal"));
check("the Key Stone ore drops a Key Stone", drops("keystone_ore").includes("mega_showdown:keystone"), drops("keystone_ore").join());
check("the Mega Crystal drops a raw Mega Stone", drops("mega_stone_crystal").includes("mega_showdown:mega_stone"), drops("mega_stone_crystal").join());
check("an elemental ore drops its evolution stone", drops("mega_meteorid_fire_ore").includes("cobblemon:fire_stone"), drops("mega_meteorid_fire_ore").join());
check("the Mega Crystal has its model", existsSync(rp("models/blocks/mega_stone_crystal.geo.json")));
const recipe = (name) => json(bp(`recipes/mega_showdown_${name}.json`));
check("a Mega Bracelet is crafted from a Key Stone", JSON.stringify(recipe("mega_bracelet")).includes("mega_showdown:keystone"));
check("Charizardite Y from a raw Mega Stone", JSON.stringify(recipe("charizardite_y")).includes("mega_showdown:mega_stone"));
check("nine Key Stones from a Key Stone block", recipe("keystone")["minecraft:recipe_shapeless"]?.result?.count === 9);
