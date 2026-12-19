/*
 * CobbleCuisine: a port of CobbleCuisine 2.2.0-alpha1 by Fyre520, tredevelops and EasyMochi
 * (https://github.com/Fyre520/CobbleCuisine-Java) from Java to Bedrock's scripting API. It is not the official mod.
 * MIT licence; its text and a note on the repository's own wording are in COBBLECUISINE_LICENSE.txt.
 *
 * - Short grass broken by a player not in creative drops Bean Seeds at beanSeedsDropRate (CobbleCuisineLootInjector's
 *   pool on blocks/short_grass). Bedrock's grass has no loot table a pack can add to, so the script drops them.
 * - The vanilla effects of the foods (buildFoodComponent's status effects): Regeneration on the beans (200 ticks), the
 *   malasadas (600) and the Poke Puffs (300). Bedrock's custom food carries none, so they go on when one is eaten.
 * - Meals (meal/): a curry, cake, sandwich, drink, active salad or candied berry eaten becomes the player's active meal
 *   (MealConsumption.consume, ActiveMealState): its own power (the food's effect, MealEffectMappings) and the powers its
 *   seasonings gave it in the pot (MealSeasoningProcessor, kept in the item's lore), combined as MealLoadout.combine
 *   does, for the food's effect time plus any Extend seasoning. Milk or death ends it, as it ends Satiated.
 * - The powers (influence/, event/): near the player (effectDistanceBlocks) wild spawns lean to the meal's types, egg
 *   groups, EV yields and herds, or none come (Dubious Food); a wild Pokemon that does come may take the meal's Tera
 *   Type, nature, hidden ability, size, IVs, shininess or alpha status; the meal's catch and EXP powers raise the catch
 *   rate and the experience the player's Pokemon gain. Bedrock spawns by its spawn rules, so a meal's leaning is a
 *   share of the spawns kept, as the port's other weight multipliers are.
 * - The settings (CobbleCuisineConfigData) are a world setting: "/scriptevent <namespace>:cc_config".
 * The rules here read and change Pokemon through views main.js makes over the cobblemon-api (D, init).
 */
import { world, system, ItemStack } from "@minecraft/server";
import { CC_ITEMS, CC_BEAN_SEEDS_DROP_RATE, CC_POTENCY, CC_TEXT, CC_TAGS } from "./cobblecuisine_data.js";
import { makeSettings } from "./settings.js";
import { keyed, join } from "./text.js";

export const ITEMS = CC_ITEMS;
let D = {};   // main.js's helpers (init)
export function init(deps) { D = deps; }

// --- the settings (CobbleCuisineConfigData's defaults) -------------------------------------------------------------
const weightPair = () => ({ spawnWeightMultiplier: 2.5, seasoningWeightMultiplier: 0.5, nonWeightMultiplier: 0.25 });
const strength = (m = 1) => ({ direct: 0.75 * m, seasoning: 0.45 * m, cap: 1.2 * m });
const POKEMON_TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const EGG_GROUPS = ["amorphous", "bug", "dragon", "fairy", "field", "flying", "grass", "humanlike", "mineral", "monster", "undiscovered", "water1", "water23", "water3"];
const YIELD_TARGETS = { hp: "hp", atk: "attack", def: "defence", spa: "special_attack", spd: "special_defence", spe: "speed" };
export const DEFAULTS = {
    globalSettings: { classicMealPowers: false, allowMultipleActiveMeals: false, maxActiveMeals: 3, mixerRequiresRedstone: true, beanSeedsDropRate: CC_BEAN_SEEDS_DROP_RATE, beanDropRate: 0.25,
        fullnessItems: { included: ["#cobblecuisine:beans", "#cobblecuisine:poke_puffs", "#cobblecuisine:malasadas", "#cobblecuisine:regular_shakes", "#cobblecuisine:deluxe_shakes"], excluded: [] } },
    classicSettings: { typeMultiplier: 5.0, typeNonMatchMultiplier: 0.5, eggGroupMultiplier: 5.0, eggGroupNonMatchMultiplier: 0.5, herdFrequencyMultiplier: 5.0,
        herdFrequencyNonHerdMultiplier: 0.5, teraChance: 0.75, natureChancePerMint: 0.375, hiddenAbilityChancePerSauce: 0.333, durationSeasoningSeconds: 150,
        catchMultiplier: 2.0, expMultiplier: 2.0, shinyMultiplier: 2.0, ivMinimum: 15, ivMaximum: 31, tinyChance: 0.70, giantChance: 0.70,
        alphaIncreaseChance: 0.20, alphaDecreaseChance: 0.80, pokePuffFriendship: 6, malasadaFriendship: 12, pokePuffHealing: 20, malasadaHealing: 20 },
    boostSettings: { effectDistanceBlocks: 80.0, expBaseMultiplier: 1.5, expSeasoningMultiplier: 0.25, catchBaseMultiplier: 1.5, catchSeasoningMultiplier: 0.25,
        shinyBaseMultiplier: 1.5, shinySeasoningMultiplier: 0.25, teraBaseChance: 0.55, teraSeasoningChance: 0.10, natureSeasoningChance: 0.375,
        hiddenAbilitySeasoningChance: 0.333, tinyBaseChance: 0.5, tinySeasoningChance: 0.10, giantBaseChance: 0.5, giantSeasoningChance: 0.10,
        ivBaseMinimum: 10, ivSeasoningMinimum: 5, ivBaseMaximum: 20, ivSeasoningMaximum: 4, ivMaxValue: 31, shakeEvPower: 0 },
    herdSettings: { herdFrequency: weightPair(), alphaIncreaseBaseChance: 0.10, alphaIncreaseSeasoningChance: 0.05, alphaDecreaseBaseChance: 0.50, alphaDecreaseSeasoningChance: 0.15 },
    itemSettings: { beanFriendship: 1, pokePuffFriendship: { amount: 6, baseMultiplier: 0.5, perSeasoningMultiplier: 0.25 },
        malasadaFriendship: { amount: 12, baseMultiplier: 0.5, perSeasoningMultiplier: 0.25 }, pokePuffHealing: { amount: 20, baseMultiplier: 0.5, perSeasoningMultiplier: 0.25 },
        malasadaHealing: { amount: 20, baseMultiplier: 0.5, perSeasoningMultiplier: 0.25 } },
    effectDuration: { satiatedEffectDuration: 6000, shinyBoostEffectDuration: 6000, expBoostEffectDuration: 6000, catchRateEffectDuration: 6000, typeBoostEffectDuration: 6000,
        teraBoostEffectDuration: 6000, eggBoostEffectDuration: 6000, statBoostEffectDuration: 6000, yieldBoostEffectDuration: 6000, scaleBoostEffectDuration: 6000,
        dubiousFoodEffectDuration: 6000, durationSeasoningSeconds: 150 },
    mealStrengths: { yield: strength(), iv: strength(), shiny: strength(), catchRate: strength(), experience: strength(), dubious: strength() },
    typeMultipliers: Object.fromEntries(POKEMON_TYPES.map((t) => [t, weightPair()])),
    eggGroupMultipliers: Object.fromEntries(EGG_GROUPS.filter((g) => g !== "water3").map((g) => [g, weightPair()])),
    yieldMultipliers: Object.fromEntries(Object.values(YIELD_TARGETS).map((s) => [s, { seasoningWeightMultiplier: 0.5 }])),
};
const config = makeSettings("CobbleCuisine", "cobblemon:cc_config", DEFAULTS);
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// --- meal effect types (MealEffectType: id, axis, direction; the herd level and variation ones are not active) -------
export const TYPES = {
    type: ["type", 1], egg_group: ["egg_group", 1], tera: ["tera", 1], nature: ["nature", 1], tiny: ["scale", -1], giant: ["scale", 1],
    yield: ["yield", 1], iv: ["iv", 1], shiny: ["shiny", 1], catch: ["catch", 1], exp: ["exp", 1], dubious: ["dubious", 1],
    hidden_ability: ["hidden_ability", 1], herd_frequency_increase: ["herd_frequency", 1], herd_frequency_decrease: ["herd_frequency", -1],
    herd_level_increase: ["herd_level", 1], herd_level_decrease: ["herd_level", -1], herd_variation_increase: ["herd_variation", 1],
    herd_variation_decrease: ["herd_variation", -1], alpha_frequency_increase: ["alpha_frequency", 1], alpha_frequency_decrease: ["alpha_frequency", -1],
    duration: ["duration", 1],
};
const axisOf = (type) => TYPES[type][0], directionOf = (type) => TYPES[type][1];
const isActive = (type) => !/^herd_(level|variation)_/.test(type);
const entry = (type, target, count = 1) => ({ type, target, count });

// MealEffectMappings.fromStatusEffectId: a CobbleCuisine effect id as a meal effect, or null
export function fromStatusEffectId(id) {
    if (!id?.startsWith("cobblecuisine:")) return null;
    const path = id.slice("cobblecuisine:".length);
    if (path.startsWith("tera_") && path.endsWith("_spawn")) {
        const target = path.slice(5, -6);
        if (POKEMON_TYPES.includes(target) || target === "stellar") return entry("tera", target);
    }
    if (path.startsWith("nature_") && path.endsWith("_spawn")) {
        const target = path.slice(7, -6);
        return entry("nature", target === "serious" ? "neutral" : target);
    }
    if (path.endsWith("_eg_spawn")) {
        const target = path.slice(0, -9);
        if (EGG_GROUPS.includes(target)) return entry("egg_group", target);
    }
    if (path.endsWith("yieldspawn")) {
        const target = YIELD_TARGETS[path.slice(0, -10)];
        if (target) return entry("yield", target);
    }
    if (path.endsWith("_spawn")) {
        const target = path.slice(0, -6);
        if (POKEMON_TYPES.includes(target)) return entry("type", target);
    }
    const plain = { tiny_spawn: "tiny", giant_spawn: "giant", iv_modify: "iv", shinyspawn: "shiny", catch_boost: "catch", exp_boost: "exp",
        dubious_spawn: "dubious", hidden_ability: "hidden_ability", herd_frequency_increase: "herd_frequency_increase",
        herd_frequency_decrease: "herd_frequency_decrease", duration_extend: "duration", alpha_frequency_increase: "alpha_frequency_increase",
        alpha_frequency_decrease: "alpha_frequency_decrease" }[path];
    return plain ? entry(plain, "") : null;
}
function fromPrimaryStatusEffectId(id) {
    const e = fromStatusEffectId(id);
    return e && e.type !== "nature" && e.type !== "hidden_ability" ? e : null;
}
// MealEffectMappings.statusEffectId's path, for the names (effect.cobblecuisine.<path>)
const YIELD_PATHS = { hp: "hpyieldspawn", attack: "atkyieldspawn", defence: "defyieldspawn", special_attack: "spayieldspawn", special_defence: "spdyieldspawn", speed: "speyieldspawn" };
function effectPath(e) {
    switch (e.type) {
        case "type": return `${e.target}_spawn`;
        case "egg_group": return `${e.target}_eg_spawn`;
        case "tera": return `tera_${e.target}_spawn`;
        case "nature": return `nature_${e.target === "neutral" ? "serious" : e.target}_spawn`;
        case "tiny": return "tiny_spawn";
        case "giant": return "giant_spawn";
        case "yield": return YIELD_PATHS[e.target] ?? e.target;
        case "iv": return "iv_modify";
        case "shiny": return "shinyspawn";
        case "catch": return "catch_boost";
        case "exp": return "exp_boost";
        case "dubious": return "dubious_spawn";
        case "hidden_ability": return "hidden_ability";
        case "duration": return "duration_extend";
        default: return e.type;
    }
}
const plainText = (s) => String(s ?? "").replace(/§./g, "");
export function effectName(e, suffix = "") { return plainText(CC_TEXT[`effect.cobblecuisine.${effectPath(e)}${suffix}`] ?? effectPath(e)); }

// --- a meal (MealEffectsComponent: primary, seasonings, seasoning slots, potency) ------------------------------------
function meal(primary, seasonings, slots, potency = {}) {
    return { primary: primary && isActive(primary.type) ? primary : null, seasonings: (seasonings ?? []).filter((e) => isActive(e.type)), slots, potency };
}
const POTENCY = { sugar: "friendship_sugar", fruits: "healing_fruit", iv_sweets: "iv_sweets", gold_nuggets: "gold_nuggets" };
function inGroup(group, id) { return (CC_POTENCY[group] ?? []).includes(id); }
// MealPotencyIngredients.recognizes, fromStacks
export function potencyItem(id) { return Object.keys(POTENCY).some((g) => inGroup(g, id)); }
export function potencyOf(ids) {
    const out = {};
    for (const id of ids) for (const [group, key] of Object.entries(POTENCY)) if (inGroup(group, id)) out[key] = (out[key] ?? 0) + 1;
    return out;
}
// MealSeasoningProcessor.fromEffectSlots: each seasoning's mapped effects counted once a slot, merged across the slots
export function fromEffectSlots(effectSlots) {
    const counts = new Map();
    let occupied = 0;
    for (const slot of effectSlots) {
        const effects = new Map();
        for (const id of slot) { const e = fromStatusEffectId(id); if (e) effects.set(`${e.type}|${e.target}`, e); }
        if (!effects.size) continue;
        occupied++;
        for (const [key, e] of effects) counts.set(key, { ...e, count: (counts.get(key)?.count ?? 0) + 1 });
    }
    return { seasonings: [...counts.values()], slots: occupied };
}
// MealSeasoningProcessor.consumesItem: a potency item, or one whose seasoning effects map to a meal power
export function consumesSeasoning(id, seasoning) {
    return potencyItem(id) || (seasoning?.mobEffects ?? []).some((e) => fromStatusEffectId(e.effect));
}
// MealSeasoningProcessor.apply: the meal the seasonings give (its primary is the food's, read when it is eaten)
export function seasonedMeal(ids, seasonings) {
    const { seasonings: entries } = fromEffectSlots(ids.map((id) => (seasonings[id]?.mobEffects ?? []).map((e) => e.effect)));
    const slots = ids.filter((id) => consumesSeasoning(id, seasonings[id])).length;
    return meal(null, entries, Math.min(3, slots), potencyOf(ids));
}

// the meal's lore (the shift tooltip's seasoning lines, its potency and slots), and the meal read back from it
const ROMAN = ["", "I", "II", "III", "IV", "V"];
const POTENCY_NAMES = { friendship_sugar: "Sugar", healing_fruit: "Fruit", iv_sweets: "Sweets", gold_nuggets: "Gold Nugget" };
export function mealLore(m) {
    if (!m || (!m.seasonings?.length && !Object.keys(m.potency ?? {}).length)) return [];
    const lines = (m.seasonings ?? []).map((e) => `§9${effectName(e, ".seasoning")} ${ROMAN[e.count] ?? e.count}`);
    for (const [key, n] of Object.entries(m.potency ?? {})) if (n > 0) lines.push(`§6+ ${POTENCY_NAMES[key] ?? key} x${n}`);
    lines.push(`§8Seasoned ${m.slots}/3`);
    return lines;
}
let seasoningNames;
export function mealFromLore(lines) {
    seasoningNames ??= new Map(Object.keys(CC_TEXT).filter((k) => k.endsWith(".seasoning")).map((k) => {
        const e = fromStatusEffectId(`cobblecuisine:${k.slice("effect.cobblecuisine.".length, -".seasoning".length)}`);
        return [plainText(CC_TEXT[k]), e];
    }).filter(([, e]) => e));
    const seasonings = [], potency = {};
    let slots;
    for (const raw of lines ?? []) {
        const line = plainText(raw);
        const s = line.match(/^Seasoned (\d)\/3$/);
        if (s) { slots = Number(s[1]); continue; }
        const p = line.match(/^\+ (.+) x(\d+)$/);
        if (p) { const key = Object.keys(POTENCY_NAMES).find((k) => POTENCY_NAMES[k] === p[1]); if (key) potency[key] = Number(p[2]); continue; }
        const n = line.match(/^(.+) (I|II|III|IV|V)$/);
        const e = n && seasoningNames.get(n[1]);
        if (e) seasonings.push({ ...e, count: ROMAN.indexOf(n[2]) });
    }
    return slots === undefined ? null : meal(null, seasonings, slots, potency);
}

// --- MealLoadout.combine: the powers a meal gives, by axis and target ------------------------------------------------
const cfg = () => SETTINGS;
const classic = () => !!cfg().globalSettings.classicMealPowers;
function strengthSettings(type) {
    const s = cfg().mealStrengths, key = { yield: "yield", iv: "iv", shiny: "shiny", catch: "catchRate", exp: "experience", dubious: "dubious" }[type];
    return key ? s[key] : { direct: 0, seasoning: 0, cap: 0 };
}
const direct = (type) => Math.max(0, strengthSettings(type).direct);
const seasoningStrength = (type) => Math.min(direct(type), Math.max(0, strengthSettings(type).seasoning));
const capOf = (type) => Math.max(direct(type), Math.max(0, strengthSettings(type).cap));
// MealLoadout.WeightSettings.of
export function weight(axis, target) {
    const c = cfg();
    if (classic()) {
        const k = c.classicSettings;
        if (axis === "type") return { spawn: k.typeMultiplier, seasoning: 0, nonWeight: k.typeNonMatchMultiplier };
        if (axis === "egg_group") return { spawn: k.eggGroupMultiplier, seasoning: 0, nonWeight: k.eggGroupNonMatchMultiplier };
        if (axis === "herd_frequency") return { spawn: k.herdFrequencyMultiplier, seasoning: 0, nonWeight: k.herdFrequencyNonHerdMultiplier };
        return { spawn: 1, seasoning: 0, nonWeight: 1 };
    }
    if (axis === "yield") return { spawn: 1, seasoning: c.yieldMultipliers[target]?.seasoningWeightMultiplier ?? 0.5, nonWeight: 1 };
    const pair = axis === "type" ? c.typeMultipliers[target] : axis === "egg_group" ? c.eggGroupMultipliers[target === "water3" ? "water23" : target] : c.herdSettings.herdFrequency;
    return { spawn: pair?.spawnWeightMultiplier ?? 1, seasoning: pair?.seasoningWeightMultiplier ?? 0, nonWeight: pair?.nonWeightMultiplier ?? 1 };
}
// MealLoadout.Scale.of: a base and a step for each seasoning
export function scale(type) {
    const c = cfg();
    if (classic()) {
        const k = c.classicSettings;
        return { tera: [k.teraChance, 0], nature: [0, k.natureChancePerMint], hidden_ability: [0, k.hiddenAbilityChancePerSauce], duration: [0, k.durationSeasoningSeconds * 20],
            exp: [k.expMultiplier, 0], catch: [k.catchMultiplier, 0], shiny: [k.shinyMultiplier, 0], iv: [k.ivMinimum, 0], tiny: [k.tinyChance, 0], giant: [k.giantChance, 0],
            alpha_frequency_increase: [k.alphaIncreaseChance, 0], alpha_frequency_decrease: [k.alphaDecreaseChance, 0] }[type] ?? [0, 0];
    }
    const b = c.boostSettings, h = c.herdSettings;
    return { tera: [b.teraBaseChance, b.teraSeasoningChance], nature: [0, b.natureSeasoningChance], hidden_ability: [0, b.hiddenAbilitySeasoningChance],
        exp: [b.expBaseMultiplier, b.expSeasoningMultiplier], catch: [b.catchBaseMultiplier, b.catchSeasoningMultiplier], shiny: [b.shinyBaseMultiplier, b.shinySeasoningMultiplier],
        iv: [b.ivBaseMinimum, b.ivSeasoningMinimum], tiny: [b.tinyBaseChance, b.tinySeasoningChance], giant: [b.giantBaseChance, b.giantSeasoningChance],
        duration: [0, c.effectDuration.durationSeasoningSeconds * 20], alpha_frequency_increase: [h.alphaIncreaseBaseChance, h.alphaIncreaseSeasoningChance],
        alpha_frequency_decrease: [h.alphaDecreaseBaseChance, h.alphaDecreaseSeasoningChance] }[type] ?? [0, 0];
}
const ivMaximum = () => (classic() ? [cfg().classicSettings.ivMaximum, 0] : [cfg().boostSettings.ivBaseMaximum, cfg().boostSettings.ivSeasoningMaximum]);
const ivCap = () => (classic() ? cfg().classicSettings.ivMaximum : cfg().boostSettings.ivMaxValue);
const weighted = (type) => ["type", "egg_group", "herd_frequency_increase", "herd_frequency_decrease"].includes(type);
const resolvedSeparately = (type) => weighted(type) || ["tera", "nature", "hidden_ability", "tiny", "giant", "duration", "alpha_frequency_increase", "alpha_frequency_decrease"].includes(type) || !isActive(type);
const keptInClassic = (type) => type === "nature" || type === "hidden_ability" || type === "duration";
export const seasoningFactor = (w, count) => 1 + w.seasoning * count;
const K = (axis, target = "") => `${axis}|${target}`;
const splitKey = (key) => { const i = key.indexOf("|"); return [key.slice(0, i), key.slice(i + 1)]; };
function seasoningCounts(m, axis) {
    const counts = new Map();
    for (const e of m.seasonings) if (axisOf(e.type) === axis) counts.set(e.target, (counts.get(e.target) ?? 0) + e.count);
    return counts;
}
const typeCount = (m, type) => m.seasonings.filter((e) => e.type === type).reduce((a, e) => a + e.count, 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function combine(m) {
    if (classic()) {
        const kept = m.seasonings.filter((e) => keptInClassic(e.type));
        m = meal(m.primary, kept, kept.length ? m.slots : 0, {});
    }
    const combined = new Map(), primaryStrengths = new Map();
    const add = (e, s, cap) => {
        const key = K(axisOf(e.type), e.target), cur = combined.get(key);
        combined.set(key, cur ? { s: cur.s + s, cap: Math.min(cur.cap, Math.abs(cap)) } : { s, cap: Math.abs(cap) });
    };
    if (m.primary && !resolvedSeparately(m.primary.type)) {
        const s = direct(m.primary.type) * directionOf(m.primary.type);
        primaryStrengths.set(K(axisOf(m.primary.type), m.primary.target), s);
        add(m.primary, s, capOf(m.primary.type));
    }
    for (const e of m.seasonings) {
        if (e.type === "yield" || resolvedSeparately(e.type)) continue;
        add(e, seasoningStrength(e.type) * (e.count / 3) * directionOf(e.type), capOf(e.type));
    }
    const resolved = new Map();
    for (const [key, v] of combined) {
        const cap = Math.max(0, v.cap);
        let s = clamp(v.s, -cap, cap);
        const p = primaryStrengths.get(key) ?? 0;
        if (p !== 0 && s * p < 0) s = 0;
        resolved.set(key, s);
    }
    // addTargetedWeights for types and egg groups
    for (const axis of ["type", "egg_group"]) {
        const main = m.primary && axisOf(m.primary.type) === axis ? m.primary : null, counts = seasoningCounts(m, axis);
        if (main) {
            const w = weight(axis, main.target);
            resolved.set(K(axis, main.target), w.spawn * seasoningFactor(w, counts.get(main.target) ?? 0));
            resolved.set(K(`${axis}_cut`), w.nonWeight);
        }
        for (const [target, count] of counts) if (!main || main.target !== target) resolved.set(K(`${axis}_seasoning`, target), seasoningFactor(weight(axis, target), count));
    }
    // addHerdFrequency
    {
        const axis = "herd_frequency", main = m.primary && axisOf(m.primary.type) === axis ? m.primary : null;
        const up = typeCount(m, "herd_frequency_increase"), down = typeCount(m, "herd_frequency_decrease");
        if (main || up !== down) {
            const w = weight(axis, ""), dir = main ? directionOf(main.type) : up > down ? 1 : -1;
            const base = !main ? 1 : dir > 0 ? w.spawn : 1 / w.spawn;
            resolved.set(K(axis), dir * base * seasoningFactor(w, up) / seasoningFactor(w, down));
            if (main) resolved.set(K(`${axis}_cut`), dir > 0 ? w.nonWeight : 1 / w.nonWeight);
        }
    }
    // addYieldBonuses
    {
        const drink = m.primary?.type === "yield" ? m.primary.target : null;
        for (const [target, count] of seasoningCounts(m, "yield")) if (drink !== target) resolved.set(K("yield_bonus", target), seasoningFactor(weight("yield", target), count));
    }
    // addTera
    {
        const [base, per] = scale("tera"), main = m.primary?.type === "tera" ? m.primary : null, counts = seasoningCounts(m, "tera");
        if (main) resolved.set(K("tera", main.target), base + per * (counts.get(main.target) ?? 0));
        for (const [target, count] of counts) if (!main || main.target !== target) resolved.set(K("tera", target), per * count);
    }
    // addSeasoningChance: nature and hidden ability
    for (const type of ["nature", "hidden_ability"]) for (const [target, count] of seasoningCounts(m, axisOf(type))) resolved.set(K(axisOf(type), target), scale(type)[1] * count);
    // addSize
    {
        const main = m.primary && (m.primary.type === "tiny" || m.primary.type === "giant") ? m.primary.type : null;
        for (const type of ["tiny", "giant"]) {
            const [base, per] = scale(type), count = typeCount(m, type);
            if (main === type) resolved.set(K("scale"), directionOf(type) * extremeSizeChance([base, per], count));
            else if (count > 0) resolved.set(K("scale_seasoning", type), directionOf(type) * Math.min(1, per * count));
        }
    }
    // addAlpha
    {
        const chanceOf = (type) => { const [base, per] = scale(type); return clamp((m.primary?.type === type ? base : 0) + per * typeCount(m, type), 0, 1); };
        const chance = chanceOf("alpha_frequency_increase"), suppress = chanceOf("alpha_frequency_decrease");
        if (chance > 0) { resolved.set(K("alpha_chance"), chance); resolved.set(K("alpha_frequency"), 1); }
        if (suppress > 0) { resolved.set(K("alpha_suppress"), suppress); resolved.set(K("alpha_frequency", "alpha_suppress"), -1); }
    }
    return { effects: Object.fromEntries(resolved), potency: m.potency ?? {} };
}
export const strengthOf = (loadout, axis, target = "") => loadout?.effects?.[K(axis, target)] ?? 0;
// ActiveMealResolver.axisEffects: an axis's non-zero effects, by target
export function axisEffects(loadout, axis) {
    return Object.entries(loadout?.effects ?? {}).map(([key, v]) => [...splitKey(key), v]).filter(([a, , v]) => a === axis && v !== 0).sort((x, y) => (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
}
export const totalStrength = (loadout, axis) => axisEffects(loadout, axis).reduce((a, [, , v]) => a + Math.abs(v), 0);
export function chooseTarget(loadout, axis, roll) {
    const effects = axisEffects(loadout, axis), total = effects.reduce((a, [, , v]) => a + Math.abs(v), 0);
    if (total <= 0) return null;
    let cursor = clamp(roll, 0, 1 - 1e-7) * total;
    for (const [, target, v] of effects) { cursor -= Math.abs(v); if (cursor < 0) return target; }
    return effects[effects.length - 1][1];
}
// ProgressiveMealPotency
export function extremeSizeChance([base, per], boosters) { return clamp(base + per * clamp(boosters, 0, 3), 0, 1); }
const multiplier = ([base, per], nuggets) => Math.max(1, base + per * clamp(nuggets, 0, 3));
export const shinyMultiplier = (nuggets) => multiplier(scale("shiny"), nuggets);
export const catchMultiplier = (nuggets) => multiplier(scale("catch"), nuggets);
export const expMultiplier = (nuggets) => { const [base, per] = scale("exp"); return Math.max(0, base + per * clamp(nuggets, 0, 3)); };
export function ivRange(nuggets) {
    const [minBase, minPer] = scale("iv"), [maxBase, maxPer] = ivMaximum(), n = clamp(nuggets, 0, 3), cap = clamp(ivCap(), 0, 31);
    const max = clamp(Math.round(maxBase + maxPer * n), 0, cap), min = Math.round(minBase + minPer * n);
    return [clamp(min, 0, max), max];
}
export function feedingAmount(amount, matchingSlots, feeding) {
    const m = feeding.baseMultiplier + feeding.perSeasoningMultiplier * clamp(matchingSlots, 0, 3);
    return Math.round(Math.max(0, amount) * Math.max(0, m));
}

// --- the active meals (ActiveMealState), kept on the player as [{e: effects, p: potency, t: primary type, x: expires}] --
const ACTIVE = "cobblemon:cc_meals";
const OPPOSITES = [["tiny", "giant"], ["herd_frequency_increase", "herd_frequency_decrease"], ["alpha_frequency_increase", "alpha_frequency_decrease"]];
const now = () => { try { return world.getAbsoluteTime(); } catch (e) { return system.currentTick; } };
function stored(player) { try { return JSON.parse(player.getDynamicProperty(ACTIVE) ?? "[]"); } catch (e) { return []; } }
export function activeMeals(player, at = now()) { return stored(player).filter((m) => m.x > at); }
function oppositeAxes(type) {
    if (type === "tiny" || type === "giant") return ["scale"];
    if (type?.startsWith("herd_frequency")) return ["herd_frequency", "herd_frequency_cut"];
    if (type?.startsWith("alpha_frequency")) return ["alpha_frequency", "alpha_chance", "alpha_suppress"];
    return [];
}
// ActiveMeal.without: what an older meal keeps once a newer one is eaten beside it
function without(old, newer, newerPrimary) {
    const effects = { ...old.e };
    for (const key of Object.keys(newer.effects)) if (!splitKey(key)[0].endsWith("_cut")) delete effects[key];
    if (newerPrimary && old.t && OPPOSITES.some((g) => g.includes(newerPrimary) && g.includes(old.t))) {
        const axes = oppositeAxes(old.t);
        for (const key of Object.keys(effects)) if (axes.includes(splitKey(key)[0])) delete effects[key];
    }
    for (const key of Object.keys(effects)) {
        const [axis] = splitKey(key);
        if (!axis.endsWith("_cut")) continue;
        const base = axis.slice(0, -4);
        if (!Object.keys(effects).some((k) => splitKey(k)[0] === base)) delete effects[key];
    }
    return { ...old, e: effects };
}
export function addMeal(player, loadout, primaryType, duration) {
    const at = now(), stacking = !!cfg().globalSettings.allowMultipleActiveMeals;
    const meals = [];
    if (stacking) for (const m of activeMeals(player, at)) {
        const left = without(m, loadout, primaryType);
        if (!Object.keys(m.e).length || Object.keys(left.e).length) meals.push(left);
    }
    meals.push({ e: loadout.effects, p: loadout.potency, t: primaryType ?? null, x: at + Math.max(1, duration) });
    const max = stacking ? Math.max(1, cfg().globalSettings.maxActiveMeals) : 1;
    while (meals.length > max) meals.shift();
    try { player.setDynamicProperty(ACTIVE, JSON.stringify(meals)); } catch (e) { }
    D.mealsChanged?.(player);
    return meals;
}
export function clearMeals(player) { try { player.setDynamicProperty(ACTIVE, undefined); } catch (e) { } D.mealsChanged?.(player); }
const loadoutOf = (m) => ({ effects: m.e, potency: m.p ?? {} });
// getActive: every active meal's effects together, the newest's potency
export function currentLoadout(player) {
    const meals = activeMeals(player);
    if (!meals.length) return null;
    return { effects: Object.assign({}, ...meals.map((m) => m.e)), potency: meals[meals.length - 1].p ?? {} };
}
// newestWith: the newest meal with a power on the axis
export function currentWith(player, axis) {
    const meals = activeMeals(player);
    for (let i = meals.length - 1; i >= 0; i--) if ((meals[i].e[K(axis)] ?? 0) > 0) return loadoutOf(meals[i]);
    return null;
}
// the powers shown for an active meal (ActiveMealState.displayEffect: each effect's power on its axis, by direction)
export function displayedPowers(loadout) {
    const out = new Set();
    for (const [key, v] of Object.entries(loadout.effects)) {
        if (!Number.isFinite(v) || v === 0) continue;
        let [axis, target] = splitKey(key);
        if (axis.endsWith("_cut")) continue;
        axis = axis === "yield_bonus" ? "yield" : axis.endsWith("_seasoning") ? axis.slice(0, -"_seasoning".length) : axis;
        const type = Object.keys(TYPES).find((t) => isActive(t) && axisOf(t) === axis && v * directionOf(t) > 0);
        if (type) out.add(effectName(entry(type, target)));
    }
    return [...out];
}
function clock(ticks) { const s = Math.max(0, Math.round(ticks / 20)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
export function describeMeals(player) {
    const at = now(), meals = activeMeals(player, at);
    if (!meals.length) return [join("§7", keyed("cbm.cc.no_meal", "No meal is active."))];
    return meals.flatMap((m) => [`§eSatiated §7(${clock(m.x - at)})`, ...displayedPowers(loadoutOf(m)).map((name) => ` §9${name}`)]);
}

// --- eating (PreparedFoodItem.finishUsing, MealConsumption.capture and consume) -------------------------------------
const PREPARED = new Set(["curry", "cake", "sandwich", "drink", "salad", "food"]);
export function activatesMeal(id) {
    const item = CC_ITEMS[id];
    if (!item || !PREPARED.has(item.kind)) return false;
    return item.kind === "salad" || item.kind === "food" ? !!item.active : true;
}
export function primaryOf(id) { const e = CC_ITEMS[id]?.effect; return e ? fromPrimaryStatusEffectId(e[0]) : null; }
// MealConsumption.duration: the food's longest effect, else satiatedEffectDuration (a setting's own duration where
// the effect reads one: the enum's ticks are the default settings')
export function durationOf(id) { return CC_ITEMS[id]?.effect?.[1] ?? cfg().effectDuration.satiatedEffectDuration; }
export function eatMeal(player, id, seasoned) {
    const m = meal(primaryOf(id), seasoned?.seasonings ?? [], seasoned?.slots ?? 0, seasoned?.potency ?? {});
    const loadout = combine(m);
    const bonus = Math.round(scale("duration")[1] * m.seasonings.filter((e) => e.type === "duration").reduce((a, e) => a + e.count, 0));
    addMeal(player, loadout, m.primary?.type ?? null, durationOf(id) + bonus);
    try { player.sendMessage(join(...describeMeals(player).flatMap((l, i) => (i ? ["\n", l] : [l])))); } catch (e) { }
    return loadout;
}

// --- the spawn powers (influence/) -----------------------------------------------------------------------------------
export function nearestPlayer(dimension, location) {
    const r = cfg().boostSettings.effectDistanceBlocks;
    try { return dimension.getPlayers({ location, maxDistance: r, closest: 1 })[0]; } catch (e) { return undefined; }
}
const hasType = (form, t) => (form.types ?? []).includes(t);
const inEggGroup = (form, t) => (form.eggGroups ?? []).some((g) => (t === "water23" && (g === "water_2" || g === "water_3")) || g.replace(/_/g, "") === t);
const yields = (form, stat) => (form.evYield?.[Object.keys(YIELD_TARGETS).find((k) => YIELD_TARGETS[k] === stat)] ?? 0) > 0;
// TargetedWeight.formMultiplier for one meal
function targetedMultiplier(form, loadout, axis, matches) {
    const mains = axisEffects(loadout, axis), seasonings = axisEffects(loadout, `${axis}_seasoning`);
    if (!mains.length && !seasonings.length) return 1;
    const cut = strengthOf(loadout, `${axis}_cut`);
    let m = 1;
    if (mains.length) {
        let matched = false;
        for (const [, target, v] of mains) if (matches(form, target)) { m *= v; matched = true; }
        if (!matched) m *= seasonings.some(([, target]) => matches(form, target)) ? Math.min(1, 2 * cut) : cut;
    }
    for (const [, target, v] of seasonings) if (matches(form, target)) m *= v;
    return m;
}
// the weight a species' spawn takes from the meals: TypeInfluence, EggGroupInfluence, YieldInfluence's bonus and
// HerdInfluence (a herd's own, an ordinary spawn the cut). null: it may not spawn (DubiousInfluence, or a drink's EV
// yield the species does not give: YieldInfluence.affectSpawnable)
export function spawnMultiplier(form, meals, herd = null) {
    let m = 1, herds = 1, cut = 1, active = false;
    for (const loadout of meals) {
        if (strengthOf(loadout, "dubious") > 0) return null;
        const drinks = axisEffects(loadout, "yield");
        if (drinks.length && !drinks.some(([, target]) => yields(form, target))) return null;
        m *= targetedMultiplier(form, loadout, "type", hasType);
        m *= targetedMultiplier(form, loadout, "egg_group", inEggGroup);
        let bonus = 0;
        for (const [, target, v] of axisEffects(loadout, "yield_bonus")) if (yields(form, target)) bonus += Math.max(0, v - 1);
        if (bonus > 0) m *= 1 + bonus;
        const h = Math.abs(strengthOf(loadout, "herd_frequency"));
        if (h !== 0) { active = true; herds *= h; const c = strengthOf(loadout, "herd_frequency_cut"); if (c > 0) cut *= c; }
    }
    if (active) m *= herd === "ordinary" ? herds : herd === "alpha" ? 1 : cut;
    return m;
}
// the most any species could take from these meals, so a spawn is kept at its own share of that
let topCache = { key: "", top: 1 };
export function topMultiplier(meals, forms) {
    const key = JSON.stringify(meals.map((l) => l.effects));
    if (topCache.key === key) return topCache.top;
    let top = 0;
    for (const form of forms()) for (const herd of [null, "ordinary", "alpha"]) { const m = spawnMultiplier(form, meals, herd); if (m !== null && m > top) top = m; }
    topCache = { key, top: top || 1 };
    return topCache.top;
}
// a natural spawn about a player with active meals: whether it is taken back. form {types, eggGroups, evYield}
export function keepsSpawn(player, form, herd = null, rand = Math.random) {
    const meals = activeMeals(player).map(loadoutOf);
    if (!meals.length) return true;
    const m = spawnMultiplier(form, meals, herd);
    if (m === null) return false;
    const top = topMultiplier(meals, D.allForms ?? (() => [form]));
    return rand() < m / top;
}
// ScaleBiasSelector.selectScale
export function selectScale(tiny, extremeChance, categoryRoll, scaleRoll, min, max) {
    const extreme = categoryRoll < clamp(extremeChance, 0, 1);
    const category = tiny ? (extreme ? 0 : 1) : (extreme ? 4 : 3);
    const range = Math.max(max - min, 0.0001), segment = range / 5;
    return min + segment * (category + clamp(scaleRoll, 0, 1 - 1e-7));
}
// ShinySpawnEvent.additionalRollChance
export function additionalRollChance(baseRate, mult) {
    if (baseRate <= 1 || mult <= 1) return 0;
    const base = 1 / baseRate, boosted = Math.min(1, base * mult);
    return clamp((boosted - base) / (1 - base), 0, 1);
}
// NatureTargetSelector
const NEUTRAL = ["hardy", "docile", "serious", "bashful", "quirky"];
export function natureFor(target, roll) { return target !== "neutral" ? target : NEUTRAL[Math.floor(clamp(roll, 0, 1 - 1e-7) * NEUTRAL.length)]; }
// what the meals do to a wild Pokemon that spawned about the player (the influences' affectSpawn and StatInfluence's
// IVs): v is main.js's view of the entity. leader: false for a herd member other than its first (no alpha chance)
export function onSpawn(player, v, leader = true, rand = Math.random) {
    const meals = activeMeals(player);
    if (!meals.length) return;
    const loadout = currentLoadout(player);
    const newestWith = (axis) => currentWith(player, axis);
    // StatInfluence: every IV in the range the nuggets give
    const ivMeal = newestWith("iv");
    if (ivMeal) { const [lo, hi] = ivRange(ivMeal.potency.gold_nuggets ?? 0); v.setIvs(Object.fromEntries(["hp", "atk", "def", "spa", "spd", "spe"].map((s) => [s, lo + Math.floor(rand() * (hi - lo + 1))]))); }
    // TeraInfluence
    const tera = totalStrength(loadout, "tera");
    if (tera > 0 && rand() < Math.min(1, tera)) { const t = chooseTarget(loadout, "tera", rand()); if (t) v.setTera(t); }
    // NatureInfluence
    const nature = totalStrength(loadout, "nature");
    if (nature > 0 && rand() < Math.min(1, nature)) { const t = chooseTarget(loadout, "nature", rand()); if (t) v.setNature(natureFor(t, rand())); }
    // ScaleInfluence (not on an alpha)
    const size = strengthOf(loadout, "scale"), tiny = Math.abs(strengthOf(loadout, "scale_seasoning", "tiny")), giant = Math.abs(strengthOf(loadout, "scale_seasoning", "giant"));
    if ((size !== 0 || tiny || giant) && !v.isAlpha()) {
        const [min, max] = v.sizeRange();
        if (size !== 0) v.setScale(selectScale(size < 0, Math.abs(size), rand(), rand(), min, max));
        else if (rand() < tiny) v.setScale(selectScale(true, 1, rand(), rand(), min, max));
        else if (rand() < giant) v.setScale(selectScale(false, 1, rand(), rand(), min, max));
    }
    // ShinyInfluence
    const shinyMeal = newestWith("shiny");
    if (shinyMeal && !v.shiny() && rand() < additionalRollChance(v.shinyRate(), shinyMultiplier(shinyMeal.potency.gold_nuggets ?? 0))) v.makeShiny();
    // HerdInfluence.affectSpawn: the alpha chance, on a single spawn or a herd's leader
    const alpha = strengthOf(loadout, "alpha_chance");
    if (leader && alpha > 0 && rand() < alpha) v.makeAlpha();
    // HiddenAbilityInfluence
    const hidden = strengthOf(loadout, "hidden_ability");
    if (hidden > 0 && rand() < Math.min(1, hidden)) v.setHiddenAbility();
}
// AlphaSuppressEvent: an alpha spawning about the player is cancelled at the meal's suppress chance
export function suppressesAlpha(player, rand = Math.random) {
    const chance = strengthOf(currentLoadout(player), "alpha_suppress");
    return chance > 0 && rand() < chance;
}
// PkmCatchRateEvent and ExpGainPreEvent: the multipliers the player's catch and EXP meals give the catch rate of the balls
// they throw and the experience their Pokemon gain, and the message the EXP one says, or null for none
export function boostsFor(player) {
    const c = player && currentWith(player, "catch"), x = player && currentWith(player, "exp");
    if (!c && !x) return null;
    return { catch: c ? catchMultiplier(c.potency.gold_nuggets ?? 0) : 1, exp: x ? expMultiplier(x.potency.gold_nuggets ?? 0) : 1,
        expMessage: String(CC_TEXT["message.cobblecuisine.expboost"] ?? "%1$s gained %2$s extra EXP!") };
}

// --- feeding (the PokemonSelectingItems: BeanItem, PokePuffItem, MalasadaItem, ShakeItem, FancyShakeItem) -------------
// Used on one of the player's Pokemon, or in the air (not sneaking) on a party member chosen from a list; sneaking, the
// player eats or drinks it. D.feeding (main.js) is the Pokemon as they change it.
const FEED_KINDS = new Set(["bean", "poke_puff", "malasada", "shake", "deluxe_shake"]);
export function feedKind(id) { const k = CC_ITEMS[id]?.kind; return FEED_KINDS.has(k) ? k : null; }
export const inTag = (tag, id) => (CC_TAGS[tag] ?? []).includes(id);
// CobbleCuisineUtils.fillsWhenFed: an item in fullnessItems' list (ids or #tags), not in its excluded one
export function fillsWhenFed(id) {
    const f = cfg().globalSettings.fullnessItems ?? {}, match = (e) => (String(e).trim().startsWith("#") ? inTag(String(e).trim().slice(1), id) : String(e).trim() === id);
    return !(f.excluded ?? []).some(match) && (f.included ?? []).some(match);
}
export const FOOD_FULLNESS = 4;
// a nature's liked and disliked flavours (Nature.favouriteFlavour: its raised stat's; dislikedFlavour: its lowered one's)
const STAT_FLAVOURS = { atk: "spicy", def: "sour", spa: "dry", spd: "bitter", spe: "sweet" };
export function flavours(nature, natures) { const [up, down] = natures?.[nature] ?? []; return { liked: STAT_FLAVOURS[up] ?? null, disliked: STAT_FLAVOURS[down] ?? null }; }
export function reaction(flavour, nature, natures) {
    if (!flavour) return "neutral";
    const f = flavours(nature, natures);
    return f.liked === flavour ? "liked" : f.disliked === flavour ? "disliked" : "neutral";
}
// a shake's EVs: its own (ShakeBlendMath.baseEv by tier and shakeEvPower) and its seasonings' (ShakeEvComponent),
// and its dominant flavour (the FLAVOUR component), both kept in its lore
const STAT_KEY = { hp: "hp", attack: "atk", defence: "def", special_attack: "spa", special_defence: "spd", speed: "spe" };
const BASE_EV_BY_POWER = [[4, 6, 8], [6, 8, 10], [8, 10, 12]];
export function baseEv(tier, power) { return BASE_EV_BY_POWER[clamp(power, 0, 2)][clamp(tier - 1, 0, 2)]; }
const STAT_WORDS = { hp: "HP", atk: "Attack", def: "Defense", spa: "Sp. Atk", spd: "Sp. Def", spe: "Speed" };
export function shakeExtrasLore(extras, flavour) {
    const lines = [];
    const parts = Object.entries(extras ?? {}).filter(([, n]) => n > 0).map(([stat, n]) => `+${n} ${STAT_WORDS[stat]}`);
    if (parts.length) lines.push(`§6Extra EVs: ${parts.join(", ")}`);
    if (flavour) lines.push(`§7Flavour: ${flavour[0].toUpperCase()}${flavour.slice(1)}`);
    return lines;
}
export function shakeFromLore(lines) {
    const extras = {};
    let flavour = null;
    for (const raw of lines ?? []) {
        const line = plainText(raw);
        const e = line.match(/^Extra EVs: (.+)$/);
        if (e) for (const part of e[1].split(", ")) { const m = part.match(/^\+(\d+) (.+)$/), stat = m && Object.keys(STAT_WORDS).find((k) => STAT_WORDS[k] === m[2]); if (stat) extras[stat] = (extras[stat] ?? 0) + Number(m[1]); }
        const f = line.match(/^Flavour: (\w+)$/);
        if (f) flavour = f[1].toLowerCase();
    }
    return { extras, flavour };
}
export function shakeEvs(id, lore) {
    const item = CC_ITEMS[id], out = {};
    const base = baseEv(item?.tier ?? 1, cfg().boostSettings.shakeEvPower ?? 0), stat = STAT_KEY[item?.stat] ?? item?.stat;
    if (base > 0 && stat) out[stat] = base;
    for (const [s, n] of Object.entries(shakeFromLore(lore).extras)) out[s] = (out[s] ?? 0) + n;
    return out;
}
// ShakeBlendMath: a berry's shake colour (cobblecuisine:<colour>_berry) and rank (<colour>_group1 to 3), a vitamin's stat;
// three berries of one colour in the Mixer make the shake of their rank sum's tier (3 to 4 low, 5 to 7 medium, 8 to 9 high)
const SHAKE_COLOURS = { green: "hp", red: "atk", purple: "def", yellow: "spa", blue: "spd", pink: "spe" };
const VITAMINS = { "cobblemon:hp_up": "hp", "cobblemon:protein": "atk", "cobblemon:iron": "def", "cobblemon:calcium": "spa", "cobblemon:zinc": "spd", "cobblemon:carbos": "spe" };
export function berryColour(id) { return Object.keys(SHAKE_COLOURS).find((c) => inTag(`cobblecuisine:${c}_berry`, id)) ?? null; }
export function berryRank(id, colour) { for (let r = 1; r <= 3; r++) if (colour && inTag(`cobblecuisine:${colour}_group${r}`, id)) return r; return 0; }
export function shakeTier(sum) { return sum <= 4 ? 1 : sum <= 7 ? 2 : 3; }
export function blendShake(ids) {
    const berries = ids.filter((id) => id && berryColour(id));
    if (berries.length !== 3) return null;
    const colour = berryColour(berries[0]);
    if (berries.some((id) => berryColour(id) !== colour)) return null;
    const sum = berries.reduce((a, id) => a + berryRank(id, colour), 0);
    if (sum < 3 || sum > 9) return null;
    return `cobblecuisine:${["low", "medium", "high"][shakeTier(sum) - 1]}_${colour}_shake`;
}
export function seasoningStat(id) { const c = berryColour(id); return c ? SHAKE_COLOURS[c] : inTag("cobblemon:vitamins", id) ? VITAMINS[id] ?? null : null; }
export function seasoningEv(id) { const c = berryColour(id); return c ? clamp(berryRank(id, c), 0, 3) : VITAMINS[id] && inTag("cobblemon:vitamins", id) ? 2 : 0; }
// ShakeSeasoningProcessor (shake_effects): each seasoning's EVs on its stat; and Cobblemon's flavour processor: the
// seasonings' flavours summed, the strongest the shake's (FlavourComponent.getDominantFlavours, the first of them)
export function shakeSeasoned(proc, ids, seasonings) {
    const out = {};
    if (proc.includes("cobblecuisine:shake_effects")) {
        const extras = {};
        for (const id of ids) { const stat = seasoningStat(id), ev = seasoningEv(id); if (stat && ev > 0) extras[stat] = (extras[stat] ?? 0) + ev; }
        if (Object.keys(extras).length) out.extras = extras;
    }
    if (proc.includes("flavour")) {
        const sums = {};
        for (const id of ids) for (const [f, v] of Object.entries(seasonings[id]?.flavours ?? {})) sums[f] = (sums[f] ?? 0) + v;
        const top = Math.max(0, ...Object.values(sums));
        const first = top > 0 ? Object.keys(sums).find((f) => sums[f] === top) : null;
        if (first) out.flavour = first.toLowerCase();
    }
    return Object.keys(out).length ? out : null;
}
const say = (key, ...args) => { let t = String(CC_TEXT[key] ?? key), i = 0; return t.replace(/%(\d)\$s|%s/g, (m, n) => String(args[n ? Number(n) - 1 : i++] ?? "")); };
// one feeding, as applyToPokemon: what it changed, said to the player; false when it could not (canUseOnPokemon) or
// changed nothing, and the item is kept. f is main.js's view of the Pokemon (D.feeding), which gathers the changes and
// sends them on commit; rand a 0 to 1 roll
export async function feed(player, f, id, lore, rand = Math.random) {
    const kind = feedKind(id);
    if (!kind || !f) return false;
    if (fillsWhenFed(id) && f.isFull()) return false;
    const name = f.name(), potency = mealFromLore(lore)?.potency ?? {}, items = cfg().itemSettings;
    const nature = f.nature(), natures = D.NATURES;
    let message = null, bottle = false, applied = false;
    if (kind === "bean") {
        if (f.friendship() >= 255) return false;
        applied = f.addFriendship(items.beanFriendship);
        message = say("item.cobblecuisine.bean.use", name);
    } else if (kind === "poke_puff" || kind === "malasada") {
        const puff = kind === "poke_puff", flavour = puff ? null : CC_ITEMS[id].flavour;
        if (f.friendship() >= 255 && f.fullHealth()) return false;
        const pref = (amount) => (!flavour ? amount : reaction(flavour, nature, natures) === "liked" ? amount * 1.5 : reaction(flavour, nature, natures) === "disliked" ? amount * 0.75 : amount);
        const fr = puff ? items.pokePuffFriendship : items.malasadaFriendship, heal = puff ? items.pokePuffHealing : items.malasadaHealing;
        applied = f.addFriendship(feedingAmount(pref(fr.amount), potency[puff ? "iv_sweets" : "friendship_sugar"] ?? 0, fr));
        applied = f.heal(feedingAmount(pref(heal.amount), potency.healing_fruit ?? 0, heal)) || applied;
        const r = reaction(flavour, nature, natures);
        message = puff ? say("item.cobblecuisine.pokepuff.use", name) : say(`item.cobblecuisine.malasada.${r === "liked" ? "love" : r === "disliked" ? "dislike" : "use"}`, name);
    } else if (kind === "shake") {
        const wanted = shakeEvs(id, lore), evs = f.evs(), total = () => Object.values(f.evs()).reduce((a, b) => a + b, 0);
        if (total() >= 510 || !Object.keys(wanted).some((s) => (evs[s] ?? 0) < 252)) return false;
        const r = reaction(shakeFromLore(lore).flavour, nature, natures), mult = r === "liked" ? 1.2 : r === "disliked" ? 0.8 : 1;
        const granted = [];
        for (const [stat, n] of Object.entries(wanted)) {
            let amount = Math.round(n * mult);
            if (amount <= 0) continue;
            amount = Math.min(amount, 252 - (f.evs()[stat] ?? 0), 510 - total());
            if (amount <= 0) continue;
            const added = f.addEvs(stat, amount);
            if (added > 0) granted.push(`+${added} ${STAT_WORDS[stat]}`);
        }
        applied = granted.length > 0;
        bottle = true;
        message = say(`item.cobblecuisine.shake.${r === "liked" ? "love" : r === "disliked" ? "dislike" : "use"}`, name, granted.join(", "));
    } else {
        const type = CC_ITEMS[id].type, fainted = f.fainted(), between = () => 2 + Math.floor(rand() * 2);   // PRNG.nextInt(2, 4)
        let detail = "";
        bottle = true;
        if (type === 1) {
            if (fainted || f.dmax() >= 10) return false;
            const before = f.dmax(); f.setDmax(Math.min(10, before + between()));
            detail = say("item.cobblecuisine.fancyshake.effect.dmax", f.dmax() - before); applied = true;
        } else if (type === 2) {
            if (fainted) return false;
            const cleared = Object.entries(f.evs()).filter(([, n]) => n > 0).map(([s]) => s);
            if (cleared.length) { f.clearEvs(); applied = true; detail = say("item.cobblecuisine.fancyshake.effect.evs", cleared.map((s) => STAT_WORDS[s]).join(", ")); }
        } else if (type === 3) {
            if (fainted || f.level() >= 100) return false;
            const before = f.level(); f.raiseLevels(Math.min(100, before + between()) - before);
            detail = say("item.cobblecuisine.fancyshake.effect.level", Math.min(100, f.level()) - before); applied = true;
        } else if (type === 4) {
            const pp = f.restorePp(), healed = !fainted && f.heal(20);
            applied = pp || healed;
            detail = say(healed && pp ? "item.cobblecuisine.fancyshake.effect.heal_pp" : healed ? "item.cobblecuisine.fancyshake.effect.heal" : "item.cobblecuisine.fancyshake.effect.pp");
        } else if (type === 5) {
            if (fainted) return false;
            const raised = f.raisePp(3);
            applied = raised > 0;
            if (applied) detail = raised === 1 ? say("item.cobblecuisine.fancyshake.effect.max_pp") : say("item.cobblecuisine.fancyshake.effect.max_pp_multi", raised);
        } else if (type === 6) {
            if (fainted) return false;
            const added = f.learnEggMoves(between(), rand);
            applied = added > 0;
            if (applied) detail = say(added === 1 ? "item.cobblecuisine.fancyshake.effect.egg_move" : "item.cobblecuisine.fancyshake.effect.egg_moves", added);
        }
        message = say("item.cobblecuisine.fancyshake.use", name, detail);
    }
    if (!applied) return false;
    if (fillsWhenFed(id)) f.feed(FOOD_FULLNESS);
    if (f.commit && !(await f.commit())) return false;
    f.eatSound(kind === "shake" || kind === "deluxe_shake");
    try { player.sendMessage(plainText(message) === message ? `§a${message}` : message); } catch (e) { }
    D.consume?.(player, bottle);
    return true;
}
world.beforeEvents.itemUse.subscribe((event) => {
    const { source: player, itemStack } = event, id = itemStack?.typeId;
    if (player?.typeId !== "minecraft:player" || !feedKind(id) || player.isSneaking || D.inBattle?.(player)) return;
    event.cancel = true;   // sneaking, it is eaten; otherwise a party member takes it (PokemonSelectingItem.use)
    system.run(() => pickAndFeed(player, id));
});
// the party picker for a treat: every member is listed (keep), and only the one picked is fed (apply)
export function pickAndFeed(player, id) {
    D.partySelect?.(player, id, plainText(CC_TEXT[`item.${id.replace(":", ".")}`] ?? id), async (member, held) => {
        if (!(await feed(player, await D.feeding(member, player), id, held?.getLore?.() ?? []))) try { player.sendMessage(join("§7", keyed("cbm.no_effect", "It won't have any effect."))); } catch (e) { }
    });
}

// --- events ----------------------------------------------------------------------------------------------------------
export function seedsFromGrass(roll = Math.random()) { return roll < cfg().globalSettings.beanSeedsDropRate; }
world.afterEvents.playerBreakBlock.subscribe(({ player, brokenBlockPermutation, block }) => {
    if (brokenBlockPermutation?.type?.id !== "minecraft:short_grass") return;
    if (player.getGameMode?.() === "Creative") return;
    if (!seedsFromGrass()) return;
    const at = { x: block.x + 0.5, y: block.y + 0.25, z: block.z + 0.5 };
    system.run(() => { try { block.dimension.spawnItem(new ItemStack("cobblecuisine:bean_seeds", 1), at); } catch (e) { } });
});
// a meal's seasonings read from its lore: its powers' lines, or main.js's reading of the pot's seasoning names (setMealReader)
let mealReader = mealFromLore;
export function setMealReader(f) { mealReader = f; }
// the food's own effect when it is one Bedrock has: [effect, ticks] or undefined
const VANILLA_EFFECTS = new Set(["regeneration"]);
export function vanillaEffect(id) {
    const effect = CC_ITEMS[id]?.effect;
    return effect && VANILLA_EFFECTS.has(effect[0]) ? effect : undefined;
}
world.afterEvents.itemCompleteUse.subscribe(({ itemStack, source }) => {
    if (source?.typeId !== "minecraft:player") return;
    const id = itemStack?.typeId;
    // milk takes every effect away, Satiated with them, and so the meals
    if (id === "minecraft:milk_bucket") { clearMeals(source); return; }
    const effect = vanillaEffect(id);
    if (effect) try { source.addEffect(effect[0], effect[1], { amplifier: 0, showParticles: true }); } catch (e) { }
    if (activatesMeal(id)) eatMeal(source, id, mealReader(itemStack.getLore?.() ?? []));
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => { if (deadEntity?.typeId === "minecraft:player") clearMeals(deadEntity); });
system.run(() => { try { loadSettings(); } catch (e) { } });
