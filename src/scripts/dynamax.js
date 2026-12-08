// Dynamax and Gigantamax, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck
// for who may Dynamax (a Dynamax Band, which counts anywhere in the inventory, Bedrock having no accessory slots, and a
// Power Spot within powerSpotRange), MaxGimmick for how it looks (four times the size over three seconds, red clouds over
// the head, the Gigantamax look for a Pokemon given Max Soup), and Showdown's Dynamax for what it does in battle. One
// Pokemon a side a battle may Dynamax, for three turns: its HP and max HP rise by 1.5 plus 0.05 a Dynamax Level, its
// moves become Max Moves (G-Max Moves where its Gigantamax form has one of that type), it cannot flinch or be forced out,
// and it shrinks back when the three turns are up, when it switches out, or when the battle ends.
// main.js hands over what this needs (initDynamax) and shows the Dynamax button (BattleGimmickButton) while canDynamax holds.
import { BlockVolume } from "@minecraft/server";
import { startDynamax } from "./gimmicks.js";
import { DYNAMAX_BANDS, CANNOT_DYNAMAX, POWER_SPOT_RANGE, DYNAMAX_TEXT } from "./dynamax_data.js";
import { OMNI_RINGS } from "./tera_data.js";
import { VARIANT_LOOKS } from "./variants.js";

let D = null;   // main.js's functions and constants
let GMAX_MOVE = {};   // Showdown species name -> its G-Max Move (isMax "Charizard": gmaxwildfire)
export function initDynamax(deps) {
    D = deps;
    GMAX_MOVE = {};
    for (const [id, m] of Object.entries(D.MOVES)) if (typeof m.isMax === "string") GMAX_MOVE[m.isMax] = id;
}
const BANDS = new Set([...DYNAMAX_BANDS, ...OMNI_RINGS]), BLOCKED = new Set(CANNOT_DYNAMAX);
// GimmickTurnCheck.hasGimmick(DYNAMAX): a Dynamax Band the trainer carries
export function hasBand(player) {
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) if (BANDS.has(inv.getItem(i)?.typeId)) return true;
        const off = player.getComponent("minecraft:equippable")?.getEquipment("Offhand");
        return BANDS.has(off?.typeId);
    } catch (e) { return false; }
}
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
// a species' Gigantamax look and G-Max Move, when the pack has both
export function gmaxMoveOf(typeId) {
    const looks = VARIANT_LOOKS[typeId] ?? [];
    if (!looks.some((l) => l[0] === "gmax")) return null;
    return GMAX_MOVE[D?.POKEMON[typeId]?.name] ?? null;
}
export function canGigantamax(typeId) { return !!gmaxMoveOf(typeId); }
// Pokemon.dmaxLevel and gmaxFactor, Cobblemon's own: the core keeps them (main.js)
export function dmaxLevelOf(entity) { return D.dmaxLevelOf(entity); }

// the player's Pokemon in this battle that may Dynamax now: theirs, not Dynamaxed or Mega, of a species that may, the
// side's Dynamax not yet used, a band carried and a Power Spot near
export function canDynamax(battle, f, megaPossible = false) {
    if (!D || !f?.entity?.isValid || battle.dmaxUsed || f.dmax || f.hp <= 0 || f.transformed || megaPossible) return false;
    if (BLOCKED.has(f.entity.typeId) || String(f.form ?? "").startsWith("mega")) return false;
    return hasBand(battle.player) && nearPowerSpot(battle.player);
}

// Showdown's dynamax condition onStart: HP and max HP by the Dynamax Level's ratio, the Gigantamax look for a Pokemon
// with the factor, the look's growth and the sound (dynamaxStarted)
export function dynamax(battle, f) {
    const name = f.info.name, gmax = !!D.prop(f.entity, D.GMAX_FACTOR) && canGigantamax(f.entity.typeId);
    if (gmax) D.changeForm(battle, f, "gmax", null);
    startDynamax(battle, f, { level: dmaxLevelOf(f.entity), gmax, gmaxMove: gmax ? gmaxMoveOf(f.entity.typeId) : null });
    battle.dmaxUsed = true;
    try { f.entity.dimension.playSound("mega_showdown.dynamaxing", f.entity.location, { volume: 0.6, pitch: 0.8 }); } catch (e) { }
    D.say(battle, `§c${gmax ? `${name} Gigantamaxed!` : `${name} Dynamaxed!`}`);
    return true;
}
// what it does in battle: the core's (gimmicks.js)
export { endDynamax, clearDynamaxLook, maxMoveFor, maxMoveName, maxMoveEffect, dynamaxEndOfTurn, MAX_MOVES, DYNAMAX_PROP } from "./gimmicks.js";

// out of battle, used on one of the trainer's Pokemon. Max Soup (MaxSoup) turns its Gigantamax Factor on, or off again,
// for a species with a Gigantamax form, and hands back the bowl; Dynamax Candy (DynamaxCandy) raises its Dynamax Level
// by one up to maxDynamaxLevel. Returns the message, or null when it would do nothing
export function useDynamaxItem(target, id) {
    if (id === "mega_showdown:max_soup") {
        if (!canGigantamax(target.typeId)) return null;
        const on = !D.prop(target, D.GMAX_FACTOR);
        D.setProp(target, D.GMAX_FACTOR, on ? true : undefined);
        try { target.dimension.playSound("random.drink", target.location, { volume: 0.4, pitch: 0.5 + Math.random() * 0.5 }); } catch (e) { }
        return { text: DYNAMAX_TEXT[on ? "gmax_possible" : "gmax_not_possible"], bowl: true };
    }
    if (id === "mega_showdown:dynamax_candy") {
        if (BLOCKED.has(target.typeId)) return null;
        const level = dmaxLevelOf(target);
        if (level >= D.MAX_DYNAMAX_LEVEL) return { text: `§c${DYNAMAX_TEXT.dmax_level_cap}`, keep: true };
        D.setProp(target, D.DMAX_LEVEL, level + 1);
        const name = D.nicknameOf(target) || D.POKEMON[target.typeId]?.name;
        try { target.dimension.spawnParticle("minecraft:villager_happy", { ...target.location, y: target.location.y + 1 }); } catch (e) { }
        return { text: `§a${DYNAMAX_TEXT.dmax_level_up.replace("%1$s", name).replace("%2$s", level + 1)}` };
    }
    return null;
}
export const DYNAMAX_ITEMS = new Set(["mega_showdown:max_soup", "mega_showdown:dynamax_candy"]);
