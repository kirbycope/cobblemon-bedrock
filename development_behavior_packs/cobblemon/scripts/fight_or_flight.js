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
// - The move effects (fof_move_data, activate_move_effect): status and stat effects as Minecraft effects, drain and
//   recoil, the charge and recharge moves' doubled wait.
// Not ported in this phase: the Poke Staff, the Oran Lucky Egg, experience and EVs from kills, evolving by move use,
// taunting, the ability triggers, unprovoked aggression (off by default), the beam, AoE, spike, charge and tracing
// projectiles (every shot here flies as one straight bolt), FoF's health curve, and forced battles (off by default).
import { world, system, EntityDamageCause } from "@minecraft/server";
import { FOF, FOF_MOVES, FOF_MOVE_EFFECTS, FOF_TYPE_DATA, FOF_ABILITY_TRIGGERS } from "./fight_or_flight_data.js";

let D = null;   // main.js's functions and data
export function initFightOrFlight(deps) { D = deps; }

const set = (list) => new Set(list ?? []);
const MV = Object.fromEntries(Object.entries(FOF_MOVES).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, set(v)]));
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
export function infoOf(e) { return D.formInfo(e.typeId, variantOf(e)); }
export function levelOf(e) { return D.prop(e, D.LEVEL) ?? infoOf(e)?.level ?? 1; }
export function statsFor(e) { const info = infoOf(e); return D.statsOf(e, info, levelOf(e)); }
export function owned(e) { return D.prop(e, D.OWNER) !== undefined; }
function ability(e) { return D.prop(e, "cobblemon:ability") ?? infoOf(e)?.ability ?? ""; }
function held(e) { return D.prop(e, "cobblemon:held") ?? ""; }
function types(e) { return infoOf(e)?.types ?? []; }
function speciesName(e) { return String(D.POKEMON[e.typeId]?.name ?? "").toLowerCase(); }
// PokemonUtils.getMove: the first move of its move set (owned Pokemon and alphas use moves; other wild ones do not)
export function firstMove(e) {
    let ids;
    try { ids = JSON.parse(D.prop(e, D.MOVESET) ?? "null"); } catch (err) { }
    if (!Array.isArray(ids)) ids = D.movesAt(infoOf(e), levelOf(e));
    const id = ids.find((m) => D.MOVES[m]);
    return id ? { id, ...D.MOVES[id] } : null;
}
export function canUseMove(e) { return owned(e) || (FOF.wild_alpha_can_use_move && D.isAlpha(e)) || FOF.wild_pokemon_can_use_move; }
function isAlive(e) {
    if (!e?.isValid) return false;
    try { return (e.getComponent("minecraft:health")?.currentValue ?? 1) > 0; } catch (err) { return true; }
}
function dist(a, b) { return Math.hypot(a.location.x - b.location.x, a.location.y - b.location.y, a.location.z - b.location.z); }
function busy(e) { try { return !!e.getProperty("cobblemon:battle"); } catch (err) { return false; } }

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
export function isMeleeMove(m) { return !!m && ((isPhysical(m) && !physicalRange(m.id)) || (isSpecial(m) && MV.special_contact_moves.has(m.id)) || MV.charge_moves.has(m.id)); }
export function isRangeMove(m) { return !!m && !MV.charge_moves.has(m.id) && ((isPhysical(m) && physicalRange(m.id)) || (isSpecial(m) && !MV.special_contact_moves.has(m.id))); }
// 0 cannot attack, 1 melee, 2 range; and the move it attacks with (null for a wild Pokemon's plain strike)
export function attackMode(e) {
    const move = firstMove(e), stats = statsFor(e);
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
const MOLD_BREAKERS = new Set(FOF.mold_breaker_like_ablilities ?? []), MOLD_BREAKER_MOVES = new Set(FOF_MOVES.mold_breaker_like_moves ?? []);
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
        const map = { attack: ["strength", "weakness"], special_attack: ["strength", "weakness"], defense: ["resistance", null],
            special_defense: ["resistance", null], speed: ["speed", "slowness"], accuracy: [null, "blindness"] }[x.name];
        if (map) { const id = up ? map[0] : down ? map[1] : null; if (id) addEffect(who, id, ticks, amp); }
        else if (x.name === "all") {
            if (up) for (const id of ["strength", "speed", "resistance"]) addEffect(who, id, ticks, amp);
            else if (down) for (const id of ["slowness", "weakness"]) addEffect(who, id, ticks, amp);
        }
    } else if (x.kind === "misc") {
        if (x.name === "heal_per_50") { try { const h = who.getComponent("minecraft:health"); h?.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + h.effectiveMax / 2)); } catch (err) { } }
    }
}
function effectsOf(move, trigger) { return (FOF_MOVE_EFFECTS[move?.id] ?? []).filter((x) => x.trigger === trigger); }
function postEffects(e, target, move, hurt, dealt) {
    if (!move) return;
    const id = move.id;
    const heal = (n) => { try { const h = e.getComponent("minecraft:health"); h?.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + n)); } catch (err) { } };
    const hurtSelf = (n) => { try { e.applyDamage(n, { cause: EntityDamageCause.magic }); } catch (err) { } };
    if (MV.hp_draining_moves_50.has(id) || MV.hp_draining_moves_75.has(id)) heal(dealt * (MV.hp_draining_moves_50.has(id) ? 0.5 : 0.75) * (held(e).endsWith("big_root") ? 1.3 : 1));
    if (held(e).endsWith("life_orb") && !["sheerforce", "magicguard"].includes(ability(e))) { try { const h = e.getComponent("minecraft:health"); hurtSelf(h.effectiveMax * 0.1); } catch (err) { } }
    if (ability(e) !== "rockhead" && ability(e) !== "magicguard") {
        const share = MV.recoil_moves_25damage.has(id) ? 4 : MV.recoil_moves_33damage.has(id) ? 3 : MV.recoil_moves_50damage.has(id) ? 2 : 0;
        if (share) hurtSelf(dealt / share * FOF_MOVES.recoil_damage_multiplier);
    }
    if (canUseMove(e) && FOF.activate_move_effect && hurt && effectiveness(e, target, moveType(e, move)) > FOF.no_effect_multiplier
        && defensiveMultiplier(e, target, moveType(e, move), id) > FOF.no_effect_multiplier) for (const x of effectsOf(move, "on_hit")) applyEffect(e, target, x);
    if (held(e).endsWith("shell_bell") && ability(e) !== "sheerforce") heal(Math.max(1, dealt / 8));
}

// --- particles -------------------------------------------------------------------------------------------------------
function puff(dim, type, at, n = 6, spread = 0.5) {
    const id = TYPE_PARTICLE[type] ?? TYPE_PARTICLE.normal;
    for (let i = 0; i < n; i++) {
        try { dim.spawnParticle(id, { x: at.x + (Math.random() - 0.5) * spread * 2, y: at.y + Math.random() * spread * 2, z: at.z + (Math.random() - 0.5) * spread * 2 }); } catch (err) { }
    }
}
function bodyCentre(e) { const h = Math.min(3, Math.max(0.4, (D.POKEMON[e.typeId]?.height ?? 10) / 10)); return { x: e.location.x, y: e.location.y + (D.POKEMON[e.typeId] ? h * 0.5 : 1), z: e.location.z }; }

// --- the strikes -----------------------------------------------------------------------------------------------------
const state = new Map();   // Pokemon id -> { next: tick of its next attack, charging: { at, target } }
function knock(target, from) {
    const dx = target.location.x - from.location.x, dz = target.location.z - from.location.z, len = Math.hypot(dx, dz) || 1;
    try { target.applyKnockback({ x: dx / len * 0.5, z: dz / len * 0.5 }, 0.2); }
    catch (err) { try { target.applyKnockback(dx / len, dz / len, 0.5, 0.2); } catch (err2) { } }
}
function meleeHit(e, target, move) {
    const type = moveType(e, move);
    const dealt = damage(e, target, move, false);
    puff(target.dimension, type, bodyCentre(target), move ? 10 : 6);
    let hurt = false;
    try { hurt = target.applyDamage(dealt, { cause: EntityDamageCause.entityAttack, damagingEntity: e }); } catch (err) { }
    if (hurt) { onMoveHit(e, target, type, move?.id ?? "", true); knock(target, e); postEffects(e, target, move, true, dealt); }
    try { e.playAnimation?.("animation.player.attack.rotations", { blendOutTime: 0.2 }); } catch (err) { }
    return hurt;
}
// a straight bolt at 1.2 blocks a tick (shootProjectileEntity's velocity), drawn with the move's type particles, that
// hurts the first living thing it meets other than its shooter and stops at a solid block
const bolts = [];
function shoot(e, target, move) {
    const from = bodyCentre(e), to = bodyCentre(target);
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
    const dir = { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len };
    const type = moveType(e, move);
    if (move && (MV.single_beam_moves.has(move.id) || MV.sound_based_moves.has(move.id) || MV.magic_attack_moves.has(move.id))) {
        // a beam, a sound or a magic attack lands at once (pokemonPerformRangedAttack's b5, b7, b8), drawn as a line
        for (let d = 0; d < len; d += 0.5) puff(e.dimension, type, { x: from.x + dir.x * d, y: from.y + dir.y * d, z: from.z + dir.z * d }, 1, 0.1);
        const dealt = damage(e, target, move, true);
        let hurt = false;
        try { hurt = target.applyDamage(dealt, { cause: EntityDamageCause.magic, damagingEntity: e }); } catch (err) { }
        onMoveHit(e, target, type, move.id, hurt);
        postEffects(e, target, move, hurt, dealt);
        return;
    }
    bolts.push({ shooter: e, shooterId: e.id, ownerId: D.prop(e, D.OWNER), targetId: target.id, dim: e.dimension, at: from, dir, type, move, damage: damage(e, target, move, true), left: 40 });
}
function tickBolts() {
    for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        if (--b.left < 0) { bolts.splice(i, 1); continue; }
        let stop = 1.2, hit;
        try {
            const block = b.dim.getBlockFromRay(b.at, b.dir, { maxDistance: 1.2, includeLiquidBlocks: false, includePassableBlocks: false });
            if (block) stop = Math.hypot(block.block.location.x + block.faceLocation.x - b.at.x, block.block.location.y + block.faceLocation.y - b.at.y, block.block.location.z + block.faceLocation.z - b.at.z);
        } catch (err) { }
        try {
            hit = b.dim.getEntitiesFromRay(b.at, b.dir, { maxDistance: stop }).map((r) => r.entity)
                .find((t) => t.id !== b.shooterId && t.typeId !== "minecraft:item" && isAlive(t) && !(b.ownerId !== undefined && (t.id === b.ownerId || D.prop(t, D.OWNER) === b.ownerId)));
        } catch (err) { }
        const next = { x: b.at.x + b.dir.x * stop, y: b.at.y + b.dir.y * stop, z: b.at.z + b.dir.z * stop };
        for (let d = 0; d < stop; d += 0.4) puff(b.dim, b.type, { x: b.at.x + b.dir.x * d, y: b.at.y + b.dir.y * d, z: b.at.z + b.dir.z * d }, 1, 0.05);
        if (hit) {
            const shooter = b.shooter?.isValid ? b.shooter : undefined;
            puff(b.dim, b.type, bodyCentre(hit), 8);
            let hurt = false;
            // PokemonArrow.hurtTarget: the damage was rolled against the aim, so a shot that hits something else (and
            // any shot of a player's Pokemon) is rolled again against what it hit
            if (shooter && (hit.id !== b.targetId || b.ownerId !== undefined)) b.damage = damage(shooter, hit, b.move, true);
            // as an attack by the shooter: applyDamage refuses the projectile cause without a projectile entity, which
            // a bolt drawn in particles does not have
            try { hurt = hit.applyDamage(b.damage, shooter ? { cause: EntityDamageCause.entityAttack, damagingEntity: shooter } : { cause: EntityDamageCause.entityAttack }); } catch (err) { }
            if (shooter && hurt) onMoveHit(shooter, hit, b.type, b.move?.id ?? "", true);
            if (shooter) postEffects(shooter, hit, b.move, hurt, b.damage);
            bolts.splice(i, 1);
            continue;
        }
        if (stop < 1.2) { puff(b.dim, b.type, next, 4); bolts.splice(i, 1); continue; }
        b.at = next;
    }
}

// a step toward the foe (or away, for a shooter too close: FOFBackUpIfTooClose 5), turned to face it, at the
// Pokemon's fighting pace; it steps up a block when one is in its way
function step(e, foe, toward, pace) {
    const d = Math.hypot(foe.location.x - e.location.x, foe.location.z - e.location.z) || 1;
    const k = Math.min(pace, Math.max(0, toward ? d - 1.5 : pace)) / d * (toward ? 1 : -1);
    const to = { x: e.location.x + (foe.location.x - e.location.x) * k, y: e.location.y, z: e.location.z + (foe.location.z - e.location.z) * k };
    if (!groundBelow(e.dimension, to)) return;
    try { if (!e.tryTeleport(to, { facingLocation: foe.location, checkForBlocks: true, keepVelocity: true })) e.tryTeleport({ ...to, y: to.y + 1 }, { facingLocation: foe.location, checkForBlocks: true, keepVelocity: true }); } catch (err) { }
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
// one tick of a Pokemon fighting foe: moving, charging a shot, striking. Called every 2 ticks for each fighting Pokemon
export function engage(e, foe) {
    const { mode, move } = attackMode(e);
    if (mode === 0) return;
    const now = system.currentTick, s = state.get(e.id) ?? { next: 0 };
    state.set(e.id, s);
    // the fighting pace: move_to_attack_target's 0.5 of a Pokemon's walk (about 0.085 blocks a tick) times
    // calculateExtraSpeed, for the ticks since its last step (engage runs every 2 ticks for the angry, every 4 for defenders)
    const elapsed = Math.min(4, Math.max(1, now - (s.moved ?? now - 2)));
    s.moved = now;
    const d = dist(e, foe), pace = 0.085 * elapsed * extraSpeed(statsFor(e).spe);
    if (mode === 1) {
        if (d > 1.8 + (D.POKEMON[foe.typeId]?.width ?? 6) / 20) { step(e, foe, true, pace); return; }
        try { e.teleport(e.location, { facingLocation: foe.location }); } catch (err) { }
        if (now < s.next) return;
        s.next = now + attackTime(true, d);
        if (move && (effectsOf(move, "before_use").some((x) => x.name === "charge_1_turn" || x.name === "recharge_1_turn") || MV.extra_recharging_moves.has(move.id))) s.next += attackTime(true, d);
        meleeHit(e, foe, move);
        return;
    }
    // range: closer than ATTACK_RADIUS * 0.6 it stays put (move_to_attack_target's closeEnoughDistance), within 5 it backs off
    if (s.charging) {
        if (now - s.charging.at < 13) { if (now - s.charging.at >= 7) puff(e.dimension, moveType(e, move), bodyCentre(e), 2); return; }
        s.charging = null;
        if (isAlive(foe) && canSee(e, foe) && dist(e, foe) <= ATTACK_RADIUS) shoot(e, foe, move);
        return;
    }
    if (d > ATTACK_RADIUS * 0.6) step(e, foe, true, pace);
    else if (d < 5) step(e, foe, false, pace * 0.75);
    else try { e.teleport(e.location, { facingLocation: foe.location }); } catch (err) { }
    if (now < s.next || d > ATTACK_RADIUS || !canSee(e, foe)) return;
    s.next = now + attackTime(false, d);
    if (move && (effectsOf(move, "before_use").some((x) => x.name === "charge_1_turn" || x.name === "recharge_1_turn") || MV.extra_recharging_moves.has(move.id))) s.next += attackTime(false, d);
    s.charging = { at: now };
    try { e.addEffect("slowness", 7, { amplifier: 2, showParticles: false }); } catch (err) { }
}

// --- wild Pokemon: provoked, angry, fleeing --------------------------------------------------------------------------
const angry = new Map();   // wild Pokemon id -> { target id, next cry tick, next particle tick }
export function isAngry(e) { return angry.has(e?.id); }
// a wild Pokemon hurt by attacker, or broken out of attacker's ball
export function provoke(e, attacker) {
    if (!e?.isValid || owned(e) || !D.POKEMON[e.typeId] || !attacker?.isValid || busy(e) || D.prop(e, D.FAINTED)) return;
    if (shouldFight(e, attacker)) {
        if (angry.get(e.id)?.target === attacker.id) return;
        angry.set(e.id, { target: attacker.id, cry: system.currentTick, particle: system.currentTick });
        try { e.triggerEvent("cobblemon:fof_calm"); } catch (err) { }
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
function tickAngry() {
    const now = system.currentTick;
    for (const [id, a] of [...angry]) {
        const e = world.getEntity(id), target = world.getEntity(a.target);
        if (!e?.isValid || owned(e) || D.prop(e, D.FAINTED) || !target || !shouldFight(e, target)) { angry.delete(id); state.delete(id); continue; }
        // a player in a battle is not attacked meanwhile (isTargetInBattle)
        if (target.typeId === "minecraft:player" && D.inBattle(target)) continue;
        if (now >= a.particle) { a.particle = now + 25; puffAngry(e); }
        if (now >= a.cry) {
            a.cry = now + (FOF.multiple_cries ? FOF.time_to_cry_again : 1e9);
            try { const cry = D.POKEMON[e.typeId]?.cry; if (cry) e.dimension.playSound(cry, e.location); } catch (err) { }
        }
        engage(e, target);
    }
}
function puffAngry(e) {
    const c = bodyCentre(e);
    try { e.dimension.spawnParticle("minecraft:villager_angry", { x: c.x, y: c.y + (D.POKEMON[e.typeId]?.height ?? 10) / 20 + 0.3, z: c.z }); } catch (err) { }
}

// --- owned Pokemon: self defence and helping the trainer (FOFDefendSelfTask, PokemonHelpOwnerSensor) -----------------
const selfDefence = new Map();   // owned Pokemon id -> attacker id
const trainerHit = new Map();    // player id -> { id: what they last hurt, tick }
// the foe an owned Pokemon fights, if any: what hurt it, what hurt its trainer (main.js's ownerAttacker), or what its
// trainer last hurt in the last minute
export function ownedFoe(e, ownerAttackerId) {
    const candidates = [selfDefence.get(e.id), ownerAttackerId];
    const hit = trainerHit.get(D.prop(e, D.OWNER));
    if (hit && system.currentTick - hit.tick < REFRESH_RATE) candidates.push(hit.id);
    for (const id of candidates) {
        if (!id) continue;
        const foe = world.getEntity(id);
        if (foe && shouldFight(e, foe) && dist(foe, e) <= 32) return foe;
        if (id === selfDefence.get(e.id)) selfDefence.delete(e.id);
    }
    return undefined;
}

// for testing: what the module makes of a Pokemon (main.js's cobblemon:fof script event)
export function describe(e) {
    const { mode, move } = attackMode(e), a = angry.get(e.id);
    let hp; try { const h = e.getComponent("minecraft:health"); hp = `${h.currentValue}/${h.effectiveMax}`; } catch (err) { }
    return JSON.stringify({ type: e.typeId, level: levelOf(e), nature: D.effectiveNature(e), size: D.sizeCategory(e), alpha: D.isAlpha(e), owned: owned(e),
        coefficient: owned(e) ? null : Math.round(coefficient(e) * 10) / 10, light: lightAt(e), mode, move: move?.id ?? null, hp,
        angryAt: a ? world.getEntity(a.target)?.typeId ?? a.target : null, selfDefence: selfDefence.get(e.id) ?? null,
        ability: ability(e), effects: (() => { try { return e.getEffects().map((x) => `${x.typeId} ${x.amplifier} ${x.duration}`); } catch (err) { return []; } })() });
}

// --- events ----------------------------------------------------------------------------------------------------------
export function onHurt({ hurtEntity, damageSource, damage: amount }) {
    const by = damageSource?.damagingEntity;
    const pokemon = D.POKEMON[hurtEntity?.typeId];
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
    if (!by?.isValid || !hurtEntity?.isValid) return;
    if (pokemon && !owned(hurtEntity)) provoke(hurtEntity, by);
    else if (pokemon && owned(hurtEntity) && by.typeId !== "minecraft:player" && by.id !== hurtEntity.id) selfDefence.set(hurtEntity.id, by.id);
    if (by.typeId === "minecraft:player" && hurtEntity.typeId !== "minecraft:player") trainerHit.set(by.id, { id: hurtEntity.id, tick: system.currentTick });
}
export function start() {
    world.afterEvents.entityHurt.subscribe((ev) => { try { onHurt(ev); } catch (err) { } });
    system.runInterval(() => { try { tickAngry(); } catch (err) { } }, 2);
    system.runInterval(() => { try { tickBolts(); } catch (err) { } }, 1);
    world.afterEvents.entityRemove?.subscribe?.(({ removedEntityId }) => { angry.delete(removedEntityId); state.delete(removedEntityId); selfDefence.delete(removedEntityId); });
}
