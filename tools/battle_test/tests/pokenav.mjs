// scripts/pokenav.js (Cobblemon PokeNav): the catalogue and its command, the spawns weighed by bucket, the conditions,
// the Finder's rating, the PokeFinder's filters, the arrows, main.js's hooks and what port.py writes for it
import { M, D, F, check, mod } from "../harness.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const N = await mod("pokenav.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
// the tables main.js hands it (the harness drops what loading queued, main.js's init among it)
N.init({ ...F, POKEMON: { ...D.POKEMON, ...Object.fromEntries(["a", "b", "h", "i", "r"].map((k) => [`x:${k}`, { name: k }])) } });

// a player with dynamic properties, as Bedrock keeps them
function player(id = "pn") {
    const props = new Map(), log = [];
    return {
        id, name: id, isValid: true, log, location: { x: 0, y: 64, z: 0 },
        getDynamicProperty: (k) => props.get(k),
        setDynamicProperty: (k, v) => { if (v === undefined) props.delete(k); else { if (typeof v === "string" && v.length > 32767) throw new Error("too long"); props.set(k, v); } },
        sendMessage: (t) => log.push(String(t)), playSound() { }, props,
    };
}

// --- the buckets ------------------------------------------------------------------------------------------------------
check("the Location screen's buckets: the boss bucket last, the rest by weight", N.bucketsOrdered(F.BUCKETS).join() === "common,uncommon,rare,ultra-rare,boss", N.bucketsOrdered(F.BUCKETS).join());
const shares = N.bucketShares(F.BUCKETS);
check("each bucket's share of the weights (calculateWeightedBuckets)", Math.abs(Object.values(shares).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Math.abs(shares.common - 0.94) < 1e-9);

// --- the spawns weighed ------------------------------------------------------------------------------------------------
{
    const a = { id: "a-1", entity: "x:a", bucket: "common", weight: 10 }, b = { id: "b-1", entity: "x:b", bucket: "common", weight: 30 };
    const h1 = { id: "h-1", entity: "x:h", bucket: "common", weight: 5, herd: true }, h2 = { id: "h-1", entity: "x:i", bucket: "common", weight: 5, herd: true };
    const r = { id: "r-1", entity: "x:r", bucket: "rare", weight: 99 };
    const samples = [{ pool: [a, b, r], here: { m: 1 } }, { pool: [a, h1, h2], here: { m: 2 } }];
    const list = N.weighSpawns(samples, "common", (sp, here) => sp.weight * (sp === a ? here.m : 1));
    const by = Object.fromEntries(list.map((d) => [d.id, d]));
    check("a spawn counts once, at the greatest weight it has at any sampled spot", by["a-1"].weight === 20);
    check("a herd's members are one spawn detail, their weights summed", by["h-1"].weight === 10 && by["h-1"].members.length === 2 && by["h-1"].herd);
    check("only the chosen bucket's spawns", !by["r-1"] && list.length === 3);
    check("the chances in a bucket come to 100%", Math.abs(list.reduce((s, d) => s + d.chance, 0) - 100) < 1e-9 && Math.abs(by["b-1"].chance - 50) < 1e-9);
    check("sorted by chance, descending or ascending", N.sortSpawns(list, false).map((d) => d.id).join() === "b-1,a-1,h-1" && N.sortSpawns(list, true).map((d) => d.id).join() === "h-1,a-1,b-1");
    check("a herd is known when the share of its species registered reaches percentageForKnownHerd", N.isKnown(by["h-1"], (t) => (t === "x:h" ? 1 : 0), { percentageForKnownHerd: 0.5 })
        && !N.isKnown(by["h-1"], (t) => (t === "x:h" ? 1 : 0), { percentageForKnownHerd: 0.75 }) && !N.isKnown(by["a-1"], () => 0) && N.isKnown(by["a-1"], () => 2));
}
check("chances shown to a sensible number of places", N.percent(50) === "50.0%" && N.percent(1.234) === "1.23%" && N.percent(0.00123) === "0.0012%" && N.percent(0) === "0%");

// --- the conditions -----------------------------------------------------------------------------------------------------
{
    const sp = { biome: { any_of: [{ test: "has_biome_tag", operator: "==", value: "forest" }, { test: "has_biome_tag", operator: "!=", value: "taiga" }] },
        notBiome: { test: "has_biome_tag", operator: "==", value: "beach" }, minSkyLight: 8, maxSkyLight: 15, timeRange: "night", isRaining: true, moonPhase: "0-1", canSeeSky: true,
        wm: [[5, { isThundering: true }]] };
    const { own, anti } = N.conditionLines(sp);
    check("a spawn's conditions: its biomes, sky light, time, weather, moon and weight multipliers",
        own.includes("Biomes: Forest") && own.includes("Sky Light: 8-15") && own.includes("Time Period: Night") && own.includes("Weather: Raining")
        && own.includes("Moon Phase: Full Moon, Waning Gibbous") && own.includes("Under Open Sky: Yes") && own.includes("Weight x5: Thundering"), own.join(" | "));
    check("and its anti-conditions: the biomes it is kept out of", anti.includes("Biomes: Taiga, Beach") || (anti.join().includes("Taiga") && anti.join().includes("Beach")), anti.join(" | "));
}

// --- the catalogue -----------------------------------------------------------------------------------------------------
{
    const p = player();
    check("a new spawn joins the catalogue and is counted as newly catalogued", N.catalogue(p, ["pikachu-1", "pikachu-1"]).join() === "pikachu-1" && p.getDynamicProperty(N.NEWLY) === 1);
    check("one already there is not added again", N.catalogue(p, ["pikachu-1"]).length === 0 && N.readCatalogue(p).size === 1);
    check("revoked by id", N.uncatalogue(p, ["pikachu-1"]).join() === "pikachu-1" && N.readCatalogue(p).size === 0);
    const all = [...N.spawnDetailIds()];
    check("the spawn tables carry Cobblemon's spawn detail ids", all.length > 1500 && all.includes("pikachu-1"), `${all.length} ids`);
    check("every natural spawn has its id", F.WORLD_SPAWNS.every((sp) => typeof sp.id === "string") && F.FISHING_SPAWNS.every((sp) => typeof sp.id === "string"));
    check("grant all: every id, kept in pieces under a dynamic property's length", N.catalogueCommand([p], "grant", "all").startsWith(`Catalogued ${all.length}`)
        && N.readCatalogue(p).size === all.length && p.getDynamicProperty(`${N.CATALOGUE}_1`) !== undefined);
    check("revoke all empties it, pieces and all", N.catalogueCommand([p], "revoke", "all") && N.readCatalogue(p).size === 0 && p.getDynamicProperty(`${N.CATALOGUE}_0`) === undefined);
    N.catalogueCommand([p], "grant", "species", "pikachu");
    check("grant by species: the species' spawns", N.readCatalogue(p).has("pikachu-1") && [...N.readCatalogue(p)].every((id) => id.startsWith("pikachu")), [...N.readCatalogue(p)].join());
    check("grant by an id the tables lack does nothing", N.catalogueCommand([p], "grant", "id", "missingno-1").startsWith("Catalogued 0") && !N.readCatalogue(p).has("missingno-1"));
    check("grant without a value is refused", N.catalogueCommand([p], "grant", "id", "") === null);
    check("list prints the player and their ids", N.catalogueCommand([p], "list").includes("pikachu-1") && N.catalogueCommand([p], "list").startsWith("pn\n------"));
    const q = player("pn2"), wild = { props: new Map(), setDynamicProperty(k, v) { this.props.set(k, v); }, getDynamicProperty(k) { return this.props.get(k); } };
    N.markSpawn(wild, { id: "zubat-1" }, q);
    check("a spawn's id is kept on its Pokemon and catalogued for its cause", wild.getDynamicProperty(N.DETAIL) === "zubat-1" && N.readCatalogue(q).has("zubat-1"));
    const r = player("pn3");
    N.onEncounter(r, wild);
    check("a battle with it catalogues it for the one battling (PokemonEncounteredEvent)", N.readCatalogue(r).has("zubat-1"));
}

// --- the Finder ------------------------------------------------------------------------------------------------------
{
    check("perfect stats are the IVs at 31", N.perfectIvs({ hp: 31, atk: 31, def: 0, spa: 31, spd: 30, spe: 12 }) === 3);
    const info = { learnset: [[1, "tackle"], [5, "growl"]], egg: ["tackle", "wish", "curse"] };
    check("an egg move is one of the form's egg moves that it does not learn by level or evolution",
        N.eggMoveOf(["tackle", "wish"], info) === "wish" && N.eggMoveOf(["tackle"], info) === undefined && N.eggMoveOf(["curse"], info, ["curse"]) === undefined);
    const W = N.FEATURE_WEIGHTS;
    check("the rating: shiny 10, n perfect stats n, a hidden ability 1, an egg move 1", N.rate({ shiny: true, stars: 3, hidden: true, eggMove: true }, W) === 15 && N.rate({ stars: 0 }, W) === 0);
    const best = N.selectBest([{ id: 1, stars: 2, distance: 5 }, { id: 2, stars: 4, distance: 50 }, { id: 3, stars: 4, distance: 20 }, { id: 4, shiny: true, stars: 0, distance: 90 }], W);
    check("the best is the nearest of those rated highest (a shiny outranks four perfect stats)", best.id === 4);
    check("among equals, the nearest", N.selectBest([{ id: 2, stars: 4, distance: 50 }, { id: 3, stars: 4, distance: 20 }], W).id === 3);
    check("nothing found is nothing", N.selectBest([], W) === null);
}

// --- the PokeFinder's filters -----------------------------------------------------------------------------------------
{
    const r = (v) => JSON.stringify(N.parseSizes(v));
    check("size ranges as SizeFilter reads them", r("0.8-1.2") === "[[0.8,1.2]]" && r(">=1.2") === JSON.stringify([[1.2, Infinity]]) && r("<=0.8") === "[[0,0.8]]"
        && Math.abs(N.parseSizes(">1.2")[0][0] - 1.2001) < 1e-9 && Math.abs(N.parseSizes("1.5")[0][0] - 1.495) < 1e-9 && r("1.2-0.8") === "[[0.8,1.2]]" && r("x, ,") === "[]");
    const pika = { name: "Pikachu", labels: ["gen1"], evYield: { spe: 2 }, caught: false, size: 1.3, owned: false, matchesProps: (w) => w.join(" ") === "shiny=yes" };
    const T = (f, mon = pika, s = N.SETTINGS) => N.filterTest(f, mon, s);
    check("the name filter, any of its names, any case", T({ t: "name", v: "zubat, pikachu" }) && !T({ t: "name", v: "zubat" }));
    check("the label filter needs every label it names", T({ t: "label", v: "GEN1" }) && !T({ t: "label", v: "gen1, legendary" }));
    check("the EV yield filter needs a yield in each stat it names", T({ t: "ev", v: ["spe"] }) && !T({ t: "ev", v: ["spe", "atk"] }));
    check("the uncaught filter", T({ t: "uncaught" }) && !T({ t: "uncaught" }, { ...pika, caught: true }));
    check("the size filter", T({ t: "size", v: ">1.2" }) && !T({ t: "size", v: "<1" }));
    check("the properties filter asks the Pokemon", T({ t: "properties", v: "shiny=yes" }) && !T({ t: "properties", v: "level=5" }));
    check("without synced labels or EV yields those filters find nothing", !T({ t: "label", v: "gen1" }, pika, { ...N.SETTINGS, syncLabelsWithClient: false })
        && !T({ t: "ev", v: ["spe"] }, pika, { ...N.SETTINGS, syncEvYieldWithClient: false }));
    check("filters pass a Pokemon when any active one does", N.settingsTest({ filters: [{ t: "name", v: "zubat" }, { t: "size", v: ">1" }] }, pika)
        && !N.settingsTest({ filters: [{ t: "name", v: "zubat" }, { t: "size", v: "<1" }] }, pika));
    check("an empty filter is not active, and none active shows every Pokemon", N.settingsTest({ filters: [{ t: "name", v: "" }, { t: "ev", v: [] }] }, pika) && N.settingsTest({ filters: [] }, pika));
    check("ignore owned hides a Pokemon with an owner", !N.settingsTest({ filters: [], ignoreOwned: true }, { ...pika, owned: true }) && N.settingsTest({ filters: [], ignoreOwned: false }, { ...pika, owned: true }));
    const p = player("pf");
    N.addToFinder(p, "Pikachu"); N.addToFinder(p, "Zubat"); N.addToFinder(p, "pikachu");
    check("the Finder's PokeFinder button adds the species to the name filter once", N.finderSettings(p).filters.length === 1 && N.finderSettings(p).filters[0].v === "Pikachu, Zubat");
}

// --- the arrows ------------------------------------------------------------------------------------------------------
{
    const o = { x: 0, y: 0, z: 0 };
    check("facing south, a point south is ahead", N.arrowTo(o, { x: 0, y: 0, z: 10 }, 0) === "↑");
    check("facing south, west is to the right and east to the left", N.arrowTo(o, { x: -10, y: 0, z: 0 }, 0) === "→" && N.arrowTo(o, { x: 10, y: 0, z: 0 }, 0) === "←");
    check("facing north, a point south is behind", N.arrowTo(o, { x: 0, y: 0, z: 10 }, 180) === "↓" && N.arrowTo(o, { x: 0, y: 0, z: 10 }, -180) === "↓");
    check("the heading by yaw", N.heading(0) === "S" && N.heading(180) === "N" && N.heading(-90) === "E" && N.heading(90) === "W" && N.heading(-135) === "NE");
}

// --- the settings ------------------------------------------------------------------------------------------------------
{
    const changes = {}, save = () => { };
    check("the settings are the mod's server config", N.SETTINGS.searchAreaWidth === 128 && N.SETTINGS.hideConditionsOfUnknownSpawns === true && N.SETTINGS.hideUnknownPokemon === false);
    check("a setting set by the script event", N.configure("searchAreaWidth 64", changes, save).includes("64") && N.SETTINGS.searchAreaWidth === 64);
    N.configure("reset", changes, save);
    check("and reset", N.SETTINGS.searchAreaWidth === 128);
}

// --- main.js's hooks ------------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("a wild battle catalogues its spawn", /register\(player, foeEntity\.typeId, 1[^\n]*\n\s*if \(!trainer\) pokenav\.onEncounter\(player, foeEntity\)/.test(main));
    check("a reel, a snack's draw and the player's spawner mark their spawn", main.includes("pokenav.markSpawn(pokemon, spawn, player)") && main.includes("pokenav.markSpawn(pokemon, plan.spawn, snacker)")
        && main.includes("const spawnedNow = spawnDrawn(dim, drawn, spot);") && main.includes("pokenav.markSpawn(spawnedNow, drawn, player)") && main.includes("pokenav.markSpawn(e, draw.drawn, player)"));
    check("a wild spawn by the spawn rules is matched to its spawn", main.includes("pokenav.onWildSpawn(entity, spawnById(prop(entity, NATURAL_SPAWN)))"));
    check("the items' uses, the overlays, the command and the settings event", main.includes("pokenav.usePokenav(player)") && main.includes("pokenav.openPokefinder(player)")
        && main.includes("pokenav.openFishingnav(player)") && main.includes("pokenav.tickOverlays()") && main.includes('add("pokenav"') && main.includes('"cobblemon:pokenav_config"'));
    check("the Location screen and the FishingNav have their helpers", typeof M !== "undefined" && main.includes("function pnLocationSamples") && main.includes("function pnFishingContext"));
}

// --- what port.py writes --------------------------------------------------------------------------------------------
{
    const items = "development_behavior_packs/cobblemon/items/pokenav";
    const files = existsSync(new URL(items, root)) ? readdirSync(new URL(items, root)) : [];
    check("the items: nineteen PokeNavs, the Old PokeNav, seven PokeFinders and the FishingNav", files.length === 28, `${files.length}`);
    const base = json(`${items}/pokenav_item_base.json`)["minecraft:item"].components, old = json(`${items}/pokenav_item_old.json`)["minecraft:item"].components;
    check("a PokeNav is one to a stack and usable, the Old PokeNav sixteen and not", base["minecraft:max_stack_size"] === 1 && base["minecraft:use_modifiers"] && old["minecraft:max_stack_size"] === 16 && !old["minecraft:use_modifiers"]);
    check("the item tags the recipes name", base["minecraft:tags"].tags.join() === "cobblenav:pokenav" && json(`${items}/pokenav_item_red.json`)["minecraft:item"].components["minecraft:tags"].tags.sort().join() === "cobblenav:dyed_pokenav,cobblenav:pokenav");
    const recipe = json("development_behavior_packs/cobblemon/recipes/cobblenav_pokenav_item.json")["minecraft:recipe_shaped"];
    check("the PokeNav's recipe", recipe.pattern.join("/") === "CIC/EDU/CRC" && recipe.key.E.item === "cobblemon:electirizer" && recipe.result.item === "cobblenav:pokenav_item_base");
    const dye = json("development_behavior_packs/cobblemon/recipes/cobblenav_pokenav_item_red.json")["minecraft:recipe_shapeless"];
    check("a dye recolours any PokeNav", dye.ingredients.some((i) => i.tag === "cobblenav:pokenav") && dye.ingredients.some((i) => i.item === "minecraft:red_dye"));
    const recipes = readdirSync(new URL("development_behavior_packs/cobblemon/recipes", root)).filter((f) => f.startsWith("cobblenav_"));
    check("every recipe of the mod's but the two mirrored ones, which Bedrock matches anyway", recipes.length === 28, `${recipes.length}`);
    const treasure = json("development_behavior_packs/cobblemon/loot_tables/gameplay/fishing/treasure.json");
    const pool = treasure.pools.find((p) => p.entries.some((e) => e.name === "cobblenav:pokenav_item_old"));
    check("the Old PokeNav in the fishing treasure at 5%", pool && pool.conditions[0].chance === 0.05 && treasure.pools.filter((p) => p.entries.some((e) => e.name === "cobblenav:pokenav_item_old")).length === 1);
    const trader = json("development_behavior_packs/cobblemon/trading/economy_trades/wandering_trader_trades.json");
    const trade = trader.tiers[0].groups.flatMap((g) => g.trades).find((t) => t.gives[0].item === "cobblenav:pokenav_item_wanderer");
    check("the Wanderer PokeNav at the Wandering Trader: 24 emeralds, one use, 60 experience", trade && trade.wants[0].quantity === 24 && trade.max_uses === 1 && trade.trader_exp === 60);
    const lang = read("development_resource_packs/cobblemon/texts/en_US.lang");
    check("their names", lang.includes("item.cobblenav:pokenav_item_base.name=PokéNav") && lang.includes("item.cobblenav:pokenav_item_red.name=PokéNav (Red)")
        && lang.includes("item.cobblenav:pokenav_item_old.name=Old PokéNav") && lang.includes("item.cobblenav:fishingnav_item.name=FishingNav"));
    check("the species' labels for the label filter", N.labelsOf("cobblemon:p0025_pikachu").includes("gen1") && N.labelsOf("cobblemon:p0150_mewtwo").includes("legendary"));
    const licence = read("development_behavior_packs/cobblemon/POKENAV_LICENSE.txt");
    check("the licence notice and the MPL's text", licence.includes("gatekeep06") && licence.includes("Mozilla Public License Version 2.0") && read("development_behavior_packs/cobblemon/scripts/pokenav.js").startsWith("/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0."));
}
