// The core's side of the cobblemon-api (api/PROTOCOL.md, api/REFERENCE.md): it welcomes the add-ons, answers their
// requests with the operations main.js hands it, keeps the rules they register, sends them the events they asked for
// and puts the core's own requests to them. With no add-on wanting an event, apiEmit returns at once, so Cobblemon on
// its own pays nothing. In one pack with its add-ons (Cobblemon EX) they find this host on globalThis and call it.
import { system, world } from "@minecraft/server";

export const API_VERSION = "1.0.0";
const V = 1, CORE = "cobblemon", TO_CORE = "cobblemon_api", BROADCAST = "cobblemon_event";
const HOST = Symbol.for("cobblemon-api");
const TIMEOUT_TICKS = 20;

const addons = new Map();    // id -> { id, name, version, api, instance, events: Set, answers: Set, local }
const wanted = new Map();    // event -> how many add-ons want it
const pending = new Map();   // request id -> { resolve, reject, timer }
const rules = new Map();     // rule -> add-on id -> its data
let operations = {}, coreVersion = "0.0.0", nextId = 1, started = false;

export class ApiError extends Error {
    constructor(code, message) { super(message || code); this.name = "ApiError"; this.code = code; }
}
export const apiError = (code, message) => new ApiError(code, message);

// whether a version meets a range: "^1.2.0", "~1.2.0", ">=1.2.0" or an exact version (as cobblemon-api.js has it)
export function satisfies(version, range) {
    const parse = (s) => String(s).trim().split(".").map((n) => Number.parseInt(n, 10) || 0);
    const r = String(range).trim(), op = (r.match(/^(\^|~|>=)/) ?? [""])[0], [a, b, c] = parse(version), [x, y, z] = parse(r.slice(op.length));
    const atLeast = a !== x ? a > x : b !== y ? b > y : c >= z;
    if (op === "^") return a === x && atLeast;
    if (op === "~") return a === x && b === y && c >= z;
    if (op === ">=") return atLeast;
    return a === x && b === y && c === z;
}

function send(eventId, body) {
    try { system.sendScriptEvent(eventId, JSON.stringify(body)); } catch (e) { console.warn(`[cobblemon] api: could not send ${eventId}: ${e}`); }
}
function recount() {
    wanted.clear();
    for (const a of addons.values()) for (const event of a.events) wanted.set(event, (wanted.get(event) ?? 0) + 1);
}
function addonList() { return [...addons.values()].map((a) => ({ id: a.id, name: a.name, version: a.version })); }

// an add-on's hello: registered, or refused with the reason, and the welcome it gets back
function hello(body, local) {
    const id = String(body?.from ?? ""), reply = { v: V, from: CORE, instance: body?.instance, api: API_VERSION, version: coreVersion };
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(id) || [CORE, TO_CORE, BROADCAST, "minecraft"].includes(id)) return { ...reply, ok: false, reason: `"${id}" is not a usable add-on id` };
    if (!satisfies(API_VERSION, body.api ?? "^1.0.0")) return { ...reply, ok: false, reason: `it needs cobblemon-api ${body.api}, and this Cobblemon has ${API_VERSION}` };
    const known = addons.get(id);
    if (known && known.instance !== body.instance) {
        return { ...reply, ok: false, reason: known.local ? "it is already part of Cobblemon EX" : "another pack with the same id is installed" };
    }
    addons.set(id, { id, name: String(body.name ?? id), version: String(body.version ?? "0.0.0"), api: String(body.api ?? "^1.0.0"), instance: body.instance,
        events: new Set(body.events ?? []), answers: new Set(body.answers ?? []), local: local ?? known?.local ?? null });
    recount();
    if (!known) console.warn(`[cobblemon] api: ${id} ${body.version ?? ""} connected${local ? " (in this pack)" : ""}`);
    return { ...reply, ok: true, addons: addonList() };
}

// a request to the core: the host's own operations, the rules, then main.js's
async function answer(op, args, from) {
    if (op === "core.info") return { api: API_VERSION, version: coreVersion, addons: addonList() };
    if (op.startsWith("rule.")) {
        const byAddon = rules.get(op) ?? rules.set(op, new Map()).get(op);
        if (args?.clear) byAddon.delete(from); else byAddon.set(from, args ?? {});
        if (op === "rule.spawn_exclusion") zones = null;
        return true;
    }
    const fn = operations[op];
    if (!fn) throw apiError("unknown_op", `Cobblemon does not answer ${op}`);
    return fn(args ?? {}, from);
}
async function serve(body) {
    try { return { v: V, from: CORE, re: body.id, ok: true, value: await answer(String(body.op), body.args, String(body.from)) }; }
    catch (e) { return { v: V, from: CORE, re: body.id, ok: false, error: { code: e?.code ?? "internal", message: String(e?.message ?? e) } }; }
}

function receive(eventId, message) {
    let body;
    try { body = JSON.parse(message); } catch (e) { return; }
    if (!body || body.v !== V) return;
    const kind = eventId.slice(eventId.indexOf(":") + 1);
    if (kind === "hello") send(`${body.from}:welcome`, hello(body, null));
    else if (kind === "request") serve(body).then((reply) => send(`${body.from}:reply`, reply));
    else if (kind === "reply") {
        const p = pending.get(body.re);
        if (!p) return;
        pending.delete(body.re);
        system.clearRun(p.timer);
        if (body.ok) p.resolve(body.value); else p.reject(apiError(body.error?.code ?? "internal", body.error?.message));
    }
}

// the host as add-ons in this pack (Cobblemon EX) see it on globalThis
const port = {
    hello: (body, addon) => hello(body, addon),
    namespace: "cobblemon",   // the pack's command namespace, which an add-on in it must use (commandNamespace)
    isLocal: (id) => !!addons.get(id)?.local,
    request(from, op, args, to = CORE) {
        if (to === CORE) return answer(op, args, from);
        const target = addons.get(to)?.local;
        if (!target) return Promise.reject(apiError("not_found", `no add-on ${to} in this pack`));
        return target.serve({ from, id: nextId++, op, args }).then((r) => (r.ok ? r.value : Promise.reject(apiError(r.error?.code ?? "internal", r.error?.message))));
    },
};

// started once, at the top level of main.js: version is the core's, ops the operations main.js answers
export function startApiHost({ version, ops }) {
    if (started) return;
    started = true;
    coreVersion = version; operations = ops ?? {};
    globalThis[HOST] = port;
    system.afterEvents.scriptEventReceive.subscribe((e) => receive(e.id, e.message), { namespaces: [TO_CORE] });
    world.afterEvents.worldLoad.subscribe(() => send(`${BROADCAST}:ready`, { v: V, from: CORE, api: API_VERSION, version: coreVersion, addons: addonList() }));
}

// whether any add-on wants an event, so a caller can skip working out data nobody reads
export function apiWants(event) { return (wanted.get(event) ?? 0) > 0; }
// an event to the add-ons that asked for it; data is plain JSON (entities and players by their id)
export function apiEmit(event, data = {}) {
    if (!apiWants(event)) return;
    const tick = system.currentTick;
    let remote = false;
    for (const a of addons.values()) {
        if (!a.events.has(event)) continue;
        if (a.local) Promise.resolve().then(() => a.local.deliver(event, data, tick));
        else remote = true;
    }
    if (remote) send(`${BROADCAST}:event`, { v: V, from: CORE, event, tick, data });
}
// the add-ons that answer op, in the order they connected (the turn hooks ask each in turn)
export function apiAnswering(op) { return [...addons.values()].filter((a) => a.answers.has(op)).map((a) => a.id); }
// a request from the core to an add-on, which must list op in its hello's answers; resolves to its value
export function apiRequest(id, op, args = {}) {
    const a = addons.get(id);
    if (!a?.answers.has(op)) return Promise.reject(apiError("not_found", `no add-on ${id} answering ${op}`));
    if (a.local) return port.request(CORE, op, args, id);
    const rid = nextId++;
    return new Promise((resolve, reject) => {
        const timer = system.runTimeout(() => { pending.delete(rid); reject(apiError("timeout", `${op}: no reply from ${id}`)); }, TIMEOUT_TICKS);
        pending.set(rid, { resolve, reject, timer });
        send(`${id}:request`, { v: V, from: CORE, id: rid, op, args });
    });
}
// rule.spawn_exclusion: whether a spawn at this place is inside a zone an add-on registered. The place tested is the
// block the Pokemon stands on (its location floored, one block down); a zone covers less than radius from its centre
// across and along, and less than height up and down, or any height when it gives none (api/REFERENCE.md)
let zones = null;   // dimension id -> [{ x, y, z, radius, height }], every add-on's, rebuilt when one changes
const dimensionId = (d) => { const id = String(typeof d === "string" ? d : d?.id ?? ""); return id.includes(":") ? id : `minecraft:${id}`; };
export function spawnExcluded(dimension, location) {
    const byAddon = rules.get("rule.spawn_exclusion");
    if (!byAddon?.size || !location) return false;
    if (!zones) {
        zones = new Map();
        for (const [, data] of byAddon) {
            for (const z of Array.isArray(data?.zones) ? data.zones : []) {
                const zone = { x: Number(z?.x), y: Number(z?.y), z: Number(z?.z), radius: Number(z?.radius), height: z?.height == null ? null : Number(z.height) };
                if (![zone.x, zone.y, zone.z, zone.radius].every(Number.isFinite) || (zone.height !== null && !Number.isFinite(zone.height))) continue;
                const key = dimensionId(z.dimension);
                (zones.get(key) ?? zones.set(key, []).get(key)).push(zone);
            }
        }
    }
    const list = zones.get(dimensionId(dimension));
    if (!list) return false;
    const x = Math.floor(location.x), y = Math.floor(location.y) - 1, z = Math.floor(location.z);
    return list.some((zone) => Math.abs(x - zone.x) < zone.radius && Math.abs(z - zone.z) < zone.radius
        && (zone.height === null || Math.abs(y - zone.y) < zone.height));
}
// what the add-ons registered for a rule, one entry an add-on: [[id, data], ...]
export function apiRule(rule) { return [...(rules.get(rule) ?? [])]; }
// the add-ons connected, for /cobblemon info
export function apiAddons() { return addonList(); }
