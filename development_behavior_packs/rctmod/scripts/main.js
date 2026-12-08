// Radical Cobblemon Trainers for Cobblemon for Bedrock (MCOML, see RCT_LICENSE.txt): RCT's trainers, series, level cap,
// Trainer Card and Trainer Association (rct.js, rct_world.js), with its battle AI choosing the trainers' side
// (rct_ai.js). Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack talks to it through the
// cobblemon-api (api/REFERENCE.md):
// - battle.start runs each trainer battle, naming this pack its actor, so Cobblemon asks battle.choose for the trainer's
//   move, switch or potion each turn and battle.next for the Pokemon it sends in after a faint;
// - battle.ended says who won, for the defeats, the loot and the trainer's record;
// - party.get gives the players' levels, type.chart the type chart the AI weighs moves by, species.get the names the
//   card shows;
// - the cobblemon_api.level_cap score is the cap Cobblemon holds experience at.
import { system, world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { setChart } from "./rct_ai.js";
import { initRct, choose, next, rctSyncCap } from "./rct.js";

export const api = createAddon({ id: "rctmod", name: "Radical Cobblemon Trainers", version: "2.0.0" });

api.answer("battle.choose", (view) => choose(view));
api.answer("battle.next", (view) => next(view));
api.onReady(async () => {
    try { setChart((await api.request("type.chart")).chart); } catch (e) { console.warn(`[rctmod] type chart: ${e.message}`); }
    for (const player of world.getPlayers()) rctSyncCap(player);
});
system.run(() => initRct(api));
