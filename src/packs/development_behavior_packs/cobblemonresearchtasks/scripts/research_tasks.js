// Research Tasks: a modified version of Cobblemon Research Tasks 2.0 by JorgaoMC (https://modrinth.com/mod/zoP5qy7S,
// MIT as Modrinth lists it; licence in RESEARCH_TASKS_LICENSE.txt). Tasks for every species, as Pokemon Legends: Arceus
// has them, with a reward for finishing a species and ten more for the share of all of them finished.
//
// - Each species has its tasks (the default master_config.json, research_tasks_data.js): capture it, evolve into it,
//   knock out Pokemon with it (any, a species, a type), reach a friendship, level it up, fish it up and ride it so far.
// - What counts (MasteryManager's handlers; main.js hears Cobblemon's events through the cobblemon-api): a Pokemon
//   knocked out in battle counts for the species of the player's Pokemon that dealt the blow (BATTLE_FAINTED's context origin); a capture, an evolution (for the
//   species it became), each level gained, a Pokemon fished up (with the bait on the rod, any bait matching "any"), every
//   block ridden on a Pokemon (counted every second, sideways only) and a party member's friendship (looked at every
//   half second; the task keeps the highest it has seen).
// - Finishing a task tells the player "Completed: <task>" over the hotbar, in gold.
// - The Research Book (given once on joining, and crafted from three paper and a Blue Apricorn) shows the tasks done of
//   all of them, the ten milestones at every tenth of them (each claimed once, for its tier's rewards), and each
//   species' tasks, with its reward once every one is done.
// - An operator in creative edits a species' tasks from its page (TaskEditorScreen): delete one, add one of the nine
//   kinds, save; and saves or loads the whole set as a preset ("default_preset" is the mod's own set).
// - /cobblemonresearchtasks:cobblemonresearchtasks <player> reset tasks|rewards and complete all|<species> (operators), as the mod's
//   command.
//
// Where it is not the mod's, on purpose:
// - The mod's keys for 37 species are written with spaces ("cobblemon:mr mime"), which no Cobblemon identifier matches
//   ("cobblemon:mrmime"), so those species never counted anything and the book showed them without tasks. A species
//   here is its key with anything but letters and digits left out, which matches both.
// - The book showed a friendship task without an amount as done at any friendship, and could offer a species' reward the
//   server then refused; here the book shows what the server counts.
// - The mod's presets are files shared by every world; here they are the world's.
import { RT_TYPES, RT_IDS, RT_TITLES, RT_ITEMS, RT_TASKS, RT_SPECIES_REWARDS, RT_TIERS } from "./research_tasks_data.js";
import { tr, keyed, join } from "./text.js";

export const BOOK = "cobblemonresearchtasks:research_book";
export const DATA = "cobblemonresearchtasks:data";              // a player's records (PlayerMasteryData), in pieces
export const CONFIG = "cobblemonresearchtasks:master";          // the world's changes to the master config, in pieces
export const PRESETS = "cobblemonresearchtasks:presets";        // the world's presets, in pieces
export const DEFAULT_PRESET = "default_preset";
export const TYPES = RT_TYPES;
export const TIER_REQUIRED = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];   // claimGlobalTier's percentages
export const FRIENDSHIP_TICKS = 10, RIDE_TICKS = 20;                       // the server tick's scans
export const ICON_DONE = "textures/gui/research_tasks/checkmark", ICON_GIFT = "textures/gui/research_tasks/gift";

// TaskCreationDialog's tooltip for each kind of task
export const TYPE_HELP = {
    CAPTURE_THIS: "Capture this Pokémon species", EVOLVE_THIS: "Evolve this Pokémon", DEFEAT_ANY_COUNT: "Defeat any Pokémon using this species",
    DEFEAT_SPECIES: "Defeat a specific species using this one", DEFEAT_TYPE_COUNT: "Defeat Pokémon of a certain type",
    FRIENDSHIP_AT_LEAST: "Reach a friendship threshold", FISH_THIS: "Fish up this Pokémon", LEVEL_UP_COUNT: "Level up this Pokémon",
    RIDE_DISTANCE_BLOCKS: "Ride this Pokémon for distance",
};
// which fields the dialog asks for, by kind (needsAmount, needsTargetSpecies, needsTargetType, needsFriendship, needsMove)
export const needsAmount = (type) => type !== "EVOLVE_THIS" && type !== "FRIENDSHIP_AT_LEAST";
export const needsTargetSpecies = (type) => type === "DEFEAT_SPECIES";
export const needsTargetType = (type) => type === "DEFEAT_TYPE_COUNT";
export const needsFriendship = (type) => type === "FRIENDSHIP_AT_LEAST";
export const needsMove = (type) => type === "DEFEAT_ANY_COUNT" || type === "DEFEAT_SPECIES" || type === "DEFEAT_TYPE_COUNT";

// --- species -------------------------------------------------------------------------------------------------------------
// a species' key: its identifier's path with the namespace, the dex number of a Bedrock identifier and anything but
// letters and digits left out ("cobblemon:p0122_mrmime", "cobblemon:mr mime" and "Mr. Mime" are all mrmime)
export function keyOf(raw) {
    return String(raw ?? "").toLowerCase().trim().replace(/^[^:]*:/, "").replace(/^p\d+_/, "").replace(/[^a-z0-9]/g, "");
}
// the species as the mod's titles write it: its key's words with a capital each (prettifySpecies)
export function titleName(path) { return String(path ?? "").split(" ").map((w) => w.slice(0, 1).toUpperCase() + w.slice(1)).join(" "); }

// --- the master config: the defaults with the world's changes over them -------------------------------------------------
let changes = { tasks: {}, rewards: {}, tiers: {} };   // species -> tasks, species -> rewards, tier -> rewards
const unpacked = new Map();
export function emptyChanges() { return { tasks: {}, rewards: {}, tiers: {} }; }
export function setChanges(c) {
    changes = { tasks: { ...(c?.tasks ?? {}) }, rewards: { ...(c?.rewards ?? {}) }, tiers: { ...(c?.tiers ?? {}) } };
    unpacked.clear();
}
export function getChanges() { return changes; }

function unpack(row, path) {
    const [id, type, title, amount, target, friendship, move, bait] = row;
    const t = { id: RT_IDS[id], type: RT_TYPES[type], title: title >= 0 ? RT_TITLES[title].replaceAll("@", titleName(path)) : null };
    if (amount != null) t.amount = amount;
    if (target != null) t[type === RT_TYPES.indexOf("DEFEAT_SPECIES") ? "targetSpecies" : "targetType"] = target;
    if (friendship != null) t.friendship = friendship;
    if (move != null) t.move = move;
    if (bait != null) t.baitId = bait;
    return t;
}
// a species' tasks (getSpeciesTasks), or null when it has none set
export function tasksOf(raw) {
    const key = keyOf(raw);
    if (changes.tasks[key]) return changes.tasks[key];
    if (!RT_TASKS[key]) return null;
    let list = unpacked.get(key);
    if (!list) { list = RT_TASKS[key][2].map((row) => unpack(row, RT_TASKS[key][1])); unpacked.set(key, list); }
    return list;
}
// every species with tasks set, the defaults' and the world's own (TaskDatabase.getAllTasks)
export function allSpecies() { return [...new Set([...Object.keys(RT_TASKS), ...Object.keys(changes.tasks)])]; }
export function dexOf(raw) { return RT_TASKS[keyOf(raw)]?.[0] ?? 0; }
export function pathOf(raw) { return RT_TASKS[keyOf(raw)]?.[1] ?? keyOf(raw); }
const stacks = (list) => (list ?? []).map(([item, count]) => ({ id: RT_ITEMS[item], count }));
export function speciesRewards(raw) { const key = keyOf(raw); return changes.rewards[key] ?? stacks(RT_SPECIES_REWARDS[key]); }
export function tierRewards(tier) { return changes.tiers[tier] ?? stacks(RT_TIERS[tier]); }

// --- a player's records ----------------------------------------------------------------------------------------------------
// { s: { species: { p: { task: progress }, c: [completed tasks] } }, g: [global tiers claimed], r: [species rewards
// claimed], b: the book given }
export function emptyData() { return { s: {}, g: [], r: [], b: false }; }
export function normalize(d) {
    const out = d && typeof d === "object" ? d : {};
    out.s ??= {}; out.g ??= []; out.r ??= []; out.b ??= false;
    return out;
}
function record(data, key) { return (data.s[key] ??= { p: {}, c: [] }); }
const progressOf = (sm, t) => sm?.p?.[t.id] ?? 0;
const completed = (sm, t) => !!sm?.c?.includes(t.id);
function complete(sm, t) { if (!sm.c.includes(t.id)) sm.c.push(t.id); }
export const amountOf = (t) => t.amount ?? 1;   // getAmountOrDefault(1)
// what a task needs: the friendship for a friendship task (or its amount), 1 for the others without an amount
export function targetOf(t) { return Math.max(1, t.type === "FRIENDSHIP_AT_LEAST" ? t.friendship ?? amountOf(t) : t.type === "EVOLVE_THIS" ? 1 : amountOf(t)); }

// done, as isSpeciesComplete and computeOverallCompletionPercent count it: marked completed, or progress up to its
// target; an evolution only once marked
export function isDone(data, raw, t) {
    const sm = data?.s?.[keyOf(raw)];
    if (completed(sm, t)) return true;
    if (t.type === "EVOLVE_THIS") return false;
    return progressOf(sm, t) >= targetOf(t);
}
export function progress(data, raw, t) { return progressOf(data?.s?.[keyOf(raw)], t); }
export function isSpeciesComplete(data, raw) {
    const tasks = tasksOf(raw);
    return !!tasks?.length && tasks.every((t) => isDone(data, raw, t));
}
// every task of every species, and how many are done (the snapshot's totalTasks and completedTasks)
export function overall(data) {
    let total = 0, done = 0;
    for (const key of allSpecies()) {
        const tasks = tasksOf(key) ?? [];
        total += tasks.length;
        for (const t of tasks) if (isDone(data, key, t)) done++;
    }
    return { total, done, pct: total > 0 ? (done * 100) / total : 0 };
}

// --- the labels --------------------------------------------------------------------------------------------------------
// the server's (buildTaskLabel), in "Completed: ..." and the editor
export function taskLabel(raw, t) {
    if (!t?.type) return "Task";
    if (t.title && t.title.trim()) return t.title;
    const path = pathOf(raw), s = path ? path.slice(0, 1).toUpperCase() + path.slice(1) : "this Pokémon", amt = amountOf(t);
    switch (t.type) {
        case "FRIENDSHIP_AT_LEAST": return `Reach friendship ${t.friendship ?? amt}+ with ${s}`;
        case "CAPTURE_THIS": return amt > 1 ? `Capture this Pokémon ${amt}×` : "Capture this Pokémon";
        case "EVOLVE_THIS": return "Evolve this Pokémon";
        case "DEFEAT_ANY_COUNT": return `Defeat ${amt} Pokémon using ${s}`;
        case "DEFEAT_SPECIES": return `Defeat ${t.targetSpecies ?? "target"} ${amt}× using ${s}`;
        case "DEFEAT_TYPE_COUNT": return `Defeat ${amt} ${t.targetType ?? ""}-type Pokémon using ${s}`;
        case "LEVEL_UP_COUNT": return `Level up ${s} ${amt}×`;
        case "FISH_THIS": {
            let label = `Fish up ${amt}× ${s}`;
            if (t.baitId && t.baitId.trim() && t.baitId.toLowerCase() !== "any") {
                const bait = t.baitId.replace(/^[^:]*:/, "").replaceAll("_", " ");
                label += bait.toLowerCase() === "empty bait" ? " without bait" : ` using ${bait}`;
            }
            return label;
        }
        case "RIDE_DISTANCE_BLOCKS": return `Ride ${s} for ${Math.max(1, amt)} blocks`;
        default: return "Task";
    }
}
// the book's (MasteryScreen.defaultTaskLabel), with the species' name
export function bookLabel(name, t) {
    if (t?.title != null) return t.title;
    if (!t?.type) return "Task";
    const s = name ?? "this Pokémon", amt = amountOf(t);
    switch (t.type) {
        case "DEFEAT_ANY_COUNT": return `Defeat ${amt} Pokémon using ${s}`;
        case "CAPTURE_THIS": return `Capture a ${s}${amt > 1 ? ` ${amt}×` : ""}`;
        case "EVOLVE_THIS": return `Evolve a Pokemon into ${s}`;
        case "DEFEAT_SPECIES": return `Defeat ${t.targetSpecies ?? "target"} ${amt}× using ${s}`;
        case "DEFEAT_TYPE_COUNT": return `Defeat ${amt} ${t.targetType ?? ""}-type Pokémon using ${s}`;
        case "FRIENDSHIP_AT_LEAST": return `Reach friendship ${t.friendship ?? amt}+ with ${s}`;
        case "FISH_THIS": return `Fish up this Pokémon ${amt}×`;
        case "LEVEL_UP_COUNT": return `Level up ${s} ${amt}×`;
        case "RIDE_DISTANCE_BLOCKS": return `Ride ${s} for ${Math.max(1, amt)} blocks`;
        default: return "Task";
    }
}
// the same in the player's language: the species by its key, each kind's words by the port's key (port_text.json)
export function bookText(name, t) {
    if (t?.title != null) return t.title;
    if (!t?.type) return keyed("cbm.research.task", "Task");
    const s = name ?? keyed("cbm.research.this_pokemon", "this Pokémon"), amt = amountOf(t);
    switch (t.type) {
        case "DEFEAT_ANY_COUNT": return tr("cbm.research.defeat_any", "Defeat %1$s Pokémon using %2$s", amt, s);
        case "CAPTURE_THIS": return amt > 1 ? tr("cbm.research.capture_n", "Capture a %1$s %2$s×", s, amt) : tr("cbm.research.capture", "Capture a %1$s", s);
        case "EVOLVE_THIS": return tr("cbm.research.evolve", "Evolve a Pokemon into %1$s", s);
        case "DEFEAT_SPECIES": return tr("cbm.research.defeat_species", "Defeat %1$s %2$s× using %3$s", t.targetSpecies ?? "target", amt, s);
        case "DEFEAT_TYPE_COUNT": return tr("cbm.research.defeat_type", "Defeat %1$s %2$s-type Pokémon using %3$s", amt, t.targetType ?? "", s);
        case "FRIENDSHIP_AT_LEAST": return tr("cbm.research.friendship", "Reach friendship %1$s+ with %2$s", t.friendship ?? amt, s);
        case "FISH_THIS": return tr("cbm.research.fish", "Fish up this Pokémon %1$s×", amt);
        case "LEVEL_UP_COUNT": return tr("cbm.research.level_up", "Level up %1$s %2$s×", s, amt);
        case "RIDE_DISTANCE_BLOCKS": return tr("cbm.research.ride", "Ride %1$s for %2$s blocks", s, Math.max(1, amt));
        default: return keyed("cbm.research.task", "Task");
    }
}
// an editor card's line (buildTaskDetails)
export function taskDetails(t) {
    // plain text: it is the second line of an editor button, where a colour code is unreadable on grey or on the hover's green
    const parts = [];
    if (amountOf(t) > 1) parts.push(`Amount: ${amountOf(t)}`);
    if (t.targetSpecies) parts.push(`Target: ${t.targetSpecies}`);
    if (t.targetType) parts.push(`Type: ${t.targetType}`);
    if (t.friendship > 0) parts.push(`Friendship: ${t.friendship}`);
    if (t.move) parts.push(`Move: ${t.move}`);
    return parts.length ? parts.join(" ") : "No additional parameters";
}

// --- what counts ------------------------------------------------------------------------------------------------------------
// each handler returns the labels of the tasks it finished (for "Completed: ...") and whether anything changed
function add(data, key, t, amt, out) {
    const sm = record(data, key), before = progressOf(sm, t);
    sm.p[t.id] = before + Math.max(0, amt);
    out.changed = true;
    // maybeNotifyCompleted: from under the target to it or past
    const target = targetOf(t);
    if (before < target && sm.p[t.id] >= target) out.done.push(taskLabel(key, t));
}
function each(raw, type, fn) {
    const key = keyOf(raw), tasks = tasksOf(key), out = { changed: false, done: [] };
    if (!key || !tasks) return out;
    for (const t of tasks) if (t.type === type || (Array.isArray(type) && type.includes(t.type))) fn(key, t, out);
    return out;
}
// handleDefeat: the attacker's species gains one on each knock-out task the knocked-out Pokemon meets
export function onDefeat(data, attacker, defeated, defeatedTypes = []) {
    const target = keyOf(defeated), types = defeatedTypes.map((s) => String(s).toLowerCase());
    return each(attacker, ["DEFEAT_ANY_COUNT", "DEFEAT_SPECIES", "DEFEAT_TYPE_COUNT"], (key, t, out) => {
        if (t.type === "DEFEAT_ANY_COUNT") add(data, key, t, 1, out);
        else if (t.type === "DEFEAT_SPECIES") { if (target && t.targetSpecies?.trim() && keyOf(t.targetSpecies) === target) add(data, key, t, 1, out); }
        else if (t.targetType?.trim() && types.includes(t.targetType.toLowerCase().trim())) add(data, key, t, 1, out);
    });
}
// handleCapture: one more, and marked completed once the amount is reached
export function onCapture(data, raw) {
    return each(raw, "CAPTURE_THIS", (key, t, out) => {
        add(data, key, t, 1, out);
        if (progressOf(data.s[key], t) >= targetOf(t)) complete(data.s[key], t);
    });
}
// handleEvolve: the species evolved into has its evolution tasks marked completed
export function onEvolve(data, raw) {
    return each(raw, "EVOLVE_THIS", (key, t, out) => {
        const sm = record(data, key);
        if (completed(sm, t)) return;
        complete(sm, t); out.changed = true; out.done.push(taskLabel(key, t));
    });
}
// handleLevelUp: the levels gained, at least one
export function onLevelUp(data, raw, levels) {
    return each(raw, "LEVEL_UP_COUNT", (key, t, out) => add(data, key, t, levels > 0 ? levels : 1, out));
}
// handleFishing: one more, where the task's bait is any, or the one the rod had (no bait being cobblemon:empty_bait)
export function onFish(data, raw, baitId) {
    let bait = baitId ? String(baitId).toLowerCase() : "any";
    if (!bait.includes(":") && bait !== "any" && bait !== "empty_bait") bait = `cobblemon:${bait}`;
    return each(raw, "FISH_THIS", (key, t, out) => {
        if (t.baitId?.trim() && t.baitId.toLowerCase() !== "any") {
            let need = t.baitId.toLowerCase();
            if (!need.includes(":")) need = `cobblemon:${need}`;
            if (bait !== need && bait !== "any") return;
        }
        add(data, key, t, 1, out);
    });
}
// handleRidingDistanceWithNotify: whole blocks ridden
export function onRide(data, raw, blocks) {
    if (!(blocks > 0)) return { changed: false, done: [] };
    return each(raw, "RIDE_DISTANCE_BLOCKS", (key, t, out) => add(data, key, t, blocks, out));
}
// updateFriendship: the progress rises to the friendship seen, and the task is marked completed at its threshold
export function onFriendship(data, raw, friendship) {
    return each(raw, "FRIENDSHIP_AT_LEAST", (key, t, out) => {
        const sm = record(data, key), before = progressOf(sm, t), thr = t.friendship ?? amountOf(t), was = completed(sm, t);
        if (friendship > before) { sm.p[t.id] = friendship; out.changed = true; }
        if (friendship >= thr && !was) { complete(sm, t); out.changed = true; }
        if (!was && before < thr && progressOf(sm, t) >= thr) out.done.push(taskLabel(key, t));
    });
}
// scanAndUpdateRiding's distance: a ride's whole blocks since the last look, sideways only, the rest kept for the next
export function rideStep(track, location) {
    if (!track) return { track: { x: location.x, z: location.z, rest: 0 }, blocks: 0 };
    const dist = Math.hypot(location.x - track.x, location.z - track.z);
    track.x = location.x; track.z = location.z;
    if (dist <= 1e-4) return { track, blocks: 0 };
    const total = track.rest + dist, blocks = Math.floor(total + 1e-6);
    track.rest = total - blocks;
    return { track, blocks };
}

// --- rewards -------------------------------------------------------------------------------------------------------------
// claimGlobalTier: { message, items } (no message for a tier already claimed or out of range)
export function claimTier(data, tier) {
    if (!(tier >= 1 && tier <= 10) || data.g.includes(tier)) return { message: null, items: [] };
    if (overall(data).pct + 1e-6 < TIER_REQUIRED[tier - 1]) return { message: tr("cbm.research.not_enough", "Not enough completion for tier %1$s", tier), items: [] };
    const items = tierRewards(tier);
    if (!items?.length) return { message: tr("cbm.research.no_tier_rewards", "No rewards configured for tier %1$s", tier), items: [] };
    data.g.push(tier);
    return { message: tr("cbm.research.tier_done", "Completed Tier %1$s of the Research Tasks", tier), items };
}
// claimSpeciesReward
export function claimSpecies(data, raw) {
    const key = keyOf(raw);
    if (!key || data.r.includes(key)) return { message: null, items: [] };
    if (!isSpeciesComplete(data, key)) return { message: keyed("cbm.research.complete_first", "Complete all tasks first"), items: [] };
    const items = speciesRewards(key);
    if (!items?.length) return { message: keyed("cbm.research.no_species_rewards", "No rewards configured for this Pokémon"), items: [] };
    data.r.push(key);
    return { message: keyed("cbm.research.claimed", "Claimed species reward"), items };
}

// --- the command ------------------------------------------------------------------------------------------------------------
export function resetTasks(data) { for (const sm of Object.values(data.s)) { sm.p = {}; sm.c = []; } }
export function resetRewards(data) { data.g = []; data.r = []; }
// completeOneTask: a friendship task to its threshold, a capture or evolution to one, marked completed; the rest up to
// their amount (counted only when that changed something)
function completeOne(sm, t) {
    if (!t?.type) return 0;
    const before = progressOf(sm, t);
    if (t.type === "FRIENDSHIP_AT_LEAST" || t.type === "CAPTURE_THIS" || t.type === "EVOLVE_THIS") {
        const target = t.type === "FRIENDSHIP_AT_LEAST" ? Math.max(1, t.friendship ?? amountOf(t)) : 1;
        if (before < target) sm.p[t.id] = target;
        complete(sm, t);
        return 1;
    }
    const target = Math.max(1, amountOf(t));
    if (before < target) { sm.p[t.id] = target; return 1; }
    return 0;
}
export function completeSpecies(data, raw) {
    const key = keyOf(raw), tasks = tasksOf(key);
    if (!key || !tasks) return 0;
    const sm = record(data, key);
    return tasks.reduce((n, t) => n + completeOne(sm, t), 0);
}
export function completeAll(data) { return allSpecies().reduce((n, key) => n + completeSpecies(data, key), 0); }

// --- the editor -------------------------------------------------------------------------------------------------------------
// TaskCreationDialog.createAndSave: a new task from the dialog's fields, the amount 1 where it does not parse
export function newTask(type, fields, id) {
    const t = { id, type };
    const title = String(fields.title ?? "").trim();
    if (title) t.title = title;
    const int = (v) => { const s = String(v ?? "").trim(); return /^[+-]?\d+$/.test(s) ? Number(s) : null; };
    if (needsAmount(type)) t.amount = int(fields.amount) ?? 1;
    else if (type === "FRIENDSHIP_AT_LEAST") t.amount = int(fields.friendship) ?? 1;
    else t.amount = 1;
    const ts = String(fields.targetSpecies ?? "").trim(), tt = String(fields.targetType ?? "").trim(), mv = String(fields.move ?? "").trim();
    if (needsTargetSpecies(type) && ts) t.targetSpecies = ts;
    if (needsTargetType(type) && tt) t.targetType = tt;
    if (needsFriendship(type) && int(fields.friendship) !== null) t.friendship = int(fields.friendship);
    if (needsMove(type) && mv) t.move = mv;
    return t;
}
// SaveTasksPayload: a species' tasks as the editor left them
export function saveTasks(raw, tasks) {
    const key = keyOf(raw);
    if (!key) return null;
    changes.tasks[key] = tasks.map((t) => ({ ...t }));
    unpacked.delete(key);
    return key;
}
// a preset's name as the mod keeps it: letters, digits, _ and - only
export function presetName(name) { return String(name ?? "").replace(/[^a-zA-Z0-9_-]/g, ""); }
