// Radical Gyms & Structures for Cobblemon for Bedrock (MIT, JayOnline; see RADICAL_GYMS_LICENSE.txt): the gym buildings
// and the Kanto League that worldgen places, and what their markers do (gym_world.js). Cobblemon runs in another pack, or
// in this one in Cobblemon EX, and this pack reaches it and Radical Cobblemon Trainers through the cobblemon-api
// (api/REFERENCE.md):
// - display_case.set (Cobblemon): a building's display cases filled with the items Radical Gyms saves in them;
// - trainer.spawn (RCT): a doorway plate or rematch button calls the building's trainer;
// - trainer.sites (RCT): where each gym trainer stands, for the Trainer Card's arrow;
// - gym.scan (asked by RCT): the blocks around a player searched for gyms while their card has nothing to point at.
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { setAsk, gymMarker, noteGymSite, scanForGyms, completeLeague, tellSites, gymSites, restorePlate, GYM_SITES } from "./gym_world.js";
import { GYM_FITS } from "./gyms.js";
import { watchFits } from "./ground_fit.js";

export const api = createAddon({ id: "radical_gyms", name: "Radical Gyms & Structures", version: "2.0.0" });
const ns = api.commandNamespace;
setAsk((op, args, to) => api.request(op, args, to));

// RCT is told the remembered sites whenever it (or Cobblemon) comes up, and each time they change (gym_world.js)
api.onReady(() => tellSites());
api.answer("gym.scan", ({ player }) => {
    const p = world.getPlayers().find((q) => q.id === String(player));
    if (p) scanForGyms(p);
    return null;
});

// the ground fitted round each gym world generation placed, from the fit markers in its plinth (ground_fit.js)
let fitLog = false;
watchFits("cobblemon:gym_fit", GYM_FITS, ({ box, floorY }) => { if (fitLog) console.warn(`[radical_gyms] ground fitted round the gym at ${box.x0} ${floorY} ${box.z0}`); });

// the markers' random ticks: a spot marker remembers where its trainer stands, a doorway's puts back a plate that was
// taken, a League anchor builds the League
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent("cobblemon:league_anchor", { onRandomTick({ block }) { completeLeague(block); } });
    blockComponentRegistry.registerCustomComponent("cobblemon:gym_site", {
        onRandomTick({ block }) {
            const m = gymMarker(block);
            if (m?.role === "spot") noteGymSite(m.trainer, block.dimension, block.location);
            else if (m?.role === "entrance") restorePlate(m);
        }
    });
});

// testing: "/scriptevent <ns>:fit_log" logs each gym the ground is fitted round, or stops; "/scriptevent <ns>:gym_sites [clear]" logs the gym trainers' remembered places, or forgets them
system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id === `${ns}:fit_log`) { fitLog = !fitLog; console.warn(`[radical_gyms] ground fit log ${fitLog ? "on" : "off"}`); return; }
    if (event.id !== `${ns}:gym_sites`) return;
    if (event.message.trim() === "clear") { world.setDynamicProperty(GYM_SITES, undefined); tellSites(); }
    console.warn(`[radical_gyms] gym sites: ${JSON.stringify(gymSites())}`);
});
