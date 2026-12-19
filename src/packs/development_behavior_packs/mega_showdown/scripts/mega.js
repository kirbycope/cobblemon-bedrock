// Mega Evolution, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): MegaGimmick and
// GimmickTurnCheck for who may Mega Evolve, Showdown's Mega Evolution for what it does in battle. A trainer with a Mega
// Bracelet (any item of Mega Showdown's mega_bracelet tag, which counts anywhere in the inventory, Bedrock having no
// accessory slots) may Mega Evolve one Pokemon a battle: one holding its own Mega Stone, or a Rayquaza that knows Dragon
// Ascent. It turns at the start of the turn, before anyone moves, so its new Speed counts that turn; it takes the Mega
// look, types, stats and ability, keeps its HP, and stays Mega until the battle ends, switched out or not.
// Cobblemon's battle asks (battle.gimmicks) whether to offer the Mega button and is told (battle.before_moves) to change
// the Pokemon's form, which it keeps for the battle (api/REFERENCE.md, Turn hooks).
import { MEGA_STONES, MEGA_BRACELETS } from "./mega_data.js";
import { OMNI_RINGS } from "./tera_data.js";
import { carries, particle, entityOf } from "./util.js";
import { hasLook, lookName } from "./looks.js";
import { tr, keyed, join, pokemonText } from "./text.js";

const BRACELETS = new Set([...MEGA_BRACELETS, ...OMNI_RINGS]);   // the Omni Ring counts for every gimmick (GimmickTurnCheck)
export const MEGA_FORMS = new Set(["mega", "mega_x", "mega_y", "mega_z"]);
const RAYQUAZA = "cobblemon:p0384_rayquaza";

// GimmickTurnCheck.hasGimmick(MEGA_EVOLUTION): a Mega Bracelet the trainer carries
export const hasBracelet = (player) => carries(player, BRACELETS);
// MegaGimmick.canMega's species and item test: the Mega look a Pokemon of this species holding this item turns into
export function megaFormFor(typeId, heldItem, moveIds = []) {
    if (typeId === RAYQUAZA) return moveIds.includes("dragonascent") ? "mega" : null;
    const stone = MEGA_STONES[heldItem];
    return stone && stone.species.includes(typeId) ? stone.form : null;
}
export const isMegaForm = (form) => MEGA_FORMS.has(form);

// whether the player's Pokemon (a hook's view of it) may Mega Evolve: not Mega already or Transformed, its Mega look
// in the pack, a Mega Bracelet carried; once a side a battle is the core's (it offers no gimmick the side has used)
export function canMega(p, player) {
    if (!p || isMegaForm(p.form) || p.transformed || p.hp <= 0) return false;
    const form = megaFormFor(p.species, p.heldItem, (p.moves ?? []).map((m) => m.id));
    return !!form && hasLook(p.species, form) && hasBracelet(player);
}

// Showdown's "-mega" and "detailschange": the Key Stone's line, the form for the battle with its ability, the Mega line,
// and the look of it (the totem particle on the Pokemon, the totem sound to the trainer)
export function megaEffects(p, player, itemName) {
    const form = megaFormFor(p.species, p.heldItem, (p.moves ?? []).map((m) => m.id));
    if (!form) return [];
    const name = p.name, trainer = player?.name ?? "The trainer";
    particle(entityOf(p.entity), "minecraft:totem_particle", 1);
    try { player?.playSound("random.totem", { volume: 0.6 }); } catch (e) { }
    const line = p.species === RAYQUAZA ? join("§7", tr("cbm.msd.fervent_wish", "%1$s's fervent wish has reached %2$s!", trainer, pokemonText(p)))
        : join("§7", tr("cbm.msd.mega_reacting", "%1$s's %2$s is reacting to %3$s's Mega Bracelet!", pokemonText(p), itemName, trainer));
    return [{ say: line },
        { form: { pokemon: p.entity, form, ability: true, keep: true, text: join("§d", tr("cobblemon.battle.mega", "%1$s has Mega Evolved!", pokemonText(p))) } }];
}
