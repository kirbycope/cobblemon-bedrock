// Dynamax and Gigantamax, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck
// for who may Dynamax (a Dynamax Band, which counts anywhere in the inventory, Bedrock having no accessory slots, and a
// Power Spot within powerSpotRange), MaxGimmick for how it looks (four times the size over three seconds, red clouds over
// the head, the Gigantamax look for a Pokemon given Max Soup), and Showdown's Dynamax for what it does in battle. One
// Pokemon a side a battle may Dynamax, for three turns: its HP and max HP rise by 1.5 plus 0.05 a Dynamax Level, its
// moves become Max Moves (G-Max Moves where its Gigantamax form has one of that type), it cannot flinch or be forced out,
// and it shrinks back when the three turns are up, when it switches out, or when the battle ends.
// main.js hands over what this needs (initDynamax) and shows the Dynamax button (BattleGimmickButton) while canDynamax holds.
import { BlockVolume } from "@minecraft/server";
import { DYNAMAX_BANDS, CANNOT_DYNAMAX, POWER_SPOT_RANGE, MAX_DYNAMAX_LEVEL, DYNAMAX_TEXT } from "./dynamax_data.js";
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
export const DMAX_LEVEL = "cobblemon:dmax_level", GMAX_FACTOR = "cobblemon:gmax_factor";
export const DYNAMAX_PROP = "cobblemon:dynamax";   // the client's look: 1 Dynamaxed, 2 Gigantamaxed
// battle-actions.ts MAX_MOVES: the Max Move for each type, Max Guard for a status move
export const MAX_MOVES = { flying: "maxairstream", dark: "maxdarkness", fire: "maxflare", bug: "maxflutterby", water: "maxgeyser", ice: "maxhailstorm",
    fighting: "maxknuckle", electric: "maxlightning", psychic: "maxmindstorm", poison: "maxooze", grass: "maxovergrowth", ghost: "maxphantasm",
    ground: "maxquake", rock: "maxrockfall", fairy: "maxstarfall", steel: "maxsteelspike", normal: "maxstrike", dragon: "maxwyrmwind" };
// the three G-Max Moves whose power is their own (160), not the base move's, and which ignore the target's ability
const FIXED_POWER = new Set(["gmaxdrumsolo", "gmaxfireball", "gmaxhydrosnipe"]);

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
export function dmaxLevelOf(entity) { return Math.max(0, Math.min(MAX_DYNAMAX_LEVEL, Number(D?.prop(entity, DMAX_LEVEL) ?? 0))); }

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
    const name = f.info.name, gmax = !!D.prop(f.entity, GMAX_FACTOR) && canGigantamax(f.entity.typeId);
    if (gmax) D.changeForm(battle, f, "gmax", null);
    const ratio = 1.5 + dmaxLevelOf(f.entity) * 0.05, baseMax = f.stats.hp;
    f.dmax = { turns: 0, gmax, baseMax };
    f.stats = { ...f.stats, hp: Math.floor(baseMax * ratio) };
    f.hp = Math.floor(f.hp * ratio);
    D.syncHealth(f);
    battle.dmaxUsed = true;
    try { f.entity.setProperty(DYNAMAX_PROP, gmax ? 2 : 1); } catch (e) { }
    try { f.entity.dimension.playSound("mega_showdown.dynamaxing", f.entity.location, { volume: 0.6, pitch: 0.8 }); } catch (e) { }
    D.say(battle, `§c${gmax ? `${name} Gigantamaxed!` : `${name} Dynamaxed!`}`);
    return true;
}
// Showdown's dynamax condition onEnd: HP back by the same ratio (getUndynamaxedHP rounds up), the base look and size
export function endDynamax(battle, f, quiet = false) {
    if (!f?.dmax) return;
    const { baseMax, gmax } = f.dmax;
    f.hp = f.hp > 0 ? Math.min(baseMax, Math.ceil((f.hp * baseMax) / f.stats.hp)) : 0;
    f.stats = { ...f.stats, hp: baseMax };
    f.dmax = null;
    if (gmax) D.changeForm(battle, f, null, null);
    D.syncHealth(f);
    try { if (f.entity?.isValid) f.entity.setProperty(DYNAMAX_PROP, 0); } catch (e) { }
    if (!quiet && f.hp > 0) D.say(battle, `§7${f.info.name} returned to normal!`);
}
// a Pokemon put away or freed after a battle: the size back whatever happened (freeze)
export function clearDynamaxLook(entity) { try { if (entity?.isValid) entity.setProperty(DYNAMAX_PROP, 0); } catch (e) { } }

// getActiveMaxMove: the Max Move (or G-Max Move) a Dynamaxed Pokemon uses in place of one of its moves, at the move's
// own maxMove power, its category and its priority; the PP it spends is the base move's
export function maxMoveFor(f, m) {
    if (!f?.dmax || !m?.id || m.id === "struggle" || m.isMax || m.called) return m;
    const base = D.MOVES[m.id] ?? m, status = (m.category ?? base.category) === "Status";
    let id = status ? "maxguard" : MAX_MOVES[m.type ?? base.type];
    if (!status && f.dmax.gmax) {
        const g = gmaxMoveOf(f.entity.typeId);
        if (g && D.MOVES[g]?.type === (m.type ?? base.type)) id = g;
    }
    const data = D.MOVES[id];
    if (!data) return m;
    const fixed = FIXED_POWER.has(id);
    const out = { ...data, id, isMax: data.isMax ?? true, baseMove: m.id, priority: m.priority ?? base.priority ?? 0, pp: m.pp,
                  category: status ? "Status" : (m.category ?? base.category),
                  power: status ? 0 : fixed ? data.power : (m.maxPower ?? base.maxPower ?? 100),
                  ...(fixed ? { ignoreAbility: true } : {}) };
    Object.defineProperty(out, "left", { get: () => m.left, set: (v) => { m.left = v; }, enumerable: true, configurable: true });
    return out;
}
// the move list the player sees while Dynamaxed: the Max Move each one becomes
export function maxMoveName(f, m) { return maxMoveFor(f, m)?.name ?? m?.name; }

// Max Moves' and G-Max Moves' effects once they have hit (their self.onHit in Showdown's moves.ts)
const MAX_WEATHER = { maxflare: "sun", maxgeyser: "rain", maxrockfall: "sand", maxhailstorm: "snow" };
const MAX_TERRAIN = { maxlightning: "electric", maxovergrowth: "grassy", maxmindstorm: "psychic", maxstarfall: "misty" };
const MAX_ALLY_BOOST = { maxairstream: "spe", maxknuckle: "atk", maxooze: "spa", maxquake: "spd", maxsteelspike: "def" };
const MAX_FOE_DROP = { maxflutterby: "spa", maxdarkness: "spd", maxphantasm: "def", maxstrike: "spe", maxwyrmwind: "atk" };
// G-Max Wildfire, Vine Lash, Cannonade and Volcalith: four turns of a sixth of max HP to each Pokemon on the foe's side
// that is not of the move's type
const GMAX_RESIDUAL = { gmaxwildfire: ["fire", "was burned by G-Max Wildfire's flames"], gmaxvinelash: ["grass", "is hurt by G-Max Vine Lash's ferocious beating"],
    gmaxcannonade: ["water", "is hurt by G-Max Cannonade's vortex"], gmaxvolcalith: ["rock", "is hurt by the rocks thrown out by G-Max Volcalith"] };
export function maxMoveEffect(battle, a, d, move) {
    if (!move?.isMax || a.hp <= 0) return;
    const foes = D.opponentsOf(battle, a, d).filter((x) => x && x.hp > 0);
    const allies = battle.doubles ? D.livingIn(battle, a.sideKey) : [a];
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const id = move.id;
    if (MAX_WEATHER[id]) D.setWeather(battle, MAX_WEATHER[id], a);
    if (MAX_TERRAIN[id]) D.setTerrain(battle, MAX_TERRAIN[id], a);
    if (MAX_ALLY_BOOST[id]) for (const f of allies) D.boost(battle, f, { [MAX_ALLY_BOOST[id]]: 1 }, a);
    if (MAX_FOE_DROP[id]) for (const f of foes) D.boost(battle, f, { [MAX_FOE_DROP[id]]: -1 }, a);
    if (GMAX_RESIDUAL[id]) {
        const side = D.sideOf(battle, d);
        if (!side.gmaxResidual) { side.gmaxResidual = { id, turns: 4 }; D.say(battle, `§7${d.info.name}'s side was surrounded by ${move.name}!`); }
    }
    switch (id) {
        case "gmaxbefuddle": for (const f of foes) D.inflict(battle, f, pick(["psn", "par", "slp"]), false, a); break;
        case "gmaxvoltcrash": for (const f of foes) D.inflict(battle, f, "par", false, a); break;
        case "gmaxmalodor": for (const f of foes) D.inflict(battle, f, "psn", false, a); break;
        case "gmaxstunshock": for (const f of foes) D.inflict(battle, f, pick(["psn", "par"]), false, a); break;
        case "gmaxgoldrush": case "gmaxsmite": for (const f of foes) D.confuse(battle, f); break;
        case "gmaxchistrike": for (const f of allies) { f.cheered = Math.min(3, (f.cheered ?? 0) + 1); D.say(battle, `§7${f.info.name} is getting pumped!`); } break;
        case "gmaxterror": for (const f of foes) if (!f.trappedBy) { f.trappedBy = a; D.say(battle, `§7${f.info.name} can no longer escape!`); } break;
        case "gmaxfoamburst": for (const f of foes) D.boost(battle, f, { spe: -2 }, a); break;
        case "gmaxtartness": for (const f of foes) D.boost(battle, f, { evasion: -1 }, a); break;
        case "gmaxresonance": {
            const side = D.sideOf(battle, a);
            if (!(side.auroraveil > 0)) { side.auroraveil = D.held(a) === "light_clay" ? 8 : 5; D.say(battle, `§7Aurora Veil made ${a.info.name}'s team stronger against physical and special moves!`); }
            break;
        }
        case "gmaxcuddle": for (const f of foes) D.attract(battle, f, a); break;
        case "gmaxreplenish":
            // half the time, each ally's eaten berry comes back
            if (Math.random() < 0.5) for (const f of allies) if (!f.held && f.lastItem?.endsWith("_berry")) {
                f.held = f.lastItem; f.lastItem = null; D.setProp(f.entity, "cobblemon:held", f.held); D.say(battle, `§7${f.info.name} found one ${D.itemName(f.held)}!`);
            }
            break;
        case "gmaxmeltdown": for (const f of foes) if (!f.torment && !f.dmax) { f.torment = true; D.say(battle, `§7${f.info.name} was subjected to torment!`); } break;
        case "gmaxwindrage": {
            const mine = D.sideOf(battle, a), theirs = D.sideOf(battle, d);
            for (const side of [mine, theirs]) for (const k of Object.keys(D.HAZARDS)) delete side[k];
            for (const k of ["reflect", "lightscreen", "auroraveil", "safeguard", "mist"]) delete theirs[k];
            D.realBattle(battle).terrain = null;
            break;
        }
        case "gmaxgravitas": {
            const real = D.realBattle(battle);
            if (!(real.gravity > 0)) { real.gravity = 5; D.say(battle, "§7Gravity intensified!"); }
            break;
        }
        case "gmaxstonesurge": { const side = D.sideOf(battle, d); if (!side.stealthrock) { side.stealthrock = 1; D.say(battle, `§7Pointed stones float in the air around ${d.info.name}'s team!`); } break; }
        case "gmaxsteelsurge": { const side = D.sideOf(battle, d); if (!side.gmaxsteelsurge) { side.gmaxsteelsurge = 1; D.say(battle, `§7Sharp-pointed pieces of steel started floating around ${d.info.name}'s team!`); } break; }
        case "gmaxsweetness": for (const f of allies) if (f.status) { f.status = null; f.sleep = 0; D.say(battle, `§a${f.info.name}'s status returned to normal!`); } break;
        case "gmaxsandblast": case "gmaxcentiferno": for (const f of foes) D.trap(battle, f, a, { ...move, trap: "partial" }); break;
        case "gmaxsnooze": if (Math.random() < 0.5) for (const f of foes) if (!f.status && !f.yawn) { f.yawn = 2; D.say(battle, `§7${a.info.name} made ${f.info.name} drowsy!`); } break;
        case "gmaxfinale":
            for (const f of allies) if (f.hp < f.stats.hp) { f.hp = Math.min(f.stats.hp, f.hp + Math.floor(f.stats.hp / 6)); D.syncHealth(f); D.say(battle, `§a${f.info.name}'s HP was restored.`); }
            break;
        case "gmaxdepletion":
            for (const f of foes) {
                const m = f.moves.find((x) => x.id === f.lastMove);
                if (m && m.left > 0) { m.left = Math.max(0, m.left - 2); D.say(battle, `§7${f.info.name}'s PP was reduced!`); }
            }
            break;
    }
}

// the end of each turn: G-Max Wildfire and the rest burn on, and a Dynamax runs out after its third turn
export function dynamaxEndOfTurn(battle, actives) {
    const real = D.realBattle(battle);
    for (const side of Object.values(real.sides ?? {})) {
        const r = side.gmaxResidual;
        if (!r) continue;
        const [type, text] = GMAX_RESIDUAL[r.id] ?? [];
        for (const f of actives) {
            if (!f || f.hp <= 0 || D.sideOf(battle, f) !== side || f.info.types.includes(type)) continue;
            D.hurt(battle, f, Math.floor((f.dmax?.baseMax ?? f.stats.hp) / 6), `${f.info.name} ${text}!`);
        }
        if (--r.turns <= 0) delete side.gmaxResidual;
    }
    for (const f of actives) {
        if (!f?.dmax) continue;
        if (f.hp <= 0) { endDynamax(battle, f, true); continue; }
        if (++f.dmax.turns >= 3) endDynamax(battle, f);
    }
}

// out of battle, used on one of the trainer's Pokemon. Max Soup (MaxSoup) turns its Gigantamax Factor on, or off again,
// for a species with a Gigantamax form, and hands back the bowl; Dynamax Candy (DynamaxCandy) raises its Dynamax Level
// by one up to maxDynamaxLevel. Returns the message, or null when it would do nothing
export function useDynamaxItem(target, id) {
    if (id === "mega_showdown:max_soup") {
        if (!canGigantamax(target.typeId)) return null;
        const on = !D.prop(target, GMAX_FACTOR);
        D.setProp(target, GMAX_FACTOR, on ? true : undefined);
        try { target.dimension.playSound("random.drink", target.location, { volume: 0.4, pitch: 0.5 + Math.random() * 0.5 }); } catch (e) { }
        return { text: DYNAMAX_TEXT[on ? "gmax_possible" : "gmax_not_possible"], bowl: true };
    }
    if (id === "mega_showdown:dynamax_candy") {
        if (BLOCKED.has(target.typeId)) return null;
        const level = dmaxLevelOf(target);
        if (level >= MAX_DYNAMAX_LEVEL) return { text: `§c${DYNAMAX_TEXT.dmax_level_cap}`, keep: true };
        D.setProp(target, DMAX_LEVEL, level + 1);
        const name = D.nicknameOf(target) || D.POKEMON[target.typeId]?.name;
        try { target.dimension.spawnParticle("minecraft:villager_happy", { ...target.location, y: target.location.y + 1 }); } catch (e) { }
        return { text: `§a${DYNAMAX_TEXT.dmax_level_up.replace("%1$s", name).replace("%2$s", level + 1)}` };
    }
    return null;
}
export const DYNAMAX_ITEMS = new Set(["mega_showdown:max_soup", "mega_showdown:dynamax_candy"]);
