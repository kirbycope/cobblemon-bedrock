// The legendary and mythical spawn rules port.py makes from the Legendary Encounters datapack (legendary_spawn_pools,
// create_spawn_rules): the conditions Zapdos gets and its share of a spot's picks against Cobblemon's own odds
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { check } from "../harness.mjs";

const pack = (path) => new URL(`../../../development_behavior_packs/cobblemon/${path}`, import.meta.url);
const rules = (name) => existsSync(pack(`spawn_rules/${name}.json`)) ? JSON.parse(readFileSync(pack(`spawn_rules/${name}.json`), "utf-8"))["minecraft:spawn_rules"] : null;
const ALL = readdirSync(pack("spawn_rules")).filter((f) => /^\d{4}_/.test(f)).map((f) => rules(f.slice(0, -5)));
const TAGS = JSON.parse(readFileSync(new URL("../../bedrock_biome_tags.json", import.meta.url), "utf-8"));
const MULT = JSON.parse(readFileSync(pack("scripts/spawn_multipliers.js"), "utf-8").match(/SPAWN_MULTIPLIERS = (.*);/)[1]);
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
