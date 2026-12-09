// Cobblemon: SafePastures, an add-on in its own packs (development_*_packs/safepastures): the damage sensor every
// Cobblemon species carries for a pastured Pokemon tagged cobblemon:pasture_safe (port.py's add_pasture_safe), the
// add-on tagging pastured Pokemon and clearing a blocked hit's harm (safe_pastures.js), its main.js and the packs
import { check, mod, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
if (!EX) await startAddon("safepastures");   // in EX, Cobblemon's main.js starts it
const P = await own("safepastures", "safe_pastures.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const entities = "development_behavior_packs/cobblemon/entities/";
const species = readdirSync(new URL(entities, root)).filter((f) => /^\d{4}_.*\.behavior\.json$/.test(f));

// --- the core's damage sensor ----------------------------------------------------------------------------------------
{
    const bad = [];
    for (const file of species) {
        const entity = JSON.parse(read(entities + file))["minecraft:entity"];
        const triggers = [].concat(entity.components["minecraft:damage_sensor"]?.triggers ?? []);
        const first = triggers[0], all = first?.on_damage?.filters?.all_of ?? [];
        const ok = all.some((f) => f.test === "has_component" && f.value === "minecraft:home")
            && all.some((f) => f.test === "has_tag" && f.value === P.SAFE_TAG)
            && first.on_damage.event === P.SAFE_EVENT && (first.deals_damage === false || first.deals_damage === "no") && !first.cause
            && entity.events?.[P.SAFE_EVENT] && entity.component_groups?.["cobblemon:pastured"]?.["minecraft:home"];
        if (!ok) bad.push(file);
    }
    check("every species blocks all damage first while pastured and tagged, and fires the clean-up event", species.length > 900 && bad.length === 0, `${bad.length} of ${species.length}: ${bad.slice(0, 5)}`);
    const homes = species.filter((file) => {
        const entity = JSON.parse(read(entities + file))["minecraft:entity"];
        const outside = Object.entries(entity.component_groups ?? {}).filter(([name, g]) => name !== "cobblemon:pastured" && g["minecraft:home"]);
        return entity.components["minecraft:home"] || outside.length;
    });
    check("only the pastured group gives a Pokemon minecraft:home, so the sensor means pastured", homes.length === 0, homes.slice(0, 5).join(", "));
    check("without the add-on nothing carries the tag, so the core's Pokemon take damage as before",
        !/pasture_safe/.test(read("src/scripts/main.js")) && !/pasture_safe/.test(read("development_behavior_packs/cobblemon/scripts/main.js")));
}

// --- the tag ------------------------------------------------------------------------------------------------------------
const pokemon = (over = {}) => {
    const tags = new Set(over.tags ?? []), families = over.families ?? ["pokemon", "owned"];
    return { id: over.id ?? "1", isValid: true, matches: (q) => (q.families ?? []).every((f) => families.includes(f)),
        hasTag: (t) => tags.has(t), addTag: (t) => { tags.add(t); return true; }, tags, ...over.extra };
};
const tick = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setImmediate(r)); };
// a stand-in api: pokemon.get answers pastured for the ids given
const fakeApi = (pastured, asked = []) => ({ connected: true, ready: [], onReady(fn) { this.ready.push(fn); },
    request: async (op, args) => { asked.push([op, args]); if (args.entity === "gone") throw new Error("not_found"); return { pastured: pastured.includes(args.entity) }; } });
{
    const p = pokemon();
    P.protect(p);
    check("the pasture event's Pokemon gets the tag", p.tags.has(P.SAFE_TAG));
    P.protect({ isValid: false });
    P.protect({ isValid: true, hasTag() { throw new Error("gone"); } });
    check("an entity gone or throwing is left alone", true);
    const asked = [], api = fakeApi(["10"], asked);
    const out = pokemon({ id: "10" }), home = pokemon({ id: "11" }), wild = pokemon({ id: "12", families: ["pokemon"] }), villager = pokemon({ id: "13", families: ["mob"] });
    for (const e of [out, home, wild, villager]) P.protectLoaded(api, e);
    P.protectLoaded(api, pokemon({ id: "gone" }));
    await tick();
    check("an owned Pokemon that loads untagged is tagged when pokemon.get says it is pastured", out.tags.has(P.SAFE_TAG) && !home.tags.has(P.SAFE_TAG));
    check("a wild Pokemon or anything else is not even asked about", asked.every(([op, a]) => op === "pokemon.get" && ["10", "11", "gone"].includes(a.entity)) && asked.length === 3);
    asked.length = 0;
    P.protectLoaded(api, out);
    check("nor one already tagged", asked.length === 0);
}

// --- the events ---------------------------------------------------------------------------------------------------------
{
    const subs = {}, saved = world.afterEvents, dims = world.getDimension;
    world.afterEvents = { dataDrivenEntityTrigger: { subscribe: (fn, opts) => { subs.trigger = fn; subs.opts = opts; } }, entityLoad: { subscribe: (fn) => { subs.load = fn; } } };
    const loaded = pokemon({ id: "20" });
    world.getDimension = (id) => ({ getEntities: (q) => (id === "overworld" && q.families?.includes("owned") ? [loaded] : []) });
    try {
        const api = fakeApi(["20", "21"]);
        P.startSafePastures(api);
        check("it listens for the pasture and clean-up events only", subs.opts?.eventTypes?.includes(P.SAFE_EVENT) && subs.opts.eventTypes.includes(P.PASTURE_EVENT) && subs.opts.eventTypes.length === 2);
        const p = pokemon();
        subs.trigger({ entity: p, eventId: P.PASTURE_EVENT });
        check("pasturing tags the Pokemon at once (the script API cannot see minecraft:home, so the event is the sign)", p.tags.has(P.SAFE_TAG));
        const old = pokemon({ id: "21" });
        subs.load({ entity: old });
        await tick();
        check("one pastured before the add-on came is tagged as it loads", old.tags.has(P.SAFE_TAG));
        for (const fn of api.ready) fn();
        await tick();
        check("and those already loaded when the add-on connects", loaded.tags.has(P.SAFE_TAG));
        const removed = [];
        let out = false;
        const hit = pokemon({ extra: { extinguishFire: () => { out = true; return true; }, getEffects: () => [{ typeId: "poison" }, { typeId: "slowness" }], removeEffect: (id) => removed.push(id) } });
        subs.trigger({ entity: hit, eventId: P.SAFE_EVENT });
        check("a blocked hit puts out the Pokemon's fire and clears its effects (handleDamageEffects)", out && removed.join() === "poison,slowness");
        P.clearHarm({ isValid: false, extinguishFire() { throw new Error("touched"); } });
        check("a Pokemon already gone is left alone", true);
    } finally { world.afterEvents = saved; world.getDimension = dims; }
}

// --- main.js and the packs --------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    check("the core holds none of SafePastures", !/safe_pastures|startSafePastures/.test(src) && !/safe_pastures|startSafePastures/.test(main));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.safepastures, bp = JSON.parse(read("development_behavior_packs/safepastures/manifest.json"));
        const rp = JSON.parse(read("development_resource_packs/safepastures/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header
            && rp.header.uuid === parts.uuids.resource_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read("development_behavior_packs/safepastures/SAFE_PASTURES_LICENSE.txt").includes("chadlymasterson"));
    }
    const smain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/safepastures/main.js" : "development_behavior_packs/safepastures/scripts/main.js");
    check("main.js connects to Cobblemon and starts SafePastures", smain.includes('id: "safepastures"') && smain.includes("startSafePastures(api);"));
}
