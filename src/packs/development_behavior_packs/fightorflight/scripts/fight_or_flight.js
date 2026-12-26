// Cobblemon Fight or Flight Reborn (https://modrinth.com/mod/cobblemon-fight-or-flight-reborn), LyquidQrystal's
// continuation of rufia's Cobblemon Fight or Flight, MIT: wild Pokemon fight back or run, and Pokemon fight outside
// battle with their own stats and moves. Ported from its source (0.11.4) at its default settings
// (fight_or_flight_data.js, which port.py's create_fight_or_flight reads from the mod's config models and data packs).
//
// - FOFAggressionCalculator and getFightOrFlightCoefficient: each wild Pokemon's aggression, from its stats, level,
//   nature, size, the light (Dark and Ghost types) and an Intimidate-like ability among the owned Pokemon near it, with
//   the always/never lists, alphas always aggressive and the Deep Dark peaceful.
// - Provoked (hurt by any living thing, or broken out of a ball: failed_capture_counted_as_provocation), one at level 5
//   or more with aggression at least neutral_threshold (20) fights whoever did it while they are within 20 blocks
//   (PokemonUtils.shouldFightTarget); one below it runs, but only while its health is full (stop_running_after_hurt), so
//   a hit Pokemon stands its ground and a failed capture sends it off. An angry one cannot be caught
//   (aggressive_pokemon_catchable false): the ball drops. It cries and shows angry particles while it is angry.
// - Owned Pokemon (all of them, force_enable_defend_owner) fight what hurt them, what hurt their trainer and what their
//   trainer last hurt (PokemonHelpOwnerSensor, for 60 seconds), never a player, another player's Pokemon, a villager
//   or a wild shiny.
// - The attack (updateAttackMode): an owned Pokemon uses its first move, in melee for a physical move (or a special
//   contact one) and from range for a special one (or a physical range one); a status move does not attack. A wild one
//   strikes in melee with base_power 60, except an alpha whose Special Attack beats its Attack, which shoots and uses
//   its first move (wild_alpha_can_use_move, wild_alpha_ranged_attack).
// - The damage (PokemonAttackEffect.calculatePokemonDamage): move power over 40 times up to max_bonus_from_stat (4) by
//   the attacking stat, with STAB, type effectiveness (also against mobs: undead immune to Poison, arthropods Bug, water
//   hurting water-sensitive mobs double, fire a tenth to fire-immune ones), held items and abilities, Strength and
//   Weakness, clamped to 1 to 50 (1.2 to 60 for an owned Pokemon). A Pokemon takes up to 16 percent less by its better
//   defence (19.2 owned; PokemonEntityMixin.hurtDamageTweak).
// - The timing (calculateAttackTime): a melee strike every 1.4 seconds; a shot every 1 to 3 seconds by distance, its
//   move charging for two thirds of a second first (base_move_duration 20: charge at a third, fire at two thirds).
// - The move effects (fof_move_data, activate_move_effect): status and stat effects as Minecraft effects (a lowered
//   Defence as resistance_weakened), drain and recoil, the charge and recharge moves' doubled wait, the hazards.
// - The move a Pokemon fights with (currentMove): its first until the Poke Staff picks another, each move keeping its own
//   cooldown; a wild alpha picks one at random every 5 seconds (wildRandomMove) and says so to players near it.
// - The attacks by move (pokemonPerformRangedAttack, pokemonAttack, FOFPokemonMeleeTask): arrows (two for Dragon Darts,
//   two to five for Pin Missile and the like), bullets that burst, homing bullets, beams, sound and magic attacks that
//   land at once, storms and whirlpools at the target, charges, Quick Attack's dash, Earthquake around itself, Explosion,
//   the switch moves that bring it back, and Spikes, Stealth Rock and Sticky Web on the ground.
// - Held items and abilities out of battle: Leftovers, Black Sludge and Sticky Barb every 5 seconds, Rocky Helmet,
//   Rough Skin and Iron Barbs, Emergency Exit, Klutz.
// - Experience and EVs (FOFExpCalculator, shareYield): a wild Pokemon that dies after a player's Pokemon hurt it pays
//   half of a battle's experience, shared among those that hurt it, and evolving by using a move counts these moves.
// - The Poke Staff (PokeStaff): picks the move and gives orders (move, hold position, attack, auto battle) to the
//   selected party Pokemon; the Oran Lucky Egg counts as a Lucky Egg here.
// - Every setting can be changed with /scriptevent fightorflight:config <setting> <value>, the port's settings file.
// In its own pack it reads Cobblemon's Pokemon through the cobblemon-api (main.js keeps a view of each one from
// pokemon.get_many), and the core leaves fighting outside battle to it (rule.combat).
// Not ported: the taunt that turns a mob against a Pokemon (no script can choose a mob's target; the mod's own taunt
// has no move data and is off for wild Pokemon), and scoreboard teams in the friendly fire rules (Bedrock has none).
import { DimensionTypes, world, system, EntityDamageCause, MolangVariableMap } from "@minecraft/server";
import { FOF, FOF_MOVES, FOF_VISUAL, FOF_MOVE_EFFECTS, FOF_TYPE_DATA, FOF_ABILITY_TRIGGERS } from "./fight_or_flight_data.js";
import { tr, keyed, join } from "./text.js";

let D = null;   // main.js's views of Cobblemon's Pokemon and data, and its requests to the core
export function initFightOrFlight(deps) { D = deps; }

const set = (list) => new Set(list ?? []);
const MV = {};   // each move list of the move settings, as a set
let MOLD_BREAKERS = new Set(), MOLD_BREAKER_MOVES = new Set();
function rebuildLists() {
    for (const k of Object.keys(MV)) delete MV[k];
    for (const [k, v] of Object.entries(FOF_MOVES)) if (Array.isArray(v)) MV[k] = set(v);
    for (const k of Object.keys(FOF_VISUAL)) if (Array.isArray(FOF_VISUAL[k])) MV[`visual_${k}`] = set(FOF_VISUAL[k]);
    MOLD_BREAKERS = new Set(FOF.mold_breaker_like_ablilities ?? []); MOLD_BREAKER_MOVES = new Set(FOF_MOVES.mold_breaker_like_moves ?? []);
}
rebuildLists();

// --- the settings (the mod's config screens), kept as a world property of the changes -------------------------------
// "/scriptevent fightorflight:config" lists what was changed, "<setting>" shows one, "<setting> <value>" sets it (true or
// false, a number, or a list separated by commas), "reset [setting]" puts one or all back
const SETTINGS = { common: FOF, moves: FOF_MOVES, visual: FOF_VISUAL };
const DEFAULTS = JSON.parse(JSON.stringify(SETTINGS));
const CONFIG = "fightorflight:config";
function settingGroup(key) { for (const [group, o] of Object.entries(SETTINGS)) if (Object.prototype.hasOwnProperty.call(o, key)) return group; return undefined; }
export function parseSetting(key, text) {
    const group = settingGroup(key);
    if (!group) throw new Error(`there is no setting "${key}"`);
    const def = DEFAULTS[group][key], t = String(text ?? "").trim();
    if (typeof def === "boolean") { if (!/^(true|false)$/i.test(t)) throw new Error(`${key} takes true or false`); return /^true$/i.test(t); }
    if (typeof def === "number") { const n = Number(t); if (t === "" || !Number.isFinite(n)) throw new Error(`${key} takes a number`); return n; }
    if (Array.isArray(def)) return t === "" || t === "[]" ? [] : t.split(",").map((s) => s.trim()).filter(Boolean);
    return t;
}
// the defaults, then the changes on top, and the move lists built again
export function applySettings(changes) {
    for (const [group, o] of Object.entries(SETTINGS)) for (const k of Object.keys(o)) o[k] = JSON.parse(JSON.stringify(DEFAULTS[group][k]));
    for (const [k, v] of Object.entries(changes ?? {})) { const g = settingGroup(k); if (g) SETTINGS[g][k] = v; }
    rebuildLists();
}
function savedChanges() { try { return JSON.parse(world.getDynamicProperty(CONFIG) ?? "{}"); } catch (err) { return {}; } }
const show = (v) => (Array.isArray(v) ? (v.length ? v.join(",") : "(none)") : String(v));
export function configure(message, changes = savedChanges(), save = (c) => world.setDynamicProperty(CONFIG, JSON.stringify(c))) {
    const [key, ...rest] = String(message ?? "").trim().split(/\s+/).filter(Boolean);
    if (!key || key === "list") {
        const keys = Object.keys(changes);
        return keys.length ? `Fight or Flight settings changed: ${keys.map((k) => `${k}=${show(changes[k])}`).join(", ")}` : "Fight or Flight: every setting is at its default.";
    }
    if (key === "reset") {
        if (rest[0]) { if (!settingGroup(rest[0])) return `Fight or Flight: there is no setting "${rest[0]}".`; delete changes[rest[0]]; }
        else for (const k of Object.keys(changes)) delete changes[k];
        save(changes); applySettings(changes);
        return rest[0] ? `Fight or Flight: ${rest[0]} is back to ${show(DEFAULTS[settingGroup(rest[0])][rest[0]])}.` : "Fight or Flight: every setting is back to its default.";
    }
    const group = settingGroup(key);
    if (!group) return `Fight or Flight: there is no setting "${key}".`;
    if (!rest.length) return `Fight or Flight: ${key} is ${show(SETTINGS[group][key])} (default ${show(DEFAULTS[group][key])}).`;
    let value;
    try { value = parseSetting(key, rest.join(" ")); } catch (err) { return `Fight or Flight: ${err.message}.`; }
    if (JSON.stringify(value) === JSON.stringify(DEFAULTS[group][key])) delete changes[key]; else changes[key] = value;
    save(changes); applySettings(changes);
    return `Fight or Flight: ${key} is now ${show(value)}.`;
}
const ATTACK_RADIUS = 16;   // PokemonUtils.getAttackRadius
const REFRESH_RATE = 1200;   // PokemonHelpOwnerSensor: the trainer's last target is kept 60 seconds
const WATER_SENSITIVE = set(["minecraft:enderman", "minecraft:blaze", "minecraft:snow_golem", "minecraft:strider"]);   // LivingEntity.isSensitiveToWater
// Java's entity type tags fof_type_data names, as Bedrock families or ids
const TAG_MEMBERS = {
    "minecraft:undead": { family: "undead" }, "minecraft:arthropod": { family: "arthropod" },
    "minecraft:freeze_hurts_extra_types": { ids: set(["minecraft:strider", "minecraft:blaze", "minecraft:magma_cube"]) },
    "minecraft:freeze_immune_entity_types": { ids: set(["minecraft:stray", "minecraft:polar_bear", "minecraft:snow_golem", "minecraft:wither"]) },
};
// PokemonAttackEffect.getParticleFromType, in Bedrock's particles
const TYPE_PARTICLE = {
    fire: "minecraft:basic_flame_particle", ice: "minecraft:snowflake_particle", poison: "minecraft:sculk_charge_pop_particle",
    psychic: "cobblemon:fof_psychic", fairy: "minecraft:cherry_leaves_particle", fighting: "minecraft:critical_hit_emitter",
    ground: "minecraft:basic_smoke_particle", rock: "minecraft:basic_smoke_particle", steel: "minecraft:wax_particle",
    ghost: "minecraft:soul_particle", dark: "minecraft:sculk_soul_particle", electric: "minecraft:electric_spark_particle",
    bug: "minecraft:spore_blossom_shower_particle", grass: "minecraft:villager_happy", dragon: "minecraft:dragon_breath_trail",
    flying: "minecraft:white_smoke_particle", water: "minecraft:water_splash_particle", normal: "minecraft:critical_hit_emitter",
};
// PokemonAttackEffect.getTypeEnhancingItem
const TYPE_ITEM = {
    fire: "charcoal", ice: "never_melt_ice", poison: "poison_barb", psychic: "twisted_spoon", fairy: "fairy_feather",
    fighting: "black_belt", steel: "metal_coat", ghost: "spell_tag", dark: "black_glasses", ground: "soft_sand", rock: "hard_stone",
    electric: "magnet", bug: "silver_powder", grass: "miracle_seed", dragon: "dragon_fang", flying: "sharp_beak", water: "mystic_water",
    normal: "silk_scarf",
};

// --- who a Pokemon is ---------------------------------------------------------------------------------------------
function variantOf(e) { try { return e.getComponent("minecraft:variant")?.value ?? 0; } catch (err) { return 0; } }
export function infoOf(e) { return D.infoOf(e); }
export function levelOf(e) { return D.prop(e, D.LEVEL) ?? infoOf(e)?.level ?? 1; }
export function statsFor(e) { return D.statsOf(e); }
export function owned(e) { return D.owned(e); }
function ability(e) { return D.prop(e, "cobblemon:ability") ?? infoOf(e)?.ability ?? ""; }
// FOFHeldItemManager.canUse: the item held, unless held items are off or the Pokemon has Klutz
function held(e) { return !FOF.can_use_held_item || ability(e) === "klutz" ? "" : D.prop(e, "cobblemon:held") ?? ""; }
const holds = (e, item) => held(e).endsWith(item);
function types(e) { return infoOf(e)?.types ?? []; }
function speciesName(e) { return String(D.POKEMON[e.typeId]?.name ?? "").toLowerCase(); }
const widthOf = (e) => Math.min(3, Math.max(0.3, D.POKEMON[e?.typeId]?.width ?? 0.6));
export function moveIds(e) {
    let ids;
    try { ids = JSON.parse(D.prop(e, D.MOVESET) ?? "null"); } catch (err) { }
    if (!Array.isArray(ids)) ids = D.movesAt(e);
    return ids.filter((m) => D.MOVES[m]);
}
// the move it fights with (PokemonInterface.getCurrentMove): the one the Poke Staff or an alpha's switch chose, while
// it still knows it, else the first of its move set (owned Pokemon and alphas use moves; other wild ones do not)
const MOVE_PROP = "fightorflight:move";
export function firstMove(e) { const id = moveIds(e)[0]; return id ? { id, ...D.MOVES[id] } : null; }
export function currentMove(e) {
    const ids = moveIds(e), chosen = D.prop(e, MOVE_PROP);
    const id = ids.includes(chosen) ? chosen : ids[0];
    return id ? { id, ...D.MOVES[id] } : null;
}
export function canUseMove(e) { return owned(e) || (FOF.wild_alpha_can_use_move && D.isAlpha(e)) || FOF.wild_pokemon_can_use_move; }
function isAlive(e) {
    if (!e?.isValid) return false;
    try { return (e.getComponent("minecraft:health")?.currentValue ?? 1) > 0; } catch (err) { return true; }
}
function dist(a, b) { return Math.hypot(a.location.x - b.location.x, a.location.y - b.location.y, a.location.z - b.location.z); }
// in a battle, or a raid boss (raid_dens.js), which stays where its den put it
function busy(e) { try { return !!e.getProperty("cobblemon:battle") || !!e.hasTag?.("cobblemonraiddens:boss"); } catch (err) { return false; } }

// --- FOFAggressionCalculator ----------------------------------------------------------------------------------------
export const aggressiveValue = () => 100 + FOF.aggressive_threshold;
export const neutralValue = () => (FOF.neutral_threshold + FOF.aggressive_threshold) * 0.5;
export const peacefulValue = () => -100 - Math.abs(FOF.neutral_threshold);
export function atkDefTerm(stats, level) { return ((stats.atk + stats.spa) - (stats.def + stats.spd)) / level * FOF.aggression_atk_def_dif_base_value; }
export function levelTerm(level) { return FOF.aggression_level_base_value * FOF.aggression_level_multiplier * level / 100; }
export function natureTerm(nature) {
    const n = String(nature ?? "").toLowerCase();
    const m = FOF.more_aggressive_nature.includes(n) ? FOF.more_aggressive_nature_multiplier : FOF.aggressive_nature.includes(n) ? FOF.aggressive_nature_multiplier
        : FOF.peaceful_nature.includes(n) ? FOF.peaceful_nature_multiplier : FOF.more_peaceful_nature.includes(n) ? FOF.more_peaceful_nature_multiplier : 0;
    return m * FOF.aggression_nature_base_value;
}
export function sizeTerm(category) {
    if (FOF.size_S_cobblemon_sizer.includes(category)) return FOF.aggression_size_S_value;
    if (FOF.size_L_cobblemon_sizer.includes(category)) return FOF.aggression_size_L_value;
    return FOF.aggression_size_M_value;
}
// Dark and Ghost types at light level 7 or less are more aggressive, at 12 or more less (getRawBrightness: the block
// light or the sky's, darkened by night)
export function darknessTerm(typeList, light) {
    const counts = (FOF.ghost_light_level_aggro && typeList.includes("ghost")) || (FOF.dark_light_level_aggro && typeList.includes("dark"));
    if (!counts || light === undefined) return 0;
    return light <= 7 ? FOF.aggression_light_level_base_value : light >= 12 ? -FOF.aggression_light_level_base_value : 0;
}
function lightAt(e) {
    const at = { x: Math.floor(e.location.x), y: Math.floor(e.location.y), z: Math.floor(e.location.z) };
    try {
        const block = e.dimension.getLightLevel?.(at), sky = e.dimension.getSkyLightLevel?.(at);
        if (block === undefined && sky === undefined) return undefined;
        // skyDarken: 11 at midnight, 0 by day (Level.updateSkyBrightness)
        const t = world.getTimeOfDay(), night = t >= 13000 && t <= 23000;
        return Math.max(block ?? 0, (sky ?? 0) - (night ? 11 : 0));
    } catch (err) { return undefined; }
}
function intimidated(e) {
    const abilities = set(FOF.aggro_reducing_abilities);
    let near = [];
    try { near = e.dimension.getEntities({ families: ["owned"], location: e.location, maxDistance: 13 }); } catch (err) { }
    return near.some((o) => o.id !== e.id && Math.abs(o.location.x - e.location.x) <= 9 && Math.abs(o.location.y - e.location.y) <= 9
        && Math.abs(o.location.z - e.location.z) <= 9 && abilities.has(ability(o)));
}
export function calc(e) {
    const level = levelOf(e);
    return atkDefTerm(statsFor(e), level) + darknessTerm(types(e), lightAt(e)) + (intimidated(e) ? FOF.aggression_intimidation_base_value : 0)
        + levelTerm(level) + natureTerm(D.effectiveNature(e)) + sizeTerm(D.sizeCategory(e));
}
// CobblemonFightOrFlight.getFightOrFlightCoefficient
export function coefficient(e) {
    if (!FOF.do_pokemon_attack) return peacefulValue();
    const name = speciesName(e);
    if (FOF.alpha_always_aggressive && D.isAlpha(e)) return aggressiveValue();
    if (FOF.never_aggro.includes(name) || FOF.always_flee.includes(name)) return peacefulValue();
    const aspects = D.aspectsOf(e);
    if (FOF.always_aggro.includes(name) || aspects.some((a) => FOF.always_aggro_aspects.includes(a)) || e.location.y < FOF.always_aggro_below) return aggressiveValue();
    let biome;
    try { biome = e.dimension.getBiome(e.location)?.id; } catch (err) { }
    if (biome && FOF.peaceful_biome.includes(biome)) return peacefulValue();
    if (biome && FOF.neutral_biome.includes(biome)) return neutralValue();
    if (biome && FOF.aggressive_biome.includes(biome)) return aggressiveValue();
    return calc(e);
}

// --- who it may fight (PokemonUtils.shouldFightTarget, TargetingWhitelist, tryToAvoidWildShiny) ------------------------
function whitelisted(e, target) {
    const list = [...FOF.all_pokemon_targeting_whitelist, ...(owned(e) ? FOF.player_owned_pokemon_targeting_whitelist : FOF.wild_pokemon_targeting_whitelist)];
    return list.includes(target.typeId);
}
function shouldered(e) {
    try { if (e.getComponent("minecraft:riding")?.entityRidingOn) return true; } catch (err) { }
    return false;
}
export function mayTarget(e, target) {
    if (!isAlive(target) || target.id === e.id || whitelisted(e, target) || target.dimension.id !== e.dimension.id) return false;
    if (target.typeId === "minecraft:player") {
        try { const mode = target.getGameMode?.(); if (mode === "Creative" || mode === "Spectator" || mode === "creative" || mode === "spectator") return false; } catch (err) { }
    }
    if (owned(e)) {
        if (target.typeId === "minecraft:player" && !FOF.do_player_pokemon_attack_other_players) return false;
        if (D.POKEMON[target.typeId]) {
            const theirs = D.prop(target, D.OWNER);
            if (theirs !== undefined && (theirs === D.prop(e, D.OWNER) || !FOF.do_player_pokemon_attack_other_player_pokemon)) return false;
            if (theirs === undefined && FOF.not_attacking_wild_shiny && D.isShiny(target)) return false;
        }
    }
    return true;
}
export function shouldFight(e, target) {
    if (levelOf(e) < FOF.minimum_attack_level || !target || !mayTarget(e, target) || busy(e) || D.prop(e, D.FAINTED)) return false;
    if (owned(e)) return FOF.do_pokemon_defend_owner && !shouldered(e);
    return coefficient(e) >= FOF.neutral_threshold && dist(e, target) <= 20;
}
// PokemonUtils.shouldAvoid: a wild Pokemon below the neutral threshold runs, while its health is full
export function shouldAvoid(e) {
    if (owned(e) || busy(e)) return false;
    if (FOF.stop_running_after_hurt) {
        try { const h = e.getComponent("minecraft:health"); if (h && h.currentValue < h.effectiveMax) return false; } catch (err) { }
    }
    if (FOF.always_flee.includes(speciesName(e))) return true;
    return coefficient(e) < FOF.neutral_threshold;
}

// --- the attack mode (updateAttackMode) and the move it uses -----------------------------------------------------
const isPhysical = (m) => m?.category === "Physical", isSpecial = (m) => m?.category === "Special";
function physicalRange(id) { return ["single_bullet_moves", "multiple_bullet_moves", "physical_single_arrow_moves", "delayed_aoe_at_target_position", "multiple_arrow_moves", "double_arrow_moves"].some((k) => MV[k]?.has(id)); }
// isActiveChargeMove: a charge move (wide ones too, Surf and Muddy Water) dashes while move effects are on, and is
// always a contact move
export function isChargeMove(m) { return !!m && FOF.activate_move_effect && (MV.charge_moves.has(m.id) || MV.wide_charge_moves.has(m.id)); }
export function isMeleeMove(m) { return !!m && ((isPhysical(m) && !physicalRange(m.id)) || (isSpecial(m) && MV.special_contact_moves.has(m.id)) || isChargeMove(m)); }
export function isRangeMove(m) { return !!m && !isChargeMove(m) && ((isPhysical(m) && physicalRange(m.id)) || (isSpecial(m) && !MV.special_contact_moves.has(m.id))); }
// 0 cannot attack, 1 melee, 2 range; and the move it attacks with (null for a wild Pokemon's plain strike)
export function attackMode(e) {
    const move = currentMove(e), stats = statsFor(e);
    const wildRange = !owned(e) && !(stats.atk > stats.spa) && (FOF.wild_pokemon_ranged_attack || (FOF.wild_alpha_ranged_attack && D.isAlpha(e)));
    if (owned(e)) {
        if (!move) return { mode: 1, move: null };
        return { mode: isMeleeMove(move) ? 1 : isRangeMove(move) ? 2 : 0, move };
    }
    const useMove = canUseMove(e) && move;
    if (useMove) return { mode: wildRange && isRangeMove(move) ? 2 : 1, move };
    return { mode: wildRange ? 2 : 1, move: null };
}

// --- type effectiveness (TypeEffectiveness) ------------------------------------------------------------------------
function tagMatches(tag, target) {
    const m = TAG_MEMBERS[tag];
    if (!m) return false;
    if (m.ids) return m.ids.has(target.typeId);
    try { return target.matches({ families: [m.family] }); } catch (err) { return false; }
}
function customData(target) {
    return FOF_TYPE_DATA.filter((d) => (d.ids.includes("any") || d.ids.includes(target.typeId)) && (!d.tags.length || d.tags.some((t) => tagMatches(t, target))));
}
// the stage count against a list of defending types: +1 a weakness, -1 a resistance, and no effect at all
export function stageAgainst(attackType, defTypes) {
    let stage = 0, none = false;
    for (const t of defTypes) {
        const m = D.TYPES[t]?.[attackType];
        if (m === 0) none = true; else if (m > 1) stage += 1; else if (m !== undefined && m < 1) stage -= 1;
    }
    return { stage, none };
}
export function resultOf({ stage, none }) {
    if (none) return FOF.no_effect_multiplier;
    return stage > 0 ? Math.pow(FOF.super_effective_multiplier, stage) : stage < 0 ? Math.pow(FOF.not_very_effective_multiplier, -stage) : 1;
}
export function effectiveness(e, target, attackType) {
    const pokemon = !!D.POKEMON[target.typeId];
    if (pokemon && !FOF.type_effectiveness_between_pokemon) return 1;
    const data = pokemon || !FOF.use_custom_type_effectiveness ? [] : customData(target);
    const defTypes = pokemon ? types(target) : [...new Set(data.flatMap((d) => d.types))];
    const eff = stageAgainst(attackType, defTypes);
    for (const d of data) {
        if (d.weak.includes(attackType)) eff.stage += 1;
        if (d.resist.includes(attackType)) eff.stage -= 1;
        if (d.immune.includes(attackType)) eff.none = true;
    }
    let result = resultOf(eff);
    const ab = ability(e);
    if (eff.stage < 0 && ab === "tintedlens") result *= 2;
    if (eff.stage > 0 && ab === "neuroforce") result *= 1.25;
    if (pokemon && eff.stage < 1 && ability(target) === "wonderguard" && !FOF.mold_breaker_like_ablilities.includes(ab)) eff.none = true;
    return eff.none ? FOF.no_effect_multiplier : result;
}
// extraDamageFromEntityFeature: water on a water-sensitive mob, fire on a fire-immune one, else the type chart
function entityFeature(e, target, attackType) {
    if (!D.POKEMON[target.typeId]) {
        if (attackType === "water" && WATER_SENSITIVE.has(target.typeId)) return FOF.water_type_super_effective_dmg_multiplier;
        let fireImmune = false;
        try { fireImmune = !!target.getComponent("minecraft:fire_immune"); } catch (err) { }
        if (attackType === "fire" && fireImmune) return FOF.fire_type_no_effect_dmg_multiplier;
    }
    return effectiveness(e, target, attackType);
}

// --- the damage (PokemonAttackEffect.calculatePokemonDamage) -------------------------------------------------------
function effectLevel(e, id) { try { const x = e.getEffect(id); return x ? x.amplifier + 1 : 0; } catch (err) { return 0; } }
export function mobEffectBoost(strength, weakness) { return strength * 3 - weakness * 4; }
function sheerForceActive(e, move) { return ability(e) === "sheerforce" && !!move && (FOF_MOVE_EFFECTS[move.id] ?? []).some((x) => x.sheer); }
export function offensiveAbility(ab, move, power, type, melee, sheer) {
    const name = move?.id ?? "";
    if (sheer) return 1.3;
    if (power <= 61 && ab === "technician") return 1.5;
    if (ab === "reckless") return 1.2;
    if (ab === "strongjaw" && MV.biting_moves.has(name)) return 1.5;
    if (ab === "ironfist" && MV.punching_moves.has(name)) return 1.2;
    if (ab === "megalauncher" && MV.pulse_moves.has(name)) return 1.5;
    if (ab === "sharpness" && MV.slicing_moves.has(name)) return 1.5;
    if (ab === "punkrock" && MV.sound_based_moves.has(name)) return 1.5;
    const typed = { fire: ["firemane"], water: ["waterbubble"], dragon: ["dragonsmaw"], rock: ["rocketpayload"], steel: ["steelworker", "steelyspirit"] }[type];
    if (typed?.includes(ab)) return 1.5;
    if (type === "electric" && ab === "transistor") return 1.3;
    if (melee && ab === "toughclaw") return 1.3;
    return 1;
}
export function heldMultiplier(item, move, type) {
    const id = String(item).replace(/^cobblemon:/, "");
    if (!id) return 1;
    if (id === "life_orb") return 1.3;
    if (move && isPhysical(move)) { if (id === "muscle_band") return 1.1; if (id === "choice_band") return 1.5; }
    if (move && isSpecial(move)) { if (id === "wise_glasses") return 1.1; if (id === "choice_specs") return 1.5; }
    if (type && TYPE_ITEM[type] === id) return 1.2;
    return 1;
}
// the pieces of calculatePokemonDamage a test can check without a world: the attacking stat, the move's power, the
// multiplier and the boost, clamped
export function damageFormula({ attack, special, power, multiplier, boost, ranged, ownedBy }) {
    const maxStat = special ? FOF.maximum_special_attack_stat : FOF.maximum_attack_stat;
    const attackModifier = FOF.max_bonus_from_stat * Math.sqrt(Math.min(attack, maxStat) / maxStat);
    const moveModifier = power / 40 * FOF_MOVES.move_power_multiplier;
    const own = ownedBy ? (ranged ? [FOF.minimum_ranged_attack_damage_player, FOF.maximum_ranged_attack_damage_player] : [FOF.minimum_attack_damage_player, FOF.maximum_attack_damage_player]) : [1, 1];
    const min = (ranged ? FOF.minimum_ranged_attack_damage : FOF.minimum_attack_damage) * own[0];
    const max = (ranged ? FOF.maximum_ranged_attack_damage : FOF.maximum_attack_damage) * own[1];
    return Math.min(max, Math.max(min, multiplier * (moveModifier * attackModifier + boost)));
}
// PokemonAttackEffect.modifyElementalTypeByAbility: the type a move is treated as everywhere (damage, STAB, type
// effectiveness, particles, effects). Normalize makes every move Normal, Liquid Voice a sound move Water, and the -ate
// abilities a Normal move their type
const ATE = { refrigerate: "ice", galvanize: "electric", pixilate: "fairy", aerilate: "flying", dragonize: "dragon" };
export function moveType(e, move) {
    if (!move) return types(e)[0];
    const a = ability(e);
    if (a === "normalize") return "normal";
    if (a === "liquidvoice" && MV.sound_based_moves.has(move.id)) return "water";
    if (move.type === "normal" && ATE[a]) return ATE[a];
    return move.type;
}
// multiplierFromTypeChangingAbility: 1.2 times the power for an -ate ability's Normal move, and, as the mod has it, for
// Normalize on a move that was not Normal already
export function typeChangePower(e, move) {
    if (!move) return 1;
    const a = ability(e);
    if (move.type !== "normal") return a === "normalize" ? 1.2 : 1;
    return ATE[a] ? 1.2 : 1;
}
// --- defensive ability triggers (fof_ability_trigger, AbilityTriggerManager) ------------------------------------------
// The defender's reaction to a hit of a type or move: a Pokemon's by its ability, any other mob's by its entity type.
// Flash Fire, Volt Absorb and the like are no-effect hits that strengthen or heal it; Dry Skin takes a quarter more
// from Fire; Justified, Rattled and the rest only react. Mold Breaker, Turboblaze, Teravolt and three moves get past
// the ones marked ignoredByMoldBreaker (all of the mod's own)
const TRIGGERS_BY_ABILITY = new Map(), TRIGGERS_BY_ENTITY = new Map();
for (const t of FOF_ABILITY_TRIGGERS) {
    for (const a of t.abilities) { if (!TRIGGERS_BY_ABILITY.has(a)) TRIGGERS_BY_ABILITY.set(a, []); TRIGGERS_BY_ABILITY.get(a).push(t); }
    for (const id of t.entities) { if (!TRIGGERS_BY_ENTITY.has(id)) TRIGGERS_BY_ENTITY.set(id, []); TRIGGERS_BY_ENTITY.get(id).push(t); }
}
const normName = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function triggersFor(e, victim, type, moveId) {
    if (!FOF.activate_defensive_trigger || !victim) return [];
    const list = D.POKEMON[victim.typeId] ? TRIGGERS_BY_ABILITY.get(normName(ability(victim))) : TRIGGERS_BY_ENTITY.get(victim.typeId);
    if (!list) return [];
    const mold = MOLD_BREAKERS.has(normName(ability(e))) || MOLD_BREAKER_MOVES.has(moveId);
    const t = normName(type), m = normName(moveId);
    return list.filter((x) => !(x.moldBreaker && mold) && (!x.types.length || x.types.includes(t)) && (!x.moves.length || x.moves.includes(m)));
}
function triggerMultiplier(x) {
    switch (x.mode) {
        case "super": return FOF.super_effective_multiplier;
        case "notvery": return FOF.not_very_effective_multiplier;
        case "none_effect": return FOF.no_effect_multiplier;
        case "custom": return Math.max(0, x.value);
        default: return 1;
    }
}
// damageMultiplier: every matching trigger's multiplied together, a no-effect one alone deciding
export function defensiveMultiplier(e, victim, type, moveId) {
    let m = 1;
    for (const x of triggersFor(e, victim, type, moveId)) {
        const one = triggerMultiplier(x);
        if (one === FOF.no_effect_multiplier) return one;
        m *= one;
    }
    return m;
}
// onMoveHit: the matching triggers' effects, once per hit that landed (and an immunity's even when it did not)
export function onMoveHit(e, victim, type, moveId, landed) {
    const matched = triggersFor(e, victim, type, moveId);
    if (!matched.length) return;
    const negated = matched.some((x) => triggerMultiplier(x) <= 0);
    if (!landed && !negated) return;
    for (const x of matched) {
        if (!landed && triggerMultiplier(x) > 0) continue;
        for (const fx of x.effects) {
            const who = fx.target === "attacker" ? e : victim;
            if (!isAlive(who)) continue;
            if (fx.kind === "effect") addEffect(who, fx.effect, fx.ticks, fx.amplifier);
            else { try { const h = who.getComponent("minecraft:health"); h?.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + (fx.fraction > 0 ? h.effectiveMax * fx.fraction : fx.amount))); } catch (err) { } }
        }
    }
}
export function damage(e, target, move, ranged) {
    const stats = statsFor(e), mine = owned(e);
    const special = move ? isSpecial(move) : ranged;   // a plain wild strike uses Attack, a plain wild shot Special Attack
    const power = move ? (move.power ?? 0) * typeChangePower(e, move) : FOF_MOVES.base_power;
    const type = move ? moveType(e, move) : null;
    if (move && move.category === "Status") return 0;
    const attackType = type ?? types(e)[0];
    const stab = type && types(e).includes(type) ? (ability(e) === "adaptability" ? 2 : 1.5) : 1;
    const defAbility = D.POKEMON[target.typeId] && type === "fire" && ability(target) === "waterbubble" ? 0.6667 : 1;
    let multiplier = stab * entityFeature(e, target, attackType) * (FOF.can_use_held_item && FOF.can_use_held_item_damage_influencing ? heldMultiplier(held(e), move, type) : 1)
        * offensiveAbility(ability(e), move, power, type, !ranged, sheerForceActive(e, move)) * defAbility
        * (mine ? (ranged ? FOF.ranged_attack_damage_player : FOF.attack_damage_player) : 1) * defensiveMultiplier(e, target, attackType, move?.id ?? "");
    if (move && (MV.single_beam_moves.has(move.id) || MV.sound_based_moves.has(move.id) || MV.magic_attack_moves.has(move.id))) multiplier *= FOF_MOVES.indirect_attack_move_power_multiplier;
    return damageFormula({ attack: special ? stats.spa : stats.atk, special, power, multiplier, boost: mobEffectBoost(effectLevel(e, "strength"), effectLevel(e, "weakness")), ranged, ownedBy: mine });
}
// PokemonEntityMixin.hurtDamageTweak: the share of a hit a Pokemon shrugs off by its better defence (Special Defence
// raised 30 percent by an Assault Vest)
export function reductionShare(def, spd, isOwned, assaultVest = false) {
    const best = Math.max(def, Math.floor(spd * (assaultVest ? 1.3 : 1)));
    const most = FOF.max_damage_reduction_multiplier * (isOwned ? FOF.max_damage_reduction_multiplier_player : 1);
    return most * Math.min(FOF.max_damage_reduction_multiplier, best / FOF.defense_stat_limit * FOF.max_damage_reduction_multiplier);
}
// calculateAttackTime: the ticks to the next attack
export function attackTime(melee, distance) {
    const f = melee ? 0.2 : distance / ATTACK_RADIUS;
    const [lo, hi] = melee ? [FOF.minimum_melee_attack_interval, FOF.maximum_melee_attack_interval] : [FOF.minimum_ranged_attack_interval, FOF.maximum_ranged_attack_interval];
    return Math.floor(20 * (lo + (hi - lo) * f));
}
// PokemonUtils.calculateExtraSpeed: how much faster a Pokemon runs while fighting or fleeing, by its Speed
export function extraSpeed(spe) { return FOF.minimum_movement_speed + (FOF.maximum_movement_speed - FOF.minimum_movement_speed) * (spe / FOF.speed_stat_limit); }

// --- move effects (MoveData, applyBeforeUseEffect, applyPostEffect) ------------------------------------------------
const EFFECT_SECONDS = (level) => Math.max(Math.floor(level / 20), 1) + 7;   // MoveData.calculateEffectDuration
function addEffect(target, id, ticks, amplifier) { try { target.addEffect(id, Math.max(1, Math.round(ticks)), { amplifier, showParticles: true }); } catch (err) { } }
export function applyEffect(e, target, x) {
    const chance = x.chance * (ability(e) === "serenegrace" ? 2 : 1);
    if (x.kind !== "misc" && (Math.random() >= chance || (ability(e) === "sheerforce" && x.sheer))) return;
    const who = x.target === "self" ? e : target;
    if (!who?.isValid) return;
    const secs = EFFECT_SECONDS(levelOf(e));
    if (x.kind === "status") {
        let name = x.name;
        if (name === "direclaw") name = ["poison", "paralysis", "sleep"][Math.floor(Math.random() * 3)];
        if (name === "triattack") name = ["burn", "paralysis", "freeze"][Math.floor(Math.random() * 3)];
        if (name === "poison") addEffect(who, "poison", secs * 30, 0);
        else if (name === "badly_poison") addEffect(who, "poison", secs * 30, 1);
        else if (name === "sleep" || name === "freeze") { addEffect(who, "slowness", secs * 25, 2); addEffect(who, "mining_fatigue", secs * 25, 1); }
        else if (name === "paralysis") { addEffect(who, "slowness", secs * 30, 0); addEffect(who, "mining_fatigue", secs * 30, 0); }
        else if (name === "burn") { addEffect(who, "weakness", secs * 30, 0); try { who.setOnFire(Math.ceil(secs * 30 / 20), true); } catch (err) { } }
        else if (name === "flinch") { addEffect(who, "slowness", 60, 1); addEffect(who, "mining_fatigue", 60, 0); }
        else if (name === "confusion") addEffect(who, "nausea", secs * 30, 0);
    } else if (x.kind === "stat") {
        const ticks = secs * 20, s = x.stage ?? 0, up = s > 0 && s < 7, down = s < 0 && s > -7;
        const amp = up ? s - 1 : -s - 1;
        const map = { attack: ["strength", "weakness"], special_attack: ["strength", "weakness"], defense: ["resistance", "resistance_weakened"],
            special_defense: ["resistance", "resistance_weakened"], speed: ["speed", "slowness"], accuracy: [null, "blindness"] }[x.name];
        if (map) { const id = up ? map[0] : down ? map[1] : null; if (id === "resistance_weakened") weaken(who, amp, ticks); else if (id) addEffect(who, id, ticks, amp); }
        else if (x.name === "all") {
            if (up) for (const id of ["strength", "speed", "resistance"]) addEffect(who, id, ticks, amp);
            else if (down) { for (const id of ["slowness", "weakness"]) addEffect(who, id, ticks, amp); weaken(who, amp, ticks); }
        }
    } else if (x.kind === "misc") {
        if (x.name === "heal_per_50") heal(who, maxHealth(who) / 2);
        else if (["spikes", "toxic_spikes", "stealth_rock", "sticky_web"].includes(x.name)) throwSpikes(e, target, x.name);
    }
}
// FOFEffects.RESISTANCE_WEAKENED, the mod's own effect for a lowered Defence: every hit on the holder does 5 / (4 - level)
// times its damage (1.25 times at the first level, up to 5 times at the fourth). Bedrock has no such effect, so the port
// keeps it per entity and takes the extra from the health as the hit lands
const weakened = new Map();   // entity id -> { amp, until }
function weaken(who, amp, ticks) { const old = weakened.get(who.id); weakened.set(who.id, { amp: Math.min(3, Math.max(amp, old && old.until > system.currentTick ? old.amp : -1)), until: system.currentTick + ticks }); }
export function weakenedMultiplier(amp) { return 5 / (4 - Math.min(3, amp)); }
function effectsOf(move, trigger) { return (FOF_MOVE_EFFECTS[move?.id] ?? []).filter((x) => x.trigger === trigger); }
function maxHealth(e) { try { return e.getComponent("minecraft:health")?.effectiveMax ?? 20; } catch (err) { return 20; } }
function heal(e, n) { try { const h = e.getComponent("minecraft:health"); if (h && h.currentValue > 0) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + n)); } catch (err) { } }
// a hit the port deals itself and that onHurt passes over (no defence share, no weakened extra)
const quiet = new Set();
function hurtQuietly(e, n, cause = EntityDamageCause.magic) { quiet.add(e.id); let ok = false; try { ok = e.applyDamage(n, { cause }); } catch (err) { } if (!ok) quiet.delete(e.id); return ok; }
// pokemonEntityDecreaseHealth: recoil and Life Orb take health without a hit; one that would empty it faints the Pokemon
function decreaseHealth(e, n) {
    try {
        const h = e.getComponent("minecraft:health");
        if (!h || h.currentValue <= 0) return;
        if (h.currentValue - n > 0) h.setCurrentValue(h.currentValue - n); else hurtQuietly(e, h.currentValue + 100);
    } catch (err) { }
}
// applyPostEffect: drain, Life Orb, recoil, the type effect (activate_type_effect), the move's on-hit effects, Shell
// Bell, and a switch move calling its Pokemon back
function postEffects(e, target, move, hurt, dealt) {
    if (!move) return;
    const id = move.id;
    if (MV.hp_draining_moves_50.has(id) || MV.hp_draining_moves_75.has(id)) heal(e, dealt * (MV.hp_draining_moves_50.has(id) ? 0.5 : 0.75) * (holds(e, "big_root") ? 1.3 : 1));
    if (holds(e, "life_orb") && !["sheerforce", "magicguard"].includes(ability(e))) decreaseHealth(e, maxHealth(e) * 0.1);
    if (FOF.activate_type_effect && hurt && target?.isValid) typeEffect(e, target, moveType(e, move));
    if (ability(e) !== "rockhead" && ability(e) !== "magicguard") {
        const share = MV.recoil_moves_25damage.has(id) ? 4 : MV.recoil_moves_33damage.has(id) ? 3 : MV.recoil_moves_50damage.has(id) ? 2 : 0;
        if (share) decreaseHealth(e, dealt / share * FOF_MOVES.recoil_damage_multiplier);
    }
    if (canUseMove(e) && FOF.activate_move_effect && hurt && target?.isValid && effectiveness(e, target, moveType(e, move)) > FOF.no_effect_multiplier
        && defensiveMultiplier(e, target, moveType(e, move), id) > FOF.no_effect_multiplier) for (const x of effectsOf(move, "on_hit")) applyEffect(e, target, x);
    if (holds(e, "shell_bell") && ability(e) !== "sheerforce") heal(e, Math.max(1, dealt / 8));
    if (MV.switch_moves.has(id) && owned(e) && hurt) system.runTimeout(() => { if (e.isValid) D.recallEntity?.(e); }, 10);
}
// calculateTypeEffect (activate_type_effect, off by default): a lasting effect by the move's type, for a tenth of the
// level in seconds (at least one); Grass heals the attacker instead
function typeEffect(e, target, type) {
    if (ability(e) === "sheerforce") return;
    const s = Math.max(Math.floor(levelOf(e) / 10), 1);
    switch (type) {
        case "fire": try { target.setOnFire(s, true); } catch (err) { } break;
        case "ice": addEffect(target, "slowness", s * 30, 1); break;   // the ticks frozen in powder snow, which Bedrock has as freezing slowness
        case "poison": addEffect(target, "poison", s * 20, 0); break;
        case "psychic": addEffect(target, "levitation", s * 20, 0); break;
        case "fairy": case "fighting": case "steel": addEffect(target, "weakness", s * 20, 0); break;
        case "ghost": case "dark": addEffect(target, "darkness", s * 25, 0); break;
        case "ground": case "rock": addEffect(target, "mining_fatigue", s * 25, 0); break;
        case "electric": addEffect(target, "slowness", s * 25, 0); break;
        case "bug": addEffect(target, "hunger", s * 25, 0); break;
        case "grass": addEffect(e, "regeneration", s * 40, 0); break;
        case "water": addEffect(target, "slowness", (s + 2) * 25, 0); break;
    }
}

// --- particles and sounds ----------------------------------------------------------------------------------------------
function puff(dim, type, at, n = 6, spread = 0.5) { spray(dim, TYPE_PARTICLE[type] ?? TYPE_PARTICLE.normal, at, n, spread); }
// vanilla's electric_spark_particle reads variable.direction, which only a MolangVariableMap can give it; spawned
// without one every spark logs a Molang error (19 Dec 2026)
function sparkVars() {
    const vars = new MolangVariableMap();
    vars.setVector3("variable.direction", { x: Math.random() - 0.5, y: Math.random() * 0.5, z: Math.random() - 0.5 });
    return vars;
}
function spray(dim, id, at, n = 4, spread = 0.5) {
    for (let i = 0; i < n; i++) {
        try { dim.spawnParticle(id, { x: at.x + (Math.random() - 0.5) * spread * 2, y: at.y + Math.random() * spread * 2, z: at.z + (Math.random() - 0.5) * spread * 2 }, sparkVars()); } catch (err) { }
    }
}
function bodyCentre(e) { const h = Math.min(3, Math.max(0.4, (D.POKEMON[e.typeId]?.height ?? 10) / 10)); return { x: e.location.x, y: e.location.y + (D.POKEMON[e.typeId] ? h * 0.5 : 1), z: e.location.z }; }
function sound(dim, id, at) { try { dim.playSound(id, at); } catch (err) { } }
// applySFX: the move's type impact sound where it was used
function typeSound(e, move) { if (move) sound(e.dimension, `cobblemon.impact.${moveType(e, move) ?? "normal"}`, e.location); }
// applyOnHitVisualEffect: angry sparks on the user of Outrage and the like, soul fire, souls, sweeps on the target, the
// magic attacks' burst, and wax-like sparks for a super effective hit on a Pokemon, a scrape for a resisted one
function hitVisuals(e, target, move) {
    if (!move || !target?.isValid) return;
    const at = bodyCentre(target), id = move.id;
    if (MV.visual_self_angry_moves?.has(id)) spray(e.dimension, "minecraft:villager_angry", bodyCentre(e), 4);
    if (MV.visual_target_soul_fire_moves?.has(id)) spray(target.dimension, "minecraft:blue_flame_particle", at, 4);
    if (MV.visual_target_soul_moves?.has(id)) spray(target.dimension, "minecraft:soul_particle", at, 4);
    if (MV.visual_slicing_moves?.has(id)) spray(target.dimension, "minecraft:critical_hit_emitter", at, 4);
    if (MV.magic_attack_moves.has(id)) puff(target.dimension, moveType(e, move), at, 8, 0.8);
    if (D.POKEMON[target.typeId]) {
        const m = effectiveness(e, target, moveType(e, move));
        if (m >= 1.3) spray(target.dimension, "minecraft:wax_particle", at, 4); else if (m < 1) spray(target.dimension, "minecraft:basic_smoke_particle", at, 4);
    }
}

// --- who a hit may land on (shouldHurtAllyMob) -------------------------------------------------------------------------
// a player's Pokemon never hurts a player (pvp_immunity), its trainer or what its trainer tamed, its trainer's other
// Pokemon among them (friendly_fire_immunity_owner); the ender dragon is hurt by a player's Pokemon only
export function hurtAllowed(e, t) {
    if (!t?.isValid || t.id === e.id || t.typeId === "minecraft:item" || t.typeId === "minecraft:xp_orb") return false;
    if (t.typeId === "minecraft:ender_dragon") return owned(e) ? FOF.player_pokemon_can_hurt_ender_dragon : FOF.wild_pokemon_can_hurt_ender_dragon;
    if (!owned(e)) return true;
    const owner = D.prop(e, D.OWNER);
    if (FOF.pvp_immunity && t.typeId === "minecraft:player") return false;
    if (FOF.friendly_fire_immunity_owner) {
        if (t.id === owner || (D.POKEMON[t.typeId] && D.prop(t, D.OWNER) === owner)) return false;
        try { if (t.getComponent("minecraft:tameable")?.tamedToPlayerId === owner) return false; } catch (err) { }
    }
    return true;
}

// --- forced battles (pokemonTryForceEncounter, every one off by default) ---------------------------------------------
function ownerOf(e) { const id = D.prop(e, D.OWNER); return id === undefined ? undefined : world.getPlayers().find((p) => p.id === id); }
export function tryForceEncounter(e, target) {
    if (!e?.isValid || !target?.isValid) return false;
    if (D.POKEMON[target.typeId]) {
        if (owned(e)) {
            if (owned(target)) { if (FOF.force_player_battle_on_pokemon_hurt) return !!D.forcePvp?.(ownerOf(e), ownerOf(target)); }
            else if (FOF.force_wild_battle_on_pokemon_hurt) return !!D.forceWildBattle?.(ownerOf(e), target, e);
        } else if (FOF.force_wild_battle_on_pokemon_hurt && owned(target)) return !!D.forceWildBattle?.(ownerOf(target), e, target);
    } else if (target.typeId === "minecraft:player") {
        if (owned(e)) { if (FOF.force_player_battle_on_player_hurt) return !!D.forcePvp?.(target, ownerOf(e)); }
        else if (FOF.force_wild_battle_on_player_hurt) return !!D.forceWildBattle?.(target, e);
    }
    return false;
}

// --- the strikes -----------------------------------------------------------------------------------------------------
const state = new Map();   // Pokemon id -> { next: tick of its next attack, cool: { move: tick it is ready }, charging, ... }
export function stateOf(e) { let s = state.get(e.id); if (!s) state.set(e.id, (s = { next: 0, cool: {} })); return s; }
function knock(target, from, strength = 0.5) {
    const dx = target.location.x - from.location.x, dz = target.location.z - from.location.z, len = Math.hypot(dx, dz) || 1;
    try { target.applyKnockback({ x: dx / len * strength, z: dz / len * strength }, 0.2); }
    catch (err) { try { target.applyKnockback(dx / len, dz / len, strength, 0.2); } catch (err2) { } }
}
// one hit of a move on one target: the damage, the visuals, the triggers and the post effects
function strike(e, target, move, { ranged, cause, scale = 1, post = true, knockback = 0 }) {
    if (!hurtAllowed(e, target) || tryForceEncounter(e, target)) return false;
    const type = moveType(e, move);
    const dealt = damage(e, target, move, ranged) * scale;
    let hurt = false;
    try { hurt = target.applyDamage(dealt, { cause, damagingEntity: e }); } catch (err) { }
    if (hurt) { puff(target.dimension, type, bodyCentre(target), move ? 10 : 6); hitVisuals(e, target, move); if (knockback) knock(target, e, knockback); }
    onMoveHit(e, target, type, move?.id ?? "", hurt);
    if (post) postEffects(e, target, move, hurt, dealt);
    else if (hurt && move && canUseMove(e) && FOF.activate_move_effect) for (const x of effectsOf(move, "on_hit")) applyEffect(e, target, x);
    return hurt;
}
function meleeHit(e, target, move) {
    try { e.playAnimation?.("animation.player.attack.rotations", { blendOutTime: 0.2 }); } catch (err) { }
    // an explosive move's own strike does nothing (pokemonAttack): the explosion is the attack
    if (move && MV.explosive_moves.has(move.id)) return false;
    return strike(e, target, move, { ranged: false, cause: EntityDamageCause.entityAttack, knockback: 0.5 });
}
// getAoERadius: 1.5 to 3 blocks by the attacking stat (Attack or Special Attack against 200)
export function aoeRadius(stat, max = FOF.maximum_attack_stat) { return Math.min(FOF_MOVES.min_AoE_radius + (FOF_MOVES.max_AoE_radius - FOF_MOVES.min_AoE_radius) * stat / max, FOF_MOVES.max_AoE_radius); }
// dealAoEDamage's falloff as the mod writes it (a TODO there): full within 1.5 blocks, then from 0.6 rising to full at
// the edge
export function aoeFalloff(distance, radius) {
    if (distance < FOF_MOVES.min_AoE_radius) return 1;
    const t = (distance - FOF_MOVES.min_AoE_radius) / Math.max(1e-6, radius - FOF_MOVES.min_AoE_radius);
    return FOF_MOVES.min_AoE_damage_multiplier + (1 - FOF_MOVES.min_AoE_damage_multiplier) * t;
}
// dealAoEDamage: everything the move may hurt within its radius of a point (and within max_AoE_radius), the user aside
function areaHit(e, centre, move, { direct, decrease = true, dim = e.dimension }) {
    if (!move) return;
    const stats = statsFor(e), radius = isSpecial(move) ? aoeRadius(stats.spa, FOF.maximum_special_attack_stat) : aoeRadius(stats.atk);
    typeSound(e, move);
    let near = [];
    try { near = dim.getEntities({ location: centre, maxDistance: radius + 1 }); } catch (err) { }
    for (const t of near) {
        if (t.id === e.id || !isAlive(t)) continue;
        const d = Math.hypot(t.location.x - centre.x, t.location.y - centre.y, t.location.z - centre.z);
        if (d > FOF_MOVES.max_AoE_radius || d > radius + widthOf(t) / 2) continue;
        strike(e, t, move, { ranged: !direct, cause: direct ? EntityDamageCause.entityAttack : EntityDamageCause.magic, scale: decrease ? aoeFalloff(d, radius) : 1 });
    }
}
// pokemonExplode: an explosion centred on the user, hurting what is around it, then the user faints (recoil_moves_allHP)
function explode(e, move) {
    const at = bodyCentre(e);
    spray(e.dimension, "minecraft:huge_explosion_emitter", at, 1, 0);
    sound(e.dimension, "random.explode", at);
    areaHit(e, at, move, { direct: false });
    if (MV.recoil_moves_allHP.has(move.id)) decreaseHealth(e, maxHealth(e) + 100);
}

// --- the charge (startChargeAttack, tickCharge): a dash straight at the target -------------------------------------------
const dashes = new Map();   // Pokemon id -> { dir, left, hit: Set, move, first }
// how far and for how many ticks: to the target's edge, at most charge_distance and at least min_charge_distance
export function chargePlan(hdist, widthA, widthB) {
    const gap = (widthA + widthB) / 2 + 0.15;
    const travel = Math.max(Math.min(FOF_MOVES.charge_distance, hdist - gap), FOF_MOVES.min_charge_distance);
    return { travel, ticks: Math.ceil(travel / (FOF_MOVES.charge_distance / FOF_MOVES.charge_ticks)), gap };
}
function startCharge(e, foe, move) {
    const dx = foe.location.x - e.location.x, dz = foe.location.z - e.location.z, h = Math.hypot(dx, dz) || 1;
    const plan = chargePlan(h, widthOf(e), widthOf(foe));
    dashes.set(e.id, { e, dir: { x: dx / h, z: dz / h }, left: plan.ticks, step: plan.travel / plan.ticks, hit: new Set(), move, first: true });
    spray(e.dimension, "minecraft:white_smoke_particle", e.location, 4);
}
function tickDashes() {
    for (const [id, c] of [...dashes]) {
        const e = c.e;
        if (!e?.isValid || c.left-- <= 0) { dashes.delete(id); continue; }
        const to = { x: e.location.x + c.dir.x * c.step, y: e.location.y, z: e.location.z + c.dir.z * c.step };
        let moved = false;
        if (groundBelow(e.dimension, to)) { try { moved = e.tryTeleport(to, { checkForBlocks: true, keepVelocity: false, facingLocation: { x: to.x + c.dir.x, y: to.y, z: to.z + c.dir.z } }); } catch (err) { } }
        puff(e.dimension, moveType(e, c.move), bodyCentre(e), 2, 0.3);
        // the hit box: half the width times 1.5 (twice for Surf and Muddy Water) and the height times 1.5
        const wide = MV.wide_charge_moves.has(c.move.id);
        const r = widthOf(e) / 2 * (wide ? FOF_MOVES.wide_charge_hit_radius_multiplier : FOF_MOVES.charge_hit_radius_multiplier);
        const tall = Math.max(1, (D.POKEMON[e.typeId]?.height ?? 10) / 10) * (wide ? FOF_MOVES.wide_charge_hit_height_multiplier : FOF_MOVES.charge_hit_height_multiplier);
        let near = [];
        try { near = e.dimension.getEntities({ location: e.location, maxDistance: r + 3 }); } catch (err) { }
        for (const t of near) {
            if (t.id === e.id || c.hit.has(t.id) || !isAlive(t)) continue;
            const hd = Math.hypot(t.location.x - e.location.x, t.location.z - e.location.z), dy = t.location.y - e.location.y;
            if (hd > r + widthOf(t) / 2 || dy > tall || dy < -1) continue;
            c.hit.add(t.id);
            // each victim once; the first takes the move's whole after effect, the rest its on-hit effects
            strike(e, t, c.move, { ranged: false, cause: EntityDamageCause.entityAttack, scale: FOF_MOVES.charge_damage_multiplier, post: c.first, knockback: 0.5 });
            c.first = false;
        }
        if (!moved) dashes.delete(id);   // a wall ends it
    }
}

// --- projectiles (PokemonArrow, PokemonBullet, PokemonTracingBullet) ----------------------------------------------------
// drawn with the move's type particles: an arrow flies straight at 1.2 blocks a tick, a bullet bursts where it hits
// (FOFExplosion: the area hit around it), a tracing bullet starts slow and speeds up 2.5 percent a tick, turning toward
// its target as it goes
const bolts = [];
function launch(e, target, move, kind) {
    const from = bodyCentre(e), to = bodyCentre(target);
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
    const dir = { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len };
    bolts.push({ shooter: e, shooterId: e.id, targetId: target.id, dim: e.dimension, at: from, dir, type: moveType(e, move), move, kind,
        speed: kind === "tracing" ? 0.2 : 1.2, damage: damage(e, target, move, true), left: kind === "tracing" ? 100 : 40 });
}
// how many shots a multi-shot move fires: 2 to 5, 4 or 5 with a Loaded Dice, 5 with Skill Link
export function shotCount(e, roll = Math.random()) {
    if (ability(e) === "skilllink") return 5;
    if (holds(e, "loaded_dice")) return 4 + Math.floor(roll * 2);
    return 2 + Math.floor(roll * 4);
}
function burst(b, at) {
    const shooter = b.shooter?.isValid ? b.shooter : undefined;
    spray(b.dim, "minecraft:large_explosion", at, 1, 0);
    puff(b.dim, b.type, at, 8, 0.8);
    if (shooter) areaHit(shooter, at, b.move, { direct: false, dim: b.dim });
}
function tickBolts() {
    for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        if (--b.left < 0) { if (b.kind !== "arrow") burst(b, b.at); bolts.splice(i, 1); continue; }
        if (b.kind === "tracing") {
            const t = world.getEntity(b.targetId);
            if (t?.isValid) {
                const to = bodyCentre(t), len = Math.hypot(to.x - b.at.x, to.y - b.at.y, to.z - b.at.z) || 1;
                const want = { x: (to.x - b.at.x) / len, y: (to.y - b.at.y) / len, z: (to.z - b.at.z) / len };
                const mix = { x: b.dir.x * 0.8 + want.x * 0.2, y: b.dir.y * 0.8 + want.y * 0.2, z: b.dir.z * 0.8 + want.z * 0.2 }, m = Math.hypot(mix.x, mix.y, mix.z) || 1;
                b.dir = { x: mix.x / m, y: mix.y / m, z: mix.z / m };
            }
            b.speed *= 1.025;
        }
        let stop = b.speed, hit;
        try {
            const block = b.dim.getBlockFromRay(b.at, b.dir, { maxDistance: b.speed, includeLiquidBlocks: false, includePassableBlocks: false });
            if (block) stop = Math.hypot(block.block.location.x + block.faceLocation.x - b.at.x, block.block.location.y + block.faceLocation.y - b.at.y, block.block.location.z + block.faceLocation.z - b.at.z);
        } catch (err) { }
        const shooter = b.shooter?.isValid ? b.shooter : undefined;
        try {
            hit = b.dim.getEntitiesFromRay(b.at, b.dir, { maxDistance: Math.max(stop, 0.01) }).map((r) => r.entity)
                .find((t) => t.id !== b.shooterId && t.typeId !== "minecraft:item" && isAlive(t) && (!shooter || hurtAllowed(shooter, t)));
        } catch (err) { }
        const next = { x: b.at.x + b.dir.x * stop, y: b.at.y + b.dir.y * stop, z: b.at.z + b.dir.z * stop };
        for (let d = 0; d < stop; d += 0.4) puff(b.dim, b.type, { x: b.at.x + b.dir.x * d, y: b.at.y + b.dir.y * d, z: b.at.z + b.dir.z * d }, 1, 0.05);
        if (hit) {
            bolts.splice(i, 1);
            if (b.kind !== "arrow") { burst(b, bodyCentre(hit)); continue; }
            if (!shooter || tryForceEncounter(shooter, hit)) continue;
            puff(b.dim, b.type, bodyCentre(hit), 8);
            // PokemonArrow.hurtTarget: the damage was rolled against the aim, so a shot that hits something else (and
            // any shot of a player's Pokemon) is rolled again against what it hit. It hurts as indirect magic, with the
            // shooter as its source (applyDamage refuses the projectile cause without a projectile entity)
            if (hit.id !== b.targetId || owned(shooter)) b.damage = damage(shooter, hit, b.move, true);
            let hurt = false;
            try { hurt = hit.applyDamage(b.damage, { cause: EntityDamageCause.magic, damagingEntity: shooter }); } catch (err) { }
            if (hurt) hitVisuals(shooter, hit, b.move);
            onMoveHit(shooter, hit, b.type, b.move?.id ?? "", hurt);
            postEffects(shooter, hit, b.move, hurt, b.damage);
            continue;
        }
        if (stop < b.speed) { bolts.splice(i, 1); if (b.kind !== "arrow") burst(b, next); else puff(b.dim, b.type, next, 4); continue; }
        b.at = next;
    }
}

// --- area effects at the target (AbstractPokemonAreaEffect: PokemonTornado, PokemonWhirlPool, PokemonAreaEffectMagic) ----
// 1.5 times the user's width (1 to 3) across, on the floor under the target unless the move floats, waiting half a second
// and then striking every quarter second (once for an instant one) until a second and a half has passed
const zones = [];
function placeZone(e, target, move) {
    const id = move.id, floats = MV.delayed_aoe_can_float.has(id);
    let at = { ...target.location };
    if (!floats) {
        for (let y = Math.floor(at.y); y > at.y - 32; y--) {
            let block; try { block = target.dimension.getBlock({ x: Math.floor(at.x), y: y - 1, z: Math.floor(at.z) }); } catch (err) { break; }
            if (!block) break;
            if (block.isSolid) { at = { x: at.x, y, z: at.z }; break; }
        }
    }
    const kind = MV.delayed_aoe_rise_up_tornado.has(id) ? "tornado" : MV.delayed_aoe_bounding_whirlpool.has(id) ? "whirlpool" : "magic";
    const radius = Math.min(3, Math.max(1, widthOf(e))) * 1.5;
    // refreshHeight as the mod has it: a tornado's own height is overwritten, so only the magic one stands tall
    zones.push({ e, dim: target.dimension, at, move, kind, radius, height: kind === "magic" ? radius * 1.5 : 1, age: 0, instant: MV.delayed_aoe_is_instant.has(id), done: false });
}
function tickZones() {
    for (let i = zones.length - 1; i >= 0; i--) {
        const z = zones[i];
        z.age++;
        if (z.age > 30 || !isAlive(z.e)) { zones.splice(i, 1); continue; }
        // the visuals: waiting, a ring of type particles; a tornado ash and sweeps; a whirlpool's splash
        if (z.age % 2 === 0) {
            const a = z.age * 0.6;
            for (let k = 0; k < 4; k++) {
                const ang = a + k * Math.PI / 2, p = { x: z.at.x + Math.cos(ang) * z.radius, y: z.at.y + 0.2 + (z.kind === "tornado" ? (z.age % 10) / 4 : 0), z: z.at.z + Math.sin(ang) * z.radius };
                if (z.kind === "tornado") spray(z.dim, "minecraft:white_smoke_particle", p, 1, 0.1);
                else if (z.kind === "whirlpool") spray(z.dim, "minecraft:water_splash_particle", p, 1, 0.1);
                else puff(z.dim, moveType(z.e, z.move), p, 1, 0.1);
            }
        }
        if (z.age < 10 || (z.age + 1) % 5 !== 0 || (z.instant && z.done)) continue;
        if (!z.done) sound(z.dim, z.kind === "tornado" ? "wind_charge.burst" : "random.explode", z.at);
        z.done = true;
        let near = [];
        try { near = z.dim.getEntities({ location: z.at, maxDistance: z.radius + z.height + 1 }); } catch (err) { }
        for (const t of near) {
            if (t.id === z.e.id || !isAlive(t)) continue;
            const hd = Math.hypot(t.location.x - z.at.x, t.location.z - z.at.z), dy = t.location.y - z.at.y;
            if (hd > z.radius + widthOf(t) / 2 || dy > z.height || dy < -1) continue;
            if (strike(z.e, t, z.move, { ranged: true, cause: EntityDamageCause.magic }) && z.kind === "whirlpool") addEffect(t, "slowness", 200, 0);
        }
    }
}

// --- the hazards (PokemonSpike, PokemonFloatingSpike, PokemonStickyWeb) ------------------------------------------------
// Spikes, Toxic Spikes, Stealth Rock and Sticky Web throw six to eight pieces in a fan toward the target (or all around)
// that land about three blocks off and stay 15 seconds (gone ten times faster once their Pokemon is gone). A living
// thing walking over one is hurt by 3 (Stealth Rock by its Rock effectiveness; Toxic Spikes as Spikes, since the mod's
// check for its Poison type never matches) or slowed (Sticky Web), at most once every half second
const spikes = [];
function throwSpikes(e, target, kind) {
    if (!FOF_MOVES.enable_spikes || !e?.isValid) return;
    const n = 6 + Math.floor(Math.random() * 3);
    const toward = target?.isValid ? Math.atan2(target.location.z - e.location.z, target.location.x - e.location.x) : null;
    for (let i = 0; i < n; i++) {
        const ang = toward === null ? Math.random() * Math.PI * 2 : toward + (Math.random() - 0.5) * Math.PI / 4;
        const dist = 2.5 + Math.random();
        let at = { x: e.location.x + Math.cos(ang) * dist, y: e.location.y + 1, z: e.location.z + Math.sin(ang) * dist };
        for (let y = Math.floor(at.y) + 1; y > at.y - 8; y--) {
            let block; try { block = e.dimension.getBlock({ x: Math.floor(at.x), y: y - 1, z: Math.floor(at.z) }); } catch (err) { break; }
            if (block?.isSolid) { at = { ...at, y }; break; }
        }
        spikes.push({ ownerId: e.id, owner: e, dim: e.dimension, at, kind, life: 0, float: kind === "stealth_rock" ? 10 : 0, last: new Map() });
    }
}
const SPIKE_LOOK = { spikes: "ground", toxic_spikes: "poison", stealth_rock: "rock", sticky_web: "bug" };
function tickSpikes() {
    const now = system.currentTick;
    for (let i = spikes.length - 1; i >= 0; i--) {
        const s = spikes[i], ownerAlive = isAlive(s.owner);
        s.life += ownerAlive ? 2 : 20;
        if (s.life >= 300) { spikes.splice(i, 1); continue; }
        if (s.float > 0) { s.float -= 2; s.at = { ...s.at, y: s.at.y + 0.1 }; }
        if (now % 10 === 0) puff(s.dim, SPIKE_LOOK[s.kind], s.at, 1, 0.1);
        if (!ownerAlive) continue;
        let near = [];
        try { near = s.dim.getEntities({ location: s.at, maxDistance: 1.2 }); } catch (err) { }
        for (const t of near) {
            if (t.id === s.ownerId || !isAlive(t) || !hurtAllowed(s.owner, t)) continue;
            let v; try { v = t.getVelocity(); } catch (err) { v = { x: 0, z: 0 }; }
            if (Math.abs(v.x) < 0.003 && Math.abs(v.z) < 0.003) continue;   // only something moving over it
            if (now - (s.last.get(t.id) ?? -100) < 10) continue;
            s.last.set(t.id, now);
            if (s.kind === "sticky_web") { addEffect(t, "slowness", 200, 0); continue; }
            const m = s.kind === "stealth_rock" && D.POKEMON[t.typeId] ? resultOf(stageAgainst("rock", types(t))) : 1;
            try { t.applyDamage(m * FOF_MOVES.spike_basic_damage, { cause: EntityDamageCause.magic, damagingEntity: s.owner }); } catch (err) { }
        }
    }
}

// --- the ranged attack (pokemonPerformRangedAttack) --------------------------------------------------------------------
function shoot(e, target, move) {
    const id = move?.id ?? "", type = moveType(e, move);
    typeSound(e, move);
    if (move && MV.explosive_moves.has(id)) return;
    if (move && (MV.single_beam_moves.has(id) || MV.sound_based_moves.has(id) || MV.magic_attack_moves.has(id))) {
        // a beam, a sound or a magic attack lands at once (b5, b7, b8), drawn as a line; a sound move as a sonic boom's
        const from = bodyCentre(e), to = bodyCentre(target), len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
        const dir = { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len };
        const sonic = MV.sound_based_moves.has(id);
        for (let d = 0; d < len; d += sonic ? 1.5 : 0.5) {
            const p = { x: from.x + dir.x * d, y: from.y + dir.y * d, z: from.z + dir.z * d };
            if (sonic) spray(e.dimension, "minecraft:sonic_explosion", p, 1, 0); else puff(e.dimension, type, p, 1, 0.1);
        }
        strike(e, target, move, { ranged: true, cause: EntityDamageCause.magic });
    } else if (move && MV.delayed_aoe_at_target_position.has(id)) placeZone(e, target, move);
    else if (move && (MV.multiple_arrow_moves.has(id) || MV.multiple_bullet_moves.has(id) || MV.multiple_tracing_bullet_moves.has(id) || MV.double_arrow_moves.has(id))) {
        const kind = MV.multiple_bullet_moves.has(id) ? "bullet" : MV.multiple_tracing_bullet_moves.has(id) ? "tracing" : "arrow";
        const n = MV.double_arrow_moves.has(id) ? 2 : shotCount(e), gap = MV.double_arrow_moves.has(id) ? 5 : 3;
        for (let k = 0; k < n; k++) system.runTimeout(() => { if (isAlive(e) && isAlive(target)) launch(e, target, move, kind); }, k * gap);
    } else if (move && MV.single_bullet_moves.has(id)) launch(e, target, move, "bullet");
    else if (move && MV.single_tracing_bullet_moves.has(id)) launch(e, target, move, "tracing");
    else launch(e, target, move, "arrow");
    useEffects(e, target, move);
}
// applyOnUseEffect: the move's on-use effects (Swords Dance's Strength, the hazards, the healing moves) and the count
// toward evolving by using it
function useEffects(e, target, move) {
    if (!move) return;
    if (canUseMove(e) && FOF.activate_move_effect) for (const x of effectsOf(move, "on_use")) applyEffect(e, target, x);
    if (owned(e) && FOF.can_progress_use_move_evolution) D.countMoveUse?.(e, move.id);
}

// --- moving ----------------------------------------------------------------------------------------------------------
// a step toward the foe (or away, for a shooter too close: FOFBackUpIfTooClose 5), turned to face it, at the
// Pokemon's fighting pace; it steps up a block when one is in its way
function step(e, foe, toward, pace, close = 1.5) {
    const at = foe.location ?? foe;
    const d = Math.hypot(at.x - e.location.x, at.z - e.location.z) || 1;
    const k = Math.min(pace, Math.max(0, toward ? d - close : pace)) / d * (toward ? 1 : -1);
    const to = { x: e.location.x + (at.x - e.location.x) * k, y: e.location.y, z: e.location.z + (at.z - e.location.z) * k };
    if (!groundBelow(e.dimension, to)) return;
    try { if (!e.tryTeleport(to, { facingLocation: at, checkForBlocks: true, keepVelocity: true })) e.tryTeleport({ ...to, y: to.y + 1 }, { facingLocation: at, checkForBlocks: true, keepVelocity: true }); } catch (err) { }
}
// ground within three blocks under a spot: a fighting Pokemon walks as a mob's pathfinder does, never off a ledge it
// could not climb back up (a player knocked off a sky platform once took a Mankey down 240 blocks with them)
export function groundBelow(dim, at) {
    try {
        for (let dy = 1; dy <= 4; dy++) {
            const block = dim.getBlock({ x: Math.floor(at.x), y: Math.floor(at.y) - dy, z: Math.floor(at.z) });
            if (!block || !block.isAir) return true;   // ground, water, or a chunk not loaded (no reason to stop)
        }
        return false;
    } catch (err) { return true; }
}
function canSee(e, foe) {
    const from = bodyCentre(e), to = bodyCentre(foe), len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
    try { return !e.dimension.getBlockFromRay(from, { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len }, { maxDistance: len, includeLiquidBlocks: false, includePassableBlocks: false }); } catch (err) { return true; }
}
const hdist = (a, b) => Math.hypot(a.location.x - b.location.x, a.location.z - b.location.z);
// isWithinMeleeAttackRange: the attacker's box widened by about 0.83 blocks reaching the target's
function meleeReach(e, foe) { return Math.max(1.8, (widthOf(e) + widthOf(foe)) / 2 + 0.83); }
// the charge and recharge moves wait twice as long
function waitFor(move, melee, d) {
    const t = attackTime(melee, d);
    return move && (effectsOf(move, "before_use").some((x) => x.name === "charge_1_turn" || x.name === "recharge_1_turn") || MV.extra_recharging_moves.has(move.id)) ? t * 2 : t;
}
function setWait(e, s, move, ticks) { s.next = system.currentTick + ticks; if (move) s.cool[move.id] = s.next; }

// --- switching moves (switchMove, wildRandomMove) --------------------------------------------------------------------
// canChangeMove: not while a status move is under way (getMoveDuration), nor while a Choice item locks it to one move
// (unless Klutz); a shot being charged is dropped, so the next one is charged with the new move
export function choiceLocked(e) { return ["choice_band", "choice_specs", "choice_scarf"].some((i) => holds(e, i)); }
export function switchMove(e, id) {
    const s = stateOf(e);
    if ((s.statusUntil ?? 0) > system.currentTick) return "busy";
    if (choiceLocked(e) && currentMove(e)?.id !== id) return "choice";
    s.charging = null;
    const cur = currentMove(e)?.id;
    if (cur) s.cool[cur] = Math.max(s.cool[cur] ?? 0, s.next);
    try { e.setDynamicProperty(MOVE_PROP, id); } catch (err) { }
    // the new move's own cooldown carries on, at least half a second
    s.next = Math.max(system.currentTick + 10, s.cool[id] ?? 0);
    if (FOF_VISUAL.show_switch_move_msg_server) announceMove(e, id);
    return "ok";
}
// MoveInfoPacket: the players within 8 blocks are told, coloured by what the Pokemon is to them (getFactionCode: blue
// their own, red one after them, dark red an alpha, grey otherwise)
function announceMove(e, id) {
    const name = D.nameOf?.(e) ?? D.POKEMON[e.typeId]?.name ?? "Pokemon", move = D.MOVES[id]?.name ?? id;
    for (const p of world.getPlayers()) {
        if (p.dimension.id !== e.dimension.id || Math.abs(p.location.x - e.location.x) > 8 || Math.abs(p.location.y - e.location.y) > 8 || Math.abs(p.location.z - e.location.z) > 8) continue;
        const target = angry.get(e.id)?.target;
        const colour = D.prop(e, D.OWNER) === p.id ? "§9" : target === p.id ? "§c" : D.isAlpha(e) ? "§4" : "§7";
        try { p.onScreenDisplay.setActionBar(join(`${colour}${name}: `, moveText(id))); } catch (err) { }
    }
}
// an alpha with a target picks a damaging move at random every wild_alpha_switch_move_interval seconds: a special one
// when its Special Attack beats its Attack by more than 30, a physical one the other way round
function wildRandomMove(e) {
    const st = statsFor(e), check = FOF.wild_alpha_switch_move_stat_check;
    const pool = moveIds(e).filter((id) => {
        const m = D.MOVES[id];
        if (!m || m.category === "Status") return false;
        if (check && st.spa - st.atk > 30) return m.category === "Special";
        if (check && st.atk - st.spa > 30) return m.category === "Physical";
        return true;
    });
    if (!pool.length) return;
    const id = pool[Math.floor(Math.random() * pool.length)];
    if (id === currentMove(e)?.id) return;
    if (switchMove(e, id) === "ok") spray(e.dimension, "minecraft:enchanting_table_particle", bodyCentre(e), 8, 0.6);
}

// --- status moves (tryUsingStatusMoves): used through the Poke Staff ---------------------------------------------------
// not with an Assault Vest; the move takes a second, its effects come at two thirds of it, and the next attack waits
// 15 seconds
export function useStatusMove(e, foe) {
    const move = currentMove(e), s = stateOf(e);
    if (!move || move.category !== "Status" || holds(e, "assault_vest") || (s.statusUntil ?? 0) > system.currentTick || system.currentTick < s.next) return false;
    const duration = FOF.base_move_duration;
    s.statusUntil = system.currentTick + duration;
    spray(e.dimension, TYPE_PARTICLE[moveType(e, move)] ?? TYPE_PARTICLE.normal, bodyCentre(e), 6, 0.6);
    system.runTimeout(() => {
        if (!isAlive(e)) return;
        const target = foe?.isValid && dist(e, foe) <= FOF_MOVES.status_move_radius ? foe : undefined;
        useEffects(e, target, move);
        typeSound(e, move);
    }, Math.floor(duration * 2 / 3));
    setWait(e, s, move, 300);
    return true;
}

// one tick of a Pokemon fighting foe: moving, charging a shot, striking. Called every 2 ticks for each fighting Pokemon
export function engage(e, foe) {
    if (dashes.has(e.id)) return;
    const { mode, move } = attackMode(e);
    if (mode === 0) return;
    const now = system.currentTick, s = stateOf(e);
    if ((s.statusUntil ?? 0) > now) return;
    // the fighting pace: move_to_attack_target's 0.5 of a Pokemon's walk (about 0.085 blocks a tick) times
    // calculateExtraSpeed, for the ticks since its last step (engage runs every 2 ticks for the angry, every 4 for defenders)
    const elapsed = Math.min(4, Math.max(1, now - (s.moved ?? now - 2)));
    s.moved = now;
    const d = dist(e, foe), pace = 0.085 * elapsed * extraSpeed(statsFor(e).spe);
    const usable = move && canUseMove(e);
    if (mode === 1) {
        const reach = meleeReach(e, foe), hd = hdist(e, foe);
        // a charge move dashes at a target within its reach, from any distance up to charge_distance past the gap
        if (usable && isChargeMove(move) && now >= s.next && hd - chargePlan(hd, widthOf(e), widthOf(foe)).gap <= FOF_MOVES.charge_distance && canSee(e, foe)) {
            setWait(e, s, move, waitFor(move, true, d));
            startCharge(e, foe, move);
            typeSound(e, move);
            useEffects(e, foe, move);
            return;
        }
        if (d > reach) {
            // a Quick Attack-like move closes the gap in one bound when the way is clear (tryQuickApproach)
            if (usable && MV.quick_attack_like_move.has(move.id) && !isChargeMove(move) && now >= s.next && d >= 1.5 && d <= 10 && canSee(e, foe)) {
                spray(e.dimension, "minecraft:white_smoke_particle", bodyCentre(e), 4);
                const back = Math.max(0, (widthOf(e) + widthOf(foe)) / 2), h = hd || 1;
                try { e.tryTeleport({ x: foe.location.x - (foe.location.x - e.location.x) / h * back, y: foe.location.y, z: foe.location.z - (foe.location.z - e.location.z) / h * back }, { facingLocation: foe.location, checkForBlocks: true }); } catch (err) { }
                spray(foe.dimension, "minecraft:white_smoke_particle", bodyCentre(foe), 4);
            } else { step(e, foe, true, pace); return; }
        }
        try { e.teleport(e.location, { facingLocation: foe.location }); } catch (err) { }
        if (now < s.next) return;
        if (!FOF.do_pokemon_attack_in_battle && foe.typeId === "minecraft:player" && D.inBattle(foe)) return;
        setWait(e, s, move, waitFor(move, true, d));
        if (usable && MV.explosive_moves.has(move.id)) { typeSound(e, move); useEffects(e, foe, move); explode(e, move); return; }
        if (usable && MV.self_centered_aoe_moves.has(move.id)) {
            // Earthquake, Surf and the like strike everything around the user
            areaHit(e, bodyCentre(e), move, { direct: isMeleeMove(move) });
            useEffects(e, foe, move);
            return;
        }
        typeSound(e, move);
        if (usable) useEffects(e, foe, move);
        meleeHit(e, foe, usable ? move : null);
        return;
    }
    // range: closer than ATTACK_RADIUS * 0.6 it stays put (move_to_attack_target's closeEnoughDistance), within 5 it backs off
    if (s.charging) {
        if (now - s.charging.at < 13) { if (now - s.charging.at >= 7) puff(e.dimension, moveType(e, move), bodyCentre(e), 2); return; }
        s.charging = null;
        if (isAlive(foe) && canSee(e, foe) && dist(e, foe) <= ATTACK_RADIUS) shoot(e, foe, usable ? move : null);
        return;
    }
    if (d > ATTACK_RADIUS * 0.6) step(e, foe, true, pace);
    else if (d < 5) step(e, foe, false, pace * 0.75);
    else try { e.teleport(e.location, { facingLocation: foe.location }); } catch (err) { }
    if (now < s.next || d > ATTACK_RADIUS || !canSee(e, foe)) return;
    setWait(e, s, move, waitFor(move, false, d));
    s.charging = { at: now };
    try { e.addEffect("slowness", 7, { amplifier: 2, showParticles: false }); } catch (err) { }
}

// --- wild Pokemon: provoked, angry, fleeing --------------------------------------------------------------------------
const angry = new Map();   // wild Pokemon id -> { target id, next cry tick, next particle tick, next move switch, taunt }
export function isAngry(e) { return angry.has(e?.id); }
export function calm(id) { angry.delete(id); state.delete(id); calmTag(id); }
function anger(e, target, extra = {}) {
    const now = system.currentTick;
    angry.set(e.id, { target: target.id, cry: now, particle: now, switchAt: now + FOF.wild_alpha_switch_move_interval * 20, ...extra });
    try { e.triggerEvent("cobblemon:fof_calm"); } catch (err) { }
}
// a wild Pokemon hurt by attacker, or broken out of attacker's ball
export function provoke(e, attacker) {
    if (!e?.isValid || owned(e) || !D.POKEMON[e.typeId] || !attacker?.isValid || busy(e) || D.prop(e, D.FAINTED)) return;
    if (shouldFight(e, attacker)) {
        if (angry.get(e.id)?.target === attacker.id) return;
        anger(e, attacker);
        return;
    }
    if (attacker.typeId === "minecraft:player" && shouldAvoid(e)) { try { e.triggerEvent("cobblemon:fof_flee"); } catch (err) { } }
}
// the ball that hits an angry wild Pokemon drops (EmptyPokeBallEntityMixin.onHitEntityMixin)
export function refusesBall(e) {
    if (FOF.aggressive_pokemon_catchable || owned(e) || !isAngry(e)) return false;
    const target = world.getEntity(angry.get(e.id).target);
    return !!target && shouldFight(e, target);
}
// cobblemon:no_catch on the Pokemon while it refuses a ball, so the core's ball drops; taken off again only by this pack,
// which leaves another add-on's (a raid boss's) alone
const NO_CATCH = "cobblemon:no_catch", tagged = new Set();
export function syncNoCatch(e) {
    if (!e?.isValid) { tagged.delete(e?.id); return; }
    const want = refusesBall(e);
    try {
        if (want && !tagged.has(e.id)) { if (!e.hasTag(NO_CATCH)) { e.addTag(NO_CATCH); tagged.add(e.id); } }
        else if (!want && tagged.has(e.id)) { e.removeTag(NO_CATCH); tagged.delete(e.id); }
    } catch (err) { }
}
function calmTag(id) {
    if (!tagged.has(id)) return;
    tagged.delete(id);
    try { world.getEntity(id)?.removeTag(NO_CATCH); } catch (err) { }
}
// a taunted Pokemon keeps after the one taunting it while it is in reach, whatever its own aggression
function keepsAfter(e, a, target) {
    if (a.taunt) return levelOf(e) >= FOF.minimum_attack_level && mayTarget(e, target) && !busy(e) && dist(e, target) <= 20;
    return shouldFight(e, target);
}
function tickAngry() {
    const now = system.currentTick;
    for (const [id, a] of [...angry]) {
        const e = world.getEntity(id), target = world.getEntity(a.target);
        if (!e?.isValid || owned(e) || D.prop(e, D.FAINTED) || !target || !keepsAfter(e, a, target)) { angry.delete(id); state.delete(id); calmTag(id); continue; }
        syncNoCatch(e);
        // one in a battle is not attacked meanwhile (isTargetInBattle), unless do_pokemon_attack_in_battle
        if (!FOF.do_pokemon_attack_in_battle && ((target.typeId === "minecraft:player" && D.inBattle(target)) || busy(target))) continue;
        if (now >= a.particle) { a.particle = now + 25; puffAngry(e); }
        if (now >= a.cry) {
            a.cry = now + (FOF.multiple_cries ? FOF.time_to_cry_again : 1e9);
            try { const cry = D.POKEMON[e.typeId]?.cry; if (cry) e.dimension.playSound(cry, e.location); } catch (err) { }
        }
        if (FOF.wild_alpha_switch_move && canUseMove(e) && D.isAlpha(e) && now >= a.switchAt) { a.switchAt = now + FOF.wild_alpha_switch_move_interval * 20; wildRandomMove(e); }
        engage(e, target);
    }
}
function puffAngry(e) {
    const c = bodyCentre(e);
    try { e.dimension.spawnParticle("minecraft:villager_angry", { x: c.x, y: c.y + (D.POKEMON[e.typeId]?.height ?? 10) / 20 + 0.3, z: c.z }); } catch (err) { }
}
// PokemonWildProactiveSensor and PokemonTauntedTargetGoal, both off by default: a wild Pokemon of level 10 or more
// (minimum_attack_unprovoked_level) goes for an owned Pokemon within 16 blocks that knows a taunting move
// (wild_pokemon_taunt), or, at aggressive_threshold or more and out of bright light, for the nearest player it sees
// who is not in a battle (do_pokemon_attack_unprovoked)
export function canTaunt(e) { return !FOF_MOVES.taunt_moves_needed || moveIds(e).some((id) => MV.taunting_moves.has(id)); }
function nearestSeen(e, list) { return list.filter((t) => isAlive(t) && canSee(e, t)).sort((a, b) => dist(a, e) - dist(b, e))[0]; }
function tickUnprovoked() {
    if (!FOF.do_pokemon_attack_unprovoked) return;
    const seen = new Set();
    for (const p of world.getPlayers()) {
        let near = [];
        try { near = p.dimension.getEntities({ families: ["pokemon"], excludeFamilies: ["owned"], location: p.location, maxDistance: 24 }); } catch (err) { continue; }
        for (const e of near) {
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            if (angry.has(e.id) || busy(e) || D.prop(e, D.FAINTED) || owned(e) || levelOf(e) < FOF.minimum_attack_unprovoked_level) continue;
            if (FOF_MOVES.wild_pokemon_taunt) {
                let mine = [];
                try { mine = e.dimension.getEntities({ families: ["owned"], location: e.location, maxDistance: 16 }); } catch (err) { }
                const t = nearestSeen(e, mine.filter((o) => D.POKEMON[o.typeId] && !D.prop(o, D.FAINTED) && canTaunt(o)));
                if (t) { anger(e, t, { taunt: true }); continue; }
            }
            if (coefficient(e) < FOF.aggressive_threshold) continue;
            if (FOF.light_dependent_unprovoked_attack && (lightAt(e) ?? 0) >= 12) continue;   // getLightLevelDependentMagicValue 0.5
            let players = [];
            try { players = e.dimension.getPlayers({ location: e.location, maxDistance: 16 }); } catch (err) { }
            const target = nearestSeen(e, players.filter((q) => mayTarget(e, q) && !D.inBattle(q)));
            if (target) anger(e, target);
        }
    }
}

// --- owned Pokemon: self defence and helping the trainer (FOFDefendSelfTask, PokemonHelpOwnerSensor) -----------------
const selfDefence = new Map();   // owned Pokemon id -> attacker id
const trainerHit = new Map();    // player id -> { id: what they last hurt, tick }
// the foe an owned Pokemon fights, if any, by FOFTargetPriority: the Poke Staff's target (100), what hurt it (90), what
// hurt its trainer (80, main.js's ownerAttacker), what its trainer last hurt in the last minute (70), and auto battle's
// nearest weaker wild Pokemon (50)
export function ownedFoe(e, ownerAttackerId) {
    const cmd = commandOf(e);
    if (cmd?.cmd === "ATTACK") {
        const t = cmd.target ? world.getEntity(cmd.target) : undefined;
        if (t && shouldFight(e, t) && dist(t, e) <= 32) return t;
        if (!t || !isAlive(t)) clearCommand(e);   // the order ends with its target
    }
    const candidates = [selfDefence.get(e.id), ownerAttackerId];
    const hit = trainerHit.get(D.prop(e, D.OWNER));
    if (hit && system.currentTick - hit.tick < REFRESH_RATE) candidates.push(hit.id);
    for (const id of candidates) {
        if (!id) continue;
        const foe = world.getEntity(id);
        if (foe && shouldFight(e, foe) && dist(foe, e) <= 32) return foe;
        if (id === selfDefence.get(e.id)) selfDefence.delete(e.id);
    }
    if (cmd?.cmd === "AUTO_BATTLE") return autoBattleFoe(e);
    return undefined;
}
// PokeStaffAutoBattleSensor: with friendship of 100 or more, the nearest wild Pokemon it sees, not a shiny and not of a
// higher level (auto_battle_weaker_pokemon_only)
function autoBattleFoe(e) {
    if (!FOF.can_use_poke_staff || !FOF.enable_auto_battle_command) return undefined;
    const need = FOF.auto_battle_friendship_requirement;
    if (need > 0 && (D.friendshipOf?.(e) ?? 0) < need) return undefined;
    let near = [];
    try { near = e.dimension.getEntities({ families: ["pokemon"], excludeFamilies: ["owned"], location: e.location, maxDistance: 16 }); } catch (err) { }
    return nearestSeen(e, near.filter((t) => !owned(t) && !(FOF.not_attacking_wild_shiny && D.isShiny(t)) && !(FOF.auto_battle_weaker_pokemon_only && levelOf(e) < levelOf(t)) && shouldFight(e, t)));
}
// each tick of an owned Pokemon with its trainer (main.js, every 4 ticks): a move order walks it there, a foe is fought,
// and one told to hold its position walks back to it
export function ownedTick(e, ownerAttackerId) {
    const cmd = commandOf(e);
    if (cmd && (cmd.cmd === "MOVE" || cmd.cmd === "MOVE_ATTACK") && cmd.pos) {
        if (!closeTo(e, cmd.pos)) { step(e, centreOf(cmd.pos), true, 0.34, 1); return; }
        // finishMoving: it holds that spot (stay_after_move_command) or the order is done
        if (FOF.stay_after_move_command) setCommand(e, { ...cmd, cmd: "STAY" }); else clearCommand(e);
    }
    const foe = ownedFoe(e, ownerAttackerId);
    if (foe) { engage(e, foe); return; }
    const now = commandOf(e);
    if (now?.cmd === "STAY" && now.pos && !closeTo(e, now.pos)) step(e, centreOf(now.pos), true, 0.34, 1);
}
const centreOf = (pos) => ({ x: pos[0] + 0.5, y: pos[1], z: pos[2] + 0.5 });
function closeTo(e, pos) { const c = centreOf(pos); return Math.hypot(e.location.x - c.x, e.location.y - c.y, e.location.z - c.z) < 2; }

// --- the Poke Staff's orders (PokeStaffCmdHandler, PokemonInterface's command) --------------------------------------
const COMMAND = "fightorflight:command";
export function commandOf(e) { try { return JSON.parse(D.prop(e, COMMAND) ?? "null"); } catch (err) { return null; } }
function setCommand(e, c) {
    // an order that keeps it in one place stops it following its trainer until the order is cleared
    if (c && ["MOVE", "MOVE_ATTACK", "STAY"].includes(c.cmd) && !c.held && !D.prop(e, "cobblemon:staying")) {
        D.setStaying(e, true);
        c = { ...c, held: true };
    }
    try { e.setDynamicProperty(COMMAND, c ? JSON.stringify(c) : undefined); } catch (err) { }
}
export function clearCommand(e) {
    const c = commandOf(e);
    if (c?.held) D.setStaying(e, false);
    try { e.setDynamicProperty(COMMAND, undefined); } catch (err) { }
}
export const STAFF = "fightorflight:pokestaff";
const STAFF_NEXT_MODE = { SEND: "SETMOVE", SETMOVE: "SETCMDMODE", SETCMDMODE: "SEND" };
const STAFF_NEXT_CMD = { MOVE_ATTACK: "MOVE", MOVE: "STAY", STAY: "ATTACK", ATTACK: "ATTACK_POSITION", ATTACK_POSITION: "AUTO_BATTLE", AUTO_BATTLE: "NOCMD", NOCMD: "CLEAR", CLEAR: "MOVE_ATTACK" };
// the mod's own names (en_us.json)
export const STAFF_MODE_NAMES = { SEND: "Send command to your Pokémon", SETMOVE: "Select move slot", SETCMDMODE: "Choose the command mode of this staff" };
export const STAFF_CMD_NAMES = { MOVE_ATTACK: "Move Attack", MOVE: "Move", STAY: "Hold Position", ATTACK: "Attack Target", ATTACK_POSITION: "Attack Position(W.I.P.)",
    AUTO_BATTLE: "Auto Battle", NOCMD: "No Command", CLEAR: "Clear All Command" };
// the same names in the player's language, by the mod's own keys
const STAFF_MODE_TEXT = { SEND: keyed("item.fightorflight.pokestaff.mode.send", STAFF_MODE_NAMES.SEND),
    SETMOVE: keyed("item.fightorflight.pokestaff.mode.selectmoveslot", STAFF_MODE_NAMES.SETMOVE),
    SETCMDMODE: keyed("item.fightorflight.pokestaff.mode.selectcommand", STAFF_MODE_NAMES.SETCMDMODE) };
const STAFF_CMD_TEXT = { MOVE_ATTACK: keyed("item.fightorflight.pokestaff.command.move_attack", STAFF_CMD_NAMES.MOVE_ATTACK),
    MOVE: keyed("item.fightorflight.pokestaff.command.move", STAFF_CMD_NAMES.MOVE), STAY: keyed("item.fightorflight.pokestaff.command.stay", STAFF_CMD_NAMES.STAY),
    ATTACK: keyed("item.fightorflight.pokestaff.command.attack_target", STAFF_CMD_NAMES.ATTACK),
    ATTACK_POSITION: keyed("item.fightorflight.pokestaff.command.attack_position", STAFF_CMD_NAMES.ATTACK_POSITION),
    AUTO_BATTLE: keyed("item.fightorflight.pokestaff.command.auto_battle", STAFF_CMD_NAMES.AUTO_BATTLE),
    NOCMD: keyed("item.fightorflight.pokestaff.command.no_cmd", STAFF_CMD_NAMES.NOCMD), CLEAR: keyed("item.fightorflight.pokestaff.command.clear_cmd", STAFF_CMD_NAMES.CLEAR) };
const modeText = (mode) => STAFF_MODE_TEXT[mode] ?? mode, cmdText = (cmd) => STAFF_CMD_TEXT[cmd] ?? cmd;
const moveText = (id) => keyed(`cobblemon.move.${id}`, D.MOVES[id]?.name ?? id);
export function nextStaffMode(mode) { return STAFF_NEXT_MODE[mode] ?? "SETCMDMODE"; }
export function nextStaffCommand(cmd) { return STAFF_NEXT_CMD[cmd] ?? "NOCMD"; }
function staffOf(stack) {
    const get = (k, d) => { try { return stack.getDynamicProperty(k) ?? d; } catch (err) { return d; } };
    return { mode: get("fof_mode", "SEND"), slot: get("fof_slot", 0), cmd: get("fof_cmd", "NOCMD") };
}
function saveStaff(player, stack, st) {
    try {
        stack.setDynamicProperty("fof_mode", st.mode); stack.setDynamicProperty("fof_slot", st.slot); stack.setDynamicProperty("fof_cmd", st.cmd);
        // appendHoverText: the mode, the move slot and the order
        stack.setLore([`§7Mode: ${STAFF_MODE_NAMES[st.mode]}`, `§7Move slot: ${st.slot + 1}`, `§7Command Mode: ${STAFF_CMD_NAMES[st.cmd]}`]);
        player.getComponent("minecraft:inventory").container.setItem(player.selectedSlotIndex, stack);
    } catch (err) { }
}
// PokeStaff.use: sneaking, the next mode; in Select move slot, the next of the four slots; in Choose the command mode, the
// next order; in Send, the order (or with no order the move in the chosen slot) to the selected party Pokemon out
export function useStaff(player, stack) {
    if (!FOF.can_use_poke_staff) return;
    const st = staffOf(stack);
    if (player.isSneaking) { st.mode = nextStaffMode(st.mode); saveStaff(player, stack, st); player.sendMessage(modeText(st.mode)); return; }
    if (st.mode === "SETMOVE") { st.slot = (st.slot + 1) % 4; st.cmd = "NOCMD"; saveStaff(player, stack, st); player.sendMessage(tr("item.fightorflight.pokestaff.desc2", "Move slot: %1$s", st.slot + 1)); return; }
    if (st.mode === "SETCMDMODE") { st.cmd = nextStaffCommand(st.cmd); st.slot = -1; saveStaff(player, stack, st); player.sendMessage(cmdText(st.cmd)); return; }
    const e = D.selectedOut?.(player);
    if (!e?.isValid) { player.sendMessage(join("§7", keyed("cbm.fof.send_out", "Send out a Pokémon first."))); return; }
    const name = D.nameOf?.(e) ?? D.POKEMON[e.typeId]?.name ?? "Pokémon";
    if (st.cmd !== "NOCMD") { giveCommand(player, e, st.cmd, name); return; }
    if (st.slot < 0) return;
    const id = moveIds(e)[st.slot];
    if (!id) return;
    // SendMoveSlotHandler: the move it already has picked again, when that is a status move, is used
    if (id === currentMove(e)?.id && D.MOVES[id]?.category === "Status") {
        if (useStatusMove(e, ownedFoe(e, undefined))) player.sendMessage(join(`[ ${name} ] `, moveText(id)));
        return;
    }
    const r = switchMove(e, id);
    if (r === "busy") player.sendMessage(tr("item.fightorflight.pokestaff.move.failed.busy", "[ %1$s ] is using a move. You can't change its move now.", name));
    else if (r === "choice") player.sendMessage(tr("item.fightorflight.pokestaff.move.failed.choice_item", "[ %1$s ] Current held item only allows the use of a single move.", name));
    else player.sendMessage(tr("item.fightorflight.pokestaff.move", "[ %1$s ] Selected move: %2$s", name, moveText(id)));
}
// FOFUtils.createCommandData: the block looked at within 16 for a move order, the living thing looked at within 16 for an
// attack, the Pokemon's own spot for holding position
function giveCommand(player, e, cmd, name) {
    if (cmd === "CLEAR") { clearCommand(e); player.sendMessage(tr("item.fightorflight.pokestaff.command", "[ %1$s ] Selected Command: %2$s", name, cmdText(cmd))); return; }
    const c = { cmd };
    if (cmd === "MOVE" || cmd === "MOVE_ATTACK" || cmd === "ATTACK_POSITION") {
        let pos;
        try { const hit = player.getBlockFromViewDirection({ maxDistance: 16 }); if (hit?.block) pos = [hit.block.location.x, hit.block.location.y + 1, hit.block.location.z]; } catch (err) { }
        if (!pos) { const h = player.getHeadLocation(), d = player.getViewDirection(); pos = [Math.floor(h.x + d.x * 16), Math.floor(h.y + d.y * 16), Math.floor(h.z + d.z * 16)]; }
        c.pos = pos;
    } else if (cmd === "ATTACK") {
        let t;
        try { t = player.getEntitiesFromViewDirection({ maxDistance: 16 }).map((r) => r.entity).find((x) => x.id !== e.id && isAlive(x)); } catch (err) { }
        if (!t) { player.sendMessage(join("§7", keyed("cbm.fof.look_at_target", "Look at what it should attack."))); return; }
        c.target = t.id;
    } else if (cmd === "STAY") c.pos = [Math.floor(e.location.x), Math.floor(e.location.y), Math.floor(e.location.z)];
    // an order that no longer holds it in place lets it follow again
    const before = commandOf(e), holding = ["MOVE", "MOVE_ATTACK", "STAY"].includes(cmd);
    if (before?.held && !holding) clearCommand(e); else if (before?.held) c.held = true;
    setCommand(e, c);
    player.sendMessage(tr("item.fightorflight.pokestaff.command", "[ %1$s ] Selected Command: %2$s", name, cmdText(cmd)));
}
// the move indicator (enable_move_indicator): while a staff is in hand, the selected Pokemon's move and what is ready
function staffHud() {
    if (!FOF_VISUAL.enable_move_indicator) return;
    for (const p of world.getPlayers()) {
        let item;
        try { item = p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex); } catch (err) { continue; }
        if (item?.typeId !== STAFF) continue;
        const e = D.selectedOut?.(p), st = staffOf(item);
        if (!e?.isValid) { try { p.onScreenDisplay.setActionBar(join("§7", modeText(st.mode))); } catch (err) { } continue; }
        const m = currentMove(e), s = state.get(e.id), wait = Math.max(0, Math.ceil(((s?.next ?? 0) - system.currentTick) / 20));
        const cmd = commandOf(e)?.cmd ?? "NOCMD";
        try { p.onScreenDisplay.setActionBar(join(`§f${D.nameOf?.(e) ?? ""}: §e`, m ? moveText(m.id) : "-", "§7 ", wait ? `${wait}s` : keyed("cbm.fof.ready", "ready"), "  §8|§7 ", cmdText(cmd), "  §8|§7 ", modeText(st.mode))); } catch (err) { }
    }
}

// --- experience and EVs from a kill (shareYield, lastTakeYield, FOFExpCalculator) -----------------------------------
// FOFExpCalculator: Cobblemon's battle formula over the number that hurt it, then FoF's experience_multiplier (0.5) and
// one more, within min_xp_from_pokemon and max_xp_from_pokemon (-1 no limit). Lucky Egg (or Oran Lucky Egg) 1.5, from
// another trainer 1.5, a level evolution ready 1.2, friendship 220 or more 1.2, and Cobblemon's experienceMultiplier 2
export function fofExp({ baseExp, foeLevel, level, count = 1, nonOt = false, luckyEgg = false, evoReady = false, friendship = 0 }) {
    const term1 = (baseExp * foeLevel) / (count * 5);
    const term2 = Math.pow((2 * foeLevel + 10) / (foeLevel + level + 10), 2.5);
    const result = Math.round((term1 * term2 + 1) * (nonOt ? 1.5 : 1) * (luckyEgg ? 1.5 : 1) * (evoReady ? 1.2 : 1) * (friendship >= 220 ? 1.2 : 1) * 2 * FOF.experience_multiplier) + 1;
    const min = Math.max(result, FOF.min_xp_from_pokemon);
    return FOF.max_xp_from_pokemon < 0 ? min : Math.min(min, FOF.max_xp_from_pokemon);
}
export const canGainEv = () => FOF.can_gain_ev;
export const heldItemsOn = () => FOF.can_use_held_item;
const yields = new Map();   // wild Pokemon id -> { by: Set of owned Pokemon ids that hurt it, last, foe }
function recordYield(victim, by) {
    let y = yields.get(victim.id);
    if (!y) yields.set(victim.id, (y = { by: new Set(), last: undefined, foe: undefined }));
    y.by.add(by.id); y.last = by.id; y.foe = { info: infoOf(victim), level: levelOf(victim) };
}
function payYield(deadId) {
    const y = yields.get(deadId);
    yields.delete(deadId);
    if (!y?.foe?.info) return;
    const alive = (id) => { const e = world.getEntity(id); return e?.isValid && !D.prop(e, D.FAINTED) && isAlive(e) ? e : undefined; };
    if (FOF.pokemon_share_yield) {
        const all = [...y.by].map(alive).filter(Boolean);
        for (const e of all) D.fofYield?.(e, y.foe, all.length);
    } else { const e = alive(y.last); if (e) D.fofYield?.(e, y.foe, 1); }
}

// --- held items every 5 seconds (PokemonEntityMixin.slowTick) -----------------------------------------------------------
// Leftovers heal a sixteenth, a Sticky Barb hurts an eighth (not with Magic Guard), Black Sludge heals a Poison type a
// sixteenth and hurts any other an eighth
function tickHeldItems() {
    if (!FOF.can_use_held_item || !FOF.can_use_held_item_hp_influencing) return;
    for (const { typeId: dim } of DimensionTypes.getAll()) {
        let list = [];
        try { list = world.getDimension(dim).getEntities({ families: ["pokemon"] }); } catch (err) { continue; }
        for (const e of list) {
            if (!D.POKEMON[e.typeId] || !held(e) || busy(e) || D.prop(e, D.FAINTED) || !isAlive(e)) continue;
            const max = maxHealth(e), guard = ability(e) === "magicguard";
            if (holds(e, "leftovers")) heal(e, max / 16);
            else if (holds(e, "sticky_barb")) { if (!guard) { try { e.applyDamage(max / 8, { cause: EntityDamageCause.magic }); } catch (err) { } } }
            else if (holds(e, "black_sludge")) {
                if (types(e).includes("poison")) heal(e, max / 16);
                else if (!guard) { try { e.applyDamage(max / 8, { cause: EntityDamageCause.magic }); } catch (err) { } }
            }
        }
    }
}

// for testing: what the module makes of a Pokemon (main.js's fightorflight:fof script event)
export function describe(e) {
    const { mode, move } = attackMode(e), a = angry.get(e.id), s = state.get(e.id);
    let hp; try { const h = e.getComponent("minecraft:health"); hp = `${h.currentValue}/${h.effectiveMax}`; } catch (err) { }
    return JSON.stringify({ type: e.typeId, level: levelOf(e), nature: D.effectiveNature(e), size: D.sizeCategory(e), alpha: D.isAlpha(e), owned: owned(e),
        coefficient: owned(e) ? null : Math.round(coefficient(e) * 10) / 10, light: lightAt(e), mode, move: move?.id ?? null, hp,
        angryAt: a ? world.getEntity(a.target)?.typeId ?? a.target : null, selfDefence: selfDefence.get(e.id) ?? null, command: commandOf(e),
        wait: s ? Math.max(0, s.next - system.currentTick) : 0, weakened: weakened.get(e.id) ?? null,
        ability: ability(e), effects: (() => { try { return e.getEffects().map((x) => `${x.typeId} ${x.amplifier} ${x.duration}`); } catch (err) { return []; } })() });
}

// --- events ----------------------------------------------------------------------------------------------------------
export function onHurt({ hurtEntity, damageSource, damage: amount }) {
    if (!hurtEntity?.isValid) return;
    if (quiet.has(hurtEntity.id)) { quiet.delete(hurtEntity.id); return; }
    const by = damageSource?.damagingEntity, cause = damageSource?.cause;
    const pokemon = D.POKEMON[hurtEntity.typeId];
    // hurtImmune: a player's hit on a wild Pokemon starts a battle instead (force_wild_battle_on_player_attack), on another
    // player's Pokemon a battle with that player (force_player_battle_on_player_attack); the hit is given back
    if (pokemon && by?.typeId === "minecraft:player" && amount > 0) {
        if (!owned(hurtEntity) && FOF.force_wild_battle_on_player_attack) { heal(hurtEntity, amount); D.forceWildBattle?.(by, hurtEntity); return; }
        const o = owned(hurtEntity) ? ownerOf(hurtEntity) : undefined;
        if (o && o.id !== by.id && FOF.force_player_battle_on_player_attack) { heal(hurtEntity, amount); D.forcePvp?.(by, o); return; }
    }
    // a lowered Defence (resistance_weakened) adds to every hit
    const w = weakened.get(hurtEntity.id);
    if (w && w.until <= system.currentTick) weakened.delete(hurtEntity.id);
    else if (w && amount > 0) decreaseHealth(hurtEntity, amount * (weakenedMultiplier(w.amp) - 1));
    // a Pokemon shrugs off part of any hit by its defence: given back as health, as the hit itself cannot be changed
    if (pokemon && amount > 0) {
        try {
            const h = hurtEntity.getComponent("minecraft:health");
            if (h && h.currentValue > 0) {
                const st = statsFor(hurtEntity);
                h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + amount * reductionShare(st.def, st.spd, owned(hurtEntity), held(hurtEntity).endsWith("assault_vest"))));
            }
        } catch (err) { }
    }
    if (pokemon && !owned(hurtEntity) && FOF.slow_down_after_hurt) addEffect(hurtEntity, "slowness", 100, 0);
    // Emergency Exit and Wimp Out: a player's Pokemon below half its health goes back to its ball
    if (pokemon && owned(hurtEntity) && MV.emergency_exit_like_abilities.has(ability(hurtEntity))) {
        try { const h = hurtEntity.getComponent("minecraft:health"); if (h.currentValue > 0 && h.currentValue < h.effectiveMax * 0.5) system.run(() => { if (hurtEntity.isValid) D.recallEntity?.(hurtEntity); }); } catch (err) { }
    }
    if (!by?.isValid) return;
    // Rocky Helmet a sixth, Rough Skin and Iron Barbs an eighth of the attacking Pokemon's health, on a melee hit
    if (pokemon && D.POKEMON[by.typeId] && by.id !== hurtEntity.id && cause === "entityAttack" && amount > 0) {
        if (holds(hurtEntity, "rocky_helmet")) { try { by.applyDamage(maxHealth(by) / 6, { cause: EntityDamageCause.thorns, damagingEntity: hurtEntity }); } catch (err) { } }
        if (["roughskin", "ironbarbs"].includes(ability(hurtEntity))) { try { by.applyDamage(maxHealth(by) / 8, { cause: EntityDamageCause.thorns, damagingEntity: hurtEntity }); } catch (err) { } }
    }
    if (pokemon && !owned(hurtEntity) && D.POKEMON[by.typeId] && owned(by) && amount > 0) recordYield(hurtEntity, by);
    if (pokemon && !owned(hurtEntity)) provoke(hurtEntity, by);
    else if (pokemon && owned(hurtEntity) && by.typeId !== "minecraft:player" && by.id !== hurtEntity.id) selfDefence.set(hurtEntity.id, by.id);
    if (by.typeId === "minecraft:player" && hurtEntity.typeId !== "minecraft:player") trainerHit.set(by.id, { id: hurtEntity.id, tick: system.currentTick });
}
const guard = (f) => () => { try { f(); } catch (err) { } };
export function start() {
    world.afterEvents.entityHurt.subscribe((ev) => { try { onHurt(ev); } catch (err) { } });
    world.afterEvents.entityDie.subscribe(({ deadEntity }) => { try { payYield(deadEntity.id); } catch (err) { } });
    world.afterEvents.itemUse.subscribe(({ source, itemStack }) => { try { if (itemStack?.typeId === STAFF && source?.typeId === "minecraft:player") useStaff(source, itemStack); } catch (err) { } });
    system.runInterval(guard(tickAngry), 2);
    system.runInterval(guard(tickBolts), 1);
    system.runInterval(guard(tickDashes), 1);
    system.runInterval(guard(tickZones), 1);
    system.runInterval(guard(tickSpikes), 2);
    system.runInterval(guard(tickUnprovoked), 20);
    system.runInterval(guard(tickHeldItems), 100);
    system.runInterval(guard(staffHud), 10);
    system.run(() => { try { applySettings(savedChanges()); } catch (err) { } });
    world.afterEvents.entityRemove?.subscribe?.(({ removedEntityId }) => {
        angry.delete(removedEntityId); state.delete(removedEntityId); selfDefence.delete(removedEntityId); dashes.delete(removedEntityId); weakened.delete(removedEntityId);
        tagged.delete(removedEntityId);
        system.runTimeout(() => yields.delete(removedEntityId), 2);   // after entityDie has paid it
    });
}
