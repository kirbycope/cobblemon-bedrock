// Cobblemon Legendary Encounters for Bedrock (MIT, see LEGENDARY_ENCOUNTERS_LICENSE.txt): ultra-rare natural spawns for
// the legendary and mythical Pokemon Cobblemon never spawns. The spawn rules in this pack do the spawning; Cobblemon runs
// in another pack, or in the same one in Cobblemon EX, and this script hands it, through the cobblemon-api
// (api/REFERENCE.md, spawn.natural), each species' level range and what it keeps each spawn condition by
// (legendary_encounters_data.js, port.py's create_legendary_encounters).
import { createAddon } from "./cobblemon-api.js";
import { LEGENDARY_SPAWNS } from "./legendary_encounters_data.js";

export const api = createAddon({ id: "legendary_encounters", name: "Legendary Encounters", version: "2.0.0" });

export const hand = () => api.request("spawn.natural", { species: LEGENDARY_SPAWNS })
    .then(({ refused }) => { if (refused.length) console.warn(`[legendary_encounters] Cobblemon spawns these itself: ${refused.join(", ")}`); })
    .catch((e) => console.warn(`[legendary_encounters] spawn.natural: ${e?.message ?? e}`));
api.onReady(hand);
