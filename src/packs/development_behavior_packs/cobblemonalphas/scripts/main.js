// Alpha Project for Bedrock (Cobblemon Alpha Project by Cudzer, MIT per its Modrinth listing; see
// ALPHA_PROJECT_LICENSE.txt): alphas with their herds, from a timed spawner, the Alpha Spawner block in the alpha dens
// and /alphaspawn (alpha_project.js has the mod's rules). Cobblemon runs in another pack, or in the same one in Cobblemon
// EX, and this pack talks to it through the cobblemon-api (api/REFERENCE.md):
// - pokemon.spawn puts the alpha (an alpha by the "alpha" property) and its herd in the world, pokemon.get and
//   species.get read the alpha's IVs, moves and hidden abilities, and pokemon.edit gives it its best IVs, a tutor move
//   and now and then a hidden ability; pokemon.despawn takes an alpha or a herd member away (AlphaDespawner);
// - pokemon.get's inBattle tells when an alpha battles, while its herd runs;
// - pokemon.captured, with retainAlphaStatus off, makes a caught alpha one no more (pokemon.edit's alpha).
// The Pokemon carry Cobblemon's tags for an add-on's own: cobblemon:keep_level (the alpha keeps the level it was given,
// not the one Cobblemon's alphas match to the player), cobblemon:own_despawn (Cobblemon's despawner leaves it to this
// pack) and cobblemon:api_leader (the alpha a herd follows); a herd member gets Cobblemon's cobblemon:api_follow event
// (and api_flee and api_calm), which every species carries for the add-ons.
import { system, world, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as ap from "./alpha_project.js";
import { AP_DEN_FITS } from "./alpha_project_data.js";
import { watchBlocks, watchFits } from "./ground_fit.js";

export const api = createAddon({ id: "cobblemonalphas", name: "Alpha Project", version: "2.0.0" });
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblemonalphas] ${what}: ${e?.message ?? e}`);
export const KEEP_LEVEL = "cobblemon:keep_level", OWN_DESPAWN = "cobblemon:own_despawn", LEADER = "cobblemon:api_leader";
const DIMENSIONS = ["overworld", "nether", "the_end"];
const later = (ticks) => new Promise((done) => system.runTimeout(done, ticks));
const entityOf = (id) => { try { const e = world.getEntity(id); return e?.isValid ? e : null; } catch (e) { return null; } };

// --- spawning -----------------------------------------------------------------------------------------------------------
// the properties pokemon.spawn takes for a Pokemon of this pack's
export const spawnProperties = (t, level, shiny, alpha = false) => [t, `level=${level}`, `shiny=${shiny ? "yes" : "no"}`, ...(alpha ? ["alpha"] : [])];
// AlphaGenerator's boosts, once Cobblemon has made it an alpha: maximumBestIVs IVs at 31, a tutor move, a hidden ability
export async function boostAlpha(id, t) {
    const now = await api.request("pokemon.get", { entity: id });
    const set = { ivs: ap.maximizeIvs(now.ivs ?? {}, ap.SETTINGS.maximumBestIVs) };
    const moves = ap.withTutorMove(now.moves ?? [], t);
    if (JSON.stringify(moves) !== JSON.stringify(now.moves ?? [])) set.moves = [...new Set(moves)].slice(0, 4);
    const hidden = ap.hiddenAbility((await api.request("species.get", { species: t })).hidden);
    if (hidden) set.ability = hidden;
    await api.request("pokemon.edit", { entity: id, set });
}
// AlphaSpawner.spawnAlphaEntity: the alpha (AlphaGenerator.generate) at the spot, then its herd there too, all tagged for
// the AlphaDespawner. The alpha's id, or null for a species the port lacks
export async function spawnAlpha(key, dimension, at, withHerd) {
    const a = ap.ALPHAS[key];
    if (!a?.t) { console.warn(`[cobblemonalphas] attempted to spawn an alpha with invalid species '${a?.s ?? key}'`); return null; }
    const location = { x: at.x + 0.5, y: at.y, z: at.z + 0.5 };
    const { entity: id } = await api.request("pokemon.spawn", { dimension, location, properties: spawnProperties(a.t, ap.alphaLevel(a.lv), ap.shinyRoll(), true) });
    const alpha = entityOf(id);
    for (const tag of [ap.TAG, KEEP_LEVEL, OWN_DESPAWN, LEADER]) alpha?.addTag(tag);
    ours.add(id);
    const herd = [];
    for (const [t, level] of withHerd ? ap.herdDraws(key) : []) {
        try {
            const { entity: mid } = await api.request("pokemon.spawn", { dimension, location, properties: spawnProperties(t, level, ap.shinyRoll()) });
            const m = entityOf(mid);
            if (!m) continue;
            for (const tag of [ap.TAG, OWN_DESPAWN]) m.addTag(tag);
            m.setDynamicProperty(ap.ALPHA_ID, id);
            ours.add(mid); herd.push(mid);
        } catch (e) { warn("herd member")(e); }
    }
    await later(2);   // Cobblemon lays the properties in on the tick after the spawn
    try { await boostAlpha(id, a.t); } catch (e) { warn("alpha")(e); }
    for (const mid of herd) {
        const m = entityOf(mid);
        try { m?.triggerEvent("cobblemon:herd_lead"); } catch (e) { }   // its own herd's following, Cobblemon's, off
        try { m?.triggerEvent("cobblemon:api_follow"); } catch (e) { }
    }
    return id;
}
// AlphaSpawner.doSpawnAttempt for one player: true once an alpha is spawned
export async function trySpawn(player, playerCount) {
    if (Math.random() > ap.spawnChance(playerCount)) return false;
    const dim = player.dimension, col = ap.spawnColumn(player.location);
    const { min, max } = dim.heightRange;
    const isAir = (y) => { const b = dim.getBlock({ x: col.x, y, z: col.z }); if (!b) throw new Error("unloaded"); return b.isAir; };
    let y, ground;
    try {
        y = ap.settle(col.y, isAir, min, max - 1);
        if (y === null) return false;
        let g = y;
        while (g >= min && isAir(g)) g--;
        ground = dim.getBlock({ x: col.x, y: g, z: col.z })?.typeId;
    } catch (e) { return false; }   // a chunk Bedrock has not loaded, which Java would have loaded to look
    const at = { x: col.x, y, z: col.z };
    if (!ap.safeSpot(y, ground)) return false;
    let biome, underground;
    try { biome = dim.getBiome(at).id; } catch (e) { return false; }
    try { underground = (dim.getTopmostBlock({ x: col.x, z: col.z })?.location.y ?? -Infinity) >= y; } catch (e) { underground = false; }   // !canSeeSky
    const key = ap.pickAlpha(biome, underground);
    if (!key) return false;
    if (!(await spawnAlpha(key, dim.id, at, ap.SETTINGS.doHerdSpawning))) return false;
    if (ap.SETTINGS.doSpawnAnnouncementMessage) world.sendMessage(ap.announcement(at));
    return true;
}
// AlphaSpawner.attemptSpawn: up to spawnAttempts tries
export async function attemptSpawn() {
    const players = world.getPlayers();
    for (const player of ap.attemptOrder(players)) { try { if (await trySpawn(player, players.length)) return true; } catch (e) { warn("spawn")(e); } }
    if (players.length) console.warn("[cobblemonalphas] Maximum spawn attempts reached. Skipping this alpha spawn");
    return false;
}
// AlphaSpawner.tick: the countdown from secondsBetweenSpawns, from the server's start
let countdown = null;
system.runInterval(() => {
    const ticks = ap.SETTINGS.secondsBetweenSpawns * 20;
    if (countdown === null) countdown = ticks;
    if ((countdown -= 20) > 0) return;
    countdown = ticks;
    if (ap.SETTINGS.doAlphaSpawning && api.connected) attemptSpawn().catch(warn("spawn round"));
}, 20);

// AlphaSpawnBlockEntity.tick (every 40 ticks, the block's minecraft:tick): a player within 8 blocks, not in creative or
// spectator, turns the spawner into an alpha of its biome (a surface one) and the alpha's herd
export function spawnerTick(block) {
    if (!api.connected) return;
    const dim = block.dimension, centre = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
    let near = [];
    try { near = dim.getPlayers({ location: centre, maxDistance: ap.SPAWNER_REACH }); } catch (e) { return; }
    if (!near.some((p) => { try { return !["creative", "spectator"].includes(String(p.getGameMode()).toLowerCase()); } catch (e) { return false; } })) return;
    let biome;
    try { biome = dim.getBiome(block.location).id; } catch (e) { return; }
    const key = ap.pickAlpha(biome, false);
    if (!key) return;
    const at = { ...block.location };
    try { block.setType("minecraft:air"); } catch (e) { return; }
    spawnAlpha(key, dim.id, at, ap.SETTINGS.doHerdSpawning).catch(warn("spawner"));
}

// --- the alphas and herds in the world ------------------------------------------------------------------------------------
// the ids of this pack's Pokemon seen (so a caught one is known after it has left the world), and when each was first seen
const ours = new Set(), firstSeen = new Map(), fleeing = new Set();
// HerdMemberFleeBehavior and AlphaDespawner, once a second: a herd member runs while its alpha battles and stops once it
// does not (one in a battle itself, or caught, does neither); an alpha or member not owned goes once
// secondsBetweenSpawns have passed and no player is within minimumSpawnDistance, out of battle
export async function tickHerds() {
    const now = system.currentTick, players = world.getPlayers(), alive = new Set(), battling = new Map();
    const inBattle = async (id) => {
        if (!battling.has(id)) battling.set(id, api.request("pokemon.get", { entity: id }).then((s) => !!s.inBattle && !s.owner, () => false));
        return battling.get(id);
    };
    for (const d of DIMENSIONS) {
        let list = [];
        try { list = world.getDimension(d).getEntities({ tags: [ap.TAG], families: ["pokemon"] }); } catch (e) { continue; }
        for (const e of list) try {
            if (!e.isValid) continue;
            alive.add(e.id); ours.add(e.id);
            if (!firstSeen.has(e.id)) firstSeen.set(e.id, now);
            const alphaId = e.getDynamicProperty(ap.ALPHA_ID);
            if (alphaId) {
                const alpha = entityOf(alphaId);
                const flee = !!alpha && (await inBattle(alphaId)) && !(await inBattle(e.id));
                if (flee !== fleeing.has(e.id)) {
                    try { e.triggerEvent(flee ? "cobblemon:api_flee" : "cobblemon:api_calm"); } catch (err) { }
                    if (flee) fleeing.add(e.id); else fleeing.delete(e.id);
                }
            }
            let near = Infinity;
            for (const p of players) { try { if (p.dimension.id === e.dimension.id) near = Math.min(near, Math.hypot(p.location.x - e.location.x, p.location.y - e.location.y, p.location.z - e.location.z)); } catch (err) { } }
            if (ap.shouldDespawn(now - firstSeen.get(e.id), false, near))
                api.request("pokemon.despawn", { entity: e.id }).catch(() => { });   // refused while it is owned, battling or being caught
        } catch (err) { }   // gone while it was asked about
    }
    for (const id of firstSeen.keys()) if (!alive.has(id)) { firstSeen.delete(id); fleeing.delete(id); }
}
let ticking = false;
system.runInterval(() => {
    if (ticking || !api.connected) return;
    ticking = true;
    tickHerds().catch(warn("herds")).finally(() => { ticking = false; });
}, 20);
// retainAlphaStatus off: an alpha of this pack's is one no more once caught, and keeps the Alpha Mark
export async function captured({ entity, player, pid, box, slot }) {
    if (ap.SETTINGS.retainAlphaStatus || !ours.has(entity)) return;
    const ref = pid !== undefined && pid !== null ? { owner: player, pid } : { owner: player, box, slot };
    const now = await api.request("pokemon.get", ref);
    if (now.alpha) await api.request("pokemon.edit", { ...ref, set: { alpha: false } });
}
api.on("pokemon.captured", (event) => { captured(event).catch(warn("captured")); });

// --- the dens world generation placed ---------------------------------------------------------------------------------------
// an Alpha Spawner world generation placed gets no scheduled tick, so the chunks near the players are looked through
// for them (ground_fit.js) and each found is ticked every 40 ticks as the block's own tick would, till it has spawned
const spawners = new Map();
watchBlocks(["cobblemon:alpha_spawner"], (block) => { spawners.set(`${block.dimension.id} ${block.location.x} ${block.location.y} ${block.location.z}`, [block.dimension, block.location]); });
system.runInterval(() => {
    for (const [key, [dim, at]] of spawners) {
        let block;
        try { block = dim.getBlock(at); } catch (e) { }
        if (!block) continue;   // not loaded: kept for when it is
        if (block.typeId !== "cobblemon:alpha_spawner") { spawners.delete(key); continue; }
        spawnerTick(block);
    }
}, 40);
// the ground fitted round each plains den, from the fit markers in its plinth (ground_fit.js)
watchFits("cobblemon:den_fit", AP_DEN_FITS);

// --- commands, the block and the settings ---------------------------------------------------------------------------------
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry, blockComponentRegistry }) => {
    try { blockComponentRegistry.registerCustomComponent("cobblemonalphas:alpha_spawner", { onTick({ block }) { spawnerTick(block); } }); }
    catch (e) { console.warn(`[cobblemonalphas] block: ${e}`); }
    try {
        // SpawnAlphaCommand: an alpha by its species, or "random" (a surface one), where the player stands
        registry.registerCommand({ name: `${ns}:alphaspawn`, description: "Alpha Project: spawns an alpha, with its herd or without, where you stand",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: CustomCommandParamType.String, name: "pokemon" }, { type: CustomCommandParamType.Boolean, name: "spawnHerd" }] },
        (origin, name, herd) => {
            const player = origin.sourceEntity?.typeId === "minecraft:player" ? origin.sourceEntity : null;
            if (!player) return bad("Source player not found!");
            const key = String(name).toLowerCase() === "random" ? ap.randomAlpha() : ap.alphaNamed(name);
            if (!key) return bad("Alpha not found!");
            const at = { x: Math.trunc(player.location.x), y: Math.trunc(player.location.y), z: Math.trunc(player.location.z) };
            system.run(() => { spawnAlpha(key, player.dimension.id, at, herd).catch(warn("alphaspawn")); });
            return ok("");
        });
    } catch (e) { console.warn(`[cobblemonalphas] commands: ${e}`); }
});
system.run(() => { try { ap.loadSettings(); } catch (e) { } });   // the saved settings
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id === `${ns}:alpha_project_config`) {
        // the settings: "/scriptevent <namespace>:alpha_project_config [setting [value] | reset [setting]]"
        const said = ap.configure(message);
        try { sourceEntity?.sendMessage?.(said); } catch (e) { }
        console.warn(`[cobblemonalphas] ${said}`);
    } else if (id === `${ns}:alpha_project_spawn`) {
        // a test hook: one timed spawn round now, as if the countdown had run out (the chance and the spot as they fall)
        attemptSpawn().then((spawned) => console.warn(`[cobblemonalphas] spawn round: ${spawned ? "spawned" : "nothing"}`), warn("spawn round"));
    }
});
