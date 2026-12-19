// Catch Rate Display for Cobblemon for Bedrock (MIT, see CATCH_RATE_DISPLAY_LICENSE.txt): holding a Poke Ball shows the
// chance it catches the Pokemon in a wild battle or the one looked at (catch_rate_display.js draws the panel and the
// comparison). Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack asks it through the
// cobblemon-api (api/REFERENCE.md):
// - catch.chance gives the odds a ball has on the player's wild battle foe or on a Pokemon, as Cobblemon's capture roll
//   works them out, with what the panel shows beside them (an item that is no ball, or a Pokemon the player could not
//   throw at, gets none);
// - the panel is Cobblemon's HUD, which shows a title starting cbm:catch (api/REFERENCE.md, HUD titles).
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as C from "./catch_rate_display.js";
import { keyed } from "./text.js";

export const api = createAddon({ id: "catchrate_display", name: "Catch Rate Display", version: "2.0.0" });
const ns = api.commandNamespace;
const NOT_BALLS = new Set();   // items catch.chance said are no ball, not asked about again

// the ball the player holds, or none: a Cobblemon item not yet known to be something else
export function heldItem(player) {
    try {
        const id = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
        return id && id.startsWith("cobblemon:") && !NOT_BALLS.has(id) ? id : undefined;
    } catch (e) { return undefined; }
}
async function chance(player, ball, entity) {
    const answer = await api.request("catch.chance", entity === undefined ? { player: player.id, ball } : { player: player.id, ball, entity });
    if (answer?.ball === false) NOT_BALLS.add(ball);
    return answer;
}
// the odds on the Pokemon the panel is for: in a wild battle its foe; outside one, the nearest wild Pokemon looked at that
// a throw could catch (showOutOfCombat); none in another battle. { battle, odds }
export async function target(player, ball) {
    const first = await chance(player, ball);
    if (first?.ball === false) return { odds: undefined };
    if (first?.battle) return { battle: true, odds: first.name ? first : undefined };
    if (!C.SETTINGS.showOutOfCombat) return { odds: undefined };
    let eye, look, near = [];
    try {
        eye = player.getHeadLocation(); look = player.getViewDirection();
        near = player.dimension.getEntities({ location: eye, maxDistance: C.LOOK_DISTANCE + 2, families: ["pokemon"], excludeFamilies: ["owned"] });
    } catch (e) { return { odds: undefined }; }
    for (const e of C.lookCandidates(eye, look, near).slice(0, 3)) {
        const odds = await chance(player, ball, e.id);
        if (odds?.name) return { battle: false, odds };
    }
    return { odds: undefined };
}
// the panel's lines for a player now, or none: a Poke Ball held, the HUD on, a Pokemon to catch
export async function panel(player) {
    const ball = heldItem(player);
    if (!ball || !C.hudOn(player.getDynamicProperty(C.HUD_PROPERTY))) return undefined;
    const { odds } = await target(player, ball);
    if (!odds) return undefined;
    if (!odds.encountered && C.SETTINGS.hideUnencounteredInfo) return C.panelLines({ encountered: false, wild: !odds.battle });
    return C.panelLines(C.panelData({ ...odds, ballId: ball }));
}
// the G key's comparison: every ball the mod compares on this Pokemon, best first
export async function comparison(player) {
    const { odds } = await target(player, "cobblemon:poke_ball");
    if (!odds) return ["§7Look at a wild Pokemon, or be in a wild battle, to compare balls."];
    if (!odds.encountered && C.SETTINGS.hideUnencounteredInfo) return ["§6Not yet encountered"];
    const list = [];
    for (const ball of C.COMPARABLE_BALLS) {
        const a = await chance(player, ball, odds.battle ? undefined : odds.entity).catch(() => undefined);
        if (a?.name) list.push(C.panelData({ ...a, ballId: ball }));
    }
    return C.comparisonLines(list, { wild: !odds.battle, turn: odds.turn ?? 0 });
}

// the panel goes to Cobblemon's HUD as a title when it changes (the HUD keeps the last one up until another hides it),
// and again every two seconds while it shows, since one sent while the client is still loading its HUD (just after
// joining) is lost; the HUD ignores a title the same as the one it holds
const sent = new Map(), busy = new Set();   // player id: { title, at } last sent; players with an update in flight
function show(player, lines) {
    const now = system.currentTick, title = C.hudTitle(lines), was = sent.get(player.id);
    if (!lines && (!was || was.title === title)) return;
    if (was?.title === title && now - was.at < 40) return;
    sent.set(player.id, { title, at: now });
    try { player.onScreenDisplay.setTitle(title, { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 }); } catch (e) { }
}
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        if (busy.has(player.id)) continue;
        if (!api.connected || !heldItem(player)) { show(player, undefined); continue; }
        busy.add(player.id);
        panel(player).catch(() => undefined).then((lines) => { busy.delete(player.id); if (player.isValid) show(player, lines); });
    }
}, 5);
world.afterEvents.playerLeave.subscribe(({ playerId }) => { sent.delete(playerId); busy.delete(playerId); });

// the K key's toggle, the G key's comparison and the mod's /catchrate info, for any player
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    try {
        registry.registerEnum(`${ns}:catchrateaction`, ["toggle", "compare", "info"]);
        registry.registerCommand({ name: `${ns}:catchrate`, description: "Catch Rate Display: toggle the catch rate HUD, compare every ball on the Pokemon you look at, or info",
            permissionLevel: CommandPermissionLevel.Any, mandatoryParameters: [{ type: CustomCommandParamType.Enum, name: `${ns}:catchrateaction` }] },
        (origin, action) => {
            const s = origin.sourceEntity ?? origin.initiator, player = s?.typeId === "minecraft:player" ? s : undefined;
            if (!player) return bad("Only a player can use this");
            // chat reads "%" as the start of a format and drops it, so each is doubled
            const say = (line) => player.sendMessage(line.replace(/%/g, "%%"));
            system.run(() => {
                if (action === "compare") { comparison(player).then((lines) => lines.forEach(say), () => say("§cCobblemon did not answer.")); return; }
                const on = C.hudOn(player.getDynamicProperty(C.HUD_PROPERTY));
                if (action === "info") { C.infoLines(on).forEach(say); return; }
                player.setDynamicProperty(C.HUD_PROPERTY, !on);
                player.sendMessage(!on ? keyed("catchrate.message.enabled", "Catch Rate: §aEnabled") : keyed("catchrate.message.disabled", "Catch Rate: §cDisabled"));
            });
            return ok("");
        });
    } catch (e) { console.warn(`[catchrate_display] commands: ${e}`); }
});

system.run(() => { try { C.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:catch_rate_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:catch_rate_config`) return;
    const said = C.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[catchrate_display] ${said}`);
}, { namespaces: [ns] });
