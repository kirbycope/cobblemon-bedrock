// Z-Moves, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck for who
// may use one (a Z-Ring, which counts anywhere in the inventory, Bedrock having no accessory slots), its z_move effect
// for how it looks, and Showdown's battle-actions.ts for what it does. Once a battle a trainer's Pokemon holding a
// Z-Crystal may turn one of its moves into a Z-Move: a damaging move of the crystal's type becomes that type's Z-Move at
// the move's own Z power, a status move of that type becomes its Z version (the move, with a Z effect first), and a
// signature crystal turns its one move into its species' own Z-Move. A Z-Move goes through Protect for a quarter of its
// damage. main.js hands over what this needs (initZMoves) and shows the Z-Power button (BattleGimmickButton) while
// canZMove holds.
import { Z_CRYSTALS, Z_RINGS, Z_MOVES } from "./zmove_data.js";
import { OMNI_RINGS } from "./tera_data.js";

let D = null;   // main.js's functions and constants
export function initZMoves(deps) { D = deps; }
const RINGS = new Set([...Z_RINGS, ...OMNI_RINGS]);   // the Omni Ring counts for every gimmick (GimmickTurnCheck)

// GimmickTurnCheck.hasGimmick(Z_POWER): a Z-Ring the trainer carries
export function hasZRing(player) {
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) if (RINGS.has(inv.getItem(i)?.typeId)) return true;
        const off = player.getComponent("minecraft:equippable")?.getEquipment("Offhand");
        return RINGS.has(off?.typeId);
    } catch (e) { return false; }
}
// a Z-Crystal: its onTakeItem is false, so no move takes it, swaps it or knocks it off
export function isZCrystal(id) { return !!Z_CRYSTALS[id]; }

// the crystal a fighter holds and may use: a type's crystal anyone may, a signature one only its species (itemUser),
// in one of the forms it names
function crystalOf(f) {
    const c = Z_CRYSTALS[f?.held];
    if (!c) return null;
    if (c.users && !(c.users[f.entity?.typeId] ?? []).includes(f.form ?? null)) return null;
    return c;
}
// getZMove: the Z-Move a move becomes with this crystal, or null. A status move of the type stays itself (Z-Swords Dance)
export function zMoveIdFor(f, m) {
    const c = crystalOf(f);
    if (!c || !m?.id || m.isMax) return null;
    const base = D.MOVES[m.id] ?? m;
    if (c.from) return m.id === c.from ? c.move : null;
    if (base.type !== c.type) return null;
    if (base.category === "Status") return m.id;
    return base.zPower ? Z_MOVES[base.type] ?? null : null;
}

// canZMove: the player's Pokemon in this battle that may use a Z-Move now: the side's not yet used, a Z-Ring carried,
// not Dynamaxed, not Transformed into a Mega, and one move at least with a Z-Move and PP left
export function canZMove(battle, f) {
    if (!D || !f?.entity?.isValid || battle.zUsed || f.hp <= 0 || f.dmax) return false;
    if (f.transformed && String(f.form ?? "").startsWith("mega")) return false;
    if (!crystalOf(f) || !hasZRing(battle.player)) return false;
    return f.moves.some((m) => m.left > 0 && !!zMoveIdFor(f, m));
}

// getActiveZMove: the move used in place of the chosen one. A signature Z-Move as it is; a status move as itself, its
// name "Z-" first and its Z effect to come; any other the type's Z-Move at the move's Z power, its category and its
// priority. The PP it spends is the base move's.
export function zMoveFor(f, m) {
    const id = zMoveIdFor(f, m);
    if (!id) return null;
    const base = D.MOVES[m.id] ?? m;
    let out;
    if (id === m.id) out = { ...m, name: `Z-${m.name}`, zPowered: true, zStatus: true, baseMove: m.id };
    else {
        const data = D.MOVES[id];
        if (!data) return null;
        out = { ...data, id, zPowered: true, baseMove: m.id, pp: m.pp,
                ...(crystalOf(f).from ? {} : { power: base.zPower, category: base.category, priority: base.priority ?? 0 }) };
    }
    Object.defineProperty(out, "left", { get: () => m.left, set: (v) => { m.left = v; }, enumerable: true, configurable: true });
    return out;
}

// runMove's "-zpower" and Mega Showdown's zMovesUsed: the side's Z-Move spent, the line, and the z_move effect (its
// particle on the Pokemon, its sound)
export function zPower(battle, f) {
    battle.zUsed = true;
    D.say(battle, `§e${f.info.name} surrounded itself with its Z-Power!`);
    try { f.entity.dimension.spawnParticle("cobblemon:z_moves", f.entity.location); } catch (e) { }
    try { f.entity.dimension.playSound("mega_showdown.z_move", f.entity.location, { volume: 0.2, pitch: 0.75 }); } catch (e) { }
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
