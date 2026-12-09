// Catch Rate Display: a modified version of Catch Rate Display by Akkiruk, MIT (https://github.com/Akkiruk/catchrate-display;
// licence in CATCH_RATE_DISPLAY_LICENSE.txt). Holding a Poke Ball shows the chance it catches.
//
// - Held in a wild battle, a Poke Ball shows the catch panel for the opposing Pokemon: its name and level, the chance as
//   a bar and a percentage (or GUARANTEED), the critical capture chance beside it, the health factor, the status bonus,
//   the ball's multiplier with whether its condition is met and why, and the turn for a Timer or Quick Ball. Held out of
//   battle while looking at a wild Pokemon within 8 blocks, it shows the same with the WILD tag and the out-of-combat
//   0.5x. The panel sits where the mod puts it by default, bottom centre above the hotbar, drawn by Cobblemon's resource
//   pack's HUD from a title this sends (hudTitle; api/REFERENCE.md, HUD titles).
// - A species the player's Pokedex has not yet encountered shows only "??? Lv?" and "Not yet encountered"
//   (hideUnencounteredInfo).
// - The mod's G key holds a ranked comparison of 24 balls, the top 12 shown; here it is "/<namespace>:catchrate compare",
//   which prints it to chat. The K key turns the HUD off and on; here it is "/<namespace>:catchrate toggle", kept per
//   player. "/<namespace>:catchrate info" prints the settings, as the mod's own /catchrate info does.
// - The odds are Cobblemon's own capture calculation, asked of it with the cobblemon-api's catch.chance, so what is shown
//   is what a throw rolls. As in the mod, the percentage is the four shake checks passing, and the critical capture
//   chance, which needs one, is shown on its own. The formula is kept here too, for the tests to check the core's answer.
//
// The settings are the mod's config, as a world property of the changes: "/scriptevent <namespace>:catch_rate_config"
// lists them, "<setting> <value>" sets one, "reset" puts them back.
import { makeSettings } from "./settings.js";

const config = makeSettings("Catch Rate Display", "cobblemon:catch_rate_config", {
    hudEnabled: true,             // the HUD for a player who has not toggled it
    showOutOfCombat: true,        // the panel for a wild Pokemon looked at outside battle
    hideUnencounteredInfo: true,  // ??? for a species the Pokedex has not encountered
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// BallComparisonCalculator.baseComparableBalls, in its order (the sort keeps it for equal chances)
export const COMPARABLE_BALLS = ["quick_ball", "ultra_ball", "timer_ball", "dusk_ball", "net_ball", "dive_ball", "nest_ball", "repeat_ball",
    "great_ball", "level_ball", "love_ball", "heavy_ball", "fast_ball", "moon_ball", "dream_ball", "lure_ball", "friend_ball", "luxury_ball",
    "heal_ball", "premier_ball", "poke_ball", "safari_ball", "sport_ball", "beast_ball"].map((b) => `cobblemon:${b}`);
export const COMPARISON_SHOWN = 12;
export const LOOK_DISTANCE = 8, LOOK_DOT = 0.95;   // BallComparisonCalculator's fallback look-up

// --- the odds: Cobblemon's capture calculator, as CatchRateFormula writes it --------------------------------------------
const STATUS_MULT = { slp: 2.5, frz: 2.5, par: 1.5, brn: 1.5, psn: 1.5, tox: 1.5 };
export function statusMultiplier(status) { return STATUS_MULT[status] ?? 1; }
// below level 13, (36 - 2 * level) / 10 in whole numbers, at least 1
export function lowLevelBonus(level) { return level < 13 ? Math.max(Math.trunc((36 - 2 * level) / 10), 1) : 1; }
// the modified catch rate: health, half outside battle, the ball, the status and the low-level bonus
export function modifiedRate({ maxHp, hp, catchRate, inBattle, mult, level, status }) {
    return (((3 * maxHp - 2 * hp) * catchRate * (inBattle ? 1 : 0.5) * mult) / (3 * maxHp)) * lowLevelBonus(level) * statusMultiplier(status);
}
// each shake check passes when random(65537) is under this
export function shakeProbability(rate) { return Math.round(65536 / Math.pow(255 / Math.max(rate, 0.0001), 0.1875)); }
// modifiedRateToPercentage: all four checks passing; guaranteed once the probability reaches the bound
export function catchPercent(rate) {
    if (rate === Infinity) return { percent: 100, guaranteed: true };
    const p = shakeProbability(rate);
    if (p >= 65537) return { percent: 100, guaranteed: true };
    return { percent: Math.pow(p / 65537, 4) * 100, guaranteed: false };
}
// critChance: CriticalCaptureProvider's roll, by how many species the Pokedex has caught
export function critChance(rate, caught) {
    const mult = caught <= 30 ? 0 : caught <= 150 ? 0.5 : caught <= 300 ? 1 : caught <= 450 ? 1.5 : caught <= 600 ? 2 : 2.5;
    if (!mult || !Number.isFinite(rate)) return 0;
    return Math.min(1, Math.max(0, Math.round((rate * mult) / 6) / 256));
}
// formatCatchPercentage: one decimal, at most 99.9 unless guaranteed
export function formatPercent(percent, guaranteed) {
    return guaranteed || percent >= 100 ? "100.0" : Math.min(99.9, Math.max(0, percent)).toFixed(1);
}

// --- the colours (CatchRateConstants.Colors, as text colours) -----------------------------------------------------------
export function chanceColour(percent) { return percent >= 75 ? "§a" : percent >= 50 ? "§e" : percent >= 25 ? "§6" : "§c"; }
export function hpColour(factor) { return factor >= 0.9 ? "§a" : factor >= 0.67 ? "§e" : factor >= 0.5 ? "§6" : "§c"; }
export function multColour(mult) { return mult >= 3 ? "§a" : mult >= 2 ? "§b" : mult >= 1.5 ? "§e" : mult < 1 ? "§c" : "§7"; }
export const STATUS_NAMES = { slp: "Asleep", frz: "Frozen", par: "Paralyzed", psn: "Poisoned", tox: "Badly Poisoned", brn: "Burned" };

// --- each ball's condition: BallMultiplierCalculator's reasons, for the multiplier the port gives it ----------------------
// ctx: { inBattle, turn, level, light, moonPhase, speed, weight (hectograms), love: { wild, battler } genders or none }
export function ballCondition(ball, mult, ctx) {
    const rule = ball?.rule, id = ball?.id ?? "";
    if (rule === "master") return { met: true, reason: "Guaranteed catch" };
    if (ball?.ancient) return { met: true, reason: mult > 1 ? "" : "Ancient ball (no catch bonus)" };
    switch (rule) {
        case "quick":
            if (!ctx.inBattle) return { met: false, reason: "Only works turn 1 in battle" };
            return mult > 1 ? { met: true, reason: "First turn of battle" } : { met: false, reason: "Not first turn" };
        case "timer": return { met: mult > 1.01, reason: ctx.inBattle ? `Turn ${ctx.turn}` : "Increases each turn" };
        case "dusk": return mult > 1 ? { met: true, reason: `Dark area (L${ctx.light})` } : { met: false, reason: `Need darkness (L${ctx.light})` };
        case "dive": return mult > 1 ? { met: true, reason: "Underwater" } : { met: false, reason: "Not underwater" };
        case "moon": return { met: mult > 1, reason: `Moon phase ${ctx.moonPhase}` };
        case "net": return mult > 1 ? { met: true, reason: "Bug/Water type" } : { met: false, reason: "Not Bug/Water type" };
        case "nest": return mult > 1 ? { met: true, reason: `Target Lv${ctx.level}` } : { met: false, reason: "Target Lv30+" };
        case "fast": return mult > 1 ? { met: true, reason: `Base speed: ${ctx.speed}` } : { met: false, reason: "Base speed under 100" };
        case "heavy": return { met: mult > 1, reason: `Weight: ${((ctx.weight ?? 0) / 10).toFixed(1)}kg` };
        case "beast": return mult > 1 ? { met: true, reason: "Ultra Beast" } : { met: false, reason: mult < 1 ? "Not an Ultra Beast (0.1x)" : "Not an Ultra Beast" };
        case "dream": return mult > 1 ? { met: true, reason: "Target is asleep" } : { met: false, reason: ctx.inBattle ? "Target not asleep" : "Target is awake" };
        case "love": {
            if (!ctx.inBattle || !ctx.love) return { met: false, reason: "Need active battler" };
            const { wild, battler } = ctx.love, sign = wild === "male" ? "♂" : "♀";
            if (!wild || wild === "genderless") return { met: false, reason: "Wild is genderless" };
            if (!battler || battler === "genderless") return { met: false, reason: "Your battler is genderless" };
            if (wild === battler) return { met: false, reason: "Need opposite gender battler" };
            return mult >= 8 ? { met: true, reason: `Same species + opposite ${sign}` } : { met: true, reason: `Opposite gender ${sign}` };
        }
        case "level":
            if (!ctx.inBattle) return { met: false, reason: "Only works in battle" };
            return mult > 1.01 ? { met: true, reason: "Level advantage" } : { met: false, reason: "No level advantage" };
        case "repeat": return mult > 1 ? { met: true, reason: "Previously caught species" } : { met: false, reason: "Species not yet caught" };
        case "lure": return mult > 1 ? { met: true, reason: "Fishing encounter" } : { met: false, reason: "Not a fishing encounter" };
        case "safari": return ctx.inBattle ? { met: false, reason: "No effect in battle" } : { met: true, reason: "Out of combat bonus" };
        case "park": return mult > 1 ? { met: true, reason: "Temperate biome" } : { met: false, reason: "Need temperate biome" };
    }
    if (["cobblemon:friend_ball", "cobblemon:luxury_ball", "cobblemon:heal_ball"].includes(id)) return { met: true, reason: "Special effect on capture" };
    return { met: true, reason: "" };
}

// --- the panel's data from catch.chance's answer (null multiplier and rate: a guaranteed ball's Infinity); an unencountered
// species is the caller's to hide (hideUnencounteredInfo) -----------------------------------------------------------------
export function panelData(a) {
    const mult = a.multiplier ?? Infinity, rate = a.rate ?? Infinity, inBattle = !!a.battle;
    const ctx = { inBattle, turn: a.turn ?? 0, level: a.level, speed: a.speed, weight: a.weight, light: a.light, moonPhase: a.moonPhase, love: a.love ?? undefined };
    const { met, reason } = ballCondition({ rule: a.rule ?? undefined, ancient: !!a.ancient, id: a.ballId ?? "" }, mult, ctx);
    return { name: a.name, level: a.level, wild: !inBattle, encountered: true, percent: a.percent, guaranteed: !!a.guaranteed,
        crit: a.guaranteed ? 0 : critChance(rate, a.caught ?? 0), hpFactor: (3 - (2 * a.hp) / a.maxHp) / 3, status: a.status ?? undefined,
        ballName: a.ballName, mult, met, reason, turn: a.turn ?? 0, timed: a.rule === "timer" || a.rule === "quick" };
}

// --- the look-up out of battle: BallComparisonCalculator's, the nearest Pokemon within 8 blocks looked straight at. The
// add-on knows no species' height, so a Pokemon counts as looked at when any point up its first two blocks is in the cone
export function lookCandidates(eye, look, entities) {
    const found = [];
    for (const e of entities) {
        let best = -1, dist = Infinity;
        for (const up of [0.25, 0.6, 1, 1.5, 2]) {
            const v = { x: e.location.x - eye.x, y: e.location.y + up - eye.y, z: e.location.z - eye.z }, d = Math.hypot(v.x, v.y, v.z);
            if (!d || d > LOOK_DISTANCE) continue;
            const dot = (v.x * look.x + v.y * look.y + v.z * look.z) / d;
            if (dot > best) { best = dot; dist = d; }
        }
        if (best > LOOK_DOT) found.push({ entity: e, dist });
    }
    return found.sort((a, b) => a.dist - b.dist).map((f) => f.entity);
}

// --- the panel ------------------------------------------------------------------------------------------------------------
const BAR = 20;
export function bar(percent, guaranteed) {
    const filled = guaranteed ? BAR : Math.round((Math.min(100, Math.max(0, percent)) / 100) * BAR);
    return `${guaranteed ? "§a" : chanceColour(percent)}${"|".repeat(filled)}§8${"|".repeat(BAR - filled)}`;
}
// d: { name, level, wild, encountered, percent, guaranteed, crit, hpFactor, status, ballName, mult, met, reason, turn, timed }
export function panelLines(d) {
    const wild = d.wild ? "  §cWILD" : "";
    if (!d.encountered) return [`§8??? Lv?${wild}`, `${bar(0, false)} §8???`, "§6Not yet encountered"];
    const lines = [`§f${d.name} Lv${d.level}${wild}`];
    const pct = d.guaranteed ? "§a✓ GUARANTEED" : `${chanceColour(d.percent)}${formatPercent(d.percent, false)}%`;
    const crit = d.crit > 0 && !d.guaranteed ? `  §7✦ Crit Catch ${(d.crit * 100).toFixed(1)}%` : "";
    lines.push(`${bar(d.percent, d.guaranteed)} ${pct}${crit}`);
    lines.push(`${hpColour(d.hpFactor)}HP ${d.hpFactor.toFixed(2)}x`);
    const sm = statusMultiplier(d.status);
    if (sm > 1) lines.push(`§d${STATUS_NAMES[d.status] ?? d.status} ${sm.toFixed(1)}x`);
    const mult = d.mult === Infinity ? 255 : d.mult;
    lines.push(`${multColour(mult)}${d.met ? "●" : "○"} ${d.ballName} ${mult.toFixed(1)}x${d.timed ? ` T${d.turn}` : ""}`);
    if (d.reason) lines.push(`${d.met ? "§2" : "§8"}${d.reason}`);
    if (d.wild) lines.push("§6⚠ Out of combat: 0.5x");
    return lines;
}
// buildComparisonPanel: the top 12 by chance, each with its percentage and multiplier
export function comparisonLines(list, { wild, turn }) {
    const rows = [...list].sort((a, b) => b.percent - a.percent).slice(0, COMPARISON_SHOWN);
    const lines = [`§6§l⚔ Ball Comparison (${wild ? "Wild" : `Turn ${turn}`})§r`];
    rows.forEach((r, i) => {
        // the mod's star, silver and bronze for the first three; the rest a dark one, since Bedrock's chat draws a line
        // with no symbol in it larger than one with
        const medal = ["§6◆ ", "§f◆ ", "§c◆ "][i] ?? "§8◆ ";
        const mult = r.mult === Infinity ? 255 : r.mult;
        lines.push(`${medal}§f${r.ballName}§r  ${chanceColour(r.percent)}${formatPercent(r.percent, r.guaranteed)}%§r  ${multColour(mult)}${mult.toFixed(1)}x`);
    });
    if (wild) lines.push("§6⚠ Rates include 0.5x out-of-combat penalty");
    return lines;
}

// the panel as the title Cobblemon's resource pack's HUD reads (port.py create_catch_hud): the marker, "y", the width class
// (a to d for 100, 130, 160 and 190 pixels), the number of lines as a letter (a for 1 to i for 9: the HUD's comparisons
// read a digit as a number, which never equals the quoted one), then the lines; "n" hides it
export const HUD_MARKER = "cbm:catch", HUD_WIDTHS = [100, 130, 160, 190], HUD_LINES = 9;
// Minecraft's font: most characters 5 pixels and a pixel's gap, some narrower, a symbol from the glyph pages wider
const NARROW = { "i": 2, "!": 2, ".": 2, ",": 2, ":": 2, ";": 2, "|": 2, "'": 2, "l": 3, "`": 3, "I": 4, "t": 4, "[": 4, "]": 4, " ": 4, "(": 4, ")": 4,
    "f": 5, "k": 5, "<": 5, ">": 5, "*": 5, "@": 7, "~": 7 };
export function textWidth(line) {
    let w = 0, bold = false;
    const text = String(line);
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === "§") { const code = text[++i]; bold = code === "l" ? true : code === "r" ? false : bold; continue; }
        w += (NARROW[c] ?? (c.charCodeAt(0) > 0x7f && !/[À-ÿ]/.test(c) ? 9 : 6)) + (bold ? 1 : 0);
    }
    return w;
}
export function hudTitle(lines) {
    if (!lines?.length) return `${HUD_MARKER}n`;
    const shown = lines.slice(0, HUD_LINES), widest = Math.max(...shown.map(textWidth)) + 12;
    const cls = HUD_WIDTHS.findIndex((w) => widest <= w);
    // a HUD label reads "%" as the start of a format and drops it, so each is doubled
    return `${HUD_MARKER}y${"abcd"[cls < 0 ? HUD_WIDTHS.length - 1 : cls]}${"abcdefghi"[shown.length - 1]}${shown.join("\n").replace(/%/g, "%%")}`;
}

// the K key's toggle, per player: on unless the player has turned it off, or the world's hudEnabled off unless turned on
export const HUD_PROPERTY = "cobblemon:catch_rate_hud";
export function hudOn(stored, s = SETTINGS) { return stored === undefined ? !!s.hudEnabled : !!stored; }
export function infoLines(on, s = SETTINGS) {
    return ["§6========== Catch Rate Display Info ==========", `§7  HUD enabled: §f${on}`, `§7  Show out of combat: §f${s.showOutOfCombat}`,
        `§7  Hide unencountered info: §f${s.hideUnencounteredInfo}`, "§6============================================"];
}
