// Unchained: a modified version of Cobblemon Unchained by timinc (Timothy Metcalfe), MIT
// (https://github.com/timinc-cobble/cobblemon-unchained; licence in UNCHAINED_LICENSE.txt), with the parts of Cobblemon
// Tim Core it uses (its Pokemon matcher and spawn reservations, MIT, TIM_CORE_LICENSE.txt). A player's Counter records
// (counter.js) unlock better chances of a hidden ability, perfect IVs and shininess for the Pokemon they meet.
//
// Each booster is one kind of boost in one context: a Pokemon spawning in the wild near the player (spawn; one from a
// Habitat Block too while boostActivatedHabitatSpawns is on), fished up by them (fish), drawn by a Poke Snack near them
// (snack), hatched from their egg (egg), revived from their fossil (resurrection), or caught by them (capture). A
// booster's points add up the player's scores (its points: counter type, then score type, then how many points each is
// worth, for the Pokemon's species and form), and the highest of its thresholds those points reach is the boost
// unlocked (defaultValue below them all). Then (AbstractBoosterRunner.runThrough), with a boost:
// - hidden: the boost is marbles out of marbles (5); a draw that wins gives the Pokemon a hidden ability, when its form
//   has one it lacks;
// - iv: the boost is that many of its IVs that are not 31 made 31;
// - shiny: a boost of n makes it shiny at n in Cobblemon's shiny rate (8192), when it is not shiny already.
// A booster applied breaks the streaks in its breakStreakOnSuccess, reserves the Pokemon for the player with
// lockToPlayer (nobody else's Poke Ball or attack touches it), and tells the player (notifyPlayer). A whitelist or
// blacklist of Tim Core's Pokemon matchers limits which Pokemon it works on. The defaults: for spawns, a KO streak of the
// species, 99 points each plus 1 for each KO ever, unlocks a hidden ability at 99, a capture streak of 5, 10, 20 and
// 30 gives 1 to 4 perfect IVs, and a KO streak of 100, 300 and 500 (75, 150, 300 fishing) a shiny boost of 1 to 3;
// hatches and revivals count their own streaks and counts; captures unlock nothing until set.
// The settings are the mod's config files, a world property of the changes: "/scriptevent cobblemon:unchained_config"
// lists them, "shinySpawnBooster.thresholds {\"50\":1}" sets one field of a booster, "reset" puts them back.
import { makeSettings } from "./settings.js";
import { COUNTER_TYPES, SCORE_TYPES } from "./counter.js";
import { UNCHAINED_TEXT } from "./counter_data.js";

export const SHINY_RATE = 8192;                      // Cobblemon.config.shinyRate
export const RESERVED_FOR = "cobblemon:reserved_for"; // Tim Core's reserved_for, the player's id
export const TEXT = UNCHAINED_TEXT;

// AbstractBoosterConfig's fields, then each config class's points, thresholds and streaks to break
const booster = (points, thresholds, extra = {}) => ({
    defaultValue: 0, debug: false, enabled: true, lockToPlayer: false, blacklist: [], whitelist: [], notifyPlayer: true,
    points, thresholds, breakStreakOnSuccess: [], ...extra,
});
const koHidden = () => booster({ ko: { streak: 99, count: 1 } }, { 99: 1 }, { marbles: 5 });
const captureIvs = () => booster({ capture: { streak: 1 } }, { 5: 1, 10: 2, 20: 3, 30: 4 });
// HiddenBoosterConfig, IvBoosterConfig, ShinyBoosterConfig: the contexts in Unchained's order
export const BOOSTERS = {
    hiddenSpawnBooster: ["hidden", "spawn", koHidden()],
    hiddenEggBooster: ["hidden", "egg", booster({ hatch: { count: 1 } }, { 100: 1, 200: 2, 300: 3 }, { marbles: 5 })],
    hiddenRezBooster: ["hidden", "resurrection", booster({ resurrection: { count: 1 } }, { 100: 1, 200: 2, 300: 3 }, { marbles: 5 })],
    hiddenFishBooster: ["hidden", "fish", koHidden()],
    hiddenCaptureBooster: ["hidden", "capture", booster({}, {}, { marbles: 5 })],
    hiddenSnackBooster: ["hidden", "snack", koHidden()],
    ivSpawnBooster: ["iv", "spawn", captureIvs()],
    ivEggBooster: ["iv", "egg", booster({ hatch: { streak: 1 } }, { 20: 1, 40: 2, 80: 3, 120: 4 })],
    ivRezBooster: ["iv", "resurrection", booster({ resurrection: { streak: 1 } }, { 10: 1, 20: 2, 40: 3, 60: 4 })],
    ivFishBooster: ["iv", "fish", captureIvs()],
    ivCaptureBooster: ["iv", "capture", booster({}, {})],
    ivSnackBooster: ["iv", "snack", captureIvs()],
    shinySpawnBooster: ["shiny", "spawn", booster({ ko: { streak: 1 } }, { 100: 1, 300: 2, 500: 3 })],
    shinyEggBooster: ["shiny", "egg", booster({ hatch: { streak: 1 } }, { 75: 1, 150: 2, 300: 3 })],
    shinyRezBooster: ["shiny", "resurrection", booster({ resurrection: { streak: 1 } }, { 50: 1, 100: 2, 200: 3 })],
    shinyFishBooster: ["shiny", "fish", booster({ ko: { streak: 1 } }, { 75: 1, 150: 2, 300: 3 })],
    shinyCaptureBooster: ["shiny", "capture", booster({}, {})],
    shinySnackBooster: ["shiny", "snack", booster({ ko: { streak: 1 } }, { 100: 1, 300: 2, 500: 3 })],
};
export const KINDS = ["hidden", "iv", "shiny"];   // the order the boosters run in (HiddenBooster, IvBooster, ShinyBooster)
// the boosters for a context, in that order
export function boostersFor(context) { return KINDS.map((kind) => Object.keys(BOOSTERS).find((k) => BOOSTERS[k][0] === kind && BOOSTERS[k][1] === context)); }

const config = makeSettings("Unchained", "cobblemon:unchained_config", {
    boostActivatedHabitatSpawns: true,
    ...Object.fromEntries(Object.entries(BOOSTERS).map(([k, [, , d]]) => [k, d])),
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;
// a booster's key, as its notification names it ("hidden.spawn")
export const keyOf = (name) => `${BOOSTERS[name][0]}.${BOOSTERS[name][1]}`;

// boostValidationError: never under 0, and an IV boost a whole number
export function boostError(kind, boost) {
    if (boost < 0) return `boost must be nonnegative (got ${boost})`;
    if (kind === "iv" && boost % 1 !== 0) return `IV boost must be a nonnegative whole number (got ${boost})`;
    return null;
}
// AbstractBoosterConfig.validateConfig: what is wrong with a booster's config; a booster with any of these is skipped
export function configErrors(name, cfg = SETTINGS[name]) {
    const kind = BOOSTERS[name][0], errors = [];
    for (const [counterType, scores] of Object.entries(cfg.points ?? {})) {
        if (!COUNTER_TYPES.includes(counterType)) errors.push(`points: unknown counter '${counterType}'`);
        for (const scoreType of Object.keys(scores ?? {})) if (!SCORE_TYPES.includes(scoreType)) errors.push(`points.${counterType}: unknown score '${scoreType}'`);
    }
    const d = boostError(kind, cfg.defaultValue);
    if (d) errors.push(`defaultValue: ${d}`);
    for (const [threshold, boost] of Object.entries(cfg.thresholds ?? {})) { const e = boostError(kind, boost); if (e) errors.push(`thresholds.${threshold}: ${e}`); }
    if (kind === "hidden" && !(cfg.marbles > 0)) errors.push(`marbles: must be greater than zero (got ${cfg.marbles})`);
    for (const t of cfg.breakStreakOnSuccess ?? []) if (!COUNTER_TYPES.includes(t)) errors.push(`breakStreakOnSuccess: unknown counter '${t}'`);
    return errors;
}

// getPointsFromThreshold: the points (scoreOf(counterType, scoreType) times each's worth), then the best threshold they
// reach, or defaultValue
export function unlockedBoost(cfg, scoreOf) {
    let total = 0;
    for (const [counterType, scores] of Object.entries(cfg.points ?? {})) for (const [scoreType, worth] of Object.entries(scores ?? {})) total += scoreOf(counterType, scoreType) * worth;
    const entries = Object.entries(cfg.thresholds ?? {});
    if (!entries.length) return cfg.defaultValue;
    return Math.max(...entries.map(([k, v]) => (Number(k) <= total ? v : cfg.defaultValue)));
}

// AbilityTypeChanger(HIDDEN_ABILITY).queryPossible: the abilities the Pokemon could be changed to. One with a common
// ability (or none of its form's) may take a hidden one it lacks; one that has its hidden ability already would be given
// a common one instead, as Cobblemon's changer does, which Unchained calls all the same
export function possibleAbilities(info, current) {
    const common = info?.abilities ?? [], hidden = info?.hidden ?? [];
    const target = hidden.includes(current) ? common : hidden;
    return target.filter((a) => a !== current);
}
// makePerfectIvs: that many of the IVs that are not 31, at random, made 31; the stats changed
export function perfectIvs(ivs, count, rand = Math.random) {
    const imperfect = Object.keys(ivs).filter((s) => ivs[s] !== 31);
    for (let i = imperfect.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [imperfect[i], imperfect[j]] = [imperfect[j], imperfect[i]]; }
    const chosen = imperfect.slice(0, Math.max(0, count));
    for (const s of chosen) ivs[s] = 31;
    return chosen;
}

// AbstractBoosterRunner.runThrough for one booster. pokemon: { species, form, speciesName, matches(matcher) -> bool,
// ability, info (its form's abilities), ivs, shiny, setAbility(a), setIvs(ivs), makeShiny() }; scoreOf(counterType,
// scoreType) the player's score for its species and form. Returns { applied, notify (the message, or null), breaks
// (counter types whose streak to break), reserve, log (the debug lines) }
export function runBooster(name, pokemon, scoreOf, rand = Math.random, settings = SETTINGS) {
    const [kind] = BOOSTERS[name], cfg = settings[name], log = [], key = keyOf(name);
    const out = { applied: false, notify: null, breaks: [], reserve: false, log };
    const debug = (msg) => { if (cfg.debug) log.push(msg); };
    if (!cfg.enabled) return out;
    const errors = configErrors(name, cfg);
    if (errors.length) { for (const e of errors) log.push(`Skipping booster '${key}': ${e}. Correct its config and reload.`); return out; }
    debug(`Running ${key} booster for ${pokemon.species}|${pokemon.form}`);
    // LimitedList.PokemonMatcherList.matchesList
    const inList = (list) => list.some((m) => pokemon.matches(m));
    const white = cfg.whitelist ?? [], black = cfg.blacklist ?? [];
    const listed = white.length && black.length ? inList(white) && !inList(black) : white.length ? inList(white) : black.length ? !inList(black) : true;
    if (!listed) { debug(`${pokemon.species}|${pokemon.form} is prohibited by the whitelist/blacklist.`); return out; }
    const boost = unlockedBoost(cfg, scoreOf);
    debug(`Using boost of ${boost}`);
    const bad = boostError(kind, boost);
    if (bad) { log.push(`Skipping ${key}: ${bad}`); return out; }
    if (boost === 0) { debug("No boost unlocked"); return out; }
    // roll, then test (both are run, as runThrough does)
    let passedRoll = true, passedTest = true;
    if (kind === "hidden") {
        const roll = rand() * cfg.marbles;
        passedRoll = roll < boost;
        debug(`has a boost of ${boost}, has a ${boost} out of ${cfg.marbles}, rolls a ${roll}, ${passedRoll ? "wins" : "loses"}`);
        passedTest = possibleAbilities(pokemon.info, pokemon.ability).length > 0;
        if (!passedTest) debug(`${pokemon.species}|${pokemon.form} doesn't have hidden ability.`);
    } else if (kind === "shiny") {
        const roll = rand();
        passedRoll = roll < boost / SHINY_RATE;
        debug(`Calculated shiny rate is ${SHINY_RATE}. Roll is ${roll}. Roll ${passedRoll ? "passed" : "failed"}.`);
        passedTest = !pokemon.shiny;
        if (!passedTest) debug("Pokemon's already shiny from something else.");
    }
    if (!passedTest || !passedRoll) return out;
    // boost
    if (kind === "hidden") {
        const possible = possibleAbilities(pokemon.info, pokemon.ability), picked = possible[Math.floor(rand() * possible.length)];
        pokemon.setAbility(picked);
        debug(`Gave hidden ability ${picked}`);
    } else if (kind === "iv") {
        const ivs = { ...pokemon.ivs }, made = perfectIvs(ivs, Math.trunc(boost), rand);
        debug(`Made [${made.join(", ")}] perfect.`);
        if (!made.length) { debug("No boost applied"); return out; }
        pokemon.setIvs(ivs);
    } else {
        pokemon.makeShiny();
        debug("Pokemon made shiny.");
    }
    out.applied = true;
    out.breaks = [...(cfg.breakStreakOnSuccess ?? [])];
    out.reserve = !!cfg.lockToPlayer;
    // Unchained.TranslationComponents.notify: the form's name, then the species'
    if (cfg.notifyPlayer) out.notify = (TEXT[`unchained.notification.${key}`] ?? key).replace("%1$s", pokemon.form).replace("%2$s", pokemon.speciesName);
    return out;
}

// Tim Core's PokemonMatcher, for a booster's whitelist and blacklist: words of key=value (a list comma separated), each a
// condition, all of which must hold; the words no key claims are Cobblemon's Pokemon properties (the species, shiny,
// level=, form=, gender=, nature=, ability=, ...). view: { level, ivs, friendship, labels, types, primaryType,
// secondaryType, eggGroups, ability, bucket (the one it spawned from, AttachBucket), form, aspects, moves, matchesProps(words) }
const RANGES = [
    [["max_ivs", "max_ivs_min"], ["max_ivs_max"], (v) => Object.values(v.ivs ?? {}).filter((n) => n === 31).length],
    [["level_min", "lvl_min"], ["level_max", "lvl_max"], (v) => v.level],
    [["total_ivs_min"], ["total_ivs_max"], (v) => Object.values(v.ivs ?? {}).reduce((a, b) => a + b, 0)],
    [["friendship_min", "happiness_min"], ["friendship_max", "happiness_max"], (v) => v.friendship],
];
const SETS = [
    [["labels"], ["not_labels"], ["any_label"], false, (v) => v.labels],
    [["types", "elemental_types"], ["not_types"], ["any_type"], false, (v) => v.types],
    [["primary_types"], ["not_primary_types"], null, true, (v) => [v.primaryType]],
    [["secondary_types"], ["not_secondary_types"], null, true, (v) => (v.secondaryType ? [v.secondaryType] : [])],
    [["egg_groups"], ["not_egg_groups"], null, true, (v) => v.eggGroups],
    [["abilities"], ["not_abilities"], null, true, (v) => [v.ability]],
    [["buckets"], ["not_buckets"], null, true, (v) => (v.bucket ? [v.bucket] : [])],
    [["forms"], ["not_forms"], null, true, (v) => [v.form]],
    [["aspects"], ["not_aspects"], ["any_aspects"], false, (v) => v.aspects],
    [["active_moves"], ["not_active_moves"], ["any_active_moves"], false, (v) => v.moves],
];
const MATCHER_KEYS = new Set([...RANGES.flatMap(([a, b]) => [...a, ...b]), ...SETS.flatMap(([w, b, any]) => [...w, ...b, ...(any ?? [])])]);
export function matcherMatches(matcher, view) {
    const pairs = String(matcher).split(" ").filter(Boolean).map((w) => { const i = w.indexOf("="); return i < 0 ? [w.toLowerCase(), null] : [w.slice(0, i).toLowerCase(), w.slice(i + 1)]; });
    const get = (keys) => { const p = pairs.findLast(([k]) => keys.includes(k)); return p ? p[1] : undefined; };
    for (const [minKeys, maxKeys, getter] of RANGES) {
        const min = get(minKeys), max = get(maxKeys);
        if (!min && !max) continue;
        const n = getter(view) ?? 0, lo = min ? Number.parseInt(min, 10) : -Infinity, hi = max ? Number.parseInt(max, 10) : Infinity;
        if (!(n >= (Number.isNaN(lo) ? -1 : lo) && n <= (Number.isNaN(hi) ? -1 : hi))) return false;
    }
    for (const [whiteKeys, blackKeys, anyKeys, anyBackup, getter] of SETS) {
        const white = get(whiteKeys), black = get(blackKeys);
        if (!white && !black) continue;
        const have = new Set((getter(view) ?? []).map(String)), w = white ? white.split(",") : [], b = black ? black.split(",") : [];
        const anyWord = anyKeys ? pairs.findLast(([k]) => anyKeys.includes(k)) : undefined;
        const any = anyWord ? anyWord[1] === null || /^(true|yes)$/i.test(anyWord[1]) : anyBackup;
        const passedWhite = !w.length || (any ? w.some((x) => have.has(x)) : w.every((x) => have.has(x)));
        if (!passedWhite || b.some((x) => have.has(x))) return false;
    }
    const rest = pairs.filter(([k]) => !MATCHER_KEYS.has(k)).map(([k, v]) => (v === null ? k : `${k}=${v}`));
    return !rest.length || view.matchesProps(rest);
}
