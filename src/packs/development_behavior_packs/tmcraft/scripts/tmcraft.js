/*
 * TMCraft: a modified version of TMCraft 1.4.19+1.8.4 by KiwiFlavoredApollo (https://github.com/KiwiFlavoredApollo/tm-craft),
 * ported from Java to Bedrock's scripting API. It is not the official mod.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
 * License as published by the Free Software Foundation, version 3. This program is distributed in the hope that it will
 * be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR
 * PURPOSE. See the GNU General Public License for more details; its text is in TMCRAFT_LICENSE.txt, with the notice for
 * the mod's assets (CC BY-NC-SA 4.0).
 *
 * - A move item (tmcraft:<tm|egg|tutor|legacy|star>_<move>, MoveTeachingItem) used on one of your own Pokemon teaches
 *   its move: not to one that knows it or has it among its accessible moves (Pokemon.allAccessibleMoves: its level-up
 *   moves to its level, the moves it can relearn, its evolution moves), and only to one whose form learns it that way:
 *   a TM's by level-up or TM, an Egg's by level-up or breeding, a Tutor's by level-up or tutor, a Legacy's as a legacy
 *   move, a Star's always. It goes into the moveset with room there, else among the moves to relearn, and is used up
 *   unless the consumeMoveItemOnUse setting is off or the player is in creative.
 * - The same item used on a block lists the party, each slot LEARNED, ABLE, UNABLE or EMPTY for its move.
 * - A Move Recorder (MoveRecordingItem) used in the air picks a party Pokemon and one of its moves, or on your own
 *   Pokemon one of its moves, and becomes the TM, Egg, Tutor or Star item of that move.
 * - The Move Tutor and Pokemon Breeder (MoveTutorVillager, PokemonBreederVillager): an unemployed villager takes the
 *   profession of a Move Tutor Table or Pokemon Breeder Table no other villager holds, within 48 blocks (its job site's
 *   POI, acquirable_job_site), and trades its Tutor or Egg Moves (the trade tables port.py writes).
 *
 * A Pokemon here is a record main.js makes from the cobblemon-api (pokemon.get and pokemon.moves): typeId, form, name,
 * nickname, level, owner, moves, benched and accessible (Pokemon.allAccessibleMoves), with the ref that names it.
 * TMCraft's game rule consumeMoveItemOnUse is this pack's setting: "/scriptevent tmcraft:tmcraft_config" lists it,
 * "consumeMoveItemOnUse false" sets it, "reset" puts it back.
 */
import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { TC_MOVES, TC_SPECIES, TC_TABLES, TC_PROFESSIONS } from "./tmcraft_data.js";
import { keyed, join } from "./text.js";

let api = {};
export function init(deps) { api = deps; }
const config = makeSettings("TMCraft", "tmcraft:config", { consumeMoveItemOnUse: true });
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// --- the items -------------------------------------------------------------------------------------------------------
export const FAMILIES = ["tm", "egg", "tutor", "legacy", "star"];
const INDEX = new Map(TC_MOVES.map((m, n) => [m[0], n]));
const RECORDERS = { "tmcraft:tm_move_recorder": "tm", "tmcraft:egg_move_recorder": "egg", "tmcraft:tutor_move_recorder": "tutor", "tmcraft:star_move_recorder": "star" };
const TEMPLATE = "tmcraft:move_upgrade_smithing_template";
// "tmcraft:egg_absorb" -> { family: "egg", move: "absorb" }
export function moveItem(id) {
    const m = /^tmcraft:(tm|egg|tutor|legacy|star)_([a-z0-9]+)$/.exec(id ?? "");
    return m && INDEX.has(m[2]) ? { family: m[1], move: m[2] } : undefined;
}
export const recorderOf = (id) => RECORDERS[id];
export const isTmcraft = (id) => !!id?.startsWith("tmcraft:");
export const itemId = (family, move) => `tmcraft:${family}_${move}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function moveName(move) { return api.MOVES?.[move]?.name ?? cap(move); }

// the tooltip (MoveTeachingItem.appendTooltip): the type in its colour (ElementalType.hue, the nearest of Bedrock's
// text colours), the category (TextColorMap: Physical red, Special blue, Status gray) and, for a damaging move, its
// power in yellow; the template's lines as SmithingTemplateItem draws them
const TYPE_COLOUR = { normal: "h", fire: "v", water: "9", grass: "a", electric: "g", ice: "b", fighting: "c", poison: "d", ground: "p", flying: "i",
    psychic: "c", bug: "g", rock: "7", ghost: "u", dragon: "9", dark: "s", steel: "i", fairy: "d" };
const CATEGORY_COLOUR = { physical: "c", special: "9", status: "7" };
export function loreOf(id) {
    if (id === TEMPLATE) return ["Move Upgrade", "", "Applies to:", " §9Move Storages", "Ingredients:", " §9Ingots, Gems"];
    const it = moveItem(id);
    if (!it) return undefined;
    const [, type, category, power] = TC_MOVES[INDEX.get(it.move)];
    const lines = [`§${TYPE_COLOUR[type] ?? "f"}${cap(type)}`, `§${CATEGORY_COLOUR[category] ?? "7"}${cap(category)}`];
    if (category !== "status") lines.push(`§e${power}`);
    return lines;
}

// --- learning ----------------------------------------------------------------------------------------------------------
// the Pokemon's own form's learnset (pokemon.form.moves), from tmcraft_data.js: its look's form aspect names the form
function learnsetOf(e) {
    const entry = TC_SPECIES[e.typeId];
    return entry?.f?.[(e.form && entry.v?.[e.form]) || 0] ?? {};
}
// isPokemonAbleToLearnMove of each family's item
export function familyAllows(family, ls, n) {
    const has = (k) => !!ls?.[k]?.includes(n);
    if (family === "star") return true;
    if (family === "legacy") return has("g");
    return has("l") || has({ tm: "t", egg: "e", tutor: "u" }[family]);
}
// isPokemonAlreadyLearnedMove: in its moveset, or among its accessible moves
function alreadyLearned(e, move) {
    return (e.moves ?? []).includes(move) || (e.accessible ?? []).includes(move);
}
export function status(e, family, move) {
    if (!e) return "empty";
    if (alreadyLearned(e, move)) return "learned";
    return familyAllows(family, learnsetOf(e), INDEX.get(move)) ? "able" : "unable";
}
const STATUS_TEXT = { empty: "§7EMPTY", learned: "§eLEARNED", able: "§aABLE", unable: "§cUNABLE" };
const creative = (player) => { try { return player.getGameMode() === "Creative"; } catch (e) { return false; } };
const sound = (player, id) => { try { player.playSound(id); } catch (e) { } };
const say = (player, text) => { try { player.sendMessage(text); } catch (e) { } };
function heldItem(player) {
    try { return player.getComponent(EntityComponentTypes.Inventory)?.container?.getItem(player.selectedSlotIndex); } catch (e) { return undefined; }
}
function setHeld(player, item) {
    try { player.getComponent(EntityComponentTypes.Inventory)?.container?.setItem(player.selectedSlotIndex, item); } catch (e) { }
}
function useOne(player) {
    const held = heldItem(player);
    if (!held) return;
    if (held.amount > 1) { held.amount--; setHeld(player, held); } else setHeld(player, undefined);
}
const nameOf = (e) => e.nickname || e.name || "Pokemon";

// useOnBlock: the item's name, then each party slot and what this item's move is to it
export async function listParty(player, id) {
    const it = moveItem(id);
    if (!it) return false;
    say(player, { rawtext: [{ text: "§e" }, { translate: `item.${id}.name` }] });
    const members = await api.party(player);
    for (let i = 0; i < 6; i++) {
        const e = members[i], s = status(e, it.family, it.move);
        say(player, `[${i + 1}] ${e ? `${nameOf(e)}, ` : ""}${STATUS_TEXT[s]}`);
    }
    return true;
}
// useOnEntity: the move taught to one's own Pokemon, or the shield's block sound and why not
export async function teach(player, e, id) {
    const it = moveItem(id);
    if (!it || !e) return false;
    const block = () => sound(player, "item.shield.block");
    if (!api.MOVES?.[it.move]) { block(); return false; }   // isMoveExist
    if (e.owner !== player.id) { block(); return false; }
    const shown = moveName(it.move), name = nameOf(e);
    if (alreadyLearned(e, it.move)) { say(player, `§c${name} has already learned ${shown}`); block(); return false; }
    if (!familyAllows(it.family, learnsetOf(e), INDEX.get(it.move))) { say(player, `§c${name} cannot learn ${shown}`); block(); return false; }
    const moves = e.moves ?? [];
    if (moves.length < 4) await api.setMoves(e, [...moves, it.move]);
    else await api.setBenched(e, [...(e.benched ?? []), it.move]);
    if (SETTINGS.consumeMoveItemOnUse && !creative(player)) useOne(player);
    say(player, `${name} successfully learned ${shown}`);
    sound(player, "cobblemon.pc.click");
    return true;
}

// --- the Move Recorders (PokemonAndMoveSelectingItem) --------------------------------------------------------------------
function label(e) { return `${nameOf(e)} Lv ${e.level ?? 1}`; }
function moveSelect(player, title, e, pick) {
    const moves = e.moves ?? [];
    if (!moves.length) return;
    const form = new ActionFormData().title(title).body(join("§7", keyed("cbm.tms.choose_move", "Choose a move.")));
    for (const m of moves) {
        const data = api.MOVES?.[m];
        form.button(`${moveName(m)}\n${cap(data?.type ?? "normal")}, ${data?.category ?? "Status"}${data?.pp ? `, ${data.pp} PP` : ""}`);
    }
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        pick(moves[r.selection]);
    }).catch(() => { });
}
// applyToPokemon: the move's item of the recorder's family to the player, the recorder spent unless in creative
export function record(player, id, move) {
    const family = recorderOf(id);
    if (!family || heldItem(player)?.typeId !== id) return false;
    if (INDEX.has(move)) {
        const left = player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(new ItemStack(itemId(family, move), 1));
        if (left) player.dimension.spawnItem(left, player.location);
    }
    if (!creative(player)) useOne(player);
    say(player, `Successfully recorded ${moveName(move)}`);
    sound(player, "cobblemon.pc.click");
    return true;
}
const TITLES = { tm: "TM Move Recorder", egg: "Egg Move Recorder", tutor: "Tutor Move Recorder", star: "Star Move Recorder" };
// interactGeneral: the party (any of them may be chosen, canUseOnPokemon), then the move; nothing in battle
export async function useInAir(player, id) {
    const family = recorderOf(id);
    if (!family || api.inBattle(player)) return;
    const members = await api.party(player);
    if (!members.length) return;
    const form = new ActionFormData().title(TITLES[family]).body(join("§7", keyed("cbm.tms.choose_pokemon", "Choose a Pokemon.")));
    members.forEach((e) => form.button(label(e)));
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        const e = members[r.selection];
        moveSelect(player, TITLES[family], e, (m) => record(player, id, m));
    }).catch(() => { });
}
// an item used on a Pokemon entity: a move item teaches, a recorder opens the Pokemon's moves (interactWithSpecific).
// Returns whether the use was this mod's
export async function useOnPokemon(player, e, id) {
    if (moveItem(id)) { if (!api.inBattle(player)) await teach(player, e, id); return true; }
    const family = recorderOf(id);
    if (!family) return false;
    if (api.inBattle(player) || e?.owner !== player.id) return true;
    moveSelect(player, TITLES[family], e, (m) => record(player, id, m));
    return true;
}

// --- the professions (MoveTutorVillager, PokemonBreederVillager) ---------------------------------------------------------
// the tables placed, as "dimension|x|y|z" keys, each with the id of the villager holding it; a villager keeps its
// table's key in its own property
const SITES = "tmcraft:job_sites", HOLDS = "tmcraft:job_site", RANGE = 48;
function sites() { try { return JSON.parse(world.getDynamicProperty(SITES) ?? "{}"); } catch (e) { return {}; } }
function saveSites(s) { try { world.setDynamicProperty(SITES, JSON.stringify(s)); } catch (e) { } }
const siteKey = (dim, at) => `${dim}|${at.x}|${at.y}|${at.z}`;
export const professionOf = (blockId) => Object.keys(TC_TABLES).find((p) => TC_TABLES[p] === blockId);
export function onPlaced(block) {
    const profession = professionOf(block?.typeId);
    if (!profession) return;
    const s = sites();
    s[siteKey(block.dimension.id, block.location)] = { p: profession, by: null };
    saveSites(s);
}
export function onBroken(dimId, at) {
    const s = sites(), key = siteKey(dimId, at);
    if (!s[key]) return;
    delete s[key]; saveSites(s);
}
// AcquirePoi for the job site: each table held by no living villager goes to the nearest unemployed adult villager
// within range (variant 0, not a nitwit, not a baby), who takes its profession at once
function unemployed(v) {
    try {
        if (v.getComponent("minecraft:is_baby")) return false;
        if ((v.getComponent("minecraft:variant")?.value ?? -1) !== 0) return false;
        return !v.getDynamicProperty(HOLDS);
    } catch (e) { return false; }
}
export function tickSites() {
    const s = sites();
    let changed = false;
    for (const [key, site] of Object.entries(s)) {
        const [dimId, x, y, z] = key.split("|"), at = { x: +x, y: +y, z: +z };
        let dim;
        try { dim = world.getDimension(dimId); } catch (e) { continue; }
        let block;
        try { block = dim.getBlock(at); } catch (e) { continue; }
        if (!block) continue;   // not loaded
        if (block.typeId !== TC_TABLES[site.p]) { delete s[key]; changed = true; continue; }
        if (site.by) {
            let holder;
            try { holder = world.getEntity(site.by); } catch (e) { }
            if (holder?.isValid) {
                // still its profession's villager (another job site taken since, or a cure, frees the table)
                let variant;
                try { variant = holder.getComponent("minecraft:variant")?.value; } catch (e) { }
                if (variant === TC_PROFESSIONS[site.p]) { if (site.gone !== undefined) { delete site.gone; changed = true; } continue; }
                try { holder.setDynamicProperty(HOLDS, undefined); } catch (e) { }
            } else {
                // a holder out of sight keeps its table a while (unloaded); gone five minutes, it is taken to be dead
                if (site.gone === undefined) { site.gone = system.currentTick; changed = true; continue; }
                if (system.currentTick - site.gone < 6000) continue;
            }
            site.by = null; delete site.gone; changed = true;
        }
        let best, bestDistance = Infinity;
        try {
            for (const v of dim.getEntities({ type: "minecraft:villager_v2", location: { x: at.x + 0.5, y: at.y, z: at.z + 0.5 }, maxDistance: RANGE })) {
                if (!unemployed(v)) continue;
                const d = (v.location.x - at.x) ** 2 + (v.location.y - at.y) ** 2 + (v.location.z - at.z) ** 2;
                if (d < bestDistance) { best = v; bestDistance = d; }
            }
        } catch (e) { continue; }
        if (!best) continue;
        try {
            best.triggerEvent(`tmcraft:become_${site.p}`);
            best.setDynamicProperty(HOLDS, key);
            dim.spawnParticle("minecraft:villager_happy", { x: best.location.x, y: best.location.y + 2, z: best.location.z });
            site.by = best.id; delete site.gone; changed = true;
        } catch (e) { }
    }
    if (changed) saveSites(s);
}
// a villager that dies lets its table go at once (its POI released)
export function onVillagerDied(id) {
    const s = sites();
    let changed = false;
    for (const site of Object.values(s)) if (site.by === id) { site.by = null; delete site.gone; changed = true; }
    if (changed) saveSites(s);
}
export { TC_PROFESSIONS };
