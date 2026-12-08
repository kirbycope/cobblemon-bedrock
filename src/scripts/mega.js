// Mega Evolution, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): MegaGimmick and
// GimmickTurnCheck for who may Mega Evolve, Showdown's Mega Evolution for what it does in battle. A trainer with a Mega
// Bracelet (any item of Mega Showdown's mega_bracelet tag, which counts anywhere in the inventory, Bedrock having no
// accessory slots) may Mega Evolve one Pokemon a battle: one holding its own Mega Stone, or a Rayquaza that knows Dragon
// Ascent. It turns at the start of the turn, before anyone moves, so its new Speed counts that turn; it takes the Mega
// look, types, stats and ability, keeps its HP, and stays Mega until the battle ends, switched out or not.
// main.js hands over what this needs (initMega) and shows the Mega button (BattleGimmickButton) while canMega holds.
import { MEGA_STONES, MEGA_BRACELETS } from "./mega_data.js";
import { OMNI_RINGS } from "./tera_data.js";
import { VARIANT_LOOKS } from "./variants.js";

let D = null;   // main.js's functions and constants
export function initMega(deps) { D = deps; }
const BRACELETS = new Set([...MEGA_BRACELETS, ...OMNI_RINGS]);   // the Omni Ring counts for every gimmick (GimmickTurnCheck)
export const MEGA_FORMS = new Set(["mega", "mega_x", "mega_y", "mega_z"]);
const RAYQUAZA = "cobblemon:p0384_rayquaza";

// GimmickTurnCheck.hasGimmick(MEGA_EVOLUTION): a Mega Bracelet the trainer carries
export function hasBracelet(player) {
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) if (BRACELETS.has(inv.getItem(i)?.typeId)) return true;
        const off = player.getComponent("minecraft:equippable")?.getEquipment("Offhand");
        return BRACELETS.has(off?.typeId);
    } catch (e) { return false; }
}
// MegaGimmick.canMega's species and item test: the Mega look a Pokemon of this species holding this item turns into
export function megaFormFor(typeId, heldItem, moveIds = []) {
    if (typeId === RAYQUAZA) return moveIds.includes("dragonascent") ? "mega" : null;
    const stone = MEGA_STONES[heldItem];
    return stone && stone.species.includes(typeId) ? stone.form : null;
}
export function isMegaForm(form) { return MEGA_FORMS.has(form); }

// the player's Pokemon in this battle that may Mega Evolve now: theirs, not Mega already, the side's Mega not yet used
export function canMega(battle, f) {
    if (!D || !f?.entity?.isValid || battle.megaUsed || isMegaForm(f.form) || f.hp <= 0 || f.transformed) return false;
    if (!hasBracelet(battle.player)) return false;
    return !!megaFormFor(f.entity.typeId, f.held, f.moves.map((m) => m.id));
}

// Showdown's "-mega" and "detailschange": the Key Stone's line, the change, the new ability's entry
export function megaEvolve(battle, f, other) {
    const form = megaFormFor(f.entity.typeId, f.held, f.moves.map((m) => m.id));
    if (!form) return false;
    const name = f.info.name, trainer = battle.player.name;
    if (f.entity.typeId === RAYQUAZA) D.say(battle, `§7${trainer}'s fervent wish has reached ${name}!`);
    else D.say(battle, `§7${name}'s ${D.itemName(f.held)} is reacting to ${trainer}'s Mega Bracelet!`);
    if (!D.changeForm(battle, f, form, null)) return false;
    f.ability = f.info.ability ?? f.ability;
    battle.megaUsed = true;
    (D.realBattle(battle).megas ??= {})[D.memberKey(f.entity)] = form;
    D.say(battle, `§d${name} has Mega Evolved into ${megaName(f.entity.typeId, form) ?? `Mega ${name}`}!`);
    try { f.entity.dimension.spawnParticle("minecraft:totem_particle", { ...f.entity.location, y: f.entity.location.y + 1 }); } catch (e) { }
    try { battle.player.playSound("random.totem", { volume: 0.6 }); } catch (e) { }
    if (other) D.entryAbility(battle, f, other);
    return true;
}

// "Mega Charizard X": the name port.py gives the Mega look's variant
export function megaName(typeId, form) {
    const n = (VARIANT_LOOKS[typeId] ?? []).findIndex((l) => l[0] === form);
    return n < 0 ? null : D?.POKEMON[typeId]?.variants?.[n]?.name ?? null;
}

// a Pokemon that Mega Evolved earlier in this battle comes back in Mega (Showdown keeps the forme for the battle), quietly
export function restoreMega(battle, f) {
    const form = D?.realBattle(battle).megas?.[D.memberKey(f?.entity)];
    if (!form || f.form === form) return;
    if (D.changeForm(battle, f, form, null)) f.ability = f.info.ability ?? f.ability;
}
