// Runs the battle engine's tests in Node, without the game:
//     node tools/battle_test/run.mjs                 Cobblemon's tests and each extracted add-on's, on the committed packs
//                                                    (Cobblemon Vanilla and the add-ons' own packs)
//     node tools/battle_test/run.mjs held_items      the files whose names contain that
//     node tools/battle_test/run.mjs --ex            every test file, on Cobblemon EX as tools/split/compose_ex.py builds it
//                                                    in build/ex: the add-ons not yet extracted live only there
// COBBLEMON_SCRIPTS points a run at another copy of the scripts; the tests then read every pack file from that copy's packs.
// Each test file imports harness.mjs, builds Pokemon and battles, and calls check(name, ok, detail).
import fs, { readdirSync, readFileSync } from "node:fs";
import { register, syncBuiltinESMExports } from "node:module";
import { join, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

register("./loader.mjs", import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const ex = args.includes("--ex");
const filter = args.find((a) => !a.startsWith("--")) ?? "";
if (ex) process.env.COBBLEMON_EX = "1";   // a test of the committed packs' own layout checks EX's instead
if (ex && !process.env.COBBLEMON_SCRIPTS) process.env.COBBLEMON_SCRIPTS = join(here, "..", "..", "build", "ex", "development_behavior_packs", "cobblemon", "scripts");
const { results, quietAddons } = await import("./harness.mjs");   // after COBBLEMON_SCRIPTS is settled: it copies those scripts
// a test of an add-on that is not extracted yet needs its scripts, which only EX carries
const exOnly = new Set();
if (!ex) {
    const { parts } = JSON.parse(readFileSync(join(here, "..", "split", "parts.json"), "utf-8"));
    for (const part of Object.values(parts)) if (!part.extracted) for (const test of part.tests ?? []) exOnly.add(test);
}
// the tests name the repository's packs (a generated entity, spawn rule or screen); in a run on a build's scripts each of
// those reads goes to the build's packs instead, so what a test compares the scripts with is from the same build
if (process.env.COBBLEMON_SCRIPTS) {
    const repo = join(here, "..", ".."), build = join(process.env.COBBLEMON_SCRIPTS, "..", "..", "..");
    const packs = /^development_(behavior|resource)_packs[\\/]cobblemon([\\/]|$)/;
    const redirect = (path) => {
        const file = path instanceof URL ? fileURLToPath(path) : path;
        if (typeof file !== "string") return path;
        const rel = relative(repo, file);
        return packs.test(rel) ? join(build, rel) : path;
    };
    for (const name of ["readFileSync", "readdirSync", "existsSync", "statSync", "lstatSync", "cpSync", "copyFileSync"]) {
        const original = fs[name];
        fs[name] = (path, ...rest) => original(redirect(path), ...rest);   // a copy's source only
    }
    syncBuiltinESMExports();
}
for (const file of readdirSync(join(here, "tests")).filter((f) => f.endsWith(".mjs") && f.includes(filter) && !exOnly.has(f)).sort()) {
    try { await import(pathToFileURL(join(here, "tests", file)).href); }
    catch (e) { results.push({ name: `${file} failed to run`, ok: false, detail: e.stack?.split("\n").slice(0, 3).join(" | ") }); }
    await quietAddons();   // an add-on the file started answers no hooks in the files after it
}
const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "pass" : "FAIL"}  ${r.name}${r.ok || !r.detail ? "" : `  -- ${r.detail}`}`);
console.log(`${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
