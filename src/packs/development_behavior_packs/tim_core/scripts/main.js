// Cobblemon Tim Core for Cobblemon for Bedrock (MIT, see TIM_CORE_LICENSE.txt): the parts of timinc's library that his
// other mods use, for their ports. Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack
// talks to it through the cobblemon-api (api/REFERENCE.md):
// - "match" answers whether a Pokemon meets Tim Core's matchers (Unchained's boosters, Spawn Notification's situations),
//   reading the Pokemon and its species from Cobblemon, which also matches the words that are its own properties;
// - "reserve" reserves a wild Pokemon for a player with Cobblemon's reservation tag, which Cobblemon enforces; when it
//   refuses another player's ball or attack (pokemon.reservation_refused), this pack tells them who it is reserved for;
// - each spawn's bucket (pokemon.spawned) is kept on the Pokemon, and "bucket" answers it.
// The bucket names and the messages are in the resource pack's text (tim_core.*).
import { world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as tim from "./tim_core.js";

export const api = createAddon({ id: "tim_core", name: "Cobblemon Tim Core", version: "2.0.0" });

const entityOf = (id) => { const e = world.getEntity(String(id)); return e?.isValid ? e : undefined; };
const bucketOf = (id) => { try { return entityOf(id)?.getDynamicProperty(tim.BUCKET) || undefined; } catch (e) { return undefined; } };
const bad = (message) => Object.assign(new Error(message), { code: "not_found" });

api.answer("match", (args) => tim.match((op, a) => api.request(op, a), args, bucketOf));
api.answer("reserve", ({ entity, player }) => {
    const e = entityOf(entity);
    if (!e) throw bad(`no entity ${entity}`);
    return tim.reserve(e, player ? String(player) : undefined);
});
api.answer("bucket", ({ entity }) => ({ bucket: bucketOf(entity) ?? null }));

// AttachBucket: a spawn drawn from a bucket keeps it
api.on("pokemon.spawned", ({ entity, bucket }) => {
    if (!bucket) return;
    try { entityOf(entity)?.setDynamicProperty(tim.BUCKET, String(bucket)); } catch (e) { }
});
// PokeballHitReserved and CantHurtPokemonEntityHelper's message
api.on("pokemon.reservation_refused", ({ player, holder, name }) => {
    const to = world.getPlayers().find((p) => p.id === String(player)), who = world.getPlayers().find((p) => p.id === String(holder));
    try { to?.sendMessage(tim.refusedMessage(name, who?.name)); } catch (e) { }
});
