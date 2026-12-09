// SimpleTMs for Cobblemon for Bedrock (MPL-2.0, Dragomordor; see SIMPLETMS_LICENSE.txt): the TMs, TRs, blanks, cases
// and the TM Machine (simpletms.js). Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack reads
// and changes Pokemon through the cobblemon-api (api/REFERENCE.md):
// - party.get, pokemon.get and species.get: the party to pick from and what each Pokemon knows; pokemon.edit teaches;
// - move.get: the moves' names, power, accuracy and PP for the tooltips (rule.item_lore) and the screens;
// - rule.item_use and item.use: one of the items used on a Pokemon comes here instead of to Cobblemon's own handling;
// - pokemon.fainted: a wild Pokemon knocked out in a player's battle may leave a TM or TR; battle.started and
//   battle.ended say who is in a battle.
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as st from "./simpletms.js";

export const api = createAddon({ id: "simpletms", name: "SimpleTMs", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[simpletms] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);

// --- what simpletms.js reads, from Cobblemon --------------------------------------------------------------------------
const moves = {};   // move id -> move.get's answer, filled when Cobblemon welcomes this pack
const kinds = new Map();   // "species|form" -> species.get's answer
async function speciesOf(species, form) {
    const key = `${species}|${form ?? ""}`;
    if (!kinds.has(key)) kinds.set(key, await api.request("species.get", { species, form: form ?? undefined }));
    return kinds.get(key);
}
// a Pokemon as simpletms.js reads it, from pokemon.get and its species' name and types
async function record(ref) {
    const p = await api.request("pokemon.get", ref), sp = await speciesOf(p.species, p.form);
    return {
        ref: p.owner && p.pid ? { owner: p.owner, pid: p.pid } : { entity: p.entity ?? ref.entity }, entity: p.entity, owner: p.owner,
        typeId: p.species, form: p.form, name: sp.name, nickname: p.nickname, level: p.level, types: sp.types ?? [], moves: p.moves ?? [], benched: p.benchedMoves ?? [],
    };
}
const inBattle = new Set();   // player ids in a battle, from battle.started and battle.ended
st.init({
    MOVES: moves,
    party: async (player) => {
        const slots = await api.request("party.get", { player: player.id });
        return (await Promise.all(slots.map((s) => record({ owner: player.id, pid: s.pid }).catch(() => null)))).filter(Boolean);
    },
    pokemon: record,
    setMoves: (e, ids) => api.request("pokemon.edit", { ...e.ref, set: { moves: ids } }),
    setBenched: (e, ids) => api.request("pokemon.edit", { ...e.ref, set: { benchedMoves: ids } }),
    inBattle: (player) => inBattle.has(player.id),
});

// --- Cobblemon's welcome: the moves, the tooltips and the items it hands over ----------------------------------------
api.onReady(async () => {
    try {
        Object.assign(moves, (await api.request("move.get", { moves: st.SORTED })).moves);
        const items = {};
        for (const move of st.SORTED) for (const tr of [false, true]) items[st.itemId(move, tr)] = st.loreOf(st.itemId(move, tr));
        for (const id of [st.BLANK_TM, st.BLANK_TR, st.CASE_TM, st.CASE_TR]) items[id] = st.loreOf(id);
        await api.request("rule.item_lore", { items });
        await api.request("rule.item_use", { items: Object.keys(items), sneaking: st.SNEAKING });
    } catch (e) { console.warn(`[simpletms] ${e?.message ?? e}`); }
});
// an item of this pack used on a Pokemon
api.answer("item.use", ({ player, entity, item }) => {
    const p = playerOf(player);
    if (!p) return {};
    record({ entity }).then((e) => { if (p.isValid) st.useOnPokemon(p, e, String(item)); }, () => { });
    return {};
});
api.on("battle.started", ({ players }) => { for (const id of players ?? []) inBattle.add(id); });
api.on("battle.ended", ({ players }) => { for (const id of players ?? []) inBattle.delete(id); });

// --- drops: SimpleTMs' onBattleFainted (a wild Pokemon knocked out in a battle of one player against the wild) and
// onEntityFainted (a wild Pokemon killed by a player outside battle) --------------------------------------------------
api.on("pokemon.fainted", ({ side, wild, entity, players }) => {
    if (side !== "foe" || !wild || players?.length !== 1 || !entity) return;
    const p = playerOf(players[0]);
    if (p) record({ entity }).then((e) => st.onWildKnockedOut(p, e, true), () => { });
});
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
    const by = damageSource?.damagingEntity;
    let id;
    try { if (by?.typeId !== "minecraft:player" || !deadEntity?.typeId?.startsWith("cobblemon:")) return; id = deadEntity.id; } catch (e) { return; }
    // Cobblemon answers for a Pokemon a while after it leaves the world; one with an owner, or no Pokemon, leaves nothing
    system.run(() => record({ entity: id }).then((e) => { if (!e.owner && by.isValid) st.onWildKnockedOut(by, e, false); }, () => { }));
});

// --- the items in the air ----------------------------------------------------------------------------------------------
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    const id = itemStack?.typeId;
    if (player?.isValid && st.isSimpleTms(id)) st.useItem(player, id);
});

// the settings: "/scriptevent <ns>:simpletms_config [setting [value] | reset [setting]]"
system.run(() => { try { st.loadSettings(); } catch (e) { console.warn(`[simpletms] settings: ${e}`); } });
system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== `${ns}:simpletms_config`) return;
    const said = st.configure(event.message);
    try { event.sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[simpletms] ${said}`);
});
