// Pasture Breeding for Bedrock (MIT, see PASTURE_BREEDING_LICENSE.txt): Pokemon left together in a pasture with
// breeding switched on lay eggs in its nest, and an egg carried in a player's inventory hatches (breeding.js). A
// clean-room add-on written from docs/pasture_breeding.md, not from any mod's code. Cobblemon runs in another pack, or
// in the same one in Cobblemon EX, and this pack talks to it through the cobblemon-api (api/REFERENCE.md): pasture.list
// says which Pokemon are out in which pasture, pokemon.get_many and species.get describe the parents, party.give hatches
// the egg, and the pasture hooks give the screen its switch and the block its eggs.
import { system, world, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as B from "./breeding.js";
import { CONTENT } from "./content.js";
import { keyed, join } from "./text.js";

export const api = createAddon({ id: "pasture_breeding", name: "Pasture Breeding", version: "2.0.0" });
const ns = api.commandNamespace;
// the eggs' icons (content.js, written by port.py), for the screens that draw the player's inventory
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[pasture_breeding] content.register: ${e?.message ?? e}`)));

// the pasture's bottom half, used with eggs in it, hands one over instead of opening the screen
api.answer("pasture.use", ({ player, pasture, part }) => {
    if (part !== "bottom") return { handled: false };
    const p = world.getPlayers().find((x) => x.id === String(player));
    return { handled: !!p && B.takeEgg(p, pasture) };
});
// the screen's free button: breeding on or off for this pasture
api.answer("pasture.buttons", ({ pasture }) => B.breedingButton(pasture));
api.answer("pasture.button", ({ player, pasture, id }) => {
    if (id !== "breeding") return false;
    const p = world.getPlayers().find((x) => x.id === String(player));
    if (p) B.toggleBreeding(p, pasture);
    return true;
});
api.on("pasture.broken", (e) => system.run(() => B.pastureBroken(e)));

let pasturesBusy = false, eggsBusy = false;
system.runInterval(() => {
    if (pasturesBusy || !api.connected) return;
    pasturesBusy = true;
    B.tickPastures(api).catch((e) => console.warn(`[pasture_breeding] pastures: ${e}`)).finally(() => { pasturesBusy = false; });
}, 100);
system.runInterval(() => {
    if (eggsBusy || !api.connected) return;
    eggsBusy = true;
    Promise.all(world.getAllPlayers().map((p) => B.tickEggs(api, p).catch((e) => console.warn(`[pasture_breeding] eggs: ${e}`))))
        .finally(() => { eggsBusy = false; });
}, B.HATCH_STEP);

// givepokemonegg <player> <properties>: an egg of the Pokemon the properties describe, as /givepokemon takes them
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    try {
        const more = Array.from({ length: 6 }, (_, i) => ({ type: CustomCommandParamType.String, name: `more${i + 1}` }));   // Bedrock takes 8 parameters at most
        registry.registerCommand({ name: `${ns}:givepokemonegg`, description: "Pasture Breeding: give a player an egg of the Pokemon these properties describe",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: CustomCommandParamType.PlayerSelector, name: "player" }, { type: CustomCommandParamType.String, name: "properties" }],
            optionalParameters: more },
        (origin, players, ...words) => {
            if (!api.connected) return bad("Cobblemon is not running");
            const targets = players ?? [];
            if (!targets.length) return bad("No player");
            const properties = words.filter((w) => w !== undefined).join(" ");
            system.run(() => {
                B.eggFor(api, properties).then((egg) => {
                    for (const p of targets) {
                        const left = p.getComponent("minecraft:inventory")?.container?.addItem(egg.clone());
                        if (left) p.dimension.spawnItem(left, p.location);
                        p.sendMessage(join("§a", keyed("cbm.breed.received_egg", "You received an Egg.")));
                    }
                }).catch((e) => { try { (origin.sourceEntity ?? targets[0])?.sendMessage?.(`§c${e?.message ?? e}`); } catch (err) { } });
            });
            return ok(`Giving ${targets.length} player(s) an Egg of ${properties}`);
        });
    } catch (e) { console.warn(`[pasture_breeding] command: ${e}`); }
});
