// Z-Moves, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck for who
// may use one (a Z-Ring, which counts anywhere in the inventory, Bedrock having no accessory slots), its z_move effect
// for how it looks, and Showdown's battle-actions.ts for which Z-Move a move becomes. Once a battle a trainer's Pokemon
// holding a Z-Crystal may turn one of its moves into a Z-Move: a damaging move of the crystal's type becomes that type's
// Z-Move, a status move of that type becomes its Z version (the move, with a Z effect first), and a signature crystal
// turns its one move into its species' own Z-Move. What a Z-Move does (its power, its effect, Protect's quarter) is
// Cobblemon's own (scripts/gimmicks.js): this offers the Z-Power button with each move's Z-Move (battle.gimmicks) and
// names the one chosen (battle.before_moves' move effect).
import { Z_CRYSTALS, Z_RINGS, Z_MOVES } from "./zmove_data.js";
import { OMNI_RINGS } from "./tera_data.js";
import { carries, particle, sound, entityOf } from "./util.js";
import { tr, keyed, join, pokemonText } from "./text.js";

const RINGS = new Set([...Z_RINGS, ...OMNI_RINGS]);   // the Omni Ring counts for every gimmick (GimmickTurnCheck)
// GimmickTurnCheck.hasGimmick(Z_POWER): a Z-Ring the trainer carries
export const hasZRing = (player) => carries(player, RINGS);
// a Z-Crystal: its onTakeItem is false, so no move takes it, swaps it or knocks it off (rule.held_locked)
export const isZCrystal = (id) => !!Z_CRYSTALS[id];
export const Z_CRYSTAL_IDS = Object.keys(Z_CRYSTALS);

// the crystal a Pokemon holds and may use: a type's crystal anyone may, a signature one only its species (itemUser), in
// one of the forms it names
function crystalOf(p) {
    const c = Z_CRYSTALS[p?.heldItem];
    if (!c) return null;
    if (c.users && !(c.users[p.species] ?? []).includes(p.form ?? null)) return null;
    return c;
}
// getZMove: the Z-Move a move becomes with this crystal, or null. A status move of the type stays itself (Z-Swords Dance)
export function zMoveIdFor(p, m) {
    const c = crystalOf(p);
    if (!c || !m?.id) return null;
    if (c.from) return m.id === c.from ? c.move : null;
    if (m.type !== c.type) return null;
    if (m.category === "Status") return m.id;
    return Z_MOVES[m.type] ?? null;
}
// canZMove: the Z-Power button, with the Z-Move each move becomes: not Dynamaxed, not Transformed into a Mega, a Z-Ring
// carried, and one move at least with a Z-Move and PP left; null when it is not offered
export function zOffer(p, player) {
    if (!p || p.hp <= 0 || p.dynamaxed || (p.transformed && String(p.form ?? "").startsWith("mega"))) return null;
    const c = crystalOf(p);
    if (!c || !hasZRing(player)) return null;
    const moves = {};
    for (const m of p.moves ?? []) { const id = zMoveIdFor(p, m); if (id) moves[m.id] = id; }
    if (!(p.moves ?? []).some((m) => m.left > 0 && moves[m.id])) return null;
    return { moves, signature: !!c.from };
}
// runMove's "-zpower" and Mega Showdown's zMovesUsed: the line, the Z-Move in place of the chosen one, and the z_move
// effect (its particle on the Pokemon, its sound)
export function zEffects(p, moveId) {
    const m = (p.moves ?? []).find((x) => x.id === moveId), id = m && zMoveIdFor(p, m);
    if (!id) return [];
    const e = entityOf(p.entity);
    particle(e, "cobblemon:z_moves");
    sound(e, "mega_showdown.z_move", { volume: 0.2, pitch: 0.75 });
    return [{ say: join("§e", tr("cobblemon.battle.zpower", "%1$s surrounded itself with its Z-Power!", pokemonText(p))) }, { move: { pokemon: p.entity, move: id, signature: !!crystalOf(p)?.from } }];
}
