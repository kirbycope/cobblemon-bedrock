/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not
 * distributed with this file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * SimpleTMs: a modified version of SimpleTMs 2.3.3 by Dragomordor (https://github.com/Dragomordor/SimpleTMs), ported
 * from Java to Bedrock's scripting API. It is not the official mod; the licence and notice are in SIMPLETMS_LICENSE.txt.
 *
 * - A TM or TR (simpletms:tm_<move>, simpletms:tr_<move>) used on one of your own Pokemon, or in the air to pick one
 *   from the party, teaches its move (MoveLearnItem): not to one that already knows it (moveset or benched), and only
 *   where any form of the species learns it in a category the settings allow (TM, tutor and egg moves by default),
 *   or by its type where those settings are on. It goes into the moveset with room there, else among the moves the
 *   Pokemon can relearn. A TM loses one of its 32 uses, a TR is spent; neither is used up in creative, nor in battle.
 * - A Blank TM or TR (BlankTmItem) used the same way copies one of the Pokemon's moves into a TM or TR of that move.
 * - A wild Pokemon knocked out by a player, in a battle of that player against the wild or outside battle, may leave a
 *   TR (10% by default) or a TM (a tenth of that) of a move from its form's learnset (MoveLearnItemDropEventListeners):
 *   after a battle the player picks one of four, outside it the move is drawn.
 * - The TM and TR Cases (MoveCaseItem) hold one TM of each move (its wear kept) or up to 16 TRs of each, for the player
 *   who carries one; used, a case opens its list, which takes in what the inventory holds and gives back what is
 *   chosen, with Bedrock forms in place of the mod's slot screen. Sneaking, or used on one of your Pokemon, it filters
 *   the list to what that Pokemon can learn.
 * - The TM Machine (TMMachineBlock) is the same storage as a block, two tall, shared by everyone who uses it, TMs and
 *   TRs together, and drops what it holds when broken.
 * - The settings are the mod's config (SimpleTMsConfig): "/scriptevent <namespace>:simpletms_config" lists them,
 *   "<setting> <value>" sets one, "reset" puts them back (the namespace is cobblemon inside Cobblemon EX, simpletms in
 *   the add-on's own pack).
 *
 * What it reads of a Pokemon comes from Cobblemon through the cobblemon-api (main.js wires it in init): a Pokemon here
 * is a record, { ref (what names it to Cobblemon: owner and pid, or entity), entity, owner, typeId, form, name, nickname,
 * level, types, moves, benched }, read fresh before anything is taught.
 */
import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { ST_MOVES, ST_SPECIES } from "./simpletms_data.js";
import { tr, keyed, join } from "./text.js";

// --- the settings (SimpleTMsConfig, its defaults) ----------------------------------------------------------------------
const config = makeSettings("SimpleTMs", "cobblemon:simpletms_config", {
    tmMovesLearnable: true, eggMovesLearnable: true, tutorMovesLearnable: true, levelMovesLearnable: false,
    primaryTypeMovesLearnable: false, secondaryTypeMovesLearnable: false, legacyMovesLearnable: false, specialMovesLearnable: false,
    anyMovesLearnableTMs: false, anyMovesLearnableTRs: false,
    blankTMsUsable: true, blankTRsUsable: true, tmsUsable: true, trsUsable: true,
    tmCoolDownTicks: 0, blankTMCooldownTicks: 0,
    dropOutsideOfBattle: true, dropInBattle: true,
    dropRateInBattle: 0.1, dropRateTMFractionInBattle: 0.1, numberOfMovesToChooseFromInBattle: 4,
    dropRateOutsideOfBattle: 0.1, dropRateTMFractionOutsideOfBattle: 0.1, numberOfMovesToChooseFromOutsideBattle: 1,
    dropAnyMove: false, dropPrimaryType: false, dropSecondaryType: false, dropFromLevelList: true, dropAnyLevelMoveFromLevelList: false,
    dropFromTmMoveList: true, dropFromTutorMoveList: true, dropFromEggMoveList: true, dropFromLegacyMoveList: false, dropFromSpecialMoveList: false,
});
export const settings = config.values;
export function loadSettings() { config.load(); }
export function configure(message) { return config.configure(message); }

// --- the items -------------------------------------------------------------------------------------------------------
export const TR_STACK = 16;   // trStackSize
export const TM_USES = 32;    // tmBaseDurability
export const BLANK_TM = "simpletms:tm_blank", BLANK_TR = "simpletms:tr_blank";
export const CASE_TM = "simpletms:case_tm", CASE_TR = "simpletms:case_tr";
export const MACHINE = "simpletms:machine_tm";
const INDEX = new Map(ST_MOVES.map((m, n) => [m[0], n]));
export const SORTED = ST_MOVES.map((m) => m[0]).sort();   // MoveCaseHelper.getSortedMoveNames: the case's order
// "simpletms:tm_absorb" -> { move: "absorb", tr: false }; undefined for anything else
export function moveItem(id) {
    const m = /^simpletms:(tm|tr)_([a-z0-9]+)$/.exec(id ?? "");
    return m && m[2] !== "blank" && INDEX.has(m[2]) ? { move: m[2], tr: m[1] === "tr" } : undefined;
}
export const itemId = (move, tr) => `simpletms:${tr ? "tr" : "tm"}_${move}`;
export const isSimpleTms = (id) => !!id?.startsWith("simpletms:");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function moveName(move) { return api.MOVES?.[move]?.name ?? cap(move); }
// the move's name in the player's language, by Cobblemon's key
export const moveText = (move) => keyed(`cobblemon.move.${move}`, moveName(move));
const iconOf = (move, tr) => `textures/items/simpletms/${tr ? "tr" : "tm"}_${ST_MOVES[INDEX.get(move)]?.[1] ?? "normal"}`;

// The item's tooltip (MoveLearnItem.appendHoverText, BlankTmItem's, MoveCaseItem's) as its lore: Bedrock shows no hover
// text an item does not carry, and no Shift, so the move's details go under its description at once
export function loreOf(id) {
    if (id === BLANK_TM || id === BLANK_TR) return [`Copies a Pokemon's move into a ${id === BLANK_TM ? "TM" : "TR"}`];
    if (id === CASE_TM || id === CASE_TR) return ["Sneak and use to select a Pokemon"];
    const it = moveItem(id);
    if (!it) return undefined;
    const data = api.MOVES?.[it.move], [, type, category] = ST_MOVES[INDEX.get(it.move)];
    const lines = [`Teaches the move ${moveName(it.move)} to a Pokemon that can learn it`, `Type: ${cap(type)}`, `Category: ${cap(category)}`];
    if (data) {
        lines.push(`Power: ${data.power || "-"}`, `Accuracy: ${data.accuracy === true ? "-" : data.accuracy}`);
        if (data.pp) lines.push(`PP: ${data.pp}, Max PP: ${Math.floor(data.pp * 8 / 5)}`);
    }
    return lines;
}

// --- learning (MoveLearnItem.canPokemonLearnMove) ---------------------------------------------------------------------
let api = {};
export function init(deps) { api = deps; }
const FAIL = {
    notValid: () => keyed("simpletms.error.not_learnable.not_valid_move", "Not a valid move -- move does not exist!"),
    knows: (p, m) => tr("simpletms.error.not_learnable.already_knows_move", "%1$s already knows %2$s", p, m),
    cannot: (p, m) => tr("simpletms.error.not_learnable.not_in_learnable_moves", "%1$s can't learn %2$s", p, m),
    tms: () => keyed("simpletms.error.not_usable.tms_disabled", "TM's have been disabled in this world"),
    trs: () => keyed("simpletms.error.not_usable.trs_disabled", "TR's have been disabled in this world"),
    blankTms: () => keyed("simpletms.error.not_usable.blank_tms_disabled", "Blank TM's have been disabled in this world"),
    blankTrs: () => keyed("simpletms.error.not_usable.blank_trs_disabled", "Blank TR's have been disabled in this world"),
};
// a learnset (one form's, from simpletms_data.js) has move n in a category the settings allow
export function learnsetAllows(ls, n, cfg = settings) {
    if (!ls) return false;
    if (cfg.tmMovesLearnable && ls.t?.includes(n)) return true;
    if (cfg.tutorMovesLearnable && ls.u?.includes(n)) return true;
    if (cfg.eggMovesLearnable && ls.e?.includes(n)) return true;
    if (cfg.levelMovesLearnable && levelMoves(ls).includes(n)) return true;
    if (cfg.legacyMovesLearnable && ls.g?.includes(n)) return true;
    if (cfg.specialMovesLearnable && ls.s?.includes(n)) return true;
    return false;
}
// a learnset's level-up moves (to maxLevel, or all) as indexes
export function levelMoves(ls, maxLevel = Infinity) {
    const out = [], l = ls?.l ?? [];
    for (let i = 0; i + 1 < l.length; i += 2) if (l[i] <= maxLevel) out.push(l[i + 1]);
    return out;
}
// whether a Pokemon of this species, with these types and knowing these moves, may learn move from a TM or TR; the
// failure message when not. Its own form first and then every other form of the species, as the mod checks them
export function canLearn({ typeId, name, types, known }, move, tr, cfg = settings) {
    const n = INDEX.get(move), shown = moveText(move);
    if (!api.MOVES?.[move] || n === undefined) return { ok: false, message: FAIL.notValid() };
    if ((!cfg.tmsUsable && !tr) || (!cfg.trsUsable && tr)) return { ok: false, message: tr ? FAIL.trs() : FAIL.tms() };
    if (known.includes(move)) return { ok: false, message: FAIL.knows(name, shown) };
    if ((cfg.anyMovesLearnableTMs && !tr) || (cfg.anyMovesLearnableTRs && tr)) return { ok: true };
    if ((ST_SPECIES[typeId]?.f ?? []).some((ls) => learnsetAllows(ls, n, cfg))) return { ok: true };
    const type = ST_MOVES[n][1];
    if (cfg.primaryTypeMovesLearnable && types[0] === type) return { ok: true };
    if (cfg.secondaryTypeMovesLearnable && types[1] === type) return { ok: true };
    return { ok: false, message: FAIL.cannot(name, shown) };
}
// MoveCaseItem.getLearnableMoves: every move of the list the Pokemon could be taught
export function learnableMoves(typeId, types, tr, cfg = settings) {
    if ((cfg.anyMovesLearnableTMs && !tr) || (cfg.anyMovesLearnableTRs && tr)) return new Set(SORTED);
    const forms = ST_SPECIES[typeId]?.f ?? [], out = new Set();
    for (const [move, type] of ST_MOVES) {
        const n = INDEX.get(move);
        if (forms.some((ls) => learnsetAllows(ls, n, cfg)) || (cfg.primaryTypeMovesLearnable && types[0] === type) || (cfg.secondaryTypeMovesLearnable && types[1] === type)) out.add(move);
    }
    return out;
}
// a Pokemon's record as the checks read it
function view(e) {
    const moves = e.moves ?? [], benched = e.benched ?? [];
    return { typeId: e.typeId, name: e.name, types: e.types ?? [], known: [...moves, ...benched], moves, benched };
}

// --- using a TM or TR (applyToPokemon) ---------------------------------------------------------------------------------
const cooldowns = new Map();   // `${player.id}|${item}` -> the tick it ends (ItemCooldowns)
function onCooldown(player, id) { return (cooldowns.get(`${player.id}|${id}`) ?? 0) > system.currentTick; }
function cooldownText(ticks) {
    const hh = Math.floor(ticks / 72000), mm = Math.floor((ticks - hh * 72000) / 1200), ss = Math.floor((ticks - hh * 72000 - mm * 1200) / 20);
    return `${hh}:${mm}:${ss}`;
}
const tell = (player, text) => { try { player.onScreenDisplay.setActionBar(text); } catch (e) { } };
const creative = (player) => { try { return player.getGameMode() === "Creative"; } catch (e) { return false; } };
function heldItem(player) {
    try { return player.getComponent(EntityComponentTypes.Inventory)?.container?.getItem(player.selectedSlotIndex); } catch (e) { return undefined; }
}
function setHeld(player, item) {
    try { player.getComponent(EntityComponentTypes.Inventory)?.container?.setItem(player.selectedSlotIndex, item); } catch (e) { }
}
// a TM wears by one (ItemStack.hurtAndBreak), breaking with the item break sound on its last use
function wearHeld(player, item) {
    const durability = item.getComponent("minecraft:durability");
    if (!durability) { if (item.amount > 1) { item.amount--; setHeld(player, item); } else setHeld(player, undefined); return; }
    if (durability.damage + 1 >= durability.maxDurability) { setHeld(player, undefined); try { player.playSound("random.break"); } catch (e) { } return; }
    durability.damage += 1; setHeld(player, item);
}
export async function teach(player, e, id) {
    const it = moveItem(id);
    if (!it || !e) return false;
    try { e = await api.pokemon(e.ref); } catch (err) { return false; }   // as it is now, the form having waited on the player
    if (!player.isValid) return false;
    const held = heldItem(player);
    if (held?.typeId !== id) return false;   // stack.isHeld
    const v = view(e), check = canLearn(v, it.move, it.tr);
    if (!check.ok) { tell(player, check.message); return false; }
    try {
        if (v.moves.length < 4) await api.setMoves(e, [...v.moves, it.move]);
        else await api.setBenched(e, [...v.benched, it.move]);
    } catch (err) { tell(player, FAIL.cannot(v.name, moveText(it.move))); return false; }
    if (!player.isValid) return false;
    tell(player, tr("simpletms.success.learned", "%1$s learned %2$s!", v.name, moveText(it.move)));
    try { player.playSound("random.levelup"); } catch (err) { }
    if (!creative(player)) {
        wearHeld(player, held);   // a TR shrinks by one, a TM wears
        if (!it.tr && settings.tmCoolDownTicks > 0) cooldowns.set(`${player.id}|${id}`, system.currentTick + settings.tmCoolDownTicks);
    }
    return true;
}
// a Blank TM or TR copies the move: the TM or TR of it to the player, a pling, the blank spent
export function copyMove(player, e, id, move) {
    const isTr = id === BLANK_TR, held = heldItem(player);
    if (held?.typeId !== id || !e) return false;
    if ((isTr && !settings.blankTRsUsable) || (!isTr && !settings.blankTMsUsable)) { tell(player, isTr ? FAIL.blankTrs() : FAIL.blankTms()); return false; }
    if (onCooldown(player, id)) { tell(player, tr("simpletms.error.not_learnable.on_cooldown", "%1$s is on cooldown for %2$s", keyed(`item.${id}.name`, isTr ? "Blank TR" : "Blank TM"), cooldownText(settings.blankTMCooldownTicks))); return false; }
    if (!INDEX.has(move)) return false;
    give(player, new ItemStack(itemId(move, isTr), 1));
    try { player.playSound("note.pling"); } catch (err) { }
    if (!creative(player)) {
        if (held.amount > 1) { held.amount--; setHeld(player, held); } else setHeld(player, undefined);
        if (!isTr && settings.blankTMCooldownTicks > 0) cooldowns.set(`${player.id}|${id}`, system.currentTick + settings.blankTMCooldownTicks);
    }
    return true;
}
const blankUsable = (tr) => (tr ? settings.blankTRsUsable : settings.blankTMsUsable);
export const canCopy = (move, tr) => blankUsable(tr) && INDEX.has(move);   // canUseBlankOnMove: a move with an item

function give(player, stack) {
    try {
        const left = player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(stack);
        if (left) player.dimension.spawnItem(left, player.location);
    } catch (e) { }
}

// --- the screens: party select, move select ----------------------------------------------------------------------------
function label(e) { return `${e.nickname || e.name} Lv ${e.level ?? 1}`; }
// PartySelectCallbacks.createFromPokemon: the party, the ones that cannot be chosen with why under them. Button text
// stays plain: a form button turns green on hover, which hides any colour
async function partySelect(player, title, status, pick) {
    let members = [];
    try { members = await api.party(player); } catch (e) { }
    if (!members.length || !player.isValid) return;
    const states = members.map(status);
    const form = new ActionFormData().title(title).body(join("§7", keyed("cbm.tms.choose_pokemon", "Choose a Pokemon.")));
    members.forEach((e, n) => form.button(states[n] === true ? label(e) : join(label(e), "\n", states[n])));
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        const e = members[r.selection];
        if (states[r.selection] !== true) { tell(player, states[r.selection]); return; }
        pick(e);
    }).catch(() => { });
}
// MoveSelectCallbacks.create: the moves, each with its type, category and PP
function moveSelect(player, title, moves, canSelect, pick, tr = false) {
    const form = new ActionFormData().title(title).body(join("§7", keyed("cbm.tms.choose_move", "Choose a move.")));
    for (const m of moves) {
        const data = api.MOVES?.[m], ok = canSelect(m);
        form.button(`${moveName(m)}${ok ? "" : " (no item)"}\n${cap(data?.type ?? ST_MOVES[INDEX.get(m)]?.[1] ?? "normal")}, ${data?.category ?? "Status"}${data?.pp ? `, ${data.pp} PP` : ""}`,
            INDEX.has(m) ? iconOf(m, tr) : undefined);
    }
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        const m = moves[r.selection];
        if (canSelect(m)) pick(m);
    }).catch(() => { });
}

// an item used in the air (PokemonSelectingItemNonBattle.interactGeneral, PokemonAndMoveSelectingItemNonBattle's,
// MoveCaseItem.use): nothing in battle; a TM or TR passes when sneaking
export function useItem(player, id) {
    if (api.inBattle(player)) return;
    const it = moveItem(id);
    if (it) {
        if (player.isSneaking) return;
        if (onCooldown(player, id)) return;
        partySelect(player, it.tr ? "TR" : "TM", (e) => { const c = canLearn(view(e), it.move, it.tr); return c.ok || c.message; }, (e) => teach(player, e, id));
    } else if (id === BLANK_TM || id === BLANK_TR) {
        const tr = id === BLANK_TR;
        partySelect(player, tr ? "Blank TR" : "Blank TM", (e) => ((e.moves ?? []).some((m) => canCopy(m, tr)) || "No move to copy"),
            (e) => moveSelect(player, tr ? "Blank TR" : "Blank TM", e.moves ?? [], (m) => canCopy(m, tr), (m) => copyMove(player, e, id, m), tr));
    } else if (id === CASE_TM || id === CASE_TR) {
        const tr = id === CASE_TR;
        if (player.isSneaking) {
            // openPartySelect: a Pokemon to filter by, or the case as it was with no party
            api.party(player).catch(() => []).then((members) => {
                if (!player.isValid) return;
                if (!members.length) { openStorage(player, { kind: tr ? "tr" : "tm" }); return; }
                partySelect(player, tr ? "TR Case" : "TM Case", () => true, (e) => openStorage(player, { kind: tr ? "tr" : "tm" }, e));
            });
        } else openStorage(player, { kind: tr ? "tr" : "tm" });
    }
}
// an item used on a Pokemon (Cobblemon's item.use, for the items main.js registers with rule.item_use): only one's own,
// not in battle; a TM or TR or a blank passes when sneaking (the case does not look, so it alone is sent sneaking)
export const SNEAKING = [CASE_TM, CASE_TR];
export function useOnPokemon(player, e, id) {
    const it = moveItem(id);
    if (!it && id !== BLANK_TM && id !== BLANK_TR && id !== CASE_TM && id !== CASE_TR) return false;
    if (api.inBattle(player) || e.owner !== player.id) return true;
    if (it) { if (!onCooldown(player, id)) teach(player, e, id); }
    else if (id === BLANK_TM || id === BLANK_TR) {
        const tr = id === BLANK_TR;
        moveSelect(player, tr ? "Blank TR" : "Blank TM", e.moves ?? [], (m) => canCopy(m, tr), (m) => copyMove(player, e, id, m), tr);
    } else openStorage(player, { kind: id === CASE_TR ? "tr" : "tm" }, e);
    return true;
}

// --- drops (MoveLearnItemDropEventListeners) ---------------------------------------------------------------------------
// the moves a knocked-out Pokemon may leave (getRandomApplicableMoveTemplates): its form's level-up moves to its level,
// TM, tutor and egg moves by default, each list added in turn (so a move in two lists is in it twice, as in the mod),
// shuffled, the first count of them
export function dropCandidates(typeId, form, level, types, count, cfg = settings, random = Math.random) {
    let list = [];
    if (cfg.dropAnyMove) list = ST_MOVES.map((m) => m[0]);
    else {
        const entry = ST_SPECIES[typeId], ls = entry?.f?.[(form && entry?.v?.[form]) || 0] ?? {};   // the form's own learnset, else the species'
        const add = (ns) => { for (const n of ns ?? []) list.push(ST_MOVES[n][0]); };
        if (cfg.dropPrimaryType) list.push(...ST_MOVES.filter((m) => m[1] === types[0]).map((m) => m[0]));
        if (cfg.dropSecondaryType) list.push(...ST_MOVES.filter((m) => types[1] && m[1] === types[1]).map((m) => m[0]));
        if (cfg.dropAnyLevelMoveFromLevelList) add(levelMoves(ls));
        else if (cfg.dropFromLevelList) add(levelMoves(ls, level));
        if (cfg.dropFromTmMoveList) add(ls.t);
        if (cfg.dropFromTutorMoveList) add(ls.u);
        if (cfg.dropFromEggMoveList) add(ls.e);
        if (cfg.dropFromLegacyMoveList) add(ls.g);
        if (cfg.dropFromSpecialMoveList) add(ls.s);
    }
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list.slice(0, Math.max(0, count));
}
// the roll: a TM below rate times the TM fraction, a TR below the rate, else nothing
export function dropKind(roll, inBattle, cfg = settings) {
    const rate = inBattle ? cfg.dropRateInBattle : cfg.dropRateOutsideOfBattle, fraction = inBattle ? cfg.dropRateTMFractionInBattle : cfg.dropRateTMFractionOutsideOfBattle;
    return roll < rate * fraction ? "tm" : roll < rate ? "tr" : null;
}
const pending = new Map();   // player id -> [{ name, moves, tr }], the choices kept for the end of the battle
export function onWildKnockedOut(player, e, inBattle) {
    if (!player?.isValid || !(inBattle ? settings.dropInBattle : settings.dropOutsideOfBattle)) return;
    const kind = dropKind(Math.random(), inBattle);
    if (!kind) return;
    const isTr = kind === "isTr", count = inBattle ? settings.numberOfMovesToChooseFromInBattle : settings.numberOfMovesToChooseFromOutsideBattle;
    const name = e.name, moves = dropCandidates(e.typeId, e.form, e.level ?? 1, e.types ?? [], count);
    if (!moves.length) { tell(player, tr("simpletms.error.no_moves_to_drop", "%1$s has no moves to drop", name)); return; }
    if (count > 1) {
        tell(player, tr("simpletms.message.select_move_to_drop", "%1$s has dropped a TM/TR. Select a move from the list to gain it's item!", name));
        // the choice opens once the player is out of the battle, whose screens would cover it
        (pending.get(player.id) ?? pending.set(player.id, []).get(player.id)).push({ name, moves, isTr });
    } else give(player, new ItemStack(itemId(moves[Math.floor(Math.random() * moves.length)], isTr), 1));
}
const offering = new Set();
system.runInterval(() => {
    for (const [id, list] of pending) {
        const player = world.getPlayers().find((p) => p.id === id);
        if (!player) continue;
        if (!list.length) { pending.delete(id); continue; }
        if (offering.has(id) || api.inBattle?.(player)) continue;
        const drop = list[0];
        offering.add(id);
        const form = new ActionFormData().title(drop.tr ? "TR" : "TM").body(join("§7", tr("simpletms.message.select_move_to_drop", "%1$s has dropped a TM/TR. Select a move from the list to gain it's item!", drop.name)));
        for (const m of drop.moves) form.button(`${moveName(m)}\n${cap(ST_MOVES[INDEX.get(m)][1])}, ${cap(ST_MOVES[INDEX.get(m)][2])}`, iconOf(m, drop.tr));
        form.show(player).then((r) => {
            offering.delete(id);
            if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) return;   // shown again shortly
            list.shift();
            if (!r.canceled && r.selection !== undefined) give(player, new ItemStack(itemId(drop.moves[r.selection], drop.tr), 1));
        }).catch(() => { offering.delete(id); });
    }
}, 20);

// --- storage: the cases (MoveCaseStorage, per player) and the machine (TMMachineBlockEntity, per block) -----------------
// a case holds { move: damage } of TMs, one each, or { move: count } of TRs up to TR_STACK; the machine
// { move: [tms, tm damage, trs] } with one TM a move
const CASE_KEY = { tm: "simpletms:case_tm", tr: "simpletms:case_tr" }, PICK_KEY = "simpletms:case_pokemon", FILTER_KEY = "simpletms:filters";
const readJson = (holder, key) => { try { return JSON.parse(holder.getDynamicProperty(key) ?? "{}") ?? {}; } catch (e) { return {}; } };
const writeJson = (holder, key, v) => { try { holder.setDynamicProperty(key, Object.keys(v).length ? JSON.stringify(v) : undefined); } catch (e) { } };
export const machineKey = (dimension, at) => `simpletms:machine|${dimension.id}|${at.x},${at.y},${at.z}`;
// how many more of this item the storage takes (MoveCaseStorage.addTM/addTR, TMMachineBlockEntity.canAddMore)
export function roomFor(store, kind, move, tr) {
    if (kind === "machine") { const s = store[move] ?? [0, 0, 0]; return tr ? Math.max(0, TR_STACK - s[2]) : (s[0] ? 0 : 1); }
    return kind === "tr" ? Math.max(0, TR_STACK - (store[move] ?? 0)) : (move in store ? 0 : 1);
}
export function storeAdd(store, kind, move, tr, amount, damage = 0) {
    const n = Math.min(amount, roomFor(store, kind, move, tr));
    if (n <= 0) return 0;
    if (kind === "machine") { const s = store[move] ?? [0, 0, 0]; if (tr) s[2] += n; else { s[0] = 1; s[1] = damage; } store[move] = s; }
    else if (kind === "tr") store[move] = (store[move] ?? 0) + n;
    else store[move] = damage;
    return n;
}
// what is stored of a move: { tm: count, damage, tr: count }
export function storedOf(store, kind, move) {
    if (kind === "machine") { const s = store[move]; return { tm: s?.[0] ?? 0, damage: s?.[1] ?? 0, tr: s?.[2] ?? 0 }; }
    if (kind === "tr") return { tm: 0, damage: 0, tr: store[move] ?? 0 };
    return move in store ? { tm: 1, damage: store[move], tr: 0 } : { tm: 0, damage: 0, tr: 0 };
}
export function storeTake(store, kind, move, tr) {
    const had = storedOf(store, kind, move);
    if (kind === "machine") {
        const s = store[move];
        if (!s) return had;
        if (tr) s[2] = 0; else { s[0] = 0; s[1] = 0; }
        if (!s[0] && !s[2]) delete store[move];
    } else delete store[move];
    return had;
}
// the list's search (matchesSearch): words match the move's id or name, "#word" its type or category
export function matchesSearch(move, query) {
    const words = String(query ?? "").toLowerCase().split(" ").filter(Boolean);
    const [, type, category] = ST_MOVES[INDEX.get(move)] ?? [];
    for (const w of words) {
        if (w.startsWith("#") && w.length > 1) { const t = w.slice(1); if (!(type?.includes(t) || category?.includes(t))) return false; }
        else if (!move.includes(w) && !moveName(move).toLowerCase().includes(w)) return false;
    }
    return true;
}
const OWNERSHIP = ["all", "owned", "missing"], TYPES = ["all", "tm", "tr"];
// the moves the list shows (MoveCaseMenu.updateFilteredMoves, TMMachineMenu.rebuildFilteredMoves)
export function filtered(store, kind, f, learnable) {
    return SORTED.filter((move) => {
        if (!matchesSearch(move, f.search)) return false;
        if (f.pokemonOn && learnable && !learnable.has(move)) return false;
        const s = storedOf(store, kind, move), type = kind === "machine" ? f.type ?? "all" : kind;
        const has = type === "tm" ? s.tm > 0 : type === "tr" ? s.tr > 0 : s.tm > 0 || s.tr > 0;
        return f.ownership === "owned" ? has : f.ownership === "missing" ? !has : true;
    });
}
const PAGE = 36;
function storeOf(player, ctx) {
    if (ctx.kind === "machine") { try { return JSON.parse(world.getDynamicProperty(machineKey(ctx.block.dimension, ctx.block.location)) ?? "{}") ?? {}; } catch (e) { return {}; } }
    return readJson(player, CASE_KEY[ctx.kind]);
}
function saveStore(player, ctx, store) {
    if (ctx.kind === "machine") { try { world.setDynamicProperty(machineKey(ctx.block.dimension, ctx.block.location), Object.keys(store).length ? JSON.stringify(store) : undefined); } catch (e) { } }
    else writeJson(player, CASE_KEY[ctx.kind], store);
}
// the list's filters, kept per player and per list as the mod's ClientFilterStorage keeps them on the client
function filtersOf(player, kind) { return { ownership: "all", type: "all", search: "", pokemonOn: true, ...(readJson(player, FILTER_KEY)[kind] ?? {}) }; }
function saveFilters(player, kind, f) { const all = readJson(player, FILTER_KEY); all[kind] = { ownership: f.ownership, type: f.type, search: f.search, pokemonOn: f.pokemonOn }; writeJson(player, FILTER_KEY, all); }
// the Pokemon a list filters by (MoveCaseStorage.SelectedPokemonInfo): its species, form and the moves it can learn
function pokemonFilter(player, kind, e) {
    const all = readJson(player, PICK_KEY);
    if (e) {
        all[kind] = { t: e.typeId, n: e.nickname || e.name, types: e.types ?? [] };
        writeJson(player, PICK_KEY, all);
    }
    const pick = all[kind];
    if (!pick) return null;
    const machineTr = kind === "machine" ? false : kind === "tr";
    return { name: pick.n, learnable: learnableMoves(pick.t, pick.types ?? [], machineTr) };
}
function inventory(player) { try { return player.getComponent(EntityComponentTypes.Inventory)?.container; } catch (e) { return undefined; } }
// every TM or TR of the list's kind in the inventory goes in, as far as there is room (quickMoveStack, one at a time
// there; here all at once, Bedrock's forms having no slots to shift-click)
export function depositAll(player, ctx) {
    const inv = inventory(player);
    if (!inv) return 0;
    const store = storeOf(player, ctx);
    let moved = 0;
    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i), it = moveItem(item?.typeId);
        if (!it || (ctx.kind === "tm" && it.tr) || (ctx.kind === "tr" && !it.tr)) continue;
        const damage = it.tr ? 0 : item.getComponent("minecraft:durability")?.damage ?? 0;
        const n = storeAdd(store, ctx.kind, it.move, it.tr, item.amount, damage);
        if (!n) continue;
        moved += n;
        if (item.amount > n) { item.amount -= n; inv.setItem(i, item); } else inv.setItem(i, undefined);
    }
    if (moved) saveStore(player, ctx, store);
    return moved;
}
// what is stored of a move comes out, its wear kept (the shift-click: as much as one stack)
export function withdraw(player, ctx, move, tr) {
    const store = storeOf(player, ctx), had = storeTake(store, ctx.kind, move, tr), count = tr ? had.tr : had.tm;
    if (!count) return 0;
    const stack = new ItemStack(itemId(move, tr), count);
    if (!tr && had.damage) { try { stack.getComponent("minecraft:durability").damage = had.damage; } catch (e) { } }
    try { const lore = loreOf(stack.typeId); if (lore) stack.setLore(lore.map((l) => `§7${l}`)); } catch (e) { }
    saveStore(player, ctx, store);
    give(player, stack);
    return count;
}
const TITLES = { tm: "TM Case", tr: "TR Case", machine: "TM Machine" };
const OWNERSHIP_TEXT = { case: { all: "Filter: All", owned: "Filter: Stored Only", missing: "Filter: Missing Only" },
    machine: { all: "Show All Moves", owned: "Show Stored Only", missing: "Show Missing Only" } };
const TYPE_TEXT = { all: "Show All (TMs & TRs)", tm: "Show TMs Only", tr: "Show TRs Only" };
// the case's or the machine's list (MoveCaseScreen, TMMachineScreen): the filters, then a page of the moves; a stored
// move chosen comes out
export function openStorage(player, ctx, pokemon, page = 0) {
    if (ctx.kind === "machine" && (!ctx.block?.isValid || ctx.block.typeId !== MACHINE)) return;
    const store = storeOf(player, ctx), f = filtersOf(player, ctx.kind), pick = pokemonFilter(player, ctx.kind, pokemon);
    if (pokemon) { f.pokemonOn = true; saveFilters(player, ctx.kind, f); }
    const list = filtered(store, ctx.kind, f, pick?.learnable), pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(Math.max(0, page), pages - 1);
    const shown = list.slice(page * PAGE, (page + 1) * PAGE), machine = ctx.kind === "machine";
    const lines = [];
    if (machine) {
        const moves = Object.keys(store).length, tms = Object.values(store).reduce((s, v) => s + v[0], 0), trs = Object.values(store).reduce((s, v) => s + v[2], 0);
        lines.push(`Stored: ${moves}`, `TMs: ${tms}   TRs: ${trs}`);
    } else {
        const stored = SORTED.filter((m) => m in store).length;
        lines.push(stored === SORTED.length ? "Complete!" : `Stored: ${stored}/${SORTED.length} (${Math.floor(stored * 100 / SORTED.length)}%%)`);
    }
    lines.push(pick ? `${f.pokemonOn ? (machine ? "Filtering by" : "Filter") : "Filter disabled"}: ${pick.name} (Can learn ${pick.learnable.size} moves)` : "No Pokemon Filter");
    if (f.search) lines.push(`Search: ${f.search}`);
    lines.push(`§7Page ${page + 1} of ${pages}, ${list.length} moves`);
    const form = new ActionFormData().title(TITLES[ctx.kind]).body(lines.join("\n"));
    const actions = [];
    const add = (text, icon, run) => { form.button(text, icon); actions.push(run); };
    const again = (p = page) => system.runTimeout(() => openStorage(player, ctx, undefined, p), 1);
    add(machine ? "Put in TMs and TRs" : ctx.kind === "tm" ? "Put in TMs" : "Put in TRs", undefined, () => { const n = depositAll(player, ctx); tell(player, n ? `Stored ${n}` : "Nothing to store"); again(); });
    add(f.search ? `Search: ${f.search}` : "Search...", undefined, () => {
        new ModalFormData().title(TITLES[ctx.kind]).textField("Search", "Search...", { defaultValue: f.search }).show(player).then((r) => {
            if (!r.canceled) { f.search = String(r.formValues?.[0] ?? "").trim(); saveFilters(player, ctx.kind, f); }
            again(0);
        }).catch(() => { });
    });
    add(OWNERSHIP_TEXT[machine ? "machine" : "case"][f.ownership], undefined, () => { f.ownership = OWNERSHIP[(OWNERSHIP.indexOf(f.ownership) + 1) % 3]; saveFilters(player, ctx.kind, f); again(0); });
    if (machine) add(TYPE_TEXT[f.type], undefined, () => { f.type = TYPES[(TYPES.indexOf(f.type) + 1) % 3]; saveFilters(player, ctx.kind, f); again(0); });
    add("Select Pokemon", undefined, () => {
        api.party(player).catch(() => []).then((members) => {
            if (!members.length) { again(); return; }
            partySelect(player, TITLES[ctx.kind], () => true, (e) => openStorage(player, ctx, e, 0));
        });
    });
    if (pick) add(f.pokemonOn ? "Click to disable filter" : "Click to enable filter", undefined, () => { f.pokemonOn = !f.pokemonOn; saveFilters(player, ctx.kind, f); again(0); });
    if (page > 0) add("Previous page", undefined, () => again(page - 1));
    if (page < pages - 1) add("Next page", undefined, () => again(page + 1));
    const type = machine ? f.type : ctx.kind;
    for (const move of shown) {
        const s = storedOf(store, ctx.kind, move), tr = type === "tr" || (type === "all" && !s.tm && s.tr > 0);
        const parts = [];
        if (type !== "tr" && s.tm) parts.push(s.damage ? `TM ${TM_USES - s.damage}/${TM_USES} uses` : "TM");
        if (type !== "tm" && s.tr) parts.push(`TR x${s.tr}`);
        const has = parts.length > 0;
        add(`${moveName(move)}\n${has ? parts.join(", ") : "Missing"}`, iconOf(move, tr), () => {
            if (!has) { again(); return; }
            const both = type === "all" && s.tm && s.tr;
            if (!both) { withdraw(player, ctx, move, tr); again(); return; }
            new ActionFormData().title(moveName(move)).button("TM", iconOf(move, false)).button(`TR x${s.tr}`, iconOf(move, true)).show(player).then((r) => {
                if (!r.canceled && r.selection !== undefined) withdraw(player, ctx, move, r.selection === 1);
                again();
            }).catch(() => { });
        });
    }
    if (machine) { try { player.playSound("random.click"); } catch (e) { } }
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        if (machine && !(ctx.block?.isValid && ctx.block.typeId === MACHINE)) return;
        if (machine) {
            // stillValid: within eight blocks of the machine
            const b = ctx.block.location, p = player.location, d = (p.x - b.x - 0.5) ** 2 + (p.y - b.y - 0.5) ** 2 + (p.z - b.z - 0.5) ** 2;
            if (d > 64) return;
        }
        actions[r.selection]?.();
    }).catch(() => { });
}

// --- the TM Machine block ----------------------------------------------------------------------------------------------
const lowerOf = (block) => (block?.permutation.getState("simpletms:half") === "upper" ? block.below() : block);
export function openMachine(player, block) {
    const lower = lowerOf(block);
    if (lower?.typeId !== MACHINE) return;
    openStorage(player, { kind: "machine", block: lower });
}
// getStateForPlacement: only with room above, else it is not placed (here taken back and returned, Bedrock having no
// event before a placement); setPlacedBy: the upper half, facing the same way
world.afterEvents.playerPlaceBlock.subscribe(({ block, player }) => {
    if (block.typeId !== MACHINE || block.permutation.getState("simpletms:half") === "upper") return;
    const above = block.above();
    if (above && (above.isAir || above.isLiquid)) { above.setPermutation(block.permutation.withState("simpletms:half", "upper")); return; }
    block.setType("minecraft:air");
    if (!creative(player)) give(player, new ItemStack(MACHINE, 1));
});
// playerWillDestroy and onRemove: the other half goes too, the lower one drops what the machine holds, and the machine
// itself unless it was broken in creative
world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation, player }) => {
    if (brokenBlockPermutation.type.id !== MACHINE) return;
    const upper = brokenBlockPermutation.getState("simpletms:half") === "upper";
    const other = upper ? block.below() : block.above();
    if (other?.typeId === MACHINE) other.setType("minecraft:air");
    const lower = upper ? other ?? block.below() : block, at = lower.location, dim = block.dimension;
    const key = machineKey(dim, at), centre = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
    let store = {};
    try { store = JSON.parse(world.getDynamicProperty(key) ?? "{}") ?? {}; } catch (e) { }
    for (const [move, [tms, damage, trs]] of Object.entries(store)) {
        try {
            if (tms > 0) { const s = new ItemStack(itemId(move, false), tms); if (damage) s.getComponent("minecraft:durability").damage = damage; dim.spawnItem(s, centre); }
            if (trs > 0) dim.spawnItem(new ItemStack(itemId(move, true), trs), centre);
        } catch (e) { }
    }
    try { world.setDynamicProperty(key, undefined); } catch (e) { }
    if (!creative(player)) { try { dim.spawnItem(new ItemStack(MACHINE, 1), centre); } catch (e) { } }
});
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { block, player, isFirstEvent, itemStack } = event;
    if (block?.typeId !== MACHINE || (player.isSneaking && itemStack)) return;
    event.cancel = true;
    if (!isFirstEvent) return;
    system.run(() => openMachine(player, block));
});
