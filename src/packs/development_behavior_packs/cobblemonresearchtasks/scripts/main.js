// Research Tasks for Cobblemon for Bedrock (MIT, see RESEARCH_TASKS_LICENSE.txt): tasks for every species, a reward for
// finishing one and ten milestones for the share of all of them finished, kept in the Research Book (research_tasks.js
// counts and claims; research_tasks_data.js is the mod's default master_config.json). Cobblemon runs in another pack, or
// in the same one in Cobblemon EX, and this pack hears it through the cobblemon-api (api/REFERENCE.md):
// - pokemon.captured, pokemon.evolved, pokemon.leveled_up, pokemon.fainted (knockedOutBy) and pokemon.spawned (fished,
//   with the bait) are MasteryManager's POKEMON_CAPTURED, EVOLUTION_COMPLETE, LEVEL_UP_EVENT, BATTLE_FAINTED and
//   BOBBER_SPAWN_POKEMON_POST;
// - party.get's friendship is scanned every half second (scanAndUpdateFriendship), and the Pokemon a player rides every
//   second (scanAndUpdateRiding);
// - species.list names the species in the book, with their dex numbers and party icons.
// A player's records live in their own dynamic properties in pieces, cached while they are online; the world's changes
// to the master config (the editor's, a preset loaded) and its presets in world properties the same way.
import { world, system, ItemStack, EntityComponentTypes, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData, FormCancelationReason } from "@minecraft/server-ui";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as research from "./research_tasks.js";
import { tr, keyed, join } from "./text.js";

export const api = createAddon({ id: "cobblemonresearchtasks", name: "Research Tasks", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblemonresearchtasks] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblemonresearchtasks] ${what}: ${e?.message ?? e}`);
const playerById = (id) => (id ? world.getPlayers().find((p) => p.id === id) : undefined);

// --- records ---------------------------------------------------------------------------------------------------------
const PIECE = 8000;
const cache = new Map();   // player id -> their records
const rides = new Map();   // player id -> the ride being measured (MasteryManager.RideTrack)
const piece = (base, i) => (i ? `${base}_${i}` : base);
export function readText(holder, base) {
    let text = "";
    try {
        text = holder.getDynamicProperty(piece(base, 0)) ?? "";
        for (let i = 1; ; i++) { const more = holder.getDynamicProperty(piece(base, i)); if (typeof more !== "string") break; text += more; }
    } catch (e) { }
    return text;
}
export function writeText(holder, base, value) {
    const text = JSON.stringify(value), pieces = [];
    for (let at = 0; at < text.length;) {
        let end = Math.min(text.length, at + PIECE);
        if (end < text.length) { const c = text.charCodeAt(end - 1); if (c >= 0xd800 && c <= 0xdbff) end--; }
        pieces.push(text.slice(at, end)); at = end;
    }
    if (!pieces.length) pieces.push("");
    pieces.forEach((p, i) => holder.setDynamicProperty(piece(base, i), p));
    for (let i = pieces.length; holder.getDynamicProperty(piece(base, i)) !== undefined; i++) holder.setDynamicProperty(piece(base, i), undefined);
}
export function dataOf(player) {
    let data = cache.get(player.id);
    if (data) return data;
    try { data = research.normalize(JSON.parse(readText(player, research.DATA) || "{}")); } catch (e) { data = research.emptyData(); }
    cache.set(player.id, data);
    return data;
}
function save(player) { try { writeText(player, research.DATA, dataOf(player)); } catch (e) { warn("save")(e); } }
world.afterEvents.playerLeave.subscribe(({ playerId }) => { cache.delete(playerId); rides.delete(playerId); });
let masterLoaded = false;
function master() {
    if (masterLoaded) return;
    masterLoaded = true;
    try { research.setChanges(JSON.parse(readText(world, research.CONFIG) || "{}")); } catch (e) { research.setChanges(research.emptyChanges()); }
}
function saveMaster() { writeText(world, research.CONFIG, research.getChanges()); }
// the presets: the mod's default_preset (its default master config, no changes) unless one was saved over it
function presets() {
    let saved = {};
    try { saved = JSON.parse(readText(world, research.PRESETS) || "{}"); } catch (e) { }
    return { [research.DEFAULT_PRESET]: research.emptyChanges(), ...saved };
}
// MasteryManager.sendActionBar: gold, over the hotbar
function tell(player, message) { try { player.onScreenDisplay.setActionBar(join("§6", message)); } catch (e) { } }
// a handler run on a player's records: saved when it changed them, each task it finished told
export function onRecords(player, run) {
    if (!player?.isValid) return;
    try {
        master();
        const out = run(dataOf(player));
        if (out?.changed) save(player);
        for (const label of out?.done ?? []) tell(player, tr("cbm.research.completed", "Completed: %1$s", label));
    } catch (e) { warn("records")(e); }
}

// --- what counts -----------------------------------------------------------------------------------------------------
export const captured = ({ player, species }) => onRecords(playerById(player), (d) => research.onCapture(d, species));
export const evolved = ({ owner, to }) => onRecords(playerById(owner), (d) => research.onEvolve(d, to));
export const leveledUp = ({ owner, species, from, to }) => onRecords(playerById(owner), (d) => research.onLevelUp(d, species, to - from));
// BATTLE_FAINTED: the knock-out counts for the species of the Pokemon that dealt it, a player's, with the species and
// types of the one knocked out
export function fainted({ species, types, knockedOutBy: by }) {
    if (by?.owner) onRecords(playerById(by.owner), (d) => research.onDefeat(d, by.species, species, types ?? []));
}
// BOBBER_SPAWN_POKEMON_POST, with the rod's bait (none is cobblemon:empty_bait)
export function spawned({ cause, player, species, bait }) {
    if (cause === "fished") onRecords(playerById(player), (d) => research.onFish(d, species, bait ?? "cobblemon:empty_bait"));
}
api.on("pokemon.captured", captured).on("pokemon.evolved", evolved).on("pokemon.leveled_up", leveledUp).on("pokemon.fainted", fainted).on("pokemon.spawned", spawned);

// the server tick's scans: a party's friendship every half second (scanAndUpdateFriendship), a ride every second
// (scanAndUpdateRiding). A party swapped for Trainer Battle's rental clones is not the player's own
const scanning = new Set();
export function scanFriendship(player) {
    if (scanning.has(player.id)) return Promise.resolve();
    scanning.add(player.id);
    return api.request("party.get", { player: player.id }).then((party) => {
        if (!party?.length || party.some((s) => s.rental)) return;
        onRecords(player, (d) => {
            const out = { changed: false, done: [] };
            for (const slot of party) {
                if (!slot?.species) continue;
                const r = research.onFriendship(d, slot.species, slot.friendship ?? 0);
                out.changed ||= r.changed; out.done.push(...r.done);
            }
            return out;
        });
    }).catch(() => { }).finally(() => scanning.delete(player.id));
}
system.runInterval(() => {
    if (!api.connected) return;
    for (const player of world.getPlayers()) scanFriendship(player);
}, research.FRIENDSHIP_TICKS);
const isPokemon = (e) => { try { return e.matches({ families: ["pokemon"] }); } catch (err) { return false; } };
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        let ride;
        try { ride = player.getComponent(EntityComponentTypes.Riding)?.entityRidingOn; } catch (e) { }
        if (!ride?.isValid || !isPokemon(ride)) { rides.delete(player.id); continue; }
        const { track, blocks } = research.rideStep(rides.get(player.id), player.location);
        rides.set(player.id, track);
        if (blocks > 0) onRecords(player, (d) => research.onRide(d, ride.typeId, blocks));
    }
}, research.RIDE_TICKS);

// giveRewards: each stack into the inventory, what does not fit dropped at the player's feet; an item that does not
// exist is skipped
export function give(player, items) {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    for (const { id, count } of items ?? []) {
        let left = Math.max(1, count ?? 1);
        while (left > 0) {
            let stack;
            try { stack = new ItemStack(id, 1); } catch (e) { break; }
            stack.amount = Math.min(left, stack.maxAmount); left -= stack.amount;
            let rest = stack;
            try { rest = inv ? inv.addItem(stack) : stack; } catch (e) { }
            if (rest) try { player.dimension.spawnItem(rest, player.location); } catch (e) { }
        }
    }
}
// ensureResearchBookGranted: the book, once, on joining
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) return;
    system.runTimeout(() => {
        if (!player.isValid) return;
        const data = dataOf(player);
        if (data.b) return;
        give(player, [{ id: research.BOOK, count: 1 }]);
        data.b = true; save(player);
    }, 60);
});

// --- the Research Book (MasteryScreen) -------------------------------------------------------------------------------
// the tasks done of all of them and the milestones, the species by dex number with a search, and each species' page with
// its tasks and reward
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    if (itemStack?.typeId === research.BOOK && player?.isValid) open(player);
});
const LAST = "cobblemonresearchtasks:last";   // ClientPrefs' lastSpecies
const PAGE = 40;
let species = new Map();   // key -> { typeId, name, dex, icon }, from species.list
let speciesAsked;
export function loadSpecies() {
    speciesAsked ??= api.request("species.list").then((list) => {
        species = new Map((list ?? []).map((s) => [research.keyOf(s.species), { typeId: s.species, name: s.name, dex: s.dex, icon: s.icon }]));
    }).catch((e) => { speciesAsked = undefined; warn("species.list")(e); });
    return speciesAsked;
}
api.onReady(() => { loadSpecies(); });
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) { speciesAsked = undefined; loadSpecies(); } });
let entryList;
// every species with tasks, sorted by dex number: { key, dex, name, typeId, icon }
export function entries() {
    master();
    const list = research.allSpecies().map((key) => {
        const s = species.get(key);
        const name = s?.name ?? research.pathOf(key).split(/[\s_-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
        return { key, dex: research.dexOf(key) || s?.dex || 0, name, typeId: s?.typeId, icon: s?.icon };
    });
    if (!entryList || entryList.length !== list.length || entryList.named !== species.size) { entryList = list.sort((a, b) => a.dex - b.dex); entryList.named = species.size; }
    return entryList;
}
const canEdit = (player) => { try { return player.playerPermissionLevel >= 2 && player.getGameMode() === "Creative"; } catch (e) { return false; } };
// an item's name as Cobblemon's item.name gives it: its id's words, each with a capital
export const itemName = (id) => id.slice(id.indexOf(":") + 1).split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const stacks = (items) => (items ?? []).map((s) => `${s.count} ${itemName(s.id)}`).join(", ");
// an item stack list in the player's language: each item by its own name key
const stackText = (items) => join(...(items ?? []).flatMap((s, i) => [...(i ? [", "] : []), `${s.count} `, keyed(`item.${s.id}.name`, itemName(s.id))]));
const TITLE = () => keyed("cbm.research.title", "Research Tasks");
const BACK = () => keyed("gui.back", "Back");
// a species by its entity's key, else its name as the list has it
const nameText = (e) => (e?.typeId ? keyed(`entity.${e.typeId}.name`, e.name) : e?.name ?? "");
function header(data) {
    const o = research.overall(data), bars = Math.round(o.pct / 5);
    return join(tr("cbm.research.tasks_done", "%1$s§7 / %2$s §7tasks", o.done, o.total), ` (§a${o.pct.toFixed(1)}§7%%)§r\n§a${"|".repeat(bars)}§8${"|".repeat(20 - bars)}§r`);
}
// a form, shown again a second later while the player is busy in another screen
function show(player, form, then, busy = 0) {
    form.show(player).then((r) => {
        if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy && busy < 10) {
            system.runTimeout(() => { if (player.isValid) show(player, form, then, busy + 1); }, 20);
            return;
        }
        then(r);
    }).catch(warn("research book"));
}
export function open(player) {
    loadSpecies().then(() => { if (player.isValid) openNow(player); });
}
function openNow(player) {
    const data = dataOf(player), last = entries().find((e) => e.key === player.getDynamicProperty(LAST));
    const form = new ActionFormData().title(TITLE()).body(header(data));
    const go = [];
    form.button(keyed("cbm.research.milestones", "Milestone Rewards"), research.ICON_GIFT); go.push(() => milestones(player));
    form.button(keyed("cbm.research.pokemon", "Pokémon")); go.push(() => list(player, 0, ""));
    form.button(keyed("cbm.research.search_pokemon", "Search Pokémon...")); go.push(() => search(player));
    if (last) { form.button(join(nameText(last), ` #${last.dex}`), last.icon); go.push(() => speciesPage(player, last.key)); }
    show(player, form, (r) => { if (!r.canceled) go[r.selection]?.(); });
}
// the ten milestones: claimed (a check), ready to claim (a gift) or out of reach yet; one pressed is claimed
// (ClaimGlobalRewardPayload), one out of reach shows what it gives
function milestones(player, note = "") {
    const data = dataOf(player), pct = research.overall(data).pct;
    const form = new ActionFormData().title(TITLE()).body(note ? join(header(data), "\n\n", note) : header(data));
    research.TIER_REQUIRED.forEach((need, i) => {
        const claimed = data.g.includes(i + 1), unlocked = pct >= need - 0.1;
        // plain text: the icon tells claimed from claimable, and a colour code goes unreadable on the hover's green
        form.button(join(`${need}%%`, claimed ? keyed("cbm.research.claimed_tag", " (claimed)") : "", "\n", stackText(research.tierRewards(i + 1))), claimed ? research.ICON_DONE : unlocked ? research.ICON_GIFT : undefined);
    });
    form.button(BACK());
    show(player, form, (r) => {
        if (r.canceled) return;
        if (r.selection === 10) { openNow(player); return; }
        const tier = r.selection + 1;
        if (data.g.includes(tier)) { milestones(player); return; }
        if (pct < research.TIER_REQUIRED[tier - 1] - 0.1) { milestones(player, join(`§7${research.TIER_REQUIRED[tier - 1]}%%: §f`, stackText(research.tierRewards(tier)))); return; }
        master();
        const { message, items } = research.claimTier(data, tier);
        if (items.length) { give(player, items); save(player); }
        if (message) tell(player, message);
        milestones(player);
    });
}
function search(player) {
    new ModalFormData().title(TITLE()).textField(keyed("cbm.research.search", "Search"), keyed("cbm.research.search_pokemon", "Search Pokémon...")).show(player).then((r) => {
        if (!r.canceled) list(player, 0, String(r.formValues?.[0] ?? "").replace(/[%§]/g, "").trim());
    }).catch(() => { });
}
// the species, forty to a page: a name or dex number searched for narrows them (onSearch)
function list(player, page, query) {
    const data = dataOf(player), q = query.toLowerCase();
    const shown = q ? entries().filter((e) => e.name.toLowerCase().includes(q) || String(e.dex).includes(q)) : entries();
    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    page = Math.min(Math.max(0, page), pages - 1);
    const form = new ActionFormData().title(TITLE()).body(join(q ? `§7"${query}": ` : "", "§7", tr("cbm.research.list_page", "%1$s Pokémon, page %2$s of %3$s", shown.length, page + 1, pages)));
    const go = [];
    if (page > 0) { form.button(keyed("cbm.research.previous_page", "Previous page")); go.push(() => list(player, page - 1, query)); }
    for (const e of shown.slice(page * PAGE, page * PAGE + PAGE)) {
        const done = research.isSpeciesComplete(data, e.key), claimed = data.r.includes(e.key);
        form.button(join(nameText(e), ` #${e.dex}`, done ? (claimed ? keyed("cbm.research.claimed_tag", " (claimed)") : keyed("cbm.research.ready_tag", " (reward ready)")) : ""), e.icon);
        go.push(() => speciesPage(player, e.key, () => list(player, page, query)));
    }
    if (page < pages - 1) { form.button(keyed("cbm.research.next_page", "Next page")); go.push(() => list(player, page + 1, query)); }
    form.button(BACK()); go.push(() => openNow(player));
    show(player, form, (r) => { if (!r.canceled) go[r.selection]?.(); });
}
// a species' page (drawPokemonDetailsFixed): its tasks, done ones in green and the rest with their progress, and its reward
// once every task is done; an operator in creative edits its tasks from here
function speciesPage(player, key, back = () => openNow(player)) {
    master();
    const data = dataOf(player), e = entries().find((x) => x.key === key) ?? { key, dex: research.dexOf(key), name: research.pathOf(key) };
    player.setDynamicProperty(LAST, key);
    const tasks = research.tasksOf(key) ?? [], complete = research.isSpeciesComplete(data, key), claimed = data.r.includes(key);
    const lines = [join("§6§l", nameText(e), ` §r§7#${e.dex}`)];
    if (complete && claimed) lines.push(join("§2", keyed("cbm.research.completed_claimed", "Completed & Claimed")));
    lines.push("", join("§l§7", keyed("cbm.research.tasks", "Tasks"), "§r"));
    if (!tasks.length) lines.push(join("§8", keyed("cbm.research.no_tasks", "No tasks defined")));
    for (const t of tasks) {
        const done = research.isDone(data, key, t), target = research.targetOf(t), cur = research.progress(data, key, t);
        const label = research.bookText(nameText(e), t), text = typeof label === "string" ? label.replaceAll("%", "%%") : label;
        lines.push(done ? join("§a", text) : join("§f", text, target > 1 ? ` §7${Math.min(cur, target)}/${target}` : ""));
    }
    const rewards = research.speciesRewards(key);
    if (rewards.length) lines.push("", join("§7", tr("cbm.research.reward", "Reward: %1$s", join("§f", stackText(rewards)))));
    const form = new ActionFormData().title(TITLE()).body(join(...lines.flatMap((l, i) => (i ? ["\n", l] : [l]))));
    const go = [];
    if (complete && !claimed) {
        form.button(keyed("cbm.research.claim", "Complete - Claim Reward!"), research.ICON_GIFT);
        go.push(() => {
            const { message, items } = research.claimSpecies(data, key);
            if (items.length) { give(player, items); save(player); }
            if (message) tell(player, message);
            speciesPage(player, key, back);
        });
    }
    if (canEdit(player)) { form.button("Edit Tasks"); go.push(() => editor(player, key, tasks.map((t) => ({ ...t })), back)); }
    form.button(BACK()); go.push(back);
    show(player, form, (r) => { if (!r.canceled) go[r.selection]?.(); });
}

// The task editor (TaskEditorScreen), for an operator in creative: the species' tasks as cards, each deleted from its
// own card; a task added (TaskCreationDialog), saved (SaveTasksPayload), and the whole set saved or loaded as a preset
function editor(player, key, work, back) {
    if (!canEdit(player)) return;
    const e = entries().find((x) => x.key === key) ?? { name: research.pathOf(key) };
    const form = new ActionFormData().title(`Task Editor: ${e.name}`)
        .body(`§7${work.length} task${work.length !== 1 ? "s" : ""} configured${work.length ? "" : "\n§8No tasks yet. Click '+ Add New Task' to get started!"}`.replaceAll("%", "%%"));
    const go = [];
    work.forEach((t, i) => {
        const title = t.title ? t.title : t.type;
        form.button(`#${i + 1} ${title.length > 45 ? `${title.slice(0, 42)}...` : title}\n${research.taskDetails(t)}`.replaceAll("%", "%%"));
        go.push(() => {
            new ActionFormData().title(`Task Editor: ${e.name}`).body(`#${i + 1} ${title}\n${research.taskDetails(t)}`.replaceAll("%", "%%"))
                .button("Delete").button("Back").show(player).then((r) => {
                    if (!r.canceled && r.selection === 0) work.splice(i, 1);
                    editor(player, key, work, back);
                }).catch(() => { });
        });
    });
    form.button("+ Add New Task"); go.push(() => newTask(player, key, work, back));
    form.button("Save"); go.push(() => {
        master();
        research.saveTasks(key, work); saveMaster();
        player.sendMessage(`§aTasks saved for cobblemon:${key}`);
        speciesPage(player, key, back);
    });
    form.button("Save Preset"); go.push(() => savePreset(player, key, work, back));
    form.button("Load Preset"); go.push(() => loadPreset(player, key, work, back));
    form.button("Cancel"); go.push(() => speciesPage(player, key, back));
    show(player, form, (r) => { if (!r.canceled) go[r.selection]?.(); });
}
// TaskCreationDialog: the kind first (each with its tooltip), then the fields that kind asks for
function newTask(player, key, work, back) {
    const e = entries().find((x) => x.key === key) ?? { name: research.pathOf(key) };
    const kinds = research.TYPES;
    const pick = new ActionFormData().title("Create New Task").body(`§7for §f${e.name}\n§7Select Task Type:`);
    for (const type of kinds) pick.button(`${type}\n${research.TYPE_HELP[type]}`);
    pick.button("Cancel");
    show(player, pick, (r) => {
        if (r.canceled || r.selection >= kinds.length) { editor(player, key, work, back); return; }
        const type = kinds[r.selection], fields = ["title"];
        const form = new ModalFormData().title("Create New Task").textField("Display Title", "e.g. Master Catcher");
        if (research.needsAmount(type)) { form.textField("Amount", "e.g. 5"); fields.push("amount"); }
        if (research.needsTargetSpecies(type)) { form.textField("Target Species", "e.g. pikachu"); fields.push("targetSpecies"); }
        if (research.needsTargetType(type)) { form.textField("Target Type", "e.g. electric"); fields.push("targetType"); }
        if (research.needsFriendship(type)) { form.textField("Min Friendship", "0-255"); fields.push("friendship"); }
        if (research.needsMove(type)) { form.textField("Required Move", "e.g. tackle"); fields.push("move"); }
        form.submitButton("Create Task");
        form.show(player).then((res) => {
            if (!res.canceled) {
                const values = Object.fromEntries(fields.map((f, i) => [f, res.formValues?.[i] ?? ""]));
                work.push(research.newTask(type, values, uuid()));
            }
            editor(player, key, work, back);
        }).catch(() => { });
    });
}
function uuid() {
    const hex = () => Math.floor(Math.random() * 16).toString(16);
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => (c === "x" ? hex() : (8 + Math.floor(Math.random() * 4)).toString(16)));
}
// PresetNameDialog and SavePresetPayload: the master config as saved, under a name of letters, digits, _ and -
function savePreset(player, key, work, back) {
    new ModalFormData().title("Save Preset").textField("Enter Preset Name:", "Preset Name").submitButton("Save").show(player).then((r) => {
        if (!r.canceled) {
            const name = research.presetName(r.formValues?.[0]);
            if (name) {
                master();
                const saved = JSON.parse(readText(world, research.PRESETS) || "{}");
                saved[name] = research.getChanges();
                writeText(world, research.PRESETS, saved);
                player.sendMessage(`§aPreset saved: ${name}`);
            }
        }
        editor(player, key, work, back);
    }).catch(() => { });
}
// ConfirmationDialog, then PresetLoadDialog and LoadPresetPayload: the preset becomes the master config
function loadPreset(player, key, work, back) {
    new MessageFormData().title("Load Preset?").body("All unsaved changes will be lost.").button1("Confirm").button2("Cancel").show(player).then((c) => {
        if (c.canceled || c.selection !== 0) { editor(player, key, work, back); return; }
        const all = presets(), names = Object.keys(all).sort();
        const form = new ActionFormData().title("Load Preset").body("§7Select a Preset to Load:");
        for (const name of names) form.button(name);
        form.button("Cancel");
        show(player, form, (r) => {
            if (r.canceled || r.selection >= names.length) { editor(player, key, work, back); return; }
            const name = names[r.selection];
            research.setChanges(all[name]); masterLoaded = true; saveMaster(); entryList = undefined;
            player.sendMessage(`§aPreset loaded: ${name}`);
            editor(player, key, (research.tasksOf(key) ?? []).map((t) => ({ ...t })), back);
        });
    }).catch(() => { });
}

// --- the command -----------------------------------------------------------------------------------------------------
// /<namespace>:cobblemonresearchtasks <player> reset tasks|rewards, <player> complete all|<species> (ResearchTasksCommand,
// permission level 2)
export function command(targets, action, what) {
    const w = String(what ?? "").toLowerCase().trim();
    if (action === "reset" && w !== "tasks" && w !== "rewards") return { error: "Reset tasks or rewards" };
    master();
    let changed = 0;
    for (const target of targets) {
        const data = dataOf(target);
        if (action === "reset") (w === "tasks" ? research.resetTasks : research.resetRewards)(data);
        else changed += w === "all" ? research.completeAll(data) : research.completeSpecies(data, w);
        system.run(() => save(target));   // persistNow
    }
    if (action === "reset") return { message: `Reset ${w} for ${targets.length} player(s)` };
    return { message: `Completed tasks (${changed} updates) for ${targets.length} player(s)` };
}
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    const P = CustomCommandParamType;
    try {
        registry.registerEnum(`${ns}:researchaction`, ["reset", "complete"]);
        registry.registerCommand({ name: `${ns}:cobblemonresearchtasks`, description: "Research Tasks: resets a player's tasks or rewards, or completes all their tasks or one species'",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: P.PlayerSelector, name: "player" }, { type: P.Enum, name: `${ns}:researchaction` }, { type: P.String, name: "what" }] },
        (origin, players, action, what) => {
            const out = command((players ?? []).filter((p) => p?.isValid), action, what);
            return out.error ? { status: CustomCommandStatus.Failure, message: out.error } : { status: CustomCommandStatus.Success, message: out.message };
        });
    } catch (e) { warn("commands")(e); }
});
