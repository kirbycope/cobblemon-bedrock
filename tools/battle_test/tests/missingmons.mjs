// MissingMons (RedRibbon): what port.py writes from it. Its models, textures and resolvers replace Cobblemon's and Mega
// Showdown's where they share a path, its species additions extend forms and evolutions and replace the rest, its spawn
// pools join Cobblemon's (numbers as Gson reads them), its five cosmetics are items, Klefki's four keys are independent
// layers, and the licence travels with the pack
import { check, M, mod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../../../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf-8");
const json = (rel) => JSON.parse(read(rel));
const has = (rel) => existsSync(new URL(rel, root));
const BP = "development_behavior_packs/cobblemon", RP = "development_resource_packs/cobblemon";
const { LAYER_FEATURES, VARIANT_FORMS } = await mod("variants.js");

// --- the licence -------------------------------------------------------------------------------------------------------
const licence = has(`${BP}/MISSINGMONS_LICENSE.txt`) ? read(`${BP}/MISSINGMONS_LICENSE.txt`) : "";
check("missingmons: the licence ships in the behavior pack, crediting RedRibbon", licence.includes("RedRibbon") && licence.includes("3.6.2") && licence.length > 1000, licence.length);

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

// --- the replaced looks ------------------------------------------------------------------------------------------------
check("missingmons: Minior's core colours with its core form are looks", Object.values(VARIANT_FORMS["cobblemon:p0774_minior"] ?? {}).some((f) => f.includes("core-form") && f.includes("-core")),
    JSON.stringify(VARIANT_FORMS["cobblemon:p0774_minior"]));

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
const kept = JSON.parse(k1.getDynamicProperty("cobblemon:layer_features"));
check("missingmons: a new Klefki rolls each key", Object.keys(kept).length === 4 && Object.entries(kept).every(([id, v]) => Number.isInteger(v) && v >= 0 && v < keys[id][0]), JSON.stringify(kept));
check("missingmons: the rolled keys are on the entity", Object.entries(kept).every(([id, v]) => k1.props[id] === v));
const k2 = stand("cobblemon:p0707_klefki");
k2.setDynamicProperty("cobblemon:layer_features", JSON.stringify({ "cobblemon:lf_keya": 3, "cobblemon:lf_keyb": 0, "cobblemon:lf_keyc": 20, "cobblemon:lf_keyd": 19 }));
M.syncLayerFeatures(k2);
check("missingmons: a Klefki out of its ball keeps its keys", k2.props["cobblemon:lf_keya"] === 3 && k2.props["cobblemon:lf_keyc"] === 20 && k2.props["cobblemon:lf_keyd"] === 19);
const pika = stand("cobblemon:p0025_pikachu");
M.syncLayerFeatures(pika);
check("missingmons: other species are untouched", pika.getDynamicProperty("cobblemon:layer_features") === undefined && Object.keys(pika.props).length === 0);
check("missingmons: the keys go through the PC", read(`${BP}/scripts/main.js`).includes(`TERA_TYPE, DMAX_LEVEL, GMAX_FACTOR, "cobblemon:layer_features"]`));
