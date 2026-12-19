// Dynamax and Gigantamax, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown):
// GimmickTurnCheck for who may (a Dynamax Band carried, a Power Spot near), DynamaxGimmick and CobbleEvents for how it
// looks and sounds, Max Soup and Dynamax Candy. What a Dynamax does in battle (the HP, the Max and G-Max Moves and
// their effects, the three turns) is Cobblemon's own (scripts/gimmicks.js), keyed by the Pokemon's Dynamax Level and
// Gigantamax Factor, which are Cobblemon's own data too: this offers the button (battle.gimmicks) and Dynamaxes the
// Pokemon (battle.before_moves' state effect), in its Gigantamax look when it has the factor.
import { BlockVolume } from "@minecraft/server";
import { DYNAMAX_BANDS, CANNOT_DYNAMAX, POWER_SPOT_RANGE, DYNAMAX_TEXT, MAX_DYNAMAX_LEVEL } from "./dynamax_data.js";
import { OMNI_RINGS } from "./tera_data.js";
import { carries, sound, entityOf } from "./util.js";
import { hasLook } from "./looks.js";
import { tr, keyed, join, pokemonText } from "./text.js";

const BANDS = new Set([...DYNAMAX_BANDS, ...OMNI_RINGS]), BLOCKED = new Set(CANNOT_DYNAMAX);
export const DYNAMAX_ITEMS = new Set(["mega_showdown:max_soup", "mega_showdown:dynamax_candy"]);
// GimmickTurnCheck.hasGimmick(DYNAMAX): a Dynamax Band the trainer carries
export const hasBand = (player) => carries(player, BANDS);
// PlayerUtils.isBlockNearby(POWER_SPOT, powerSpotRange): a Power Spot in the cube that far round the trainer
export function nearPowerSpot(player) {
    try {
        const { x, y, z } = player.location, r = POWER_SPOT_RANGE, dim = player.dimension;
        const lo = Math.max(dim.heightRange.min, Math.floor(y) - r), hi = Math.min(dim.heightRange.max - 1, Math.floor(y) + r);
        // containsBlock wants a BlockVolume: a plain { from, to } throws, which read as no Power Spot
        const volume = new BlockVolume({ x: Math.floor(x) - r, y: lo, z: Math.floor(z) - r }, { x: Math.floor(x) + r, y: hi, z: Math.floor(z) + r });
        return dim.containsBlock(volume, { includeTypes: ["mega_showdown:power_spot"] }, true);
    } catch (e) { return false; }
}
// a species with a Gigantamax look in the pack (its G-Max Move is Cobblemon's, which the core finds by the species)
export const canGigantamax = (typeId) => hasLook(typeId, "gmax");

// the player's Pokemon that may Dynamax now: not Dynamaxed, Transformed or Mega, nor one that could Mega Evolve
// instead, of a species that may, a band carried and a Power Spot near; the offer is { gmax } (whether it Gigantamaxes)
export function maxOffer(p, player, megaPossible) {
    if (!p || p.hp <= 0 || p.dynamaxed || p.transformed || megaPossible || BLOCKED.has(p.species) || String(p.form ?? "").startsWith("mega")) return null;
    if (!hasBand(player) || !nearPowerSpot(player)) return null;
    return { gmax: !!p.gmaxFactor && canGigantamax(p.species) };
}
// Showdown's dynamax condition onStart: the Gigantamax look for a Pokemon with the factor, the Dynamax at its level (the
// core's: HP, Max Moves, three turns), the sound (dynamaxStarted) and the line
export function maxEffects(p) {
    const gmax = !!p.gmaxFactor && canGigantamax(p.species), out = [];
    if (gmax) out.push({ form: { pokemon: p.entity, form: "gmax" } });
    out.push({ state: { pokemon: p.entity, dynamax: { level: p.dmaxLevel ?? 0, gmax } } });
    sound(entityOf(p.entity), "mega_showdown.dynamaxing", { volume: 0.6, pitch: 0.8 });
    out.push({ say: join("§c", gmax ? tr("cobblemon.battle.start.gmax", "%1$s Gigantamaxed!", pokemonText(p)) : tr("cobblemon.battle.start.dynamax", "%1$s Dynamaxed!", pokemonText(p))) });
    return out;
}

// out of battle, used on one of the trainer's Pokemon (item.use, with its pokemon.get answer). Max Soup (MaxSoup) turns
// its Gigantamax Factor on, or off again, for a species with a Gigantamax form, and hands back the bowl; Dynamax Candy
// (DynamaxCandy) raises its Dynamax Level by one up to maxDynamaxLevel. The edit to make, the message and whether the
// item is spent, or null when it would do nothing
export function dynamaxItem(id, pokemon, name) {
    if (id === "mega_showdown:max_soup") {
        if (!canGigantamax(pokemon.species)) return null;
        const on = !pokemon.gmaxFactor;
        return { set: { gmaxFactor: on }, text: join("§a", on ? keyed("message.mega_showdown.gmax_possible", DYNAMAX_TEXT.gmax_possible) : keyed("message.mega_showdown.gmax_not_possible", DYNAMAX_TEXT.gmax_not_possible)), bowl: true, drink: true };
    }
    if (id === "mega_showdown:dynamax_candy") {
        if (BLOCKED.has(pokemon.species)) return null;
        const level = pokemon.dmaxLevel ?? 0;
        if (level >= MAX_DYNAMAX_LEVEL) return { text: join("§c", keyed("message.mega_showdown.dmax_level_cap", DYNAMAX_TEXT.dmax_level_cap)), keep: true };
        return { set: { dmaxLevel: level + 1 }, text: join("§a", tr("message.mega_showdown.dmax_level_up", DYNAMAX_TEXT.dmax_level_up, name, level + 1)), sparkle: true };
    }
    return null;
}
