// Cobblemon Raid Dens for Bedrock (MIT, see RAID_DENS_LICENSE.txt): the crystals, raids in the reserved arena, their
// bosses, rewards, pouches, cheers and shards, the adventures and /crd (raid_dens.js has all of it). Cobblemon runs in
// another pack, or in the same one in Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - species.list, tm.list and move.get name the species, the TMs a pouch gives and the support moves;
// - pokemon.spawn, species.get and move.get make a boss, tagged cobblemon:battle_hooks, cobblemon:no_catch and
//   cobblemon:own_despawn, and pokemon.get reads its HP;
// - battle.starting claims each battle against a boss, battle.turn_start, battle.after_move and battle.faint keep the
//   raid's shared HP pool and the boss's shared state, battle.apply carries them (and the Cheers) to the other raiders'
//   battles, and battle.ended takes a life from a raider whose battle ended;
// - party.get checks a raider can fight, party.heal is an adventure's recover node, party.give and pokemon.edit give the
//   reward Pokemon, CobbleDollars' earn pays the boss's currency when it is there;
// - rule.spawn_exclusion keeps the core's spawner out of the arena.
import { system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as raid from "./raid_dens.js";
import { RD_COMMON, RD_SUPPORT } from "./raid_dens_data.js";

export const api = createAddon({ id: "cobblemonraiddens", name: "Raid Dens", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblemonraiddens] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[raid dens] ${what}: ${e?.message ?? e}`);
raid.init(api);

// --- what the core knows, and what this pack tells it -------------------------------------------------------------------
export const welcome = {};
welcome.done = new Promise((resolve) => { welcome.resolve = resolve; });
api.onReady(async () => {
    try {
        const [list, tmList, support] = await Promise.all([api.request("species.list"), api.request("tm.list"), api.request("move.get", { moves: Object.keys(RD_SUPPORT) })]);
        raid.useSpecies(list);
        raid.useTms(tmList?.tms);
        raid.useMoveNames(support?.moves);
        // nothing spawns in the arena: one zone over every region the raids can take, up in the sky
        const half = raid.REGION_SPACING * Math.ceil(Math.sqrt(RD_COMMON.raid_cap)) / 2 + raid.REGION_RADIUS;
        await api.request("rule.spawn_exclusion", { zones: [{ dimension: "minecraft:overworld", ...raid.ARENA, radius: half, height: 60 }] });
    } catch (e) { warn("welcome")(e); }
    welcome.resolve();
});
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) api.request("species.list").then((list) => raid.useSpecies(list)).catch(warn("species.list")); });

// --- the battles against a boss -------------------------------------------------------------------------------------------
api.answer("battle.starting", (args) => raid.onStarting(args));
api.answer("battle.turn_start", (args) => raid.onTurnStart(args));
api.answer("battle.after_move", (args) => raid.onAfterMove(args));
api.answer("battle.faint", (args) => raid.onFaint(args));
api.on("battle.ended", (r) => { try { raid.onBattleEnded(r); } catch (e) { warn("battle.ended")(e); } });

// --- the commands and the crystal ---------------------------------------------------------------------------------------
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry, blockComponentRegistry }) => {
    try { raid.registerRaidCommands(customCommandRegistry, CustomCommandParamType, CommandPermissionLevel.GameDirectors, ok, bad, ns); } catch (e) { warn("commands")(e); }
    try { raid.registerRaidComponents(blockComponentRegistry); } catch (e) { warn("crystal")(e); }
});

raid.start();
