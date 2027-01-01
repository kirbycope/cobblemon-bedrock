// The battle engine of scripts/main.js, loaded in Node (tools/battle_test/run.mjs registers the module hook first).
// The scripts are copied to a temporary folder and the copy of main.js exports every top-level function, so a test
// can build two Pokemon, put them in a battle and call useMove, boost, endOfTurn and the rest directly; the add-on's
// own files are not changed. Battle text goes into battle.log.
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { queue, checkProperty } from "./stub_server.mjs";
export { checkProperty };

const here = dirname(fileURLToPath(import.meta.url));
// COBBLEMON_SCRIPTS points the tests at another copy of the scripts, such as Cobblemon's own built without the add-ons
// (tools/split/build_vanilla.py scripts)
const scripts = process.env.COBBLEMON_SCRIPTS ?? join(here, "..", "..", "development_behavior_packs", "cobblemon", "scripts");
const copy = mkdtempSync(join(tmpdir(), "cobblemon-battle-"));
cpSync(scripts, copy, { recursive: true });
writeFileSync(join(copy, "package.json"), JSON.stringify({ type: "module" }));   // the scripts are ES modules
const main = readFileSync(join(copy, "main.js"), "utf-8");
const names = [...main.matchAll(/^(?:(?:async )?function (\w+)|const (\w+) = (?:async )?(?:\([^)\n]*\)|\w+) =>)/gm)].map((m) => m[1] ?? m[2]);
writeFileSync(join(copy, "main.js"), `${main}\nexport { ${[...new Set(names)].join(", ")} };\n`);
export const M = await import(pathToFileURL(join(copy, "main.js")).href);
export const D = await import(pathToFileURL(join(copy, "data.js")).href);
export const F = await import(pathToFileURL(join(copy, "fishing.js")).href);   // BIOME_TAGS and the spawn tables
// one of the hand-written modules beside main.js (block_logic.js, riding.js...), from the same ES-module copy, since a
// .js module cannot be imported straight from the scripts folder (no package.json there marks it a module)
export const mod = (name) => import(pathToFileURL(join(copy, name)).href);
// one of an extracted add-on's scripts, copied the same way: from scripts/addons/<id> when the scripts are EX's
// (tools/split/compose_ex.py puts each add-on's there), else from its own pack (development_behavior_packs/<id>/scripts)
const addonCopies = new Map();
// Cobblemon EX: scripts/ex.js beside main.js imports each add-on's main.js after it (tools/split/compose_ex.py)
const exAddons = existsSync(join(copy, "ex.js"))
    ? [...readFileSync(join(copy, "ex.js"), "utf-8").matchAll(/import "\.\/addons\/([^/"]+)\/main\.js"/g)].map((m) => m[1]) : null;
export function addonMod(id, name) {
    // in EX an add-on's modules are the ones beside Cobblemon's, one instance, as ex.js loads them
    if (exAddons && existsSync(join(copy, "addons", id))) return mod(`addons/${id}/${name}`);
    if (!addonCopies.has(id)) {
        const to = mkdtempSync(join(tmpdir(), `cobblemon-${id}-`));
        const inEx = join(scripts, "addons", id);
        cpSync(existsSync(inEx) ? inEx : join(here, "..", "..", "development_behavior_packs", id, "scripts"), to, { recursive: true });
        writeFileSync(join(to, "package.json"), JSON.stringify({ type: "module" }));
        addonCopies.set(id, to);
    }
    return import(pathToFileURL(join(addonCopies.get(id), name)).href);
}
// an extracted add-on's main.js started as a world starts it: imported, then its worldLoad listeners run, so it says hello
// to the core's host in this process (as in Cobblemon EX) and makes its onReady requests (content.register, its rules);
// the add-on's api object, connected
const started = new Map();
export async function startAddon(id) {
    if (started.has(id)) { wake(id); return started.get(id); }
    const { world } = await import("@minecraft/server");
    const loads = [], saved = world.afterEvents;
    world.afterEvents = new Proxy(saved, { get: (t, k) => (k === "worldLoad" ? { subscribe: (fn) => loads.push(fn) } : t[k]) });
    let main;
    try { main = await addonMod(id, "main.js"); } finally { world.afterEvents = saved; }
    for (const fn of loads) fn({});
    for (let n = 0; n < 10; n++) await new Promise((r) => setImmediate(r));
    started.set(id, main.api);
    return main.api;
}
// an add-on a test file started answers and listens during that file only: run.mjs quiets every one after each file (its
// answers, listeners and rules taken back from the core, as if it had left), and a later file's startAddon wakes it again
// (they come back, and its onReady runs again, registering its rules)
const RULES = ["rule.spawn_exclusion", "rule.item_lore", "rule.item_use", "rule.shop", "rule.held_locked", "rule.wheel", "rule.battle_items", "rule.crops", "rule.size_limits", "rule.size_labels", "rule.boosts", "rule.combat"];
const quiet = new Map();
export async function quietAddons() {
    for (const [id, api] of started) {
        if (quiet.has(id)) continue;
        quiet.set(id, { answers: new Map(api.answers), handlers: new Map(api.handlers) });
        for (const rule of RULES) await api.request(rule, { clear: true }).catch(() => { });
        api.answers.clear(); api.handlers.clear(); api.hello();
    }
}
function wake(id) {
    const api = started.get(id), saved = quiet.get(id);
    if (!saved) return;
    quiet.delete(id);
    for (const [op, fn] of saved.answers) api.answers.set(op, fn);
    for (const [event, list] of saved.handlers) api.handlers.set(event, list);
    api.hello();
    for (const fn of api.readyFns) api.run(fn, api.core);
}
// in EX every add-on starts as the world starts them: ex.js's imports in its order, then the worldLoad listeners, so each
// says hello to the core's host in this process and registers its content; then each is quieted, as on the committed
// packs, so Cobblemon's own tests meet no add-on's hooks and a file wakes the add-on it tests with startAddon
if (exAddons) {
    const { world } = await import("@minecraft/server");
    const loads = [], saved = world.afterEvents;
    world.afterEvents = new Proxy(saved, { get: (t, k) => (k === "worldLoad" ? { subscribe: (fn) => loads.push(fn) } : t[k]) });
    try {
        for (const id of exAddons) {
            const { api } = await mod(`addons/${id}/main.js`);
            if (api) started.set(id, api);   // an add-on that exports no api object is not quieted (as startAddon cannot)
        }
    } finally { world.afterEvents = saved; }
    for (const fn of loads) fn({});
    for (let n = 0; n < 10; n++) await new Promise((r) => setImmediate(r));
    await quietAddons();
}
queue.length = 0;   // what loading queued (world setup) is not the battle's

// runs what system.run and runTimeout queued, the battle's delayed lines among them
// a RawMessage the scripts send (src/scripts/text.js: tr, join, speciesName) as an English player reads it, from the
// resource packs' en_US.lang files, where port.py put each tr() key's English (the core's last, so its lines win); a
// string as it is, a key no file has as the key
const english = new Map();
const packsRoot = join(here, "..", "..", "development_resource_packs");
let packNames = [];
try { packNames = readdirSync(packsRoot).filter((n) => n !== "cobblemon").concat("cobblemon"); } catch (e) { }
for (const name of packNames) {
    try {
        for (const line of readFileSync(join(packsRoot, name, "texts", "en_US.lang"), "utf-8").split(/\r?\n/)) {
            const i = line.indexOf("=");
            if (i > 0 && !line.startsWith("#")) english.set(line.slice(0, i), line.slice(i + 1));
        }
    } catch (e) { }
}
export function textOf(message) {
    if (message === null || typeof message !== "object") return String(message ?? "");
    if (message.rawtext) return message.rawtext.map(textOf).join("");
    if (message.translate !== undefined) {
        // a key the pack's en_US.lang lacks (species names are the client's): the message's own English (text.js)
        if (!english.has(message.translate) && Object.hasOwn(message, "toString")) return String(message);
        const args = (message.with?.rawtext ?? message.with ?? []).map(textOf);
        let n = 0;
        return (english.get(message.translate) ?? message.translate).replace(/%(?:(\d+)\$)?s/g, (m, i) => args[i ? Number(i) - 1 : n++] ?? "");
    }
    return message.text ?? "";
}
// a battle log as the tests read it: a line that is a RawMessage (tr()) goes in as its English text
export function textLog(lines = []) {
    const log = [];
    log.push = (...lines) => Array.prototype.push.apply(log, lines.map((line) => (line !== null && typeof line === "object" ? textOf(line) : line)));
    log.push(...lines);
    return log;
}
export function flush(limit = 200) { for (let n = 0; n < limit && queue.length; n++) { try { queue.shift()(); } catch (e) { } } }

// a stand-in entity: its dynamic properties in a map, everything else accepted
function entity(typeId) {
    const store = new Map();
    return new Proxy({ typeId, id: `test-${typeId}-${Math.random()}`, isValid: true, nameTag: "", location: { x: 0, y: 0, z: 0 },
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (checkProperty(k, v), v === undefined ? store.delete(k) : store.set(k, v)),
        getComponent: () => undefined, hasComponent: () => false, getProperty: () => 0, setProperty() { }, triggerEvent() { },
        addEffect() { }, removeEffect() { }, getHeadLocation: () => ({ x: 0, y: 1, z: 0 }), dimension: new Proxy({}, { get: () => () => [] }) },
        { get: (t, k) => (k in t ? t[k] : () => undefined) });
}

// a Pokemon to battle with: species by name ("Charizard") or id, then any fields to set (level, moves by id, ability,
// held as Cobblemon's id without the namespace, hp, status, stats)
export function mon(species, opts = {}) {
    const typeId = species.includes(":") ? species : Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name.toLowerCase() === species.toLowerCase());
    if (!typeId) throw new Error(`no species ${species}`);
    const e = entity(typeId);
    if (opts.level) e.setDynamicProperty("cobblemon:level", opts.level);
    if (opts.moves) e.setDynamicProperty("cobblemon:moves", JSON.stringify(opts.moves));
    if (opts.gender) e.setDynamicProperty("cobblemon:gender", opts.gender);
    const f = M.fighter(e);
    if (opts.ability) f.ability = opts.ability;
    if (opts.held !== undefined) f.held = opts.held ? `cobblemon:${opts.held}` : null;
    if (opts.status !== undefined) f.status = opts.status;
    if (opts.stats) Object.assign(f.stats, opts.stats);
    if (opts.hp !== undefined) f.hp = opts.hp <= 1 && opts.hp > 0 && !Number.isInteger(opts.hp) ? Math.max(1, Math.floor(f.stats.hp * opts.hp)) : opts.hp;
    return f;
}

// a wild battle between them, the player's Pokemon first
export function battle(ally, foe, extra = {}) {
    const log = textLog();
    const player = { id: "player", name: "Tester", isValid: true, sendMessage: (t) => log.push(textOf(t).replace(/§./g, "")), playSound() { } };
    const b = { player, ally, foe, log, said: [], turn: 1, pvp: false, team: [ally], foeTeam: [foe], ...extra };
    if (b.log !== log) b.log = textLog(b.log);   // a test's own log reads as text too
    return b;
}

export function move(id) { const m = D.MOVES[id]; if (!m) throw new Error(`no move ${id}`); return { id, ...m, pp: m.pp, left: m.pp }; }

// the damage one move does, with every random roll fixed (the same IVs and nature, no critical hit, the middle damage
// roll), so two setups compare exactly; a and d are mon() options, or the Pokemon themselves
export function damage(aSpec, dSpec, moveId, setup) {
    const random = Math.random;
    Math.random = () => 0.5;
    try {
        const a = aSpec.info ? aSpec : mon(aSpec.species, aSpec), d = dSpec.info ? dSpec : mon(dSpec.species, dSpec);
        const b = battle(a, d);
        if (setup) setup(b, a, d);
        const before = d.hp;
        M.useMove(b, a, d, move(moveId)); flush();
        return { dealt: before - d.hp, b, a, d };
    } finally { Math.random = random; }
}

// asserts, counted by run.mjs
export const results = [];
/** The components a block has in these states: its own, then every matching permutation's over them, as Bedrock lays
 * them. Tests ask this, not the rules' number or order, which tools/block_rules.py rewrites. */
export function blockLook(block, states) {
    const term = (text) => {
        const [, state, value] = text.trim().match(/^q(?:uery)?\.block_state\('([^']+)'\) == (.+)$/) ?? [];
        if (!state) throw new Error(`blockLook reads no ${text}`);
        return String(states[state]) === value.replace(/^'|'$/g, "");
    };
    return (block.permutations ?? []).reduce((now, p) => p.condition.split("&&").every(term) ? { ...now, ...p.components } : now, { ...block.components });
}
export function check(name, ok, detail = "") { results.push({ name, ok: !!ok, detail }); }

// every minecraft: item id the local Bedrock Dedicated Server's item catalogs name, as port.py's vanilla_item_ids reads
// them: loose (vanilla*/item_catalog/*.json) or, since 1.26, packed in vanilla*/__brarchive/item_catalog.brarchive (an
// 8-byte magic, the entry count and a version, then a 256-byte record per file: name length, name padded to 247, offset
// and length in the data after the records) and compiled (MCB), where each string is led by its length in one byte
export function vanillaItemIds(server = "C:/GitHub/bedrock-server/behavior_packs") {
    const ids = new Set();
    if (!existsSync(server)) return ids;
    for (const dir of readdirSync(server).filter((d) => d.startsWith("vanilla"))) {
        const catalog = `${server}/${dir}/item_catalog`;
        if (existsSync(catalog)) for (const f of readdirSync(catalog)) for (const m of readFileSync(`${catalog}/${f}`, "utf-8").matchAll(/"(minecraft:[a-z0-9_]+)"/g)) ids.add(m[1]);
        const archive = `${server}/${dir}/__brarchive/item_catalog.brarchive`;
        if (!existsSync(archive)) continue;
        const data = readFileSync(archive), count = data.readUInt32LE(8), base = 16 + count * 256;
        for (let i = 0; i < count; i++) {
            const offset = data.readUInt32LE(16 + i * 256 + 248), length = data.readUInt32LE(16 + i * 256 + 252);
            const body = data.subarray(base + offset, base + offset + length);
            if (body.subarray(0, 4).toString("latin1") !== "MCB") {
                for (const m of body.toString("utf-8").matchAll(/"(minecraft:[a-z0-9_]+)"/g)) ids.add(m[1]);
                continue;
            }
            for (let at = body.indexOf("minecraft:"); at > 0; at = body.indexOf("minecraft:", at + 1)) {
                const id = body.subarray(at, at + body[at - 1]).toString("latin1");
                if (/^minecraft:[a-z0-9_]+$/.test(id)) ids.add(id);
            }
        }
    }
    return ids;
}
