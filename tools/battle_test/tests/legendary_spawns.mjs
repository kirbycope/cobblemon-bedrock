// Legendary Encounters, an add-on in its own packs (development_*_packs/legendary_encounters): the legendary and mythical
// spawn rules port.py makes from the datapack (legendary_spawn_pools, create_spawn_rules' second pass), the conditions
// Zapdos gets and its share of a spot's picks against Cobblemon's own odds, the data its script hands Cobblemon, and
// Cobblemon's side of it (spawn.natural, the reserved cobblemon:spawn_mult_<n> events)
import { M, D, check, mod, addonMod, startAddon } from "../harness.mjs";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const started = EX ? null : await startAddon("legendary_encounters");
const XM = await own("legendary_encounters", "main.js");
const LE = (await own("legendary_encounters", "legendary_encounters_data.js")).LEGENDARY_SPAWNS;
const api = started ?? XM.api;

const pack = (path, id = "cobblemon") => new URL(`../../../development_behavior_packs/${id}/${path}`, import.meta.url);
const readRules = (id) => (name) => existsSync(pack(`spawn_rules/${name}.json`, id)) ? JSON.parse(readFileSync(pack(`spawn_rules/${name}.json`, id), "utf-8"))["minecraft:spawn_rules"] : null;
const coreRules = readRules("cobblemon"), leRules = readRules("legendary_encounters");
const rules = (name) => leRules(name) ?? coreRules(name);
const ALL = ["cobblemon", "legendary_encounters"].flatMap((id) => readdirSync(pack("spawn_rules", id)).filter((f) => /^\d{4}_/.test(f)).map((f) => readRules(id)(f.slice(0, -5))));
const TAGS = JSON.parse(readFileSync(new URL("../../bedrock_biome_tags.json", import.meta.url), "utf-8"));
const CORE_MULT = JSON.parse(readFileSync(pack("scripts/spawn_multipliers.js"), "utf-8").match(/SPAWN_MULTIPLIERS = (.*);/)[1]);
const MULT = { ...CORE_MULT, ...Object.fromEntries(Object.entries(LE).map(([t, v]) => [t, v.conditions])) };
const event = (c) => c["minecraft:herd"]?.event ?? "";

{
    // the Legendary Encounters datapack's "weather" key is no SpawningCondition field, so Zapdos spawns in any weather
    const zapdos = rules("0145_zapdos").conditions;
    check("Zapdos tests no weather", zapdos.length > 0 && zapdos.every((c) => !event(c).startsWith("cobblemon:spawn_weather_")));
    check("and carries the least weight, 1", zapdos.every((c) => c["minecraft:weight"].default === 1));
    // at 1 a weight under 1 would come up to 72 times as often as Cobblemon's: the condition fires cobblemon:spawn_mult_<n>
    // with a top of 1 over its share and nothing else to test, so the script keeps it that share of the time
    const keep = zapdos.map((c) => MULT["cobblemon:p0145_zapdos"]?.[+event(c).split("_").pop()]);
    check("a sub-1 condition carries its keep factor, a top over 1 with no multipliers", zapdos.every((c) => event(c).startsWith("cobblemon:spawn_mult_")) && keep.every((e) => e && e.top > 1 && e.wm.length === 0 && !e.was), JSON.stringify(keep));
}
{
    // Zapdos' kept share in the savanna at noon (rules there by their filters, each thinned by its top as the script thins
    // it) against Cobblemon's: the ultra-rare bucket's 0.2 percent times its 0.6 over the 121.6 of the bucket there
    // (compare.py legendary: 0.0010 percent), within a factor of 3 where the floor at 1 made it 4.2 times that
    const passes = (f, tags) => Array.isArray(f) ? f.every((x) => passes(x, tags)) : f.all_of ? f.all_of.every((x) => passes(x, tags))
        : f.any_of ? f.any_of.some((x) => passes(x, tags)) : f.none_of ? !f.none_of.some((x) => passes(x, tags))
        : f.test === "has_biome_tag" ? tags.includes(f.value) === (f.operator !== "!=") : true;
    let total = 0, zapdos = 0;
    for (const r of ALL) {
        if (r.description.population_control !== "animal") continue;
        for (const c of r.conditions) {
            if (!passes(c["minecraft:biome_filter"], TAGS.savanna) || !("minecraft:spawns_on_surface" in c)) continue;
            const b = c["minecraft:brightness_filter"], h = c["minecraft:height_filter"], base = c["minecraft:spawns_on_block_filter"];
            if ((b && !(b.min <= 15 && 15 <= b.max)) || (h && !(h.min <= 70 && 70 <= h.max)) || (base && !base.includes("minecraft:grass_block"))) continue;
            let w = c["minecraft:weight"].default, ev = event(c);
            if (ev.startsWith("cobblemon:spawn_mult_")) { const e = MULT[r.description.identifier][+ev.split("_").pop()]; w /= e.top; ev = e.was ?? ""; }
            if (/spawn_weather_(rain|thunder)|spawn_slime_chunk/.test(ev)) continue;
            total += w; if (r.description.identifier === "cobblemon:p0145_zapdos") zapdos += w;
        }
    }
    const ratio = (zapdos / total) / (0.002 * 0.6 / 121.6);
    check("Zapdos' kept share in the savanna is Cobblemon's within a factor of 3", ratio > 1 / 3 && ratio < 3, `${ratio.toFixed(2)} times, ${(100 * zapdos / total).toFixed(5)}%`);
}
{
    // the add-on's own packs carry its rules; Cobblemon's carry none of a legendary's, and keep its spawn events empty
    const leFiles = readdirSync(pack("spawn_rules", "legendary_encounters"));
    check("the add-on carries its legendaries' spawn rules, Cobblemon's pack none of them", leFiles.length >= 15 && leFiles.every((f) => !existsSync(pack(`spawn_rules/${f}`))), `${leFiles.length} rules`);
    check("every one of them is in the data the script hands Cobblemon", leFiles.every((f) => LE[JSON.parse(readFileSync(pack(`spawn_rules/${f}`, "legendary_encounters"), "utf-8"))["minecraft:spawn_rules"].description.identifier]));
    check("Zapdos rolls in the datapack's levels", JSON.stringify(LE["cobblemon:p0145_zapdos"]?.levels) === "[50,70]", JSON.stringify(LE["cobblemon:p0145_zapdos"]?.levels));
    const zapdos = JSON.parse(readFileSync(pack("entities/0145_zapdos.behavior.json"), "utf-8"))["minecraft:entity"].events;
    check("Cobblemon's Zapdos keeps four empty spawn events for the add-on's rules", [0, 1, 2, 3].every((n) => JSON.stringify(zapdos[`cobblemon:spawn_mult_${n}`]) === "{}"));
    const pikachu = JSON.parse(readFileSync(pack("entities/0025_pikachu.behavior.json"), "utf-8"))["minecraft:entity"].events;
    check("a species with spawns of its own reserves none", !Object.keys(pikachu).some((k) => /^cobblemon:spawn_mult_[0-3]$/.test(k)) || (CORE_MULT["cobblemon:p0025_pikachu"]?.length ?? 0) > 0);
    check("the add-on's licence notice sits in its pack, not Cobblemon's", existsSync(pack("LEGENDARY_ENCOUNTERS_LICENSE.txt", "legendary_encounters")) && !existsSync(pack("LEGENDARY_ENCOUNTERS_LICENSE.txt")));
}
{
    // spawn.natural: Cobblemon takes each legendary's conditions and levels, and refuses a species it spawns itself
    const z = "cobblemon:p0145_zapdos", pikachu = "cobblemon:p0025_pikachu";
    const out = await api.request("spawn.natural", { species: { [z]: LE[z], [pikachu]: { levels: [1, 2], conditions: [] } } });
    check("spawn.natural takes Zapdos and refuses Pikachu, which Cobblemon spawns itself", out.taken.includes(z) && out.refused.includes(pikachu), JSON.stringify(out));
    check("and Zapdos now rolls in 50 to 70", JSON.stringify(D.POKEMON[z].range) === "[50,70]" && D.POKEMON[z].level === 50, JSON.stringify(D.POKEMON[z].range));
    check("a species past the reserved events is refused", (await api.request("spawn.natural", { species: { "cobblemon:p0146_moltres": { levels: [50, 70], conditions: [{}, {}, {}, {}, {}] } } })).refused.length === 1);
    const levels = new Set(Array.from({ length: 200 }, () => M.wildLevel({ typeId: z })));
    check("a wild Zapdos rolls its level there", [...levels].every((n) => n >= 50 && n <= 70) && levels.size > 10, [...levels].sort().join());
}
