// Trainer's Bag for Cobblemon for Bedrock (MIT, see TRAINERS_BAG_LICENSE.txt): the bag's uses, its stacks' way back into it
// and its auto-pickup (trainers_bag.js). Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack asks
// it, through the cobblemon-api (api/REFERENCE.md), for the items' icons, names and tooltips (item.info), and CobbleDollars
// for a player's balance.
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as B from "./trainers_bag.js";

export const api = createAddon({ id: "trainersbag", name: "Trainer's Bag", version: "2.0.0" });
B.useApi(api);
api.onReady(() => { api.request("content.register", CONTENT).catch((e) => console.warn(`[trainersbag] content.register: ${e?.message ?? e}`)); });

// one press can arrive as a use of the item and as a click on the block behind it, and by the second the bag is in the hand
// again, which would then store everything: a player's next use counts half a second on
const pressed = new Map();
function press(player) {
    const now = system.currentTick;
    if (now - (pressed.get(player.id) ?? -100) < 10) return false;
    pressed.set(player.id, now);
    return true;
}
// BagItem.use: open the bag, or with Shift store everything
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    if (itemStack?.typeId !== B.BAG || !player?.isValid || !press(player)) return;
    if (!api.connected) { try { player.sendMessage("§cThe Trainer's Bag needs Cobblemon for Bedrock"); } catch (e) { } return; }
    if (player.isSneaking) B.alone(player, () => B.storeAll(player));
    else B.openBag(player);
});
// BagEvents' return gesture: Shift and use with a stack from the bag puts it back, in place of what the item does
function returned(event, player) {
    if (!player?.isSneaking || !B.isFromBag(event.itemStack)) return;
    event.cancel = true;
    if (press(player)) system.run(() => { if (player.isValid) B.learn([event.itemStack.typeId]).then(() => B.putBack(player)); });
}
world.beforeEvents.itemUse.subscribe((event) => returned(event, event.source));
world.beforeEvents.playerInteractWithBlock.subscribe((event) => returned(event, event.player));

// BagEvents.onItemPickup: an item on the ground whose pocket picks up goes into the bag, not the inventory
world.beforeEvents.entityItemPickup.subscribe((event) => B.onPickup(event));

system.runInterval(() => { for (const player of world.getPlayers()) try { B.giveBack(player); } catch (e) { console.warn(`[trainersbag] ${e?.message ?? e}`); } }, 5);
world.afterEvents.playerSpawn.subscribe(({ player }) => { try { B.refreshBags(player); } catch (e) { } });
world.afterEvents.playerLeave.subscribe(({ playerId }) => { B.forget(playerId); pressed.delete(playerId); });
