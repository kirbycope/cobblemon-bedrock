// scripts/safe_pastures.js (Cobblemon: SafePastures): the pastured Pokemon's damage sensor port.py writes, the blocked
// hit's clean-up, main.js's hook and the licence
import { check, mod } from "../harness.mjs";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const P = await mod("safe_pastures.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const entities = "development_behavior_packs/cobblemon/entities/";
const species = readdirSync(new URL(entities, root)).filter((f) => /^\d{4}_.*\.behavior\.json$/.test(f));

// --- the damage sensor ---------------------------------------------------------------------------------------------
{
    const bad = [];
    for (const file of species) {
        const entity = JSON.parse(read(entities + file))["minecraft:entity"];
        const triggers = [].concat(entity.components["minecraft:damage_sensor"]?.triggers ?? []);
        const first = triggers[0], f = first?.on_damage?.filters;
        const ok = f?.test === "has_component" && f.value === "minecraft:home" && first.on_damage.event === P.SAFE_EVENT
            && (first.deals_damage === false || first.deals_damage === "no") && !first.cause
            && entity.events?.[P.SAFE_EVENT] && entity.component_groups?.["cobblemon:pastured"]?.["minecraft:home"];
        if (!ok) bad.push(file);
    }
    check("every species blocks all damage first while pastured, and fires the clean-up event", species.length > 900 && bad.length === 0, `${bad.length} of ${species.length}: ${bad.slice(0, 5)}`);
    const homes = species.filter((file) => {
        const entity = JSON.parse(read(entities + file))["minecraft:entity"];
        const outside = Object.entries(entity.component_groups ?? {}).filter(([name, g]) => name !== "cobblemon:pastured" && g["minecraft:home"]);
        return entity.components["minecraft:home"] || outside.length;
    });
    check("only the pastured group gives a Pokemon minecraft:home, so the sensor means pastured", homes.length === 0, homes.slice(0, 5).join(", "));
}

// --- a blocked hit's clean-up ------------------------------------------------------------------------------------------
{
    const removed = [];
    let extinguished = false;
    const e = { isValid: true, extinguishFire: () => { extinguished = true; return true; }, getEffects: () => [{ typeId: "poison" }, { typeId: "slowness" }], removeEffect: (id) => removed.push(id) };
    P.clearHarm(e);
    check("a blocked hit puts out the Pokemon's fire and clears its effects (handleDamageEffects)", extinguished && removed.join() === "poison,slowness");
    P.clearHarm({ isValid: false, extinguishFire() { throw new Error("touched"); } });
    check("a Pokemon already gone is left alone", true);
}

// --- main.js and the pack ------------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("main.js starts SafePastures", main.includes('from "./safe_pastures.js"') && main.includes("startSafePastures();"));
    check("the mod's licence ships with the pack", existsSync(new URL("development_behavior_packs/cobblemon/SAFE_PASTURES_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/SAFE_PASTURES_LICENSE.txt").includes("chadlymasterson"));
}
