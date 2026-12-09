// Hello Cobblemon: the cobblemon-api's example add-on. It says hello to Cobblemon for Bedrock, logs what the core
// answers, congratulates a player on each catch with the Pokemon's species name, and gives a vanilla item a tooltip
// line through a rule, which is everything an add-on needs to start from.
import { world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";

const api = createAddon({ id: "hello_cobblemon", name: "Hello Cobblemon", version: "1.0.0", api: "^1.0.0" });

// once Cobblemon has welcomed this add-on: what it is, and a rule (rules are registered again on each world load)
api.onReady(async (core) => {
    console.warn(`[hello_cobblemon] connected to Cobblemon ${core.version} (cobblemon-api ${core.api})`);
    const info = await api.request("core.info");
    console.warn(`[hello_cobblemon] add-ons: ${info.addons.map((a) => `${a.id} ${a.version}`).join(", ")}`);
    await api.request("rule.item_lore", { items: { "minecraft:apple": ["Hello from Hello Cobblemon"] } });
});

// a catch: the species' name from the core, said to the player who threw the ball
api.on("pokemon.captured", async (data) => {
    const species = await api.request("species.get", { species: data.species });
    const player = world.getPlayers().find((p) => p.id === data.player);
    player?.sendMessage(`§b[Hello Cobblemon] Well caught: ${species.name}, ${species.types.join("/")} type.`);
});
