# cobblemon-api

The interface between Cobblemon for Bedrock and the add-ons that work with it. Each add-on is a behavior pack of its
own; through the API it hears what happens in Cobblemon (a catch, a spawn, a battle's end), asks Cobblemon for what it
knows (a species, a Pokemon, a party) and registers rules Cobblemon applies for it (an item's tooltip). The add-ons
ported from Java mods use it, and any creator's add-on can.

MIT licence ([LICENSE](LICENSE)). API version 1.0.0.

## Using it

1. Copy [cobblemon-api.js](cobblemon-api.js) into your behavior pack's `scripts` folder. It needs only
   `@minecraft/server` 2.6.0 or later.
2. Create your add-on once, at the top level of your script, with an id of your own (lowercase letters, digits and
   underscores):

```js
import { world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";

const api = createAddon({ id: "my_addon", name: "My Add-on", version: "1.0.0", api: "^1.0.0" });

api.onReady(async (core) => {
    console.warn(`connected to Cobblemon ${core.version}`);
    await api.request("rule.item_lore", { items: { "my_addon:charm": ["Doubles shiny odds"] } });
});

api.on("pokemon.captured", async (data) => {
    const species = await api.request("species.get", { species: data.species });
    world.getPlayers().find((p) => p.id === data.player)?.sendMessage(`You caught a ${species.name}`);
});
```

3. List Cobblemon for Bedrock as a dependency of your pack, so players install both. The library also checks at run
   time: with no Cobblemon in the world, it tells the players and its requests fail with `no_core`.

`api.on(event, listener)` hears an event, `api.request(op, args)` asks Cobblemon and returns a promise of the answer,
`api.answer(op, listener)` answers a request Cobblemon (or another add-on) sends this one, and `api.onReady(listener)`
runs once Cobblemon has accepted the add-on. A request fails with an `ApiError`, whose `code` says why.
`api.commandNamespace` is the namespace to register custom commands and enums under: the add-on's id in its own
pack, and `cobblemon` inside Cobblemon EX, since every command of one pack must share a namespace.

[examples/hello-cobblemon](examples/hello-cobblemon) is a complete add-on that uses each of these.

## Running a trainer

An add-on can start a battle against a trainer of its own and choose that trainer's moves. Cobblemon asks it each turn,
while the player chooses, and shows it both sides with its own damage estimates; an answer it cannot use, or none,
falls back to Cobblemon's own trainer AI. REFERENCE.md's Battles section lists every field.

```js
api.answer("battle.choose", (view) => {
    // the usable move that does the most damage to the player's first Pokemon
    const best = view.self.moves.filter((m) => m.usable).sort((a, b) => b.against[0].damage - a.against[0].damage)[0];
    return best ? { move: best.id } : null;
});
api.answer("battle.next", (view) => ({ switch: view.choices[0] }));

await api.request("battle.start", {
    player: player.id,
    team: [{ species: "cobblemon:geodude", level: 12 }, { species: "cobblemon:onix", level: 14, moves: ["rockthrow", "bind"] }],
    trainer: { entity: npc.id, name: "Brock", actor: "my_addon" },
});
```

## Documents

- [PROTOCOL.md](PROTOCOL.md): how the packs talk (script events, the handshake, timing, versions, errors, limits).
- [REFERENCE.md](REFERENCE.md): every event, request, rule and shared tag, with the add-ons that use each.
