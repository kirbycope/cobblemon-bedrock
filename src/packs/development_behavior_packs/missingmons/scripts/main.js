// MissingMons for Cobblemon for Bedrock (by RedRibbon, https://modrinth.com/mod/missingmons-cobblemon; see
// MISSINGMONS_LICENSE.txt): the 26 Pokemon Cobblemon has no model for, its own models of thirteen of Cobblemon's, and
// its cosmetics. Its entities, models, spawn rules, items and their looks are this pack's own files, which take the place
// of Cobblemon's where they share a path. Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack
// works through the cobblemon-api (api/REFERENCE.md):
// - content.register: its species, Pokedex entries, looks, spawn details, spawn weights, move effects, shoulder and bed
//   riders and Klefki's keys, into the core's tables (content.js, cut from a traced run of port.py).
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";

export const api = createAddon({ id: "missingmons", name: "MissingMons", version: "2.0.0" });

api.onReady(() => {
    api.request("content.register", CONTENT).catch((e) => console.warn(`[missingmons] content.register: ${e?.message ?? e}`));
});
