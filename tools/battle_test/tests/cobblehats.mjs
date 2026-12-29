// CobbleHats & More, an add-on in its own packs (development_*_packs/cobblehats): what a bag gives (loot_table/bag), a bag on a
// line, each new hat counted and the three rewards (advancement/hats), and the packs port.py wrote for it
import { check, addonMod, startAddon, mod, textOf } from "../harness.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (name) => (EX ? mod(`addons/cobblehats/${name}`) : addonMod("cobblehats", name));
const root = new URL("../../../", import.meta.url), bp = "development_behavior_packs/cobblehats", rp = "development_resource_packs/cobblehats";
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf-8"));

await startAddon("cobblehats");
const H = await own("cobble_hats.js"), D = await own("hats_data.js");

function player(free = 36) {
    const store = new Map(), got = [], p = { id: `hat${Math.random()}`, isValid: true, got, said: [], dropped: [], location: { x: 0, y: 0, z: 0 },
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => store.set(k, v), playSound() { }, sendMessage: (m) => p.said.push(textOf(m)),
        dimension: { spawnItem: (it) => p.dropped.push(it.typeId) } };
    const container = { size: 36, getItem: (i) => (got[i] ? { typeId: got[i] } : undefined), addItem: (it) => { if (got.length >= free) return it; got.push(it.typeId); } };
    p.getComponent = () => ({ container });
    return p;
}
const rolls = (...n) => () => n.shift() ?? 0;

// --- the bags
check("32 hats and 23 shiny ones, 55 in all", D.HATS.length === 32 && D.SHINY.length === 23 && H.TOTAL === 55, `${D.HATS.length} ${D.SHINY.length} ${H.TOTAL}`);
check("a Pokebag gives a shiny hat 5 times in 100", D.SHINY_CHANCE === 0.05 && H.draw(false, rolls(0.05, 0)) === D.HATS[0][0] && H.draw(false, rolls(0.049, 0)) === D.SHINY[0][0]);
check("a Masterbag always does", H.draw(true, rolls(0.999)) === D.SHINY.at(-1)[0]);
check("every hat can come out", new Set(D.HATS.map((_, i) => H.draw(false, rolls(0.9, (i + 0.5) / D.HATS.length)))).size === 32);
const p = player();
H.opened(p, H.POKEBAG, rolls(0.9, 0)); H.opened(p, "minecraft:apple", rolls(0.9, 0));
check("opening one puts a hat in the inventory, eating an apple does not", p.got.join() === D.HATS[0][0], p.got.join());
const full = player(0);
H.opened(full, H.MASTERBAG, rolls(0));
check("with no room it falls at the player's feet", full.dropped.join() === D.SHINY[0][0]);

// --- fishing
const f = player();
H.fished(f, rolls(0.03)); check("97 catches in 100 bring no bag", f.got.length === 0 && D.FISHING_CHANCE === 0.03);
H.fished(f, rolls(0.029)); check("three do, and it says so", f.got.join() === H.POKEBAG && f.said.at(-1).includes("You fished up: "), f.said.at(-1));

// --- the collection
const c = player(), all = [...D.HATS, ...D.SHINY].map(([id]) => id);
H.found(c, "minecraft:stone"); check("a stone is no hat", H.owned(c).length === 0);
H.found(c, all[0]);
check("the first hat is new, one of 55, and brings a Pokebag", c.said[0].includes("NEW!") && c.said[0].includes("Goomy Hat") && c.said[0].includes("1/55") && c.got.join() === H.POKEBAG, c.said.join(" | "));
H.found(c, all[0]); check("the same hat again is not", c.said.length === 2 && H.owned(c).length === 1, c.said.join(" | "));
for (const id of all.slice(1, 9)) H.found(c, id);
check("nine bring no more bags", c.got.length === 1);
H.found(c, all[9]); check("the tenth brings a Pokebag", c.got.join() === [H.POKEBAG, H.POKEBAG].join());
for (const id of all.slice(10, 25)) H.found(c, id);
check("the 25th a Masterbag", c.got.length === 3 && c.got[2] === H.MASTERBAG, c.got.join());
const j = player(); j.got.push(all[3]);
H.lookOver(j); check("a hat already carried counts on joining", H.owned(j).join() === all[3]);

// --- the packs
if (!EX) {
    const items = json(`${rp}/textures/item_texture.json`).texture_data, clips = json(`${rp}/animations/hats.animation.json`).animations;
    const missing = [];
    for (const id of all) {
        const name = id.split(":")[1], item = json(`${bp}/items/${name}.json`)["minecraft:item"], look = json(`${rp}/attachables/${name}.json`)["minecraft:attachable"].description;
        const geo = json(`${rp}/models/entity/${name}.geo.json`)["minecraft:geometry"][0], hat = geo.bones.find((b) => b.name === "hat_model");
        if (item.components["minecraft:wearable"].slot !== "slot.armor.head") missing.push(`${name} slot`);
        for (const [key, t] of Object.entries(look.textures)) if (key !== "enchanted" && !existsSync(new URL(`${rp}/${t}.png`, root))) missing.push(`${name} ${t}`);
        if (!existsSync(new URL(`${rp}/${items[item.components["minecraft:icon"]].textures}.png`, root))) missing.push(`${name} icon`);
        if (geo.description.identifier !== look.geometry.default || hat.parent !== "head" || !hat.cubes.length) missing.push(`${name} geometry`);
        if (clips[look.animations.worn]?.bones.hat_model.scale.length !== 3) missing.push(`${name} worn`);
    }
    check("every hat goes on the head, with its icon, texture, geometry and worn size", !missing.length, missing.join(", "));
    check("nothing in the pack but the hats and the two bags", readdirSync(new URL(`${bp}/items`, root)).length === 57);
    const table = json("development_behavior_packs/cobblemon/loot_tables/gameplay/fishing.json"), slot = "loot_tables/slots/cobblehats/gameplay/fishing.json";
    check("the fishing table names the bag's slot after its own pool, empty in Cobblemon's pack", table.pools.length >= 2 && table.pools.some((q) => q.entries[0].name === slot)
        && json(`development_behavior_packs/cobblemon/${slot}`).pools.length === 0 && json(`${bp}/${slot}`).pools[0].entries[0].name === H.POKEBAG);
}
