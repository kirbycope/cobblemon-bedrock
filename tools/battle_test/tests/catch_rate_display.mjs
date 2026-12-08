// scripts/catch_rate_display.js (Catch Rate Display): the odds CatchRateFormula shows, that they are the ones captureRoll
// rolls, each ball's condition and reason, the panel and the comparison, the toggle, the settings, the hooks and the licence
import { M, D, check, mod, mon, battle } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const C = await mod("catch_rate_display.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// --- the formula --------------------------------------------------------------------------------------------------------
check("the modified rate is health, half out of battle, ball, status and the low-level bonus",
    near(C.modifiedRate({ maxHp: 30, hp: 30, catchRate: 255, inBattle: true, mult: 1, level: 20 }), 85)
    && near(C.modifiedRate({ maxHp: 30, hp: 30, catchRate: 255, inBattle: false, mult: 1, level: 20 }), 42.5)
    && near(C.modifiedRate({ maxHp: 30, hp: 30, catchRate: 45, inBattle: true, mult: 2, level: 20, status: "slp" }), 75));
check("the low-level bonus is whole numbers below 13, at least 1", C.lowLevelBonus(1) === 3 && C.lowLevelBonus(5) === 2 && C.lowLevelBonus(12) === 1 && C.lowLevelBonus(13) === 1);
check("statuses: sleep and freeze 2.5x, the others 1.5x", C.statusMultiplier("slp") === 2.5 && C.statusMultiplier("frz") === 2.5
    && C.statusMultiplier("par") === 1.5 && C.statusMultiplier("tox") === 1.5 && C.statusMultiplier(undefined) === 1);
check("a rate past 255 is a guaranteed catch; 255 itself leaves the one roll in 65537 that fails", C.catchPercent(256).guaranteed && C.catchPercent(Infinity).guaranteed
    && !C.catchPercent(255).guaranteed && C.formatPercent(C.catchPercent(255).percent, false) === "99.9");
{
    const { percent } = C.catchPercent(45), p = Math.round(65536 / Math.pow(255 / 45, 0.1875));
    check("otherwise the chance is all four shake checks passing", near(percent, Math.pow(p / 65537, 4) * 100) && percent > 25 && percent < 30, percent);
}
check("shown with one decimal, at most 99.9 unless guaranteed", C.formatPercent(99.97, false) === "99.9" && C.formatPercent(100, true) === "100.0" && C.formatPercent(12.345, false) === "12.3");
check("the critical chance grows with the species caught, none at 30 or fewer", C.critChance(100, 30) === 0
    && near(C.critChance(100, 100), Math.round(100 * 0.5 / 6) / 256) && near(C.critChance(100, 700), Math.round(100 * 2.5 / 6) / 256));
check("the chance colours: green, yellow, gold, red", C.chanceColour(80) === "§a" && C.chanceColour(60) === "§e" && C.chanceColour(30) === "§6" && C.chanceColour(10) === "§c");

// --- the display shows what a throw rolls ---------------------------------------------------------------------------------
{
    const player = { id: "crd", isValid: true, getDynamicProperty: () => undefined, sendMessage() { } };
    const foe = mon("Squirtle", { level: 20, hp: 0.5, status: "par" }), b = battle(mon("Charizard", { level: 50 }), foe);
    b.player = player;
    const odds = M.catchOdds(player, foe.entity, "cobblemon:great_ball", b);
    const rate = C.modifiedRate({ maxHp: foe.stats.hp, hp: foe.hp, catchRate: foe.info.catchRate, inBattle: true, mult: 1.5, level: 20, status: "par" });
    check("the panel's chance is the battle's own rate for the ball", near(odds.percent, C.catchPercent(rate).percent) && odds.mult === 1.5 && !odds.wild, JSON.stringify(odds));
    check("the health factor is (3 - 2 x health share) / 3", near(odds.hpFactor, (3 - (2 * foe.hp) / foe.stats.hp) / 3));
    // captureRoll's four checks pass exactly when each roll is under the probability the panel is built from
    const chance = C.shakeProbability(rate), random = Math.random;
    Math.random = () => (chance - 0.5) / 65537;
    let r; try { r = M.captureRoll(player, foe.entity, "cobblemon:great_ball", b); } finally { Math.random = random; }
    Math.random = () => (chance + 0.5) / 65537;
    let miss; try { miss = M.captureRoll(player, foe.entity, "cobblemon:great_ball", b); } finally { Math.random = random; }
    check("and captureRoll rolls against the same probability", r.caught && !miss.caught && miss.shakes === 0, JSON.stringify([r, miss]));
    check("a Master Ball is guaranteed", M.catchOdds(player, foe.entity, "cobblemon:master_ball", b).guaranteed);
    const quick = M.catchOdds(player, foe.entity, "cobblemon:quick_ball", b);
    check("a Quick Ball on turn 1 is 5x, its condition met, with the turn shown", quick.mult === 5 && quick.met && quick.reason === "First turn of battle" && quick.timed);
    b.turn = 3;
    const late = M.catchOdds(player, foe.entity, "cobblemon:quick_ball", b);
    check("and on turn 3 is 1x, not met", late.mult === 1 && !late.met && late.reason === "Not first turn");
    const lines = C.panelLines({ ...M.catchOdds(player, foe.entity, "cobblemon:timer_ball", b), encountered: true }).map((l) => l.replace(/§./g, ""));
    check("the panel: name and level, bar and chance, health, status, the ball with its turn, the reason", lines[0] === "Squirtle Lv20"
        && /^\|{20} \d+\.\d%/.test(lines[1]) && lines[2].startsWith("HP ") && lines[3] === "Paralyzed 1.5x" && /^● Timer Ball 1\.\dx T3$/.test(lines[4]) && lines[5] === "Turn 3", lines.join(" / "));
    const compare = C.comparisonLines(C.COMPARABLE_BALLS.filter((id) => D.BALLS[id]).map((id) => M.catchOdds(player, foe.entity, id, b)), { wild: false, turn: 3 });
    check("the comparison lists the top 12 of the mod's 24 balls, best first", C.COMPARABLE_BALLS.length === 24 && compare.length === 13
        && compare[0].includes("Ball Comparison (Turn 3)") && compare.some((l) => l.replace(/§./g, "").includes("Net Ball  ") && l.includes("3.0x"))
        && compare.slice(1).map((l) => Number(/ (\d+\.\d)%/.exec(l.replace(/§./g, ""))[1])).every((v, i, a) => !i || a[i - 1] >= v), compare.map((l) => l.replace(/§./g, "")).join(" / "));
}
{
    // out of battle: half the rate, the WILD tag and the penalty line; the battle balls say they need one
    const player = { id: "crd-wild", isValid: true, getDynamicProperty: () => undefined, sendMessage() { } };
    const foe = mon("Caterpie", { level: 20 });
    const odds = M.catchOdds(player, foe.entity, "cobblemon:poke_ball", undefined);
    const rate = C.modifiedRate({ maxHp: foe.stats.hp, hp: foe.hp, catchRate: foe.info.catchRate, inBattle: false, mult: 1, level: 20 });
    check("out of battle the rate is halved", near(odds.percent, C.catchPercent(rate).percent) && odds.wild);
    const lines = C.panelLines({ ...odds, encountered: true }).map((l) => l.replace(/§./g, ""));
    check("with the WILD tag and the out-of-combat line", lines[0].endsWith("WILD") && lines.at(-1) === "⚠ Out of combat: 0.5x");
    const level = M.catchOdds(player, foe.entity, "cobblemon:level_ball", undefined), safari = M.catchOdds(player, foe.entity, "cobblemon:safari_ball", undefined);
    check("a Level Ball needs a battle, a Safari Ball works outside one", !level.met && level.reason === "Only works in battle" && safari.mult === 1.5 && safari.met);
    const net = M.catchOdds(player, foe.entity, "cobblemon:net_ball", undefined);
    check("a Net Ball on a Bug type is 3x", net.mult === 3 && net.met && net.reason === "Bug/Water type");
    const wild = C.comparisonLines([odds], { wild: true }).map((l) => l.replace(/§./g, ""));
    check("the wild comparison says the rates include the penalty", wild[0].includes("(Wild)") && wild.at(-1).includes("0.5x out-of-combat penalty"));
}
check("an unencountered species shows only question marks", C.panelLines({ encountered: false, wild: true }).map((l) => l.replace(/§./g, "")).join("|")
    .startsWith("??? Lv?  WILD|") && C.panelLines({ encountered: false }).at(-1).includes("Not yet encountered"));

// --- each ball's reason -------------------------------------------------------------------------------------------------
{
    const B = (id) => ({ ...D.BALLS[id], id });
    check("Dusk Ball names the light level", C.ballCondition(B("cobblemon:dusk_ball"), 3, { light: 4 }).reason === "Dark area (L4)"
        && C.ballCondition(B("cobblemon:dusk_ball"), 1, { light: 12 }).reason === "Need darkness (L12)");
    check("Nest Ball names the level", C.ballCondition(B("cobblemon:nest_ball"), 3.1, { level: 10 }).reason === "Target Lv10"
        && C.ballCondition(B("cobblemon:nest_ball"), 1, { level: 40 }).reason === "Target Lv30+");
    check("Heavy Ball gives the weight in kilograms", C.ballCondition(B("cobblemon:heavy_ball"), 1, { weight: 69 }).reason === "Weight: 6.9kg");
    check("Beast Ball on a Pokemon that is not an Ultra Beast is a tenth", C.ballCondition(B("cobblemon:beast_ball"), 0.1, {}).reason === "Not an Ultra Beast (0.1x)");
    check("Love Ball reads both genders", C.ballCondition(B("cobblemon:love_ball"), 2.5, { inBattle: true, love: { wild: "female", battler: "male" } }).reason === "Opposite gender ♀"
        && C.ballCondition(B("cobblemon:love_ball"), 1, { inBattle: true, love: { wild: "male", battler: "male" } }).reason === "Need opposite gender battler"
        && C.ballCondition(B("cobblemon:love_ball"), 8, { inBattle: true, love: { wild: "male", battler: "female" } }).reason === "Same species + opposite ♂");
    check("Friend, Luxury and Heal Balls have a special effect", C.ballCondition(B("cobblemon:heal_ball"), 1, {}).reason === "Special effect on capture");
    check("an ancient ball without a bonus says so", C.ballCondition(B("cobblemon:ancient_poke_ball"), 1, {}).reason === "Ancient ball (no catch bonus)");
}

// --- the HUD's title -----------------------------------------------------------------------------------------------------
check("the font's widths: a letter 6, i 2, l 3, a space 4, colour codes nothing", C.textWidth("ab") === 12 && C.textWidth("il ") === 9 && C.textWidth("§aab§r") === 12);
{
    const t = C.hudTitle(["§fShort", "§7two"]);
    check("the panel's title: marker, shown, width class, lines as a letter, then the lines", t === "cbm:catchyab§fShort\n§7two", t);
    check("a wider panel takes a wider class, the widest past it", C.hudTitle(["x".repeat(18)]).startsWith("cbm:catchyba")
        && C.hudTitle(["x".repeat(30)]).startsWith("cbm:catchyda") && C.hudTitle(["x".repeat(60)]).startsWith("cbm:catchyda"));
    check("no lines hide it", C.hudTitle(undefined) === "cbm:catchn" && C.hudTitle([]) === "cbm:catchn");
    check("at most 9 lines", C.hudTitle(Array(12).fill("a")).startsWith("cbm:catchyai"));
    check("a percent sign is doubled, as a HUD label drops a single one", C.hudTitle(["§c8.8%"]).endsWith("§c8.8%%"));
    const port = read("port.py");
    check("port.py's HUD reads the same marker, widths and lines", port.includes('CATCH_MARKER = "cbm:catch"') && port.includes("CATCH_WIDTHS = [100, 130, 160, 190]")
        && port.includes("CATCH_LINES = 9") && read("development_resource_packs/cobblemon/ui/hud_screen.json").includes("cobblemon_catch@hud.cobblemon_catch"));
}

// --- the toggle, the settings, main.js and the pack --------------------------------------------------------------------------
check("the HUD is on unless the player turned it off", C.hudOn(undefined) && !C.hudOn(false) && C.hudOn(true) && !C.hudOn(undefined, { hudEnabled: false }));
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("a setting is changed and saved", C.configure("showOutOfCombat false", {}, save).includes("now false") && saved.showOutOfCombat === false && !C.SETTINGS.showOutOfCombat);
    check("reset puts it back", C.configure("reset", { ...saved }, save).includes("back to its default") && C.SETTINGS.showOutOfCombat === true);
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    // Cobblemon's own formula (main.js, which rolls the throw) and the mod's copy (which the panel shows) agree
    const grid = [];
    for (const level of [1, 5, 12, 13, 50]) for (const status of [null, "par", "slp", "frz", "brn"]) for (const share of [1, 0.5, 0.01]) for (const inBattle of [true, false])
        grid.push({ maxHp: 100, hp: Math.max(1, Math.round(100 * share)), catchRate: 45, inBattle, mult: 1.5, level, status });
    check("captureRoll's rate and probability are the ones the panel shows", grid.every((g) => near(M.modifiedCatchRate(g), C.modifiedRate(g))
        && M.shakeProbability(M.modifiedCatchRate(g)) === C.shakeProbability(C.modifiedRate(g))));
    check("the command's chat lines double their percent signs, which chat would drop", /add\("catchrate"[\s\S]{0,900}replace\(\/%\/g, "%%"\)/.test(main));
    check("the panel runs every 5 ticks, the command is open to every player, the settings answer their scriptevent",
        /catchPanel\(player\)[\s\S]{0,700}\}, 5\);/.test(main) && /add\("catchrate"[\s\S]{0,1200}CommandPermissionLevel\.Any\)/.test(main)
        && main.includes('"cobblemon:catch_rate_config"') && main.includes("catchRate.loadSettings()"));
    check("the mod's licence ships with the pack", existsSync(new URL("development_behavior_packs/cobblemon/CATCH_RATE_DISPLAY_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/CATCH_RATE_DISPLAY_LICENSE.txt").includes("Akkiruk"));
}
