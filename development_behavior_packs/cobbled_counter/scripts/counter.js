// Counter: a modified version of Cobblemon Counter by timinc (Timothy Metcalfe), MIT
// (https://github.com/timinc-cobble/cobblemon-counter; licence in COUNTER_LICENSE.txt). Each player's records of the
// Pokemon they have captured, knocked out, resurrected, fished up, hatched and drawn with a snack, by species and form,
// and their streak of each: the one species and form they have done that to that many times in a row.
//
// - A record (CounterManager.record) adds one to the species and form's count; the streak goes on while the species and
//   form are the streak's, and starts again at one with anything else. A species form override (its
//   data/cobbled_counter/species_form_override files) counts a form as another (every Unown as the Normal one), and a
//   counter type in ignoreFormFor counts every form as one ("untracked").
// - Each record is told in chat (broadcastLocation CHAT, or ACTION_BAR) as "Knocked out a Pikachu (Count 12/Streak 5)",
//   but for the counter types in noBroadcastFor and while the streak is under minimumStreakForBroadcast.
// - What is recorded (store.js, told by main.js or by Cobblemon EX in place): a wild Pokemon fainting in a player's
//   battle (BattleFaintedHandler, a wild one in a player-versus-wild battle), a capture, a revived fossil handed over, a
//   Pokemon fished up, one drawn by a Poke Snack, and an egg hatching (pokemon.hatched, from an add-on that hatches eggs).
// - The Counter (CounterItem, crafted from a stone button, four stone and a redstone) shows its owner's streaks in its
//   lore, as the item's tooltip does in Java; used on a Pokemon it shows that species and form's counts instead (Count
//   Mode), and used in the air it goes back to the streaks (Streak Mode).
// - /cobbled_counter:cobbled_counter get, get_species, get_form (anyone), add, reduce, set (operators), as the mod's
//   /cobbled_counter commands: a player's score, of a counter type and a score type, overall, for a species or a form
//   (/cobblemon:cobbled_counter in Cobblemon EX, whose commands share the core's namespace).
// The settings are the mod's config, a world property of the changes: "/scriptevent cobbled_counter:counter_config"
// (cobblemon:counter_config in Cobblemon EX) lists them, "<setting> <value>" sets one (a list as JSON), "reset" puts them back.
import { makeSettings } from "./settings.js";
import { COUNTER_OVERRIDES, COUNTER_TEXT } from "./counter_data.js";

const config = makeSettings("Counter", "cobblemon:counter_config", {
    ignoreFormFor: [],
    noBroadcastFor: [],
    minimumStreakForBroadcast: 0,
    broadcastLocation: "CHAT",
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// CounterMod.CounterTypes and ScoreTypes, in the order they register (the tooltip's order)
export const COUNTER_TYPES = ["capture", "ko", "resurrection", "fish", "hatch", "snack"];
export const SCORE_TYPES = ["count", "streak"];
export const ITEM = "cobblemon:counter";
export const DATA = "cobblemon:counter";          // a player's records (PlayerInstancedDataStores.COUNTER), in pieces
export const MODE = "cobblemon:counter_mode";     // the species and form the player's Counter shows (CLIENT_SPECIES)
export const EMPTY = "empty";                      // Streak.EMPTY_SPECIES, no streak yet
export const TEXT = COUNTER_TEXT;

// a species' identifier as Counter keeps it: the path of Cobblemon's (cobblemon:p0025_pikachu is pikachu)
export function speciesOf(typeId) { return String(typeId ?? "").replace(/^[^:]*:/, "").replace(/^p\d+_/, ""); }
// SpeciesFormOverride.Manager.findMatch
export function overrideFor(species, form) {
    return COUNTER_OVERRIDES.find((o) => o.targetSpecies === species && o.targetForms.includes(form)) ?? null;
}
// CounterMod.breakStreakOnForm
export function breakStreakOnForm(type, settings = SETTINGS) { return !settings.ignoreFormFor.includes(type); }

const emptyStreak = () => ({ species: EMPTY, form: "normal", count: 0 });
export function emptyData() { return Object.fromEntries(COUNTER_TYPES.map((t) => [t, { count: {}, streak: emptyStreak() }])); }
// a player's saved records, with any counter type they lack (CounterManager's CODEC fills a missing one with a new Counter)
export function normalize(data) {
    const out = data && typeof data === "object" ? data : {};
    for (const t of COUNTER_TYPES) {
        const c = out[t] && typeof out[t] === "object" ? out[t] : (out[t] = {});
        if (!c.count || typeof c.count !== "object") c.count = {};
        if (!c.streak || typeof c.streak !== "object") c.streak = emptyStreak();
    }
    return out;
}

// CounterManager.record: the count and streak a Pokemon of this species and form adds to. Returns what was recorded
export function record(data, type, species0, form0, settings = SETTINGS) {
    const o = overrideFor(species0, form0);
    const species = o ? o.species : species0;
    const form = !breakStreakOnForm(type, settings) ? "untracked" : o ? o.form : form0;
    const counter = normalize(data)[type];
    const forms = (counter.count[species] ??= {});
    forms[form] = (forms[form] ?? 0) + 1;
    // Streak.wouldBreak: another species or form starts the streak again (breakStreak with the cause), else it goes on
    if (counter.streak.species !== species || counter.streak.form !== form) counter.streak = { species, form, count: 1 };
    else counter.streak.count++;
    return { type, species, form, count: forms[form], streak: counter.streak.count, streakChanged: true };
}
// CounterManager.breakStreak with no cause (Unchained's breakStreakOnSuccess): no streak at all
export function breakStreak(data, type) { normalize(data)[type].streak = emptyStreak(); }

// AbstractCounterManager.getStreakScore: the streak, or for a species (and form) the streak's count when it is theirs
export function streakScore(data, type, species = null, form = null, settings = SETTINGS) {
    const streak = normalize(data)[type].streak;
    if (species === null || species === undefined) return streak.count;
    const o = form !== null && form !== undefined ? overrideFor(species, form) : null;
    const actualSpecies = o?.species ?? species;
    if (form === null || form === undefined || !breakStreakOnForm(type, settings)) return actualSpecies === streak.species ? streak.count : 0;
    const actualForm = o?.form ?? form;
    return actualSpecies === streak.species && actualForm === streak.form ? streak.count : 0;
}
// AbstractCounterManager.getCountScore: every count, a species' (every form), or one form's
export function countScore(data, type, species = null, form = null, settings = SETTINGS) {
    const counts = normalize(data)[type].count;
    const sum = (forms) => Object.values(forms ?? {}).reduce((n, c) => n + c, 0);
    if (species === null || species === undefined) return Object.values(counts).reduce((n, forms) => n + sum(forms), 0);
    const o = form !== null && form !== undefined ? overrideFor(species, form) : null;
    const forms = counts[o?.species ?? species];
    if (!forms) return 0;
    if (form === null || form === undefined || !breakStreakOnForm(type, settings)) return sum(forms);
    return forms[o?.form ?? form] ?? 0;
}
// ScoreType.getScore by its name
export function score(data, type, scoreType, species = null, form = null, settings = SETTINGS) {
    return scoreType === "streak" ? streakScore(data, type, species, form, settings) : countScore(data, type, species, form, settings);
}
// ScoreType.setScore: CounterManager.setStreakScore puts the streak on that species and form; setCountScore that count
export function setScore(data, type, scoreType, species, form, value) {
    const counter = normalize(data)[type];
    if (scoreType === "streak") counter.streak = { species, form, count: value };
    else (counter.count[species] ??= {})[form] = value;
}
// ScoreType.adjustScore: never under 0
export function adjustScore(data, type, scoreType, species, form, by, settings = SETTINGS) {
    const now = score(data, type, scoreType, species, form, settings);
    setScore(data, type, scoreType, species, form, Math.max(0, now + by));
}

const fill = (text, args) => text.replace(/%(\d+)\$s/g, (_, n) => String(args[Number(n) - 1] ?? ""));
const formText = (form) => fill(TEXT["cobbled_counter.item.counter.tooltip.form"], [form]);

// ClientCounterManager.runActionIncremental: the line a record is told with, or null when it is not told. streak is the
// streak's count when the record changed it (a set count sends none)
export function broadcastLine(type, speciesName, form, count, streak, settings = SETTINGS) {
    if (settings.noBroadcastFor.includes(type)) return null;
    if ((streak ?? 0) < settings.minimumStreakForBroadcast) return null;
    return fill(TEXT[`cobbled_counter.broadcast.${type}`], [
        speciesName,
        form === "Normal" || form === "untracked" ? "" : formText(form),
        count,
        streak !== null && streak !== undefined ? fill(TEXT["cobbled_counter.broadcast.details.streak"], [streak]) : "",
    ]);
}

// CounterTooltipGenerator: the Counter's lines for a player's records, in Streak Mode or (a species shown) Count Mode,
// then the line that says how to switch. nameOf gives a species' name from its identifier
export function tooltipLines(data, mode, nameOf, settings = SETTINGS) {
    const counting = !!mode?.species, lines = [TEXT[`cobbled_counter.item.counter.tooltip.${counting ? "count" : "streak"}`]];
    for (const type of COUNTER_TYPES) {
        let count, species, form;
        if (!counting) {
            ({ count, species, form } = normalize(data)[type].streak);
            if (count === 0) { lines.push(TEXT[`cobbled_counter.item.counter.tooltip.${type}.no_streak`]); continue; }
        } else {
            count = countScore(data, type, mode.species, mode.form, settings);
            ({ species, form } = mode);
        }
        lines.push(fill(TEXT[`cobbled_counter.item.counter.tooltip.${type}.${counting ? "count" : "streak"}`], [count, nameOf(species), form === "Normal" ? "" : formText(form)]));
    }
    lines.push(TEXT[`cobbled_counter.item.counter.tooltip.switch_mode_info.to_${counting ? "streak" : "count"}`]);
    return lines;
}

// the /cobbled_counter commands: their feedback, or an error. args: { action, player (a name), type, scoreType,
// species, form, score }; data is that player's records
export const ACTIONS = ["get", "get_species", "get_form", "add", "reduce", "set"];
export const OPERATOR_ACTIONS = ["add", "reduce", "set"];   // PermissionLevel.ALL_COMMANDS
const part = (kind, name) => TEXT[`cobbled_counter.part.${kind}.${name}`] ?? name;
export function runCommand(data, args, nameOf, settings = SETTINGS) {
    const { action, player, type, scoreType, species, form, score: value } = args;
    if (!ACTIONS.includes(action)) return { error: `Unknown action ${action}` };
    if (!COUNTER_TYPES.includes(type)) return { error: `Unknown counter type ${type}` };
    if (!SCORE_TYPES.includes(scoreType)) return { error: `Unknown score type ${scoreType}` };
    const needsSpecies = action !== "get", needsForm = !["get", "get_species"].includes(action), needsScore = OPERATOR_ACTIONS.includes(action);
    if (needsSpecies && !species) return { error: "A species is needed" };
    if (needsForm && !form) return { error: "A form is needed" };
    if (needsScore && !(Number.isInteger(value) && value >= 0)) return { error: "A score of 0 or more is needed" };
    const ct = part("counter_type", type), st = part("score_type", scoreType);
    if (action === "get") {
        const n = score(data, type, scoreType, null, null, settings);
        return { score: n, text: fill(TEXT["cobbled_counter.command.feedback.get_score"], [player, n, ct, st]) };
    }
    if (action === "get_species") {
        const n = score(data, type, scoreType, species, null, settings);
        return { score: n, text: fill(TEXT["cobbled_counter.command.feedback.get_score.species"], [player, n, ct, st, nameOf(species)]) };
    }
    if (action === "get_form") {
        const n = score(data, type, scoreType, species, form, settings);
        return { score: n, text: fill(TEXT["cobbled_counter.command.feedback.get_score.form"], [player, n, ct, st, nameOf(species), form]) };
    }
    if (action === "set") setScore(data, type, scoreType, species, form, value);
    else adjustScore(data, type, scoreType, species, form, action === "add" ? value : -value, settings);
    const key = { set: "set_score", add: "add_score", reduce: "reduce_score" }[action];
    return { changed: true, text: fill(TEXT[`cobbled_counter.command.feedback.${key}`], [player, value, ct, st]) };
}
