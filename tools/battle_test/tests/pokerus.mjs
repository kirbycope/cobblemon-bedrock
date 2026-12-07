// scripts/pokerus.js (Pokerus): the infection after a wild battle, its spread to the party members either side, the
// strain's days ticking down to the cure, the marks it gives, the EV boost, the settings, main.js's hooks and the licence
import { M, check, mod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const P = await mod("pokerus.js");
const MK = await mod("marks.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...P.SETTINGS, ...over });

// a party of plain records: { marks, active, props, told }
function member(name, marks = [], props = {}) { return { name, marks: [...marks], active: undefined, props: { ...props }, told: [] }; }
const io = {
    marks: (e) => e.marks, setMarks: (e, ids) => { e.marks = ids; }, setActive: (e, id) => { e.active = id; },
    get: (e, k) => e.props[k], set: (e, k, v) => { e.props[k] = v; }, tell: (e, text) => e.told.push(text(e.name)),
};
// a scripted Math.random: each call takes the next value
const rolls = (...values) => { let n = 0; return () => values[n++ % values.length]; };

// --- the marks ---------------------------------------------------------------------------------------------------------
check("both marks are in the port's table with the mod's names and titles",
    MK.MARKS[P.INFECTED]?.[1] === "Infected with Pokérus" && MK.MARKS[P.INFECTED][2] === "{} §7the Infected§r"
    && MK.MARKS[P.CURED]?.[1] === "Recovered from Pokérus" && MK.MARKS[P.CURED][2] === "{} §7the Cured§r", JSON.stringify([MK.MARKS[P.INFECTED], MK.MARKS[P.CURED]]));
check("their codes come after Cobblemon's, so no existing mark's texture moves", MK.MARKS["cobblemon:ribbon_training"][0] === "k4n"
    && MK.MARKS[P.INFECTED][0] === "k4o" && MK.MARKS[P.CURED][0] === "k4p");
check("their textures are in the resource pack", ["k4o", "k4p"].every((c) => existsSync(new URL(`development_resource_packs/cobblemon/textures/ui/cobblemon/summary/mk_${c}.png`, root))));

// --- infecting ---------------------------------------------------------------------------------------------------------
{
    const e = member("Pikachu", ["cobblemon:mark_jumbo"]);
    P.infectWithPokerus(io, e, null, rolls(6 / 15));   // nextInt(1, 16) = 1 + floor(0.4 * 15) = 7
    check("a new infection: the mark, made active, the strain x 1 to 15 and y (x & 3) + 1", e.marks.join() === "cobblemon:mark_jumbo,pokerus:pokerus" && e.active === P.INFECTED
        && e.props[P.X] === 7 && e.props[P.Y] === (7 & 3) + 1, JSON.stringify(e));
    check("the owner is told", e.told[0] === "Pikachu has been infected with Pokérus!");
    const spread = member("Eevee");
    P.infectWithPokerus(io, spread, [12, 3]);
    check("a spread copies the source's strain", spread.props[P.X] === 12 && spread.props[P.Y] === 3);
    const cured = member("Mew", [P.CURED]);
    check("one that has had it is never infected again", P.infectWithPokerus(io, cured) === false && cured.marks.join() === P.CURED && !cured.told.length);
}

// --- after a battle ------------------------------------------------------------------------------------------------------
{
    // the wild roll: nextInt(65536) < 3, then a random member that never had it
    const party = [member("A"), member("B"), member("C")];
    P.affectTeamPostBattle(io, party, S(), rolls(2 / 65536, 0.5, 0.1));
    check("the 3 in 65536 roll infects a random member that never had it", !party[0].marks.length && party[1].marks.includes(P.INFECTED) && !party[2].marks.length, party.map((m) => m.marks).join("|"));
    const missed = [member("A"), member("B")];
    P.affectTeamPostBattle(io, missed, S(), rolls(3 / 65536));
    check("a roll of 3 or more infects nobody", missed.every((m) => !m.marks.length));
}
{
    // spread: each infected member, one time in chanceToSpread, to each neighbour that never had it
    const party = [member("A"), member("B", [P.INFECTED], { [P.X]: 5, [P.Y]: 2 }), member("C"), member("D", [P.CURED])];
    P.affectTeamPostBattle(io, party, S(), rolls(0.99, 0, 0));   // no wild infection, then both neighbours roll 0
    check("an infected member passes its strain to the slots either side", party[0].marks.includes(P.INFECTED) && party[2].marks.includes(P.INFECTED)
        && party[0].props[P.X] === 5 && party[2].props[P.Y] === 2);
    check("one infected this battle does not spread it further the same battle", !party[3].marks.includes(P.INFECTED));
    const lucky = [member("A"), member("B", [P.INFECTED], { [P.X]: 5, [P.Y]: 2 }), member("C")];
    P.affectTeamPostBattle(io, lucky, S(), rolls(0.99, 0.5, 0.5));
    check("a spread roll other than 0 passes nothing", !lucky[0].marks.length && !lucky[2].marks.length);
    const guarded = [member("A", [P.CURED]), member("B")];
    P.affectTeamPostBattle(io, guarded, S({ onlyInfectNewIfNobodyOnTeamHas: true }), rolls(0));
    check("onlyInfectNewIfNobodyOnTeamHas: no new infection while a member has ever had it", !guarded[1].marks.length);
}

// --- the days ----------------------------------------------------------------------------------------------------------
{
    const DAY = P.TICKS_PER_DAY;
    check("a play day is 24000 ticks, the first being day 1", DAY === 24000 && P.playDay(0) === 1 && P.playDay(DAY - 1) === 1 && P.playDay(DAY) === 2);
    const e = member("Zubat", [P.INFECTED], { [P.X]: 4, [P.Y]: 1 });
    P.tickDay(io, [e], 100);
    check("the first check only remembers the day", e.props[P.LAST_CHECKED_DAY] === 1 && e.props[P.Y] === 1);
    P.tickDay(io, [e], 500);
    check("the same day again changes nothing", e.props[P.Y] === 1);
    P.tickDay(io, [e], DAY);
    check("a later day takes a day off", e.props[P.Y] === 0 && e.props[P.LAST_CHECKED_DAY] === 2);
    P.tickDay(io, [e], DAY * 5);
    check("at 0 days left it is cured: the cured mark replaces the infected one and is made active",
        e.marks.join() === P.CURED && e.active === P.CURED && e.told.at(-1) === "Zubat's Pokérus has been cured.", JSON.stringify(e));
    P.tickDay(io, [e], DAY * 9);
    check("a cured one is not told again", e.told.length === 1 && e.marks.join() === P.CURED);
}

// --- the EV boost --------------------------------------------------------------------------------------------------------
{
    const sick = member("A", [P.INFECTED]), well = member("B", [P.CURED]), never = member("C");
    check("battle EVs double for one infected or cured", P.evAmount(io, sick, 2, true) === 4 && P.evAmount(io, well, 3, true) === 6 && P.evAmount(io, never, 2, true) === 2);
    check("only from battle, by default; everywhere with onlyInBattle off", P.evAmount(io, sick, 10, false) === 10 && P.evAmount(io, sick, 10, false, S({ onlyInBattle: false })) === 20);
}

// --- the settings --------------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    check("a setting is changed and saved", P.configure("evMultiplier 3", {}, save).includes("now 3") && saved.evMultiplier === 3 && P.SETTINGS.evMultiplier === 3);
    check("reset puts it back", P.configure("reset", { ...saved }, save).includes("back to its default") && P.SETTINGS.evMultiplier === 2);
}

// --- main.js, end to end ----------------------------------------------------------------------------------------------------
{
    const log = [];
    const p = { id: "pkrs-player", name: "Tester", isValid: true, location: { x: 0, y: 64, z: 0 }, sendMessage: (t) => log.push(String(t)), playSound() { },
        props: {}, getDynamicProperty(k) { return this.props[k]; }, setDynamicProperty(k, v) { this.props[k] = v; } };
    const slot = (pid, t, k = {}) => ({ pid, rec: { t, v: 0, lv: 10, k }, out: null });
    const id = Object.keys((await import("../harness.mjs")).D.POKEMON)[0];
    M.partyOf(p.id).push(slot("pk-a", id), slot("pk-b", id, { "cobblemon:marks": JSON.stringify([P.INFECTED]), [P.X]: 2, [P.Y]: 3 }), slot("pk-c", id));
    const real = { player: p, wipedSides: new Set(["foe"]) };
    const random = Math.random;
    Math.random = () => 0;   // every roll lands: the wild infection and both spreads
    try { M.pokerusAfterBattle(real); } finally { Math.random = random; }
    const marks = M.summaryParty(p).map((e) => JSON.parse(e.getDynamicProperty("cobblemon:marks") ?? "[]"));
    check("a wild battle won rolls the party, and the infected one spreads to both sides", marks[0].includes(P.INFECTED) && marks[2].includes(P.INFECTED), JSON.stringify(marks));
    check("and the party's day is noted", M.summaryParty(p).every((e) => e.getDynamicProperty(P.LAST_CHECKED_DAY) === 1));
    const trainer = { player: p, trainer: {}, wipedSides: new Set(["foe"]) }, fled = { player: p };
    M.pokerusAfterBattle(trainer); M.pokerusAfterBattle(fled);
    check("a trainer battle or one with no winner does nothing", !trainer.pokerusDone && !fled.pokerusDone);
    const lost = { player: p, playerWiped: true };
    M.pokerusAfterBattle(lost);
    check("a wild battle lost counts too (the handlers take winners and losers)", lost.pokerusDone === true);

    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    const end = main.slice(main.indexOf("function endBattle("), main.indexOf("\n}\n", main.indexOf("function endBattle(")));
    check("endBattle runs the Pokerus handlers", end.includes("pokerusAfterBattle(battle)"));
    check("battle EVs go through the boost, items and side mods not", /addEvs\(f\.entity, stat, n, true\)/.test(main) && main.includes("addEvs: (e, stat, n) => addEvs(e, stat, n, true)")
        && main.includes("addEvs(target, stat, amount)"));
    check("play time is counted, and the settings answer /scriptevent cobblemon:pokerus_config", main.includes("pokerus.PLAY_TICKS") && main.includes('"cobblemon:pokerus_config"') && main.includes("pokerus.loadSettings()"));
    check("the mod's licence ships with the pack", existsSync(new URL("development_behavior_packs/cobblemon/POKERUS_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/POKERUS_LICENSE.txt").includes("Timothy Metcalfe"));
}
