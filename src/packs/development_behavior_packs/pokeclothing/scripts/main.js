// Poke Clothing's headwear for Cobblemon for Bedrock (Apache License 2.0, see POKE_CLOTHING_LICENSE.txt). The caps are items
// alone; this gives Cobblemon, in another pack or in this one in Cobblemon EX, their icons for the screens that draw a
// player's inventory (api/REFERENCE.md).
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";

export const api = createAddon({ id: "pokeclothing", name: "Poke Clothing", version: "2.0.0" });
api.onReady(() => { api.request("content.register", CONTENT).catch((e) => console.warn(`[pokeclothing] content.register: ${e?.message ?? e}`)); });
