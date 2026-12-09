// What Mega Showdown's modules share: the players and Pokemon the API names by id, and the items a trainer carries
// (anywhere in the inventory or the offhand, Bedrock having no accessory slots)
import { world } from "@minecraft/server";

export const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);
export function entityOf(id) {
    if (!id) return undefined;
    try { const e = world.getEntity(String(id)); return e?.isValid ? e : undefined; } catch (err) { return undefined; }
}

// every stack a player carries, with where it is: [container or equippable, slot, stack]
export function carried(player) {
    const out = [];
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) { const it = inv.getItem(i); if (it) out.push([inv, i, it]); }
        const eq = player.getComponent("minecraft:equippable"), off = eq?.getEquipment("Offhand");
        if (off) out.push([eq, "Offhand", off]);
    } catch (e) { }
    return out;
}
// whether the player carries any item of the set
export function carries(player, ids) { return !!player && carried(player).some(([, , it]) => ids.has(it.typeId)); }
export function putBack(where, slot, item) { try { if (slot === "Offhand") where.setEquipment("Offhand", item); else where.setItem(slot, item); } catch (e) { } }
// the stack in the player's hand, and where it is
export function handOf(player) {
    const inv = player.getComponent("minecraft:inventory")?.container, slot = player.selectedSlotIndex;
    return { inv, slot, stack: inv?.getItem(slot) };
}
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function particle(entity, id, up = 0) { try { if (entity?.isValid) entity.dimension.spawnParticle(id, { ...entity.location, y: entity.location.y + up }); } catch (e) { } }
export function sound(entity, id, options) { try { if (entity?.isValid) entity.dimension.playSound(id, entity.location, options); } catch (e) { } }
