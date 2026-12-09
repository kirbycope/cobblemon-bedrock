// PokeNav for Cobblemon for Bedrock (MPL-2.0, see POKENAV_LICENSE.txt): the PokeNav's Location screen, the Finder and its
// tracking arrow, the PokeFinder's radar and filters, the FishingNav and the spawn catalogue (pokenav.js has the screens
// and the rules). Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack works through the
// cobblemon-api (api/REFERENCE.md):
// - spawn.nearby and spawn.fishing say what may spawn about a player, or bite, as Cobblemon's spawner weighs it, and
//   spawn.ids which spawn detail ids there are (the catalogue command's);
// - pokemon.spawned (the spawn a wild Pokemon came by, and the player it came about) and battle.started (a wild battle)
//   fill the catalogue, which lives in the player's own dynamic properties, with each Pokemon's spawn kept on it;
// - pokedex.get tells which species a player has seen or caught; species.list names the species, with their types,
//   labels and EV yields; pokemon.get, species.get, move.get and pokemon.matches read the wild Pokemon about the player
//   for the Finder and the PokeFinder.
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as pokenav from "./pokenav.js";

export const api = createAddon({ id: "cobblenav", name: "PokeNav", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblenav] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblenav] ${what}: ${e?.message ?? e}`);
const playerById = (id) => (id ? world.getPlayers().find((p) => p.id === id) : undefined);
const cap = (w) => String(w).charAt(0).toUpperCase() + String(w).slice(1);

// --- what Cobblemon knows ---------------------------------------------------------------------------------------------
// the species, light (species.list), once a world load
let species = new Map();
export async function loadSpecies() {
    const list = (await api.request("species.list")) ?? [];
    species = new Map(list.map((s) => [s.species, s]));
    return species.size;
}
api.onReady(() => loadSpecies().catch(warn("species.list")));
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) loadSpecies().catch(warn("species.list")); });
// a species' forms as species.get gives them (learnset, egg moves), kept: they never change
const forms = new Map();
function formOf(typeId, form) {
    const key = `${typeId}|${form ?? ""}`;
    if (!forms.has(key)) forms.set(key, api.request("species.get", { species: typeId, form: form ?? undefined }).catch(() => null));
    return forms.get(key);
}
// samples as the API gives them ([key, weight] lists, the spawns by key) as pokenav.js weighs them
export function samplesOf(lists, spawns) {
    const samples = lists.map((list) => {
        const here = new Map(list.map(([k, w]) => [spawns[k], w]));
        return { pool: [...here.keys()], here };
    });
    return { samples, weightOf: (sp, here) => here.get(sp) ?? 0 };
}
export async function nearby(player, snack) {
    const r = await api.request("spawn.nearby", { player: player.id, snack: snack ?? undefined });
    return { biome: r.biome, snack: r.snack, buckets: r.buckets, ...samplesOf(r.samples, r.spawns) };
}
export async function fishing(player) {
    const r = await api.request("spawn.fishing", { player: player.id });
    if (!r) return null;
    const { samples, weightOf } = samplesOf([r.sample], r.spawns);
    return { ...r, sample: samples[0], weightOf };
}
export async function statuses(player, typeIds) {
    const got = typeIds.length ? (await api.request("pokedex.get", { player: player.id, species: typeIds })) ?? {} : {};
    return (t) => got[t] ?? 0;
}
// the Finder (BestPokemonFinder): the wild Pokemon of a species in the search area, and the form a spawn names, rated
export async function findBest(player, typeId, aspect) {
    let entities = [];
    try { entities = player.dimension.getEntities({ type: typeId, ...pokenav.searchArea(player) }); } catch (e) { }
    const p = player.location, found = [];
    for (const e of entities.slice(0, 64)) {
        const state = await api.request("pokemon.get", { entity: e.id }).catch(() => null);
        if (!state || state.owner || !e.isValid || (aspect && state.form !== aspect)) continue;
        const form = await formOf(typeId, state.form);
        const egg = pokenav.eggMoveOf([...(state.moves ?? []), ...(state.benchedMoves ?? [])], form);
        found.push({ entity: e, level: state.level, shiny: !!state.shiny, stars: pokenav.perfectIvs(state.ivs), hidden: !!state.hiddenAbility,
            ability: state.abilityName ?? state.ability ?? "", types: (form?.types ?? species.get(typeId)?.types ?? []).map(cap), eggMove: !!egg, egg,
            distance: Math.hypot(e.location.x - p.x, e.location.y - p.y, e.location.z - p.z) });
    }
    const best = pokenav.selectBest(found);
    if (best?.egg) best.eggMoveName = (await api.request("move.get", { move: best.egg }).catch(() => null))?.name ?? best.egg;
    return best;
}
export const spawnIds = (of) => api.request("spawn.ids", of === undefined ? {} : { species: of });

// --- the PokeFinder's radar ---------------------------------------------------------------------------------------------
// each player's last look (the Pokemon the filters pass), refreshed every half second while a PokeFinder is held; a
// Pokemon's state and a properties filter's answer kept a few seconds, the Pokedex too
const radars = new Map(), states = new Map(), matches = new Map(), dexes = new Map();
const KEEP = 3000;
function kept(map, key, ask) {
    const now = Date.now(), had = map.get(key);
    if (had && now - had.at < KEEP) return had.value;
    const value = ask().catch(() => null);
    map.set(key, { at: now, value });
    return value;
}
export async function lookAround(player) {
    const s = pokenav.finderSettings(player), active = s.filters.filter(pokenav.filterActive);
    let entities = [];
    try { entities = player.dimension.getEntities(pokenav.radarBox(player)); } catch (e) { }
    entities = entities.filter((e) => e.isValid && species.has(e.typeId));
    const needState = s.ignoreOwned || active.some((f) => f.t === "size");
    const props = active.find((f) => f.t === "properties")?.v?.trim();
    const dex = active.some((f) => f.t === "uncaught") ? (await kept(dexes, player.id, () => api.request("pokedex.get", { player: player.id }))) ?? {} : {};
    const shown = [];
    for (const e of entities) {
        const sp = species.get(e.typeId);
        const state = needState ? await kept(states, e.id, () => api.request("pokemon.get", { entity: e.id })) : null;
        const yes = props ? await kept(matches, `${e.id}|${props}`, () => api.request("pokemon.matches", { entity: e.id, properties: props })) : false;
        const mon = { name: sp.name, labels: sp.labels ?? [], evYield: sp.evYield ?? {}, caught: dex[e.typeId] === 2, size: state?.size ?? 1, owned: !!state?.owner,
            matchesProps: () => !!yes };
        if (e.isValid && pokenav.settingsTest(s, mon)) shown.push({ e, name: sp.name });
    }
    return shown;
}
const finders = new Set();   // the players whose look is under way
function holdsFinder(player) {
    try {
        const equip = player.getComponent("minecraft:equippable");
        return [equip?.getEquipment("Mainhand")?.typeId, equip?.getEquipment("Offhand")?.typeId].some(pokenav.isPokefinder);
    } catch (e) { return false; }
}
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        if (!holdsFinder(player)) { radars.delete(player.id); continue; }
        if (finders.has(player.id) || !api.connected) continue;
        finders.add(player.id);
        lookAround(player).then((shown) => radars.set(player.id, shown), warn("radar")).finally(() => finders.delete(player.id));
    }
    const now = Date.now();
    for (const map of [states, matches, dexes]) for (const [k, v] of map) if (now - v.at > KEEP * 4) map.delete(k);
}, 10);
// a player who leaves stops tracking, as the Java mod's overlay (client state) does on leaving the world
world.afterEvents.playerLeave.subscribe(({ playerId }) => { radars.delete(playerId); dexes.delete(playerId); pokenav.stopTracking({ id: playerId }); });

pokenav.init({ species: (t) => species.get(t), nearby, fishing, statuses, findBest, spawnIds, radar: (player) => radars.get(player.id) });

// --- the catalogue's sources ------------------------------------------------------------------------------------------
// a wild Pokemon's spawn, kept on it and catalogued for the player it came about (the nearest, when none is named)
export function spawned({ entity, spawn, player, cause }) {
    if (!spawn || cause === "command") return;
    const e = world.getEntity(String(entity));
    if (!e?.isValid) return;
    pokenav.markSpawn(e, spawn, pokenav.causeOf(e, playerById(player)));
}
api.on("pokemon.spawned", spawned);
// PokemonEncounteredEvent: a wild battle catalogues its Pokemon's spawn for the players in it
export function battleStarted({ kind, players, foe }) {
    if (kind !== "wild" || !foe) return;
    const e = world.getEntity(String(foe));
    for (const id of players ?? []) pokenav.onEncounter(playerById(id), e);
}
api.on("battle.started", battleStarted);

// --- the items ------------------------------------------------------------------------------------------------------
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    const id = itemStack?.typeId;
    if (!player?.isValid || !id?.startsWith("cobblenav:")) return;
    if (!api.connected) { try { player.sendMessage("§cPokeNav needs Cobblemon for Bedrock"); } catch (e) { } return; }
    if (pokenav.isPokenav(id)) pokenav.usePokenav(player);
    else if (pokenav.isPokefinder(id)) pokenav.openPokefinder(player);
    else if (id === pokenav.FISHINGNAV) pokenav.openFishingnav(player)?.catch?.(warn("FishingNav"));
});
system.runInterval(() => pokenav.tickOverlays(), 5);

// --- the command and the settings -------------------------------------------------------------------------------------
// /pokenav catalogue <player> grant|revoke|list [id|species|all] [value] (CatalogueCommand, Cobblemon's POKEDEX permission)
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    const P = CustomCommandParamType;
    try {
        registry.registerEnum(`${ns}:pncatalogue`, ["catalogue"]);
        registry.registerEnum(`${ns}:pnaction`, ["grant", "revoke", "list"]);
        registry.registerEnum(`${ns}:pnwhat`, ["id", "species", "all"]);
        registry.registerCommand({ name: `${ns}:pokenav`, description: "PokeNav: grants or revokes spawns in a player's catalogue, by id, species or all, or lists it",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: P.Enum, name: `${ns}:pncatalogue` }, { type: P.PlayerSelector, name: "player" }, { type: P.Enum, name: `${ns}:pnaction` }],
            optionalParameters: [{ type: P.Enum, name: `${ns}:pnwhat` }, { type: P.String, name: "value" }] },
        (origin, _, players, action, what, value) => {
            const targets = (players ?? []).filter((p) => p?.isValid);
            if (action !== "list" && !what) return bad("Name id <id>, species <species> or all");
            if (action !== "list" && what !== "all" && !String(value ?? "").trim()) return bad(`Name the ${what}`);
            const s = origin.sourceEntity ?? origin.initiator, tell = (t) => { try { (s?.typeId === "minecraft:player" ? s : world).sendMessage(t); } catch (e) { } };
            system.run(() => pokenav.catalogueCommand(targets, action, what, value).then((said) => tell(said ?? `§cName the ${what}`), (e) => tell(`§c${e?.message ?? e}`)));
            return ok("");
        });
    } catch (e) { console.warn(`[cobblenav] commands: ${e}`); }
});
system.run(() => { try { pokenav.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:pokenav_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:pokenav_config`) return;
    const said = pokenav.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobblenav] ${said}`);
}, { namespaces: [ns] });
