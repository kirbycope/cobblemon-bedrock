// What an add-on changes on a Pokemon out of battle through the API (api/REFERENCE.md): pokemon.edit's form, held item
// and trade lock, its own data on a Pokemon (pokemon.data.get and .set), a party member taken out and given back
// (party.take, party.give), and the rules Mega Showdown registers: the moves that cannot take an item (rule.held_locked)
// and an option of its own on the interaction wheel (rule.wheel)
import { M, D, mon, mod, check } from "../harness.mjs";
import { world } from "@minecraft/server";

const core = globalThis[Symbol.for("cobblemon-api")];
const ask = (op, args, from = "test_pokemon_api") => core.request(from, op, args);
const refused = async (op, args) => { try { await ask(op, args); return null; } catch (e) { return e.code; } };
const id = (name) => Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === name);
// a stand-in entity whose variant follows its set_variant events, as the real one's does
function withLooks(f) {
    let variant = 0;
    Object.assign(f.entity, {
        isProxy: false,
        getComponent: (t) => (/variant$/.test(t) ? { value: variant } : undefined),
        triggerEvent: (ev) => { const m = /^cobblemon:set_variant_(\d+)$/.exec(ev); if (m) variant = Number(m[1]); },
    });
    return f.entity;
}
const getEntity = world.getEntity, getPlayers = world.getPlayers;
const only = (...entities) => { world.getEntity = (x) => entities.find((e) => e.id === x); };

// pokemon.edit: form, held item, trade lock
{
    const vulpix = withLooks(mon("Vulpix", { level: 10 }));
    only(vulpix);
    vulpix.setDynamicProperty("cobblemon:ability", "flashfire");
    const edit = (set) => ask("pokemon.edit", { entity: vulpix.id, set });
    const after = await edit({ form: "alolan" });
    const variant = vulpix.getComponent("minecraft:variant").value;
    check("pokemon.edit's form gives it that form's look", after.form === "alolan" && variant > 0, JSON.stringify([after.form, variant]));
    check("and its ability the new form's in the same slot", vulpix.getDynamicProperty("cobblemon:ability") === "snowcloak", vulpix.getDynamicProperty("cobblemon:ability"));
    await edit({ form: null });
    check("form null gives back the species' own look", vulpix.getComponent("minecraft:variant").value === 0 && vulpix.getDynamicProperty("cobblemon:ability") === "flashfire");
    check("a form the species has no look for is refused", await refused("pokemon.edit", { entity: vulpix.id, set: { form: "mega_x" } }) === "bad_args");
    const held = await edit({ heldItem: "cobblemon:leftovers" });
    check("pokemon.edit's heldItem puts the item in its hold", held.heldItem === "cobblemon:leftovers" && vulpix.getDynamicProperty("cobblemon:held") === "cobblemon:leftovers");
    await edit({ heldItem: null });
    check("and null takes it away", vulpix.getDynamicProperty("cobblemon:held") === undefined);
    await edit({ tradeable: false });
    check("tradeable false locks it from trades, true lifts the lock", vulpix.getDynamicProperty("cobblemon:tradeable") === false
        && ((await edit({ tradeable: true })), vulpix.getDynamicProperty("cobblemon:tradeable") === undefined));
    check("a held item or trade lock of the wrong kind is refused", await refused("pokemon.edit", { entity: vulpix.id, set: { heldItem: 3 } }) === "bad_args"
        && await refused("pokemon.edit", { entity: vulpix.id, set: { tradeable: "no" } }) === "bad_args");

    // pokemon.data: each add-on's own values, kept as the Pokemon's properties (so through its ball and the PC)
    await ask("pokemon.data.set", { entity: vulpix.id, key: "fusion", value: { t: "cobblemon:p0644_zekrom", lv: 50 } }, "mega_showdown");
    await ask("pokemon.data.set", { entity: vulpix.id, key: "fusion", value: 7 }, "other_addon");
    const mine = await ask("pokemon.data.get", { entity: vulpix.id, key: "fusion" }, "mega_showdown"), theirs = await ask("pokemon.data.get", { entity: vulpix.id, key: "fusion" }, "other_addon");
    check("pokemon.data keeps each add-on's value apart", mine?.t === "cobblemon:p0644_zekrom" && mine.lv === 50 && theirs === 7, JSON.stringify([mine, theirs]));
    await ask("pokemon.data.set", { entity: vulpix.id, key: "fusion" }, "mega_showdown");
    check("and a value set to none is gone", await ask("pokemon.data.get", { entity: vulpix.id, key: "fusion" }, "mega_showdown") === null
        && await ask("pokemon.data.get", { entity: vulpix.id, key: "fusion" }, "other_addon") === 7);
}

// party.take and party.give: a record out of the party and back, as Mega Showdown's fusion items keep a Pokemon
{
    const p = { id: "api-taker", name: "Tester", isValid: true, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" }, sendMessage() { }, playSound() { },
        getDynamicProperty: () => undefined, setDynamicProperty() { } };
    world.getPlayers = () => [p];
    world.getEntity = () => undefined;
    M.partyOf(p.id).push({ pid: "api-a", rec: { t: id("Charmander"), v: 0, lv: 12, k: { "cobblemon:held": "cobblemon:charcoal" } }, out: null },
        { pid: "api-b", rec: { t: id("Squirtle"), v: 0, lv: 9, k: {} }, out: null });
    const { record } = await ask("party.take", { player: p.id, owner: p.id, pid: "api-a" });
    check("party.take takes the member out and answers its record", M.partyOf(p.id).length === 1 && record?.t === id("Charmander") && record.lv === 12
        && record.k["cobblemon:held"] === "cobblemon:charcoal", JSON.stringify(record));
    const back = await ask("party.give", { player: p.id, record });
    const slot = M.partyOf(p.id).find((s) => s.pid === back.pid);
    check("party.give puts the record back, held item and all", back.where === "party" && slot?.rec.t === id("Charmander") && slot.rec.lv === 12
        && slot.rec.k["cobblemon:held"] === "cobblemon:charcoal", JSON.stringify(back));
    check("party.give refuses a record that is none", await refused("party.give", { player: p.id, record: { t: "minecraft:pig" } }) === "bad_args");
    check("party.take refuses a member that is not there", await refused("party.take", { player: p.id, owner: p.id, pid: "api-gone" }) === "not_found");
    world.getPlayers = getPlayers;
}

// rule.held_locked: an item no move takes, swaps or knocks off, from any holder or from its own species only
{
    await ask("rule.held_locked", { items: ["mega_showdown:firium_z"], species: { "mega_showdown:cornerstone_mask": ["cobblemon:p1017_ogerpon"] } }, "mega_showdown");
    const z = mon("Charizard"), masked = mon("Charizard");
    z.held = "mega_showdown:firium_z"; masked.held = "mega_showdown:cornerstone_mask";
    check("an item an add-on locks stays with any holder", M.heldLocked(z) === true);
    check("one it locks for a species only is still taken from another", M.heldLocked(masked) === false);
    Object.defineProperty(masked.entity, "typeId", { value: "cobblemon:p1017_ogerpon" });
    check("and kept by that species", M.heldLocked(masked) === true);
    await ask("rule.held_locked", { clear: true }, "mega_showdown");
    check("with the rule cleared, the Z-Crystal is an item like any other", M.heldLocked(z) === false);
}

// Ogerpon's masks: 1.2 times the power, held by Ogerpon (gimmicks.js, the core's own)
{
    const { maskBoost } = await mod("gimmicks.js");
    const o = mon("Charizard");
    o.held = "mega_showdown:wellspring_mask";
    check("a mask on another Pokemon does nothing", !maskBoost(o));
    Object.defineProperty(o.entity, "typeId", { value: "cobblemon:p1017_ogerpon" });
    check("on Ogerpon it strengthens its moves", maskBoost(o));
}

// pokemon.get's condition (hp, fullness, PP) and what pokemon.edit changes of it: friendship, EVs, nature, hp, PP and PP Ups;
// pokemon.experience's levels
{
    const eevee = mon("Eevee", { level: 20, moves: ["tackle", "growl"] });
    let health = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; } };
    eevee.entity.getComponent = (t) => (/health$/i.test(t) ? health : undefined);
    only(eevee.entity);
    const get = () => ask("pokemon.get", { entity: eevee.entity.id });
    const edit = (set) => ask("pokemon.edit", { entity: eevee.entity.id, set });
    const before = await get();
    check("pokemon.get answers its HP, fullness and each move's PP", before.hp === before.maxHp && before.maxHp > 0 && Number.isInteger(before.fullness)
        && before.maxFullness > 0 && before.pp.tackle?.left === before.pp.tackle?.max && before.pp.tackle.ups === 0, JSON.stringify(before));
    await edit({ friendship: 200, nature: "modest", evs: { spa: 252 } });
    check("pokemon.edit sets friendship, nature and EVs", eevee.entity.getDynamicProperty("cobblemon:friendship") === 200
        && eevee.entity.getDynamicProperty("cobblemon:nature") === "modest" && JSON.parse(eevee.entity.getDynamicProperty("cobblemon:evs")).spa === 252);
    check("EVs past 252 or 510 in all, an unknown nature and friendship past 255 are refused",
        await refused("pokemon.edit", { entity: eevee.entity.id, set: { evs: { atk: 253 } } }) === "bad_args"
        && await refused("pokemon.edit", { entity: eevee.entity.id, set: { evs: { atk: 252, def: 252 } } }) === "bad_args"
        && await refused("pokemon.edit", { entity: eevee.entity.id, set: { nature: "grumpy" } }) === "bad_args"
        && await refused("pokemon.edit", { entity: eevee.entity.id, set: { friendship: 256 } }) === "bad_args");
    const full = (await get()).maxHp;
    await edit({ hp: Math.max(1, Math.floor(full / 2)) });
    check("pokemon.edit's hp sets its health on its own scale", Math.abs((await get()).hp - Math.floor(full / 2)) <= 1 && health.currentValue < 20, JSON.stringify([health.currentValue, full]));
    check("hp of 0 or past its most is refused", await refused("pokemon.edit", { entity: eevee.entity.id, set: { hp: 0 } }) === "bad_args"
        && await refused("pokemon.edit", { entity: eevee.entity.id, set: { hp: full + 1 } }) === "bad_args");
    await edit({ ppUps: { tackle: 3 }, pp: { growl: 1 } });
    const pp = (await get()).pp;
    check("pokemon.edit's ppUps raise a move's most and pp sets what is left", pp.tackle.ups === 3 && pp.tackle.max > before.pp.tackle.max && pp.growl.left === 1, JSON.stringify(pp));
    check("PP past its most, or a move it does not know, is refused", await refused("pokemon.edit", { entity: eevee.entity.id, set: { pp: { growl: 99 } } }) === "bad_args"
        && await refused("pokemon.edit", { entity: eevee.entity.id, set: { ppUps: { surf: 1 } } }) === "bad_args");
    eevee.entity.setDynamicProperty("cobblemon:fainted", true);
    check("a fainted Pokemon's hp is not set", (await get()).hp === 0 && await refused("pokemon.edit", { entity: eevee.entity.id, set: { hp: 1 } }) === "denied");
    eevee.entity.setDynamicProperty("cobblemon:fainted", undefined);
    const p = { id: "api-owner", name: "Owner", sendMessage() { }, playSound() { }, onScreenDisplay: { setActionBar() { } }, location: { x: 0, y: 0, z: 0 }, dimension: eevee.entity.dimension };
    eevee.entity.setDynamicProperty("cobblemon:owner", p.id);
    world.getPlayers = () => [p];
    await ask("pokemon.experience", { entity: eevee.entity.id, levels: 2 });
    check("pokemon.experience's levels raise it that many levels", eevee.entity.getDynamicProperty("cobblemon:level") === 22, String(eevee.entity.getDynamicProperty("cobblemon:level")));
    check("levels of 0 are refused", await refused("pokemon.experience", { entity: eevee.entity.id, levels: 0 }) === "bad_args");
    world.getPlayers = getPlayers;
}

world.getEntity = getEntity;
