// Alpha Project: a modified version of Cobblemon Alpha Project by Cudzer, MIT per its Modrinth listing
// (https://github.com/Cudzer/cobblemonalphas; licence in ALPHA_PROJECT_LICENSE.txt). Alphas with their herds, on Cobblemon's
// own alphas (Cobblemon's alpha property gives the Alpha Mark, the glowing eyes, the size and the alpha moves; main.js
// spawns them through the cobblemon-api).
//
// - Every secondsBetweenSpawns (300) the spawner makes up to spawnAttempts (10) tries near a random player ("world") or
//   each player in turn ("player"), with at least requiredPlayerAmount (1) online. A try passes at alphaSpawnChance (1%)
//   plus perPlayerSpawnChanceBoost (2%) for each player past the required number, picks a spot 30 to 60 blocks away
//   (minimumSpawnDistance, maximumSpawnDistance) at the player's height, walked down through air and up through blocks,
//   not over lava, fire or a cactus and between y -50 and 200, and spawns an alpha of that spot's biome (an underground
//   one where the sky cannot be seen), or any alpha when none lists the biome. Then the server is told "An Alpha Pokemon
//   has spawned near somebody!" (spawnAnnouncementMessage, with the coordinates if showCoordinatesInAnnouncement).
// - An alpha (AlphaGenerator) is its file's species at a level from its range, with maximumBestIVs (3) random IVs at 31,
//   a random tutor move of its species in a random move slot, a hidden ability two times in five when its species has
//   one, and shiny at 1 in shinyOdds (4096). Its herd (doHerdSpawning) is four Pokemon drawn from its herd members, each
//   at a level from its own range and shiny at the same odds; they follow their alpha and run while it battles.
// - The alphas and their herds stay for secondsBetweenSpawns, and after that go once no player is within
//   minimumSpawnDistance (AlphaDespawner), out of battle.
// - The Alpha Spawner block in the alpha dens turns into an alpha of its biome and its herd when a player who is not in
//   creative or spectator comes within 8 blocks (checked every 40 ticks), and is gone.
// - /cobblemonalphas:alphaspawn <pokemon|random> <spawnHerd> spawns one where the player stands.
// - retainAlphaStatus (true): a caught alpha stays an alpha; off, it is an alpha no more and keeps the Alpha Mark.
//
// The mod's doAlphaSpawning is read from its config but never used; here it switches the timed spawner off.
// The settings are the mod's config.json, as a world property of the changes:
// "/scriptevent cobblemonalphas:alpha_project_config" lists them, "<setting> <value>" sets one, "reset" puts them back.
import { makeSettings } from "./settings.js";
import { AP_ALPHAS, AP_TUTOR_MOVES } from "./alpha_project_data.js";

const config = makeSettings("Alpha Project", "cobblemonalphas:config", {
    doAlphaSpawning: true,
    retainAlphaStatus: true,
    alphaSpawnChance: 0.01,
    maximumBestIVs: 3,
    doHerdSpawning: true,
    secondsBetweenSpawns: 300,
    spawnAttempts: 10,
    requiredPlayerAmount: 1,
    shinyOdds: 4096,
    minimumSpawnDistance: 30,
    maximumSpawnDistance: 60,
    doSpawnAnnouncementMessage: true,
    spawnAnnouncementMessage: "An Alpha Pokemon has spawned near somebody!",
    showCoordinatesInAnnouncement: false,
    spawnBehavior: "world",
    perPlayerSpawnChanceBoost: 0.02,
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

export const HERD_SIZE = 4;                        // AlphaSpawner.HERD_SIZE
export const SPAWNER_REACH = 8, SPAWNER_TICKS = 40; // AlphaSpawnBlockEntity.tick
export const TAG = "cobblemon:ap_spawned";         // the AlphaDespawner's, on an alpha and its herd
export const ALPHA_ID = "cobblemon:ap_alpha_id";   // a herd member's alpha (ALPHA_ID in its persistent data)
export const UNSAFE_BLOCKS = ["minecraft:lava", "minecraft:flowing_lava", "minecraft:fire", "minecraft:soul_fire", "minecraft:cactus"];   // BlockBlacklist
export const MIN_Y = -50, MAX_Y = 200;             // HeightBounds(-50, 200)
export const ALPHAS = AP_ALPHAS;

const nextInt = (rand, min, max) => min + Math.floor(rand() * (max - min));   // Random.nextInt(min, max): max not included

// Alpha's level: "a-b" from a up to b - 1, "n" n itself, anything else 40 to 49 (an unparseable one throws in Java and
// the alpha fails to load; 40 to 50 is its default for a range of the wrong length)
export function alphaLevel(range, rand = Math.random) {
    const parts = String(range).split("-");
    if (parts.length === 1 && /^\d+$/.test(parts[0])) return Number(parts[0]);
    if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) return nextInt(rand, Number(parts[0]), Number(parts[1]));
    return nextInt(rand, 40, 50);
}
// HerdMember's level: "a-b" from a up to b - 1, anything else 10 to 24
export function herdLevel(range, rand = Math.random) {
    const parts = String(range).split("-");
    if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) return nextInt(rand, Number(parts[0]), Number(parts[1]));
    return nextInt(rand, 10, 25);
}

// the alphas a biome lists, surface or underground (AlphaJsonDataManager's biome maps)
export function alphasFor(biome, underground) {
    return Object.keys(ALPHAS).filter((k) => ALPHAS[k].u === underground && ALPHAS[k].b.includes(biome));
}
// getRandomAlphaForBiome: one the biome lists, else any of the surface ones (underground: any underground one)
export function pickAlpha(biome, underground, rand = Math.random) {
    let pool = alphasFor(biome, underground);
    if (!pool.length) pool = Object.keys(ALPHAS).filter((k) => ALPHAS[k].u === underground);
    return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
}
// getRandomAlphaObj (/alphaspawn random): any surface alpha; getAlphaObj: the first whose species is the name, any case
export function randomAlpha(rand = Math.random) {
    const pool = Object.keys(ALPHAS).filter((k) => !ALPHAS[k].u);
    return pool[Math.floor(rand() * pool.length)] ?? null;
}
export function alphaNamed(name) {
    const want = String(name ?? "").toLowerCase();
    return Object.keys(ALPHAS).find((k) => !ALPHAS[k].u && ALPHAS[k].s.toLowerCase() === want)
        ?? Object.keys(ALPHAS).find((k) => ALPHAS[k].u && ALPHAS[k].s.toLowerCase() === want) ?? null;
}

// doSpawnAttempt's roll: alphaSpawnChance plus the boost for each player past the required number
export function spawnChance(players, settings = SETTINGS) {
    return settings.alphaSpawnChance + settings.perPlayerSpawnChanceBoost * (players - settings.requiredPlayerAmount);
}
// attemptSpawn: the players each try is made for, in order, or none when too few are online
export function attemptOrder(players, settings = SETTINGS, rand = Math.random) {
    if (!players.length || players.length < settings.requiredPlayerAmount) return [];
    const order = [];
    for (let n = 0; n < settings.spawnAttempts; n++) {
        if (settings.spawnBehavior === "player") order.push(...players);
        else order.push(players[Math.floor(rand() * players.length)]);
    }
    return order;
}
// RandomSpawnAroundPlayer: a point minimumSpawnDistance to maximumSpawnDistance from the player at a random angle, at
// the player's height, truncated towards zero as (int) does
export function spawnColumn(center, settings = SETTINGS, rand = Math.random) {
    const dist = settings.minimumSpawnDistance + (settings.maximumSpawnDistance - settings.minimumSpawnDistance) * rand();
    const theta = 2 * Math.PI * rand();
    return { x: Math.trunc(center.x + dist * Math.cos(theta)), y: Math.trunc(center.y), z: Math.trunc(center.z + dist * Math.sin(theta)) };
}
// down while the block is air, then up while it is not: the first air above the ground. isAir(y) and the world's bounds
export function settle(y, isAir, minY, maxY) {
    while (y >= minY && y <= maxY && isAir(y)) y--;
    while (y >= minY && y <= maxY && !isAir(y)) y++;
    return y >= minY && y <= maxY ? y : null;
}
// BlockBlacklist (the first block that is not air at or under the spot) and HeightBounds
export function safeSpot(y, groundBlock) {
    return !UNSAFE_BLOCKS.includes(groundBlock) && y > MIN_Y && y < MAX_Y;
}

// maximizeRandomIVs: that many different stats at 31
export function maximizeIvs(ivs, count, rand = Math.random) {
    const stats = ["hp", "atk", "def", "spa", "spd", "spe"], out = { ...ivs };
    for (let n = 0; n < count && stats.length; n++) out[stats.splice(Math.floor(rand() * stats.length), 1)[0]] = 31;
    return out;
}
// a random tutor move of the species in a random slot, 0 to 3 (MoveSet.setMove: a slot past the moves it has adds it)
export function withTutorMove(moves, typeId, rand = Math.random) {
    const tutor = AP_TUTOR_MOVES[typeId] ?? [];
    if (!tutor.length) return moves;
    const slot = Math.floor(rand() * 4), move = tutor[Math.floor(rand() * tutor.length)], out = [...moves];
    if (slot < out.length) out[slot] = move; else out.push(move);
    return out;
}
// doHiddenAbilityCheck: with hidden abilities, Math.random() >= 0.6 picks one of them; otherwise the ability it has
export function hiddenAbility(hidden, rand = Math.random) {
    if (!hidden?.length || rand() < 0.6) return null;
    return hidden[Math.floor(rand() * hidden.length)];
}
export function shinyRoll(settings = SETTINGS, rand = Math.random) { return rand() < 1 / settings.shinyOdds; }

// announceSpawn
export function announcement(location, settings = SETTINGS) {
    let text = settings.spawnAnnouncementMessage;
    if (settings.showCoordinatesInAnnouncement) text += ` (${location.x}, ${location.y}, ${location.z})`;
    return text;
}
// AlphaDespawner.shouldDespawn: kept while younger than the spawn interval or busy, then gone once no player is within
// minimumSpawnDistance (hasNearbyAlivePlayer: nearer than it). age in ticks; nearest the distance to the nearest player
export function shouldDespawn(age, busy, nearest, settings = SETTINGS) {
    if (age < settings.secondsBetweenSpawns * 20) return false;
    if (busy) return false;
    return nearest >= settings.minimumSpawnDistance;
}
// the herd members of an alpha to spawn: HERD_SIZE draws, each [entity, level], stopping at a member whose species is
// unknown (spawnHerdPokemon returns there, keeping those spawned before it)
export function herdDraws(key, rand = Math.random) {
    const herd = ALPHAS[key]?.h ?? [], out = [];
    if (!herd.length) return out;
    for (let n = 0; n < HERD_SIZE; n++) {
        const [t, range] = herd[Math.floor(rand() * herd.length)];
        if (!t) break;
        out.push([t, herdLevel(range, rand)]);
    }
    return out;
}
