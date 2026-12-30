// Catch Rate Display, an add-on in its own packs (development_*_packs/catchrate_display): the odds CatchRateFormula shows,
// Cobblemon's catch.chance giving the ones captureRoll rolls, each ball's condition and reason, the look-up, the panel and
// the comparison, the toggle, the settings, main.js and the packs
import { M, D, check, mod, mon, battle, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
await startAddon("catchrate_display");
const C = await own("catchrate_display", "catch_rate_display.js");
const CM = await own("catchrate_display", "main.js");
const core = globalThis[Symbol.for("cobblemon-api")];
const ask = (args) => core.request("test_catch_rate", "catch.chance", args);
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

// --- catch.chance gives what a throw rolls ------------------------------------------------------------------------------------
const getPlayers = world.getPlayers, getEntity = world.getEntity;
const player = { id: "crd", name: "Tester", isValid: true, getDynamicProperty: () => undefined, sendMessage() { } };
const wildPlayer = { id: "crd-wild", name: "Wild", isValid: true, getDynamicProperty: () => undefined, sendMessage() { } };
world.getPlayers = () => [player, wildPlayer];
{
    const foe = mon("Squirtle", { level: 20, hp: 0.5, status: "par" }), b = battle(mon("Charizard", { level: 50 }), foe);
    b.player = player;
    M.holdBattle(b);
    const great = await ask({ player: "crd", ball: "cobblemon:great_ball" });
    const rate = C.modifiedRate({ maxHp: foe.stats.hp, hp: foe.hp, catchRate: foe.info.catchRate, inBattle: true, mult: 1.5, level: 20, status: "par" });
    check("in a wild battle catch.chance answers for its foe with the battle's own rate for the ball", great.battle && great.entity === foe.entity.id
        && near(great.percent, C.catchPercent(rate).percent) && great.multiplier === 1.5 && near(great.rate, rate), JSON.stringify(great));
    const odds = C.panelData({ ...great, ballId: "cobblemon:great_ball" });
    check("the health factor is (3 - 2 x health share) / 3", near(odds.hpFactor, (3 - (2 * foe.hp) / foe.stats.hp) / 3) && !odds.wild);
    // captureRoll's four checks pass exactly when each roll is under the probability the panel is built from
    const chance = C.shakeProbability(rate), random = Math.random;
    Math.random = () => (chance - 0.5) / 65537;
    let r; try { r = M.captureRoll(player, foe.entity, "cobblemon:great_ball", b); } finally { Math.random = random; }
    Math.random = () => (chance + 0.5) / 65537;
    let miss; try { miss = M.captureRoll(player, foe.entity, "cobblemon:great_ball", b); } finally { Math.random = random; }
    check("and captureRoll rolls against the same probability", r.caught && !miss.caught && miss.shakes === 0, JSON.stringify([r, miss]));
    const master = await ask({ player: "crd", ball: "cobblemon:master_ball" });
    check("a Master Ball is guaranteed, its Infinity sent as null", master.guaranteed && master.multiplier === null && master.rate === null
        && C.panelData({ ...master, ballId: "cobblemon:master_ball" }).mult === Infinity && JSON.stringify(master).length > 0);
    const quick = C.panelData({ ...(await ask({ player: "crd", ball: "cobblemon:quick_ball" })), ballId: "cobblemon:quick_ball" });
    check("a Quick Ball on turn 1 is 5x, its condition met, with the turn shown", quick.mult === 5 && quick.met && quick.reason === "First turn of battle" && quick.timed);
    b.turn = 3;
    const late = C.panelData({ ...(await ask({ player: "crd", ball: "cobblemon:quick_ball" })), ballId: "cobblemon:quick_ball" });
    check("and on turn 3 is 1x, not met", late.mult === 1 && !late.met && late.reason === "Not first turn");
    const timer = await ask({ player: "crd", ball: "cobblemon:timer_ball" });
    const lines = C.panelLines(C.panelData({ ...timer, ballId: "cobblemon:timer_ball" })).map((l) => l.replace(/§./g, ""));
    check("the panel: name and level, bar and chance, health, status, the ball with its turn, the reason", lines[0] === "Squirtle Lv20"
        && /^\|{20} \d+\.\d%/.test(lines[1]) && lines[2].startsWith("HP ") && lines[3] === "Paralyzed 1.5x" && /^● Timer Ball 1\.\dx T3$/.test(lines[4]) && lines[5] === "Turn 3", lines.join(" / "));
    const list = [];
    for (const id of C.COMPARABLE_BALLS) { const a = await ask({ player: "crd", ball: id }); if (a.name) list.push(C.panelData({ ...a, ballId: id })); }
    const compare = C.comparisonLines(list, { wild: false, turn: 3 });
    check("the comparison lists the top 12 of the mod's 24 balls, best first", C.COMPARABLE_BALLS.length === 24 && list.length === 24 && compare.length === 13
        && compare[0].includes("Ball Comparison (Turn 3)") && compare.some((l) => l.replace(/§./g, "").includes("Net Ball  ") && l.includes("3.0x"))
        && compare.slice(1).map((l) => Number(/ (\d+\.\d)%/.exec(l.replace(/§./g, ""))[1])).every((v, i, a) => !i || a[i - 1] >= v), compare.map((l) => l.replace(/§./g, "")).join(" / "));
    const stick = await ask({ player: "crd", ball: "minecraft:stick" });
    check("an item that is no ball is said to be none", stick.ball === false && !stick.name);
    const other = await ask({ player: "crd", ball: "cobblemon:poke_ball", entity: "someone-else" });
    check("in battle, another Pokemon than the foe gets no odds", other.battle && !other.name);
    b.trainer = { name: "Brock" };
    const trainer = await ask({ player: "crd", ball: "cobblemon:poke_ball" });
    check("nor a trainer's battle", trainer.battle && !trainer.name);
}
{
    // out of battle: half the rate, the WILD tag and the penalty line; the battle balls say they need one
    const foe = mon("Caterpie", { level: 20 });
    world.getEntity = (id) => (id === foe.entity.id ? foe.entity : undefined);
    const none = await ask({ player: "crd-wild", ball: "cobblemon:poke_ball" });
    check("out of battle, with no Pokemon named, there are no odds", none.battle === false && !none.name);
    const poke = await ask({ player: "crd-wild", ball: "cobblemon:poke_ball", entity: foe.entity.id });
    const odds = C.panelData({ ...poke, ballId: "cobblemon:poke_ball" });
    const rate = C.modifiedRate({ maxHp: foe.stats.hp, hp: foe.stats.hp, catchRate: foe.info.catchRate, inBattle: false, mult: 1, level: 20 });
    check("out of battle the rate is halved", near(odds.percent, C.catchPercent(rate).percent) && odds.wild, JSON.stringify(poke));
    const lines = C.panelLines(odds).map((l) => l.replace(/§./g, ""));
    check("with the WILD tag and the out-of-combat line", lines[0].endsWith("WILD") && lines.at(-1) === "⚠ Out of combat: 0.5x");
    const of = async (ball) => C.panelData({ ...(await ask({ player: "crd-wild", ball, entity: foe.entity.id })), ballId: ball });
    const level = await of("cobblemon:level_ball"), safari = await of("cobblemon:safari_ball"), net = await of("cobblemon:net_ball");
    check("a Level Ball needs a battle, a Safari Ball works outside one", !level.met && level.reason === "Only works in battle" && safari.mult === 1.5 && safari.met);
    check("a Net Ball on a Bug type is 3x", net.mult === 3 && net.met && net.reason === "Bug/Water type");
    const wild = C.comparisonLines([odds], { wild: true }).map((l) => l.replace(/§./g, ""));
    check("the wild comparison says the rates include the penalty", wild[0].includes("(Wild)") && wild.at(-1).includes("0.5x out-of-combat penalty"));
    foe.entity.setDynamicProperty("cobblemon:owner", "someone");
    const owned = await ask({ player: "crd-wild", ball: "cobblemon:poke_ball", entity: foe.entity.id });
    check("someone's Pokemon gets no odds", owned.battle === false && !owned.name);
    foe.entity.setDynamicProperty("cobblemon:owner", undefined);
    foe.entity.hasTag = (t) => t === "cobblemon:no_catch";
    const refused = await ask({ player: "crd-wild", ball: "cobblemon:poke_ball", entity: foe.entity.id });
    check("nor one tagged cobblemon:no_catch", !refused.name);
    delete foe.entity.hasTag;

    // the add-on's look-up and panel, asking the core
    const look = (dir) => ({ ...wildPlayer, getHeadLocation: () => ({ x: 0, y: 1.6, z: 0 }), getViewDirection: () => dir,
        selectedSlotIndex: 0, getComponent: () => ({ container: { getItem: () => ({ typeId: "cobblemon:net_ball" }) } }),
        dimension: { getEntities: () => [foe.entity] } });
    foe.entity.location = { x: 0, y: 0, z: 4 };
    const hidden = await CM.panel(look({ x: 0, y: -0.3, z: 0.95 }));
    check("a species the Pokedex has not encountered shows only question marks", hidden?.[0]?.includes("??? Lv?") && hidden.at(-1).includes("Not yet encountered"), JSON.stringify(hidden));
    C.configure("hideUnencounteredInfo false", {}, () => { });
    const seen = await CM.panel(look({ x: 0, y: -0.3, z: 0.95 }));
    C.configure("reset", {}, () => { });
    check("holding a ball and looking at a wild Pokemon shows its panel", seen?.[0]?.replace(/§./g, "").startsWith("Caterpie Lv20") && seen.some((l) => l.includes("Net Ball")), JSON.stringify(seen));
    check("looking away shows none", (await CM.panel(look({ x: 1, y: 0, z: 0 }))) === undefined);
    foe.entity.location = { x: 0, y: 0, z: 0 };
}
check("the look-up takes the nearest Pokemon in the cone, up its body, within 8 blocks", (() => {
    const at = (id, x, y, z) => ({ id, location: { x, y, z } });
    const found = C.lookCandidates({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: 1 }, [at("far", 0, 0.6, 7), at("near", 0, 0.6, 3), at("side", 3, 0.6, 3), at("gone", 0, 0.6, 12)]);
    return found.map((e) => e.id).join() === "near,far";
})());
world.getPlayers = getPlayers; world.getEntity = getEntity;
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
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    // Cobblemon's own formula (main.js, which rolls the throw) and the mod's copy agree
    const grid = [];
    for (const level of [1, 5, 12, 13, 50]) for (const status of [null, "par", "slp", "frz", "brn"]) for (const share of [1, 0.5, 0.01]) for (const inBattle of [true, false])
        grid.push({ maxHp: 100, hp: Math.max(1, Math.round(100 * share)), catchRate: 45, inBattle, mult: 1.5, level, status });
    check("captureRoll's rate and probability are the ones the mod's formula gives", grid.every((g) => near(M.modifiedCatchRate(g), C.modifiedRate(g))
        && M.shakeProbability(M.modifiedCatchRate(g)) === C.shakeProbability(C.modifiedRate(g))));
    check("the core holds none of Catch Rate Display but catch.chance", !/catch_rate_display|catchRate\.|catchrate/.test(src) && main.includes('"catch.chance": apiCatchChance'));
    const cmain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/catchrate_display/main.js" : "development_behavior_packs/catchrate_display/scripts/main.js");
    check("the command's chat lines double their percent signs, which chat would drop", /\$\{ns\}:catchrate`[\s\S]{0,900}replace\(\/%\/g, "%%"\)/.test(cmain));
    check("the panel runs every 5 ticks, the command is open to every player, the settings answer their scriptevent",
        /panel\(player\)[\s\S]{0,200}\}, 5\);/.test(cmain) && /\$\{ns\}:catchrate`[\s\S]{0,300}CommandPermissionLevel\.Any/.test(cmain)
        && cmain.includes("${ns}:catch_rate_config") && cmain.includes("C.loadSettings()"));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.catchrate_display, bp = JSON.parse(read("development_behavior_packs/catchrate_display/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read("development_behavior_packs/catchrate_display/CATCH_RATE_DISPLAY_LICENSE.txt").includes("Akkiruk"));
    }
}

// Full health, awake and not already caught. Level 11 gets Java's integer bonus of 1.
{
    const eevee = D.POKEMON["cobblemon:p0133_eevee"];
    const ball = "cobblemon:ultra_ball", foe = { level: 11, info: eevee };
    const rate = (inBattle) => M.modifiedCatchRate({ maxHp: 35, hp: 35, catchRate: eevee.catchRate, inBattle,
        mult: inBattle ? M.ballMultiplier({ foe }, ball) : M.worldBallMultiplier({}, foe, ball), level: 11 });
    check("Eevee keeps its base 45 and the Ultra Ball's battle and overworld rates", eevee.catchRate === 45 && rate(false) === 15 && rate(true) === 30);
    const chance = (b) => (M.shakeProbability(rate(b)) / 65537) ** 4;
    check("four normal shakes for level 11 Eevee", Math.abs(chance(false) - 0.1194) < 0.001 && Math.abs(chance(true) - 0.2009) < 0.001);
}
