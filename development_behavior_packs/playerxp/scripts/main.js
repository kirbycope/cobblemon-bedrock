// Cobblemon: PlayerXP for Cobblemon for Bedrock (MIT, see PLAYER_XP_LICENSE.txt): the player earns vanilla experience
// alongside their Pokemon (player_xp.js works out how much, and keeps the Exp. Share's bound players). Cobblemon runs in
// another pack, or in the same one in Cobblemon EX, and this pack hears from it through the cobblemon-api
// (api/REFERENCE.md):
// - pokemon.captured says who caught a Pokemon of what level (POKEMON_CAPTURED);
// - battle.ended says who won a battle, of what kind, and the levels of the losing side's Pokemon knocked out
//   (BATTLE_VICTORY); a wild Pokemon caught in battle is a victory too, as Cobblemon posts it, so it pays both.
import { system, world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as X from "./player_xp.js";

export const api = createAddon({ id: "playerxp", name: "Cobblemon: PlayerXP", version: "2.0.0" });
const ns = api.commandNamespace;
const playerOf = (id) => world.getPlayers().find((p) => p.id === String(id));

// POKEMON_CAPTURED: the catcher, for the level of the Pokemon caught
export function captured({ player, level }) { X.handleXP(playerOf(player), level ?? 1); }
api.on("pokemon.captured", captured);

// BATTLE_VICTORY: each winner, for the levels of the losing side's Pokemon knocked out once that side is wiped, added up;
// a wild Pokemon caught counts as one of its level. A trainer's battle or another player's pays only with
// xpFromPlayerBattles.
export function battleEnded({ kind, winners, wiped, defeated, captured: caught, capturedLevel }) {
    const levels = kind === "pvp" || wiped?.includes("foe") ? defeated ?? [] : [];
    const paid = levels.length ? levels : caught && kind === "wild" ? [capturedLevel ?? 0] : [];
    if (!paid.length || !winners?.length || !X.paysVictory(kind !== "wild")) return;
    for (const id of winners) X.handleXP(playerOf(id), X.victoryLevels(paid));
}
api.on("battle.ended", battleEnded);

X.startPlayerXp();   // the Exp. Share used on another player binds them
system.run(() => { try { X.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:player_xp_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:player_xp_config`) return;
    const said = X.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[playerxp] ${said}`);
}, { namespaces: [ns] });
