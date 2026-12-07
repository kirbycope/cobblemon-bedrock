// scripts/player_xp.js (Cobblemon: PlayerXP): the points for a catch and a win, the Lucky Egg, the levels mode, the
// Exp. Share's bound players kept in its lore, the victory main.js works out at a battle's end, the settings, the hooks
// and the licence
import { M, check, mod, mon, battle } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const X = await mod("player_xp.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...X.SETTINGS, ...over });

// --- the amount -----------------------------------------------------------------------------------------------------
check("baseXP points per Pokemon level", X.rewardPoints(10, 0, false, S()) === 50 && X.rewardPoints(37, 0, false, S()) === 185);
check("at least 1 point", X.rewardPoints(0, 0, false, S()) === 1 && X.rewardPoints(1, 0, false, S({ baseXP: 0.1 })) === 1);
check("a Lucky Egg in the inventory multiplies by 1.5, cut to a whole point", X.rewardPoints(10, 0, true, S()) === 75 && X.rewardPoints(3, 0, true, S()) === 22);
check("and not with luckyEggXpBoost off", X.rewardPoints(10, 0, true, S({ luckyEggXpBoost: false })) === 50);
check("Java's level curve, which Bedrock shares", X.experienceForLevel(16) === 352 && X.experienceForLevel(17) === 394 && X.experienceForLevel(31) === 1507
    && X.experienceForLevel(32) === 1628 && X.experienceForLevel(30) === 1395);
check("the levels mode pays the points from the player's level to that many above", X.rewardPoints(5, 10, false, S({ shouldGiveLevels: true })) === X.experienceForLevel(15) - X.experienceForLevel(10)
    && X.rewardPoints(5, 30, false, S({ shouldGiveLevels: true, baseLevels: 2 })) === X.experienceForLevel(40) - X.experienceForLevel(30));
check("a win pays for the losing side's levels added up", X.victoryLevels([12, 14, 20]) === 46);
check("a wild win always pays, a trainer's or a player's only with xpFromPlayerBattles", X.paysVictory(false, S({ xpFromPlayerBattles: false })) && X.paysVictory(true, S())
    && !X.paysVictory(true, S({ xpFromPlayerBattles: false })));

// --- the Exp. Share's bound players ----------------------------------------------------------------------------------
{
    const lore = X.boundLore(["Steve"], S());
    check("a bound share carries the mod's tooltip, which names its players", lore[0].includes("Bound players (1 / 1)") && lore.includes("§rSteve") && lore.at(-1).includes("35.0 blocks"));
    check("and the names are read back from it", X.boundNames(lore).join() === "Steve" && X.boundNames([]).length === 0 && X.boundNames(["something else"]).length === 0);
    check("binding a player who is bound unbinds them", X.toggleBound(["Steve"], "Steve", S()).length === 0);
    check("a new player is bound only while there is room (expShareSize)", X.toggleBound(["Steve"], "Alex", S()).join() === "Steve"
        && X.toggleBound(["Steve"], "Alex", S({ expShareSize: 2 })).join() === "Steve,Alex");
    check("an unbound share carries no lore, so it stacks with plain ones again", X.boundLore([], S()).length === 0);
}

// --- a catch and a win, end to end -----------------------------------------------------------------------------------
function player(id, items = []) {
    const got = [];
    const inv = { size: items.length, getItem: (i) => items[i] };
    return { id, name: id, isValid: true, level: 0, got, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        addExperience: (n) => got.push(n), playSound() { }, sendMessage() { }, getComponent: (c) => (c === "minecraft:inventory" ? { container: inv } : undefined) };
}
{
    const p = player("pxp-catch");
    X.handleXP(p, 12);
    check("a catch pays the player 5 points a level", p.got.join() === "60");
    const egg = player("pxp-egg", [{ typeId: "cobblemon:lucky_egg", getLore: () => [] }]);
    X.handleXP(egg, 12);
    check("with a Lucky Egg carried, half again", egg.got.join() === "90");
    const share = player("pxp-share", [{ typeId: "cobblemon:exp_share", getLore: () => [] }]);
    X.handleXP(share, 12);
    check("an Exp. Share bound to nobody keeps it all", share.got.join() === "60");
}
{
    // a wild battle won: the foe's team wiped, the foe knocked out on the way
    const ally = mon("Charizard", { level: 50 }), foe = mon("Pidgey", { level: 14 }), b = battle(ally, foe);
    const p = player("pxp-win"); b.player = p;
    b.pendingExp = [{ foe, loser: "foe", winners: b, faced: new Set() }];
    b.wipedSides = new Set(["foe"]);
    M.payPlayerXp(b);
    check("a wild win pays its player for the foe's level", p.got.join() === "70", p.got.join());
    M.payPlayerXp(b);
    check("once", p.got.length === 1);
    const lost = battle(mon("Charizard", { level: 50 }), mon("Pidgey", { level: 14 })), q = player("pxp-lost"); lost.player = q;
    M.payPlayerXp(lost);
    check("a battle that was not won pays nothing", q.got.length === 0);
    const caught = battle(mon("Charizard", { level: 50 }), mon("Pidgey", { level: 9 })), c = player("pxp-caught"); caught.player = c; caught.captured = true;
    M.payPlayerXp(caught);
    check("a wild Pokemon caught in battle is a win, for its level", c.got.join() === "45");
    const t = battle(mon("Charizard", { level: 50 }), mon("Onix", { level: 14 }), { trainer: "Brock" }), tp = player("pxp-trainer"); t.player = tp;
    t.pendingExp = [{ foe: mon("Geodude", { level: 12 }), loser: "foe", winners: t, faced: new Set() }, { foe: t.foe, loser: "foe", winners: t, faced: new Set() }];
    t.wipedSides = new Set(["foe"]);
    M.payPlayerXp(t);
    check("a trainer's whole team, added up", tp.got.join() === "130", tp.got.join());
}

// --- the settings, main.js and the pack ------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("a setting is changed and saved", X.configure("baseXP 2", {}, save).includes("now 2") && saved.baseXP === 2 && X.SETTINGS.baseXP === 2);
    check("reset puts it back", X.configure("reset", { ...saved }, save).includes("back to its default") && X.SETTINGS.baseXP === 5);
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    const caughtAt = main.indexOf("function caught("), body = main.slice(caughtAt, main.indexOf("\n}\n", caughtAt));
    const endAt = main.indexOf("function endBattle("), end = main.slice(endAt, main.indexOf("\n}\n", endAt));
    check("the caught Pokemon's level is read before the catch, since one sent to the PC leaves the world", body.indexOf("const level = prop(pokemon, LEVEL)") > 0
        && body.indexOf("const level = prop(pokemon, LEVEL)") < body.indexOf("keepCaught(") && body.includes("playerXp.handleXP(player, level)"));
    check("a catch pays PlayerXP, and a battle's end pays its winner before the experience empties the knockouts", body.includes("playerXp.handleXP(")
        && end.indexOf("payPlayerXp(") > 0 && end.indexOf("payPlayerXp(") < end.indexOf("payBattleExperience("));
    check("the settings answer /scriptevent cobblemon:player_xp_config and PlayerXP starts with the world", main.includes('"cobblemon:player_xp_config"') && main.includes("playerXp.startPlayerXp();"));
    check("the mod's licence ships with the pack", existsSync(new URL("development_behavior_packs/cobblemon/PLAYER_XP_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/PLAYER_XP_LICENSE.txt").includes("chadlymasterson"));
}
