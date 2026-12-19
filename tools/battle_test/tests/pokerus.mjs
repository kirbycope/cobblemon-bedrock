// Pokerus, an add-on in its own packs (development_*_packs/pokerus): the infection after a wild battle, its spread to the
// party members either side, the strain's days ticking down to the cure (pokerus.js), its marks and EV boost registered
// with Cobblemon, main.js working through the cobblemon-api (battle.ended, party.get, pokemon.get, pokemon.data,
// pokemon.edit's marks), the settings and the packs
import { M, D, check, mod, addonMod, startAddon, flush, textOf } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
await startAddon("pokerus");
const P = await own("pokerus", "pokerus.js");
const PM = await own("pokerus", "main.js");
const PD = await own("pokerus", "pokerus_data.js");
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
// each mark's description by the mod's own key, so the marks page shows it in the player's language
check("both marks carry the mod's description key", PD.POKERUS_MARKS[P.INFECTED]?.[8] === "pokerus.mark.pokerus.desc" && PD.POKERUS_MARKS[P.CURED]?.[8] === "pokerus.mark.pokerus_cured.desc",
    JSON.stringify(PD.POKERUS_MARKS));
check("both marks have the mod's names and titles", PD.POKERUS_MARKS[P.INFECTED]?.[1] === "Infected with Pokérus" && PD.POKERUS_MARKS[P.INFECTED][2] === "{} §7the Infected§r"
    && PD.POKERUS_MARKS[P.CURED]?.[1] === "Recovered from Pokérus" && PD.POKERUS_MARKS[P.CURED][2] === "{} §7the Cured§r", JSON.stringify(PD.POKERUS_MARKS));
check("their codes are their own, clear of Cobblemon's", PD.POKERUS_MARKS[P.INFECTED][0] === "kp0" && PD.POKERUS_MARKS[P.CURED][0] === "kp1"
    && !Object.entries(MK.MARKS).some(([id, m]) => !id.startsWith("pokerus:") && ["kp0", "kp1"].includes(m[0])));
check("content.register laid them into Cobblemon's marks", MK.MARKS[P.INFECTED]?.[0] === "kp0" && MK.MARKS[P.CURED]?.[0] === "kp1");
if (!EX) check("their pictures are in the add-on's resource pack, and no longer in Cobblemon's",
    ["kp0", "kp1"].every((c) => existsSync(new URL(`development_resource_packs/pokerus/textures/ui/cobblemon/summary/mk_${c}.png`, root)))
    && !existsSync(new URL("development_resource_packs/cobblemon/textures/ui/cobblemon/summary/mk_k4o.png", root)));

// --- infecting ---------------------------------------------------------------------------------------------------------
{
    const e = member("Pikachu", ["cobblemon:mark_jumbo"]);
    P.infectWithPokerus(io, e, null, rolls(6 / 15));   // nextInt(1, 16) = 1 + floor(0.4 * 15) = 7
    check("a new infection: the mark, made active, the strain x 1 to 15 and y (x & 3) + 1", e.marks.join() === "cobblemon:mark_jumbo,pokerus:pokerus" && e.active === P.INFECTED
        && e.props[P.X] === 7 && e.props[P.Y] === (7 & 3) + 1, JSON.stringify(e));
    check("the owner is told", textOf(e.told[0]) === "Pikachu has been infected with Pokérus!");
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
        e.marks.join() === P.CURED && e.active === P.CURED && textOf(e.told.at(-1)) === "Zubat's Pokérus has been cured.", JSON.stringify(e));
    P.tickDay(io, [e], DAY * 9);
    check("a cured one is not told again", e.told.length === 1 && e.marks.join() === P.CURED);
}

// --- the EV boost, as Cobblemon applies it ----------------------------------------------------------------------------------
const getPlayers = world.getPlayers, players = [];
world.getPlayers = () => players;
function player(id) {
    const log = [], props = {};
    const p = { id, name: "Tester", isValid: true, log, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { props[k] = v; }, getComponent: () => undefined,
        sendMessage: (t) => log.push(textOf(t).replace(/§./g, "")), playSound() { } };
    players.push(p);
    return p;
}
const slot = (pid, t, k = {}) => ({ pid, rec: { t, v: 0, lv: 10, k }, out: null });
const species = (name) => Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === name);
const core = globalThis[Symbol.for("cobblemon-api")];
const MARKS_KEY = "cobblemon:marks", ACTIVE_KEY = "cobblemon:active_mark";
{
    const p = player("pkrs-evs");
    M.partyOf(p.id).push(slot("ev-sick", species("Pikachu"), { [MARKS_KEY]: JSON.stringify([P.INFECTED]) }), slot("ev-well", species("Pikachu"), { [MARKS_KEY]: JSON.stringify([P.CURED]) }),
        slot("ev-never", species("Pikachu")));
    const [sick, well, never] = M.summaryParty(p);
    M.addEvs(sick, "atk", 2, true); M.addEvs(well, "atk", 3, true); M.addEvs(never, "atk", 2, true);
    check("battle EVs double for one infected or cured", M.evsOf(sick).atk === 4 && M.evsOf(well).atk === 6 && M.evsOf(never).atk === 2, JSON.stringify([M.evsOf(sick), M.evsOf(well), M.evsOf(never)]));
    M.addEvs(sick, "def", 10);
    check("only from battle, by default", M.evsOf(sick).def === 10);
    P.configure("onlyInBattle false", {}, () => { });
    await PM.register();   // as the pokerus_config event does after a change
    M.addEvs(sick, "spa", 10);
    check("a changed setting is registered again: with onlyInBattle off, everywhere", M.evsOf(sick).spa === 20, JSON.stringify(M.evsOf(sick)));
    P.configure("reset", {}, () => { });
    await PM.register();
}

// --- the settings --------------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    check("a setting is changed and saved", P.configure("evMultiplier 3", {}, save).includes("now 3") && saved.evMultiplier === 3 && P.SETTINGS.evMultiplier === 3);
    check("and the boost follows it", PM.boost().multiplier === 3 && PM.boost().battleOnly === true);
    check("reset puts it back", P.configure("reset", { ...saved }, save).includes("back to its default") && P.SETTINGS.evMultiplier === 2);
}

// --- after a battle, end to end through the cobblemon-api --------------------------------------------------------------------
const dataOf = (owner, pid, key) => core.request("pokerus", "pokemon.data.get", { owner, pid, key });
const marksOf = (p) => M.summaryParty(p).map((e) => JSON.parse(e.getDynamicProperty(MARKS_KEY) ?? "[]"));
async function ended(event) { const done = PM.battleEnded(event); flush(); await done; }
{
    const p = player("pkrs-player");
    const id = species("Pikachu");
    M.partyOf(p.id).push(slot("pk-a", id), slot("pk-b", id, { [MARKS_KEY]: JSON.stringify([P.INFECTED]) }), slot("pk-c", id));
    await core.request("pokerus", "pokemon.data.set", { owner: p.id, pid: "pk-b", key: P.X, value: 2 });
    await core.request("pokerus", "pokemon.data.set", { owner: p.id, pid: "pk-b", key: P.Y, value: 3 });
    const random = Math.random;
    Math.random = () => 0;   // every roll lands: the wild infection and both spreads
    try { await ended({ kind: "wild", players: [p.id], winners: [p.id], wiped: ["foe"], captured: false }); } finally { Math.random = random; }
    const marks = marksOf(p);
    check("a wild battle won rolls the party, and the infected one spreads to both sides", marks[0].includes(P.INFECTED) && marks[2].includes(P.INFECTED), JSON.stringify(marks));
    check("the new mark is made active", M.summaryParty(p)[0].getDynamicProperty(ACTIVE_KEY) === P.INFECTED);
    // with every roll 0 the first slot catches it from the wild first (x 1, y 2), and the third takes the second's strain
    check("the strain goes with it, kept as the add-on's data", await dataOf(p.id, "pk-a", P.X) === 1 && await dataOf(p.id, "pk-a", P.Y) === 2
        && await dataOf(p.id, "pk-c", P.X) === 2 && await dataOf(p.id, "pk-c", P.Y) === 3);
    check("and the party's day is noted", (await Promise.all(["pk-a", "pk-b", "pk-c"].map((pid) => dataOf(p.id, pid, P.LAST_CHECKED_DAY)))).every((d) => d === 1));
    check("the owner is told by name", p.log.filter((l) => l === "Pikachu has been infected with Pokérus!").length === 2, p.log.join(" | "));
    const q = player("pkrs-other");
    M.partyOf(q.id).push(slot("pq-a", id), slot("pq-b", id, { [MARKS_KEY]: JSON.stringify([P.INFECTED]) }), slot("pq-c", id));
    Math.random = () => 0;
    try {
        await ended({ kind: "npc", players: [q.id], wiped: ["foe"], captured: false });
        await ended({ kind: "wild", players: [q.id], wiped: [], captured: false });
    } finally { Math.random = random; }
    check("a trainer battle, or a wild one fled, does nothing", marksOf(q)[0].length === 0 && await dataOf(q.id, "pq-a", P.LAST_CHECKED_DAY) === null);
    Math.random = () => 0;
    try { await ended({ kind: "wild", players: [q.id], wiped: ["player"], captured: false }); } finally { Math.random = random; }
    check("a wild battle lost counts too (the handlers take winners and losers)", marksOf(q)[0].includes(P.INFECTED));
    // the test hook takes it all off again
    await PM.clear(q.id);
    check("pokerus_clear takes the marks, the active one and the numbers off the party", marksOf(q).every((m) => !m.length)
        && M.summaryParty(q).every((e) => e.getDynamicProperty(ACTIVE_KEY) === undefined) && await dataOf(q.id, "pq-a", P.X) === null);
}
{
    // pokemon.edit's marks: known ids only for one it gains, the active one among them
    const p = player("pkrs-edit");
    M.partyOf(p.id).push(slot("pe-a", species("Pikachu"), { [MARKS_KEY]: JSON.stringify(["someone:gone"]), [ACTIVE_KEY]: "someone:gone" }));
    const edit = async (set) => { try { return await core.request("pokerus", "pokemon.edit", { owner: p.id, pid: "pe-a", set }); } catch (e) { return e.code; } };
    check("pokemon.edit refuses an unknown mark, one twice, and an active one it lacks", await edit({ marks: ["nobody:mark"] }) === "bad_args"
        && await edit({ marks: [P.CURED, P.CURED] }) === "bad_args" && await edit({ activeMark: P.CURED }) === "bad_args");
    const got = await edit({ marks: ["someone:gone", P.CURED], activeMark: P.CURED });
    check("a mark it already has stays though unknown, and the active mark is set and reported", got.marks?.join() === `someone:gone,${P.CURED}` && got.activeMark === P.CURED, JSON.stringify(got));
    const after = await edit({ marks: ["someone:gone"] });
    check("a mark taken away is no longer active", after.activeMark === null, JSON.stringify(after));
}
world.getPlayers = getPlayers;

// --- the packs -------------------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    check("the core holds none of Pokerus but the boost table and a remark", !/pokerusAfterBattle|pokerus\.|pokerus_config|pokerus_clear/.test(src) && !/pokerus\./.test(main));
    check("battle EVs come with fromBattle, items and side mods not", /addEvs\(f\.entity, stat, n, true\)/.test(src) && src.includes("addEvs: (e, stat, n) => addEvs(e, stat, n, true)")
        && src.includes("addEvs(target, stat, amount)"));
    check("battle.ended names the player's side when it is wiped", /if \(real\.playerWiped && !pvp && !wiped\.includes\("player"\)\) wiped\.push\("player"\)/.test(src));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.pokerus, bp = JSON.parse(read("development_behavior_packs/pokerus/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read("development_behavior_packs/pokerus/POKERUS_LICENSE.txt").includes("Timothy Metcalfe"));
    }
    const pmain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/pokerus/main.js" : "development_behavior_packs/pokerus/scripts/main.js");
    check("play time is counted, and the settings answer /scriptevent <namespace>:pokerus_config", pmain.includes("P.PLAY_TICKS") && pmain.includes("${ns}:pokerus_config") && pmain.includes("P.loadSettings()"));
}
