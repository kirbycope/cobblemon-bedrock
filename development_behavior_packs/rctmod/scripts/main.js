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
// Radical Gyms, another add-on, asks this one for its gym trainers (trainer.spawn) and tells it where they stand
// (trainer.sites), for the Trainer Card to point at; the card asks it to look about a player (gym.scan) when it has none.
// RCT Badges asks it for a player's defeat counts (defeats) when a leader is beaten.
import { system, world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import { setChart } from "./rct_ai.js";
import { initRct, choose, next, rctSyncCap, setTrainerSites, rctDefeats, keepSpecies } from "./rct.js";
import { spawnTrainer, trainerOf, TRAINER } from "./rct_world.js";

export const api = createAddon({ id: "rctmod", name: "Radical Cobblemon Trainers", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[rctmod] content.register: ${e?.message ?? e}`)));

api.answer("battle.choose", (view) => choose(view));
api.answer("battle.next", (view) => next(view));
api.onReady(async () => {
    try { setChart((await api.request("type.chart")).chart); } catch (e) { console.warn(`[rctmod] type chart: ${e.message}`); }
    await syncSpecies();
    for (const player of world.getPlayers()) rctSyncCap(player);
});
system.run(() => initRct(api));
// the teams this world can field: again whenever an add-on registers species (MissingMons')
async function syncSpecies() {
    try { keepSpecies(new Set((await api.request("species.list")).map((s) => s.species))); } catch (e) { console.warn(`[rctmod] species.list: ${e.message}`); }
}
api.on("content.registered", ({ species }) => { if (species?.length) syncSpecies(); });

// trainer.spawn: { dimension, location, trainer (an RCT id), replace (blocks: the same trainer within it makes way first,
// as a rematch calls a gym's trainer back fresh), keep (blocks: the same trainer within it stays and none is spawned, as
// a gym's door plate leaves one already out) } -> { entity, kept }
api.answer("trainer.spawn", ({ dimension, location, trainer, replace, keep }) => {
    const dim = world.getDimension(String(dimension));
    if (keep > 0) for (const old of dim.getEntities({ type: TRAINER, location, maxDistance: Number(keep) })) if (trainerOf(old) === trainer) return { entity: old.id, kept: true };
    if (replace > 0) for (const old of dim.getEntities({ type: TRAINER, location, maxDistance: Number(replace) })) if (trainerOf(old) === trainer) old.remove();
    const npc = spawnTrainer(dim, location, String(trainer));
    if (!npc) throw Object.assign(new Error(`no trainer ${trainer}`), { code: "not_found" });
    return { entity: npc.id, kept: false };
});
// defeats: { player } -> { trainer id: how many times the player has beaten it } (TrainerPlayerData's defeat counts),
// which RCT Badges reads for a leader's first win, as the datapack's rctmod:defeat_count condition does
api.answer("defeats", ({ player }) => {
    const p = world.getPlayers().find((x) => x.id === String(player));
    if (!p) throw Object.assign(new Error(`no player ${player}`), { code: "not_found" });
    return rctDefeats(p);
});
// trainer.sites: { sites: { trainer id: [[dimension, x, y, z], ...] } }, where trainers stand that are not out yet (the
// gyms'), replacing what was told before; the card points at the nearest one of a trainer up next
let sites = {};
const scanned = new Map();   // player id -> tick of the last gym.scan asked for them
api.answer("trainer.sites", ({ sites: told }) => { sites = told && typeof told === "object" ? told : {}; return null; });
setTrainerSites((player, next) => {
    const out = [];
    for (const [tid, list] of Object.entries(sites)) if (next.has(tid)) for (const [dim, x, , z] of list ?? []) out.push({ dim, x: x + 0.5, z: z + 0.5 });
    return out;
}, (player) => {
    if (system.currentTick - (scanned.get(player.id) ?? -Infinity) < 100) return;
    scanned.set(player.id, system.currentTick);
    api.request("gym.scan", { player: player.id }, "radical_gyms").catch(() => { });
});
