// CobbleHats & More for Cobblemon for Bedrock (MIT, see COBBLEHATS_LICENSE.txt): the mystery bags, the bag on a Poke Rod's
// line and the milestones (cobble_hats.js). Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack hears
// of a rod's catch from it through the cobblemon-api (api/REFERENCE.md); without Cobblemon the hats and bags work alone.
import { world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as H from "./cobble_hats.js";

export const api = createAddon({ id: "cobblehats", name: "CobbleHats & More", version: "2.0.0" });
api.onReady(() => { api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblehats] content.register: ${e?.message ?? e}`)); });

world.afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => H.opened(source, itemStack?.typeId));
// a vanilla rod's catch rolls its bag from the fishing table (loot_tables/slots/cobblehats); a Poke Rod's item is not from it
api.on("fishing.reeled", ({ player, caught }) => { if (!caught) H.fished(world.getPlayers().find((p) => p.id === String(player))); });
world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack }) => H.found(player, itemStack?.typeId));
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn) H.lookOver(player); });
