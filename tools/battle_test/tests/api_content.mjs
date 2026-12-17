// What an extracted add-on lays into the core (api/REFERENCE.md, docs/split_ex.md): content.register's tables, lists and
// Pokedex entries, display.icon's slot for an item, an add-on's option on the interaction wheel (rule.wheel, wheel.use),
// and the Pokedex kept by national number, so a register written with an add-on's species keeps them while the add-on is
// away, and a 1.x register (cobblemon:dex, in the v1 order) is read once into it
import { readFileSync } from "node:fs";
import { M, D, mon, mod, check } from "../harness.mjs";
import { world } from "@minecraft/server";
import { shown, answers } from "../stub_ui.mjs";

const core = globalThis[Symbol.for("cobblemon-api")];
const ask = (op, args, from = "test_content") => core.request(from, op, args);
const refused = async (op, args) => { try { await ask(op, args); return null; } catch (e) { return e.code; } };
const settle = async () => { for (let n = 0; n < 10; n++) await new Promise((r) => setImmediate(r)); };
const { NATIONAL, REGIONS } = await mod("dex.js"), { DEX_INFO } = await mod("dex.js");
const { HELD_INDEX } = await mod("held_display.js"), { DISPLAY_INDEX } = await mod("display_case.js");
const { DEX_V1 } = await mod("dex_v1.js");
const PIKACHU = Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === "Pikachu"), FAKE = "cobblemon:p9999_testmon";
// a player whose dynamic properties are kept, as the Pokedex's are
function player(id) {
    const own = new Map();
    return { id, name: id, isValid: true, sendMessage() { }, playSound() { }, getDynamicProperty: (k) => own.get(k),
             setDynamicProperty: (k, v) => (v === undefined ? own.delete(k) : own.set(k, v)), own };
}

// content.register: tables by key, lists by item, nothing outside the whitelist
{
    const r = await ask("content.register", { tables: { HELD_INDEX: { "test_content:gem": 7 } }, lists: { DEFENDERS: [PIKACHU] } });
    check("content.register lays a table's entries in by key", HELD_INDEX["test_content:gem"] === 7, JSON.stringify(r));
    check("a table it does not extend is refused", await refused("content.register", { tables: { NATIONAL: {} } }) === "bad_args"
          && await refused("content.register", { lists: { POKEMON: [] } }) === "bad_args");
    check("a dex without regions is refused", await refused("content.register", { dex: { national: [] } }) === "bad_args");
    delete HELD_INDEX["test_content:gem"];
}

// PARTY_FACES: an add-on's faces (a Mega's, a MissingMons species') take the party slot's picture once registered
{
    const { PARTY_FACES } = await mod("party_faces.js");
    const code = "izz98", face = "fzz98";
    check("a portrait with no face keeps the full body", M.partyIcon(code) === code && !PARTY_FACES.includes(face));
    const r = await ask("content.register", { lists: { PARTY_FACES: [face] } });
    check("content.register takes an add-on's party faces", r.registered.PARTY_FACES === 1 && PARTY_FACES.includes(face), JSON.stringify(r));
    check("and the party slot then draws the face", M.partyIcon(code) === face, M.partyIcon(code));
    PARTY_FACES.splice(PARTY_FACES.indexOf(face), 1);
}

// the Pokedex: an add-on's species placed by number in the National dex and after its neighbour in a region
{
    const region = REGIONS.find((g) => g.name !== "National" && g.entries.some((n) => NATIONAL[n] === PIKACHU));
    const length = NATIONAL.length;
    await ask("content.register", { tables: { POKEMON: { [FAKE]: { ...D.POKEMON[PIKACHU], name: "Testmon" } }, DEX_INFO: { [FAKE]: { ...DEX_INFO[PIKACHU], n: 9999 } } },
                                    dex: { regions: { [region?.name ?? "none"]: [PIKACHU, FAKE] } } });
    const at = NATIONAL.indexOf(FAKE), ids = region?.entries.map((n) => NATIONAL[n]) ?? [];
    check("the add-on's species joins the National dex in number order", NATIONAL.length === length + 1 && at === NATIONAL.length - 1, `${at} of ${NATIONAL.length}`);
    check("and its region, after the species it follows there", ids.indexOf(FAKE) === ids.indexOf(PIKACHU) + 1, `${region?.name} ${ids.indexOf(PIKACHU)} ${ids.indexOf(FAKE)}`);
    const p = player("dex-reader");
    p.setDynamicProperty("cobblemon:dex_n", "0".repeat(9998) + "2");
    check("its entry reads the register at its national number", M.dexString(p)[at] === "2" && M.dexString(p).length === NATIONAL.length);
    // the add-on gone: the species leaves the tables, and its entry stays in the register for when it comes back
    NATIONAL.splice(at, 1); delete D.POKEMON[FAKE]; delete DEX_INFO[FAKE];
    M.addToDex({});
    const view = M.dexString(p).split("");
    view[NATIONAL.indexOf(PIKACHU)] = "1";
    M.writeDex(p, view.join(""));
    const kept = p.getDynamicProperty("cobblemon:dex_n");
    check("a register written while the add-on is away keeps its species' entry", kept[9998] === "2" && kept[(DEX_INFO[PIKACHU]?.n ?? 25) - 1] === "1", kept.length);
    check("and the region is as it was", !region || region.entries.every((n) => n >= 0 && n < NATIONAL.length));
}

// a 1.x register: a character per entry of the v1 National dex, read by number into cobblemon:dex_n once
{
    const p = player("dex-v1");
    const old = Array.from({ length: DEX_V1.length }, (_, n) => (DEX_V1[n] === 25 ? "2" : DEX_V1[n] === 1 ? "1" : "0")).join("");
    p.setDynamicProperty("cobblemon:dex", old);
    const view = M.dexString(p);
    check("a 1.x register is read by number: Bulbasaur seen, Pikachu caught", view[NATIONAL.indexOf(NATIONAL.find((id) => DEX_INFO[id]?.n === 1))] === "1"
          && view[NATIONAL.indexOf(PIKACHU)] === "2", view.slice(0, 30));
    check("and saved by number", p.getDynamicProperty("cobblemon:dex_n")?.[24] === "2" && p.getDynamicProperty("cobblemon:dex_n")?.[0] === "1");
    const none = player("dex-new");
    check("a new player's register is empty and nothing is written", /^0*$/.test(M.dexString(none)) && none.getDynamicProperty("cobblemon:dex_n") === undefined);
}

// display.icon: the display case's slot for an item, as the Pedestal draws it
{
    const item = Object.keys(DISPLAY_INDEX).find((id) => DISPLAY_INDEX[id] > 0);
    const r = await ask("display.icon", { item });
    check("display.icon answers an item's display slot", r.index === DISPLAY_INDEX[item] && r.block === 0, `${item} ${JSON.stringify(r)}`);
    check("and nothing for an item it has none for", JSON.stringify(await ask("display.icon", { item: "test_content:nothing" })) === JSON.stringify({ index: 0, block: 0 }));
}

// rule.wheel and wheel.use: an add-on's option in a free place, offered while the Pokemon holds its item
{
    // the add-on library as an add-on's pack carries it (a .js module, loaded as api.mjs loads it)
    const text = readFileSync(new URL("../../../api/cobblemon-api.js", import.meta.url), "utf-8");
    const { createAddon } = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
    const addon = createAddon({ id: "test_wheel", name: "Test Wheel", version: "1.0.0" }), used = [];
    addon.answer("wheel.use", (args) => { used.push(args); return null; });
    addon.connect(); await settle();
    await addon.request("rule.wheel", { options: [{ id: "spin", place: "southeast", icon: "ultra", tip: "Spin", species: [PIKACHU], held: ["cobblemon:leftovers"] }] });
    const p = { ...player("wheel-user"), selectedSlotIndex: 0, isSneaking: true, getComponent: () => ({ container: { getItem: () => undefined } }) };
    const pika = mon("Pikachu", { level: 10 }).entity;
    pika.hasComponent = () => false; pika.isProxy = false;
    pika.setDynamicProperty("cobblemon:owner", p.id);
    world.getEntity = (id) => (id === pika.id ? pika : undefined);
    const icon = () => shown.at(-1)?.buttons?.find((b) => /\/southeast_/.test(b.icon))?.icon;
    M.openWheel(p, pika);
    check("the option shows on its species, greyed out without its item", icon() === "textures/ui/cobblemon/interact/southeast_ultra_off", icon());
    pika.setDynamicProperty("cobblemon:held", "cobblemon:leftovers");
    answers.push({ canceled: false, selection: 3 });
    M.openWheel(p, pika); await settle();
    check("and offered while it holds it; chosen, the add-on is asked (wheel.use)", icon() === "textures/ui/cobblemon/interact/southeast_ultra"
          && used[0]?.option === "spin" && used[0].entity === pika.id && used[0].player === p.id, `${icon()} ${JSON.stringify(used)}`);
    const other = mon("Charmander", { level: 10 }).entity;
    other.hasComponent = () => false; other.isProxy = false;
    M.openWheel(p, other);
    check("not on another species", icon() === "textures/ui/cobblemon/interact/southeast_none", icon());
    await addon.request("rule.wheel", { clear: true });
    world.getEntity = () => undefined;
}
