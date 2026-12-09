// A behavior entity is not merged across packs: an add-on's file of the same name replaces the core's whole. So an add-on's
// copy of one of Cobblemon's Pokemon must carry every property, component group and event Cobblemon's own copy has, or the
// core's features stop for that species once the add-on is installed. Mega Showdown's 109 copies, cut on 8 Dec 2026, lacked
// everything the core gained after (scripted combat, retaliation, the API's follow and flee, pasture safety, the spawn
// multiplier events its spawn rules fire). Every add-on species needs the same core parts.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { check } from "../harness.mjs";

if (!process.env.COBBLEMON_EX) {
    const BP = new URL("../../../development_behavior_packs/", import.meta.url);
    const entity = (pack, name) => JSON.parse(readFileSync(new URL(`${pack}/entities/${name}`, BP), "utf8"))["minecraft:entity"];
    const names = (e) => [
        ...Object.keys(e.description.properties ?? {}).map((k) => `property ${k}`),
        ...Object.keys(e.component_groups ?? {}).map((k) => `group ${k}`),
        ...Object.keys(e.events ?? {}).map((k) => `event ${k}`),
    ];
    // what an add-on leaves out on purpose: MissingMons' Applin has its own spawn rule, which fires no multiplier events,
    // and its Archaludon has no land seat (as in a run of port.py with every part)
    const ALLOWED = new Set(["missingmons 0840_applin event cobblemon:spawn_mult_1", "missingmons 0840_applin event cobblemon:spawn_mult_2",
        "missingmons 0840_applin event cobblemon:spawn_mult_3", "missingmons 1018_archaludon group cobblemon:seat_land",
        "missingmons 1018_archaludon event cobblemon:seat_land"]);
    const CORE_PARTS = ["property cobblemon:scripted_combat", "group cobblemon:api_follower", "group cobblemon:api_fleeing",
        "event cobblemon:scripted_combat", "event cobblemon:pasture_safe", "event cobblemon:api_follow", "event cobblemon:api_flee"];
    const lacking = [], bare = [];
    let overrides = 0, species = 0;
    for (const pack of readdirSync(BP).filter((p) => p !== "cobblemon" && existsSync(new URL(`${p}/entities/`, BP)))) {
        for (const name of readdirSync(new URL(`${pack}/entities/`, BP)).filter((n) => /^\d{4}_.*\.behavior\.json$/.test(n))) {
            const own = new Set(names(entity(pack, name))), stem = name.replace(".behavior.json", "");
            species++;
            const missing = CORE_PARTS.filter((p) => !own.has(p));
            if (missing.length) bare.push(`${pack} ${stem}: ${missing.join(", ")}`);
            if (!existsSync(new URL(`cobblemon/entities/${name}`, BP))) continue;
            overrides++;
            for (const part of names(entity("cobblemon", name))) {
                if (!own.has(part) && !ALLOWED.has(`${pack} ${stem} ${part}`)) lacking.push(`${pack} ${stem}: ${part}`);
            }
        }
    }
    check(`add-ons: each copy of a Cobblemon species keeps every property, group and event of Cobblemon's (${overrides} copies)`,
        overrides > 100 && lacking.length === 0, `${lacking.length}: ${lacking.slice(0, 5).join("; ")}`);
    check(`add-ons: every add-on species has the core's scripted combat, API follow and flee and pasture safety (${species})`,
        species > overrides && bare.length === 0, `${bare.length}: ${bare.slice(0, 5).join("; ")}`);
}
