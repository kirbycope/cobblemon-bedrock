// Cobblemon Pasture Loot for Bedrock (DrEmixam's Lab License, see PASTURE_LOOT_LICENSE.txt): pastured Pokemon drop the
// items a wild one of their form would, now and then (pasture_loot.js). Cobblemon runs in another pack, or in the same
// one in Cobblemon EX, and this pack talks to it through the cobblemon-api (api/REFERENCE.md): Cobblemon's
// cobblemon:pasture event and pokemon.get say which Pokemon are pastured, with their friendship, fainting and pasture,
// and pokemon.drops rolls the table.
import { DimensionTypes, system, world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as P from "./pasture_loot.js";

export const api = createAddon({ id: "pastureloot", name: "Pasture Loot", version: "2.0.0" });

world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity }) => P.track(entity), { eventTypes: [P.PASTURE_EVENT] });
world.afterEvents.entityLoad.subscribe(({ entity }) => { if (api.connected) P.followLoaded(api, entity); });
// and those already out when it connects
api.onReady(() => {
    for (const { typeId: id } of DimensionTypes.getAll()) {
        try { for (const e of world.getDimension(id).getEntities({ families: ["pokemon", "owned"] })) P.followLoaded(api, e); } catch (e) { }
    }
});
system.runInterval(() => P.tick(api), 20);

system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
    if (id !== "pastureloot:roll" || !sourceEntity) return;
    P.rollNear(api, sourceEntity).then((n) => { try { sourceEntity.sendMessage?.(`Pasture Loot: rolled ${n} pastured Pokemon`); } catch (e) { } });
}, { namespaces: ["pastureloot"] });
