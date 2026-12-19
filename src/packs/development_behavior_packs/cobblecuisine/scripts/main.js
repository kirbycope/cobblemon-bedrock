// CobbleCuisine for Cobblemon for Bedrock (MIT, Fyre520, tredevelops and EasyMochi; see COBBLECUISINE_LICENSE.txt): its
// foods, meals and their powers, the treats fed to Pokemon, the bean crop and the Mixer (cobblecuisine.js, mixer.js).
// Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack reads and changes Pokemon through the
// cobblemon-api (api/REFERENCE.md):
// - content.register: its campfire pot recipes, seasonings and seasoning filters (content.js), the seasonings its meal
//   processor uses up (POT_PROCESSORS) and its compostables;
// - rule.item_use and item.use: a treat used on a Pokemon comes here; party.get, pokemon.get, species.get and move.get
//   read the Pokemon, pokemon.edit and pokemon.experience change it;
// - rule.boosts: the catch and EXP meals' multipliers for each player;
// - pokemon.spawned: a wild spawn about a player with a meal is kept at its share of the meal's leaning, else taken back
//   with pokemon.despawn, and the meal's boosts go on with pokemon.edit;
// - rule.crops: the bean crop grows as Cobblemon's crops do;
// - battle.started and battle.ended say who is in a battle; item.name reads the pot's seasoning names back.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { createAddon } from "./cobblemon-api.js";
import * as cc from "./cobblecuisine.js";
import { CC_ITEMS, CC_COMPOST, CC_POTENCY } from "./cobblecuisine_data.js";
import { CONTENT } from "./content.js";
import * as mixer from "./mixer.js";
import { tr, keyed, join } from "./text.js";

export const api = createAddon({ id: "cobblecuisine", name: "CobbleCuisine", version: "2.0.0" });
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblecuisine] ${what}: ${e?.message ?? e}`);
const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);
const creative = (player) => { try { return player.getGameMode?.() === "Creative"; } catch (e) { return false; } };

// Nature.favouriteFlavour and dislikedFlavour read a nature's raised and lowered stats (Cobblemon's natures)
export const NATURES = { hardy: [null, null], lonely: ["atk", "def"], brave: ["atk", "spe"], adamant: ["atk", "spa"], naughty: ["atk", "spd"], bold: ["def", "atk"],
    docile: [null, null], relaxed: ["def", "spe"], impish: ["def", "spa"], lax: ["def", "spd"], timid: ["spe", "atk"], hasty: ["spe", "def"], serious: [null, null],
    jolly: ["spe", "spa"], naive: ["spe", "spd"], modest: ["spa", "atk"], mild: ["spa", "def"], quiet: ["spa", "spe"], bashful: [null, null], rash: ["spa", "spd"],
    calm: ["spd", "atk"], gentle: ["spd", "def"], sassy: ["spd", "spe"], careful: ["spd", "spa"], quirky: [null, null] };
export const SHINY_ODDS = 8192, SIZE_RANGE = [0.95, 1.05];   // Cobblemon's shiny rate and wild size range (Pokemon.scaleModifier)
const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
export const SEASONINGS = CONTENT.tables?.SEASONINGS ?? {};

// --- the species, as species.get answers them ---------------------------------------------------------------------------------
const species = new Map();
export async function speciesOf(id, form = null) {
    const key = `${id}|${form ?? ""}`;
    if (!species.has(key)) species.set(key, api.request("species.get", { species: id, ...(form ? { form } : {}) }).catch((e) => { species.delete(key); throw e; }));
    return species.get(key);
}
let forms = null;   // every species as the spawn powers read it ({ types, eggGroups, evYield }), from species.list
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) api.request("species.list").then((list) => { forms = list.map((s) => ({ types: s.types ?? [], eggGroups: s.eggGroups ?? [], evYield: s.evYield ?? {} })); }).catch(warn("species.list")); });
const inBattle = new Set();   // player ids in a battle, from battle.started and battle.ended

// --- a Pokemon as the treats change it (cobblecuisine.js's feeding view): read once, the changes gathered and sent on commit --
export async function feedingView(ref, player) {
    const p = await api.request("pokemon.get", ref), sp = await speciesOf(p.species, p.form);
    const set = {}, evs = Object.fromEntries(STATS.map((k) => [k, p.evs?.[k] ?? 0])), pp = JSON.parse(JSON.stringify(p.pp ?? {}));
    let friendship = p.friendship ?? 0, hp = p.hp ?? 0, dmax = p.dmaxLevel ?? 0, level = p.level ?? 1, levels = 0;
    const total = () => STATS.reduce((a, k) => a + evs[k], 0);
    const movesData = async (ids) => (ids.length ? (await api.request("move.get", { moves: ids })).moves : {});
    const ppLeft = () => Object.fromEntries(Object.entries(pp).map(([m, v]) => [m, v.left]));
    return {
        name: () => p.nickname || sp.name || "Pokemon",
        nature: () => p.nature, fainted: () => !!p.fainted,
        isFull: () => (p.fullness ?? 0) >= (p.maxFullness ?? 0), feed: (n) => { set.feed = n; },
        friendship: () => friendship,
        addFriendship: (n) => { if (n <= 0 || friendship >= 255) return false; friendship = Math.min(255, friendship + n); set.friendship = friendship; return true; },
        fullHealth: () => !!p.fainted || hp >= (p.maxHp ?? 0),
        heal: (amount) => {
            if (p.fainted || amount <= 0 || hp >= (p.maxHp ?? 0)) return false;
            hp = Math.min(p.maxHp, hp + Math.max(1, Math.round(amount))); set.hp = hp;
            return true;
        },
        evs: () => ({ ...evs }),
        addEvs: (stat, n) => {
            const add = Math.max(0, Math.min(n, 252 - evs[stat], 510 - total()));
            if (add) { evs[stat] += add; set.evs = { ...evs }; }
            return add;
        },
        clearEvs: () => { for (const k of STATS) evs[k] = 0; set.evs = { ...evs }; },
        dmax: () => dmax, setDmax: (n) => { dmax = n; set.dmaxLevel = n; },
        level: () => level,
        raiseLevels: (n) => { if (n > 0 && level < 100) { levels += n; level = Math.min(100, level + n); } },
        restorePp: () => {
            const low = Object.values(pp).filter((v) => v.left < v.max);
            if (!low.length) return false;
            for (const v of low) v.left = v.max;
            set.pp = ppLeft();
            return true;
        },
        // PP Ups on every move short of three: its most grows by a fifth of its base PP a stage, what is left keeping its share
        raisePp: (stages) => {
            let raised = 0;
            for (const [m, v] of Object.entries(pp)) {
                if (v.ups >= 3) continue;
                const ups = Math.min(3, v.ups + stages), base = baseOf(v.max, v.ups), max = base + Math.floor((ups * base) / 5);
                v.left = Math.ceil((v.left / Math.max(1, v.max)) * max); v.max = max; v.ups = ups;
                (set.ppUps ??= {})[m] = ups;
                raised++;
            }
            if (raised) set.pp = ppLeft();
            return raised;
        },
        // up to max of its form's egg moves it does not know, benched
        learnEggMoves: (max, rand) => {
            const egg = [...(sp.eggMoves ?? [])];
            for (let i = egg.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [egg[i], egg[j]] = [egg[j], egg[i]]; }
            const known = new Set([...(p.moves ?? []), ...(p.benchedMoves ?? [])]), benched = [...(p.benchedMoves ?? [])];
            let added = 0;
            for (const m of egg) {
                if (added >= max) break;
                if (known.has(m)) continue;
                benched.push(m); known.add(m); added++;
            }
            if (added) set.benchedMoves = benched;
            return added;
        },
        eatSound: (drink) => {
            if (!drink || !p.entity) return;
            try { const e = world.getEntity(p.entity); e?.dimension.playSound("random.drink", e.location); } catch (err) { }
        },
        commit: async () => {
            try {
                if (set.benchedMoves) { const known = await movesData(set.benchedMoves); set.benchedMoves = set.benchedMoves.filter((m) => known[m]); }
                if (Object.keys(set).length) await api.request("pokemon.edit", { ...ref, set });
                if (levels) await api.request("pokemon.experience", { ...ref, levels });
                return true;
            } catch (e) { warn("feeding")(e); return false; }
        },
    };
}
// a move's base PP from its most and the PP Ups used (most = base + floor(base * ups / 5))
export function baseOf(max, ups) {
    if (!ups) return max;
    for (let base = 1; base <= max; base++) if (base + Math.floor((ups * base) / 5) === max) return base;
    return max;
}

// --- the party picker, the hand, and what cobblecuisine.js is given -----------------------------------------------------------
function heldStack(player) {
    try { return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex); } catch (e) { return undefined; }
}
export async function partySelect(player, id, title, apply) {
    const slots = await api.request("party.get", { player: player.id });
    if (!slots.length) { player.sendMessage(join("§7", keyed("cbm.cc.no_pokemon", "You have no Pokemon to use it on."))); return; }
    const states = await Promise.all(slots.map((s) => api.request("pokemon.get", { owner: player.id, pid: s.pid }).catch(() => null)));
    const names = await Promise.all(slots.map((s, i) => (states[i]?.nickname ? states[i].nickname : speciesOf(s.species).then((x) => x.name).catch(() => "Pokemon"))));
    const form = new ActionFormData().title(title).body(join("§7", keyed("cbm.cc.which_pokemon", "Use it on which Pokemon?")));
    slots.forEach((s, i) => {
        const p = states[i], health = p?.maxHp ? Math.round((100 * p.hp) / p.maxHp) : 100;
        form.button(join(`${names[i]} §8`, tr("cobblemon.label.lv", "Lv. %1$s", s.level), "\n", s.fainted ? join("§c", keyed("cbm.fainted", "Fainted")) : `§7HP ${health}%`));
    });
    const r = await form.show(player);
    if (r.canceled || r.selection === undefined || !player.isValid) return;
    const held = heldStack(player);
    if (held?.typeId !== id) return;
    await apply({ owner: player.id, pid: slots[r.selection].pid }, held);
}
// one of the held item used up (not in creative), and a glass bottle back for a drink
function consume(player, bottle) {
    if (creative(player)) return;
    try {
        const inv = player.getComponent("minecraft:inventory")?.container, held = inv?.getItem(player.selectedSlotIndex);
        if (held) { if (held.amount > 1) { held.amount--; inv.setItem(player.selectedSlotIndex, held); } else inv.setItem(player.selectedSlotIndex, undefined); }
        if (bottle) { const left = inv?.addItem(new ItemStack("minecraft:glass_bottle", 1)); if (left) player.dimension.spawnItem(left, player.location); }
    } catch (e) { }
}
cc.init({
    allForms: () => forms ?? [], NATURES, inBattle: (player) => inBattle.has(player.id),
    partySelect: (player, id, title, apply) => partySelect(player, id, title, apply).catch(warn("party")),
    feeding: (ref, player) => feedingView(ref, player), consume,
    mealsChanged: () => sendBoosts(),
});
api.on("battle.started", ({ players }) => { for (const id of players ?? []) inBattle.add(id); });
api.on("battle.ended", ({ players }) => { for (const id of players ?? []) inBattle.delete(id); });

// --- the catch and EXP meals' boosts (rule.boosts), sent again when they change -----------------------------------------------
let sentBoosts = "";
export function boostsNow() {
    const players = {};
    for (const p of world.getPlayers()) { const b = cc.boostsFor(p); if (b) players[p.id] = b; }
    return { players };
}
function sendBoosts(force = false) {
    if (!api.connected) return;
    const rule = boostsNow(), text = JSON.stringify(rule);
    if (!force && text === sentBoosts) return;
    sentBoosts = text;
    api.request("rule.boosts", rule).catch(warn("rule.boosts"));
}
system.runInterval(() => sendBoosts(), 40);   // a meal running out, a player joining or leaving

// --- Cobblemon's welcome: the content, the treats, the bean crop ----------------------------------------------------------------
export const TREATS = Object.keys(CC_ITEMS).filter((id) => cc.feedKind(id));
// the seasonings the meal processor uses up (MealSeasoningProcessor.consumesItem), of those its recipes take
export function mealConsumes() {
    const candidates = new Set([...Object.keys(SEASONINGS), ...Object.values(CC_POTENCY).flat(), ...Object.values(CONTENT.tables?.SEASONING_FILTERS ?? {}).flat()]);
    return [...candidates].filter((id) => cc.consumesSeasoning(id, SEASONINGS[id])).sort();
}
export const welcome = { done: null };   // the welcome's requests, for the tests to wait on
api.onReady(() => { welcome.done = welcomed(); return welcome.done; });
async function welcomed() {
    try {
        await api.request("content.register", CONTENT);
        await api.request("content.register", { tables: { POT_PROCESSORS: { "cobblecuisine:meal_effects": { consumes: mealConsumes() } }, COMPOSTABLES: CC_COMPOST } });
        await api.request("rule.item_use", { items: TREATS, sneaking: [] });
        await api.request("rule.crops", { blocks: { "cobblecuisine:bean_crop": { chance: null, light: true, maxAge: 6, boneMeal: [2, 5] } } });   // a CropBlock's
        sendBoosts(true);
        forms = (await api.request("species.list")).map((s) => ({ types: s.types ?? [], eggGroups: s.eggGroups ?? [], evYield: s.evYield ?? {} }));
        await mixer.learnSeasonings();
        await loadSeasoningNames();
    } catch (e) { warn("welcome")(e); }
}
// a treat used on one of the player's Pokemon
api.answer("item.use", ({ player, entity, item }) => {
    const p = playerOf(player);
    if (!p || !cc.feedKind(String(item))) return {};
    const lore = heldStack(p)?.getLore?.() ?? [];
    feedingView({ entity }, p).then((f) => cc.feed(p, f, String(item), lore)).then((fed) => { if (!fed && p.isValid) p.sendMessage(join("§7", keyed("cbm.no_effect", "It won't have any effect."))); }).catch(warn("item.use"));
    return {};
});

// --- the pot's meals: their powers in the lore -------------------------------------------------------------------------------
// The campfire pot lists a meal's seasonings by name ("Seasonings: ..."); the powers they give (MealSeasoningProcessor) are
// added under them the first time the meal is in a player's inventory, and read from that line when eaten without them
const byName = new Map();
async function loadSeasoningNames() {
    const ids = new Set([...Object.keys(SEASONINGS), ...Object.values(CC_POTENCY).flat(), ...Object.values(CONTENT.tables?.SEASONING_FILTERS ?? {}).flat()]);
    for (const id of ids) { try { byName.set(String(await api.request("item.name", { item: id })).replace(/§./g, ""), id); } catch (e) { } }
}
export function seasoningsFromLore(lore) {
    for (const raw of lore ?? []) {
        const m = String(raw).replace(/§./g, "").match(/^Seasonings: (.+)$/);
        if (m) return m[1].split(", ").map((name) => byName.get(name)).filter(Boolean);
    }
    return null;
}
export function mealOf(lore) {
    const shown = cc.mealFromLore(lore);
    if (shown) return shown;
    const ids = seasoningsFromLore(lore);
    return ids ? cc.seasonedMeal(ids, SEASONINGS) : null;
}
export function withPowers(lore) {
    if (cc.mealFromLore(lore)) return null;
    const ids = seasoningsFromLore(lore);
    const lines = ids ? cc.mealLore(cc.seasonedMeal(ids, SEASONINGS)) : [];
    return lines.length ? [...lore, ...lines] : null;
}
world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack, slot }) => {
    if (!itemStack || !cc.activatesMeal(itemStack.typeId)) return;
    const lore = withPowers(itemStack.getLore?.() ?? []);
    if (!lore) return;
    try {
        const inv = player.getComponent("minecraft:inventory")?.container, now = inv?.getItem(slot);
        if (now?.typeId !== itemStack.typeId) return;
        now.setLore(lore);
        inv.setItem(slot, now);
    } catch (e) { }
});
cc.setMealReader(mealOf);
// the powers of a meal the campfire pot makes, which the core shows on the pot's result (pot.lore): the same lines the
// inventory hook above adds, so a meal taken out of the pot is left as it is
api.answer("pot.lore", ({ proc, seasonings }) => (proc ?? []).includes("cobblecuisine:meal_effects")
    ? cc.mealLore(cc.seasonedMeal((seasonings ?? []).map(String), SEASONINGS)) : []);

// --- wild spawns about a player with a meal ------------------------------------------------------------------------------------
const culledHerds = new Map();   // a herd taken back: its seed's id -> the tick it was, so its members go too
function eaterNear(e) { try { return cc.nearestPlayer(e.dimension, e.location); } catch (err) { return undefined; } }
export async function boostSpawn(player, entity, leader = true) {
    const ref = { entity }, p = await api.request("pokemon.get", ref);
    if (p.owner) return;
    const sp = await speciesOf(p.species, p.form), set = {};
    cc.onSpawn(player, {
        setIvs: (ivs) => { set.ivs = ivs; }, shiny: () => !!p.shiny, makeShiny: () => { set.shiny = true; }, shinyRate: () => SHINY_ODDS,
        setTera: (t) => { set.teraType = t; }, setNature: (n) => { if (NATURES[n]) set.nature = n; },
        setHiddenAbility: () => { if (sp.hidden?.length) set.ability = sp.hidden[0]; },
        isAlpha: () => !!p.alpha, makeAlpha: () => { set.alpha = true; },
        sizeRange: () => SIZE_RANGE, setScale: (x) => { set.size = x; },
    }, leader);
    if (Object.keys(set).length) await api.request("pokemon.edit", { ...ref, set });
}
const takeBack = (entity) => api.request("pokemon.despawn", { entity }).catch(() => { });
api.on("pokemon.spawned", ({ entity, species: id, form, cause, herd }) => {
    if (cause !== "natural" && cause !== "herd") return;
    const e = world.getEntity(String(entity));
    if (!e?.isValid) return;
    if (cause === "herd" && herd && herd.id !== entity) {
        // a member: gone with its herd, else the meal's boosts (no alpha chance)
        if (culledHerds.has(herd.id)) { takeBack(entity); return; }
        const eater = eaterNear(e);
        if (eater && cc.activeMeals(eater).length) system.runTimeout(() => boostSpawn(eater, entity, false).catch(warn("herd boost")), 2);
        return;
    }
    const eater = eaterNear(e);
    if (!eater || !cc.activeMeals(eater).length) return;
    speciesOf(id, form).then((sp) => {
        const f = { types: sp.types ?? [], eggGroups: sp.eggGroups ?? [], evYield: sp.evYield ?? {} };
        // a herd's seed: an alpha herd the meal suppresses does not come (AlphaSuppressEvent), and a herd is kept at its share
        const kind = cause === "herd" ? (herd?.alpha ? "alpha" : "ordinary") : null;
        if ((kind === "alpha" && cc.suppressesAlpha(eater)) || !cc.keepsSpawn(eater, f, kind)) {
            if (kind) culledHerds.set(entity, system.currentTick);
            takeBack(entity);
            return;
        }
        system.runTimeout(() => boostSpawn(eater, entity, true).catch(warn("spawn boost")), 2);
    }).catch(warn("spawned"));
});
system.runInterval(() => { for (const [id, at] of culledHerds) if (system.currentTick - at > 200) culledHerds.delete(id); }, 200);

// --- the treats in the air, the commands -----------------------------------------------------------------------------------------
// "/scriptevent <namespace>:cc_config [setting[.field] [value] | reset [setting]]" the settings; "<namespace>:cc_meals" the
// player's active meals and their powers, or "clear" to end them
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id === `${ns}:cc_config`) {
        const said = cc.configure(message);
        try { sourceEntity?.sendMessage?.(said); } catch (e) { }
        console.warn(`[cobblecuisine] ${said}`);
        sendBoosts();
    } else if (id === `${ns}:cc_meals`) {
        if (sourceEntity?.typeId !== "minecraft:player") return;
        if (String(message ?? "").trim() === "clear") cc.clearMeals(sourceEntity);
        try { sourceEntity.sendMessage(join(...cc.describeMeals(sourceEntity).flatMap((l, i) => (i ? ["\n", l] : [l])))); } catch (e) { }
    }
}, { namespaces: [ns] });

mixer.init({ api, SEASONINGS, warn });
