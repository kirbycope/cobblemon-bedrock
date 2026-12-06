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
 *   healed (flat). The trainer battles with the Generation 5 AI, or the random one.
 * - After it: the victory or defeat commands run as the server with %player% filled in, and the battle history
 *   (victories, defeats, kills and the time of the last) is kept per player and trainer (BattleHistoryStorage).
 *   Walking 128 blocks from the trainer, or to another dimension, loses the battle (BattleFledEventHandler).
 * - Rental battles: three rental Pokemon (random species, or clones of the party's first three) battle a trainer with
 *   exactly three, both sides at level 50 and healed; a win makes the trainer's three tradable for one of yours.
 * - The advancements (69, from the mod's generated ones) are kept per player, toasted and announced in chat.
 * - Commands (operators): /trainerbattle, /trainerbattleother, /rentalbattle, /rentalbattleother, /rentalpokemon,
 *   /exportpokemon, /exportpokemonother; the game rules are "/scriptevent cobblemon:trainerbattle_config".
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
const RENTAL_TAG = "cobblemon:tb_rental";       // a rental or flat-level clone sent out in a battle
const FLEE_DISTANCE = 128;                      // TrainerBattleActor.FLEE_DISTANCE_IN_BLOCKS
const RENTAL_LEVEL = 50, RENTAL_COUNT = 3, FLAT_LEVEL = 50;
const SPAWN_MIN = 5, SPAWN_MAX = 30;
const STATUSES = ["par", "brn", "frz", "slp", "psn", "tox"];
const ABSORB = { water: ["stormdrain", "waterabsorb", "dryskin"], electric: ["voltabsorb", "lightningrod", "motordrive"],
                 ground: ["levitate", "eartheater"], fire: ["wellbakedbody", "flashfire"], grass: ["sapsipper"] };

let api;
export function init(deps) { api = deps; }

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

// --- a trainer's team, as the battle's specs (ShowdownPokemonParser) ----------------------------------------------------
const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
const roll31 = () => Math.floor(Math.random() * 32);
function speciesList() { return Object.keys(api.POKEMON).filter((t) => api.POKEMON[t]?.stats); }
// one member at a level: the moves it was given (create(50)'s, its last four level-up moves to 50, when none were), the
// IVs and EVs the file sets (a stat it leaves out keeps create's roll), gender (else the species' ratio), shiny and form
function memberSpec(m, level) {
    let [t, , nature, ability, moves, ivs, evs, held, gender, shiny, form] = m;
    if (t === "random") { const all = speciesList(); t = all[Math.floor(Math.random() * all.length)]; form = null; }
    const info = api.POKEMON[t];
    if (!info) return null;
    const known = (moves ?? []).filter((id) => api.MOVES[id]);
    const stats = (given, roll) => Object.fromEntries(STATS.map((k, i) => [k, given === 0 ? 0 : given[i] ?? roll()]));
    const ratio = info.maleRatio ?? 0.5;
    const female = gender === "F" ? true : gender === "M" || gender === "N" ? false : ratio >= 0 && Math.random() >= ratio;
    return { t, lv: Math.max(1, Math.min(100, level)), moves: moves ? known : api.movesAt(info, 50).slice(-4), nature: nature && api.NATURES[nature] ? nature : undefined,
             ability: ability && api.ABILITY_NAMES[ability] ? ability : undefined, ivs: stats(ivs, roll31), evs: stats(evs, () => 0),
             held: held ?? undefined, female, shiny: !!shiny, form: form ?? null };
}
// the team at its levels: a member that is no Pokemon here is left out (PokemonParseException)
function teamOf(trainer, levelOf) { return trainer.m.map((m) => memberSpec(m, levelOf(m))).filter(Boolean); }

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
    api.hudToast(player, a[7], "Advancement Made!", a[2], 100);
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
// a stand-in for the advancements screen: the tree's tasks in order, done or not
// the tree's order, as the advancements screen lays it out: each task, then the ones under it
function treeOrder() {
    const under = new Map();
    for (const a of TB_ADVANCEMENTS) { if (!under.has(a[1])) under.set(a[1], []); under.get(a[1]).push(a); }
    const out = [], ids = new Set(TB_ADVANCEMENTS.map((a) => a[0]));
    const walk = (a) => { out.push(a); for (const c of under.get(a[0]) ?? []) walk(c); };
    for (const a of TB_ADVANCEMENTS) if (!ids.has(a[1])) walk(a);
    return out;
}
export function showAdvancements(player) {
    const done = advanced(player);
    const lines = treeOrder().map((a) => `${done.has(a[0]) ? "§a" : "§7"}${a[2]}§r §8- ${a[3]}`);
    new ActionFormData().title(`Trainers (${TB_ADVANCEMENTS.filter((a) => done.has(a[0])).length}/${TB_ADVANCEMENTS.length})`)
        .body(lines.join("\n")).button("Close").show(player).catch(() => { });
}

// --- the battle conditions (AbstractPokemonBattle) ----------------------------------------------------------------------
const TYPE_LIST = () => Object.keys(api.TYPES ?? {}).filter((t) => t !== "???" && t !== "stellar");
// PokemonType's groups: a type alone, a type with "*" (alone or with any other), with "+" (with any other), or "*"/"+"
// on their own (any single type) and both (any two)
function typeGroup(rule) {
    const [a, b] = rule, wild = (x) => x === "*" || x === "+", all = TYPE_LIST();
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
// Species.getLabels for the labels Cobblemon gives that this pack knows: legendary, mythical, ultra_beast and the generation
const GENS = [151, 251, 386, 493, 649, 721, 809, 905, 1025];
function labelsOf(e) {
    const info = api.POKEMON[e.typeId] ?? {}, n = Number((e.typeId.match(/p(\d{4})/) ?? [])[1] ?? 0), out = new Set();
    if (info.legendary) out.add("legendary");
    if (info.mythical) out.add("mythical");
    if (info.ultraBeast) out.add("ultra_beast");
    const gen = GENS.findIndex((top) => n <= top);
    if (n && gen >= 0) out.add(`gen${gen + 1}`);
    return out;
}
// isEqualPokemon: the same species (the Showdown string's, as toSpecies reads it) and, where one is named, the same form
function samePokemon(e, rule) {
    const name = String(rule.species ?? "").replace(/Galar-Zen|Paldea-Aqua|Paldea-Blaze|Paldea-Combat|Alola Bias|Galar Bias|Hisui Bias|Paldea Bias|Alola|Galar|Hisui|Paldea|Therian|Zen/g, "");
    const want = name.toLowerCase().replace(/[^a-z0-9_:]/g, "").split(":").pop();
    const have = (api.POKEMON[e.typeId]?.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (want !== have) return false;
    return !rule.form || (api.formName(e) ?? "").toLowerCase() === String(rule.form).toLowerCase();
}
// the party as the checks see it: each member's types, labels, held item, ability and moves
function partyFacts(party) {
    return party.map((e) => ({ e, types: api.typesOf(e), labels: labelsOf(e), held: api.heldOf(e), ability: api.abilityOf(e), moves: api.moveIdsOf(e), level: api.levelOf(e) }));
}
const normalise = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9_:]/g, "");
const itemId = (s) => (String(s).includes(":") ? String(s) : `cobblemon:${normalise(String(s).replace(/ /g, "_"))}`);
// the first rule the party breaks, as the mod's message, or null; level rules are skipped in a flat battle
function brokenRule(trainer, party, flat) {
    const c = trainer.c ?? {}, facts = partyFacts(party);
    const levels = facts.map((f) => f.level);
    if (!flat) {
        if (Math.max(...levels) > (c.maximum_party_level ?? 100)) return `Required maximum party level: ${c.maximum_party_level ?? 100}`;
        if (Math.min(...levels) < (c.minimum_party_level ?? 1)) return `Required minimum party level: ${c.minimum_party_level ?? 1}`;
    }
    if (party.length > (c.maximum_party_size ?? 6)) return `Required maximum party size: ${c.maximum_party_size ?? 6}`;
    if (party.length < (c.minimum_party_size ?? 1)) return `Required minimum party size: ${c.minimum_party_size ?? 1}`;
    const kinds = {
        type: { list: (f) => [f.types], match: (have, rule) => sameType(have, rule), show: typeText },
        ability: { list: (f) => [f.ability], match: (have, rule) => have === normalise(rule), show: (r) => r },
        held_item: { list: (f) => (f.held ? [f.held] : []), match: (have, rule) => have === itemId(rule), show: (r) => r },
        label: { list: (f) => [...f.labels], match: (have, rule) => have === rule, show: (r) => r },
        move: { list: (f) => f.moves, match: (have, rule) => have === normalise(rule), show: (r) => r },
        pokemon: { list: (f) => [f.e], match: (have, rule) => samePokemon(have, rule), show: (r) => `${r.species}${r.form ? ` ${r.form}` : ""}` },
    };
    const order = ["type", "ability", "held_item", "label", "move", "pokemon"], name = { held_item: "held item", pokemon: "Pokémon" };
    for (const k of order) {
        const missing = (c[`required_${k}`] ?? []).filter((rule) => !facts.some((f) => kinds[k].list(f).some((have) => kinds[k].match(have, rule))));
        if (missing.length) return `Required ${name[k] ?? k}: ${missing.map(kinds[k].show).join(", ")}`;
    }
    for (const k of order) {
        const found = (c[`forbidden_${k}`] ?? []).filter((rule) => facts.some((f) => kinds[k].list(f).some((have) => kinds[k].match(have, rule))));
        if (found.length) return `Forbidden ${name[k] ?? k}: ${found.map(kinds[k].show).join(", ")}`;
    }
    for (const k of order) {
        const allowed = c[`allowed_${k}`] ?? [];
        if (!allowed.length) continue;
        const outside = facts.flatMap((f) => kinds[k].list(f)).filter((have) => !allowed.some((rule) => kinds[k].match(have, rule)));
        if (outside.length) return `Not allowed ${name[k] ?? k}: ${[...new Set(outside.map((h) => (k === "type" ? typeText(h) : k === "pokemon" ? api.POKEMON[h.typeId]?.name : h)))].join(", ")}`;
    }
    return null;
}

// --- starting a battle (TrainerBattle: NormalLevelBattle, RelativeLevelBattle, FlatLevelBattle) ---------------------------
const busyWith = new Map();   // trainer entity id -> player id, while they battle
export function isBusy(e) { return busyWith.has(e?.id); }
// the trainer's side when no entity stands for it (the commands): Java falls back to the player, here a point 4 blocks
// ahead of the player, so its Pokemon come out facing them
function standIn(player) {
    const v = player.getViewDirection(), len = Math.hypot(v.x, v.z) || 1, at = player.location;
    const location = { x: at.x + (v.x / len) * 4, y: at.y, z: at.z + (v.z / len) * 4 };
    return { id: `tb:${player.id}`, isValid: true, location, dimension: player.dimension, standIn: true, getHeadLocation: () => ({ ...location, y: location.y + 1.6 }) };
}
function fail(player, text) { try { player.sendMessage(`§c${text}`); } catch (err) { } return false; }
// /trainerbattle and a trainer used: the checks in AbstractPokemonBattle's order, then the battle
export function startTrainerBattle(player, id, entity) {
    id = strip(id);
    const trainer = trainerOf(id);
    if (!trainer) return fail(player, "Unknown trainer");
    if (api.inBattle(player)) return fail(player, "You are already in another Pokémon battle.");
    const h = history(player, id);
    if (trainer.nr && h.victory !== 0) return fail(player, "Rematch is not allowed.");
    const left = Math.max(0, (trainer.cd ?? 0) - Math.floor((Date.now() - h.timestamp) / 1000));
    if (left > 0) return fail(player, `Remaining cooldown: ${left} seconds`);
    const party = api.summaryParty(player), able = party.filter((e) => !api.isFainted(e));
    if (!able.length) return fail(player, "You have no Pokémon ready for battle.");
    const mode = trainer.l ?? "normal", flat = mode === "flat";
    const pivot = Math.max(0, ...party.map((e) => api.levelOf(e)));
    const team = teamOf(trainer, (m) => (flat ? FLAT_LEVEL : mode === "relative" ? pivot + m[1] : m[1]));
    if (!team.length) return fail(player, "The trainer has no Pokémon ready for battle.");
    const broken = brokenRule(trainer, party, flat);
    if (broken) return fail(player, broken);
    // FlatLevelBattle: the player's party cloned at 50 and healed, the trainer's at 50
    if (flat && !swapIn(player, party.map((e) => cloneRecord(api.recordOf(e), FLAT_LEVEL)))) return fail(player, "You have no Pokémon ready for battle.");
    return begin(player, id, trainer, team, entity, { rental: false, flat });
}
// RentalBattle: exactly three rental Pokemon against a trainer with exactly three, all at 50 and healed
export function startRentalBattle(player, id) {
    id = strip(id);
    const trainer = trainerOf(id);
    if (!trainer) return fail(player, "Unknown trainer");
    if (api.inBattle(player)) return fail(player, "You are already in another Pokémon battle.");
    const mine = rentals.get(player.id) ?? [];
    if (mine.filter(Boolean).length !== RENTAL_COUNT) return fail(player, "You have no rental Pokémon.");
    const team = teamOf(trainer, () => RENTAL_LEVEL);
    if (team.length !== RENTAL_COUNT) return fail(player, "The trainer has no rental Pokémon.");
    if (!swapIn(player, mine.map((rec) => cloneRecord(rec, RENTAL_LEVEL)))) return fail(player, "You have no rental Pokémon.");
    return begin(player, id, trainer, team, null, { rental: true, flat: false });
}
function begin(player, id, trainer, team, entity, how) {
    const npc = entity?.isValid ? entity : standIn(player);
    const at = { ...npc.location }, dimension = npc.dimension.id;
    const data = { name: trainerName(id), preset: true, tb: { id, entity: entity?.isValid ? entity : null, at, dimension, team, ...how }, tbAi: trainer.ai === "random" ? "random" : "gen5" };
    if (entity?.isValid) {
        busyWith.set(entity.id, player.id);
        try { entity.triggerEvent(`${NS}:busy`); } catch (err) { }
    }
    if (trainer.f === "double") api.startDoubleBattle(player, npc, team, data, 2);
    else api.startTeamBattle(player, npc, team, data);
    // a battle that did not start (the player's Pokemon could not come out) leaves nothing behind
    system.runTimeout(() => {
        const battle = api.battleOf(player);
        if (battle?.gym?.tb?.id === id) return;
        if (entity?.isValid) { busyWith.delete(entity.id); try { entity.triggerEvent(`${NS}:free`); } catch (err) { } }
        swapOut(player.id);
    }, 20);
    return true;
}

// --- the swapped party: rental and flat-level battles fight with clones, never the player's own Pokemon ----------------
// The player's party slots are put aside in memory and the clones take their place for the battle; the party is not
// saved while they do, so the stored party is the player's own throughout, and a reload mid-battle simply finds it
const swapped = new Map();   // player id -> the party slots put aside
function cloneRecord(rec, level) {
    const r = JSON.parse(JSON.stringify(rec));
    const info = api.POKEMON[r.t];
    r.lv = level; r.xp = api.expFor(info?.expGroup ?? "medium_fast", level); r.hp = 1; r.f = false;
    r.k ??= {};
    delete r.k["cobblemon:status"];
    return r;
}
function swapIn(player, recs) {
    if (swapped.has(player.id) || !recs.length) return false;
    api.recallAll(player);
    swapped.set(player.id, api.swapParty(player.id, recs.map((rec) => ({ pid: `tb${api.newPid()}`, rec, out: null }))));
    return true;
}
function swapOut(playerId) {
    const slots = swapped.get(playerId);
    if (!slots) return;
    swapped.delete(playerId);
    // the clones still out go, and the player's own party comes back as it was
    for (const slot of api.partyOf(playerId)) {
        if (!slot.out) continue;
        try { const e = world.getEntity(slot.out); if (e?.isValid) e.remove(); } catch (err) { }
    }
    api.restoreParty(playerId, slots);
}
// a clone left in the world by a reload mid-battle
export function onEntityLoaded(e) { if (e?.hasTag?.(RENTAL_TAG)) system.run(() => { try { if (e.isValid) e.remove(); } catch (err) { } }); }
export function tagSentOut(player, e) { if (swapped.has(player.id)) try { e.addTag(RENTAL_TAG); } catch (err) { } }
export function swappedFor(player) { return swapped.has(player?.id); }

// --- the battle's AI (BattleAIFactory: "random", else Generation5AI) -----------------------------------------------------
function gen5Effectiveness(type, defTypes, ability) {
    if (ABSORB[type]?.includes(ability)) return 0;
    let m = 1;
    for (const d of defTypes) m *= api.effectiveness(type, [d]);
    // Generation5AI checks Wonder Guard per defending type, against exactly super effective
    if (ability === "wonderguard" && defTypes.some((d) => api.effectiveness(type, [d]) !== 2)) return 0;
    return m;
}
function gen5Damage(a, d, move) {
    if (!move.power || move.category === "Status") return 0;
    const physical = move.category === "Physical";
    const base = ((2 * a.level / 5) * move.power * ((physical ? a.stats.atk : a.stats.spa) / Math.max(1, physical ? d.stats.def : d.stats.spd))) / 50 + 2;
    return gen5Effectiveness(move.type, d.info.types, d.ability) * (a.info.types.includes(move.type) ? 1.5 : 1)
        * (physical && a.status === "brn" ? 0.5 : 1) * (Math.random() * 0.15 + 0.85) * base;
}
// a move: any that would knock the player's Pokemon out, at random among them, else the most damaging; the random AI
// picks any usable move. Neither switches by choice nor uses an item
export function foeAction(battle) {
    const g = battle.gym, foe = battle.foe, ally = battle.ally;
    g.turns++;
    const usable = foe.moves.filter((m) => api.canPick(foe, m));
    if (!usable.length) return api.STRUGGLE;
    if (g.tbAi === "random" || !ally) return usable[Math.floor(Math.random() * usable.length)];
    const scored = usable.map((m) => [m, gen5Damage(foe, ally, m)]);
    const killing = scored.filter(([, dmg]) => dmg >= ally.hp);
    if (killing.length) return killing[Math.floor(Math.random() * killing.length)][0];
    return scored.reduce((b, s) => (s[1] > b[1] ? s : b))[0];
}
// a forced switch: the bench Pokemon whose best move hits the player's hardest by power and type alone; the random AI
// any of them
export function forcedSwitch(battle, left) {
    if (battle.gym.tbAi === "random" || !battle.ally) return left[Math.floor(Math.random() * left.length)];
    const opp = battle.ally.info.types;
    const best = ([p]) => Math.max(0, ...p.spec.moves.map((id) => api.MOVES[id]).filter(Boolean)
        .map((m) => (m.power ?? 0) * opp.reduce((x, t) => x * api.effectiveness(m.type, [t]), 1)));
    return left.reduce((b, c) => (best(c) > best(b) ? c : b));
}

// --- the battle's end (BattleVictoryEventHandler, BattleFledEventHandler) -----------------------------------------------
function runCommands(player, commands) {
    const name = /\s/.test(player.name) ? `"${player.name}"` : player.name;
    for (const command of commands ?? []) {
        try { world.getDimension("overworld").runCommand(command.replace(/%player%/g, name)); } catch (err) { console.warn(`[cobblemon] Trainer Battle command "${command}": ${err}`); }
    }
}
// the battle is over: the player's win or loss, then the swapped party back
export function battleEnded(battle) {
    const g = battle.gym, tb = g?.tb, player = battle.player;
    if (!tb) return;
    const trainer = trainerOf(tb.id), entity = tb.entity, playerId = battle.playerId ?? player.id;
    if (entity) busyWith.delete(entity.id);
    try {
        if (g.won) {
            if (tb.rental) {
                // RentalBattle: the trainer's three become tradable, the victory commands run
                tradables.set(player.id, tb.team.map((spec) => api.specRecord(spec)));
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
    } finally { swapOut(playerId); }
}
// TrainerBattleActor.getFleeDistance: 128 blocks from where the trainer stood, or another dimension, is a loss
export function checkFlee() {
    for (const battle of api.allBattles()) {
        const tb = battle.gym?.tb;
        if (!tb || battle.tbFled) continue;
        try {
            const p = battle.player.location, a = tb.at;
            if (battle.player.dimension.id !== tb.dimension || Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) > FLEE_DISTANCE) {
                battle.tbFled = true;
                api.endBattle(battle, "§7You fled from the trainer. The battle is lost.");
            }
        } catch (err) { }
    }
}
// a player who leaves mid-battle gets their own party back before it is saved
export function onPlayerLeave(playerId) { swapOut(playerId); }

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
export function onInteract(player, e) {
    if (isBusy(e)) return;
    let id = entityTrainer(e);
    if (!id) { id = randomTrainer(spawnable); if (id) setEntityTrainer(e, id); }
    if (!id) return;
    if (startTrainerBattle(player, id, e) && e.typeId === TRAINER) checkAdvancements(player, "interact");
}
// onDeath: a player's kill counts, and its battle ends as the player's loss
export function onTrainerDied(e, killer) {
    const id = entityTrainer(e);
    if (killer?.typeId === "minecraft:player" && id) { record(killer, id, "kill", false); checkAdvancements(killer, "kill"); }
    const playerId = busyWith.get(e.id);
    busyWith.delete(e.id);
    const battle = playerId && api.allBattles().find((b) => b.player.id === playerId && b.gym?.tb);
    if (battle) api.endBattle(battle, "§7The trainer is gone. The battle is over.");
}
// tryAttack: a trainer's hit gives a random status to a random healthy Pokemon of the player's without one
export function onTrainerHit(player) {
    if (!settings.doTrainerApplyStatusCondition) return;
    const ready = api.summaryParty(player).filter((e) => !api.isFainted(e) && !api.statusOf(e));
    if (!ready.length) return;
    const e = ready[Math.floor(Math.random() * ready.length)];
    api.setStatus(e, STATUSES[Math.floor(Math.random() * STATUSES.length)]);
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
const rentals = new Map(), tradables = new Map();   // player id -> three party records
// PokemonSpecies.random().create(50): a random species at 50 with its moves there, random IVs, nature, ability and gender
function randomRecord() {
    const all = speciesList(), t = all[Math.floor(Math.random() * all.length)], info = api.POKEMON[t];
    const rec = api.recordFor(t, { level: RENTAL_LEVEL });
    rec.k ??= {};
    rec.k["cobblemon:ivs"] = JSON.stringify(Object.fromEntries(STATS.map((s) => [s, roll31()])));
    rec.k["cobblemon:evs"] = JSON.stringify(Object.fromEntries(STATS.map((s) => [s, 0])));
    const natures = Object.keys(api.NATURES);
    rec.k["cobblemon:nature"] = natures[Math.floor(Math.random() * natures.length)];
    const abilities = info.abilities?.length ? info.abilities : [info.ability].filter(Boolean);
    if (abilities.length) rec.k["cobblemon:ability"] = abilities[Math.floor(Math.random() * abilities.length)];
    const ratio = info.maleRatio ?? 0.5;
    rec.k["cobblemon:gender"] = ratio < 0 ? "genderless" : Math.random() < ratio ? "male" : "female";
    return rec;
}
// PokemonStatusPrinter: each one's species, ability, nature, moves, IVs and EVs
function printRecords(player, recs) {
    recs.forEach((rec, i) => {
        const k = rec.k ?? {}, info = api.POKEMON[rec.t] ?? {};
        const stats = (raw) => { let s = {}; try { s = JSON.parse(raw ?? "{}"); } catch (err) { } return `HP ${s.hp ?? 0} / ATK ${s.atk ?? 0} / DEF ${s.def ?? 0} / SPA ${s.spa ?? 0} / SPD ${s.spd ?? 0} / SPE ${s.spe ?? 0}`; };
        let moves = [];
        try { moves = JSON.parse(rec.mv ?? "[]"); } catch (err) { }
        player.sendMessage(`§e[${i + 1}] ${info.name ?? rec.t}`);
        player.sendMessage(`Ability : ${api.ABILITY_NAMES[k["cobblemon:ability"]] ?? k["cobblemon:ability"] ?? "-"}`);
        player.sendMessage(`Nature : ${k["cobblemon:nature"] ? k["cobblemon:nature"][0].toUpperCase() + k["cobblemon:nature"].slice(1) : "-"}`);
        player.sendMessage(`Moves : ${moves.map((m) => api.MOVES[m]?.name ?? m).join(" / ")}`);
        player.sendMessage(`IVs : ${stats(k["cobblemon:ivs"])}`);
        player.sendMessage(`EVs : ${stats(k["cobblemon:evs"])}`);
    });
}
export function rentalCommand(player, action, playerSlot, trainerSlot) {
    const mine = rentals.get(player.id) ?? [], theirs = tradables.get(player.id) ?? [];
    switch (action) {
        case "random": {
            const recs = [randomRecord(), randomRecord(), randomRecord()];
            rentals.set(player.id, recs); printRecords(player, recs); return;
        }
        case "clone": {
            const party = api.summaryParty(player);
            if (party.length < RENTAL_COUNT) { fail(player, `A minimum of ${RENTAL_COUNT} Pokémon is required.`); return; }
            const recs = party.slice(0, RENTAL_COUNT).map((e) => JSON.parse(JSON.stringify(api.recordOf(e))));
            rentals.set(player.id, recs); printRecords(player, recs); return;
        }
        case "trade": {
            if (!mine.filter(Boolean).length) { fail(player, "You have no rental Pokémon."); return; }
            if (!theirs.filter(Boolean).length) { fail(player, "You have no tradable Pokémon."); return; }
            const a = Math.floor(playerSlot ?? 0) - 1, b = Math.floor(trainerSlot ?? 0) - 1;
            if (!(a >= 0 && a < RENTAL_COUNT && b >= 0 && b < RENTAL_COUNT)) { fail(player, "Slots are 1 to 3."); return; }
            const given = mine[a], taken = theirs[b];
            mine[a] = taken; tradables.delete(player.id);
            player.sendMessage(`Traded ${api.POKEMON[given?.t]?.name ?? "?"} for ${api.POKEMON[taken?.t]?.name ?? "?"}.`);
            return;
        }
        case "showrental": if (!mine.filter(Boolean).length) fail(player, "You have no rental Pokémon."); else printRecords(player, mine); return;
        case "showtradable": if (!theirs.filter(Boolean).length) fail(player, "You have no tradable Pokémon."); else printRecords(player, theirs); return;
        case "clear": rentals.delete(player.id); tradables.delete(player.id); return;
    }
}

// --- /exportpokemon (ShowdownTeamExporter, CobblemonPokemonParser) ------------------------------------------------------
// The mod writes the party as Showdown JSON into the world folder; a Bedrock script can not write files, so the same
// JSON goes to the server's log and into a text box the player can copy from
export function exportPokemon(player, viewer = player) {
    const team = api.summaryParty(player).map((e) => {
        const stats = (raw) => { let s = {}; try { s = JSON.parse(raw ?? "{}"); } catch (err) { } return Object.fromEntries(STATS.map((k) => [k, s[k] ?? 0])); };
        const gender = api.genderOf(e);
        return { name: api.nicknameOf(e) || "", species: `cobblemon:${(api.POKEMON[e.typeId]?.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
                 form: api.formName(e) ?? "Normal", shiny: api.isShiny(e), item: api.heldOf(e) ?? "minecraft:air", ability: api.abilityOf(e) ?? "",
                 gender: gender === "male" ? "M" : gender === "female" ? "F" : "", nature: `cobblemon:${api.natureOf(e) ?? "hardy"}`,
                 evs: stats(api.prop(e, "cobblemon:evs")), ivs: stats(api.prop(e, "cobblemon:ivs")), level: api.levelOf(e),
                 moves: api.moveIdsOf(e) };
    });
    const json = JSON.stringify(team, null, 2);
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
    console.warn(`[cobblemon] Trainer Battle showdown team ${player.name.toLowerCase()}_${stamp}.json:\n${json}`);
    viewer.sendMessage(`Exported ${player.name}'s Pokémon.`);
    new ModalFormData().title(`${player.name}'s Pokémon`).textField("Showdown team (JSON)", "", { defaultValue: JSON.stringify(team) }).show(viewer).catch(() => { });
}
