// Cobblemon Fight or Flight Reborn for Bedrock (MIT, see FIGHT_OR_FLIGHT_LICENSE.txt): wild Pokemon fight back or run,
// and Pokemon fight outside battle with their own stats and moves (fight_or_flight.js has all of it). Cobblemon runs in
// another pack, or in the same one in Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - species.list, type.chart and move.get give the species' names, sizes, types and cries, the type chart and the moves;
// - pokemon.get_many keeps a view of each Pokemon near a player (its level, owner, stats, moves, ability, held item,
//   nature, size...), which fight_or_flight.js reads as it read the core's properties when it was part of the core;
// - rule.combat (owned) has the core leave fighting outside battle to this pack: it picks a trainer's Pokemon's foes
//   itself, and the core sends pokemon.engage for each foe a pastured, defending or hunting Pokemon takes on;
// - pokemon.broke_free provokes a Pokemon that broke out of a ball, and an angry one carries cobblemon:no_catch;
// - the cobblemon:scripted_combat property on each wild Pokemon takes the species' own panic and retaliation away;
// - pokemon.experience pays a kill's experience and EVs, pokemon.used_move counts a move toward its evolutions,
//   pokemon.recall brings back an Emergency Exit, pokemon.edit's staying holds a Pokemon for the Poke Staff,
//   battle.start's lead and opponent start the forced battles (off by default);
// - content.register makes the Oran Lucky Egg an item a Pokemon can hold.
import { DimensionTypes, world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as fof from "./fight_or_flight.js";

export const api = createAddon({ id: "fightorflight", name: "Fight or Flight", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[fightorflight] content.register: ${e?.message ?? e}`)));
const warn = (what) => (e) => console.warn(`[fight or flight] ${what}: ${e?.message ?? e}`);

// --- what the core knows ------------------------------------------------------------------------------------------------
export const SPECIES = {};   // species id -> { name, width, height, cry, types, baseExp, evYield, baseStats, ability }
export const MOVES = {};     // move id -> move.get's answer
export const TYPES = {};     // defending type -> attacking type -> multiplier (the core's TYPES, turned from type.chart)
export function useSpecies(list) {
    for (const s of list ?? []) {
        SPECIES[s.species] = { name: s.name, width: s.width ?? 0.6, height: s.height ?? 10, cry: s.cry ?? null, types: s.types ?? [], baseExp: s.baseExp ?? 50,
            evYield: s.evYield ?? {}, baseStats: s.baseStats ?? null };
    }
}
export function useTypes(chart) {
    for (const k of Object.keys(TYPES)) delete TYPES[k];
    for (const [at, row] of Object.entries(chart?.chart ?? {})) for (const [dt, m] of Object.entries(row)) (TYPES[dt] ??= {})[at] = m;
}
export function useMoves(moves) { for (const [id, m] of Object.entries(moves ?? {})) MOVES[id] = m; }

// --- a view of each Pokemon, from pokemon.get_many -----------------------------------------------------------------------
// kept 10 seconds, asked for again when used after that, dropped when the Pokemon levels, evolves or changes its held item
const VIEW_TICKS = 200;
export const views = new Map();   // entity id -> { v (pokemon.get's answer), at }
const wanted = new Set();
let asking = false;
export function viewOf(e) {
    if (!e?.id) return undefined;
    const got = views.get(e.id);
    if (!got || system.currentTick - got.at > VIEW_TICKS) { if (SPECIES[e.typeId]) wanted.add(e.id); }
    return got?.v;
}
export async function fetchViews() {
    if (asking || !wanted.size) return;
    asking = true;
    const ids = [...wanted].slice(0, 64);
    for (const id of ids) wanted.delete(id);
    try {
        const states = await api.request("pokemon.get_many", { entities: ids });
        const now = system.currentTick, unknown = new Set();
        states.forEach((v, i) => {
            if (!v) { views.delete(ids[i]); return; }
            views.set(ids[i], { v, at: now });
            for (const m of movesOfView(v)) if (!MOVES[m]) unknown.add(m);
        });
        if (unknown.size) useMoves((await api.request("move.get", { moves: [...unknown] }))?.moves);
    } catch (e) { warn("pokemon.get_many")(e); } finally { asking = false; }
}
const movesOfView = (v) => (v?.moves?.length ? v.moves : Object.keys(v?.pp ?? {}));
function forget(id) { if (id) views.delete(String(id)); }

// a stat at a level from its base, with middling IVs and no EVs (a neutral nature): the stand-in until its view comes
function estimate(base, level, hp) { const x = Math.floor(((2 * base + 15) * level) / 100); return hp ? x + level + 10 : x + 5; }
function speciesStats(e, level) {
    const b = SPECIES[e.typeId]?.baseStats;
    if (!b) return { hp: 20 + level * 2, atk: 10 + level, def: 10 + level, spa: 10 + level, spd: 10 + level, spe: 10 + level };
    return { hp: estimate(b.hp, level, true), atk: estimate(b.atk, level), def: estimate(b.def, level), spa: estimate(b.spa, level), spd: estimate(b.spd, level), spe: estimate(b.spe, level) };
}
const SIZE_MIN = 0.95, SIZE_MAX = 1.05, SIZE_CATEGORIES = ["XS", "S", "M", "L", "XL"];   // the core's sizeCategory
const isOwned = (e) => { try { return !!e?.matches?.({ families: ["owned"] }); } catch (err) { return false; } };

// --- who is battling, and each player's party ------------------------------------------------------------------------------
export const battling = new Set();   // player ids
const parties = new Map();   // player id -> { slots (party.get), at }
function partyOf(player) {
    const got = parties.get(player.id);
    if (!got || system.currentTick - got.at > 20) {
        parties.set(player.id, { slots: got?.slots ?? [], at: system.currentTick });
        api.request("party.get", { player: player.id }).then((slots) => parties.set(player.id, { slots, at: system.currentTick }), warn("party.get"));
    }
    return got?.slots ?? [];
}

// --- what fight_or_flight.js asks of the core, in the shape main.js gave it when it was part of the core ---------------
export const D = {
    POKEMON: SPECIES, MOVES, TYPES,
    LEVEL: "level", OWNER: "owner", FAINTED: "fainted", MOVESET: "moveset",
    prop(e, key) {
        const v = viewOf(e);
        switch (key) {
            case "level": return v?.level;
            case "owner": return v ? v.owner ?? undefined : isOwned(e) ? "?" : undefined;   // owned and not yet seen: someone's
            case "fainted": return v?.fainted || undefined;
            case "moveset": { const m = movesOfView(v); return m.length ? JSON.stringify(m) : undefined; }
            case "cobblemon:ability": return v?.ability ?? undefined;
            case "cobblemon:held": return v?.heldItem ?? undefined;
            case "cobblemon:staying": return v?.staying || undefined;
            default: try { return e.getDynamicProperty(key); } catch (err) { return undefined; }   // this pack's own
        }
    },
    owned: (e) => isOwned(e) || !!viewOf(e)?.owner,
    infoOf(e) {
        const s = SPECIES[e?.typeId], v = viewOf(e);
        if (!s) return undefined;
        return { name: s.name, types: v?.types ?? s.types, ability: v?.ability ?? undefined, level: v?.level, baseExp: s.baseExp, evYield: s.evYield };
    },
    statsOf(e) { const v = viewOf(e); return v?.stats ?? speciesStats(e, v?.level ?? 5); },
    movesAt: (e) => movesOfView(viewOf(e)),
    effectiveNature: (e) => viewOf(e)?.nature ?? "hardy",
    sizeCategory(e) {
        const v = viewOf(e);
        if (v?.alpha) return "XL";
        const range = SIZE_MAX - SIZE_MIN, seg = range / SIZE_CATEGORIES.length;
        return SIZE_CATEGORIES[Math.max(0, Math.min(SIZE_CATEGORIES.length - 1, Math.floor(Math.min(range, Math.max(0, (v?.size ?? 1) - SIZE_MIN)) / seg)))];
    },
    isAlpha(e) { try { return !!e?.getProperty?.("cobblemon:alpha") || !!viewOf(e)?.alpha; } catch (err) { return !!viewOf(e)?.alpha; } },
    isShiny: (e) => !!viewOf(e)?.shiny,
    aspectsOf: (e) => { const f = viewOf(e)?.form; return f ? [f] : []; },
    friendshipOf: (e) => viewOf(e)?.friendship ?? 0,
    nameOf: (e) => viewOf(e)?.nickname || SPECIES[e?.typeId]?.name,
    inBattle: (player) => battling.has(player?.id),
    selectedOut(player) {
        const slot = partyOf(player).find((s) => s.selected);
        const e = slot?.entity ? world.getEntity(String(slot.entity)) : undefined;
        return e?.isValid ? e : undefined;
    },
    recallEntity: (e) => { api.request("pokemon.recall", { entity: e.id }).catch(warn("pokemon.recall")); },
    countMoveUse: (e, id) => { api.request("pokemon.used_move", { entity: e.id, move: id }).catch(() => { }); },
    setStaying(e, staying) {
        const got = views.get(e.id);
        if (got) got.v = { ...got.v, staying };
        api.request("pokemon.edit", { entity: e.id, set: { staying } }).catch(warn("pokemon.edit staying"));
    },
    // the forced battles (off by default): a wild battle led by the Pokemon given, or a battle between two players; true
    // when it was asked for
    forceWildBattle(player, wild, lead) {
        if (!player?.isValid || battling.has(player.id) || !wild?.isValid || isOwned(wild)) return false;
        api.request("battle.start", { player: player.id, foe: wild.id, ...(lead?.isValid ? { lead: lead.id } : {}) }).catch(warn("battle.start"));
        return true;
    },
    forcePvp(a, b) {
        if (!a?.isValid || !b?.isValid || a.id === b.id || battling.has(a.id) || battling.has(b.id)) return false;
        api.request("battle.start", { player: a.id, opponent: b.id }).catch(warn("battle.start"));
        return true;
    },
    // a wild Pokemon that died after this one hurt it: Fight or Flight's experience (FOFExpCalculator over the count that
    // hurt it) and the EVs of its yield, a power item adding 8 to its stat, paid by the core with the levels, moves and
    // evolutions after
    fofYield(e, foe, count) { payYield(e, foe, count).catch(warn("experience")); },
};
const POWER_ITEMS = { power_weight: "hp", power_bracer: "atk", power_belt: "def", power_lens: "spa", power_band: "spd", power_anklet: "spe" };
export async function payYield(e, foe, count) {
    const v = await api.request("pokemon.get", { entity: e.id });
    if (!v?.owner || v.fainted || battling.has(v.owner)) return;
    const player = world.getPlayers().find((p) => p.id === v.owner);
    if (!player) return;
    const item = String(v.heldItem ?? ""), klutz = v.ability === "klutz";
    const amount = fof.fofExp({ baseExp: foe.info?.baseExp || 50, foeLevel: foe.level, level: v.level, count, nonOt: !!v.originalTrainer && v.originalTrainer !== player.name,
        luckyEgg: item === "cobblemon:lucky_egg" || item === "fightorflight:oran_lucky_egg", evoReady: !!v.evolutionReady, friendship: v.friendship ?? 0 });
    let evs;
    if (fof.canGainEv()) {
        evs = { ...(foe.info?.evYield ?? {}) };
        const power = POWER_ITEMS[item.replace(/^cobblemon:/, "")];
        if (power && !klutz && fof.heldItemsOn()) evs[power] = (evs[power] ?? 0) + 8;
    }
    await api.request("pokemon.experience", { entity: e.id, amount, ...(evs && Object.keys(evs).length ? { evs } : {}) });
    forget(e.id);
}

// --- the core's events -----------------------------------------------------------------------------------------------------
fof.initFightOrFlight(D);
export const welcome = {};
welcome.done = new Promise((resolve) => { welcome.resolve = resolve; });
api.onReady(async () => {
    try {
        const [list, chart] = await Promise.all([api.request("species.list"), api.request("type.chart")]);
        useSpecies(list);
        useTypes(chart);
        await api.request("rule.combat", { owned: true });
        await api.request("content.register", { lists: { HELD_ITEMS: ["fightorflight:oran_lucky_egg"] } });
    } catch (e) { warn("welcome")(e); }
    welcome.resolve();
});
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) api.request("species.list").then((list) => useSpecies(list)).catch(warn("species.list")); });
api.on("battle.started", ({ players, foe }) => {
    for (const p of players ?? []) battling.add(p);
    if (foe) fof.calm(String(foe));
});
api.on("battle.ended", ({ players }) => { for (const p of players ?? []) battling.delete(p); });
// a Pokemon that broke out of a player's ball out of battle takes it as provocation (failed_capture_counted_as_provocation)
api.on("pokemon.broke_free", ({ pokemon, player }) => {
    const e = world.getEntity(String(pokemon)), p = world.getEntity(String(player));
    if (e?.isValid && p?.isValid) { viewOf(e); fof.provoke(e, p); }
});
// a pastured, defending or hunting Pokemon's foe, which the core picked: fought for a little longer than the core says
// it again (every 10 ticks), so the fight ends soon after the core stops naming it
export const engagedBy = new Map();   // Pokemon id -> { foe id, until tick }
api.on("pokemon.engage", ({ pokemon, foe }) => { engagedBy.set(String(pokemon), { foe: String(foe), until: system.currentTick + 16 }); });
for (const event of ["pokemon.leveled_up", "pokemon.evolved", "pokemon.held_item_changed"]) api.on(event, ({ entity }) => forget(entity));

// --- the ticks -------------------------------------------------------------------------------------------------------------
// each owned Pokemon out with its trainer: Fight or Flight's foes for it (what hurt it, what hurt its trainer, what its
// trainer last hurt, the Poke Staff's orders); the core's pokemon.engage foes for the others
const trainerAttacker = new Map();   // player id -> { id } of the mob that last hurt them
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
    const by = damageSource?.damagingEntity;
    if (hurtEntity?.typeId !== "minecraft:player" || !by?.isValid || by.typeId === "minecraft:player" || SPECIES[by.typeId]) return;
    trainerAttacker.set(hurtEntity.id, { id: by.id });
});
export function ownedTick() {
    const now = system.currentTick;
    for (const [id, x] of [...engagedBy]) {
        const e = world.getEntity(id), foe = world.getEntity(x.foe);
        if (now > x.until || !e?.isValid || !foe?.isValid) { engagedBy.delete(id); continue; }
        fof.engage(e, foe);
    }
    for (const { typeId: dim } of DimensionTypes.getAll()) {
        let owned = [];
        try { owned = world.getDimension(dim).getEntities({ families: ["owned"] }); } catch (e) { continue; }
        for (const e of owned) {
            if (!SPECIES[e.typeId] || engagedBy.has(e.id)) continue;
            const v = viewOf(e);
            if (!v || v.fainted || v.pastured || !v.owner) continue;
            const hit = trainerAttacker.get(v.owner);
            if (hit && !world.getEntity(hit.id)?.isValid) trainerAttacker.delete(v.owner);
            fof.ownedTick(e, hit?.id);
        }
    }
}
// each wild Pokemon near a player is taken over (cobblemon:scripted_combat), so its species' own panic and retaliation
// give way to this pack's fight or flight
export function takeOver(e) {
    try { if (!isOwned(e) && e.getProperty("cobblemon:scripted_combat") === false) e.setProperty("cobblemon:scripted_combat", true); } catch (err) { }
}
world.afterEvents.entitySpawn.subscribe(({ entity }) => { if (SPECIES[entity?.typeId]) system.run(() => { if (entity.isValid) takeOver(entity); }); });
world.afterEvents.entityLoad?.subscribe?.(({ entity }) => { if (SPECIES[entity?.typeId]) takeOver(entity); });
world.afterEvents.entityRemove?.subscribe?.(({ removedEntityId }) => { forget(removedEntityId); engagedBy.delete(removedEntityId); });
function nearbyViews() {
    for (const p of world.getAllPlayers()) {
        let near = [];
        try { near = p.dimension.getEntities({ location: p.location, maxDistance: 48, families: ["pokemon"] }); } catch (e) { continue; }
        for (const e of near) { if (!SPECIES[e.typeId]) continue; viewOf(e); takeOver(e); }
    }
}

// --- the commands and script events ------------------------------------------------------------------------------------
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity: source }) => {
    if (id === "fightorflight:config") {
        // Fight or Flight's settings: "/scriptevent fightorflight:config [setting [value] | reset [setting]]"
        const said = fof.configure(message);
        try { source?.sendMessage?.(said); } catch (e) { }
        console.warn(`[fight or flight] ${said}`);
    } else if (id === "fightorflight:fof") {
        // testing: "/execute as <pokemon> run scriptevent fightorflight:fof" logs Fight or Flight's view of it: its
        // aggression, attack mode and move, and whom it is angry at; "provoke <player>" provokes it by that player, as a
        // failed capture does; "target <entity type>" by the nearest of that type within 16 blocks; "move <id>" switches
        // its move; "status" uses its status move; on anything that is not a Pokemon it logs the health
        const [verb, name] = String(message ?? "").trim().split(/\s+/);
        if (!SPECIES[source?.typeId]) {
            let hp; try { const h = source.getComponent("minecraft:health"); hp = `${h.currentValue}/${h.effectiveMax}`; } catch (e) { }
            console.warn(`[fight or flight] fof ${source?.typeId} hp ${hp}`);
            return;
        }
        if (verb === "provoke") { const p = world.getPlayers({ name }).at(0); if (p) fof.provoke(source, p); }
        if (verb === "target") { const t = source.dimension.getEntities({ type: name, location: source.location, maxDistance: 16, closest: 1 })[0]; if (t) fof.provoke(source, t); }
        if (verb === "move") console.warn(`[fight or flight] fof switch ${fof.switchMove(source, name)}`);
        if (verb === "status") console.warn(`[fight or flight] fof status ${fof.useStatusMove(source, undefined)}`);
        console.warn(`[fight or flight] fof ${fof.describe(source)}`);
    }
});

system.runInterval(() => { try { nearbyViews(); } catch (e) { } }, 20);
system.runInterval(() => { fetchViews(); }, 5);
system.runInterval(() => { try { ownedTick(); } catch (e) { } }, 4);
fof.start();
