// The screens that draw the player's inventory (the campfire pot, CobbleCuisine's Mixer) look an item's icon up in the
// core's ITEM_ICONS, and show a '?' for an item missing from it. An add-on's items get there through content.register:
// every add-on item is in its content.js ITEM_ICONS, pointing at a texture its resource pack (or Cobblemon's) has, and
// its main.js hands that table over. Thirteen add-ons and Badges had none until 9 Dec 2026 (tools/split/addon_icons.py).
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { check } from "../harness.mjs";

if (!process.env.COBBLEMON_EX) {
    const ROOT = new URL("../../../", import.meta.url);
    const read = (rel) => readFileSync(new URL(rel, ROOT), "utf8");
    const pot = read("development_behavior_packs/cobblemon/scripts/pot.js");
    const core = JSON.parse(pot.match(/export const ITEM_ICONS = (\{.*?\});\r?\n/s)[1]);
    const items = (dir) => readdirSync(new URL(dir, ROOT)).flatMap((f) => statSync(new URL(`${dir}/${f}`, ROOT)).isDirectory()
        ? items(`${dir}/${f}`) : f.endsWith(".json") ? [JSON.parse(read(`${dir}/${f}`))["minecraft:item"].description.identifier] : []);
    const unregistered = [], untextured = [], silent = [];
    let total = 0;
    for (const pack of readdirSync(new URL("development_behavior_packs/", ROOT)).filter((p) => p !== "cobblemon"
        && existsSync(new URL(`development_behavior_packs/${p}/items`, ROOT)))) {
        const ids = items(`development_behavior_packs/${pack}/items`).filter((id) => !core[id]);
        if (!ids.length) continue;
        const contentPath = `development_behavior_packs/${pack}/scripts/content.js`;
        const text = existsSync(new URL(contentPath, ROOT)) ? read(contentPath) : "";
        const icons = text ? JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)).tables?.ITEM_ICONS ?? {} : {};
        const main = existsSync(new URL(`development_behavior_packs/${pack}/scripts/main.js`, ROOT)) ? read(`development_behavior_packs/${pack}/scripts/main.js`) : "";
        if (!/content\.register", CONTENT/.test(main)) silent.push(pack);
        for (const id of ids) {
            total++;
            if (!icons[id]) { unregistered.push(`${pack} ${id}`); continue; }
            const png = (p) => existsSync(new URL(`development_resource_packs/${p}/textures/${icons[id]}.png`, ROOT));
            if (!png(pack) && !png("cobblemon")) untextured.push(`${pack} ${id} ${icons[id]}`);
        }
    }
    check(`icons: every add-on item has an icon in its content.js (${total} items)`, total > 6000 && !unregistered.length, unregistered.slice(0, 5).join(", "));
    check("icons: each icon is a texture the add-on's or Cobblemon's resource pack has", !untextured.length, untextured.slice(0, 5).join(", "));
    check("icons: each add-on with items hands its content.js to content.register", !silent.length, silent.join(", "));

    // every item of every pack shows a texture in the inventory: its minecraft:icon is a key some pack's item_texture.json
    // names, and that file is in some pack (Bedrock looks both up across the whole stack). Trainer Battle's 13 keys were
    // left in Cobblemon's list by an earlier run, which stopped port.py copying the files, so its pack shipped with none.
    // The Strange Ball has no item icon in Cobblemon either (only its thrown model's texture).
    const RPS = readdirSync(new URL("development_resource_packs/", ROOT));
    const keys = {};
    for (const rp of RPS) {
        const p = `development_resource_packs/${rp}/textures/item_texture.json`;
        if (existsSync(new URL(p, ROOT))) Object.assign(keys, JSON.parse(read(p)).texture_data);
    }
    const first = (e) => { const t = Array.isArray(e?.textures) ? e.textures[0] : e?.textures; return typeof t === "object" ? t?.path : t; };
    const blank = [];
    let all = 0;
    for (const pack of readdirSync(new URL("development_behavior_packs/", ROOT)).filter((p) => existsSync(new URL(`development_behavior_packs/${p}/items`, ROOT)))) {
        const walk = (dir) => readdirSync(new URL(dir, ROOT)).flatMap((f) => statSync(new URL(`${dir}/${f}`, ROOT)).isDirectory() ? walk(`${dir}/${f}`) : f.endsWith(".json") ? [`${dir}/${f}`] : []);
        for (const file of walk(`development_behavior_packs/${pack}/items`)) {
            const item = JSON.parse(read(file))["minecraft:item"], icon = item.components?.["minecraft:icon"];
            const key = typeof icon === "string" ? icon : icon?.texture ?? icon?.textures?.default;
            if (!key) continue;
            all++;
            const tex = first(keys[key]);
            if (item.description.identifier !== "cobblemon:strange_ball"
                && !(tex && RPS.some((rp) => [".png", ".tga"].some((ext) => existsSync(new URL(`development_resource_packs/${rp}/${tex}${ext}`, ROOT))))))
                blank.push(`${item.description.identifier} ${key}`);
        }
    }
    check(`icons: every item's icon is a texture some pack has (${all} items)`, all > 8000 && !blank.length, blank.slice(0, 5).join(", "));
}
