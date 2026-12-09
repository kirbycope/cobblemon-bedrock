/*
 * Cobblemon Trainer Battle for Bedrock: a modified version of Cobblemon Trainer Battle 1.11.13 by KiwiFlavoredApollo
 * (https://github.com/KiwiFlavoredApollo/cobblemon-trainer-battle), ported from Java to Bedrock's scripting API. It is
 * not the official mod.
 *
 * Copyright (C) KiwiFlavoredApollo and contributors; this port, the add-on's authors.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
 * License as published by the Free Software Foundation, version 3 of the License. This program is distributed in the
 * hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details: the full text is in
 * TRAINER_BATTLE_LICENSE.txt beside this pack's manifest, or https://www.gnu.org/licenses/gpl-3.0.html.
 *
 * - Trainers (TrainerEntity, cobblemontrainerbattle:trainer) wander, and battle the player who uses them with their
 *   preset's team (TrainerTemplate: 3,559 presets in trainerbattle_data.js, from the mod's trainer_preset and
 *   trainer_team). One that wins is beaten for good: half the times it leaves a Trainer Token, and it goes. Hurt by a
 *   player it fights back for 20 to 39 seconds, and its hits give a random status to one of the player's Pokemon
 *   (doTrainerApplyStatusCondition); in a battle it can not be hurt and stands still. Killed by a player, it counts as
 *   a kill and half the times drops a Poke Ball.
 * - Mannequins (MannequinEntity) stay where they are put, look at players within 4 blocks, are hurt by nothing but
 *   /kill and battle as often as they are asked.
 * - A VS Seeker anywhere in a player's inventory calls trainers of its group (TrainerEntitySpawner): every
 *   trainerSpawnIntervalInSeconds, while fewer than maximumTrainerCountPerPlayer stand within 30 blocks, one appears
 *   5 to 30 blocks off. Blue calls every trainer, the others Radical Red, Inclement Emerald, Smogon, XY and BDSP ones.
 * - A trainer ticket used on a block summons its gym leader, Elite Four member or champion above it (TrainerTicket);
 *   the tokens a leader's victory commands give make the next tickets.
 * - Before a battle: the player must not be in one, the trainer must allow a rematch or not have been beaten, its
 *   cooldown must have passed, both sides need Pokemon, and the preset's party level, size, type, label, Pokemon, held
 *   item, ability and move rules must hold (AbstractPokemonBattle). The levels are the preset's (normal), the
 *   player's highest level plus the preset's (relative), or 50 for both sides with the player's party cloned and
 *   healed (flat). The trainer battles with the Generation 5 AI, or the random one (ai.js).
 * - After it: the victory or defeat commands run as the server with %player% filled in, and the battle history
 *   (victories, defeats, kills and the time of the last) is kept per player and trainer (BattleHistoryStorage).
 *   Walking 128 blocks from the trainer, or to another dimension, loses the battle (BattleFledEventHandler).
 * - Rental battles: three rental Pokemon (random species, or clones of the party's first three) battle a trainer with
 *   exactly three, both sides at level 50 and healed; a win makes the trainer's three tradable for one of yours.
 * - The advancements (69, from the mod's generated ones) are kept per player, toasted and announced in chat.
 * - Commands (operators): /trainerbattle, /trainerbattleother, /rentalbattle, /rentalbattleother, /rentalpokemon,
 *   /exportpokemon, /exportpokemonother; the game rules are "/scriptevent <namespace>:trainerbattle_config".
 *
 * The battle is Cobblemon's: this pack starts it with the cobblemon-api's battle.start, naming itself the actor, and
 * reads and changes the party through the API (party.get, pokemon.get, pokemon.edit). A flat or rental battle asks
 * battle.start for the swapped party (party: level or team), which the core puts back when the battle ends.
 */
import { world, system, ItemStack, GameMode } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { TB_TRAINERS, TB_SKINS, TB_TICKETS, TB_SEEKERS, TB_ADVANCEMENTS } from "./trainerbattle_data.js";

const NS = "cobblemontrainerbattle";
export const TRAINER = `${NS}:trainer`, MANNEQUIN = `${NS}:mannequin`;
const TRAINER_OF = `${NS}:trainer`;            // an entity's trainer id (its NBT "Trainer")
const HISTORY = "cobblemon:tb_history:";        // a player's history with one trainer: "timestamp,victory,defeat,kill"
const ADVANCED = "cobblemon:tb_advancements";   // a player's advancements, as a JSON list
const FLEE_DISTANCE = 128;                      // TrainerBattleActor.FLEE_DISTANCE_IN_BLOCKS
const RENTAL_LEVEL = 50, RENTAL_COUNT = 3, FLAT_LEVEL = 50;
const SPAWN_MIN = 5, SPAWN_MAX = 30;
const STATUSES = ["par", "brn", "frz", "slp", "psn", "tox"];
const NATURES = ["hardy", "lonely", "brave", "adamant", "naughty", "bold", "docile", "relaxed", "impish", "lax", "timid", "hasty", "serious",
                 "jolly", "naive", "modest", "mild", "quiet", "bashful", "rash", "calm", "gentle", "sassy", "careful", "quirky"];

// the cobblemon-api add-on (main.js) this works through
let api;
export function init(addon) { api = addon; }
const ask = (op, args) => api.request(op, args);

// --- what the core knows ----------------------------------------------------------------------------------------------
// the species (species.list), set once connected; a species' form's details (species.get), kept
let species = new Map();
export function useSpecies(list) { species = new Map((list ?? []).map((s) => [s.species, s])); }
const forms = new Map();
function formOf(t, form) {
    const k = `${t}|${form ?? ""}`;
    if (!forms.has(k)) forms.set(k, ask("species.get", { species: t, form: form ?? undefined }).catch(() => null));
    return forms.get(k);
}
const nameOf = (t) => species.get(t)?.name ?? t;
const say = (player, text) => { try { player.sendMessage(text); } catch (err) { } };

// --- the game rules (CustomGameRule) -------------------------------------------------------------------------------------
const config = makeSettings("Trainer Battle", "cobblemon:trainerbattle_config", {
    maximumTrainerCountPerPlayer: 1, trainerSpawnIntervalInSeconds: 60, doTrainerApplyStatusCondition: true,
});
export const settings = config.values;
export function loadSettings() { config.load(); }
export function configure(message) { return config.configure(message); }

// --- the trainers --------------------------------------------------------------------------------------------------------
export const TRAINER_IDS = Object.keys(TB_TRAINERS);
const strip = (id) => String(id ?? "").replace(new RegExp(`^${NS}:`), "");
export function trainerOf(id) { return TB_TRAINERS[strip(id)]; }
// TrainerBattleActor.getName: the preset's display name, else its identifier
export function trainerName(id) { return trainerOf(id)?.n ?? `${NS}:${strip(id)}`; }
// RandomTrainerSelector: a random trainer the test passes
function randomTrainer(test = () => true) {
    const ids = TRAINER_IDS.filter((id) => test(id, TB_TRAINERS[id]));
    return ids.length ? ids[Math.floor(Math.random() * ids.length)] : undefined;
}
const hasTeam = (id, t) => t.m.length > 0;
// TrainerBattleStarter's "random": any trainer with a team
export function randomBattleTrainer() { return randomTrainer(hasTeam) ?? ""; }
const spawnable = (id, t) => !!t.s && t.m.length > 0;

// the entity's trainer, and its skin
export function entityTrainer(e) { try { return e.getDynamicProperty(TRAINER_OF); } catch (err) { return undefined; } }
export function setEntityTrainer(e, id) {
    id = strip(id);
    try { e.setDynamicProperty(TRAINER_OF, id); } catch (err) { }
    // a trainer the storage does not have shows Red's (TrainerEntity) or Leaf's (MannequinEntity) skin
    const skin = trainerOf(id)?.x ?? (e.typeId === MANNEQUIN ? 1 : 0);
    try { e.setProperty(`${NS}:skin`, Math.min(skin, TB_SKINS.length - 1)); } catch (err) { }
}

// --- a trainer's team, as battle.start's specs (ShowdownPokemonParser) ----------------------------------------------------
const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
const roll31 = () => Math.floor(Math.random() * 32);
const speciesIds = () => [...species.keys()];
// one member at a level: the moves it was given (the core gives its moves at that level when none were), the IVs and
// EVs the file sets (a stat it leaves out keeps a random IV and no EVs), gender (else the species' ratio, the core's
// roll), shiny and form
export function memberSpec(m, level) {
    let [t, , nature, ability, moves, ivs, evs, held, gender, shiny, form] = m;
    if (t === "random") { const all = speciesIds(); t = all[Math.floor(Math.random() * all.length)]; form = null; }
    if (!t || (species.size && !species.has(t))) return null;
    const stats = (given, roll) => Object.fromEntries(STATS.map((k, i) => [k, given === 0 ? 0 : given?.[i] ?? roll()]));
    const spec = { species: t, level: Math.max(1, Math.min(100, level)), ivs: stats(ivs, roll31), evs: stats(evs, () => 0), shiny: !!shiny };
    if (moves) spec.moves = moves;
    if (nature && NATURES.includes(nature)) spec.nature = nature;
    if (ability) spec.ability = ability;
    if (held) spec.heldItem = held;
    if (gender === "F") spec.gender = "female"; else if (gender === "M" || gender === "N") spec.gender = "male";
    if (form) spec.form = form;
    return spec;
}
// the team at its levels: a member that is no Pokemon here is left out (PokemonParseException)
export function teamOf(trainer, levelOf) { return trainer.m.map((m) => memberSpec(m, levelOf(m))).filter(Boolean); }

// --- the battle history (BattleHistory, BattleHistoryStorage) ------------------------------------------------------------
function history(player, id) {
    const [timestamp, victory, defeat, kill] = String(player.getDynamicProperty(HISTORY + strip(id)) ?? "0,0,0,0").split(",").map(Number);
    return { timestamp, victory, defeat, kill };
}
// setVictoryCount and setDefeatCount stamp the time; setKillCount does not
function record(player, id, field, stamp = true) {
    const h = history(player, id);
    h[field]++;
    if (stamp) h.timestamp = Date.now();
    try { player.setDynamicProperty(HISTORY + strip(id), `${h.timestamp},${h.victory},${h.defeat},${h.kill}`); } catch (err) { }
}
function totals(player) {
    let victory = 0, kill = 0;
    for (const key of player.getDynamicPropertyIds()) {
        if (!key.startsWith(HISTORY)) continue;
        const h = history(player, key.slice(HISTORY.length));
        victory += h.victory; kill += h.kill;
    }
    return { victory, kill };
}
export function historyOf(player, id) { return history(player, id); }

// --- the advancements --------------------------------------------------------------------------------------------------
function advanced(player) { try { return new Set(JSON.parse(player.getDynamicProperty(ADVANCED) ?? "[]")); } catch (err) { return new Set(); } }
function grant(player, a) {
    const done = advanced(player);
    if (done.has(a[0])) return;
    done.add(a[0]);
    player.setDynamicProperty(ADVANCED, JSON.stringify([...done]));
    // announce_to_chat and show_toast: every advancement the mod has is a task
    try { world.sendMessage(`${player.name} has made the advancement §a[${a[2]}]`); } catch (err) { }
    ask("hud.toast", { player: player.id, icon: a[7], title: "Advancement Made!", description: a[2], ticks: 100 }).catch(() => { });
}
// DefeatTrainerCriterion and KillTrainerCriterion: a trainer's own count, or the total over every trainer; the root's
// player_interacted_with_entity on a trainer
function checkAdvancements(player, kind) {
    const t = totals(player);
    for (const a of TB_ADVANCEMENTS) {
        if (a[4] !== kind) continue;
        const [, , , , , count, trainer] = a;
        const have = kind === "interact" ? 1 : trainer ? history(player, trainer)[kind === "defeat" ? "victory" : "kill"] : t[kind === "defeat" ? "victory" : "kill"];
        if (have >= count) grant(player, a);
    }
}
// the tree's order, as the advancements screen lays it out: each task, then the ones under it
function treeOrder() {
    const under = new Map();
    for (const a of TB_ADVANCEMENTS) { if (!under.has(a[1])) under.set(a[1], []); under.get(a[1]).push(a); }
    const out = [], ids = new Set(TB_ADVANCEMENTS.map((a) => a[0]));
    const walk = (a) => { out.push(a); for (const c of under.get(a[0]) ?? []) walk(c); };
    for (const a of TB_ADVANCEMENTS) if (!ids.has(a[1])) walk(a);
    return out;
}
// a stand-in for the advancements screen: the tree's tasks in order, done or not
export function showAdvancements(player) {
    const done = advanced(player);
    const lines = treeOrder().map((a) => `${done.has(a[0]) ? "§a" : "§7"}${a[2]}§r §8- ${a[3]}`);
    new ActionFormData().title(`Trainers (${TB_ADVANCEMENTS.filter((a) => done.has(a[0])).length}/${TB_ADVANCEMENTS.length})`)
        .body(lines.join("\n")).button("Close").show(player).catch(() => { });
}

// --- the party, through the API -------------------------------------------------------------------------------------------
// each party member as the checks and the clones read it: pokemon.get's answer, with its form's types (species.get)
export async function partyOf(player) {
    const slots = (await ask("party.get", { player: player.id })) ?? [];
    const out = [];
    for (const s of slots) {
        try {
            const p = await ask("pokemon.get", { owner: player.id, pid: s.pid });
            const form = await formOf(p.species, p.form);
            out.push({ ...p, pid: s.pid, rental: !!s.rental, types: form?.types ?? species.get(p.species)?.types ?? [], labels: form?.labels ?? species.get(p.species)?.labels ?? [] });
        } catch (err) { }
    }
    return out;
}
// a party member as battle.start's spec (a rental clone keeps it whole)
export function specOf(p) {
    const spec = { species: p.species, level: p.level, moves: p.moves ?? [], ivs: p.ivs, evs: p.evs, shiny: !!p.shiny };
    for (const [k, v] of [["form", p.form], ["nature", p.nature], ["ability", p.ability], ["heldItem", p.heldItem], ["gender", p.gender === "female" ? "female" : p.gender ? "male" : null]]) if (v) spec[k] = v;
    return spec;
}

// --- the battle conditions (AbstractPokemonBattle) ----------------------------------------------------------------------
let typeList = [];
export function useTypes(types) { typeList = (types ?? []).filter((t) => t !== "???" && t !== "stellar"); }
// PokemonType's groups: a type alone, a type with "*" (alone or with any other), with "+" (with any other), or "*"/"+"
// on their own (any single type) and both (any two)
function typeGroup(rule) {
    const [a, b] = rule, wild = (x) => x === "*" || x === "+", all = typeList;
    if (b === undefined || b === null) return wild(a) ? all.map((t) => [t]) : [[a]];
    if (wild(a) && wild(b)) return all.flatMap((x) => all.filter((y) => y !== x).map((y) => [x, y]));
    const fixed = wild(a) ? b : a, mark = wild(a) ? a : b;
    if (!wild(a) && !wild(b)) return [[a, b]];
    const duals = all.filter((y) => y !== fixed).map((y) => [fixed, y]);
    return mark === "*" ? [...duals, [fixed]] : duals;
}
const key = (types) => [...types].sort().join("/");
// PokemonType.equals: either group holds the whole of the other
function sameType(x, y) {
    const gx = new Set(typeGroup(x).map(key)), gy = new Set(typeGroup(y).map(key));
    return [...gy].every((k) => gx.has(k)) || [...gx].every((k) => gy.has(k));
}
const typeText = (rule) => rule.map((t) => (t === "*" ? "ANY*" : t === "+" ? "ANY+" : t[0].toUpperCase() + t.slice(1))).join("/");
// isEqualPokemon: the same species (the Showdown string's, as toSpecies reads it) and, where one is named, the same form
function samePokemon(p, rule) {
    const name = String(rule.species ?? "").replace(/Galar-Zen|Paldea-Aqua|Paldea-Blaze|Paldea-Combat|Alola Bias|Galar Bias|Hisui Bias|Paldea Bias|Alola|Galar|Hisui|Paldea|Therian|Zen/g, "");
    const want = name.toLowerCase().replace(/[^a-z0-9_:]/g, "").split(":").pop();
    const have = nameOf(p.species).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (want !== have) return false;
    return !rule.form || (p.formName ?? "").toLowerCase() === String(rule.form).toLowerCase();
}
const normalise = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9_:]/g, "");
const itemId = (s) => (String(s).includes(":") ? String(s) : `cobblemon:${normalise(String(s).replace(/ /g, "_"))}`);
// the first rule the party breaks, as the mod's message, or null; level rules are skipped in a flat battle
export function brokenRule(trainer, party, flat) {
    const c = trainer.c ?? {};
    const levels = party.map((p) => p.level);
    if (!flat) {
        if (Math.max(...levels) > (c.maximum_party_level ?? 100)) return `Required maximum party level: ${c.maximum_party_level ?? 100}`;
        if (Math.min(...levels) < (c.minimum_party_level ?? 1)) return `Required minimum party level: ${c.minimum_party_level ?? 1}`;
    }
    if (party.length > (c.maximum_party_size ?? 6)) return `Required maximum party size: ${c.maximum_party_size ?? 6}`;
    if (party.length < (c.minimum_party_size ?? 1)) return `Required minimum party size: ${c.minimum_party_size ?? 1}`;
    const kinds = {
        type: { list: (p) => [p.types], match: (have, rule) => sameType(have, rule), show: typeText },
        ability: { list: (p) => [p.ability], match: (have, rule) => have === normalise(rule), show: (r) => r },
        held_item: { list: (p) => (p.heldItem ? [p.heldItem] : []), match: (have, rule) => have === itemId(rule), show: (r) => r },
        label: { list: (p) => [...(p.labels ?? [])], match: (have, rule) => have === rule, show: (r) => r },
        move: { list: (p) => p.moves ?? [], match: (have, rule) => have === normalise(rule), show: (r) => r },
        pokemon: { list: (p) => [p], match: (have, rule) => samePokemon(have, rule), show: (r) => `${r.species}${r.form ? ` ${r.form}` : ""}` },
    };
    const order = ["type", "ability", "held_item", "label", "move", "pokemon"], name = { held_item: "held item", pokemon: "Pokémon" };
    for (const k of order) {
        const missing = (c[`required_${k}`] ?? []).filter((rule) => !party.some((p) => kinds[k].list(p).some((have) => kinds[k].match(have, rule))));
        if (missing.length) return `Required ${name[k] ?? k}: ${missing.map(kinds[k].show).join(", ")}`;
    }
    for (const k of order) {
        const found = (c[`forbidden_${k}`] ?? []).filter((rule) => party.some((p) => kinds[k].list(p).some((have) => kinds[k].match(have, rule))));
        if (found.length) return `Forbidden ${name[k] ?? k}: ${found.map(kinds[k].show).join(", ")}`;
    }
    for (const k of order) {
        const allowed = c[`allowed_${k}`] ?? [];
        if (!allowed.length) continue;
        const outside = party.flatMap((p) => kinds[k].list(p)).filter((have) => !allowed.some((rule) => kinds[k].match(have, rule)));
        if (outside.length) return `Not allowed ${name[k] ?? k}: ${[...new Set(outside.map((h) => (k === "type" ? typeText(h) : k === "pokemon" ? nameOf(h.species) : h)))].join(", ")}`;
    }
    return null;
}

// --- starting a battle (TrainerBattle: NormalLevelBattle, RelativeLevelBattle, FlatLevelBattle) ---------------------------
const busyWith = new Map();   // trainer entity id -> player id, while they battle
const starting = new Set();   // player ids with a battle.start in flight
const fighting = new Map();   // player id -> the battle's trainer data, from battle.start until battle.ended
export function isBusy(e) { return busyWith.has(e?.id); }
function fail(player, text) { say(player, `§c${text}`); return false; }
async function inBattle(player) { return fighting.has(player.id) || starting.has(player.id); }
// /trainerbattle and a trainer used: the checks in AbstractPokemonBattle's order, then the battle
export async function startTrainerBattle(player, id, entity) {
    id = strip(id);
    const trainer = trainerOf(id);
    if (!trainer) return fail(player, "Unknown trainer");
    if (await inBattle(player)) return fail(player, "You are already in another Pokémon battle.");
    const h = history(player, id);
    if (trainer.nr && h.victory !== 0) return fail(player, "Rematch is not allowed.");
    const left = Math.max(0, (trainer.cd ?? 0) - Math.floor((Date.now() - h.timestamp) / 1000));
    if (left > 0) return fail(player, `Remaining cooldown: ${left} seconds`);
    starting.add(player.id);
    try {
        const party = await partyOf(player), able = party.filter((p) => !p.fainted);
        if (!able.length) return fail(player, "You have no Pokémon ready for battle.");
        const mode = trainer.l ?? "normal", flat = mode === "flat";
        const pivot = Math.max(0, ...party.map((p) => p.level));
        const team = teamOf(trainer, (m) => (flat ? FLAT_LEVEL : mode === "relative" ? pivot + m[1] : m[1]));
        if (!team.length) return fail(player, "The trainer has no Pokémon ready for battle.");
        const broken = brokenRule(trainer, party, flat);
        if (broken) return fail(player, broken);
        // FlatLevelBattle: the player's party cloned at 50 and healed (the core's swap), the trainer's at 50
        return await begin(player, id, trainer, team, entity, { rental: false, flat }, flat ? { level: FLAT_LEVEL } : undefined);
    } finally { starting.delete(player.id); }
}
// RentalBattle: exactly three rental Pokemon against a trainer with exactly three, all at 50 and healed
export async function startRentalBattle(player, id) {
    id = strip(id);
    const trainer = trainerOf(id);
    if (!trainer) return fail(player, "Unknown trainer");
    if (await inBattle(player)) return fail(player, "You are already in another Pokémon battle.");
    const mine = rentals.get(player.id) ?? [];
    if (mine.filter(Boolean).length !== RENTAL_COUNT) return fail(player, "You have no rental Pokémon.");
    const team = teamOf(trainer, () => RENTAL_LEVEL);
    if (team.length !== RENTAL_COUNT) return fail(player, "The trainer has no rental Pokémon.");
    starting.add(player.id);
    try { return await begin(player, id, trainer, team, null, { rental: true, flat: false }, { team: mine.map((s) => ({ ...s, level: RENTAL_LEVEL })) }); }
    finally { starting.delete(player.id); }
}
async function begin(player, id, trainer, team, entity, how, party) {
    const npc = entity?.isValid ? entity : null;
    // the trainer's side when no entity stands for it (the commands): the core's stand-in, 4 blocks ahead of the player
    const at = npc ? { ...npc.location } : { ...player.location }, dimension = (npc ?? player).dimension.id;
    const data = { tb: { id, entity: npc?.id ?? null, at, dimension, ...how }, ai: trainer.ai === "random" ? "random" : "gen5", team: how.rental ? team : undefined };
    if (npc) {
        busyWith.set(npc.id, player.id);
        try { npc.triggerEvent(`${NS}:busy`); } catch (err) { }
    }
    const args = { player: player.id, team, trainer: { name: trainerName(id), actor: api.id, data, format: trainer.f === "double" ? "doubles" : "singles", ...(npc ? { entity: npc.id } : {}) } };
    if (party) args.party = party;
    try {
        await ask("battle.start", args);
        fighting.set(player.id, data);
        return true;
    } catch (err) {
        // a battle that did not start (the player's Pokemon could not come out) leaves nothing behind
        if (npc) { busyWith.delete(npc.id); try { if (npc.isValid) npc.triggerEvent(`${NS}:free`); } catch (e) { } }
        if (err?.code === "busy") return fail(player, "You are already in another Pokémon battle.");
        return fail(player, err?.message ?? String(err));
    }
}

// --- the battle's end (BattleVictoryEventHandler, BattleFledEventHandler) -----------------------------------------------
function runCommands(player, commands) {
    const name = /\s/.test(player.name) ? `"${player.name}"` : player.name;
    for (const command of commands ?? []) {
        try { world.getDimension("overworld").runCommand(command.replace(/%player%/g, name)); } catch (err) { console.warn(`[cobblemontrainerbattle] command "${command}": ${err}`); }
    }
}
// battle.ended for a battle this pack is the actor of: the player's win or loss (the core puts a swapped party back)
export function battleEnded({ players, winners, trainer: t }) {
    const tb = t?.data?.tb, playerId = players?.[0];
    if (!tb || !playerId) return;
    fighting.delete(playerId);
    const player = world.getPlayers().find((p) => p.id === playerId);
    const trainer = trainerOf(tb.id), entity = tb.entity ? world.getEntity(tb.entity) : undefined;
    if (tb.entity) busyWith.delete(tb.entity);
    if (!player) { try { if (entity?.isValid) entity.triggerEvent(`${NS}:free`); } catch (err) { } return; }
    if ((winners ?? []).includes(playerId)) {
        if (tb.rental) {
            // RentalBattle: the trainer's three become tradable, the victory commands run
            tradables.set(player.id, (t.data.team ?? []).map((s) => ({ ...s })));
            runCommands(player, trainer?.v);
        } else {
            runCommands(player, trainer?.v);
            record(player, tb.id, "victory");
            checkAdvancements(player, "defeat");
        }
        // TrainerEntity.onPlayerVictory: its battle loot (a token half the times) and it goes; a mannequin stays
        if (entity?.isValid && entity.typeId === TRAINER) {
            const at = entity.location, dim = entity.dimension;
            if (Math.random() < 0.5) try { dim.spawnItem(new ItemStack(`${NS}:trainer_token`, 1), at); } catch (err) { }
            system.runTimeout(() => { try { if (entity.isValid) entity.remove(); } catch (err) { } }, 30);
        } else if (entity?.isValid) try { entity.triggerEvent(`${NS}:free`); } catch (err) { }
    } else {
        runCommands(player, trainer?.d);
        if (!tb.rental) record(player, tb.id, "defeat");
        if (entity?.isValid) try { entity.triggerEvent(`${NS}:free`); } catch (err) { }
    }
}
// TrainerBattleActor.getFleeDistance: 128 blocks from where the trainer stood, or another dimension, is a loss
const fled = new Set();
export function checkFlee() {
    for (const [playerId, data] of fighting) {
        const tb = data.tb, player = world.getPlayers().find((p) => p.id === playerId);
        if (!player || fled.has(playerId)) continue;
        try {
            const p = player.location, a = tb.at;
            if (player.dimension.id !== tb.dimension || Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) > FLEE_DISTANCE) {
                fled.add(playerId);
                ask("battle.end", { player: playerId, text: "§7You fled from the trainer. The battle is lost." }).catch(() => { }).finally(() => fled.delete(playerId));
            }
        } catch (err) { }
    }
}
export function onPlayerLeave(playerId) { fighting.delete(playerId); starting.delete(playerId); }

// --- the entities ---------------------------------------------------------------------------------------------------------
// a trainer or mannequin with no trainer yet: the one its name tag names (Bedrock's stand-in for the Trainer NBT of
// /summon), else a random one that may spawn (initialize)
export function onEntitySpawned(e) {
    if (e?.typeId !== TRAINER && e?.typeId !== MANNEQUIN) return;
    system.runTimeout(() => {
        if (!e.isValid || entityTrainer(e)) return;
        const named = strip(e.nameTag?.trim());
        if (named && trainerOf(named)) { setEntityTrainer(e, named); try { e.nameTag = ""; } catch (err) { } return; }
        const id = randomTrainer(spawnable);
        if (id) setEntityTrainer(e, id);
    }, 1);
}
// interactMob: a battle with its trainer, and the root advancement
export async function onInteract(player, e) {
    if (isBusy(e)) return;
    let id = entityTrainer(e);
    if (!id) { id = randomTrainer(spawnable); if (id) setEntityTrainer(e, id); }
    if (!id) return;
    if (await startTrainerBattle(player, id, e) && e.typeId === TRAINER) checkAdvancements(player, "interact");
}
// onDeath: a player's kill counts, and its battle ends as the player's loss
export function onTrainerDied(e, killer) {
    const id = entityTrainer(e);
    if (killer?.typeId === "minecraft:player" && id) { record(killer, id, "kill", false); checkAdvancements(killer, "kill"); }
    const playerId = busyWith.get(e.id);
    busyWith.delete(e.id);
    if (playerId && fighting.has(playerId)) ask("battle.end", { player: playerId, text: "§7The trainer is gone. The battle is over." }).catch(() => { });
}
// tryAttack: a trainer's hit gives a random status to a random healthy Pokemon of the player's without one
export async function onTrainerHit(player) {
    if (!settings.doTrainerApplyStatusCondition) return;
    const ready = (await partyOf(player)).filter((p) => !p.fainted && !p.status);
    if (!ready.length) return;
    const p = ready[Math.floor(Math.random() * ready.length)];
    await ask("pokemon.edit", { owner: player.id, pid: p.pid, set: { status: STATUSES[Math.floor(Math.random() * STATUSES.length)] } }).catch(() => { });
}
// TrainerTicket.useOnBlock: its trainer above the block, facing as the player does; spent unless in creative
export function useTicket(player, item, block) {
    const id = TB_TICKETS[item?.typeId];
    if (!id) return false;
    system.run(() => {
        let e;
        try { e = block.dimension.spawnEntity(TRAINER, { x: block.x + 0.5, y: block.y + 1, z: block.z + 0.5 }); } catch (err) { return; }
        setEntityTrainer(e, id);
        try { e.setRotation({ x: 0, y: player.getRotation().y }); } catch (err) { }
        if (player.getGameMode() === GameMode.Creative) return;
        const inv = player.getComponent("minecraft:inventory")?.container, slot = player.selectedSlotIndex, held = inv?.getItem(slot);
        if (held?.typeId !== item.typeId) return;
        if (held.amount > 1) { held.amount--; inv.setItem(slot, held); } else inv.setItem(slot);
    });
    return true;
}
export const isTicket = (id) => !!TB_TICKETS[id];
// VsSeeker.appendTooltip: the group it calls, in yellow
export function loreOf(id) { return TB_SEEKERS[id] ? [`§e${TB_SEEKERS[id][0]}`] : undefined; }
export function itemLore() { return Object.fromEntries(Object.keys(TB_SEEKERS).map((id) => [id, loreOf(id)])); }

// TrainerEntitySpawner: every interval, for each player carrying a VS Seeker and with fewer than the maximum trainers
// within 30 blocks, a trainer of a random carried seeker's group, 5 to 30 blocks off each way and up to 30 up or down,
// on solid ground in air, facing anywhere (50 tries)
function seekersOf(player) {
    const inv = player.getComponent("minecraft:inventory")?.container, out = [];
    for (let i = 0; i < (inv?.size ?? 0); i++) { const it = inv.getItem(i); if (it && TB_SEEKERS[it.typeId]) out.push(it.typeId); }
    return out;
}
function spawnSpot(player) {
    const base = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) }, dim = player.dimension;
    const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), sign = () => (Math.random() < 0.5 ? -1 : 1);
    for (let i = 0; i < 50; i++) {
        const at = { x: base.x + r(SPAWN_MIN, SPAWN_MAX) * sign(), y: base.y + r(-SPAWN_MAX, SPAWN_MAX), z: base.z + r(SPAWN_MIN, SPAWN_MAX) * sign() };
        try {
            const here = dim.getBlock(at), below = dim.getBlock({ ...at, y: at.y - 1 });
            if (here?.isAir && below && !below.isAir && !below.isLiquid && below.isSolid !== false) return at;
        } catch (err) { }
    }
    return null;
}
let spawnClock = 0;
export function tickSpawner() {
    spawnClock += 20;
    if (spawnClock < Math.max(1, settings.trainerSpawnIntervalInSeconds) * 20) return;
    spawnClock = 0;
    for (const player of world.getPlayers()) {
        try {
            const near = player.dimension.getEntities({ type: TRAINER, location: { x: player.location.x - SPAWN_MAX, y: player.location.y - SPAWN_MAX, z: player.location.z - SPAWN_MAX },
                                                        volume: { x: SPAWN_MAX * 2, y: SPAWN_MAX * 2, z: SPAWN_MAX * 2 } }).length;
            if (near >= settings.maximumTrainerCountPerPlayer) continue;
            const seekers = seekersOf(player);
            if (!seekers.length) continue;
            const [, prefix] = TB_SEEKERS[seekers[Math.floor(Math.random() * seekers.length)]];
            const id = randomTrainer((tid, t) => spawnable(tid, t) && (!prefix || tid.startsWith(prefix)));
            const at = id && spawnSpot(player);
            if (!at) continue;
            const e = player.dimension.spawnEntity(TRAINER, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
            setEntityTrainer(e, id);
            e.setRotation({ x: 0, y: Math.random() * 360 - 180 });
        } catch (err) { }
    }
}

// --- rental Pokemon (RentalPokemonStorage, TradablePokemonStorage: kept in memory, as the mod keeps them) ---------------
const rentals = new Map(), tradables = new Map();   // player id -> three battle.start specs
// PokemonSpecies.random().create(50): a random species at 50 with its moves there, random IVs, nature and ability (the
// gender the core rolls)
export async function randomSpec() {
    const all = speciesIds(), t = all[Math.floor(Math.random() * all.length)];
    const info = await formOf(t, null);
    const abilities = [...(info?.abilities ?? [])].map((a) => (typeof a === "string" ? a : a?.id)).filter(Boolean);
    const spec = { species: t, level: RENTAL_LEVEL, ivs: Object.fromEntries(STATS.map((s) => [s, roll31()])), evs: Object.fromEntries(STATS.map((s) => [s, 0])),
                   nature: NATURES[Math.floor(Math.random() * NATURES.length)] };
    if (abilities.length) spec.ability = abilities[Math.floor(Math.random() * abilities.length)];
    return spec;
}
// PokemonStatusPrinter: each one's species, ability, nature, moves, IVs and EVs
async function printSpecs(player, specs) {
    const ids = [...new Set(specs.flatMap((s) => s?.moves ?? []))];
    let moves = {};
    try { moves = ids.length ? (await ask("move.get", { moves: ids }))?.moves ?? {} : {}; } catch (err) { }
    const stats = (s = {}) => `HP ${s.hp ?? 0} / ATK ${s.atk ?? 0} / DEF ${s.def ?? 0} / SPA ${s.spa ?? 0} / SPD ${s.spd ?? 0} / SPE ${s.spe ?? 0}`;
    const word = (w) => (w ? w[0].toUpperCase() + w.slice(1) : "-");
    specs.forEach((s, i) => {
        say(player, `§e[${i + 1}] ${nameOf(s.species)}`);
        say(player, `Ability : ${word(s.ability)}`);
        say(player, `Nature : ${word(s.nature)}`);
        say(player, `Moves : ${(s.moves ?? []).map((m) => moves[m]?.name ?? m).join(" / ")}`);
        say(player, `IVs : ${stats(s.ivs)}`);
        say(player, `EVs : ${stats(s.evs)}`);
    });
}
export async function rentalCommand(player, action, playerSlot, trainerSlot) {
    const mine = rentals.get(player.id) ?? [], theirs = tradables.get(player.id) ?? [];
    switch (action) {
        case "random": {
            const specs = await Promise.all([randomSpec(), randomSpec(), randomSpec()]);
            rentals.set(player.id, specs); await printSpecs(player, specs); return;
        }
        case "clone": {
            const party = await partyOf(player);
            if (party.length < RENTAL_COUNT) { fail(player, `A minimum of ${RENTAL_COUNT} Pokémon is required.`); return; }
            const specs = party.slice(0, RENTAL_COUNT).map(specOf);
            rentals.set(player.id, specs); await printSpecs(player, specs); return;
        }
        case "trade": {
            if (!mine.filter(Boolean).length) { fail(player, "You have no rental Pokémon."); return; }
            if (!theirs.filter(Boolean).length) { fail(player, "You have no tradable Pokémon."); return; }
            const a = Math.floor(playerSlot ?? 0) - 1, b = Math.floor(trainerSlot ?? 0) - 1;
            if (!(a >= 0 && a < RENTAL_COUNT && b >= 0 && b < RENTAL_COUNT)) { fail(player, "Slots are 1 to 3."); return; }
            const given = mine[a], taken = theirs[b];
            mine[a] = taken; tradables.delete(player.id);
            say(player, `Traded ${nameOf(given?.species)} for ${nameOf(taken?.species)}.`);
            return;
        }
        case "showrental": if (!mine.filter(Boolean).length) fail(player, "You have no rental Pokémon."); else await printSpecs(player, mine); return;
        case "showtradable": if (!theirs.filter(Boolean).length) fail(player, "You have no tradable Pokémon."); else await printSpecs(player, theirs); return;
        case "clear": rentals.delete(player.id); tradables.delete(player.id); return;
    }
}
export const rentalsOf = (player) => rentals.get(player.id);
export const tradablesOf = (player) => tradables.get(player.id);

// --- /exportpokemon (ShowdownTeamExporter, CobblemonPokemonParser) ------------------------------------------------------
// The mod writes the party as Showdown JSON into the world folder; a Bedrock script can not write files, so the same
// JSON goes to the server's log and into a text box the player can copy from
export async function exportPokemon(player, viewer = player) {
    const team = (await partyOf(player)).map((p) => {
        const stats = (s = {}) => Object.fromEntries(STATS.map((k) => [k, s[k] ?? 0]));
        return { name: p.nickname || "", species: `cobblemon:${nameOf(p.species).toLowerCase().replace(/[^a-z0-9]/g, "")}`,
                 form: p.formName ?? "Normal", shiny: !!p.shiny, item: p.heldItem ?? "minecraft:air", ability: p.ability ?? "",
                 gender: p.gender === "male" ? "M" : p.gender === "female" ? "F" : "", nature: `cobblemon:${p.nature ?? "hardy"}`,
                 evs: stats(p.evs), ivs: stats(p.ivs), level: p.level, moves: p.moves ?? [] };
    });
    const json = JSON.stringify(team, null, 2);
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
    console.warn(`[cobblemontrainerbattle] showdown team ${player.name.toLowerCase()}_${stamp}.json:\n${json}`);
    say(viewer, `Exported ${player.name}'s Pokémon.`);
    new ModalFormData().title(`${player.name}'s Pokémon`).textField("Showdown team (JSON)", "", { defaultValue: JSON.stringify(team) }).show(viewer).catch(() => { });
}
