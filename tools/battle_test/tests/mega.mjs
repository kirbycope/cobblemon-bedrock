// Mega Showdown's Mega Evolution, in its own pack (development_*_packs/mega_showdown, its scripts/mega.js): who may Mega
// Evolve (MegaGimmick.canMega, GimmickTurnCheck), offered through battle.gimmicks and done through battle.before_moves (the
// Mega look's types, stats and ability, the new ability's entry), once a battle, and Mega again on coming back
import { M, D, mon, battle, check, flush, mod, addonMod, startAddon, textOf } from "../harness.mjs";
import { world } from "@minecraft/server";

await startAddon("mega_showdown");
const G = await addonMod("mega_showdown", "mega.js"), { MEGA_STONES, MEGA_BRACELETS } = await addonMod("mega_showdown", "mega_data.js");
const { VARIANT_LOOKS } = await mod("variants.js");

// a player carrying these items (the inventory hasBracelet looks through), the one the add-on finds by id
function trainer(items) {
    const container = { size: 36, getItem: (i) => (items[i] ? { typeId: items[i] } : undefined) };
    const p = { id: `player-${Math.random()}`, name: "Tester", isValid: true, sendMessage() { }, playSound() { },
                getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
    world.getPlayers = () => [p]; world.getAllPlayers = () => [p];
    return p;
}
const charizard = () => { const f = mon("Charizard", { level: 50 }); f.held = "mega_showdown:charizardite_y"; return f; };
let ids = 0;
const fight = (f, foe, player) => battle(f, foe, { player, apiId: `mega@${++ids}`, log: [] });
const mega = async (b, f) => { await M.apiBeforeMoves(b, [{ f, gimmick: "mega", move: f.moves[0] }]); flush(); };

check("the pack carries Mega Showdown's Mega Stones and bracelets", Object.keys(MEGA_STONES).length >= 80 && MEGA_BRACELETS.includes("mega_showdown:mega_bracelet"));
check("content.register gave every Mega Stone's species the Mega look it gives", Object.values(MEGA_STONES).every((s) => s.species.every((id) => VARIANT_LOOKS[id]?.some((l) => l[0] === s.form))));
check("Charizardite X and Y give Charizard Mega X and Y", G.megaFormFor("cobblemon:p0006_charizard", "mega_showdown:charizardite_x") === "mega_x" && G.megaFormFor("cobblemon:p0006_charizard", "mega_showdown:charizardite_y") === "mega_y");
check("a stone does nothing for another species", G.megaFormFor("cobblemon:p0009_blastoise", "mega_showdown:charizardite_x") === null);
check("Rayquaza needs no stone, but Dragon Ascent", G.megaFormFor("cobblemon:p0384_rayquaza", null, ["dragonascent"]) === "mega" && G.megaFormFor("cobblemon:p0384_rayquaza", null, ["outrage"]) === null);

{
    const f = charizard(), b = fight(f, mon("Snorlax"), trainer([]));
    check("no Mega Bracelet, no Mega button", !(await M.apiGimmicks(b, f)).mega);
    const f2 = charizard(), b2 = fight(f2, mon("Snorlax"), trainer([null, "minecraft:stick", "mega_showdown:mega_bracelet_red"]));
    check("with any Mega Bracelet in the inventory and its stone held, Charizard is offered Mega Evolution", (await M.apiGimmicks(b2, f2)).mega === true);
    const spa = f2.stats.spa, hp = f2.hp;
    await mega(b2, f2);
    check("Mega Charizard Y: Fire/Flying, Drought, its base Sp. Atk of 159, the same HP", f2.form === "mega_y" && f2.info.types.join() === "fire,flying" && f2.ability === "drought" && f2.info.stats.spa === 159 && f2.stats.spa > spa && f2.hp === hp, `${f2.form} ${f2.info.types} ${f2.ability} ${f2.stats.spa}/${spa}`);
    check("with Showdown's lines", b2.log.some((l) => l.includes("Charizardite Y is reacting to Tester's Mega Bracelet")) && b2.log.some((l) => l.includes("Charizard has Mega Evolved!")), b2.log.join(" / "));
    b2.turn++;
    check("once a battle: it is not offered again", !(await M.apiGimmicks(b2, f2)).mega);
    // switched out and back: a new fighter for the same Pokemon comes back Mega, quietly
    M.freeze(f2.entity, false);
    const back = M.fighter(f2.entity), lines = b2.log.length;
    b2.ally = back; M.restoreKept(b2, back); flush();
    check("switched out and back in, it is still Mega Charizard Y", back.form === "mega_y" && back.ability === "drought" && !b2.log.slice(lines).some((l) => l.includes("reacting")), `${back.form} ${back.ability}`);
}
{
    const f = mon("Rayquaza", { level: 70, moves: ["dragonascent", "outrage", "extremespeed", "earthquake"] }), b = fight(f, mon("Snorlax"), trainer(["mega_showdown:mega_bracelet"]));
    check("Rayquaza with Dragon Ascent and a Mega Bracelet is offered Mega Evolution", (await M.apiGimmicks(b, f)).mega === true);
    await mega(b, f);
    check("into Mega Rayquaza, Delta Stream, with Rayquaza's own line", f.form === "mega" && f.ability === "deltastream" && b.log.some((l) => l.includes("fervent wish has reached")), b.log.join(" / "));
}
{
    // a double battle: the pick set to Mega Evolve does so before the moves, its new Speed in this turn's order
    const player = trainer(["mega_showdown:mega_bracelet"]), log = [];
    Object.assign(player, { location: { x: 0, y: 0, z: 0 }, getDynamicProperty() { }, setDynamicProperty() { }, sendMessage: (t) => log.push(textOf(t).replace(/§./g, "")) });
    const b = { player, doubles: true, trainer: "Test", turn: 1, log, said: [], slots: { a: [null, null], b: [null, null] }, picks: [], apiId: "mega@doubles" };
    const zard = charizard(), partner = mon("Pikachu", { level: 50 }), foes = [mon("Snorlax", { level: 50 }), mon("Snorlax", { level: 50 })];
    [zard, partner].forEach((f, i) => M.setSlot(b, "a", i, f)); foes.forEach((f, i) => M.setSlot(b, "b", i, f));
    b.ally = b.slots.a[0]; b.foe = b.slots.b[0]; M.holdBattle(b);
    b.picks = [{ f: zard, move: { ...D.MOVES.tackle, id: "tackle", pp: 35, left: 35 }, target: 0, gimmick: "mega" }];
    await M.resolveDouble(b);
    for (let n = 0; n < 10; n++) { await new Promise((r) => setImmediate(r)); flush(); }
    check("in a double battle the pick set to Mega Evolve does, before its move", zard.form === "mega_y" && log.findIndex((l) => String(l).includes("Mega Evolved")) < log.findIndex((l) => String(l).includes("used Tackle")), log.join(" / "));
}
