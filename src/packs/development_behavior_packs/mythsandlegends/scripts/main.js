// Myths and Legends for Bedrock, by D0ctorLeon (ported with the author's permission; see MYTHS_AND_LEGENDS_LICENSE.txt):
// its items, spawns, forced spawns, form changes, fusions, the Zygarde Cube and /mal (myths_and_legends.js has all of
// it). Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack works through the
// cobblemon-api (api/REFERENCE.md):
// - content.register lays the mod's spawns into the core's PLAYER_SPAWNS, which its spawner draws about a player who
//   carries their items and has their party; spawn.force forces one for a key item; the tag
//   cobblemon:no_legendary_spawns is a player's /mal legendary off;
// - pokemon.spawned pays a spawn's items and broadcasts it, with pokemon.get for its level and shininess;
// - pokemon.held_item_changed and pokemon.edit give a held item's form; rule.wheel (by the item in hand) and wheel.use
//   change a form or fuse, with party.take, party.give and pokemon.data keeping a fusion's partner;
// - species.list names the species and gives their labels; core.info says whether Mega Showdown is there.
import { system, world, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as mal from "./myths_and_legends.js";

export const api = createAddon({ id: "mythsandlegends", name: "Myths and Legends", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[mythsandlegends] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[myths and legends] ${what}: ${e?.message ?? e}`);
mal.init(api);

// --- what the core knows, and what this pack tells it -------------------------------------------------------------------
export const welcome = {};
welcome.done = new Promise((resolve) => { welcome.resolve = resolve; });
api.onReady(async () => {
    try {
        const [list, info] = await Promise.all([api.request("species.list"), api.request("core.info")]);
        mal.useSpecies(list);
        mal.useAddons(info?.addons);
        await api.request("content.register", { tables: { PLAYER_SPAWNS: mal.playerSpawns() } });
        await api.request("rule.wheel", { options: mal.wheelOptions() });
    } catch (e) { warn("welcome")(e); }
    welcome.resolve();
});
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) api.request("species.list").then((list) => mal.useSpecies(list)).catch(warn("species.list")); });

// --- spawns, held items, the wheel --------------------------------------------------------------------------------------
api.on("pokemon.spawned", (r) => { try { mal.onSpawned(r); } catch (e) { warn("pokemon.spawned")(e); } });
api.on("pokemon.held_item_changed", (r) => { mal.heldChanged(r).catch(warn("held item")); });
api.answer("wheel.use", async ({ player, entity }) => {
    const p = world.getAllPlayers().find((x) => x.id === player);
    if (p) await mal.transform(p, entity);
    return true;
});

// --- the key items and the Cube in the air, the settings, /mal --------------------------------------------------------
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    const id = itemStack?.typeId;
    if (source?.typeId !== "minecraft:player" || !id?.startsWith("mythsandlegends:")) return;
    try { mal.useInAir(source, id); } catch (e) { warn("item")(e); }
});
// "/scriptevent mythsandlegends:config [setting[.field] [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== "mythsandlegends:config") return;
    const said = mal.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[myths and legends] ${said}`);
});
system.run(() => { try { mal.loadSettings(); } catch (e) { } });
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    try { mal.registerCommands(customCommandRegistry, CustomCommandParamType, ok, ns); } catch (e) { warn("commands")(e); }
});
