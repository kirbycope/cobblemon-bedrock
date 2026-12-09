// TMCraft for Cobblemon for Bedrock (GPL-3.0, KiwiFlavoredApollo; see TMCRAFT_LICENSE.txt): the move items, the Move
// Recorders and the Move Tutor and Pokemon Breeder professions (tmcraft.js). Cobblemon runs in another pack, or in this
// one in Cobblemon EX, and this pack reads and changes Pokemon through the cobblemon-api (api/REFERENCE.md):
// - party.get, pokemon.get, pokemon.moves and species.get: the party to pick from, what each Pokemon knows and may
//   relearn; pokemon.edit teaches;
// - move.get: the moves' names and data for the screens and messages; rule.item_lore: the items' tooltips;
// - rule.item_use and item.use: a move item or a recorder used on a Pokemon comes here instead of to Cobblemon;
// - battle.started and battle.ended say who is in a battle.
// The villagers' two professions are this pack's own villager_v2, which is Cobblemon's with them added, so this pack
// sits above Cobblemon's in the world's pack list.
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as tc from "./tmcraft.js";
import { TC_MOVES } from "./tmcraft_data.js";

export const api = createAddon({ id: "tmcraft", name: "TMCraft", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[tmcraft] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[tmcraft] ${what}: ${e?.message ?? e}`);
const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);

// --- a Pokemon as tmcraft.js reads it, from Cobblemon ---------------------------------------------------------------------
const moves = {};   // move id -> move.get's answer, filled when Cobblemon welcomes this pack
const names = new Map();   // species -> its name
async function speciesName(species) {
    if (!names.has(species)) names.set(species, (await api.request("species.get", { species })).name);
    return names.get(species);
}
export async function record(ref) {
    const p = await api.request("pokemon.get", ref), known = await api.request("pokemon.moves", ref);
    return {
        ref: p.owner && p.pid ? { owner: p.owner, pid: p.pid } : { entity: p.entity ?? ref.entity }, entity: p.entity, owner: p.owner,
        typeId: p.species, form: p.form, name: await speciesName(p.species), nickname: p.nickname, level: p.level,
        moves: known.moves ?? p.moves ?? [], benched: known.benched ?? p.benchedMoves ?? [], accessible: known.accessible ?? [],
    };
}
const inBattle = new Set();   // player ids in a battle, from battle.started and battle.ended
tc.init({
    MOVES: moves,
    party: async (player) => {
        const slots = await api.request("party.get", { player: player.id });
        return (await Promise.all(slots.map((s) => record({ owner: player.id, pid: s.pid }).catch(() => null)))).filter(Boolean);
    },
    setMoves: (e, ids) => api.request("pokemon.edit", { ...e.ref, set: { moves: ids } }),
    setBenched: (e, ids) => api.request("pokemon.edit", { ...e.ref, set: { benchedMoves: ids } }),
    inBattle: (player) => inBattle.has(player.id),
});
api.on("battle.started", ({ players }) => { for (const id of players ?? []) inBattle.add(id); });
api.on("battle.ended", ({ players }) => { for (const id of players ?? []) inBattle.delete(id); });

// --- Cobblemon's welcome: the moves, the tooltips and the items it hands over ----------------------------------------------
export function itemIds() {
    const ids = [];
    for (const [m] of TC_MOVES) for (const f of tc.FAMILIES) ids.push(tc.itemId(f, m));
    return ids;
}
const RECORDERS = ["tm", "egg", "tutor", "star"].map((f) => `tmcraft:${f}_move_recorder`);
api.onReady(async () => {
    try {
        Object.assign(moves, (await api.request("move.get", { moves: TC_MOVES.map(([m]) => m) })).moves);
        const lore = {};
        for (const id of [...itemIds(), "tmcraft:move_upgrade_smithing_template"]) { const lines = tc.loreOf(id); if (lines) lore[id] = lines; }
        await api.request("rule.item_lore", { items: lore });
        // sneaking passes to Cobblemon's interaction wheel, as the mod's items leave it
        await api.request("rule.item_use", { items: [...itemIds(), ...RECORDERS], sneaking: [] });
    } catch (e) { warn("welcome")(e); }
});
// a move item or a recorder used on a Pokemon
api.answer("item.use", ({ player, entity, item }) => {
    const p = playerOf(player);
    if (!p) return {};
    record({ entity }).then((e) => (p.isValid ? tc.useOnPokemon(p, e, String(item)) : undefined)).catch(warn("item.use"));
    return {};
});

// --- the items in the air and on a block ------------------------------------------------------------------------------------
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    if (player?.isValid && tc.recorderOf(itemStack?.typeId)) tc.useInAir(player, itemStack.typeId).catch(warn("recorder"));
});
// the before event: the after one fires only when the block itself did something, which grass with a plain item does not
world.beforeEvents.playerInteractWithBlock.subscribe(({ player, itemStack, isFirstEvent }) => {
    const id = itemStack?.typeId;
    if (isFirstEvent && tc.moveItem(id)) system.run(() => { if (player.isValid) tc.listParty(player, id).catch(warn("party list")); });
});

// --- the tables and the villagers who take them -------------------------------------------------------------------------------
world.afterEvents.playerPlaceBlock.subscribe(({ block }) => { if (tc.professionOf(block?.typeId)) tc.onPlaced(block); });
world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation }) => {
    if (tc.professionOf(brokenBlockPermutation?.type?.id)) tc.onBroken(block.dimension.id, block.location);
});
world.afterEvents.entityDie.subscribe(({ deadEntity: e }) => {
    try { if (e?.typeId === "minecraft:villager_v2") tc.onVillagerDied(e.id); } catch (err) { }
});
system.runInterval(() => { try { tc.tickSites(); } catch (e) { warn("job sites")(e); } }, 100);

// the settings: "/scriptevent <ns>:tmcraft_config [setting [value] | reset [setting]]"
system.run(() => { try { tc.loadSettings(); } catch (e) { warn("settings")(e); } });
system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== `${ns}:tmcraft_config`) return;
    const said = tc.configure(event.message);
    try { event.sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[tmcraft] ${said}`);
});
