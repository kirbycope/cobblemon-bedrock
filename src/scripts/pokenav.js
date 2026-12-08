/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not
 * distributed with this file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Cobblemon PokeNav: a modified version of Cobblemon PokeNav 2.4.4 by gatekeep06 (https://github.com/gatekeep06/Cobblenav,
 * Copyright (c) 2024 gatekeep06), ported from Java to Bedrock's scripting API. It is not the official mod; the licence
 * and notice are in POKENAV_LICENSE.txt.
 *
 * - A PokeNav (any of the nineteen) opens its Location screen (PokenavOS "Lite": Location is the one app it runs, so
 *   it opens at once rather than on a menu of one): what may spawn about the player, by bucket (the boss bucket last,
 *   the rest by weight), each spawn's chance within its bucket or, with Apply Bucket Chance, its real chance, sorted
 *   either way. A spawn's page tells its level, bucket, weight, id, position type and the conditions and
 *   anti-conditions it has, which stay hidden ("Not Enough Knowledge") until the spawn is in the player's catalogue
 *   (hideConditionsOfUnknownSpawns). Looking at a Poke Snack within reach, the screen shows the snack's area and draw
 *   instead (checkFixedAreaSpawns).
 * - Find on a spawn's page searches the wild Pokemon of that species and form within searchAreaWidth by
 *   searchAreaHeight about the player and shows the best (BestPokemonFinder: shiny 10, 1 to 6 perfect stats 1 to 6, a
 *   hidden ability 1, an egg move 1; the nearest of those rated highest), with its level, perfect stats, type, ability
 *   (marked ! when hidden) and egg move. "Let's track it down!" points the way to it over the hotbar with its distance
 *   (TrackArrowOverlay) until it is gone; opening a PokeNav again ends the tracking.
 * - A PokeFinder held in either hand shows the radar over the hotbar (PokefinderOverlay): the heading and coordinates,
 *   and the Pokemon within 64 blocks each way that the player's filters pass, nearest first, each with the way to it
 *   from where the player faces. Used, it opens its filters: names, Pokemon properties, labels, EV yield, uncaught,
 *   size, any one passing (PokefinderSettings), and "Ignore owned & pastured Pokemon".
 * - The FishingNav (used without a Poke Rod in the other hand, or sneaking) shows what may bite where the bobber is, or
 *   where the player stands, each spawn's chance of coming on a reel (its share of its bucket, the bucket's share by the
 *   rod's lure and Luck of the Sea, and the 85% that a reel brings a Pokemon), by bucket.
 * - The catalogue (SpawnDataCatalogue): a spawn joins it when the player meets its Pokemon in battle, when it spawns
 *   about the player, or when the player fishes it up. "/cobblemon:pokenav catalogue <player> grant|revoke id <id> |
 *   species <species> | all", and "list".
 * - The settings are the mod's server config: "/scriptevent cobblemon:pokenav_config" lists them, "<setting> <value>"
 *   sets one, "reset" puts them back.
 */
import { world, system, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { PN_LABELS } from "./pokenav_data.js";

// --- the items --------------------------------------------------------------------------------------------------------
export const COLOURS = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green", "cyan", "light_blue",
    "blue", "purple", "magenta", "pink"];
export const POKENAVS = ["base", ...COLOURS, "gholdengo", "wanderer"].map((m) => `cobblenav:pokenav_item_${m}`);
export const POKEFINDERS = ["black", "blue", "green", "pink", "red", "white", "yellow"].map((c) => `cobblenav:pokefinder_item_${c}`);
export const FISHINGNAV = "cobblenav:fishingnav_item";
export const OLD_POKENAV = "cobblenav:pokenav_item_old";
export const isPokenav = (id) => POKENAVS.includes(id);
export const isPokefinder = (id) => POKEFINDERS.includes(id);

// --- the settings (CobblenavConfig) -------------------------------------------------------------------------------------
export const FEATURE_WEIGHTS = { shiny: 10, perfectIvsRates: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 }, hiddenAbility: 1, eggMove: 1 };
const config = makeSettings("PokeNav", "cobblemon:pokenav_config", {
    hideUnknownPokemon: false,             // a spawn of a species the Pokedex has not registered shows as ???
    hideConditionsOfUnknownSpawns: true,   // a spawn's conditions show once it is in the catalogue
    hideNaturalBlockConditions: true,      // the natural preset's base blocks are left out of the conditions
    percentageForKnownHerd: 0.5,           // a herd is known when this share of its Pokemon is registered
    syncLabelsWithClient: true,            // the PokeFinder's label filter has the species' labels to go on
    syncEvYieldWithClient: true,           // and its EV yield filter the EV yields
    searchAreaWidth: 128,                  // the Finder's search, about the player
    searchAreaHeight: 128,
    pokemonFeatureWeights: FEATURE_WEIGHTS,
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// the mod's English text (assets/cobblenav/lang/en_us.json)
export const TEXT = {
    nav: "PokéNav", finder: "PokéFinder", fishing: "FishingNav", location: "Location",
    unknownBiome: "Unknown Biome", applyBucket: "Apply Bucket Chance", empty: "There doesn't seem to be anyone living here",
    snack: "PokéSnack effect taken into account!", newly: "Newly catalogued spawns: %s", unknown: "???", notEnough: "Not Enough Knowledge",
    find: "Let's track it down!", noEggMove: "No Egg Move", notFound: "No luck finding anything", distance: "%s Blocks",
    finderAdded: "Pokémon added to PokéFinder", herd: "%s Herd", yes: "Yes", no: "No",
    ignoreOwned: "Ignore owned & pastured Pokémon", ignoreOwnedHelp: "Hides Pokémon that belong to a player from the radar",
    result: "Result", rarity: "Rarity", conditions: "Conditions", anticonditions: "Anti-Conditions",
    finderHelp: "The finder screen shows the best Pokémon in the area. Pokémon are ranked by the number of perfect stats, the presence of a hidden ability and egg move, and whether they are shiny. If there is no Pokémon on the screen, then there are none in the area.",
    locationHelp: "The location screen displays all possible Pokémon that can spawn in your area, separated by buckets.",
};
export const FILTERS = {
    name: { label: "Translated Pokémon Names", icon: "pokefinder_name" },
    properties: { label: "Pokémon Properties", icon: "pokefinder_pokemon_properties" },
    label: { label: "Pokémon Labels", icon: "pokefinder_label" },
    ev: { label: "EV Yield", icon: "pokefinder_ev_yield" },
    uncaught: { label: "Uncaught Pokémon", icon: "pokefinder_uncaught" },
    size: { label: "Pokémon Size (e.g. >1.2, 0.5-0.8)", icon: "pokefinder_size" },
};
export const EV_STATS = [["hp", "HP"], ["atk", "ATK"], ["def", "DEF"], ["spa", "SPA"], ["spd", "SPD"], ["spe", "SPE"]];
export const ICONS = "textures/ui/cobblemon/pokenav";
const MOONS = ["Full Moon", "Waning Gibbous", "Third Quarter", "Waning Crescent", "New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous"];

// main.js's spawn tables and helpers (init)
let io = null;
export function init(deps) { io = deps; byEntity = null; allIds = null; }

// --- the spawn details ---------------------------------------------------------------------------------------------------
// Cobblemon's spawn detail ids, every one the port's tables carry (SpawnDataHelper.spawnDetailIds), and each species'
// (spawnDetailIdBySpecies, by the species' name as a spawn writes it: pikachu)
let allIds = null, idsBySpecies = null, byEntity = null;
export const speciesKey = (entity) => String(entity ?? "").replace(/^[^:]*:/, "").replace(/^p\d+_/, "");
function tables() { return [io.WORLD_SPAWNS, io.SPECIAL_SPAWNS, io.FISHING_SPAWNS, io.SNACK_SPAWNS].filter(Boolean); }
export function spawnDetailIds() {
    if (!allIds) {
        allIds = new Set(); idsBySpecies = new Map();
        for (const table of tables()) for (const sp of table) {
            if (!sp.id) continue;
            allIds.add(sp.id);
            const k = speciesKey(sp.entity);
            if (!idsBySpecies.has(k)) idsBySpecies.set(k, new Set());
            idsBySpecies.get(k).add(sp.id);
        }
    }
    return allIds;
}
export function idsOfSpecies(species) { spawnDetailIds(); return [...(idsBySpecies.get(String(species ?? "").toLowerCase()) ?? [])]; }
// the natural and special spawns of an entity, for telling which of them a wild one that came about a player is
function spawnsOfEntity(typeId) {
    if (!byEntity) {
        byEntity = new Map();
        for (const sp of [...(io.WORLD_SPAWNS ?? []), ...(io.SPECIAL_SPAWNS ?? [])]) {
            if (!sp.id) continue;
            if (!byEntity.has(sp.entity)) byEntity.set(sp.entity, []);
            byEntity.get(sp.entity).push(sp);
        }
    }
    return byEntity.get(typeId) ?? [];
}

// --- the catalogue (SpawnDataCatalogue) -----------------------------------------------------------------------------------
// a player's catalogued spawn ids, comma separated, kept in pieces under a dynamic property's length
export const CATALOGUE = "cobblenav:catalogue", NEWLY = "cobblenav:newly", PIECE = 30000;
export function readCatalogue(player) {
    let text = "";
    for (let n = 0; ; n++) {
        const piece = player.getDynamicProperty(`${CATALOGUE}_${n}`);
        if (typeof piece !== "string") break;
        text += piece;
    }
    return new Set(text ? text.split(",") : []);
}
export function writeCatalogue(player, ids) {
    const text = [...ids].sort().join(",");
    let n = 0;
    for (let at = 0; at < text.length; at += PIECE, n++) player.setDynamicProperty(`${CATALOGUE}_${n}`, text.slice(at, at + PIECE));
    for (; player.getDynamicProperty(`${CATALOGUE}_${n}`) !== undefined; n++) player.setDynamicProperty(`${CATALOGUE}_${n}`, undefined);
}
// catalogue(ids): the ids that were not there, now added
export function catalogue(player, ids) {
    const have = readCatalogue(player), added = [...new Set(ids)].filter((id) => id && !have.has(id));
    if (!added.length) return [];
    for (const id of added) have.add(id);
    writeCatalogue(player, have);
    player.setDynamicProperty(NEWLY, (Number(player.getDynamicProperty(NEWLY)) || 0) + added.length);
    return added;
}
export function uncatalogue(player, ids) {
    const have = readCatalogue(player), gone = [...new Set(ids)].filter((id) => have.delete(id));
    if (gone.length) writeCatalogue(player, have);
    return gone;
}
// /pokenav catalogue <player> grant|revoke id <id>|species <species>|all, and list (CatalogueCommand). A grant by id
// takes only an id the spawn tables have; one by species, its spawns
export function catalogueCommand(players, action, what, value) {
    const v = String(value ?? "").trim();
    if (action === "list") return players.map((p) => `${p.name}\n------\n${[...readCatalogue(p)].join(", ")}\n------`).join("\n");
    if (what !== "all" && !v) return null;
    const ids = what === "all" ? [...spawnDetailIds()] : what === "species" ? idsOfSpecies(v) : spawnDetailIds().has(v) || action === "revoke" ? [v] : [];
    let changed = 0;
    for (const p of players) {
        if (action === "grant") changed += catalogue(p, ids).length;
        else if (what === "all") { changed += readCatalogue(p).size; writeCatalogue(p, new Set()); }
        else changed += uncatalogue(p, ids).length;
    }
    return `${action === "grant" ? "Catalogued" : "Removed"} ${changed} spawn(s) for ${players.length} player(s)`;
}
// the spawn a Pokemon came by, kept on it (SpawnDetailIdPropertyType), and catalogued for the player it came about
export const DETAIL = "cobblenav:detail";
export function markSpawn(pokemon, sp, player) {
    if (!sp?.id) return;
    try { pokemon.setDynamicProperty(DETAIL, sp.id); } catch (e) { }
    if (player?.isValid) catalogue(player, [sp.id]);
}
// a wild Pokemon that spawned by Bedrock's spawn rules: the spawn Cobblemon drew for it (known), or else the spawn of its
// species and form whose conditions hold where it stands, drawn by weight, is its spawn; the nearest player within the
// spawning zone's reach is its cause
export const CAUSE_RANGE = 96;
export function onWildSpawn(entity, known) {
    if (!entity?.isValid || entity.getDynamicProperty(DETAIL) !== undefined || io.isOwned(entity)) return;
    let sp = known;
    if (!sp) {
        const aspect = io.aspectOf(entity);
        const fits = spawnsOfEntity(entity.typeId).filter((s) => (s.event ? s.event === `cobblemon:spawn_form_${aspect}` : true) && io.allowedAt(s, entity));
        if (!fits.length) return;
        let roll = Math.random() * fits.reduce((n, s) => n + s.weight, 0);
        sp = fits[0];
        for (const f of fits) { roll -= f.weight; if (roll <= 0) { sp = f; break; } }
    }
    let player;
    try { player = entity.dimension.getPlayers({ location: entity.location, maxDistance: CAUSE_RANGE, closest: 1 })[0]; } catch (e) { }
    markSpawn(entity, sp, player);
}
// PokemonEncounteredEvent: a battle with a wild Pokemon catalogues the spawn it came by
export function onEncounter(player, entity) {
    let id;
    try { id = entity?.getDynamicProperty(DETAIL); } catch (e) { }
    if (typeof id === "string" && player?.isValid) catalogue(player, [id]);
}

// --- the spawns about a player (SpawnDataHelper) --------------------------------------------------------------------------
// the bucket order the Location screen offers (RequestLocationScreenInitDataHandler): the boss bucket last, the rest by
// weight, greatest first
export function bucketsOrdered(buckets) {
    return Object.entries(buckets).sort((a, b) => (a[0] === "boss") - (b[0] === "boss") || b[1] - a[1]).map(([k]) => k);
}
// calculateWeightedBuckets: each bucket's share of the weights, as a fraction
export function bucketShares(buckets) {
    const total = Object.values(buckets).reduce((a, b) => a + b, 0) || 1;
    return Object.fromEntries(Object.entries(buckets).map(([k, w]) => [k, w / total]));
}
// the spawns of one bucket that may come at any of the sampled spots: [{ pool, here }], each spawn at the greatest
// weight it has at any of them (weightOf(sp, here)); a spawn detail is its id, a herd's members together, its weight
// theirs summed. Each with its chance in the bucket, in percent (getProbabilities)
export function weighSpawns(samples, bucket, weightOf) {
    const best = new Map();
    for (const { pool, here } of samples) for (const sp of pool) {
        if (sp.bucket !== bucket || (io && !io.POKEMON?.[sp.entity])) continue;
        const w = weightOf(sp, here);
        if (!(w > 0)) continue;
        if (!(best.get(sp) >= w)) best.set(sp, w);
    }
    const details = new Map();
    for (const [sp, w] of best) {
        const key = sp.id ?? `${sp.entity}|${sp.event ?? ""}`;
        const d = details.get(key) ?? { id: sp.id, members: [], weight: 0 };
        if (!d.members.includes(sp)) d.members.push(sp);
        d.weight += w;
        details.set(key, d);
    }
    const total = [...details.values()].reduce((s, d) => s + d.weight, 0);
    return [...details.values()].map((d) => ({ ...d, sp: d.members[0], herd: d.members.length > 1 || !!d.members[0].herd, chance: total ? (d.weight / total) * 100 : 0 }));
}
// Sorting: by chance, ascending or not; equal chances by name
export function sortSpawns(list, ascending, nameOf = (d) => d.sp.entity) {
    return [...list].sort((a, b) => (ascending ? a.chance - b.chance : b.chance - a.chance) || String(nameOf(a)).localeCompare(String(nameOf(b))));
}
export function percent(p) {
    if (!(p > 0)) return "0%";
    return `${p >= 10 ? p.toFixed(1) : p >= 0.01 ? p.toFixed(2) : p.toPrecision(2)}%`;
}
// whether a spawn's result is known to a player (PokemonSpawnResultData, PokemonHerdSpawnResultData): its species
// registered in the Pokedex, a herd when percentageForKnownHerd of its species are
export function isKnown(detail, statusOf, s = SETTINGS) {
    const species = [...new Set(detail.members.map((m) => m.entity))];
    const known = species.filter((t) => statusOf(t) > 0).length;
    return detail.herd && species.length > 1 ? known / species.length >= s.percentageForKnownHerd : known > 0;
}
// the conditions a spawn shows (ConditionCollectors), from what its entry carries: its own and its anti-conditions
const words = (id) => String(id).replace(/^[^:]*:/, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
function biomeWords(filter, out = { yes: [], no: [] }, negate = false) {
    if (!filter) return out;
    for (const k of ["any_of", "all_of"]) if (filter[k]) for (const f of [].concat(filter[k])) biomeWords(f, out, negate);
    if (filter.none_of) for (const f of [].concat(filter.none_of)) biomeWords(f, out, !negate);
    if (filter.test === "has_biome_tag") {
        const neg = (filter.operator === "!=" || filter.operator === "not") !== negate;
        const list = neg ? out.no : out.yes;
        const w = words(filter.value);
        if (!list.includes(w)) list.push(w);
    }
    return out;
}
function range(lo, hi) { return lo !== undefined && hi !== undefined ? `${lo}-${hi}` : lo !== undefined ? `>= ${lo}` : `<= ${hi}`; }
export function conditionLines(sp, s = SETTINGS) {
    const own = [], anti = [], b = biomeWords(sp.biome);
    if (b.yes.length) own.push(`Biomes: ${b.yes.join(", ")}`);
    if (b.no.length) anti.push(`Biomes: ${b.no.join(", ")}`);
    const nb = biomeWords(sp.notBiome);
    if (nb.yes.length) anti.push(`Biomes: ${nb.yes.join(", ")}`);
    const structures = [...(sp.village || sp.fishVillage ? ["Village"] : []), ...(sp.mansion ? ["Woodland Mansion"] : []),
        ...[...(sp.structures ?? []), ...(sp.fishStructures ?? []), ...(sp.vanilla ?? [])].map((x) => words(String(x).split("/").pop()))];
    if (structures.length) own.push(`Structures: ${structures.join(", ")}`);
    if (sp.notVillage) anti.push("Structures: Village");
    if (sp.pos && sp.pos !== "grounded") own.push(`Fluid: ${sp.pos === "lava" ? "Lava" : "Water"}`);
    if (sp.minY !== undefined || sp.maxY !== undefined) own.push(`Height: ${range(sp.minY, sp.maxY)}`);
    if (sp.minX !== undefined) own.push(`x: ${range(sp.minX, undefined)}`);
    if (sp.maxX !== undefined) own.push(`x: ${range(undefined, sp.maxX)}`);
    if (sp.minLight !== undefined || sp.maxLight !== undefined) own.push(`Light: ${range(sp.minLight ?? 0, sp.maxLight ?? 15)}`);
    if (sp.minSkyLight !== undefined || sp.maxSkyLight !== undefined) own.push(`Sky Light: ${range(sp.minSkyLight ?? 0, sp.maxSkyLight ?? 15)}`);
    if (sp.canSeeSky !== undefined) own.push(`Under Open Sky: ${sp.canSeeSky ? TEXT.yes : TEXT.no}`);
    if (sp.timeRange) own.push(`Time Period: ${[].concat(sp.timeRange).map(words).join(", ")}`);
    if (sp.isRaining !== undefined) own.push(`Weather: ${sp.isRaining ? "Raining" : "Clear"}`);
    if (sp.moonPhase !== undefined) {
        const phases = String(sp.moonPhase).split(",").flatMap((part) => { const [a, z] = part.split("-").map(Number); return z === undefined ? [a] : Array.from({ length: z - a + 1 }, (_, i) => a + i); });
        own.push(`Moon Phase: ${phases.map((p) => MOONS[p] ?? p).join(", ")}`);
    }
    if (sp.isSlimeChunk !== undefined) own.push(`Slime Chunk: ${sp.isSlimeChunk ? TEXT.yes : TEXT.no}`);
    if (sp.minLureLevel !== undefined || sp.maxLureLevel !== undefined) own.push(`Lure Level: ${range(sp.minLureLevel, sp.maxLureLevel)}`);
    if (sp.bait) own.push(`Bait: ${words(sp.bait)}`);
    if (sp.rodType) own.push(`Rod Type: ${[].concat(sp.rodType).map(words).join(", ")}`);
    const near = sp.near ?? sp.fishNear;
    if (near?.length) own.push(`Nearby Blocks: ${near.slice(0, 6).map(words).join(", ")}${near.length > 6 ? ", ..." : ""}`);
    // the natural preset's base blocks are what any ground is (hideNaturalBlockConditions); a spawn's own base blocks show
    if (sp.base?.length && !(s.hideNaturalBlockConditions && sp.base.length > 12)) own.push(`Base Blocks: ${sp.base.slice(0, 6).map(words).join(", ")}${sp.base.length > 6 ? ", ..." : ""}`);
    for (const [mult, cond] of sp.wm ?? []) {
        const when = [cond.isThundering ? "Thundering" : null, cond.isPokeSnack ? "Poké Snack" : null, cond.timeRange ? words(cond.timeRange) : null,
            cond.isRaining ? "Raining" : null, cond.minLureLevel !== undefined ? `Lure Level ${cond.minLureLevel}+` : null].filter(Boolean);
        if (when.length) own.push(`Weight x${mult}: ${when.join(", ")}`);
    }
    return { own, anti };
}

// --- the Finder (BestPokemonFinder) ---------------------------------------------------------------------------------------
export const perfectIvs = (ivs) => Object.values(ivs ?? {}).filter((v) => v === 31).length;
// getEggMoveName: the first of its moves that is one of the form's egg moves and none of its level-up or evolution moves
export function eggMoveOf(moves, info, evolutionMoves = []) {
    const notEgg = new Set([...(info?.learnset ?? []).map((m) => (Array.isArray(m) ? m[1] : m)), ...evolutionMoves]);
    return (moves ?? []).find((m) => (info?.egg ?? []).includes(m) && !notEgg.has(m));
}
export function rate(f, weights = SETTINGS.pokemonFeatureWeights) {
    let r = 0;
    if (f.shiny) r += weights.shiny ?? 0;
    r += Number(weights.perfectIvsRates?.[f.stars] ?? 0);
    if (f.hidden) r += weights.hiddenAbility ?? 0;
    if (f.eggMove) r += weights.eggMove ?? 0;
    return r;
}
// the nearest of those rated highest
export function selectBest(found, weights = SETTINGS.pokemonFeatureWeights) {
    let max = 0;
    for (const f of found) { f.rating = rate(f, weights); max = Math.max(max, f.rating); }
    return found.filter((f) => f.rating >= max).sort((a, b) => a.distance - b.distance)[0] ?? null;
}
// the wild Pokemon of a species (and the form a spawn names) in the search area about a player, rated
export function findBest(player, typeId, aspect) {
    const w = SETTINGS.searchAreaWidth, h = SETTINGS.searchAreaHeight, p = player.location;
    let entities = [];
    try { entities = player.dimension.getEntities({ type: typeId, location: { x: p.x - w / 2, y: p.y - h / 2, z: p.z - w / 2 }, volume: { x: w, y: h, z: w } }); } catch (e) { }
    const found = entities.filter((e) => e.isValid && !io.isOwned(e) && (!aspect || io.aspectOf(e) === aspect)).map((e) => {
        const f = io.features(e);
        return { entity: e, ...f, distance: Math.hypot(e.location.x - p.x, e.location.y - p.y, e.location.z - p.z) };
    });
    return selectBest(found);
}

// --- tracking (TrackArrowOverlay) ------------------------------------------------------------------------------------------
const tracking = new Map();   // player id: the tracked entity
export function track(player, entity) { tracking.set(player.id, entity); }
export function stopTracking(player) { return tracking.delete(player.id); }
export function trackedBy(player) { return tracking.get(player.id); }
// the way to a point from where the player faces, as an arrow: Minecraft's yaw is 0 facing south and grows turning right
export const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
export function relativeAngle(from, to, yaw) {
    const target = (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;
    let rel = (target - yaw) % 360;
    if (rel > 180) rel -= 360;
    if (rel <= -180) rel += 360;
    return rel;
}
export function arrowTo(from, to, yaw) { return ARROWS[((Math.round(relativeAngle(from, to, yaw) / 45) % 8) + 8) % 8]; }
export function heading(yaw) { return ["S", "SW", "W", "NW", "N", "NE", "E", "SE"][((Math.round(yaw / 45) % 8) + 8) % 8]; }
export function trackLine(player) {
    const e = tracking.get(player.id);
    if (!e) return null;
    if (!e.isValid || e.dimension.id !== player.dimension.id) { tracking.delete(player.id); return null; }
    const p = player.location, at = e.location, d = Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z);
    const dy = at.y - p.y, up = dy > 3 ? " (above)" : dy < -3 ? " (below)" : "";
    return `${arrowTo(p, at, player.getRotation().y)} ${TEXT.distance.replace("%s", Math.floor(d))}${up}`;
}

// --- the PokeFinder (PokefinderSettings and its filters) ----------------------------------------------------------------
export const FINDER_SETTINGS = "cobblenav:pokefinder";
export const RADIUS = 128;   // PokefinderOverlay: AABB.ofSize(pos, 128, 128, 128)
export function finderSettings(player) {
    let s;
    try { s = JSON.parse(player.getDynamicProperty(FINDER_SETTINGS) ?? "null"); } catch (e) { }
    return s && Array.isArray(s.filters) ? s : { filters: [], ignoreOwned: false };
}
export function saveFinderSettings(player, s) { player.setDynamicProperty(FINDER_SETTINGS, JSON.stringify(s)); }
// SizeFilter.parse: a comma separated list of ranges: 0.8-1.2, >1.2, >=1.2, <0.8, <=0.8, or 1.5 exactly
export function parseSizes(value) {
    const out = [];
    for (const token of String(value ?? "").split(",").map((t) => t.trim()).filter(Boolean)) {
        const c = token.replace(/ /g, ""), num = (t) => (t !== "" && Number.isFinite(Number(t)) ? Number(t) : null);
        let r = null;
        if (c.startsWith(">=")) { const n = num(c.slice(2)); if (n !== null) r = [n, Infinity]; }
        else if (c.startsWith(">")) { const n = num(c.slice(1)); if (n !== null) r = [n + 0.0001, Infinity]; }
        else if (c.startsWith("<=")) { const n = num(c.slice(2)); if (n !== null) r = [0, n]; }
        else if (c.startsWith("<")) { const n = num(c.slice(1)); if (n !== null) r = [0, n - 0.0001]; }
        else if (c.indexOf("-", 1) > 0) {
            const i = c.indexOf("-", 1), a = num(c.slice(0, i)), b = num(c.slice(i + 1));
            if (a !== null && b !== null) r = [Math.min(a, b), Math.max(a, b)];
        } else { const n = num(c); if (n !== null) r = [n - 0.005, n + 0.005]; }
        if (r) out.push(r);
    }
    return out;
}
const listOf = (v) => String(v ?? "").split(",").map((t) => t.trim()).filter(Boolean);
export function filterActive(f) {
    if (f.t === "uncaught") return true;
    if (f.t === "ev") return (f.v ?? []).length > 0;
    if (f.t === "size") return parseSizes(f.v).length > 0;
    if (f.t === "properties") return String(f.v ?? "").trim() !== "";
    return listOf(f.v).length > 0;
}
// a Pokemon as the filters see it: { name, labels, evYield, caught, size, owned, matchesProps(words) }
export function filterTest(f, mon, s = SETTINGS) {
    switch (f.t) {
        case "name": { const names = listOf(f.v); return !names.length || names.some((n) => n.toLowerCase() === String(mon.name).toLowerCase()); }
        case "label": {
            const want = listOf(f.v), have = s.syncLabelsWithClient ? mon.labels ?? [] : [];
            return !want.length || want.every((l) => have.some((x) => x.toLowerCase() === l.toLowerCase()));
        }
        case "properties": { const t = String(f.v ?? "").trim(); return !t || !!mon.matchesProps?.(t.split(/\s+/)); }
        case "ev": { const yields = s.syncEvYieldWithClient ? mon.evYield ?? {} : {}; return (f.v ?? []).every((k) => (yields[k] ?? 0) > 0); }
        case "uncaught": return !mon.caught;
        case "size": { const r = parseSizes(f.v); return !r.length || r.some(([a, b]) => mon.size >= a && mon.size <= b); }
    }
    return true;
}
// any one active filter passing shows a Pokemon; none active shows every one
export function settingsTest(settings, mon, s = SETTINGS) {
    if (settings.ignoreOwned && mon.owned) return false;
    const active = settings.filters.filter(filterActive);
    return !active.length || active.some((f) => filterTest(f, mon, s));
}
export const labelsOf = (typeId) => (PN_LABELS[typeId] ? PN_LABELS[typeId].split(",") : []);
export function filterSummary(f) {
    if (f.t === "uncaught") return "";
    if (f.t === "ev") return (f.v ?? []).map((k) => EV_STATS.find(([s]) => s === k)?.[1] ?? k).join(", ");
    return String(f.v ?? "");
}
// the radar: the Pokemon within its box that the filters pass, nearest first
export const RADAR_SHOWN = 4;
const seen = new Map();   // player id: the ids the radar showed, for the ping when a new one comes into it
export function radarLines(player) {
    const s = finderSettings(player), p = player.location, r = RADIUS / 2, yaw = player.getRotation().y;
    let entities = [];
    try { entities = player.dimension.getEntities({ families: ["pokemon"], location: { x: p.x - r, y: p.y - r, z: p.z - r }, volume: { x: RADIUS, y: RADIUS, z: RADIUS } }); } catch (e) { }
    const shown = entities.filter((e) => e.isValid && io.POKEMON[e.typeId] && settingsTest(s, io.monView(player, e)))
        .map((e) => ({ e, d: Math.hypot(e.location.x - p.x, e.location.y - p.y, e.location.z - p.z) })).sort((a, b) => a.d - b.d);
    const before = seen.get(player.id) ?? new Set(), now = new Set(shown.map(({ e }) => e.id));
    if ([...now].some((id) => !before.has(id)) && before.size + now.size > 0 && seen.has(player.id)) { try { player.playSound("note.pling", { volume: 0.3, pitch: 2 }); } catch (e) { } }
    seen.set(player.id, now);
    const head = `${TEXT.finder} ${heading(yaw)}  ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`;
    return [head, ...shown.slice(0, RADAR_SHOWN).map(({ e, d }) => `${arrowTo(p, e.location, yaw)} ${io.POKEMON[e.typeId].name} ${Math.floor(d)}`)];
}
export function forgetRadar(player) { seen.delete(player.id); }

// --- the screens ------------------------------------------------------------------------------------------------------------
// a form, shown again a second later while the player is busy in another screen
// a percentage in a form's text, where % starts a format and %% shows one
const fp = (p) => percent(p).replace("%", "%%");
export function show(player, form, then, busy = 0) {
    form.show(player).then((r) => {
        if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy && busy < 10) {
            system.runTimeout(() => { if (player.isValid) show(player, form, then, busy + 1); }, 20);
            return;
        }
        then(r);
    }).catch((e) => console.warn(`[cobblemon] PokeNav: ${e}`));
}
export const PREFS = "cobblenav:prefs";
function prefs(player) {
    let p;
    try { p = JSON.parse(player.getDynamicProperty(PREFS) ?? "null"); } catch (e) { }
    return { bucket: "common", ascending: false, applyBucket: false, ...(p ?? {}) };
}
function savePrefs(player, p) { player.setDynamicProperty(PREFS, JSON.stringify(p)); }
const nameOf = (d, known) => (known ? (d.herd ? TEXT.herd.replace("%s", io.POKEMON[d.sp.entity]?.name ?? "") : io.POKEMON[d.sp.entity]?.name ?? d.sp.entity) : TEXT.unknown);
const iconOf = (d, known) => (known ? `textures/ui/cobblemon/types/${io.POKEMON[d.sp.entity]?.types?.[0] ?? "normal"}` : undefined);

// the PokeNav used: tracking ends; the Location screen opens, on the Poke Snack looked at if there is one
export function usePokenav(player) {
    if (stopTracking(player)) return;
    let snack;
    try { const hit = player.getBlockFromViewDirection({ maxDistance: 5 }); if (hit?.block?.typeId === "cobblemon:poke_snack") snack = hit.block; } catch (e) { }
    openLocation(player, snack);
}
export function openLocation(player, snack) {
    const p = prefs(player), buckets = snack ? io.SNACK_BUCKETS : io.BUCKETS, order = bucketsOrdered(buckets);
    if (!order.includes(p.bucket)) p.bucket = order[0];
    const samples = io.locationSamples(player, snack);
    const shares = bucketShares(buckets), share = shares[p.bucket] ?? 0;
    const statusOf = (t) => io.dexStatus(player, t);
    const list = sortSpawns(weighSpawns(samples, p.bucket, io.locationWeight).map((d) => ({ ...d, known: !SETTINGS.hideUnknownPokemon || isKnown(d, statusOf) })),
        p.ascending, (d) => nameOf(d, d.known));
    const shown = (d) => (p.applyBucket ? d.chance * share : d.chance);
    const newly = Number(player.getDynamicProperty(NEWLY)) || 0;
    if (newly) player.setDynamicProperty(NEWLY, 0);
    const lines = [`${io.biomeName(player)}`];
    if (snack) lines.push(TEXT.snack);
    lines.push(`Bucket: ${p.bucket} (${fp(share * 100)})`);
    if (newly) lines.push(TEXT.newly.replace("%s", newly));
    if (!list.length) lines.push("", TEXT.empty);
    const form = new ActionFormData().title(`${TEXT.nav}: ${TEXT.location}`).body(lines.join("\n"));
    form.button(`Bucket: ${p.bucket}`, `${ICONS}/button_refresh_button`);
    for (const d of list) form.button(`${nameOf(d, d.known)}\n${fp(shown(d))}`, iconOf(d, d.known));
    form.button(`Sort: ${p.ascending ? "ascending" : "descending"}`, `${ICONS}/button_sort_button_${p.ascending ? "ascending" : "descending"}`);
    form.button(`${TEXT.applyBucket}: ${p.applyBucket ? TEXT.yes : TEXT.no}`);
    form.button("Refresh", `${ICONS}/button_refresh_button`);
    show(player, form, (r) => {
        if (r.canceled) return;
        const k = r.selection;
        if (k === 0) { p.bucket = order[(order.indexOf(p.bucket) + 1) % order.length]; savePrefs(player, p); openLocation(player, snack); return; }
        if (k <= list.length) { openSpawn(player, list[k - 1], { chance: shown(list[k - 1]), bucket: p.bucket }, () => openLocation(player, snack)); return; }
        const c = k - list.length - 1;
        if (c === 0) p.ascending = !p.ascending;
        else if (c === 1) p.applyBucket = !p.applyBucket;
        savePrefs(player, p);
        openLocation(player, snack);
    });
}
// a spawn's page (SpawnDataDetailWidget): its result, rarity, conditions and anti-conditions, and Find
export function openSpawn(player, d, { chance, bucket }, back) {
    const sp = d.sp, known = d.known !== false, info = io.POKEMON[sp.entity];
    const caught = io.dexStatus(player, sp.entity);
    const lines = [`§l${TEXT.result}§r`, `Pokemon: ${nameOf(d, known)}`];
    if (known && sp.level) lines.push(`Level: ${sp.level[0]}-${sp.level[1]}`);
    lines.push(`Encountered: ${caught === 2 ? "Caught" : caught === 1 ? "Seen" : TEXT.no}`);
    lines.push("", `§l${TEXT.rarity}§r`, `Bucket: ${bucket}`, `Chance: ${fp(chance)}`, `Weight: ${Number(d.weight.toFixed(2))}`);
    if (known && d.id) lines.push(`ID: ${d.id}`);
    lines.push(`Position Type: ${sp.pos ?? (io.FISHING_SPAWNS?.includes(sp) ? "fishing" : "grounded")}`);
    const knows = !SETTINGS.hideConditionsOfUnknownSpawns || (d.id && readCatalogue(player).has(d.id));
    const { own, anti } = knows ? conditionLines(sp) : { own: [TEXT.notEnough], anti: [TEXT.notEnough] };
    lines.push("", `§l${TEXT.conditions}§r`, ...(own.length ? own : ["-"]), "", `§l${TEXT.anticonditions}§r`, ...(anti.length ? anti : ["-"]));
    const form = new ActionFormData().title(TEXT.nav).body(lines.join("\n"));
    const acts = [];
    if (known && info) {
        form.button("Find", `${ICONS}/button_find_button`); acts.push(() => openFinder(player, sp, back));
        form.button(`Add to ${TEXT.finder}`, `${ICONS}/button_pokefinder_button`); acts.push(() => { addToFinder(player, info.name); back(); });
    }
    form.button("Back", `${ICONS}/button_back`); acts.push(back);
    show(player, form, (r) => { if (!r.canceled) acts[r.selection]?.(); });
}
// the Finder screen: the best of the species about the player
export function openFinder(player, sp, back) {
    const aspect = sp.event ? sp.event.slice("cobblemon:spawn_form_".length) : null;
    const best = findBest(player, sp.entity, aspect), name = io.POKEMON[sp.entity]?.name ?? sp.entity;
    const form = new ActionFormData().title(TEXT.nav);
    const acts = [];
    if (!best) {
        form.body(`${name}\n\n${TEXT.notFound}`);
    } else {
        const lines = [`${name}  Lv ${best.level}${best.shiny ? "  (Shiny)" : ""}`, `Perfect stats: ${best.stars}`, `Type: ${best.types.join(" / ")}`,
            `Ability: ${best.ability}${best.hidden ? " (!)" : ""}`, `Egg Move: ${best.eggMove ? `${best.eggMoveName} (!)` : TEXT.noEggMove}`,
            TEXT.distance.replace("%s", Math.floor(best.distance))];
        form.body(lines.join("\n"));
        form.button(TEXT.find, `${ICONS}/button_find_button`); acts.push(() => { track(player, best.entity); });
    }
    form.button(`Add to ${TEXT.finder}`, `${ICONS}/button_pokefinder_button`); acts.push(() => { addToFinder(player, name); back?.(); });
    form.button("Back", `${ICONS}/button_back`); acts.push(() => back?.());
    show(player, form, (r) => { if (!r.canceled) acts[r.selection]?.(); });
}
// the Finder's PokeFinder button: the species joins the PokeFinder's name filter
export function addToFinder(player, name) {
    const s = finderSettings(player);
    let f = s.filters.find((x) => x.t === "name");
    if (!f) { f = { t: "name", v: "" }; s.filters.push(f); }
    const names = listOf(f.v);
    if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    f.v = names.join(", ");
    saveFinderSettings(player, s);
    try { player.sendMessage(`§a${TEXT.finderAdded}`); } catch (e) { }
}
// the PokeFinder used (PokefinderScreen): its filters
export function openPokefinder(player) {
    const s = finderSettings(player);
    const form = new ActionFormData().title(TEXT.finder).body("A Pokémon shows on the radar when it passes any of the filters. With none, every Pokémon shows.");
    for (const f of s.filters) form.button(`${FILTERS[f.t]?.label ?? f.t}${filterSummary(f) ? `\n${filterSummary(f)}` : ""}`, `${ICONS}/${FILTERS[f.t]?.icon}`);
    form.button("Add Filter", `${ICONS}/pokefinder_add`);
    form.button(`${TEXT.ignoreOwned}: ${s.ignoreOwned ? TEXT.yes : TEXT.no}`);
    form.button("Clear", `${ICONS}/pokefinder_clear`);
    show(player, form, (r) => {
        if (r.canceled) return;
        const k = r.selection, n = s.filters.length;
        if (k < n) { editFilter(player, k); return; }
        if (k === n) { addFilter(player); return; }
        if (k === n + 1) { s.ignoreOwned = !s.ignoreOwned; saveFinderSettings(player, s); openPokefinder(player); return; }
        if (k === n + 2) { s.filters = []; saveFinderSettings(player, s); openPokefinder(player); }
    });
}
function addFilter(player) {
    const types = Object.keys(FILTERS), form = new ActionFormData().title(TEXT.finder).body("Add Filter");
    for (const t of types) form.button(FILTERS[t].label, `${ICONS}/${FILTERS[t].icon}`);
    show(player, form, (r) => {
        if (r.canceled) { openPokefinder(player); return; }
        const s = finderSettings(player), t = types[r.selection];
        s.filters.push({ t, v: t === "ev" ? [] : "" });
        saveFinderSettings(player, s);
        if (t === "uncaught") openPokefinder(player); else editFilter(player, s.filters.length - 1);
    });
}
function editFilter(player, index) {
    const s = finderSettings(player), f = s.filters[index];
    if (!f) { openPokefinder(player); return; }
    const form = new ModalFormData().title(FILTERS[f.t]?.label ?? f.t);
    if (f.t === "ev") for (const [k, label] of EV_STATS) form.toggle(label, { defaultValue: (f.v ?? []).includes(k) });
    else if (f.t !== "uncaught") form.textField(FILTERS[f.t].label, f.t === "properties" ? "shiny=yes level=10" : f.t === "size" ? ">1.2, 0.5-0.8" : "pikachu, eevee", { defaultValue: String(f.v ?? "") });
    form.toggle("Remove this filter", { defaultValue: false });
    show(player, form, (r) => {
        if (r.canceled) { openPokefinder(player); return; }
        const v = r.formValues ?? [];
        if (v[v.length - 1]) s.filters.splice(index, 1);
        else if (f.t === "ev") f.v = EV_STATS.filter((_, i) => v[i]).map(([k]) => k);
        else if (f.t !== "uncaught") f.v = String(v[0] ?? "").replace(/§/g, "").slice(0, 200);
        saveFinderSettings(player, s);
        openPokefinder(player);
    });
}
// the FishingNav used (FishingnavScreen): what may bite, by bucket
export function openFishingnav(player) {
    const ctx = io.fishingContext(player);
    if (!ctx) return;
    const lines = [ctx.rod ? `Rod: ${ctx.rodName}` : "No Poké Rod", ctx.bait ? `Bait: ${ctx.baitName}` : null, ctx.bobber ? "At the bobber" : "Where you stand"].filter(Boolean);
    const form = new ActionFormData().title(TEXT.fishing).body(lines.join("\n"));
    const shares = bucketShares(Object.fromEntries(Object.entries(io.FISHING_BUCKETS).map(([b, w]) => [b, Math.pow(w, 1 / ctx.factor)])));
    const statusOf = (t) => io.dexStatus(player, t), entries = [];
    for (const bucket of Object.keys(io.FISHING_BUCKETS)) {
        const list = sortSpawns(weighSpawns([ctx.sample], bucket, ctx.weightOf).map((d) => ({ ...d, known: !SETTINGS.hideUnknownPokemon || isKnown(d, statusOf) })), false);
        form.header(`${bucket} (${fp(shares[bucket] * 100)})`);
        if (!list.length) form.label("-");
        for (const d of list) {
            const chance = d.chance * ctx.pokemonChance * shares[bucket];
            form.button(`${nameOf(d, d.known)}\n${fp(chance)}`, iconOf(d, d.known));
            entries.push([d, chance, bucket]);
        }
    }
    show(player, form, (r) => {
        if (r.canceled) return;
        const [d, chance, bucket] = entries[r.selection] ?? [];
        if (d) openSpawn(player, d, { chance, bucket }, () => openFishingnav(player));
    });
}

// the overlays over the hotbar, four times a second: the tracking arrow, and the radar while a PokeFinder is held
export function tickOverlays() {
    for (const player of world.getPlayers()) {
        try {
            const lines = [];
            const t = trackLine(player);
            if (t) lines.push(t);
            const equip = player.getComponent(EntityComponentTypes.Equippable);
            const hands = [equip?.getEquipment("Mainhand")?.typeId, equip?.getEquipment("Offhand")?.typeId];
            if (hands.some(isPokefinder)) lines.push(...radarLines(player));
            else forgetRadar(player);
            if (lines.length) player.onScreenDisplay.setActionBar(lines.join("\n"));
        } catch (e) { }
    }
}
