// The cobblemon-api (api/PROTOCOL.md): scripts/api_host.js (the core's side) and api/cobblemon-api.js (an add-on's) over
// a script event bus that behaves as BDS's does, and in one pack (Cobblemon EX), where the add-on calls the host directly.
// Each is imported as its own instance, as each pack runs its own copy.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { check } from "../harness.mjs";
import { system, world } from "../stub_server.mjs";

const root = new URL("../../../", import.meta.url);
let copies = 0;
// a module's own instance: the text as a data URL, made unique so two packs' copies are two instances
const load = (path) => import(`data:text/javascript;base64,${Buffer.from(`${readFileSync(new URL(path, root), "utf-8")}\n// copy ${++copies}\n`).toString("base64")}`);

// a pack may register commands under one namespace only, so in Cobblemon EX an add-on's own is refused with all its commands
// (Legendary Monuments', found on a phone on 24 Dec 2026): each takes commandNamespace's
const packs = new URL("src/packs/development_behavior_packs/", root), fixed = [];
for (const pack of readdirSync(packs)) {
    const scripts = new URL(`${pack}/scripts/`, packs);
    for (const file of existsSync(scripts) ? readdirSync(scripts).filter((f) => f.endsWith(".js")) : [])
        for (const [, name] of readFileSync(new URL(file, scripts), "utf-8").matchAll(/\bregister(?:Enum\(|Command\(\{\s*name:)\s*([`"'][^`"']*[`"'])/g))
            if (!/^`\$\{(ns|api\.commandNamespace)\}:/.test(name)) fixed.push(`${pack}/${file} ${name}`);
}
check("every add-on's commands go under the namespace the api gives it", fixed.length === 0, fixed.join(" | "));

// an add-on may bring dimensions of its own (Legendary Monuments' Distortion World), whose Pokemon follow, eat and leave as
// anywhere: a loop over the dimensions asks the game which there are
const core = new URL("src/scripts/", root), named = [];
for (const folder of [core, ...readdirSync(packs).map((pack) => new URL(`${pack}/scripts/`, packs))])
    for (const file of existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".js")) : [])
        if (/\[\s*["'](minecraft:)?overworld["']\s*,\s*["'](minecraft:)?(the_)?nether["']/.test(readFileSync(new URL(file, folder), "utf-8"))) named.push(`${folder.pathname.split("/").slice(-3).join("/")}${file}`);
check("no script keeps a list of its own of the dimensions", !named.length, named.join(" | "));

// BDS's bus (split_spike.md): a script event reaches every subscriber of its namespace, the sender's own too, in the
// order sent and never inside the send; timers count ticks
const saved = { send: system.sendScriptEvent, runTimeout: system.runTimeout, clearRun: system.clearRun, sysAfter: system.afterEvents, worldAfter: world.afterEvents };
const subs = [], loads = [], timers = new Map();
let sent = [], nextTimer = 1, tick = 0, hostOff = false;
system.sendScriptEvent = (id, message) => { if (id.length && message.length <= 4194304) sent.push({ id, message }); };
system.runTimeout = (fn, ticks = 1) => { const n = nextTimer++; timers.set(n, { at: tick + ticks, fn }); return n; };
system.clearRun = (n) => timers.delete(n);
system.afterEvents = { scriptEventReceive: { subscribe(fn, opts) { subs.push({ fn, namespaces: opts?.namespaces, host: !!opts?.host }); } } };
world.afterEvents = { worldLoad: { subscribe(fn) { loads.push(fn); } } };
world.sendMessage = () => { };
const settle = () => new Promise((r) => setImmediate(r));
// one tick: what was sent goes out, then the timers that are due run
async function step(n = 1) {
    for (let i = 0; i < n; i++) {
        for (let pass = 0; pass < 10 && sent.length; pass++) {
            const out = sent; sent = [];
            for (const { id, message } of out) {
                const ns = id.slice(0, id.indexOf(":"));
                for (const s of subs) if ((!s.namespaces || s.namespaces.includes(ns)) && !(hostOff && s.isHost)) s.fn({ id, message });
            }
            await settle();
        }
        tick++;
        for (const [n, t] of [...timers]) if (t.at <= tick) { timers.delete(n); t.fn(); }
        await settle();
    }
}
const HOST = Symbol.for("cobblemon-api");
const keepHost = globalThis[HOST];

try {
    const host = await load("development_behavior_packs/cobblemon/scripts/api_host.js");
    const before = subs.length;
    host.startApiHost({ version: "2.0.0", ops: { "item.name": ({ item }) => `Name of ${item}`, "boom": () => { throw new host.ApiError("denied", "not now"); } } });
    for (const s of subs.slice(before)) s.isHost = true;
    const port = globalThis[HOST];
    delete globalThis[HOST];   // the add-ons below are packs of their own

    // --- across packs ------------------------------------------------------------------------------------------------
    const lib = await load("api/cobblemon-api.js");
    check("the library's range check: ^ keeps the major, ~ the minor", lib.satisfies("1.4.2", "^1.2.0") && !lib.satisfies("2.0.0", "^1.2.0") && !lib.satisfies("1.1.9", "^1.2.0")
        && lib.satisfies("1.2.5", "~1.2.0") && !lib.satisfies("1.3.0", "~1.2.0") && lib.satisfies("3.0.0", ">=1.0.0") && lib.satisfies("1.0.0", "1.0.0"));
    const a = lib.createAddon({ id: "test_a", name: "Test A", version: "1.2.3" });
    const seen = [], ready = [];
    a.on("pokemon.captured", (data, at) => seen.push([data, at]));
    a.answer("item.use", (args, from) => ({ consume: args.item === "test_a:snack", from }));
    a.onReady((core) => ready.push(core));
    for (const fn of loads) fn();
    await step(2);
    check("an add-on's hello is welcomed across packs", a.connected && ready.length === 1 && ready[0].api === "1.0.0" && ready[0].version === "2.0.0", JSON.stringify(ready));
    check("the core lists it", host.apiAddons().some((x) => x.id === "test_a" && x.version === "1.2.3"));
    let info;
    a.request("core.info").then((v) => { info = v; });
    await step(1);
    check("core.info answers in the tick it is asked", info?.api === "1.0.0" && info.addons.some((x) => x.id === "test_a"), JSON.stringify(info));
    let named, refused, unknown;
    a.request("item.name", { item: "cobblemon:potion" }).then((v) => { named = v; });
    a.request("boom").catch((e) => { refused = e; });
    a.request("no.such").catch((e) => { unknown = e; });
    await step(1);
    check("main.js's operations answer, and their errors come back with their code", named === "Name of cobblemon:potion" && refused?.code === "denied" && refused.message === "not now" && unknown?.code === "unknown_op");
    let lore;
    a.request("rule.item_lore", { items: { "test_a:snack": ["A snack", 2] } }).then(() => { lore = host.apiRule("rule.item_lore"); });
    await step(1);
    check("a rule is kept by the add-on's id", lore?.length === 1 && lore[0][0] === "test_a" && lore[0][1].items["test_a:snack"][0] === "A snack", JSON.stringify(lore));
    check("an event goes to an add-on that wants it", host.apiWants("pokemon.captured") && !host.apiWants("pokemon.spawned"));
    host.apiEmit("pokemon.captured", { player: "p1", species: "cobblemon:p0025_pikachu" });
    host.apiEmit("pokemon.spawned", { entity: "e1" });
    check("and nothing is sent for an event nobody wants", sent.length === 1, JSON.stringify(sent.map((s) => s.id)));
    await step(1);
    check("the add-on hears it with its tick", seen.length === 1 && seen[0][0].species === "cobblemon:p0025_pikachu" && seen[0][1] === system.currentTick, JSON.stringify(seen));
    let used;
    host.apiRequest("test_a", "item.use", { item: "test_a:snack" }).then((v) => { used = v; });
    await step(1);
    check("the core's request to an add-on is answered", used?.consume === true && used.from === "cobblemon", JSON.stringify(used));
    let ghost;
    a.request("anything", {}, "test_ghost").catch((e) => { ghost = e; });
    await step(19);
    check("a request nobody answers is still waiting at 19 ticks", ghost === undefined);
    await step(1);
    check("and fails with timeout at 20", ghost?.code === "timeout");

    // --- refusals ------------------------------------------------------------------------------------------------------
    const lib2 = await load("api/cobblemon-api.js"), lib3 = await load("api/cobblemon-api.js");
    const twin = lib2.createAddon({ id: "test_a", version: "9.9.9" }), future = lib3.createAddon({ id: "test_b", api: "^2.0.0" });
    loads.length = 0; twin.connect(); future.connect();
    await step(2);
    check("a second pack with the same id is refused", twin.status === "refused" && a.connected);
    check("an add-on needing an API the core lacks is refused", future.status === "refused");
    let refusedRequest;
    future.request("core.info").catch((e) => { refusedRequest = e; });
    await settle();
    check("and its requests fail at once", refusedRequest?.code === "version");

    // --- no core -------------------------------------------------------------------------------------------------------
    hostOff = true;
    const lib4 = await load("api/cobblemon-api.js"), alone = lib4.createAddon({ id: "test_alone" });
    alone.connect();
    await step(99);
    check("with no core the add-on waits 100 ticks", alone.status === "connecting");
    await step(1);
    let noCore;
    alone.request("core.info").catch((e) => { noCore = e; });
    await settle();
    check("then takes the core to be missing", alone.status === "no_core" && noCore?.code === "no_core");
    check("an add-on in its own pack registers its commands under its id", alone.commandNamespace === alone.id);
    hostOff = false;

    // --- one pack (Cobblemon EX) ----------------------------------------------------------------------------------------
    globalThis[HOST] = port;
    const lib5 = await load("api/cobblemon-api.js"), local = lib5.createAddon({ id: "test_local" });
    const heard = [];
    local.on("battle.ended", (data) => heard.push(data));
    local.answer("ping", () => "pong");
    sent = [];
    local.connect();
    check("in one pack the hello is answered at once, with no script event", local.connected && sent.length === 0);
    check("and its commands go under the core's namespace, which the pack registered first", local.commandNamespace === "cobblemon");
    let localInfo;
    local.request("core.info").then((v) => { localInfo = v; });
    await settle();
    check("and requests to the core are direct calls", localInfo?.addons.some((x) => x.id === "test_local") && sent.length === 0);
    host.apiEmit("battle.ended", { battle: "b1" });
    check("an event for an add-on in the pack only is delivered without a script event", sent.length === 0);
    await settle();
    check("after the current call", heard.length === 1 && heard[0].battle === "b1");
    let pong;
    host.apiRequest("test_local", "ping").then((v) => { pong = v; });
    await settle();
    check("the core's request to it is a direct call too", pong === "pong");
    let crossed;
    a.request("ping", {}, "test_local").then((v) => { crossed = v; });
    await step(1);
    check("an add-on in another pack reaches it by script event", crossed === "pong");
} finally {
    system.sendScriptEvent = saved.send; system.runTimeout = saved.runTimeout; system.clearRun = saved.clearRun;
    system.afterEvents = saved.sysAfter; world.afterEvents = saved.worldAfter;
    delete world.sendMessage;
    if (keepHost) globalThis[HOST] = keepHost; else delete globalThis[HOST];
}
