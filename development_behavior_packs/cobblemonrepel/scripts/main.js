// Cobblemon Repel for Cobblemon for Bedrock (Apache-2.0, see REPEL_LICENSE.txt). The blocks, their game rules and the
// check in the air are this pack's own (repel.js). Cobblemon runs in another pack, or in the same one in Cobblemon EX,
// and is told through the cobblemon-api where the Repels stand (rule.spawn_exclusion, whose spawns it then cancels
// itself) and what the three items' tooltips say (rule.item_lore). Both are sent again whenever they change: a Repel
// placed or broken, a game rule set, or one found gone by the sweep every five seconds.
import { system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as repel from "./repel.js";

export const api = createAddon({ id: "cobblemonrepel", name: "Cobblemon Repel", version: "2.0.0" });

// the rules as Cobblemon last heard them, so an unchanged state is not sent again
let told = "";
export function tell() {
    if (!api.connected) return;
    const zones = repel.zones(), items = Object.fromEntries(Object.keys(repel.LEVELS).map((id) => [id, repel.loreOf(id)]));
    const state = JSON.stringify([zones, items]);
    if (state === told) return;
    told = state;
    api.request("rule.spawn_exclusion", { zones }).catch((e) => { told = ""; console.warn(`[cobblemonrepel] zones: ${e.message}`); });
    api.request("rule.item_lore", { items }).catch((e) => { told = ""; console.warn(`[cobblemonrepel] tooltips: ${e.message}`); });
}
api.onReady(() => { told = ""; tell(); });

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ blockComponentRegistry, customCommandRegistry }) => {
    // the game rules' commands, /cobblemonrepel:repelrange and the two multipliers (/cobblemon:repelrange inside
    // Cobblemon EX, whose commands must all share the core's namespace)
    const later = (fn) => system.run(() => { try { fn(); tell(); } catch (e) { console.warn(`[cobblemonrepel] command: ${e}`); } });
    const add = (name, description, mandatory, optional, run) => customCommandRegistry.registerCommand({ name: `${api.commandNamespace}:${name}`,
        description, permissionLevel: CommandPermissionLevel.GameDirectors, mandatoryParameters: mandatory, optionalParameters: optional }, run);
    try { repel.registerRepelCommands(add, ok, bad, later, CustomCommandParamType); } catch (e) { console.warn(`[cobblemonrepel] commands: ${e}`); }
    try { repel.registerRepelComponent(blockComponentRegistry, () => system.run(tell)); } catch (e) { console.warn(`[cobblemonrepel] block: ${e}`); }
});
repel.initRepel();
system.runInterval(() => { repel.sweep(); tell(); }, 100);
