// Pasture Breeding: Pokemon left together in a pasture lay eggs, and an egg carried in a player's inventory hatches.
// Written from the rules in docs/pasture_breeding.md (a clean-room description of how Cobbreeding plays, from its
// public guide and its Modrinth page, with the main-series games' rules where those say nothing); none of it comes
// from Cobbreeding's code. The rules are plain functions over plain data, taking their random numbers from `rng`, so
// tools/battle_test/tests/pasture_breeding.mjs checks them without the game; the rest reads and writes the world.
import { ItemStack, system, world } from "@minecraft/server";
import { BREEDING } from "./breeding_data.js";
import { tr, keyed, join } from "./text.js";

// --- the numbers (docs/pasture_breeding.md) -------------------------------------------------------------------------
export const CHECK_TICKS = 12000;      // a breeding pasture checks every 10 minutes
export const LAY_CHANCE = 0.5;         // and lays an egg on half of the checks
export const MAX_EGGS = 5;             // a pasture holds five at most
export const TICKS_PER_CYCLE = 600;    // a 20-cycle egg hatches after 12,000 ticks in a player's inventory
export const SHINY_ODDS = 8192;        // Cobblemon's own
export const MASUDA = 4;               // parents of different original trainers
export const KEEP_SLOT = 0.8, KEEP_HIDDEN = 0.6;   // the mother's ability slot kept, regular or Hidden
export const IVS_PASSED = 3, IVS_KNOT = 5;
export const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
export const POWER_ITEMS = { "cobblemon:power_weight": "hp", "cobblemon:power_bracer": "atk", "cobblemon:power_belt": "def",
    "cobblemon:power_lens": "spa", "cobblemon:power_band": "spd", "cobblemon:power_anklet": "spe" };
export const EVERSTONE = "cobblemon:everstone", DESTINY_KNOT = "cobblemon:destiny_knot", MIRROR_HERB = "cobblemon:mirror_herb";
export const WARM_ABILITIES = new Set(["flamebody", "magmaarmor", "steamengine"]);
const PROPERTY_IVS = { hp: "hp_iv", atk: "attack_iv", def: "defence_iv", spa: "special_attack_iv", spd: "special_defence_iv", spe: "speed_iv" };
const DITTO = "cobblemon:p0132_ditto";
const NO_PASS_BALLS = new Set(["cobblemon:master_ball", "cobblemon:cherish_ball"]);
// main-series pairs whose eggs come out as either species of the pair (Nidoran, Volbeat and Illumise)
export const EITHER = {
    "cobblemon:p0029_nidoranf": ["cobblemon:p0029_nidoranf", "cobblemon:p0032_nidoranm"],
    "cobblemon:p0030_nidorina": ["cobblemon:p0029_nidoranf", "cobblemon:p0032_nidoranm"],
    "cobblemon:p0313_volbeat": ["cobblemon:p0313_volbeat", "cobblemon:p0314_illumise"],
    "cobblemon:p0314_illumise": ["cobblemon:p0313_volbeat", "cobblemon:p0314_illumise"],
};
const FORM_RESET = new Set(["cobblemon:p0479_rotom"]);   // hatches in its normal form whatever the mother's

export const EGG_PREFIX = "pasture_breeding:egg_";
export const TYPES = ["normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison", "ground", "flying", "psychic",
    "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
export const NEST = "pasture_breeding:nest";

const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const isDitto = (p) => p.species === DITTO;
const undiscovered = (info) => (info.eggGroups ?? []).includes("undiscovered");

// --- who can breed ---------------------------------------------------------------------------------------------------
// two parents ({ species, gender, ... } as pokemon.get gives them, with `info` as species.get gives it) in the order
// mother, father, or null: a male and a female sharing an egg group, or Ditto with anything outside the Undiscovered
// group; never two Dittos, and never the Undiscovered group
export function pairUp(a, b) {
    if (!a?.info || !b?.info) return null;
    if (undiscovered(a.info) || undiscovered(b.info)) return null;
    const da = isDitto(a), db = isDitto(b);
    if (da && db) return null;
    if (da) return [b, a];
    if (db) return [a, b];
    const ga = a.gender, gb = b.gender;
    if (!["male", "female"].includes(ga) || !["male", "female"].includes(gb) || ga === gb) return null;
    if (!(a.info.eggGroups ?? []).some((g) => (b.info.eggGroups ?? []).includes(g))) return null;
    return ga === "female" ? [a, b] : [b, a];
}
// every compatible pair among a pasture's Pokemon, then one of them at random
export function choosePair(pokemon, rng = Math.random) {
    const pairs = [];
    for (let i = 0; i < pokemon.length; i++) for (let j = i + 1; j < pokemon.length; j++) {
        const pair = pairUp(pokemon[i], pokemon[j]);
        if (pair) pairs.push(pair);
    }
    return pairs.length ? pick(pairs, rng) : null;
}

// --- what the egg holds ---------------------------------------------------------------------------------------------
// the species: the lowest stage of the mother's line (breeding_data.js), either of a pair where the games say so,
// Phione for Manaphy
export function babySpecies(mother, rng = Math.random, data = BREEDING) {
    const either = EITHER[mother.species];
    if (either) return pick(either, rng);
    return data[mother.species]?.baby ?? mother.species;
}
// the nature: an Everstone holder's (either one's, both holding), else none, which the core rolls
export function natureFrom(mother, father, rng = Math.random) {
    const holders = [mother, father].filter((p) => p.heldItem === EVERSTONE && p.nature);
    return holders.length ? pick(holders, rng).nature : null;
}
// the IVs: three stats (five with a Destiny Knot on either parent), each from either parent; a Power item's stat is
// one of them, from its holder; the others random
export function ivsFrom(mother, father, rng = Math.random) {
    const count = [mother, father].some((p) => p.heldItem === DESTINY_KNOT) ? IVS_KNOT : IVS_PASSED;
    const out = {}, passed = new Set();
    const powered = [mother, father].filter((p) => POWER_ITEMS[p.heldItem]);
    if (powered.length) {
        const holder = pick(powered, rng), stat = POWER_ITEMS[holder.heldItem];
        out[stat] = holder.ivs?.[stat] ?? Math.floor(rng() * 32);
        passed.add(stat);
    }
    while (passed.size < count) {
        const stat = pick(STATS.filter((s) => !passed.has(s)), rng);
        const from = rng() < 0.5 ? mother : father;
        out[stat] = from.ivs?.[stat] ?? Math.floor(rng() * 32);
        passed.add(stat);
    }
    for (const s of STATS) if (!(s in out)) out[s] = Math.floor(rng() * 32);
    return out;
}
// the ability: the mother's slot kept 80% of the time (60% when it is her Hidden Ability), else another of the baby
// species' abilities, the Hidden one among them, at equal odds. `babyInfo` is species.get's answer for the baby.
export function abilityFrom(mother, babyInfo, rng = Math.random) {
    const regular = babyInfo.abilities ?? [], hidden = babyInfo.hidden ?? [];
    const slots = [...regular.map((a, i) => ({ a, slot: `r${i}` })), ...hidden.map((a, i) => ({ a, slot: `h${i}` }))].filter((x) => x.a);
    if (!slots.length) return null;
    const mine = mother.motherInfo ?? {};
    const ri = (mine.abilities ?? []).indexOf(mother.ability), hi = (mine.hidden ?? []).indexOf(mother.ability);
    const slot = hi >= 0 ? `h${hi}` : ri >= 0 ? `r${ri}` : null;
    const keep = slots.find((x) => x.slot === slot);
    if (keep && rng() < (slot.startsWith("h") ? KEEP_HIDDEN : KEEP_SLOT)) return keep.a;
    const others = slots.filter((x) => x !== keep);
    return (others.length ? pick(others, rng) : keep ?? slots[0]).a;
}
// the egg moves: those of the baby species that either parent knows, in its moveset or benched
export function eggMovesFrom(babyInfo, mother, father) {
    const known = new Set([mother, father].flatMap((p) => [...(p.moves ?? []), ...(p.benchedMoves ?? [])]));
    return (babyInfo.eggMoves ?? []).filter((m) => known.has(m));
}
// the baby's moves: what it learns at level 1, then the egg moves, the last four kept
export function startingMoves(babyInfo, eggMoves) {
    const level1 = (babyInfo.learnset ?? []).filter(([lv]) => lv <= 1).map(([, m]) => m);
    const all = [...new Set([...level1, ...eggMoves])];
    return all.slice(-4);
}
// the ball: the mother's, or with Ditto the other parent's; a Master or Cherish Ball gives a Poke Ball
export function ballFrom(mother) {
    const ball = mother.ball ?? "cobblemon:poke_ball";
    return NO_PASS_BALLS.has(ball) ? "cobblemon:poke_ball" : ball;
}
// the shiny chance: Cobblemon's 1 in 8,192, four times that when the original trainers differ (the Masuda method); a
// Pokemon with none is its owner's own, as Cobblemon counts it (`trainer`, set from the owner's name)
export function shinyChance(mother, father) {
    const a = mother.originalTrainer ?? mother.trainer, b = father.originalTrainer ?? father.trainer;
    return (a && b && a !== b ? MASUDA : 1) / SHINY_ODDS;
}
// the gender, from the baby species' ratio (-1 or none: genderless)
export function genderFrom(babyInfo, rng = Math.random) {
    const ratio = babyInfo.maleRatio;
    if (ratio === undefined || ratio === null || ratio < 0) return null;
    return rng() < ratio ? "male" : "female";
}
// the form the baby is asked for: a regional line's own (Perrserker's Galarian Meowth, breeding_data.js), else the
// mother's (a Rotom always hatches plain)
export function wantedForm(mother, baby, data = BREEDING) {
    if (FORM_RESET.has(baby)) return null;
    return data[mother.species]?.form ?? mother.form ?? null;
}
// that form, where the baby species has it
export function formFrom(mother, babyInfo, baby, data = BREEDING) {
    const form = wantedForm(mother, baby, data);
    return form && (babyInfo.forms ?? []).includes(form) ? form : null;
}

// the whole egg: { species, type, cycles, properties }, `properties` the words party.give takes at the hatch, which
// makes the hatcher its trainer. `babyInfo` is species.get's answer for the baby.
export function makeEgg(mother, father, babyInfo, baby, rng = Math.random, data = BREEDING) {
    const words = [baby, "level=1"];
    const form = formFrom(mother, babyInfo, baby, data);
    if (form) words.push(`form=${form}`);
    const gender = genderFrom(babyInfo, rng);
    if (gender) words.push(`gender=${gender}`);
    const nature = natureFrom(mother, father, rng);
    if (nature) words.push(`nature=${nature}`);
    const ability = abilityFrom(mother, babyInfo, rng);
    if (ability) words.push(`ability=${ability}`);
    const ivs = ivsFrom(mother, father, rng);
    for (const s of STATS) words.push(`${PROPERTY_IVS[s]}=${ivs[s]}`);
    const moves = startingMoves(babyInfo, eggMovesFrom(babyInfo, mother, father));
    if (moves.length) words.push(`moves=${moves.join(",")}`);
    words.push(`pokeball=${ballFrom(mother)}`);
    words.push(`shiny=${rng() < shinyChance(mother, father) ? "yes" : "no"}`);
    const type = String((babyInfo.types ?? ["normal"])[0]).toLowerCase();
    return { species: baby, type: TYPES.includes(type) ? type : "normal", cycles: data[baby]?.cycles ?? 20, properties: words.join(" ") };
}
// ticks a new egg takes to hatch
export const hatchTicks = (cycles) => Math.max(1, Math.round(cycles * TICKS_PER_CYCLE));
// how many checks fall between two times, and whether each lays: the catch-up after a pasture was unloaded
export function checksBetween(last, now) { return Math.max(0, Math.floor((now - last) / CHECK_TICKS)); }

// --- the world ------------------------------------------------------------------------------------------------------
const STATE = "pasture_breeding:p:";   // a world dynamic property per pasture: { on, eggs: [egg], last }
const EGG_DATA = "pasture_breeding:egg", EGG_LEFT = "pasture_breeding:left";
const keyOf = (p) => `${p.dimension.replace(/^minecraft:/, "")}|${p.x}|${p.y}|${p.z}`;
const refOf = (key) => { const [d, x, y, z] = key.split("|"); return { dimension: `minecraft:${d}`, x: +x, y: +y, z: +z }; };
const now = () => { try { return world.getAbsoluteTime(); } catch (e) { return system.currentTick; } };
export function loadState(key) {
    try { const raw = world.getDynamicProperty(STATE + key); if (typeof raw === "string") return JSON.parse(raw); } catch (e) { }
    return { on: false, eggs: [], last: now() };
}
export function saveState(key, s) {
    try { world.setDynamicProperty(STATE + key, !s.on && !s.eggs.length ? undefined : JSON.stringify(s)); } catch (e) { console.warn(`[pasture_breeding] save: ${e}`); }
}
const knownPastures = () => world.getDynamicPropertyIds().filter((id) => id.startsWith(STATE)).map((id) => id.slice(STATE.length));
const dimOf = (ref) => { try { return world.getDimension(ref.dimension); } catch (e) { return undefined; } };
const blockAt = (ref) => { try { return dimOf(ref)?.getBlock({ x: ref.x, y: ref.y, z: ref.z }); } catch (e) { return undefined; } };

// an egg as an item: the egg of its type, the egg and its time left kept on the stack
export function eggItem(egg, left = hatchTicks(egg.cycles)) {
    const item = new ItemStack(EGG_PREFIX + egg.type, 1);
    item.setDynamicProperty(EGG_DATA, JSON.stringify(egg));
    item.setDynamicProperty(EGG_LEFT, left);
    item.setLore(eggLore(left, egg.cycles));
    return item;
}
// the games' hints of how close an egg is to hatching
export function eggLore(left, cycles) {
    const share = left / hatchTicks(cycles);
    return [share > 0.75 ? "§7It looks as though this Egg will take a long time to hatch." : share > 0.4 ? "§7What will hatch from this? It doesn't seem close to hatching."
        : share > 0.1 ? "§7It appears to move occasionally. It may be close to hatching." : "§7Sounds can be heard coming from inside! It will hatch soon!"];
}

// the nest: one entity in a pasture's bottom half showing how many eggs it holds
function showNest(key, count) {
    const ref = refOf(key), dim = dimOf(ref);
    if (!blockAt(ref)) return;   // not loaded
    const at = { x: ref.x + 0.5, y: ref.y, z: ref.z + 0.5 };   // the model sets the eggs on the nest, 5 pixels up
    let nests = [];
    try { nests = dim.getEntities({ type: NEST, location: at, maxDistance: 0.75 }); } catch (e) { }
    if (!count) { nests.forEach((n) => { try { n.remove(); } catch (e) { } }); return; }
    let nest = nests.shift();
    nests.forEach((n) => { try { n.remove(); } catch (e) { } });
    try { nest ??= dim.spawnEntity(NEST, at); nest.setProperty("pasture_breeding:eggs", Math.min(MAX_EGGS, count)); } catch (e) { }
}

// a pasture's Pokemon as pokemon.get gives them, each with its species' data (`info`) and entity id; fainted ones left out
async function pastured(api, ids) {
    let all = [];
    try { all = await api.request("pokemon.get_many", { entities: ids.slice(0, 64) }); } catch (e) { return []; }
    const out = [];
    for (let i = 0; i < all.length; i++) {
        const p = all[i];
        if (!p || p.fainted) continue;
        try { p.info = await api.request("species.get", { species: p.species, ...(p.form ? { form: p.form } : {}) }); } catch (e) { continue; }
        p.entity = ids[i];
        p.trainer = world.getAllPlayers().find((x) => x.id === p.owner)?.name ?? p.owner ?? null;
        out.push(p);
    }
    return out;
}
// one check's roll: an egg half the time, from a compatible pair, or null
async function layEgg(api, pokemon, rng = Math.random) {
    if (rng() >= LAY_CHANCE) return null;
    const pair = choosePair(pokemon, rng);
    if (!pair) return null;
    const [mother, father] = pair;
    mother.motherInfo = mother.info;
    const baby = babySpecies(mother, rng);
    const form = wantedForm(mother, baby);
    let babyInfo;
    try { babyInfo = await api.request("species.get", { species: baby, ...(form ? { form } : {}) }); } catch (e) { return null; }
    return makeEgg(mother, father, babyInfo, baby, rng);
}
// a pastured Pokemon holding a Mirror Herb learns, as benched moves, its species' egg moves its partners know
export function mirrorLessons(pokemon) {
    const out = [];
    for (const p of pokemon) {
        if (p.heldItem !== MIRROR_HERB) continue;
        const knows = new Set([...(p.moves ?? []), ...(p.benchedMoves ?? [])]);
        const taught = new Set(pokemon.filter((q) => q !== p).flatMap((q) => [...(q.moves ?? []), ...(q.benchedMoves ?? [])]));
        const learn = (p.info?.eggMoves ?? []).filter((m) => taught.has(m) && !knows.has(m));
        if (learn.length) out.push({ pokemon: p, benched: [...(p.benchedMoves ?? []), ...learn] });
    }
    return out;
}
async function mirrorHerb(api, pokemon) {
    for (const { pokemon: p, benched } of mirrorLessons(pokemon)) {
        try { await api.request("pokemon.edit", { entity: p.entity, set: { benchedMoves: benched } }); p.benchedMoves = benched; } catch (e) { }
    }
}

const busy = new Set();
// every 5 seconds: each pasture with Pokemon out runs the checks due, catching up after it was unloaded; each pasture
// with eggs shows them and feeds a hopper under it
export async function tickPastures(api, rng = Math.random) {
    if (!api.connected) return;
    let listed = [];
    try { listed = await api.request("pasture.list"); } catch (e) { return; }
    const t = now();
    for (const { pasture, pokemon } of listed) {
        const key = keyOf(pasture);
        if (busy.has(key)) continue;
        const s = loadState(key);
        if (!s.on) continue;
        const due = checksBetween(s.last, t);
        if (!due) continue;
        busy.add(key);
        try {
            // the checks missed while it was unloaded, each one a roll, until the pasture is full (one Mirror Herb pass
            // stands for them all)
            const mons = await pastured(api, pokemon), laid = [];
            await mirrorHerb(api, mons);
            for (let n = 0; n < due && s.eggs.length + laid.length < MAX_EGGS; n++) { const egg = await layEgg(api, mons, rng); if (egg) laid.push(egg); }
            const fresh = loadState(key);   // a player may have taken an egg or flipped the switch while the requests ran
            if (fresh.on) {
                fresh.eggs = [...fresh.eggs, ...laid].slice(0, MAX_EGGS);
                fresh.last = s.last + due * CHECK_TICKS;
                saveState(key, fresh);
            }
        } finally { busy.delete(key); }
    }
    for (const key of knownPastures()) {
        const s = loadState(key);
        feedHopper(key, s);
        showNest(key, s.eggs.length);
    }
}
// a hopper right under the pasture takes the eggs, while it has room
function feedHopper(key, s) {
    if (!s.eggs.length) return;
    const ref = refOf(key), below = (() => { try { return dimOf(ref)?.getBlock({ x: ref.x, y: ref.y - 1, z: ref.z }); } catch (e) { return undefined; } })();
    if (below?.typeId !== "minecraft:hopper") return;
    const box = below.getComponent("minecraft:inventory")?.container;
    if (!box) return;
    let moved = false;
    while (s.eggs.length && box.emptySlotsCount > 0) { box.addItem(eggItem(s.eggs.shift())); moved = true; }
    if (moved) saveState(key, s);
}

// the pasture's bottom half used: one egg to the player, if it has any (else the pasture opens as before)
export function takeEgg(player, pasture) {
    const key = keyOf(pasture), s = loadState(key);
    if (!s.eggs.length) return false;
    const egg = s.eggs.shift();
    saveState(key, s);
    const left = player.getComponent("minecraft:inventory")?.container?.addItem(eggItem(egg));
    if (left) player.dimension.spawnItem(left, player.location);
    try { player.playSound("random.pop"); } catch (e) { }
    showNest(key, s.eggs.length);
    return true;
}
// the pasture screen's breeding switch
export function breedingButton(pasture) {
    const on = loadState(keyOf(pasture)).on;
    return { id: "breeding", label: on ? keyed("cbm.breed.label_on", "Breeding: On") : keyed("cbm.breed.label_off", "Breeding: Off"), icon: `textures/ui/pasture_breeding/breeding_${on ? "on" : "off"}` };
}
export function toggleBreeding(player, pasture) {
    const key = keyOf(pasture), s = loadState(key);
    s.on = !s.on;
    if (s.on) s.last = now();   // no catch-up for the time it was off
    saveState(key, s);
    try { player.sendMessage(s.on ? join("§a", keyed("cbm.breed.on", "Breeding is on in this pasture.")) : join("§e", keyed("cbm.breed.off", "Breeding is off in this pasture."))); } catch (e) { }
}
// a broken pasture drops its eggs
export function pastureBroken({ dimension, location }) {
    const key = keyOf({ dimension, ...location }), s = loadState(key), ref = refOf(key), dim = dimOf(ref);
    for (const egg of s.eggs) { try { dim.spawnItem(eggItem(egg), { x: ref.x + 0.5, y: ref.y + 0.5, z: ref.z + 0.5 }); } catch (e) { } }
    s.eggs = []; s.on = false;
    saveState(key, s);
    showNest(key, 0);
}

// --- hatching -------------------------------------------------------------------------------------------------------
export const HATCH_STEP = 100;   // the inventories are looked at every 5 seconds
// a player's eggs move on by `step` ticks, twice that with a warm ability in the party; those done hatch
export async function tickEggs(api, player, step = HATCH_STEP) {
    const box = player.getComponent("minecraft:inventory")?.container;
    if (!box) return;
    const slots = [];
    for (let i = 0; i < box.size; i++) { const it = box.getItem(i); if (it?.typeId.startsWith(EGG_PREFIX)) slots.push(i); }
    if (!slots.length) return;
    let warm = false;
    try { warm = (await api.request("party.get", { player: player.id })).some((m) => m && !m.fainted && WARM_ABILITIES.has(m.ability)); } catch (e) { }
    for (const i of slots) {
        const it = box.getItem(i);
        if (!it?.typeId.startsWith(EGG_PREFIX)) continue;
        let egg;
        try { egg = JSON.parse(it.getDynamicProperty(EGG_DATA)); } catch (e) { continue; }
        const left = Number(it.getDynamicProperty(EGG_LEFT) ?? hatchTicks(egg.cycles)) - step * (warm ? 2 : 1);
        if (left > 0) {
            it.setDynamicProperty(EGG_LEFT, left);
            it.setLore(eggLore(left, egg.cycles));
            box.setItem(i, it);
            continue;
        }
        box.setItem(i, undefined);
        await hatch(api, player, egg, () => box.setItem(i, it));
    }
}
async function hatch(api, player, egg, putBack) {
    // no ot= word: a Pokemon with no original trainer is its owner's own to Cobblemon, and a name with a space in it
    // would not survive as one word
    try {
        const where = await api.request("party.give", { player: player.id, properties: egg.properties, hatched: true });
        const name = (() => { try { return egg.species.replace(/^cobblemon:p\d+_/, ""); } catch (e) { return "a Pokemon"; } })();
        let shown = name;
        try { shown = (await api.request("species.get", { species: egg.species })).name ?? name; } catch (e) { }
        const species = egg.species ? keyed(`entity.${egg.species}.name`, shown) : shown;
        player.sendMessage(join("§a", tr("cbm.breed.hatched", "Your Egg hatched into %1$s!", species), ...(where?.where === "pc" ? [" ", keyed("cbm.breed.sent_to_pc", "It was sent to the PC.")] : [])));
        try { player.playSound("random.levelup"); } catch (e) { }
    } catch (e) {
        putBack();   // the party and the PC are full: the egg waits
        try { player.sendMessage(join("§e", keyed("cbm.breed.no_room", "Your Egg is ready to hatch, but there is no room in your party or PC."))); } catch (err) { }
    }
}

// an egg of any Pokemon, for the givepokemonegg command: the properties as given, hatching after its species' cycles
export async function eggFor(api, properties) {
    const words = String(properties).split(/\s+/).filter(Boolean);
    const info = await api.request("species.get", { species: words[0] ?? "" });
    const type = String((info.types ?? ["normal"])[0]).toLowerCase();
    const egg = { species: info.species, type: TYPES.includes(type) ? type : "normal", cycles: BREEDING[info.species]?.cycles ?? 20,
        properties: [info.species, ...(words.some((w) => /^(level|lvl|l)=/.test(w)) ? [] : ["level=1"]), ...words.slice(1)].join(" ") };
    return eggItem(egg);
}
