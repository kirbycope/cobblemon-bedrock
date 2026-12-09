// cobblemon-api.js: the add-on side of cobblemon-api 1.0.0, for a behavior pack that works with Cobblemon for Bedrock.
// MIT licence (api/LICENSE). Copy this one file into your pack's scripts folder; it needs only @minecraft/server.
// The protocol it speaks is api/PROTOCOL.md, and what it can ask for is api/REFERENCE.md.
//
//     import { createAddon } from "./cobblemon-api.js";
//     const api = createAddon({ id: "my_addon", name: "My Add-on", version: "1.0.0" });
//     api.on("pokemon.captured", (data) => console.warn(`${data.player} caught ${data.species}`));
//     api.onReady(async () => console.warn(JSON.stringify(await api.request("core.info"))));
import { system, world } from "@minecraft/server";

export const API_VERSION = "1.0.0";
const V = 1, CORE = "cobblemon", TO_CORE = "cobblemon_api", BROADCAST = "cobblemon_event";
const HOST = Symbol.for("cobblemon-api");
const TIMEOUT_TICKS = 20, CORE_WAIT_TICKS = 100;
const ID = /^[a-z][a-z0-9_]{0,31}$/;
const RESERVED = ["cobblemon", "cobblemon_api", "cobblemon_event", "minecraft"];

export class ApiError extends Error {
    constructor(code, message) { super(message || code); this.name = "ApiError"; this.code = code; }
}

// whether a version ("1.4.2") meets a range: "^1.2.0" (same major, at least that), "~1.2.0" (same minor), ">=1.2.0",
// or a version alone, which must match exactly
export function satisfies(version, range) {
    const parse = (s) => String(s).trim().split(".").map((n) => Number.parseInt(n, 10) || 0);
    const r = String(range).trim(), op = (r.match(/^(\^|~|>=)/) ?? [""])[0], [a, b, c] = parse(version), [x, y, z] = parse(r.slice(op.length));
    const atLeast = a !== x ? a > x : b !== y ? b > y : c >= z;
    if (op === "^") return a === x && atLeast;
    if (op === "~") return a === x && b === y && c >= z;
    if (op === ">=") return atLeast;
    return a === x && b === y && c === z;
}

export function createAddon(info) { return new Addon(info); }

class Addon {
    constructor({ id, name = id, version = "1.0.0", api = "^1.0.0" } = {}) {
        if (!ID.test(String(id)) || RESERVED.includes(id)) throw new Error(`cobblemon-api: "${id}" is not a usable add-on id (api/PROTOCOL.md, Packs and ids)`);
        this.id = id; this.name = name; this.version = version; this.api = api;
        this.instance = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
        this.handlers = new Map();   // event -> listeners
        this.answers = new Map();    // operation -> answering function
        this.readyFns = [];
        this.pending = new Map();    // request id -> { resolve, reject, timer }
        this.nextId = 1;
        this.status = "connecting";  // connecting, connected, refused, no_core
        this.core = null;            // { api, version, addons } from the welcome
        this.port = null;            // the core's host, when it runs in this pack (Cobblemon EX)
        system.afterEvents.scriptEventReceive.subscribe((e) => this.receive(e.id, e.message), { namespaces: [id, BROADCAST] });
        world.afterEvents.worldLoad.subscribe(() => this.connect());
    }

    get connected() { return this.status === "connected"; }
    // the namespace to register custom commands and enums under: a pack's commands must all share one, so inside
    // Cobblemon EX, where the core registered first, it is the core's, and in the add-on's own pack its id. Known at
    // startup, since EX starts the core's scripts before any add-on's.
    get commandNamespace() { return globalThis[HOST]?.namespace ?? this.id; }

    // an event from the core; listeners added after the hello send it again, so the core knows
    on(event, listener) {
        const list = this.handlers.get(event) ?? this.handlers.set(event, []).get(event);
        list.push(listener);
        if (list.length === 1 && this.connected) this.hello();
        return this;
    }
    // a request this add-on answers, from the core or another add-on: listener(args, from) returns the value, or a
    // promise of it, or throws an ApiError
    answer(op, listener) {
        const known = this.answers.has(op);
        this.answers.set(op, listener);
        if (!known && this.connected) this.hello();
        return this;
    }
    // once the core has welcomed this add-on: register rules here (onReady runs once a world load)
    onReady(listener) {
        this.readyFns.push(listener);
        if (this.connected) this.run(listener, this.core);
        return this;
    }
    // a request to the core, or to another add-on by its id; resolves to the value, rejects with an ApiError
    request(op, args = {}, to = CORE) {
        if (to === CORE && this.status === "no_core") return Promise.reject(new ApiError("no_core", "Cobblemon for Bedrock is not installed"));
        if (to === CORE && this.status === "refused") return Promise.reject(new ApiError("version", `${this.name} was refused by Cobblemon for Bedrock`));
        if (this.port && (to === CORE || this.port.isLocal(to))) return this.port.request(this.id, op, args, to);
        const id = this.nextId++;
        return new Promise((resolve, reject) => {
            const timer = system.runTimeout(() => { this.pending.delete(id); reject(new ApiError("timeout", `${op}: no reply from ${to}`)); }, TIMEOUT_TICKS);
            this.pending.set(id, { resolve, reject, timer });
            this.send(to === CORE ? `${TO_CORE}:request` : `${to}:request`, { v: V, from: this.id, id, op, args });
        });
    }

    send(eventId, body) {
        try { system.sendScriptEvent(eventId, JSON.stringify(body)); } catch (e) { console.warn(`[${this.id}] cobblemon-api could not send ${eventId}: ${e}`); }
    }
    run(listener, ...args) {
        try { const r = listener(...args); if (r?.catch) r.catch((e) => console.warn(`[${this.id}] ${e}`)); } catch (e) { console.warn(`[${this.id}] ${e}`); }
    }
    helloBody() {
        return { v: V, from: this.id, instance: this.instance, name: this.name, version: this.version, api: this.api,
            events: [...this.handlers.keys()], answers: [...this.answers.keys()] };
    }
    hello() {
        if (this.port) { this.welcomed(this.port.hello(this.helloBody(), this)); return; }
        this.send(`${TO_CORE}:hello`, this.helloBody());
    }
    connect() {
        // in one pack with the core (Cobblemon EX) the host is right here; across packs it answers by script event
        this.port = globalThis[HOST] ?? null;
        this.hello();
        if (!this.port) system.runTimeout(() => { if (this.status === "connecting") this.missing(); }, CORE_WAIT_TICKS);
    }
    missing() {
        this.status = "no_core";
        for (const [, p] of this.pending) { system.clearRun(p.timer); p.reject(new ApiError("no_core", "Cobblemon for Bedrock is not installed")); }
        this.pending.clear();
        const text = `${this.name} needs Cobblemon for Bedrock, which is not installed in this world.`;
        console.warn(`[${this.id}] ${text}`);
        try { world.sendMessage(`§c${text}`); } catch (e) { }
    }
    welcomed(body) {
        if (!body || (body.instance !== undefined && body.instance !== this.instance)) return;
        if (!body.ok) {
            this.status = "refused";
            const text = `${this.name} is switched off: ${body.reason ?? "Cobblemon for Bedrock refused it"}.`;
            console.warn(`[${this.id}] ${text}`);
            try { world.sendMessage(`§e${text}`); } catch (e) { }
            return;
        }
        const first = this.status !== "connected";
        this.status = "connected";
        this.core = { api: body.api, version: body.version, addons: body.addons ?? [] };
        if (first) for (const listener of this.readyFns) this.run(listener, this.core);
    }
    // a message for this add-on (its namespace) or for every add-on (cobblemon_event)
    receive(eventId, message) {
        let body;
        try { body = JSON.parse(message); } catch (e) { return; }
        if (!body || body.v !== V) return;
        const at = eventId.indexOf(":"), namespace = eventId.slice(0, at), kind = eventId.slice(at + 1);
        if (namespace === BROADCAST) {
            if (kind === "ready" && !this.port && this.status !== "connected" && this.status !== "refused") this.hello();
            // in one pack the host hands events over directly, so the script event copy is not for this add-on
            else if (kind === "event" && !this.port) this.deliver(body.event, body.data, body.tick);
            return;
        }
        if (kind === "welcome") this.welcomed(body);
        else if (kind === "reply") this.settle(body);
        else if (kind === "request") this.serve(body).then((reply) => this.send(body.from === CORE ? `${TO_CORE}:reply` : `${body.from}:reply`, reply));
    }
    deliver(event, data, tick) {
        for (const listener of this.handlers.get(event) ?? []) this.run(listener, data, tick);
    }
    settle({ re, ok, value, error }) {
        const p = this.pending.get(re);
        if (!p) return;
        this.pending.delete(re);
        system.clearRun(p.timer);
        if (ok) p.resolve(value); else p.reject(new ApiError(error?.code ?? "internal", error?.message));
    }
    // the reply to a request: also called by the host directly in one pack
    async serve({ from, id, op, args }) {
        const listener = this.answers.get(op);
        if (!listener) return { v: V, from: this.id, re: id, ok: false, error: { code: "unknown_op", message: `${this.id} does not answer ${op}` } };
        try { return { v: V, from: this.id, re: id, ok: true, value: await listener(args ?? {}, from) }; }
        catch (e) { return { v: V, from: this.id, re: id, ok: false, error: { code: e?.code ?? "internal", message: String(e?.message ?? e) } }; }
    }
}
