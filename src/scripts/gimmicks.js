// What Terastallization, Dynamax and Z-Moves do inside a battle once a Pokemon has them, Cobblemon's own engine as
// Showdown runs it (battle-actions.ts, pokemon.ts, moves.ts, conditions.ts). Who may use a gimmick, and when, is an
// add-on's to say (Mega Showdown, through the turn hooks, api/REFERENCE.md); what it does then happens in the middle of
// the damage formula, where no other pack can be asked, so it is the core's, keyed by a fighter's battle state:
// - f.tera: its Tera Type, with preTeraTypes and stellarBoosted (applyTera);
// - f.dmax: { turns, gmax, gmaxMove, baseMax } (startDynamax, endDynamax);
// - a Z-Move: the move used in place of the chosen one (zMoveFrom), its Z effect, its healreplacement.
// main.js hands over what this needs (initGimmicks).
let D = null;   // main.js's functions and constants
export function initGimmicks(deps) { D = deps; }

// --- Terastallization ------------------------------------------------------------------------------------------------
// the battle state: the Tera Type, the types before (getTypes(false, true), which STAB still counts) and, unless Stellar,
// the one type it has now
export function applyTera(f, type) {
    f.tera = type;
    f.preTeraTypes = [...f.info.types];
    f.stellarBoosted = [];
    if (type !== "stellar") f.info = { ...f.info, types: [type] };
}
// a form change or a Transform builds the types afresh; a Terastallized Pokemon keeps its Tera Type
export function keepTera(f) { if (f?.tera && f.tera !== "stellar") f.info = { ...f.info, types: [f.tera] }; }
// setType and addType fail on a Terastallized Pokemon (Soak, Conversion, Protean, Color Change, Mimicry, Burn Up and the rest)
export function typeLocked(f) { return !!f?.tera; }

// modifySTAB: 1.5 for a type the Pokemon has or had before it Terastallized, 2 for its Tera Type that was also one of its
// own (Adaptability 2.25, and 2 for any other type it has); Stellar instead strengthens each type's first move, by 2 if
// it is a type of its own and by 4915/4096 if not (count marks the hit that uses the boost up, not an estimate)
export function stabOf(a, type, count = false) {
    if (!type || type === "???") return 1;
    const own = a.info.types.includes(type), pre = (a.preTeraTypes ?? []).includes(type);
    const isStab = own || pre;
    if (a.tera === "stellar") {
        const fresh = !(a.stellarBoosted ?? []).includes(type);
        // Terapagos-Stellar never spends it (modifySTAB)
        if (fresh) { if (count && a.form !== "stellar-form") a.stellarBoosted.push(type); return isStab ? 2 : 4915 / 4096; }
        return isStab ? 1.5 : 1;
    }
    let stab = isStab ? 1.5 : 1;
    if (a.tera && a.tera === type && pre) stab = 2;
    if (a.ability === "adaptability" && own) stab = stab === 2 ? 2.25 : 2;
    return stab;
}
// getDamage's Terastallization floor: a move of a type the Terastallized user has, below 60 power, not a priority move,
// not a multi-hit one and not one whose power is worked out (a basePowerCallback with 0 or 150 listed), is 60
const FULL_HP_POWER = new Set(["eruption", "waterspout", "dragonenergy"]);   // the basePowerCallback moves listed at 150
export function teraPower(a, move, power) {
    if (!a?.tera || power >= 60 || (move.priority ?? 0) > 0 || move.multihit) return power;
    if (!(a.tera === "stellar" ? a.info.types : [a.tera]).includes(move.type)) return power;
    const listed = D.MOVES[move.id]?.power ?? move.power;
    if (listed === 0 || (listed === 150 && FULL_HP_POWER.has(move.id))) return power;
    return 60;
}
// Tera Blast (moves.ts): its user's Tera Type, Physical where its Attack (with stages) beats its Sp. Atk, and as Stellar
// 100 power that lowers the user's Attack and Sp. Atk by one each
export function teraBlast(a, move) {
    if (move.id !== "terablast" || !a?.tera) return move;
    const st = (k) => a.stats[k] * D.stage(a.stages[k] ?? 0);
    const out = { ...move, type: a.tera, category: st("atk") > st("spa") ? "Physical" : "Special" };
    if (a.tera === "stellar") Object.assign(out, { power: 100, stellarBlast: true });
    return out;
}
// and Stellar Tera Blast hits a Terastallized Pokemon super effectively (onEffectiveness, once for each of its types)
export function teraEffectiveness(move, d, eff) {
    return move.stellarBlast && d?.tera ? 2 ** d.info.types.length : eff;
}

// --- Dynamax ---------------------------------------------------------------------------------------------------------
export const DYNAMAX_PROP = "cobblemon:dynamax";   // the client's look: 1 Dynamaxed, 2 Gigantamaxed
// battle-actions.ts MAX_MOVES: the Max Move for each type, Max Guard for a status move
export const MAX_MOVES = { flying: "maxairstream", dark: "maxdarkness", fire: "maxflare", bug: "maxflutterby", water: "maxgeyser", ice: "maxhailstorm",
    fighting: "maxknuckle", electric: "maxlightning", psychic: "maxmindstorm", poison: "maxooze", grass: "maxovergrowth", ghost: "maxphantasm",
    ground: "maxquake", rock: "maxrockfall", fairy: "maxstarfall", steel: "maxsteelspike", normal: "maxstrike", dragon: "maxwyrmwind" };
// the three G-Max Moves whose power is their own (160), not the base move's, and which ignore the target's ability
const FIXED_POWER = new Set(["gmaxdrumsolo", "gmaxfireball", "gmaxhydrosnipe"]);

// Showdown's dynamax condition onStart: HP and max HP by the Dynamax Level's ratio (1.5 plus 0.05 a level), and the look:
// gmaxMove is the G-Max Move a Gigantamaxed Pokemon's moves of its type become
export function startDynamax(battle, f, { level = 0, gmax = false, gmaxMove = null } = {}) {
    const ratio = 1.5 + Math.max(0, Math.min(10, level)) * 0.05, baseMax = f.stats.hp;
    f.dmax = { turns: 0, gmax: !!gmax, gmaxMove: gmax ? gmaxMove : null, baseMax };
    f.stats = { ...f.stats, hp: Math.floor(baseMax * ratio) };
    f.hp = Math.floor(f.hp * ratio);
    D.syncHealth(f);
    try { f.entity.setProperty(DYNAMAX_PROP, gmax ? 2 : 1); } catch (e) { }
}
// Showdown's dynamax condition onEnd: HP back by the same ratio (getUndynamaxedHP rounds up), the base look and size, and
// the form it took for it (the Gigantamax one) given back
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
        const g = f.dmax.gmaxMove;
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

// --- Z-Moves ---------------------------------------------------------------------------------------------------------
// getActiveZMove: the move used in place of the chosen one m, given the Z-Move id. A status move of the crystal's type
// (id is m's own) as itself, its name "Z-" first and its Z effect to come; a signature Z-Move as it is; any other the
// type's Z-Move at the move's Z power, its category and its priority. The PP it spends is the base move's.
export function zMoveFrom(m, id, signature = false) {
    if (!id || !m?.id) return null;
    const base = D.MOVES[m.id] ?? m;
    let out;
    if (id === m.id) out = { ...m, name: `Z-${m.name}`, zPowered: true, zStatus: true, baseMove: m.id };
    else {
        const data = D.MOVES[id];
        if (!data) return null;
        out = { ...data, id, zPowered: true, baseMove: m.id, pp: m.pp,
                ...(signature ? {} : { power: base.zPower, category: base.category, priority: base.priority ?? 0 }) };
    }
    Object.defineProperty(out, "left", { get: () => m.left, set: (v) => { m.left = v; }, enumerable: true, configurable: true });
    return out;
}

// runZPower for a status move: the base move's zMove.boost or zMove.effect, on the user, before the move itself
export function zStatusEffect(battle, f, move) {
    const base = D.MOVES[move.baseMove ?? move.id] ?? move, name = f.info.name;
    if (base.zBoost) { D.boost(battle, f, base.zBoost, f, true); return; }
    switch (base.zEffect) {
        case "heal":
            if (f.hp < f.stats.hp) { f.hp = f.stats.hp; D.syncHealth(f); D.say(battle, `§a${name}'s HP was restored by the Z-Power!`); }
            break;
        case "healreplacement":   // the next Pokemon sent out in its place is healed in full
            D.sideOf(battle, f).zHealReplacement = true;
            break;
        case "clearnegativeboost":
            if (Object.values(f.stages).some((v) => v < 0)) {
                for (const k of Object.keys(f.stages)) if (f.stages[k] < 0) f.stages[k] = 0;
                D.say(battle, `§7${name} returned its decreased stats to normal using its Z-Power!`);
            }
            break;
        case "redirect":   // Follow Me's draw, which a single battle has no use for
            if (battle.doubles) { f.spotlit = { turn: battle.turn, powder: false, rank: 1 }; D.say(battle, `§7${name} became the center of attention!`); }
            break;
        case "crit2":
            if (!f.focusEnergy) { f.focusEnergy = true; D.say(battle, `§7${name} is getting pumped!`); }
            break;
        case "curse":
            if (f.info.types.includes("ghost")) { if (f.hp < f.stats.hp) { f.hp = f.stats.hp; D.syncHealth(f); D.say(battle, `§a${name}'s HP was restored by the Z-Power!`); } }
            else D.boost(battle, f, { atk: 1 }, f, true);
            break;
    }
}

// healreplacement's onSwitchIn: the one coming in where the Z-Move's user stood gets all its HP back
export function zHealOnEntry(battle, f) {
    const side = D.sideOf(battle, f);
    if (!side.zHealReplacement || f.hp <= 0) return;
    delete side.zHealReplacement;
    if (f.hp < f.stats.hp) { f.hp = f.stats.hp; D.syncHealth(f); D.say(battle, `§a${f.info.name}'s HP was restored by the Z-Power!`); }
}

// the signature Z-Moves' own effects once they have hit (moves.ts): Genesis Supernova leaves Psychic Terrain,
// Splintered Stormshards clears the terrain
export function zMoveEffect(battle, a, d, move) {
    if (move.id === "genesissupernova" && a.hp > 0) D.setTerrain(battle, "psychic", a);
    if (move.id === "splinteredstormshards" && D.terrainOf(battle)) D.clearTerrain(battle);
}

// --- abilities and moves that read these states (Showdown's own, keyed by ability, form and Tera Type) ------------------
const OGERPON = "cobblemon:p1017_ogerpon";
// the form a fighter shows: its battle form, else its look's (the variant's form name)
const formIn = (f) => f?.form ?? (f?.entity ? D.lookFormOf(f.entity) : null) ?? "";
// Ivy Cudgel's onPrepareHit: the type of the mask Ogerpon wears, or its own (Grass) with none
const CUDGEL = { "wellspring-mask": "water", "hearthflame-mask": "fire", "cornerstone-mask": "rock" };
export const ivyCudgelType = (f) => (f?.entity?.typeId === OGERPON && CUDGEL[formIn(f).match(/[a-z]+-mask/)?.[0]]) || null;
// the masks' onBasePower: Ogerpon holding one of its masks hits 1.2 times as hard (whichever pack's item it is)
const MASKS = new Set(["cornerstone_mask", "hearthflame_mask", "wellspring_mask"]);
export const maskBoost = (f) => f?.entity?.typeId === OGERPON && MASKS.has(String(f.held ?? "").split(":").pop());
// Tera Starstorm (onModifyType, onModifyMove): Stellar-type from Terapagos-Stellar, Physical when Terastallized with the
// higher Attack, and striking every foe beside it
export function starstorm(a, move) {
    if (move?.id !== "terastarstorm" || a?.form !== "stellar-form") return null;
    const st = (k) => a.stats[k] * D.stage(a.stages[k] ?? 0);
    return { type: "stellar", category: a.tera && st("atk") > st("spa") ? "Physical" : move.category, target: "allAdjacentFoes" };
}
// Embody Aspect's onStart: Terastallized Ogerpon raises its stat, entering or Terastallizing
const EMBODY = { embodyaspectteal: "spe", embodyaspecthearthflame: "atk", embodyaspectwellspring: "spd", embodyaspectcornerstone: "def" };
export function embody(battle, f) {
    const stat = EMBODY[f?.ability];
    if (stat && f.tera && f.entity?.typeId === OGERPON) D.boost(battle, f, { [stat]: 1 }, f);
}
// Tera Shell (onEffectiveness): at full HP in its Terastal form, a damaging move that can hit it is not very effective,
// once worked out for the whole move (Mold Breaker passes through it, the ability being breakable)
export function teraShell(battle, d, move, ability, eff) {
    if (ability !== "terashell" || d?.form !== "terastal-form" || eff === 0 || move.category === "Status" || move.id === "struggle" || d.hp < d.stats.hp) return eff;
    d.gleam = `§7${d.info.name} made its shell gleam! It's distorting type matchups!`;   // said after the move's own line (shellGleam)
    return 0.5;
}
// Tera Shell's -activate line, which Showdown sends after the move's: said once the move's first line is out
export function shellGleam(battle, d) { if (d?.gleam) { D.say(battle, d.gleam); d.gleam = null; } }

// --- the Tera look ------------------------------------------------------------------------------------------------------
// the entity properties every Pokemon carries for it (the Tera hat and crystal, which Mega Showdown's resource pack draws):
// taken off at a faint and at the battle's end, whichever pack put them on
export function clearTeraLook(entity) {
    try { if (entity?.isValid) { entity.setProperty("cobblemon:tera", 0); entity.setProperty("cobblemon:tera_play", false); } } catch (e) { }
}
