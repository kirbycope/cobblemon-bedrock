// RCT Badges for Cobblemon for Bedrock (LGPL-3.0-or-later, see RCT_BADGES_LICENSE.txt): a gym leader of Radical Cobblemon
// Trainers gives their badge from Cobblemon Pokemon Badges on the player's first win, as hd42's datapack does with each
// leader's loot table (an rctmod:defeat_count == 1 condition on the badge). Kanto's, Sinnoh's and Borrius's leaders, 24
// in all (rct_badges_data.js, from the datapack); a Borrius badge is one of the badge mod's items under another name.
// Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack talks to it through the
// cobblemon-api (api/REFERENCE.md):
// - battle.ended says a trainer battle was won, and which RCT trainer it was (trainer.actor is rctmod, trainer.data.id);
// - the RCT add-on answers how many times the player has beaten each trainer ("defeats"), the win just counted.
// The badge goes into the inventory and is kept on death, since it is handed out once and cannot be crafted.
import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { RCT_BADGES } from "./rct_badges_data.js";
import { tr, keyed, join } from "./text.js";

export const api = createAddon({ id: "rct_badges", name: "RCT Badges", version: "2.0.0" });

const playerOf = (id) => world.getPlayers().find((p) => p.id === String(id));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const COMPARE = { "==": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };

// the badge's name: the one the datapack gives it (Borrius's), else the item's own, read from its id
export function badgeName(badge) {
    return badge.name ?? badge.item.slice(badge.item.indexOf(":") + 1).split("_").map(cap).join(" ");
}

// whether the defeat count meets the badge's condition (rctmod:defeat_count: comparator and count)
export function earns(badge, defeats) {
    return !!badge && (COMPARE[badge.comparator] ?? COMPARE["=="])(defeats ?? 0, badge.count);
}

export function giveBadge(player, badge) {
    const stack = new ItemStack(badge.item, 1);
    if (badge.name) stack.nameTag = badge.name;
    stack.keepOnDeath = true;
    const left = player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(stack);
    if (left) player.dimension.spawnItem(left, player.location);
    player.sendMessage(join("§6", tr("cbm.badge.received", "%1$s received the %2$s!", player.name, badge.name ? badgeName(badge) : keyed(`item.${badge.item}.name`, badgeName(badge)))));
}

// a won RCT battle: the RCT add-on has counted the win when its battle.ended handler ran, which is before this one's
// request reaches it across packs; in one pack (Cobblemon EX) the next tick makes sure of the same
export async function battleEnded({ winners, trainer }) {
    const id = trainer?.data?.id, badge = RCT_BADGES[id];
    if (trainer?.actor !== "rctmod" || !badge) return;
    await new Promise((resolve) => system.run(resolve));
    for (const winner of winners ?? []) {
        const player = playerOf(winner);
        if (!player) continue;
        const defeats = await api.request("defeats", { player: player.id }, "rctmod");
        if (earns(badge, defeats?.[id])) giveBadge(player, badge);
    }
}
api.on("battle.ended", battleEnded);
