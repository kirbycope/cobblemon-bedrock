// An add-on's client entity is merged with the core's of the same identifier: the geometry map is the core's keys and
// then the add-on's, each resolved to a model of that id in either pack, and the locators of all of them are merged, each name
// placed once. A name two geometries place differently logs a Content Log error on every launch (MissingMons' Alolan
// Marowak and Lycanroc logged 26), so cut_addon.py ships the geometries only the core lists without locators and places
// the add-on's own locators where the core's copies put them.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { check } from "../harness.mjs";

if (!process.env.COBBLEMON_EX) {
    const RP = new URL("../../../development_resource_packs/", import.meta.url);
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir)]));
    const geometries = (pack) => {
        const found = new Map(), dir = new URL(`${pack}/models/`, RP);
        if (!existsSync(dir)) return found;
        for (const file of walk(dir).filter((f) => f.pathname.endsWith(".json"))) {
            let data;
            try { data = JSON.parse(readFileSync(file, "utf8")); } catch { continue; }
            for (const geo of data["minecraft:geometry"] ?? []) found.set(geo.description.identifier, geo);
        }
        return found;
    };
    const entityGeometry = (pack, name) => JSON.parse(readFileSync(new URL(`${pack}/entity/${name}`, RP), "utf8"))["minecraft:client_entity"].description.geometry ?? {};
    const core = geometries("cobblemon");
    const clashes = [];
    let merged = 0;
    for (const pack of readdirSync(RP).filter((p) => p !== "cobblemon" && existsSync(new URL(`${p}/entity/`, RP)))) {
        const own = geometries(pack);
        for (const name of readdirSync(new URL(`${pack}/entity/`, RP)).filter((n) => existsSync(new URL(`cobblemon/entity/${n}`, RP)))) {
            merged++;
            // the client has resolved an id both packs define to either copy (Lycanroc Midday to the core's), so both are tried
            for (const pick of [(id) => own.get(id) ?? core.get(id), (id) => core.get(id) ?? own.get(id)]) {
                const placed = new Map();
                for (const [key, id] of Object.entries({ ...entityGeometry("cobblemon", name), ...entityGeometry(pack, name) })) {
                    for (const bone of pick(id)?.bones ?? []) {
                        for (const [locator, at] of Object.entries(bone.locators ?? {})) {
                            const where = JSON.stringify(at);
                            if (!placed.has(locator)) placed.set(locator, [key, where]);
                            else if (placed.get(locator)[1] !== where) clashes.push(`${pack} ${name} ${key}.${locator} vs ${placed.get(locator)[0]}`);
                        }
                    }
                }
            }
        }
    }
    check(`add-ons: no locator clashes where an add-on's client entity merges with the core's (${merged} entities)`, merged > 0 && clashes.length === 0, clashes.slice(0, 5).join("; "));
}
