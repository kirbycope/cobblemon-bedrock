// scripts/capture_xp.js (Cobblemon Capture XP): who is paid for a catch in and out of battle, at what share, the
// mod's out-of-battle formula against the port's calculator, the settings, main.js's hooks, and the licence
import { M, D, check, mod, mon, battle } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const X = await mod("capture_xp.js");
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

// --- a catch, end to end ---------------------------------------------------------------------------------------------
function player(id) {
    const log = [];
    return { id, name: "Tester", isValid: true, log, location: { x: 0, y: 64, z: 0 }, sendMessage: (t) => log.push(String(t).replace(/§./g, "")), playSound() { } };
}
const slot = (pid, t, lv, k = {}) => ({ pid, rec: { t, v: 0, lv, k }, out: null });
const id = (name) => Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === name);
{
    const p = player("cxp-out");
    M.partyOf(p.id).push(slot("pid-lead", id("Charmander"), 5), slot("pid-share", id("Squirtle"), 5, { "cobblemon:held": "cobblemon:exp_share" }), slot("pid-third", id("Bulbasaur"), 5));
    const wild = mon("Rattata", { level: 10 });
    const paying = M.captureXpFor(p, wild.entity, undefined);
    check("out of battle the catch is worked out from the wild Pokemon itself", paying && !paying.inBattle && paying.foe.level === 10);
    M.payCaptureXp(p, wild.entity, undefined, paying);
    const lead = p.log.find((l) => l.startsWith("Charmander gained")), share = p.log.find((l) => l.startsWith("Squirtle gained"));
    const want = modFormula(wild.info.baseExp, 10, 5, 1, 1), half = modFormula(wild.info.baseExp, 10, 5, 0.5, 1);
    check("the lead gains the mod's experience for the catch", lead === `Charmander gained ${want} Exp. Points!`, p.log.join(" | "));
    check("the Exp. Share holder gains half the share", share === `Squirtle gained ${half} Exp. Points!`, p.log.join(" | "));
    check("and the rest of the party nothing", !p.log.some((l) => l.startsWith("Bulbasaur")));
    check("the experience is kept on the party record", M.summaryParty(p)[0].getDynamicProperty("cobblemon:experience") > 0 || M.partyOf(p.id)[0].rec.xp > 0, JSON.stringify(M.partyOf(p.id)[0].rec));
}
{
    const p = player("cxp-in");
    M.partyOf(p.id).push(slot("pid-ally", id("Charmander"), 5), slot("pid-bench", id("Squirtle"), 5, { "cobblemon:held": "cobblemon:exp_share" }), slot("pid-idle", id("Bulbasaur"), 5));
    const [allyEntity] = M.summaryParty(p), ally = M.fighter(allyEntity), foe = mon("Rattata", { level: 10 });
    const b = { ...battle(ally, foe), player: p };
    M.recordTurnFaced(b);
    const paying = M.captureXpFor(p, foe.entity, b);
    check("in battle the Pokemon that faced the foe are noted before the catch", paying?.inBattle && paying.faced.has("pid-ally") && !paying.faced.has("pid-bench"));
    const want = M.battleExperience(b, M.fighter(M.summaryParty(p)[1]), foe, 0.5);   // at the level it had before
    M.payCaptureXp(p, foe.entity, b, paying);
    check("the one that faced it gains the battle experience", p.log.some((l) => /^Charmander gained \d+ Exp\. Points!$/.test(l)), p.log.join(" | "));
    check("the Exp. Share holder on the bench half", p.log.some((l) => l === `Squirtle gained ${want} Exp. Points!`), p.log.join(" | "));
    check("the idle one nothing", !p.log.some((l) => l.startsWith("Bulbasaur")));
    const other = mon("Pidgey", { level: 3 });
    check("a player in a battle who catches some other Pokemon gets nothing, as the mod's in-battle handler finds none",
        M.captureXpFor(p, other.entity, b) === null);
}

// --- the settings -----------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    check("a setting is changed and saved", X.configure("outOfBattleExpMultiplier 2", {}, save).includes("now 2") && saved.outOfBattleExpMultiplier === 2 && X.SETTINGS.outOfBattleExpMultiplier === 2);
    check("a wrong value is refused", X.configure("inBattleGrantEvs maybe", {}, save).includes("true or false"));
    check("an unknown setting is refused", X.configure("nonsense 1", {}, save).includes("no setting"));
    check("reset puts everything back", X.configure("reset", { ...saved }, save).includes("back to its default") && X.SETTINGS.outOfBattleExpMultiplier === 1);
}

// --- main.js and the pack ---------------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    const caughtAt = main.indexOf("function caught("), body = main.slice(caughtAt, main.indexOf("\n}\n", caughtAt));
    check("a catch is worked out before the Pokemon becomes the player's and paid after", body.indexOf("captureXpFor(") > 0 && body.indexOf("captureXpFor(") < body.indexOf("keepCaught(")
        && body.indexOf("payCaptureXp(") > body.indexOf("keepCaught(") && body.indexOf("payCaptureXp(") < body.indexOf("endBattle("));
    check("the settings answer /scriptevent cobblemon:capture_xp_config and load with the world", main.includes('"cobblemon:capture_xp_config"') && main.includes("captureXp.loadSettings()"));
    check("the mod's licence ships with the pack", existsSync(new URL("development_behavior_packs/cobblemon/CAPTURE_XP_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/CAPTURE_XP_LICENSE.txt").includes("Timothy Metcalfe"));
}
