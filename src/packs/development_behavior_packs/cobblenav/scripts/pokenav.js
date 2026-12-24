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
 *   about the player, or when the player fishes it up. "/<namespace>:pokenav catalogue <player> grant|revoke id <id> |
 *   species <species> | all", and "list".
 * - The settings are the mod's server config: "/scriptevent <namespace>:pokenav_config" lists them, "<setting> <value>"
 *   sets one, "reset" puts them back.
 *
 * Cobblemon runs in another pack (or the same one, in Cobblemon EX): main.js hands this module what it asks of it through
 * the cobblemon-api (init), the spawns about a player, what may bite, the Pokedex, the species and the wild Pokemon.
 */
import { world, system, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { tr, keyed, join } from "./text.js";
import { PN_BUTTONS, PN_CELLS, ROUTE_TITLE_WIDTH } from "./pn_layout.js";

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
const config = makeSettings("PokeNav", "cobblenav:config", {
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
// a PokeFinder filter's name by the mod's key (ev's is ev_yield)
export const filterLabel = (t) => (FILTERS[t] ? keyed(`gui.cobblenav.pokefinder.filter.${t === "ev" ? "ev_yield" : t}`, FILTERS[t].label) : t);
export const EV_STATS = [["hp", "HP"], ["atk", "ATK"], ["def", "DEF"], ["spa", "SPA"], ["spd", "SPD"], ["spe", "SPE"]];
export const ICONS = "textures/ui/cobblenav";
const MOONS = ["Full Moon", "Waning Gibbous", "Third Quarter", "Waning Crescent", "New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous"];
// the mod's words in the player's language, by its own keys (gui.cobblenav.*), which the port's languages carry
const G = "gui.cobblenav.";
const say = {
    nav: () => keyed("item.cobblenav.pokenav_item", TEXT.nav), finder: () => keyed("item.cobblenav.pokefinder_item", TEXT.finder),
    fishing: () => keyed("item.cobblenav.fishingnav_item", TEXT.fishing), yes: () => keyed(`${G}true`, TEXT.yes), no: () => keyed(`${G}false`, TEXT.no),
    yesNo: (b) => (b ? say.yes() : say.no()),
    moon: (i) => (MOONS[i] ? keyed(`moon.cobblenav.${MOONS[i].toLowerCase().replace(/ /g, "_")}`, MOONS[i]) : String(i)),
    weather: (w) => keyed(`weather.cobblenav.${w === "Raining" ? "rain" : w === "Thundering" ? "thunder" : "clear"}`, w),
    bucket: (b) => keyed(`bucket.cobblenav.${b}`, b),
    // a list of words or messages, ", " between
    list: (items) => join(...items.flatMap((x, i) => (i ? [", ", x] : [x]))),
};
// a condition's line: the mod's label key ("Biomes: ") and its value
const cond = (key, english, ...value) => join(tr(`${G}spawn_data.${key}`, english), ...value);

// what main.js reads through the cobblemon-api (init):
// - species(typeId): { name, types, labels, evYield } of a species, from species.list
// - nearby(player, snack): { biome, snack, buckets, samples, weightOf } (spawn.nearby): samples as [{ pool, here }]
// - fishing(player): null or { rod, rodName, bait, baitName, bobber, factor, pokemonChance, buckets, sample, weightOf } (spawn.fishing)
// - statuses(player, typeIds): a function from a species to its Pokedex status, 0 to 2 (pokedex.get)
// - findBest(player, typeId, aspect): the Finder's best of a species about the player, or null
// - spawnIds(species): every spawn detail id, or one species' (spawn.ids)
// - radar(player): the Pokemon the PokeFinder's radar shows, [{ e, name }], from its last look
let io = null;
export function init(deps) { io = deps; }
// the species' name as a spawn writes it (pikachu)
export const speciesKey = (entity) => String(entity ?? "").replace(/^[^:]*:/, "").replace(/^p\d+_/, "");
const speciesName = (typeId) => io?.species(typeId)?.name ?? typeId;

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
// takes only an id the spawn tables have; one by species, its spawns. allIds and idsOf (async) are the tables' ids
export async function catalogueCommand(players, action, what, value, allIds = () => io.spawnIds(), idsOf = (v) => io.spawnIds(v)) {
    const v = String(value ?? "").trim();
    if (action === "list") return players.map((p) => `${p.name}\n------\n${[...readCatalogue(p)].join(", ")}\n------`).join("\n");
    if (what !== "all" && !v) return null;
    const ids = what === "all" ? await allIds() : what === "species" ? await idsOf(v.toLowerCase()) : action === "revoke" || (await allIds()).includes(v) ? [v] : [];
    let changed = 0;
    for (const p of players) {
        if (!p.isValid) continue;
        if (action === "grant") changed += catalogue(p, ids).length;
        else if (what === "all") { changed += readCatalogue(p).size; writeCatalogue(p, new Set()); }
        else changed += uncatalogue(p, ids).length;
    }
    return `${action === "grant" ? "Catalogued" : "Removed"} ${changed} spawn(s) for ${players.length} player(s)`;
}
// the spawn a Pokemon came by, kept on it (SpawnDetailIdPropertyType), and catalogued for the player it came about
export const DETAIL = "cobblenav:detail";
export function markSpawn(pokemon, id, player) {
    if (!id) return;
    try { pokemon?.setDynamicProperty(DETAIL, id); } catch (e) { }
    if (player?.isValid) catalogue(player, [id]);
}
// a wild Pokemon's spawn comes about the player the event names, or the nearest within the spawning zone's reach
export const CAUSE_RANGE = 96;
export function causeOf(entity, player) {
    if (player?.isValid) return player;
    try { return entity.dimension.getPlayers({ location: entity.location, maxDistance: CAUSE_RANGE, closest: 1 })[0]; } catch (e) { return undefined; }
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
        if (sp.bucket !== bucket) continue;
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
    if (b.yes.length) own.push(cond("biomes", "Biomes: ", b.yes.join(", ")));
    if (b.no.length) anti.push(cond("biomes", "Biomes: ", b.no.join(", ")));
    const nb = biomeWords(sp.notBiome);
    if (nb.yes.length) anti.push(cond("biomes", "Biomes: ", nb.yes.join(", ")));
    const structures = [...(sp.village || sp.fishVillage ? ["Village"] : []),
        ...[...(sp.structures ?? []), ...(sp.fishStructures ?? []), ...(sp.vanilla ?? [])].map((x) => (x === "minecraft:mansion" ? "Woodland Mansion" : words(String(x).split("/").pop())))];
    if (structures.length) own.push(cond("structures", "Structures: ", structures.join(", ")));
    if (sp.notVillage) anti.push(cond("structures", "Structures: ", keyed("structure.cobblenav.village", "Village")));
    if (sp.pos && sp.pos !== "grounded") own.push(cond("fluid_surface", "Fluid: ", sp.pos === "lava" ? keyed("block.minecraft.lava", "Lava") : keyed("block.minecraft.water", "Water")));
    if (sp.minY !== undefined || sp.maxY !== undefined) own.push(cond("y_height", "Height: ", range(sp.minY, sp.maxY)));
    if (sp.minX !== undefined) own.push(tr(`${G}spawn_data.coordinates.x`, "x: %s", range(sp.minX, undefined)));
    if (sp.maxX !== undefined) own.push(tr(`${G}spawn_data.coordinates.x`, "x: %s", range(undefined, sp.maxX)));
    if (sp.minLight !== undefined || sp.maxLight !== undefined) own.push(cond("light", "Light: ", range(sp.minLight ?? 0, sp.maxLight ?? 15)));
    if (sp.minSkyLight !== undefined || sp.maxSkyLight !== undefined) own.push(cond("sky_light", "Sky Light: ", range(sp.minSkyLight ?? 0, sp.maxSkyLight ?? 15)));
    if (sp.canSeeSky !== undefined) own.push(cond("under_open_sky", "Under Open Sky: ", say.yesNo(sp.canSeeSky)));
    if (sp.timeRange) own.push(cond("time_range", "Time Period: ", [].concat(sp.timeRange).map(words).join(", ")));
    if (sp.isRaining !== undefined) own.push(cond("weather", "Weather: ", say.weather(sp.isRaining ? "Raining" : "Clear")));
    if (sp.moonPhase !== undefined) {
        const phases = String(sp.moonPhase).split(",").flatMap((part) => { const [a, z] = part.split("-").map(Number); return z === undefined ? [a] : Array.from({ length: z - a + 1 }, (_, i) => a + i); });
        own.push(cond("moon_phase", "Moon Phase: ", say.list(phases.map(say.moon))));
    }
    if (sp.isSlimeChunk !== undefined) own.push(cond("slime_chunk", "Slime Chunk: ", say.yesNo(sp.isSlimeChunk)));
    if (sp.minLureLevel !== undefined || sp.maxLureLevel !== undefined) own.push(cond("lure_level", "Lure Level: ", range(sp.minLureLevel, sp.maxLureLevel)));
    if (sp.bait) own.push(cond("bait", "Bait: ", words(sp.bait)));
    if (sp.rodType) own.push(cond("rod_type", "Rod Type: ", [].concat(sp.rodType).map(words).join(", ")));
    const near = sp.near ?? sp.fishNear;
    if (near?.length) own.push(join(tr("cbm.nav.nearby_blocks", "Nearby Blocks: "), `${near.slice(0, 6).map(words).join(", ")}${near.length > 6 ? ", ..." : ""}`));
    // the natural preset's base blocks are what any ground is (hideNaturalBlockConditions); a spawn's own base blocks show
    if (sp.base?.length && !(s.hideNaturalBlockConditions && sp.base.length > 12)) own.push(join(tr("cbm.nav.base_blocks", "Base Blocks: "), `${sp.base.slice(0, 6).map(words).join(", ")}${sp.base.length > 6 ? ", ..." : ""}`));
    for (const [mult, c] of sp.wm ?? []) {
        const when = [c.isThundering ? say.weather("Thundering") : null, c.isPokeSnack ? "Poké Snack" : null, c.timeRange ? words(c.timeRange) : null,
            c.isRaining ? say.weather("Raining") : null, c.minLureLevel !== undefined ? join(tr(`${G}spawn_data.lure_level`, "Lure Level: "), `${c.minLureLevel}+`) : null].filter(Boolean);
        if (when.length) own.push(join(tr(`${G}spawn_data.weight`, "Weight: %s", `x${mult}`), " ", say.list(when)));
    }
    return { own, anti };
}

// --- the Finder (BestPokemonFinder) ---------------------------------------------------------------------------------------
export const perfectIvs = (ivs) => Object.values(ivs ?? {}).filter((v) => v === 31).length;
// getEggMoveName: the first of its moves that is one of the form's egg moves and none of its level-up or evolution moves
// (the form as species.get gives it: learnset, eggMoves, evolutionMoves)
export function eggMoveOf(moves, form) {
    const notEgg = new Set([...(form?.learnset ?? []).map((m) => (Array.isArray(m) ? m[1] : m)), ...(form?.evolutionMoves ?? [])]);
    return (moves ?? []).find((m) => (form?.eggMoves ?? []).includes(m) && !notEgg.has(m));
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
// the wild Pokemon of a species in the search area about a player (main.js reads them: findBest)
export function searchArea(player) {
    const w = SETTINGS.searchAreaWidth, h = SETTINGS.searchAreaHeight, p = player.location;
    return { location: { x: p.x - w / 2, y: p.y - h / 2, z: p.z - w / 2 }, volume: { x: w, y: h, z: w } };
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
    const dy = at.y - p.y, up = dy > 3 ? keyed("cbm.nav.above", " (above)") : dy < -3 ? keyed("cbm.nav.below", " (below)") : "";
    return join(`${arrowTo(p, at, player.getRotation().y)} `, tr(`${G}finder.distance`, TEXT.distance, Math.floor(d)), up);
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
export function filterSummary(f) {
    if (f.t === "uncaught") return "";
    if (f.t === "ev") return (f.v ?? []).map((k) => EV_STATS.find(([s]) => s === k)?.[1] ?? k).join(", ");
    return String(f.v ?? "");
}
// the radar: the Pokemon within its box that the filters pass (main.js looks for them: radar), nearest first
export const RADAR_SHOWN = 4;
export function radarBox(player) {
    const p = player.location, r = RADIUS / 2;
    return { families: ["pokemon"], location: { x: p.x - r, y: p.y - r, z: p.z - r }, volume: { x: RADIUS, y: RADIUS, z: RADIUS } };
}
const seen = new Map();   // player id: the ids the radar showed, for the ping when a new one comes into it
export function radarLines(player, found = io.radar(player) ?? []) {
    const p = player.location, yaw = player.getRotation().y;
    const shown = found.filter(({ e }) => e.isValid && e.dimension.id === player.dimension.id)
        .map(({ e, name }) => ({ e, name, d: Math.hypot(e.location.x - p.x, e.location.y - p.y, e.location.z - p.z) })).sort((a, b) => a.d - b.d);
    const before = seen.get(player.id) ?? new Set(), now = new Set(shown.map(({ e }) => e.id));
    if ([...now].some((id) => !before.has(id)) && before.size + now.size > 0 && seen.has(player.id)) { try { player.playSound("note.pling", { volume: 0.3, pitch: 2 }); } catch (e) { } }
    seen.set(player.id, now);
    const head = join(say.finder(), ` ${heading(yaw)}  ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`);
    return [head, ...shown.slice(0, RADAR_SHOWN).map(({ e, name, d }) => `${arrowTo(p, e.location, yaw)} ${name} ${Math.floor(d)}`)];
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
    }).catch((e) => console.warn(`[cobblenav] ${e}`));
}
export const PREFS = "cobblenav:prefs";
function prefs(player) {
    let p;
    try { p = JSON.parse(player.getDynamicProperty(PREFS) ?? "null"); } catch (e) { }
    return { bucket: "common", ascending: false, applyBucket: false, ...(p ?? {}) };
}
function savePrefs(player, p) { player.setDynamicProperty(PREFS, JSON.stringify(p)); }
const nameOf = (d, known) => (known ? (d.herd ? TEXT.herd.replace("%s", speciesName(d.sp.entity)) : speciesName(d.sp.entity)) : TEXT.unknown);
// the same in the player's language: the species by its entity's key
const speciesText = (typeId) => keyed(`entity.${typeId}.name`, speciesName(typeId));
const nameText = (d, known) => (known ? (d.herd ? tr(`${G}spawn_data.herd`, TEXT.herd, speciesText(d.sp.entity)) : speciesText(d.sp.entity)) : TEXT.unknown);
// lines as one message, "\n" between
const lines_ = (lines) => join(...lines.flatMap((l, i) => (i ? ["\n", l] : [l])));
const iconOf = (d, known) => (known ? `textures/ui/cobblemon/types/${io.species(d.sp.entity)?.types?.[0] ?? "normal"}` : undefined);
// a screen's work, its failure told in the log
const run = (what, promise) => promise?.catch?.((e) => console.warn(`[cobblenav] ${what}: ${e?.message ?? e}`));
const speciesOf = (list) => [...new Set(list.flatMap((d) => d.members.map((m) => m.entity)))];

// the PokeNav used: tracking ends; the Location screen opens, on the Poke Snack looked at if there is one
export function usePokenav(player) {
    if (stopTracking(player)) return;
    let snack;
    try { const hit = player.getBlockFromViewDirection({ maxDistance: 5 }); if (hit?.block?.typeId === "cobblemon:poke_snack") snack = hit.block.location; } catch (e) { }
    run("Location", openLocation(player, snack));
}
// a string padded with spaces, or cut, to so many UTF-8 bytes (a routed form's title: Cobblemon's route_forms)
function utf8Length(ch) { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
export function padBytes(value, width) {
    let out = "", used = 0;
    for (const ch of String(value ?? "")) { const n = utf8Length(ch); if (used + n > width) break; out += ch; used += n; }
    return out + " ".repeat(width - used);
}
// the clock on the status bar (getTimeString): the world's time of day as "06:00 AM"
export function clockText(dayTime) {
    const t = (dayTime + 6000) % 24000, h24 = Math.floor(t / 1000), m = Math.floor(((t % 1000) * 60) / 1000);
    const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
    return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}
const PN_UI = "textures/ui/cobblenav/pn";
// a spawn's portrait: the picture Cobblemon's screens draw of its species (portrait_code in port.py), "i", its National
// number and variant 0 in two base-36 digits each
const B36 = (n) => "0123456789abcdefghijklmnopqrstuvwxyz"[Math.floor(n / 36) % 36] + "0123456789abcdefghijklmnopqrstuvwxyz"[n % 36];
export const portraitOf = (typeId) => `textures/ui/cobblemon/icons/i${B36(Number(String(typeId).slice("cobblemon:p".length, "cobblemon:p".length + 4)) || 0)}00`;
// the Location screen's buttons (port.py's create_pokenav_ui draws them where LocationScreen does), in PN_BUTTONS' order,
// then a cell for each spawn shown: [text, texture]. A cell's text is its chance after "\u00a7r", or "\u00a7f" where the
// Pokemon is unknown (drawn black, as Java draws it; both codes draw white); the cells past the spawns are empty.
export function locationView({ bucket, ascending, applyBucket, biome, day, clock, list, shown }) {
    const b = {
        prev: ["", `${PN_UI}/prev`], next: ["", `${PN_UI}/next`],
        sort: [ascending ? keyed("cbm.nav.sort_ascending", "Sort: ascending") : keyed("cbm.nav.sort_descending", "Sort: descending"), `${PN_UI}/sort_${ascending ? "ascending" : "descending"}`],
        refresh: [keyed("cbm.nav.refresh", "Refresh"), `${PN_UI}/refresh`], help: ["", `${PN_UI}/support`],
        apply: [keyed(`${G}apply_bucket`, TEXT.applyBucket), `${PN_UI}/apply_${applyBucket ? "on" : "off"}`],
        bucket: [say.bucket(bucket), `${PN_UI}/none`], biome: [biome, `${PN_UI}/${day ? "day" : "night"}`], clock: [clock, `${PN_UI}/none`],
    };
    const buttons = PN_BUTTONS.map((name) => b[name]);
    for (let i = 0; i < PN_CELLS; i++) {
        const d = list[i];
        buttons.push(d ? [`${d.known ? "\u00a7r" : "\u00a7f"}${fp(shown(d))}`, portraitOf(d.sp.entity)] : ["", `${PN_UI}/none`]);
    }
    return buttons;
}
export async function openLocation(player, snack) {
    const at = await io.nearby(player, snack);
    if (!player.isValid) return;
    const p = prefs(player), buckets = at.buckets, order = bucketsOrdered(buckets);
    if (!order.includes(p.bucket)) p.bucket = order[0];
    const shares = bucketShares(buckets), share = shares[p.bucket] ?? 0;
    const weighed = weighSpawns(at.samples, p.bucket, at.weightOf);
    const statusOf = await io.statuses(player, speciesOf(weighed));
    const list = sortSpawns(weighed.map((d) => ({ ...d, known: !SETTINGS.hideUnknownPokemon || isKnown(d, statusOf), status: statusOf(d.sp.entity) })),
        p.ascending, (d) => nameOf(d, d.known)).slice(0, PN_CELLS);
    const shown = (d) => (p.applyBucket ? d.chance * share : d.chance);
    const newly = Number(player.getDynamicProperty(NEWLY)) || 0;
    if (newly) {
        player.setDynamicProperty(NEWLY, 0);
        player.sendMessage(tr(`${G}notification.newly_catalogued`, TEXT.newly, newly));
    }
    if (snack) player.sendMessage(keyed(`${G}notification.pokesnack`, TEXT.snack));
    let dayTime = 6000;
    try { dayTime = world.getTimeOfDay(); } catch (e) { }
    const biome = at.biome ?? keyed(`${G}unknown_biome`, TEXT.unknownBiome);
    const form = new ActionFormData().title("cbm:pokenav");
    for (const [text, texture] of locationView({ bucket: p.bucket, ascending: p.ascending, applyBucket: p.applyBucket, biome, day: dayTime % 24000 < 13000,
        clock: clockText(dayTime), list, shown })) form.button(text, texture);
    // the routed form's last element (Cobblemon's route_forms): the title padded, so the client builds the header route's screens alone
    form.header(padBytes("cbm:pokenav", ROUTE_TITLE_WIDTH));
    const B = Object.fromEntries(PN_BUTTONS.map((name, i) => [name, i]));
    show(player, form, (r) => {
        if (r.canceled || r.selection === undefined) return;
        const k = r.selection;
        const again = () => run("Location", openLocation(player, snack));
        if (k === B.prev || k === B.next) {
            p.bucket = order[(order.indexOf(p.bucket) + (k === B.next ? 1 : order.length - 1)) % order.length]; savePrefs(player, p); again(); return;
        }
        if (k === B.sort) { p.ascending = !p.ascending; savePrefs(player, p); again(); return; }
        if (k === B.apply) { p.applyBucket = !p.applyBucket; savePrefs(player, p); again(); return; }
        if (k === B.help) { openHelp(player, keyed("cbm.nav.location_help", TEXT.locationHelp), again); return; }
        const cell = k - PN_BUTTONS.length;
        if (cell >= 0 && list[cell]) { openSpawn(player, list[cell], { chance: shown(list[cell]), bucket: p.bucket }, again); return; }
        again();   // Refresh, or anything else
    });
}
// the help button's text (ContextMenuWidget), then back to the screen
function openHelp(player, text, back) {
    const form = new ActionFormData().title(say.nav()).body(text);
    form.button(keyed("gui.back", "Back"), `${ICONS}/button_back`);
    show(player, form, () => back());
}
// a spawn's page (SpawnDataDetailWidget): its result, rarity, conditions and anti-conditions, and Find
export function openSpawn(player, d, { chance, bucket }, back) {
    const sp = d.sp, known = d.known !== false, info = io.species(sp.entity);
    const caught = d.status ?? 0;
    const bold = (key, english) => join("§l", keyed(`${G}spawn_data.title.${key}`, english), "§r");
    const lines = [bold("result", TEXT.result), join(tr(`${G}spawn_data.pokemon`, "Pokemon: "), nameText(d, known))];
    if (known && sp.level) lines.push(tr(`${G}spawn_data.level`, "Level: %s", `${sp.level[0]}-${sp.level[1]}`));
    lines.push(join(tr(`${G}spawn_data.encountered`, "Encountered: "), caught === 2 ? keyed("cbm.nav.caught", "Caught") : caught === 1 ? keyed("cbm.nav.seen", "Seen") : say.no()));
    lines.push("", bold("rarity", TEXT.rarity), join(tr(`${G}spawn_data.bucket`, "Bucket: "), say.bucket(bucket)), tr(`${G}spawn_data.spawn_chance`, "Chance: %s%%", fp(chance).replace(/%+$/, "")),
        tr(`${G}spawn_data.weight`, "Weight: %s", Number(d.weight.toFixed(2))));
    if (known && d.id) lines.push(tr(`${G}spawn_data.id`, "ID: %s", d.id));
    lines.push(tr(`${G}spawn_data.position_type`, "Position Type: %s", sp.pos ?? (d.fishing ? "fishing" : "grounded")));
    const knows = !SETTINGS.hideConditionsOfUnknownSpawns || (d.id && readCatalogue(player).has(d.id));
    const unknown = keyed(`${G}spawn_data.unknown`, TEXT.notEnough);
    const { own, anti } = knows ? conditionLines(sp) : { own: [unknown], anti: [unknown] };
    lines.push("", bold("conditions", TEXT.conditions), ...(own.length ? own : ["-"]), "", bold("anticonditions", TEXT.anticonditions), ...(anti.length ? anti : ["-"]));
    const form = new ActionFormData().title(say.nav()).body(lines_(lines));
    const acts = [];
    if (known && info) {
        form.button(keyed("cbm.nav.find", "Find"), `${ICONS}/button_find_button`); acts.push(() => run("Finder", openFinder(player, sp, back)));
        form.button(tr("cbm.nav.add_to", "Add to %s", say.finder()), `${ICONS}/button_pokefinder_button`); acts.push(() => { addToFinder(player, info.name); back(); });
    }
    form.button(keyed("gui.back", "Back"), `${ICONS}/button_back`); acts.push(back);
    show(player, form, (r) => { if (!r.canceled) acts[r.selection]?.(); });
}
// the Finder screen: the best of the species about the player
export async function openFinder(player, sp, back) {
    const aspect = sp.event ? sp.event.slice("cobblemon:spawn_form_".length) : null;
    const best = await io.findBest(player, sp.entity, aspect), name = speciesName(sp.entity);
    if (!player.isValid) return;
    const form = new ActionFormData().title(say.nav());
    const acts = [], shownName = speciesText(sp.entity);
    if (!best) {
        form.body(join(shownName, "\n\n", keyed(`${G}finder.pokemon_not_found`, TEXT.notFound)));
    } else {
        const head = (key, english) => tr(`${G}info_button.header.${key}`, english);
        const lines = [join(shownName, `  `, tr(`${G}level`, "%s lvl", best.level), best.shiny ? join("  (", keyed("cbm.nav.shiny", "Shiny"), ")") : ""),
            join(keyed("cbm.nav.perfect_stats", "Perfect stats"), `: ${best.stars}`), join(head("type", "Type"), `: ${best.types.join(" / ")}`),
            join(head("ability", "Ability"), `: ${best.ability}${best.hidden ? " (!)" : ""}`),
            join(head("egg_move", "Egg Move"), ": ", best.eggMove ? `${best.eggMoveName} (!)` : keyed(`${G}finder.no_egg_move`, TEXT.noEggMove)),
            tr(`${G}finder.distance`, TEXT.distance, Math.floor(best.distance))];
        form.body(lines_(lines));
        form.button(keyed(`${G}finder.find_button`, TEXT.find), `${ICONS}/button_find_button`); acts.push(() => { track(player, best.entity); });
    }
    form.button(tr("cbm.nav.add_to", "Add to %s", say.finder()), `${ICONS}/button_pokefinder_button`); acts.push(() => { addToFinder(player, name); back?.(); });
    form.button(keyed("gui.back", "Back"), `${ICONS}/button_back`); acts.push(() => back?.());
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
    try { player.sendMessage(join("§a", keyed(`${G}notification.pokefinder_updated`, TEXT.finderAdded))); } catch (e) { }
}
// the PokeFinder used (PokefinderScreen): its filters
export function openPokefinder(player) {
    const s = finderSettings(player);
    const form = new ActionFormData().title(say.finder()).body(keyed("cbm.nav.finder_help", "A Pokémon shows on the radar when it passes any of the filters. With none, every Pokémon shows."));
    for (const f of s.filters) form.button(join(filterLabel(f.t), filterSummary(f) ? `\n${filterSummary(f)}` : ""), `${ICONS}/${FILTERS[f.t]?.icon}`);
    form.button(keyed("cbm.nav.add_filter", "Add Filter"), `${ICONS}/pokefinder_add`);
    form.button(join(keyed(`${G}pokefinder.ignore_owned`, TEXT.ignoreOwned), ": ", say.yesNo(s.ignoreOwned)));
    form.button(keyed("cbm.nav.clear", "Clear"), `${ICONS}/pokefinder_clear`);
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
    const types = Object.keys(FILTERS), form = new ActionFormData().title(say.finder()).body(keyed("cbm.nav.add_filter", "Add Filter"));
    for (const t of types) form.button(filterLabel(t), `${ICONS}/${FILTERS[t].icon}`);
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
    const form = new ModalFormData().title(filterLabel(f.t));
    if (f.t === "ev") for (const [k, label] of EV_STATS) form.toggle(keyed(`${G}pokefidner.ev_yield.${k}`, label), { defaultValue: (f.v ?? []).includes(k) });
    else if (f.t !== "uncaught") form.textField(filterLabel(f.t), f.t === "properties" ? "shiny=yes level=10" : f.t === "size" ? ">1.2, 0.5-0.8" : "pikachu, eevee", { defaultValue: String(f.v ?? "") });
    form.toggle(keyed("cbm.nav.remove_filter", "Remove this filter"), { defaultValue: false });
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
export async function openFishingnav(player) {
    const ctx = await io.fishing(player);
    if (!ctx || !player.isValid) return;
    const lines = [ctx.rod ? join(tr(`${G}spawn_data.rod`, "Rod: "), ctx.rodName) : keyed("cbm.nav.no_rod", "No Poké Rod"), ctx.bait ? join(tr(`${G}spawn_data.bait`, "Bait: "), ctx.baitName) : null,
        ctx.bobber ? keyed("cbm.nav.at_bobber", "At the bobber") : keyed("cbm.nav.where_you_stand", "Where you stand")].filter(Boolean);
    const form = new ActionFormData().title(say.fishing()).body(lines_(lines));
    const shares = bucketShares(Object.fromEntries(Object.entries(ctx.buckets).map(([b, w]) => [b, Math.pow(w, 1 / ctx.factor)])));
    const weighed = Object.keys(ctx.buckets).map((bucket) => [bucket, weighSpawns([ctx.sample], bucket, ctx.weightOf)]);
    const statusOf = await io.statuses(player, speciesOf(weighed.flatMap(([, l]) => l))), entries = [];
    for (const [bucket, found] of weighed) {
        const list = sortSpawns(found.map((d) => ({ ...d, fishing: true, known: !SETTINGS.hideUnknownPokemon || isKnown(d, statusOf), status: statusOf(d.sp.entity) })), false);
        form.header(join(say.bucket(bucket), ` (${fp(shares[bucket] * 100)})`));
        if (!list.length) form.label("-");
        for (const d of list) {
            const chance = d.chance * ctx.pokemonChance * shares[bucket];
            form.button(join(nameText(d, d.known), `\n${fp(chance)}`), iconOf(d, d.known));
            entries.push([d, chance, bucket]);
        }
    }
    show(player, form, (r) => {
        if (r.canceled) return;
        const [d, chance, bucket] = entries[r.selection] ?? [];
        if (d) openSpawn(player, d, { chance, bucket }, () => run("FishingNav", openFishingnav(player)));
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
            if (lines.length) player.onScreenDisplay.setActionBar(lines_(lines));
        } catch (e) { }
    }
}
