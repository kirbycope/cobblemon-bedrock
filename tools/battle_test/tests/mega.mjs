// scripts/mega.js, Mega Showdown's Mega Evolution: who may Mega Evolve (MegaGimmick.canMega, GimmickTurnCheck), what it
// does (the Mega look's types, stats and ability, the new ability's entry), once a battle, and Mega again on coming back
import { M, D, mon, battle, check, flush, mod } from "../harness.mjs";

const G = await mod("mega.js"), { MEGA_STONES, MEGA_BRACELETS } = await mod("mega_data.js"), { VARIANT_LOOKS } = await mod("variants.js");

// a player carrying these items (the inventory hasBracelet looks through)
function trainer(items) {
    const container = { size: 36, getItem: (i) => (items[i] ? { typeId: items[i] } : undefined) };
    return { id: "player", name: "Tester", isValid: true, sendMessage() { }, playSound() { },
             getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
}
const charizard = () => { const f = mon("Charizard", { level: 50 }); f.held = "mega_showdown:charizardite_y"; return f; };

check("the pack carries Mega Showdown's Mega Stones and bracelets", Object.keys(MEGA_STONES).length >= 80 && MEGA_BRACELETS.includes("mega_showdown:mega_bracelet"));
check("every Mega Stone's species has the Mega look it gives", Object.values(MEGA_STONES).every((s) => s.species.every((id) => VARIANT_LOOKS[id]?.some((l) => l[0] === s.form))));
check("Charizardite X and Y give Charizard Mega X and Y", G.megaFormFor("cobblemon:p0006_charizard", "mega_showdown:charizardite_x") === "mega_x" && G.megaFormFor("cobblemon:p0006_charizard", "mega_showdown:charizardite_y") === "mega_y");
check("a stone does nothing for another species", G.megaFormFor("cobblemon:p0009_blastoise", "mega_showdown:charizardite_x") === null);
check("Rayquaza needs no stone, but Dragon Ascent", G.megaFormFor("cobblemon:p0384_rayquaza", null, ["dragonascent"]) === "mega" && G.megaFormFor("cobblemon:p0384_rayquaza", null, ["outrage"]) === null);

{
    const f = charizard(), b = battle(f, mon("Snorlax"), { player: trainer([]) });
    check("no Mega Bracelet, no Mega Evolution", !G.canMega(b, f));
    b.player = trainer([null, "minecraft:stick", "mega_showdown:mega_bracelet_red"]);
    check("with any Mega Bracelet in the inventory and its stone held, Charizard may Mega Evolve", G.canMega(b, f));
    const spa = f.stats.spa, hp = f.hp;
    G.megaEvolve(b, f, b.foe); flush();
    check("Mega Charizard Y: Fire/Flying, Drought, its base Sp. Atk of 159, the same HP", f.form === "mega_y" && f.info.types.join() === "fire,flying" && f.ability === "drought" && f.info.stats.spa === 159 && f.stats.spa > spa && f.hp === hp, `${f.info.types} ${f.ability} ${f.stats.spa}/${spa}`);
    check("its Drought sets the sun as it turns", M.weatherOf(b) === "sun", M.weatherOf(b));
    check("with Showdown's lines", b.log.some((l) => l.includes("Charizardite Y is reacting to Tester's Mega Bracelet")) && b.log.some((l) => l.includes("has Mega Evolved into Mega Charizard Y")), b.log.join(" / "));
    check("once a battle: it may not Mega Evolve again", !G.canMega(b, f));
    const other = charizard();
    check("and no other Pokemon of that side may either", !G.canMega(b, other));
    // switched out and back: a new fighter for the same Pokemon comes back Mega, quietly
    M.freeze(f.entity, false);
    const back = M.fighter(f.entity), lines = b.log.length;
    M.enter(b, back, b.foe); flush();
    check("switched out and back in, it is still Mega Charizard Y", back.form === "mega_y" && back.ability === "drought" && !b.log.slice(lines).some((l) => l.includes("reacting")), `${back.form} ${back.ability}`);
}
{
    const f = mon("Rayquaza", { level: 70, moves: ["dragonascent", "outrage", "extremespeed", "earthquake"] }), b = battle(f, mon("Snorlax"), { player: trainer(["mega_showdown:mega_bracelet"]) });
    check("Rayquaza with Dragon Ascent and a Mega Bracelet may Mega Evolve", G.canMega(b, f));
    G.megaEvolve(b, f, b.foe); flush();
    check("into Mega Rayquaza, Delta Stream, with Rayquaza's own line", f.form === "mega" && f.ability === "deltastream" && b.log.some((l) => l.includes("fervent wish has reached")), b.log.join(" / "));
}
{
    // a double battle: the pick set to Mega Evolve does so before the moves, its new Speed in this turn's order
    const container = { size: 36, getItem: (i) => (i === 0 ? { typeId: "mega_showdown:mega_bracelet" } : undefined) };
    const log = [], player = { id: `player-${Math.random()}`, name: "Tester", isValid: true, location: { x: 0, y: 0, z: 0 }, getDynamicProperty() { }, setDynamicProperty() { },
        sendMessage: (t) => log.push(String(t).replace(/§./g, "")), playSound() { }, getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
    const b = { player, doubles: true, trainer: "Test", turn: 1, log, said: [], slots: { a: [null, null], b: [null, null] }, picks: [] };
    const zard = charizard(), partner = mon("Pikachu", { level: 50 }), foes = [mon("Snorlax", { level: 50 }), mon("Snorlax", { level: 50 })];
    [zard, partner].forEach((f, i) => M.setSlot(b, "a", i, f)); foes.forEach((f, i) => M.setSlot(b, "b", i, f));
    b.ally = b.slots.a[0]; b.foe = b.slots.b[0]; M.holdBattle(b);
    b.picks = [{ f: zard, move: { ...D.MOVES.tackle, id: "tackle", pp: 35, left: 35 }, target: 0, mega: true }];
    M.resolveDouble(b); flush();
    check("in a double battle the pick set to Mega Evolve does, before its move", zard.form === "mega_y" && log.findIndex((l) => l.includes("Mega Evolved")) < log.findIndex((l) => l.includes("used Tackle")), log.join(" / "));
}
