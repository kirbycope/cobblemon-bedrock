// Cobblemon: PlayerXP, an add-on in its own packs (development_*_packs/playerxp): the points for a catch and a win, the
// Lucky Egg, the levels mode, the Exp. Share's bound players kept in its lore (player_xp.js), main.js paying from the
// cobblemon-api's pokemon.captured and battle.ended (whose sides a battle between players now names), the settings and
// the packs
import { M, check, mod, mon, battle, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
if (!EX) await startAddon("playerxp");   // in EX, Cobblemon's main.js starts it
const X = await own("playerxp", "player_xp.js");
const XM = await own("playerxp", "main.js");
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
// a battle's end as Cobblemon tells it (battle.ended), to the add-on
const getPlayers = world.getPlayers, online = [];
world.getPlayers = () => online;
const ended = (b, ...players) => { online.push(...players); XM.battleEnded(M.apiBattleResult(b)); };
{
    // a wild battle won: the foe's team wiped, the foe knocked out on the way
    const ally = mon("Charizard", { level: 50 }), foe = mon("Pidgey", { level: 14 }), b = battle(ally, foe);
    const p = player("pxp-win"); b.player = p;
    b.pendingExp = [{ foe, loser: "foe", winners: b, faced: new Set() }];
    b.wipedSides = new Set(["foe"]);
    ended(b, p);
    check("a wild win pays its player for the foe's level", p.got.join() === "70", p.got.join());
    const lost = battle(mon("Charizard", { level: 50 }), mon("Pidgey", { level: 14 })), q = player("pxp-lost"); lost.player = q;
    lost.playerWiped = true;
    ended(lost, q);
    check("a battle that was not won pays nothing", q.got.length === 0);
    const fled = battle(mon("Charizard", { level: 50 }), mon("Pidgey", { level: 14 })), f = player("pxp-fled"); fled.player = f;
    fled.pendingExp = [{ foe: fled.foe, loser: "foe", winners: fled, faced: new Set() }];
    ended(fled, f);
    check("nor one whose foe was knocked out but not its whole team", f.got.length === 0);
    const caught = battle(mon("Charizard", { level: 50 }), mon("Pidgey", { level: 9 })), c = player("pxp-caught"); caught.player = c; caught.captured = true;
    ended(caught, c);
    check("a wild Pokemon caught in battle is a win, for its level", c.got.join() === "45");
    XM.captured({ player: c.id, level: 9 });
    check("and the catch pays as well, as Cobblemon posts both", c.got.join() === "45,45");
    const t = battle(mon("Charizard", { level: 50 }), mon("Onix", { level: 14 }), { trainer: "Brock" }), tp = player("pxp-trainer"); t.player = tp;
    t.pendingExp = [{ foe: mon("Geodude", { level: 12 }), loser: "foe", winners: t, faced: new Set() }, { foe: t.foe, loser: "foe", winners: t, faced: new Set() }];
    t.wipedSides = new Set(["foe"]);
    ended(t, tp);
    check("a trainer's whole team, added up", tp.got.join() === "130", tp.got.join());
}
{
    // between players: each side is a view of the battle; the first player's is the battle, the second's its mirror
    const a = battle(mon("Charizard", { level: 50 }), mon("Blastoise", { level: 40 })), pa = player("pxp-a"), pb = player("pxp-b");
    const mirror = { side: 1, mirror: a, player: pb };
    Object.assign(a, { pvp: true, side: 0, mirror, player: pa, opponent: pb });
    a.pendingExp = [{ foe: mon("Blastoise", { level: 40 }), loser: mirror, winners: a, faced: new Set() }];
    a.wipedSides = new Set([mirror]);
    const r = M.apiBattleResult(a);
    check("a battle between players names its sides, so battle.ended can be sent to another pack", r.wiped.join() === "opponent" && JSON.stringify(r).length > 0, JSON.stringify(r.wiped));
    check("and its winner is the player whose side is left: the first", r.winners.join() === pa.id && r.defeated.join() === "40", JSON.stringify(r));
    ended(a, pa, pb);
    check("the winner of a battle between players is paid for the loser's levels", pa.got.join() === "200" && pb.got.length === 0, `${pa.got} / ${pb.got}`);
    a.wipedSides = new Set([a]); a.pendingExp = [{ foe: mon("Charizard", { level: 50 }), loser: a, winners: mirror, faced: new Set() }];
    const r2 = M.apiBattleResult(a);
    check("or the second", r2.wiped.join() === "player" && r2.winners.join() === pb.id && r2.defeated.join() === "50", JSON.stringify(r2));
    a.wipedSides = new Set([a, mirror]);
    check("and nobody when both sides are out", M.apiBattleResult(a).winners.length === 0 && M.apiBattleResult(a).defeated.length === 0);
}
world.getPlayers = getPlayers;

// --- the settings, main.js and the pack ------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("a setting is changed and saved", X.configure("baseXP 2", {}, save).includes("now 2") && saved.baseXP === 2 && X.SETTINGS.baseXP === 2);
    check("reset puts it back", X.configure("reset", { ...saved }, save).includes("back to its default") && X.SETTINGS.baseXP === 5);
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    check("the core holds none of PlayerXP", !/playerXp|player_xp|payPlayerXp/.test(src) && !/playerXp|player_xp/.test(main));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.playerxp, bp = JSON.parse(read("development_behavior_packs/playerxp/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read("development_behavior_packs/playerxp/PLAYER_XP_LICENSE.txt").includes("chadlymasterson"));
    }
    const xmain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/playerxp/main.js" : "development_behavior_packs/playerxp/scripts/main.js");
    check("the settings answer /scriptevent <namespace>:player_xp_config, and the Exp. Share binding starts with the world",
        xmain.includes("${ns}:player_xp_config") && xmain.includes("X.loadSettings()") && xmain.includes("X.startPlayerXp();"));
}
