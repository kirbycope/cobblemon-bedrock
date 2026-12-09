// Cobblemon Spawn Notification for Cobblemon for Bedrock (MIT, see SPAWN_NOTIFICATION_LICENSE.txt): its triggers, told
// through spawn_notification.js's situations, segments and broadcasts. Cobblemon runs in another pack, or in this one in
// Cobblemon EX, and this pack hears of the Pokemon through the cobblemon-api (api/REFERENCE.md):
// - spawned: any wild Pokemon that appears (a spawn, a habitat, a command, a chunk loading), not told before, a little
//   after it comes so the boosters and the bucket are on it; fished, snacked and resurrected: pokemon.spawned's causes;
// - captured (pokemon.captured), fainted (pokemon.fainted, a wild one), despawned (pokemon.despawned, and a wild one that
//   dies of anything but a player), died (one a player slays), hatched (pokemon.hatched);
// and asks Cobblemon for the Pokemon (pokemon.get), Tim Core for the matchers' answers in one request (match) and its
// bucket (bucket). A Pokemon Cobblemon has just taken out of the world still answers by its id a while, which is how a
// despawned or caught one is matched.
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as sn from "./spawn_notification.js";

export const api = createAddon({ id: "spawn_notification", name: "Cobblemon Spawn Notification", version: "2.0.0" });
const ns = api.commandNamespace;

const isPokemon = (e) => /^cobblemon:p\d+_/.test(e?.typeId ?? "");
const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);
const gameMode = (p) => { try { return String(p.getGameMode()).toLowerCase(); } catch (e) { return ""; } };
const flagged = (e, key) => { try { return !!e?.getDynamicProperty(key); } catch (err) { return false; } };
const flag = (e, key) => { try { e?.setDynamicProperty(key, true); } catch (err) { } };
// CUSTOM_POKEMON_PROPERTIES' despawn_broadcasted for a Pokemon that is gone before its event comes: this session's
const toldGone = new Set();
// the bucket each Pokemon came from, as it was told: a despawned one is gone before Tim Core could be asked
const buckets = new Map();
const names = new Map();
async function speciesName(species) {
    if (!names.has(species)) names.set(species, api.request("species.get", { species }).then((s) => s?.name ?? species, () => species));
    return names.get(species);
}

// a trigger on a Pokemon: { entity (its id), player, at, dimension, bucket, wildOnly }. Tim Core answers every matcher the
// situations and the blacklist name; only when a situation holds is the biome's name asked
async function tell(trigger, { entity, player, at, dimension, bucket, wildOnly = false, tags = [] }) {
    try {
        const pokemon = await api.request("pokemon.get", { entity });
        if (wildOnly && (pokemon.owner || tags.includes("trainer_pokemon"))) return;
        if (bucket === undefined) bucket = buckets.get(String(entity));
        if (bucket === undefined) bucket = (await api.request("bucket", { entity }, "tim_core").catch(() => null))?.bucket ?? null;
        if (bucket) buckets.set(String(entity), bucket);
        const matchers = sn.matchersNamed();
        const answers = await api.request("match", { entity, matchers, ...(bucket ? { bucket } : {}) }, "tim_core");
        const name = pokemon.nickname || await speciesName(pokemon.species);
        const dim = world.getDimension(dimension);
        const ctx = {
            pokemon: sn.pokemonOf(matchers, answers, name, pokemon.formName, bucket), dimension, position: { ...at },
            player: player?.isValid ? { name: player.name, spectator: gameMode(player) === "spectator" } : null,
            // PlayerName: the player, or the nearest within 10 blocks of the Pokemon
            nearestPlayerName: () => { try { return dim.getPlayers({ location: at, maxDistance: 10, closest: 1 })[0]?.name ?? null; } catch (e) { return null; } },
        };
        if (!sn.findMatches(ctx, trigger).length) return;
        try { ctx.biomeName = await api.request("item.name", { item: dim.getBiome(at)?.id }); } catch (e) { }
        for (const a of sn.notify(ctx, trigger)) if (a.kind === "chat") console.warn(`[spawn_notification] ${trigger}: ${a.situation} to ${a.to.length} player(s)`);
    } catch (e) { console.warn(`[spawn_notification] ${trigger}: ${e?.message ?? e}`); }
}
const where = (e) => ({ at: { ...e.location }, dimension: e.dimension.id });
const atPlayer = (p) => ({ at: { ...p.location }, dimension: p.dimension.id });

// SpawnTriggers and UnnaturalSpawnTrigger: a wild Pokemon that appears, not told before, once Unchained's boosters (which
// may make it shiny) and the spawn's bucket are on it
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!isPokemon(entity)) return;
    system.runTimeout(() => {
        if (!entity.isValid || flagged(entity, sn.SPAWN_BROADCASTED) || entity.hasTag("trainer_pokemon")) return;
        flag(entity, sn.SPAWN_BROADCASTED);
        tell("spawned", { entity: entity.id, ...where(entity), wildOnly: true, tags: entity.getTags() });
    }, 12);
});
// FISHED, SNACKED and ResurrectTrigger: a spawn the player brought about, told as that and not again as spawned
const CAUSES = { fished: "fished", snack: "snacked", fossil: "resurrected" };
api.on("pokemon.spawned", ({ entity, cause, player, bucket }) => {
    if (bucket) buckets.set(String(entity), bucket);
    const trigger = CAUSES[cause], e = world.getEntity(String(entity));
    if (!trigger || !e?.isValid) return;
    flag(e, sn.SPAWN_BROADCASTED);
    tell(trigger, { entity, player: playerOf(player), ...where(e), bucket: bucket ?? undefined });
});
// CaptureTrigger, at the player, and its leaving is not told again
api.on("pokemon.captured", ({ entity, player }) => {
    const p = playerOf(player);
    if (!entity || !p) return;
    toldGone.add(String(entity));
    tell("captured", { entity, player: p, ...atPlayer(p) });
});
// FaintTrigger: a wild Pokemon knocked out, by the player of the battle
api.on("pokemon.fainted", ({ entity, wild, players }) => {
    const e = world.getEntity(String(entity));
    if (!wild || !e?.isValid) return;
    toldGone.add(String(entity)); flag(e, sn.DESPAWN_BROADCASTED);
    tell("fainted", { entity, player: playerOf(players?.[0]), ...where(e) });
});
// DespawnTrigger: a wild Pokemon the despawner takes, not told before
api.on("pokemon.despawned", ({ entity, dimension, location }) => {
    if (toldGone.has(String(entity))) return;
    toldGone.add(String(entity));
    tell("despawned", { entity, at: location, dimension });
});
// DieTrigger, for one a player slew (any Pokemon, as the mod's); a wild one that died otherwise has left the world, as
// DespawnTrigger tells
world.afterEvents.entityDie.subscribe(({ deadEntity: e, damageSource }) => {
    if (!isPokemon(e)) return;
    const id = e.id, by = damageSource?.damagingEntity;
    if (toldGone.has(id) || flagged(e, sn.DESPAWN_BROADCASTED)) { if (by?.typeId !== "minecraft:player") return; }
    toldGone.add(id); flag(e, sn.DESPAWN_BROADCASTED);
    if (by?.typeId === "minecraft:player") tell("died", { entity: id, player: by, ...where(e) });
    else tell("despawned", { entity: id, ...where(e), wildOnly: true, tags: e.getTags() });
});
// HatchTrigger: the new Pokemon, at the player who hatched it
api.on("pokemon.hatched", ({ entity, player }) => {
    const p = playerOf(player);
    if (p) tell("hatched", { entity, player: p, ...atPlayer(p) });
});

// the settings: "/scriptevent <namespace>:spawn_notification_config [setting[.field] [value] | reset [setting]]", the
// namespace cobblemon in Cobblemon EX as before, spawn_notification in its own pack
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:spawn_notification_config`) return;
    const said = sn.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[spawn_notification] ${said}`);
});
system.run(() => { try { sn.loadSettings(); } catch (e) { } });
