// Cobblemon Pokemon Badges for Cobblemon for Bedrock (by Jamesssssssssssssss, designs by SireSolo; see BADGES_CREDITS.txt):
// the badges are items only, and who hands one out is another add-on's business (RCT Badges). This script only tells
// Cobblemon, through the cobblemon-api (api/REFERENCE.md), each badge's icon (content.js), which the screens drawing
// the player's inventory show (the campfire pot, CobbleCuisine's Mixer).
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";

export const api = createAddon({ id: "cobblemonpokemonbadges", name: "Cobblemon Pokemon Badges", version: "2.0.0" });
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblemonpokemonbadges] content.register: ${e?.message ?? e}`)));
