// Cobbleloots for Cobblemon for Bedrock (MIT, see COBBLELOOTS_LICENSE.txt): Loot Balls, where they turn up, opening
// them, the creative editing and /cobbleloots (cobbleloots.js has all of it). Cobblemon runs in another pack, or in the
// same one in Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - fishing.reeled: a Poke Rod's catch may bring a Loot Ball up with it;
// - rule.item_lore: the tooltips of the Loot Ball items and the valuables;
// - display.icon: which of the Display Case holder's icons the item rising out of an opened ball is, the holder tagged
//   cobblemon:display_kept and scaled by its cobblemon:small event.
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as cl from "./cobbleloots.js";
import { CL_CREATIVE, CL_VALUABLES } from "./cobbleloots_data.js";

export const api = createAddon({ id: "cobbleloots", name: "Cobbleloots", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobbleloots] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobbleloots] ${what}: ${e?.message ?? e}`);
const playerById = (id) => (id ? world.getPlayers().find((p) => p.id === id) : undefined);

// the items' tooltips: every valuable, the Loot Ball, and each creative ball
export function itemLore() {
    const items = {};
    for (const id of [...Object.keys(CL_VALUABLES), cl.BALL_ITEM, ...Object.keys(CL_CREATIVE)]) {
        const lines = cl.loreOf(id);
        if (lines) items[id] = lines;
    }
    return items;
}
api.onReady(() => {
    api.request("rule.item_lore", { items: itemLore() }).catch(warn("rule.item_lore"));
});
cl.useIcons((item) => api.request("display.icon", { item }));

// CobblelootsFishingEvents.onFishingSuccess: a rod reeled in with a bite
api.on("fishing.reeled", ({ player, rod, luck, dimension, at }) => {
    const p = playerById(player);
    if (!p || !at) return;
    try { cl.onFishingSuccess(p, world.getDimension(dimension ?? p.dimension.id), at, rod, luck ?? 0); } catch (e) { warn("fishing")(e); }
});

// --- the command, the marker block and the settings -------------------------------------------------------------------
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry, blockComponentRegistry }) => {
    try { cl.registerCommands(customCommandRegistry, CustomCommandParamType, CommandPermissionLevel.GameDirectors, ok, bad, ns); } catch (e) { warn("commands")(e); }
    try { cl.registerComponents(blockComponentRegistry); } catch (e) { warn("spot")(e); }
});
// "/scriptevent <namespace>:cobbleloots_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:cobbleloots_config`) return;
    const said = cl.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobbleloots] ${said}`);
}, { namespaces: [ns] });

cl.start();
