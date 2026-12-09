// MissingMons (RedRibbon), its own add-on since 2.0: what its packs carry and what it hands the core. Its entities, models,
// textures and spawn rules replace Cobblemon's where they share a path, its species, looks, spawn details and Klefki's
// keys reach the core's tables through content.register (content.js), its five cosmetics are items, and the licence
// travels with the pack. The add-ons whose data names its species (Cobbreeding, RCT) leave them out when it is absent.
import { check, M, mod, addonMod, startAddon, flush } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/missingmons/${name}`) : addonMod("missingmons", name));
const other = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const root = new URL("../../../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf-8");
const json = (rel) => JSON.parse(read(rel));
const has = (rel) => existsSync(new URL(rel, root));
const BP = "development_behavior_packs/missingmons", RP = "development_resource_packs/missingmons";
const CORE_BP = "development_behavior_packs/cobblemon", CORE_RP = "development_resource_packs/cobblemon";
const { CONTENT } = await own("content.js");
await startAddon("missingmons");
const { LAYER_FEATURES, VARIANT_FORMS } = await mod("variants.js");
const { POKEMON } = await mod("data.js");
const { WORLD_SPAWNS, SNACK_SPAWNS, FISH_EGG_GROUPS } = await mod("fishing.js");
const { SHOULDER } = await mod("shoulder.js");
const { FX_ANIMS, FX_BONES } = await mod("move_fx.js");

// --- the licence -------------------------------------------------------------------------------------------------------
const licence = has(`${BP}/MISSINGMONS_LICENSE.txt`) ? read(`${BP}/MISSINGMONS_LICENSE.txt`) : "";
check("missingmons: the licence ships in the add-on's behavior pack, crediting RedRibbon", licence.includes("RedRibbon") && licence.includes("3.6.2") && licence.length > 1000, licence.length);
if (!EX) check("missingmons: the core's packs carry none of it", !has(`${CORE_BP}/MISSINGMONS_LICENSE.txt`) && !has(`${CORE_BP}/items/missingmons`) && !has(`${CORE_BP}/entities/0251_celebi.behavior.json`)
    && !read(`${CORE_RP}/textures/item_texture.json`).includes("missingmons_") && !read(`${CORE_RP}/textures/item_texture.json`).includes("0251_celebi_spawn_egg"));

// --- the cosmetics -----------------------------------------------------------------------------------------------------
const COSMETICS = { iono_plushie: false, mimikyu_plushie: false, chonkkachu: false, iono_headband: true, applin_hat: true };
const lang = read(`${RP}/texts/en_US.lang`);
const icons = json(`${RP}/textures/item_texture.json`).texture_data;
for (const [name, worn] of Object.entries(COSMETICS)) {
    const item = json(`${BP}/items/missingmons/${name}.json`)["minecraft:item"];
    check(`missingmons: ${name} is an item with its icon and name`, item.description.identifier === `missingmons:${name}` && !!icons[`missingmons_${name}`]
        && lang.includes(`item.missingmons:${name}.name=`));
    check(`missingmons: ${name} ${worn ? "is" : "is not"} worn on the head`, (item.components["minecraft:wearable"]?.slot === "slot.armor.head") === worn);
    const attachable = json(`${RP}/attachables/wearable_missingmons_${name}.json`)["minecraft:attachable"].description;
    check(`missingmons: ${name} has an attachable`, attachable.identifier === `missingmons:${name}`);
}
check("missingmons: the Iono Plushie's English name", lang.includes("item.missingmons:iono_plushie.name=Iono Plushie"));
check("missingmons: its species' spawn eggs have their icons in its own list", ["0251_celebi", "0923_pawmot", "1025_pecharunt"].every((s) => !!icons[`${s}_spawn_egg`]
    && has(`${RP}/textures/items/${s}_spawn_egg.png`)));

// --- its species -------------------------------------------------------------------------------------------------------
const OWN = ["0251_celebi", "0385_jirachi", "0492_shaymin", "0649_genesect", "0801_magearna", "0809_melmetal", "0891_kubfu", "0923_pawmot", "0987_fluttermane", "1025_pecharunt"];
check("missingmons: 26 species of its own, each an entity with its spawn egg item, its drops and its ball", Object.keys(CONTENT.tables.DEX_INFO).length === 26
    && OWN.every((s) => has(`${BP}/entities/${s}.behavior.json`) && has(`${RP}/entity/${s}.entity.json`) && has(`${BP}/items/balls/${s}.json`) && has(`${BP}/loot_tables/entities/${s}.json`)));
check("missingmons: content.register brings its species into the core's tables", ["cobblemon:p0251_celebi", "cobblemon:p0923_pawmot", "cobblemon:p1025_pecharunt"].every((t) => !!POKEMON[t]));
check("missingmons: its natural spawns join the core's spawn details", WORLD_SPAWNS.some((sp) => sp.entity === "cobblemon:p0923_pawmot") && SNACK_SPAWNS.some((sp) => sp.entity === "cobblemon:p0251_celebi"));
const lyc = CONTENT.lists.WORLD_SPAWNS.find((sp) => sp.id === "lycanroc-midday-1");
check("missingmons: a spawn detail its run changed replaces the core's with the same id", !!lyc && WORLD_SPAWNS.filter((sp) => sp.id === "lycanroc-midday-1").length === 1
    && JSON.stringify(WORLD_SPAWNS.find((sp) => sp.id === "lycanroc-midday-1")) === JSON.stringify(lyc));
check("missingmons: its species' egg groups, for fishing", JSON.stringify(FISH_EGG_GROUPS["cobblemon:p0806_blacephalon"]) === JSON.stringify(["undiscovered"]));
check("missingmons: Celebi rides on a shoulder", SHOULDER.includes("cobblemon:p0251_celebi"));
check("missingmons: the move clips its models lack are taken out", !("cobblemon:p0634_zweilous" in FX_ANIMS) && !("cobblemon:p0774_minior" in FX_BONES)
    && CONTENT.tables.FX_ANIMS["cobblemon:p0634_zweilous"] === null);
if (!EX) check("missingmons: its spawn rules are its own", has(`${BP}/spawn_rules/0923_pawmot.json`) && !has(`${CORE_BP}/spawn_rules/0923_pawmot.json`));

// --- the replaced looks ------------------------------------------------------------------------------------------------
check("missingmons: Minior's core colours with its core form are looks", Object.values(VARIANT_FORMS["cobblemon:p0774_minior"] ?? {}).some((f) => f.includes("core-form") && f.includes("-core")),
    JSON.stringify(VARIANT_FORMS["cobblemon:p0774_minior"]));
check("missingmons: its models of Cobblemon's species replace the core's entity files", ["0105_marowak", "0707_klefki", "0745_lycanroc", "1018_archaludon"].every((s) => has(`${RP}/entity/${s}.entity.json`)));

// --- Klefki's keys -----------------------------------------------------------------------------------------------------
const keys = LAYER_FEATURES["cobblemon:p0707_klefki"] ?? {};
check("missingmons: Klefki has four independent key features", JSON.stringify(Object.keys(keys).sort()) === JSON.stringify(["cobblemon:lf_keya", "cobblemon:lf_keyb", "cobblemon:lf_keyc", "cobblemon:lf_keyd"]), JSON.stringify(keys));
check("missingmons: keys a to c have 21 choices, d 20, all random", ["a", "b", "c"].every((k) => keys[`cobblemon:lf_key${k}`]?.[0] === 21) && keys["cobblemon:lf_keyd"]?.[0] === 20
    && Object.values(keys).every(([, random]) => random === 1));
check("missingmons: no other species has independent layers", JSON.stringify(Object.keys(LAYER_FEATURES)) === JSON.stringify(["cobblemon:p0707_klefki"]), JSON.stringify(Object.keys(LAYER_FEATURES)));
const klefki = json(`${BP}/entities/0707_klefki.behavior.json`)["minecraft:entity"].description.properties;
check("missingmons: Klefki's behavior entity declares the key properties", klefki["cobblemon:lf_keya"]?.range?.[1] === 20 && klefki["cobblemon:lf_keyd"]?.range?.[1] === 19
    && klefki["cobblemon:lf_keya"].client_sync === true);
const rc = json(`${RP}/render_controllers/0707_klefki.render_controllers.json`).render_controllers;
const hidden = (rc["controller.render.klefki"].part_visibility ?? []).filter((p) => Object.values(p)[0] === false).map((p) => Object.keys(p)[0]).sort();
check("missingmons: Klefki's base pass leaves its key bones to the key passes", JSON.stringify(hidden) === JSON.stringify(["key1", "key2", "key3", "key4", "key4_2"]), JSON.stringify(hidden));
check("missingmons: a key pass reads its property", rc["controller.render.klefki_lf_keya"]?.textures?.[0].includes("q.property('cobblemon:lf_keya')"));
const client = json(`${RP}/entity/0707_klefki.entity.json`)["minecraft:client_entity"].description;
check("missingmons: Klefki's client entity draws the four key passes", ["a", "b", "c", "d"].every((k) => client.render_controllers.includes(`controller.render.klefki_lf_key${k}`)));

// rolled once and kept, so a Klefki keeps its keys through a ball
function stand(typeId) {
    const dyn = {}, props = {};
    return { typeId, isValid: true, props, getDynamicProperty: (k) => dyn[k], setDynamicProperty: (k, v) => { dyn[k] = v; },
             getProperty: (k) => props[k], setProperty: (k, v) => { props[k] = v; } };
}
const k1 = stand("cobblemon:p0707_klefki");
M.syncLayerFeatures(k1);
const kept = JSON.parse(k1.getDynamicProperty("cobblemon:layer_features") ?? "{}");
check("missingmons: a new Klefki rolls each key", Object.keys(kept).length === 4 && Object.entries(kept).every(([id, v]) => Number.isInteger(v) && v >= 0 && v < keys[id][0]), JSON.stringify(kept));
check("missingmons: the rolled keys are on the entity", Object.entries(kept).every(([id, v]) => k1.props[id] === v));
const k2 = stand("cobblemon:p0707_klefki");
k2.setDynamicProperty("cobblemon:layer_features", JSON.stringify({ "cobblemon:lf_keya": 3, "cobblemon:lf_keyb": 0, "cobblemon:lf_keyc": 20, "cobblemon:lf_keyd": 19 }));
M.syncLayerFeatures(k2);
check("missingmons: a Klefki out of its ball keeps its keys", k2.props["cobblemon:lf_keya"] === 3 && k2.props["cobblemon:lf_keyc"] === 20 && k2.props["cobblemon:lf_keyd"] === 19);
const pika = stand("cobblemon:p0025_pikachu");
M.syncLayerFeatures(pika);
check("missingmons: other species are untouched", pika.getDynamicProperty("cobblemon:layer_features") === undefined && Object.keys(pika.props).length === 0);
check("missingmons: the keys go through the PC", read(`${CORE_BP}/scripts/main.js`).includes(`TERA_TYPE, DMAX_LEVEL, GMAX_FACTOR, "cobblemon:layer_features"]`));

// --- the add-ons whose data names its species --------------------------------------------------------------------------
// their data is written with every species (a run with MissingMons on), and each leaves out what this world lacks
const { RCT_TRAINERS } = await other("rctmod", "rct_trainers.js");
const rct = await other("rctmod", "rct.js");
const gian = RCT_TRAINERS["dumbass_gian_0023"], full = gian.team.map((m) => m.t);
const mm = ["cobblemon:p0801_magearna", "cobblemon:p0492_shaymin"];
check("missingmons: an RCT trainer's team names its species", gian.team.some((m) => m.t === "cobblemon:p0801_magearna") && gian.level === 93, JSON.stringify(gian.team.map((m) => m.t)));
rct.keepSpecies(new Set(Object.keys(POKEMON).filter((t) => !mm.includes(t))));
check("missingmons: without its species, an RCT trainer leaves them out and takes the highest level left", gian.team.length === full.filter((t) => !mm.includes(t)).length && gian.level === 92
    && gian.team.every((m) => m.t !== "cobblemon:p0801_magearna"), JSON.stringify({ level: gian.level, team: gian.team.map((m) => m.t) }));
rct.keepSpecies(new Set(Object.keys(POKEMON)));
check("missingmons: once its species are registered, the trainer brings them again", gian.team.length === full.length && gian.level === 93);
// MissingMons registering after Cobbreeding started: content.registered has it ask for the species again
if (!EX) {
    await startAddon("cobbreeding");
    await globalThis[Symbol.for("cobblemon-api")].request("missingmons", "content.register", CONTENT);
    for (let n = 0; n < 20; n++) { flush(); await new Promise((r) => setImmediate(r)); }
}
const { BREEDING } = await other("cobbreeding", "cobbreeding_data.js");
const cb = await other("cobbreeding", "cobbreeding.js");
check("missingmons: Cobbreeding's data names its species", !!BREEDING["cobblemon:p0921_pawmi"] && cb.typeOfKey("pawmi") === "cobblemon:p0921_pawmi");
cb.keepSpecies(new Set(Object.keys(BREEDING).filter((t) => t !== "cobblemon:p0921_pawmi")));
check("missingmons: without it, Cobbreeding breeds none of its species", !BREEDING["cobblemon:p0921_pawmi"] && cb.typeOfKey("pawmi") === undefined);
cb.keepSpecies(new Set(Object.keys(POKEMON)));
check("missingmons: once its species are registered, Cobbreeding breeds them again", !!BREEDING["cobblemon:p0921_pawmi"] && cb.typeOfKey("pawmi") === "cobblemon:p0921_pawmi");
check("missingmons: the core tells every add-on when content is registered", read(`${CORE_BP}/scripts/main.js`).includes('apiEmit("content.registered"'));
const LISTENERS = ["cobbreeding", "rctmod", "mythsandlegends", "cobblemonraiddens", "cobblemontrainerbattle", "fightorflight", "cobblenav", "cobblemonresearchtasks", "cobblecuisine"];
check("missingmons: every add-on that keeps the species list asks again on content.registered", LISTENERS.every((a) => read(`development_behavior_packs/${a}/scripts/main.js`).includes('api.on("content.registered"')),
    LISTENERS.filter((a) => !read(`development_behavior_packs/${a}/scripts/main.js`).includes('api.on("content.registered"')).join(", "));
