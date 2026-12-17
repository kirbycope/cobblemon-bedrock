// Diffs the data tables of two runs' generated script modules, for an add-on whose content is cut from a traced run
// (docs/split_ex.md): what the add-on's run adds to or changes in each exported table, by key, written as the
// add-on's content.js, which it hands the core through content.register.
//
//   node tools/split/content_diff.mjs --run <worktree> --vanilla . --modules data.js,variants.js --out <content.js>
//
// Each scripts folder is copied to a temporary folder marked an ES module package and loaded through the battle tests'
// module hook (tools/battle_test/loader.mjs), which stands in for @minecraft/*.
// An exported object is diffed by key, a key whose value differs (deep) or is new going into the add-on's table; an
// exported array or scalar that differs is reported, since content.register replaces entries by key only.
import { pathToFileURL } from "node:url";
import { writeFileSync, existsSync, mkdtempSync, cpSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
};
const run = resolve(arg("run")), vanilla = resolve(arg("vanilla", "."));
const modules = arg("modules", "").split(",").filter(Boolean);
const out = arg("out");
register("../battle_test/loader.mjs", import.meta.url);
const copies = {};
const scripts = (root) => {
    if (!copies[root]) {
        copies[root] = mkdtempSync(join(tmpdir(), "content-diff-"));
        cpSync(join(root, "development_behavior_packs", "cobblemon", "scripts"), copies[root], { recursive: true });
        writeFileSync(join(copies[root], "package.json"), JSON.stringify({ type: "module" }));
    }
    return copies[root];
};

const load = async (root, name) => {
    const file = join(scripts(root), name);
    if (!existsSync(file)) return null;
    return import(pathToFileURL(file).href);
};

// what content.register takes (src/scripts/main.js CONTENT_TABLES and CONTENT_LISTS)
const TABLES = new Set(["POKEMON", "MOVES", "VARIANT_LOOKS", "VARIANT_FORMS", "SHINY_VARIANTS", "DEX_INFO", "DEX_VARIATIONS", "DEX_EVO_TREES", "DEX_EVO_OF",
    "ABILITY_NAMES", "ABILITY_DESC", "MOVE_DESC", "HELD_INDEX", "DISPLAY_INDEX", "ITEM_ICONS", "TOOLTIPS", "MEDICINE", "COSMETICS", "TM_SPECIES", "RIDES",
    "FX_ANIMS", "FX_BONES", "FX_PRIMARY", "SENDOUT_WATER", "SEASONINGS", "SEASONING_FILTERS", "POT_PROCESSORS", "COMPOSTABLES",
    "FISH_EGG_GROUPS", "SPAWN_MULTIPLIERS", "LAYER_FEATURES"]);
const LISTS = new Set(["HELD_ITEMS", "POT_SHAPED", "POT_SHAPELESS", "CHEST_LOOT", "DEFENDERS", "WORLD_SPAWNS", "SPECIAL_SPAWNS", "SNACK_SPAWNS",
    "SHOULDER", "BED_SLEEPERS", "PARTY_FACES"]);

const tables = {}, lists = {}, notes = [];
let dex = null;
for (const name of modules) {
    let a, b;
    try {
        [a, b] = [await load(vanilla, name), await load(run, name)];
    } catch (e) {
        notes.push(`${name}: not loadable in node (${e.message.split("\n")[0]})`);
        continue;
    }
    if (!b) { notes.push(`${name}: not in the run`); continue; }
    for (const [exp, value] of Object.entries(b)) {
        if (typeof value === "function") continue;   // hand-written code, not a table
        const base = a?.[exp];
        if (isDeepStrictEqual(base, value)) continue;
        if (exp === "NATIONAL") continue;   // the Pokedex's order: content.register sorts the add-on's species in (REGIONS below)
        if (exp === "REGIONS") {
            const known = new Set(a?.NATIONAL ?? []);
            dex = { regions: Object.fromEntries(value.map((r) => [r.name, r.entries.map((n) => b.NATIONAL[n])]).filter(([, ids]) => ids.some((id) => !known.has(id)))) };
            continue;
        }
        if (LISTS.has(exp) && Array.isArray(value)) {
            const have = new Set((base ?? []).map((x) => JSON.stringify(x)));
            const added = value.filter((x) => !have.has(JSON.stringify(x)));
            // an item with an id the run still has, changed, is replaced by the core (content.register); only the rest are lost
            const ids = new Set(value.map((y) => y?.id).filter((id) => id !== undefined));
            const gone = (base ?? []).filter((x) => !value.some((y) => isDeepStrictEqual(x, y)) && !(x?.id !== undefined && ids.has(x.id)));
            if (gone.length) notes.push(`${name} ${exp}: ${gone.length} item(s) the run lacks`);
            if (added.length) lists[exp] = added;
            continue;
        }
        if (TABLES.has(exp) && value && typeof value === "object" && !Array.isArray(value)) {
            const changed = {};
            for (const [key, v] of Object.entries(value)) if (!isDeepStrictEqual(base?.[key], v)) changed[key] = v;
            // a key the run lacks goes as null, which content.register takes out
            const gone = Object.keys(base ?? {}).filter((k) => !(k in value));
            for (const k of gone) changed[k] = null;
            if (gone.length) notes.push(`${name} ${exp}: ${gone.length} key(s) the run lacks, taken out (${gone.slice(0, 5).join(", ")})`);
            const moved = Object.keys(changed).filter((k) => base?.[k] !== undefined && typeof base[k] !== "object");
            if (moved.length) notes.push(`${name} ${exp}: ${moved.length} of Cobblemon's own value(s) differ (${moved.slice(0, 5).join(", ")}): an index that shifted?`);
            if (Object.keys(changed).length) tables[exp] = changed;
            continue;
        }
        notes.push(`${name} ${exp}: differs, and content.register does not take it`);
    }
}

for (const [exp, t] of Object.entries(tables)) console.log(`${exp}: ${Object.keys(t).length} key(s)`);
for (const [exp, l] of Object.entries(lists)) console.log(`${exp}: ${l.length} item(s)`);
if (dex) console.log(`dex: ${Object.keys(dex.regions).length} region(s)`);
for (const n of notes) console.log(`note: ${n}`);
if (out) {
    writeFileSync(out, "// Written by tools/split/content_diff.mjs from a traced run: what this add-on adds to the core's tables, lists and\n" +
        "// Pokedex, which main.js hands the core through content.register\n" +
        `export const CONTENT = ${JSON.stringify({ tables, lists, ...(dex ? { dex } : {}) })};\n`);
    console.log(`wrote ${out}`);
}
