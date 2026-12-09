// Where Mega Showdown's Mega items come from in a world (port.py's create_mega_blocks and create_mega_structures): the
// Megaroid with its Key Stone ore and the Mega site with its Mega Crystal, underground in the Overworld, their blocks and
// what each drops, and the recipes that turn a Key Stone into a Mega Bracelet and a raw Mega Stone into a Mega Stone
import { check } from "../harness.mjs";
import { existsSync, readFileSync } from "node:fs";

// in the add-on's own packs, or in Cobblemon's when its pack has none there (Cobblemon EX composes them into one)
const inPack = (kind) => (rel) => ["mega_showdown", "cobblemon"].map((p) => new URL(`../../../development_${kind}_packs/${p}/${rel}`, import.meta.url)).find(existsSync)
    ?? new URL(`../../../development_${kind}_packs/mega_showdown/${rel}`, import.meta.url);
const bp = inPack("behavior"), rp = inPack("resource");
const json = (url) => JSON.parse(readFileSync(url, "utf-8"));
const drops = (name) => json(bp(`loot_tables/mega_showdown/blocks/${name}.json`)).pools.flatMap((p) => p.entries).map((e) => e.name);

for (const name of ["megaroid", "mega_site"]) {
    check(`the ${name} is a structure`, existsSync(bp(`structures/cobblemon/mega_showdown_${name}.mcstructure`)));
    const rule = json(bp(`feature_rules/mega_showdown_${name}_rule.json`))["minecraft:feature_rules"];
    check(`the ${name} is placed underground in the Overworld`, rule.conditions.placement_pass === "underground_pass" && rule.distribution.y.extent[1] <= 5, JSON.stringify(rule.distribution.y));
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
