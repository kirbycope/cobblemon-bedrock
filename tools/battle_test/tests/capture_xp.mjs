// Cobblemon Capture XP, an add-on in its own packs (development_*_packs/capture_xp): who is paid for a catch in and out of
// battle, at what share (capture_xp.js), the mod's formula against Cobblemon's calculator, main.js paying it through the
// cobblemon-api (pokemon.captured's level and by, party.get, pokemon.get, pokemon.experience), the settings and the packs
import { M, D, check, mod, mon, battle, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
if (!EX) await startAddon("capture_xp");   // in EX, Cobblemon's main.js starts it
const X = await own("capture_xp", "capture_xp.js");
const XM = await own("capture_xp", "main.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...X.SETTINGS, ...over });
const keys = (rs) => rs.map((r) => `${r.key}:${r.share}`).join(" ");

// --- who is paid ----------------------------------------------------------------------------------------------------
const inBattle = [
    { key: "a", alive: true, faced: true }, { key: "b", alive: true, faced: false },
    { key: "c", alive: true, faced: false, expShare: true }, { key: "d", alive: false, faced: true },
];
check("in battle: the Pokemon that faced the catch, and an Exp. Share holder at half", keys(X.recipients(inBattle, true, S())) === "a:1 c:0.5", keys(X.recipients(inBattle, true, S())));
check("in battle: a fainted one only when the setting says so", keys(X.recipients(inBattle, true, S({ inBattleAwardExperienceToFaintedPokemon: true }))) === "a:1 c:0.5 d:1");
check("in battle: Exp. All needs Tim Core's forceExpAll too (its exp_all tag is empty)", keys(X.recipients(inBattle, true, S({ inBattleExpAll: true }))) === "a:1 c:0.5"
    && keys(X.recipients(inBattle, true, S({ inBattleExpAll: true, forceExpAll: true }))) === "a:1 b:0.5 c:0.5");
check("in battle: the multiplier goes into the participation term", keys(X.recipients(inBattle, true, S({ inBattleExpMultiplier: 2 }))) === "a:2 c:1"
    && X.recipients(inBattle, true, S({ inBattleExpMultiplier: 2 })).every((r) => r.scale === 1));
const outOfBattle = [
    { key: "w", alive: false }, { key: "x", alive: true }, { key: "y", alive: true }, { key: "z", alive: true, expShare: true },
];
check("out of battle: the first able to battle leads, and an Exp. Share holder gets half", keys(X.recipients(outOfBattle, false, S())) === "x:1 z:0.5", keys(X.recipients(outOfBattle, false, S())));
check("out of battle: with fainted ones allowed the first in the party leads", keys(X.recipients(outOfBattle, false, S({ outOfBattleAwardExperienceToFaintedPokemon: true }))) === "w:1 z:0.5");
check("out of battle: a party all fainted is paid nothing", X.recipients([{ key: "w", alive: false }], false, S()).length === 0);
check("out of battle: the multiplier scales the result", X.recipients(outOfBattle, false, S({ outOfBattleExpMultiplier: 1.5 })).every((r) => r.scale === 1.5));
check("EVs only when the setting for that case is on", X.recipients(inBattle, true, S()).every((r) => !r.evs) && X.recipients(inBattle, true, S({ inBattleGrantEvs: true })).every((r) => r.evs)
    && X.recipients(outOfBattle, false, S({ inBattleGrantEvs: true })).every((r) => !r.evs));

// --- the amount -----------------------------------------------------------------------------------------------------
// CaptureOutOfBattleHandler's own formula, written out: (base x level / 5) x share x ((2L + 10) / (L + lv + 10))^2.5 + 1,
// then Cobblemon's experienceMultiplier (2) and the capture multiplier
function modFormula(baseXp, L, lv, share, scale) { return Math.round(((baseXp * L) / 5 * share * Math.pow((2 * L + 10) / (L + lv + 10), 2.5) + 1) * 2 * scale); }
{
    const lead = mon("Charmander", { level: 5 }), foe = mon("Rattata", { level: 10 }), b = battle(lead, foe);
    const base = foe.info.baseExp;
    check("the port's calculator is the mod's formula, lead and Exp. Share alike", M.battleExperience(b, lead, foe, 1, 1) === modFormula(base, 10, 5, 1, 1)
        && M.battleExperience(b, lead, foe, 0.5, 1) === modFormula(base, 10, 5, 0.5, 1), `${M.battleExperience(b, lead, foe, 1, 1)} vs ${modFormula(base, 10, 5, 1, 1)}`);
    check("and the out-of-battle multiplier scales its result", M.battleExperience(b, lead, foe, 1, 1.5) === modFormula(base, 10, 5, 1, 1.5));
    check("a scale of 1 leaves the battle experience as it was", M.battleExperience(b, lead, foe, 1) === M.battleExperience(b, lead, foe, 1, 1));
}

// --- a catch, end to end, through the cobblemon-api ------------------------------------------------------------------------
const getPlayers = world.getPlayers, players = [];
world.getPlayers = () => players;
function player(id) {
    const log = [];
    const p = { id, name: "Tester", isValid: true, log, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getDynamicProperty() { }, setDynamicProperty() { }, getComponent: () => undefined, sendMessage: (t) => log.push(String(t).replace(/§./g, "")), playSound() { } };
    players.push(p);
    return p;
}
const slot = (pid, t, lv, k = {}) => ({ pid, rec: { t, v: 0, lv, k }, out: null });
const id = (name) => Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === name);
const RATTATA = id("Rattata");
const core = globalThis[Symbol.for("cobblemon-api")];
{
    const p = player("cxp-out");
    M.partyOf(p.id).push(slot("pid-lead", id("Charmander"), 5), slot("pid-share", id("Squirtle"), 5, { "cobblemon:held": "cobblemon:exp_share" }),
        slot("pid-third", id("Bulbasaur"), 5), slot("pid-caught", RATTATA, 10));
    const wild = mon("Rattata", { level: 10 });
    await XM.captured({ player: p.id, pid: "pid-caught", species: RATTATA, form: null, level: 10, battle: null, by: null });
    const lead = p.log.find((l) => l.startsWith("Charmander gained")), share = p.log.find((l) => l.startsWith("Squirtle gained"));
    const want = modFormula(wild.info.baseExp, 10, 5, 1, 1), half = modFormula(wild.info.baseExp, 10, 5, 0.5, 1);
    check("out of battle the lead gains the mod's experience for the catch", lead === `Charmander gained ${want} Exp. Points!`, p.log.join(" | "));
    check("out of battle the Exp. Share holder gains half the share", share === `Squirtle gained ${half} Exp. Points!`, p.log.join(" | "));
    check("and the rest of the party nothing, the caught Pokemon included", !p.log.some((l) => l.startsWith("Bulbasaur") || l.startsWith("Rattata")));
    check("the experience is kept on the party record", (M.partyOf(p.id)[0].rec.xp ?? 0) > 0, JSON.stringify(M.partyOf(p.id)[0].rec));
}
{
    const p = player("cxp-in");
    M.partyOf(p.id).push(slot("pid-ally", id("Charmander"), 5), slot("pid-bench", id("Squirtle"), 5, { "cobblemon:held": "cobblemon:exp_share" }), slot("pid-idle", id("Bulbasaur"), 5));
    const wild = mon("Rattata", { level: 10 });
    const want = M.battleExperience({ player: p, log: [] }, M.fighter(M.summaryParty(p)[1]), wild, 0.5);
    await XM.captured({ player: p.id, pid: null, box: 0, slot: 3, species: RATTATA, form: null, level: 10, battle: "b1", by: ["pid-ally"] });
    check("in battle the one that faced it gains the battle experience", p.log.some((l) => /^Charmander gained \d+ Exp\. Points!$/.test(l)), p.log.join(" | "));
    check("in battle the Exp. Share holder on the bench half", p.log.some((l) => l === `Squirtle gained ${want} Exp. Points!`), p.log.join(" | "));
    check("in battle the idle one nothing", !p.log.some((l) => l.startsWith("Bulbasaur")));
    const before = p.log.length;
    await XM.captured({ player: p.id, pid: null, species: RATTATA, form: null, level: 10, battle: "b1", by: null });
    check("a Pokemon caught in a battle it was not the foe of pays nothing", p.log.length === before);
    core.emit?.("battle.started", { battle: "b2", kind: "wild", players: [p.id] });
    XM.api.handlers.get("battle.started")?.forEach((fn) => fn({ players: [p.id] }));
    await XM.captured({ player: p.id, pid: null, species: RATTATA, form: null, level: 10, battle: null, by: null });
    check("a player in a battle who catches some other Pokemon gets nothing, as the mod's in-battle handler finds none", p.log.length === before);
    XM.api.handlers.get("battle.ended")?.forEach((fn) => fn({ players: [p.id] }));
}
{
    const p = player("cxp-op");
    M.partyOf(p.id).push(slot("pid-op", id("Charmander"), 5, { "cobblemon:held": "cobblemon:power_weight" }));
    const ask = async (args) => { try { return await core.request("capture_xp", "pokemon.experience", { owner: p.id, pid: "pid-op", ...args }); } catch (e) { return e.code; } };
    check("pokemon.experience refuses no amount and no defeated, a bad amount, share or level",
        await ask({}) === "bad_args" && await ask({ amount: -1 }) === "bad_args" && await ask({ amount: 1.5 }) === "bad_args"
        && await ask({ defeated: { species: RATTATA, level: 10 }, share: -1 }) === "bad_args" && await ask({ defeated: { species: RATTATA, level: 0 } }) === "bad_args"
        && await ask({ amount: 1, evs: { luck: 1 } }) === "bad_args");
    const got = await ask({ amount: 100 });
    check("pokemon.experience pays an amount as it is and answers what was gained and the level", got.gained === 100 && got.level >= 5, JSON.stringify(got));
    const evs = () => JSON.parse(M.partyOf(p.id)[0].rec.k["cobblemon:evs"] ?? "{}");
    await ask({ defeated: { species: id("Geodude"), level: 10 }, share: 0, evs: true });
    check("evs: true adds the defeated one's EV yield and a power item's 8, even at a share of 0", evs().def === 1 + 8 || evs().hp === 8, JSON.stringify(evs()));
}
world.getPlayers = getPlayers;

// --- the settings -----------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    check("a setting is changed and saved", X.configure("outOfBattleExpMultiplier 2", {}, save).includes("now 2") && saved.outOfBattleExpMultiplier === 2 && X.SETTINGS.outOfBattleExpMultiplier === 2);
    check("a wrong value is refused", X.configure("inBattleGrantEvs maybe", {}, save).includes("true or false"));
    check("an unknown setting is refused", X.configure("nonsense 1", {}, save).includes("no setting"));
    check("reset puts everything back", X.configure("reset", { ...saved }, save).includes("back to its default") && X.SETTINGS.outOfBattleExpMultiplier === 1);
}

// --- the packs -------------------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    const caughtAt = src.indexOf("function caught("), body = src.slice(caughtAt, src.indexOf("\n}\n", caughtAt));
    check("the core reads the caught Pokemon's level and who faced it before it is the player's, and tells them in pokemon.captured",
        body.indexOf("const by = ") > 0 && body.indexOf("const by = ") < body.indexOf("keepCaught(") && /apiEmit\("pokemon\.captured", \{[^}]*level, by \}/.test(body));
    check("the core holds none of Capture XP", !/captureXp|capture_xp/.test(src) && !/captureXp|capture_xp/.test(main));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.capture_xp, bp = JSON.parse(read("development_behavior_packs/capture_xp/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read("development_behavior_packs/capture_xp/CAPTURE_XP_LICENSE.txt").includes("Timothy Metcalfe"));
    }
    const xmain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/capture_xp/main.js" : "development_behavior_packs/capture_xp/scripts/main.js");
    check("the settings answer /scriptevent <namespace>:capture_xp_config and load with the world", xmain.includes("${ns}:capture_xp_config") && xmain.includes("X.loadSettings()"));
}
