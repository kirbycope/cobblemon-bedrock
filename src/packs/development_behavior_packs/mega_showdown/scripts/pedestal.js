// Mega Showdown's Pedestal (PedestalBlock.useItemOn): one item set on top, which an empty hand takes back off; with an
// item there, or none and nothing in hand, a click does nothing. PedestalBlockEntityRenderer draws it half size 1.15
// blocks up, turned to the pedestal's facing, so it lives in Cobblemon's display case holder entity that high (0.9 for
// the bottom of its half-block icon), tagged cobblemon:display_kept so Cobblemon's own sweep leaves it to this one. A
// pedestal a structure placed with an item (the observatory's Blank Z) has it as its mega_showdown:stock state, which
// its first tick, or random tick, or click sets on top.
import { DimensionTypes, world, ItemStack } from "@minecraft/server";
import { PEDESTAL_STOCK } from "./zmove_data.js";

// the core's display.icon: which of the holder's icons an item is (set by main.js once the add-on is connected)
let iconOf = async () => ({ index: 0, block: 0 });
export function useIcons(lookup) { iconOf = lookup; }

const PEDESTAL = "mega_showdown:pedestal", PEDESTAL_Y = 0.9, HOLDER = "cobblemon:display_case_item", KEPT = "cobblemon:display_kept";
const PLACED_YAW = { north: 0, east: 90, south: 180, west: -90 };
function holderOf(block) {
    const at = { x: block.location.x + 0.5, y: block.location.y + PEDESTAL_Y, z: block.location.z + 0.5 };
    try { return block.dimension.getEntities({ type: HOLDER, location: at, maxDistance: 0.3 })[0]; } catch (e) { return undefined; }
}
function setItem(block, item) {
    let dir = "north";
    try { dir = block.permutation.getState("minecraft:cardinal_direction"); } catch (e) { }
    const holder = block.dimension.spawnEntity(HOLDER, { x: block.location.x + 0.5, y: block.location.y + PEDESTAL_Y, z: block.location.z + 0.5 });
    holder.addTag(KEPT);
    const one = item.clone(); one.amount = 1;
    holder.getComponent("minecraft:inventory")?.container?.setItem(0, one);
    iconOf(item.typeId).then(({ index, block: cube }) => {
        try { if (holder.isValid) { holder.setProperty("cobblemon:display_block", cube); holder.setProperty("cobblemon:display_index", cube ? 0 : index); } } catch (e) { }
    }).catch(() => { });
    holder.setRotation({ x: 0, y: PLACED_YAW[dir] ?? 0 });
}
function stock(block) {
    let n = 0;
    try { n = block.permutation.getState("mega_showdown:stock"); } catch (e) { return; }
    if (!n) return;
    block.setPermutation(block.permutation.withState("mega_showdown:stock", 0));
    if (!holderOf(block) && PEDESTAL_STOCK[n - 1]) try { setItem(block, new ItemStack(PEDESTAL_STOCK[n - 1], 1)); } catch (e) { }
}
function use(block, player) {
    stock(block);
    const inv = player.getComponent("minecraft:inventory")?.container, slot = player.selectedSlotIndex;
    const hand = inv?.getItem(slot), holder = holderOf(block), kept = holder?.getComponent("minecraft:inventory")?.container?.getItem(0);
    if (!hand && kept) {
        inv.setItem(slot, kept); holder.remove();
        try { block.dimension.playSound("random.pop", block.location, { pitch: 1 }); } catch (e) { }
    } else if (hand && !kept) {
        setItem(block, hand);
        if (hand.amount > 1) { hand.amount--; inv.setItem(slot, hand); } else inv.setItem(slot, undefined);
        try { block.dimension.playSound("random.pop", block.location, { pitch: 2 }); } catch (e) { }
    }
}
export function registerPedestal(registry) {
    registry.registerCustomComponent(PEDESTAL, {
        onPlayerInteract({ block, player }) { if (player) use(block, player); },
        onTick({ block }) { stock(block); },
        onRandomTick({ block }) { stock(block); },
        // PedestalBlockEntity.drops: a stocked pedestal broken before its item was set drops it (a set one's holder drops
        // its own when the block is gone, below)
        onBreak({ block, brokenBlockPermutation }) {
            let n = 0;
            try { n = brokenBlockPermutation.getState("mega_showdown:stock"); } catch (e) { }
            if (n && PEDESTAL_STOCK[n - 1]) try { block.dimension.spawnItem(new ItemStack(PEDESTAL_STOCK[n - 1], 1), { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 }); } catch (e) { }
        },
    });
}
// a pedestal that is gone (broken, blown up, replaced) drops the item it held where it stood
export function sweepPedestals() {
    for (const { typeId: dim } of DimensionTypes.getAll()) {
        let holders = [];
        try { holders = world.getDimension(dim).getEntities({ type: HOLDER, tags: [KEPT] }); } catch (e) { continue; }
        for (const holder of holders) {
            if (holder.hasTag("cobblemon:display_own")) continue;   // another add-on's own (Legendary Monuments' pedestals)
            let block;
            try { block = holder.dimension.getBlock(holder.location); } catch (e) { continue; }
            if (!block || block.typeId === PEDESTAL) continue;
            try { block = holder.dimension.getBlock({ ...holder.location, y: holder.location.y - PEDESTAL_Y }); } catch (e) { continue; }
            if (block?.typeId === PEDESTAL) continue;
            const kept = holder.getComponent("minecraft:inventory")?.container?.getItem(0);
            if (kept) try { holder.dimension.spawnItem(kept, holder.location); } catch (e) { }
            holder.remove();
        }
    }
}
