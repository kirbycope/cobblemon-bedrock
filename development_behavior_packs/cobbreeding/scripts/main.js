// Cobbreeding for Bedrock (the authors' MIT variant, see COBBREEDING_LICENSE.txt): Pokemon left in a pasture with its
// breeding switched on lay eggs, which hatch in the inventory (cobbreeding.js has the mod's rules). Cobblemon runs in
// another pack, or in the same one in Cobblemon EX, and this pack talks to it through the cobblemon-api
// (api/REFERENCE.md):
// - pasture.list names the Pokemon out in each pasture; pokemon.get, pokemon.moves and pokemon.data.get (the neuter
//   flag) give each one as the rules read a parent; species.get and species.list the babies' egg moves, abilities and
//   kinds; pokemon.edit teaches a Mirror Herb holder its egg moves;
// - pasture.use takes a use of a pasture's bottom while it holds eggs, which gives one; pasture.buttons and
//   pasture.button are the breeding switch on the pasture screen, summary.buttons and summary.button the neuter switch
//   on the Summary; pasture.broken clears a pasture's breeding;
// - party.give hatches an egg (hatched, so Cobblemon tells the add-ons with pokemon.hatched), then pokemon.edit lays its
//   egg moves into the moveset and pokemon.data.set keeps it neutered; party.get finds an incubating ability.
// A pasture's breeding switch and eggs are this pack's world properties by the pasture's place, and a laid egg sits on
// the pasture as an entity of this pack's (cobbreeding:pasture_egg), since a pack cannot add states to Cobblemon's block.
import { system, world, ItemStack, EntityComponentTypes, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as cb from "./cobbreeding.js";

export const api = createAddon({ id: "cobbreeding", name: "Cobbreeding", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobbreeding] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobbreeding] ${what}: ${e?.message ?? e}`);

export const EGG_ENTITY = "cobbreeding:pasture_egg";
const CB_PASTURE = "cobbreeding:pasture|", CB_INDEX = "cobbreeding:pastures", CB_ACTIVE = "cobbreeding:activated", CB_CLOCK = "cobbreeding:game_time";
const ICONS = "textures/ui/cobbreeding";
const SHORN = ["wooloo", "mareep"];   // PokemonEgg.hatchEgg: a Wooloo or Mareep hatches shorn
const NATURES = ["hardy", "lonely", "brave", "adamant", "naughty", "bold", "docile", "relaxed", "impish", "lax", "timid", "hasty", "serious",
    "jolly", "naive", "modest", "mild", "quiet", "bashful", "rash", "calm", "gentle", "sassy", "careful", "quirky"];
const SHINY_RATE = 8192;   // Cobblemon's shinyRate
const IV_WORDS = { hp: "hp", atk: "attack", def: "defence", spa: "special_attack", spd: "special_defence", spe: "speed" };

// --- the pastures' records ----------------------------------------------------------------------------------------------
// a pasture by its place: "<dimension>|x,y,z" of its bottom block
export const keyOf = (p) => `${p.dimension}|${p.x},${p.y},${p.z}`;
export function placeOf(key) {
    const [dimension, at] = String(key).split("|"), [x, y, z] = (at ?? "").split(",").map(Number);
    return [x, y, z].every(Number.isFinite) ? { dimension, x, y, z } : null;
}
export function data(key) { try { return JSON.parse(world.getDynamicProperty(CB_PASTURE + key) ?? "null"); } catch (e) { return null; } }
export function save(key, d) {
    world.setDynamicProperty(CB_PASTURE + key, d ? JSON.stringify(d) : undefined);
    const index = new Set(indexed());
    if (d) index.add(key); else index.delete(key);
    world.setDynamicProperty(CB_INDEX, JSON.stringify([...index]));
}
export function indexed() { try { return JSON.parse(world.getDynamicProperty(CB_INDEX) ?? "[]"); } catch (e) { return []; } }
export function activated() { try { return JSON.parse(world.getDynamicProperty(CB_ACTIVE) ?? "{}"); } catch (e) { return {}; } }
const setActivated = (a) => world.setDynamicProperty(CB_ACTIVE, JSON.stringify(a));
// Java's world.getGameTime: ticks the world has run, which always advance, kept as it goes from the time of day's count
export function gameTime(step) {
    const now = (Number(world.getDynamicProperty(CB_CLOCK) ?? world.getAbsoluteTime()) || 0) + step;
    world.setDynamicProperty(CB_CLOCK, now);
    return now;
}

// --- what Cobblemon knows, asked and kept a while -----------------------------------------------------------------------
const speciesCache = new Map(), parentCache = new Map();
let speciesList = null;
export async function species(t, form = null) {
    const k = `${t}|${form ?? ""}`;
    if (!speciesCache.has(k)) speciesCache.set(k, await api.request("species.get", { species: t, ...(form ? { form } : {}) }));
    return speciesCache.get(k);
}
const lookOf = (aspects) => (aspects ?? []).find((a) => a !== "male" && a !== "female" && a !== "genderless") ?? null;
// a species' kinds for a random egg (randomEgg's isLegendary, isMythical, isUltraBeast), from species.list's labels
export async function kinds() {
    if (!speciesList) {
        speciesList = new Map();
        for (const s of await api.request("species.list")) {
            const labels = s.labels ?? [];
            speciesList.set(s.species, { legendary: labels.includes("legendary"), mythical: labels.includes("mythical"), ultraBeast: labels.includes("ultra_beast") });
        }
    }
    return speciesList;
}
// the io chooseEgg reads, from what has been asked already (prefetch first)
export const io = {
    eggMoves: (t, aspects) => speciesCache.get(`${t}|${lookOf(aspects) ?? ""}`)?.eggMoves ?? speciesCache.get(`${t}|`)?.eggMoves ?? [],
    abilities: (t, aspects) => {
        const s = speciesCache.get(`${t}|${lookOf(aspects) ?? ""}`) ?? speciesCache.get(`${t}|`) ?? {};
        return { n: s.abilities ?? [], h: s.hidden ?? [] };
    },
    randomNature: () => NATURES[Math.floor(Math.random() * NATURES.length)],
    shinyRate: SHINY_RATE,
};
// the species a pass may lay, each in its form, and their parents' (for the abilities' slots), asked before chooseEgg
export async function prefetch(eggs) {
    const asks = [];
    for (const { baby, couples } of eggs) {
        if (baby.t === "random") continue;
        const look = cb.formsOf(baby.t)[baby.form]?.[1]?.[0] ?? null;
        asks.push(species(baby.t, look), species(baby.t));
        for (const c of couples) for (const p of c) asks.push(species(p.t, p.look), species(p.t));
    }
    await Promise.all(asks.map((a) => a.catch(() => null)));
}
// a pastured Pokemon as cobbreeding.js reads a parent: its look and gender, neutered, what it holds, its IVs, nature,
// ability, ball, shininess, original trainer (else its owner), alpha, region bias and every move it knows or can relearn
export async function parent(id) {
    const kept = parentCache.get(id);
    if (kept && kept.until > system.currentTick) return kept.p;
    const ref = { entity: id };
    const [s, m, neutered] = await Promise.all([api.request("pokemon.get", ref), api.request("pokemon.moves", ref), api.request("pokemon.data.get", { ...ref, key: cb.NEUTERED })]);
    const p = { id, t: s.species, look: s.form ?? null, aspects: [...(s.form ? [s.form] : []), s.gender], gender: s.gender, neutered: !!neutered,
        held: String(s.heldItem ?? "").replace(/^cobblemon:/, ""), ivs: s.ivs, nature: s.nature, ability: s.ability, ball: s.ball ?? "cobblemon:poke_ball",
        shiny: !!s.shiny, ot: s.originalTrainer ?? s.owner, alpha: !!s.alpha, bias: s.regionBias ?? undefined, known: m.accessible ?? [], benched: m.benched ?? [] };
    parentCache.set(id, { p, until: system.currentTick + 200 });   // ten seconds: a held item or a move changed shows by the next
    return p;
}

// --- the egg on the pasture -------------------------------------------------------------------------------------------
function eggSpot(place) { return { x: place.x + 0.5, y: place.y, z: place.z + 0.5 }; }
function eggsAt(dimension, place) {
    try { return dimension.getEntities({ type: EGG_ENTITY, location: eggSpot(place), maxDistance: 0.75 }); } catch (e) { return []; }
}
// the pasture's bottom shows an egg while it holds any (the mod's has_egg state and pasture_bottom_egg model)
export function showEgg(place, shown) {
    let dimension;
    try { dimension = world.getDimension(place.dimension); } catch (e) { return; }
    const there = eggsAt(dimension, place);
    if (shown && !there.length) { try { dimension.spawnEntity(EGG_ENTITY, eggSpot(place)); } catch (e) { } }
    if (!shown) for (const e of there) { try { e.remove(); } catch (err) { } }
    for (const e of there.slice(1)) { try { e.remove(); } catch (err) { } }
}

// --- the eggs as items ------------------------------------------------------------------------------------------------
export function eggItem(egg) {
    const item = new ItemStack(cb.EGG, 1);
    item.setDynamicProperty(cb.EGG_DATA, JSON.stringify(egg.p));
    item.setDynamicProperty(cb.TIMER, egg.m);
    lore(item, egg.p, egg.m);
    return item;
}
const names = new Map();   // species id -> name, for the egg's lore
function lore(item, props, timer) {
    const lines = cb.eggName(props, (t) => names.get(t) ?? t);
    try { item.setLore([...lines, cb.ticksToTime(timer)].map((l) => `§r§f${l}`)); } catch (e) { }
}
export function eggOf(item) { try { return JSON.parse(item.getDynamicProperty(cb.EGG_DATA) ?? "null"); } catch (e) { return null; } }

// PokemonEgg.hatchEgg: the Pokemon its properties make, at level 1 and friendship 120, rolled an alpha at alphaChances,
// its egg moves laid into its first moveset, a Wooloo or Mareep shorn, into the party or the PC and the Pokedex, through
// Cobblemon's party.give. A random egg (two Ditto) picks its species now (randomEgg)
export function hatchWords(t, props, look, alpha) {
    const w = [t, "level=1", "friendship=120", ...(alpha ? ["alpha"] : [])];
    if (look) w.push(`form=${look}`);
    for (const k of ["ability", "nature", "pokeball", "gender"]) if (props[k]) w.push(`${k}=${props[k]}`);
    if (props.shiny !== undefined) w.push(`shiny=${!!props.shiny}`);
    for (const [k, v] of Object.entries(props.ivs ?? {})) if (IV_WORDS[k]) w.push(`${IV_WORDS[k]}_iv=${v}`);
    return [...w, ...(props.words ?? [])];
}
export async function hatch(player, props) {
    let sp;
    if (props?.species === "random") { const k = await kinds(); sp = cb.randomEgg((t) => k.get(t)); }
    else sp = props && cb.eggSpecies(props);
    if (!sp?.t) { player.sendMessage(cb.TEXT.unresolved); return null; }
    try {
        const { looks, bias } = cb.resolveForm(sp.t, sp.form, props);
        const forms = (await species(sp.t)).forms ?? [], look = looks.find((a) => forms.includes(a)) ?? null;
        const alpha = cb.rollAlpha(props);
        let given;
        try {
            given = await api.request("party.give", { player: player.id, properties: hatchWords(sp.t, props, look, alpha), hatched: true,
                sheared: SHORN.includes(cb.keyOfType(sp.t)), ...(bias ? { regionBias: bias } : {}) });
        } catch (e) {
            player.sendMessage(e?.code === "denied" ? "§cThe party and the PC are full." : `§c${cb.TEXT.hatchFail}`);
            return null;
        }
        const ref = given.pid ? { owner: player.id, pid: given.pid } : { owner: player.id, box: given.box, slot: given.slot };
        if (props.moves?.length) {
            const known = (await api.request("move.get", { moves: props.moves })).moves ?? {};
            const now = await api.request("pokemon.get", ref);
            await api.request("pokemon.edit", { ...ref, set: { moves: cb.applyEggMoves(now.moves ?? [], props.moves.filter((m) => known[m])) } });
        }
        if (props.neutered === true || props.neutered === "true") await api.request("pokemon.data.set", { ...ref, key: cb.NEUTERED, value: true });
        return given;
    } catch (e) {
        console.warn(`[cobbreeding] egg hatching failed: ${e?.message ?? e}`);
        player.sendMessage(`§c${cb.TEXT.hatchFail}`);
        return null;
    }
}

// the eggs in each player's inventory, once a second (PokemonEgg.inventoryTick): twice as fast with an incubating
// ability in the party
const incubating = new Map();   // player id -> { on, until }
async function partyIncubates(player) {
    const kept = incubating.get(player.id);
    if (kept && kept.until > system.currentTick) return kept.on;
    let on = false;
    try { on = (await api.request("party.get", { player: player.id })).some((m) => cb.INCUBATORS.includes(m.ability)); } catch (e) { }
    incubating.set(player.id, { on, until: system.currentTick + 100 });
    return on;
}
export async function tickEggs() {
    if (!api.connected) return;
    for (const player of world.getPlayers()) {
        let inv;
        try { inv = player.getComponent(EntityComponentTypes.Inventory)?.container; } catch (e) { continue; }
        if (!inv) continue;
        let fast;
        for (let i = 0; i < inv.size; i++) {
            let item;
            try { item = inv.getItem(i); } catch (e) { continue; }
            if (item?.typeId !== cb.EGG) continue;
            fast ??= await partyIncubates(player);
            if (!player.isValid) return;
            const now = inv.getItem(i);   // the slot again, after the wait
            if (now?.typeId !== cb.EGG) continue;
            const step = cb.tickEgg(now.getDynamicProperty(cb.TIMER), fast);
            if (step.hatch) { inv.setItem(i, undefined); hatch(player, eggOf(now)).catch(warn("hatch")); continue; }
            now.setDynamicProperty(cb.TIMER, step.timer);
            lore(now, eggOf(now) ?? {}, step.timer);
            inv.setItem(i, now);
        }
    }
}

// --- the pastures, every pastureBlockUpdateTicks -----------------------------------------------------------------------
export async function tickPasture(key, ids, now, mirrorNow) {
    const place = placeOf(key);
    if (!place) return;
    let block;
    try { block = world.getDimension(place.dimension).getBlock(place); } catch (e) { return; }   // unloaded: it waits
    if (!block) return;
    if (block.typeId !== "cobblemon:pasture") { if (data(key)) save(key, null); showEgg(place, false); return; }
    const active = activated()[key] !== undefined;
    let d = data(key);
    if (!d && !active) { showEgg(place, false); return; }
    // the parents, asked only when something reads them: a switched-on pasture, or a Mirror Herb's turn
    const parents = active || mirrorNow ? (await Promise.all(ids.map((id) => parent(id).catch(() => null)))).filter(Boolean) : [];
    if (mirrorNow) {
        for (const holder of parents) {
            if (holder.held !== "mirror_herb") continue;
            const baby = cb.getBaby(holder.t, cb.formIndex(holder.t, holder.aspects));
            await species(baby.t, cb.formsOf(baby.t)[baby.form]?.[1]?.[0] ?? null).catch(() => null);
            await species(baby.t).catch(() => null);
            const add = cb.mirrorHerbMoves(holder, parents, io.eggMoves).filter((m) => !holder.benched.includes(m));
            if (add.length) {
                holder.benched.push(...add);
                await api.request("pokemon.edit", { entity: holder.id, set: { benchedMoves: holder.benched } }).catch(warn("Mirror Herb"));
            }
        }
    }
    const eggs = active ? cb.possibleEggs(parents) : [];
    const before = d && JSON.stringify(d);   // a new pasture's data is saved whatever its first pass does
    if (!d) {
        if (!eggs.length) { showEgg(place, false); return; }
        d = cb.newPasture(now);
    }
    if (eggs.length) await prefetch(eggs);
    const made = [];
    const laid = cb.tickPasture(d, now, active, eggs, (e) => { const egg = makeEggNow(e); made.push(egg); return egg; });
    if (laid) {
        try { block.dimension.playSound("mob.chicken.plop", { x: place.x + 0.5, y: place.y + 0.5, z: place.z + 0.5 }); } catch (e) { }
    }
    showEgg(place, cb.hasEggs(d));
    if (JSON.stringify(d) !== before) save(key, d);
}
// the egg chooseEgg makes, its timer by its species (a random egg's by a random species)
function makeEggNow(eggs) {
    const p = cb.chooseEgg(eggs, io);
    if (!p) return null;
    const sp = p.species === "random" ? null : cb.eggSpecies(p);
    return { p, m: cb.eggTimer(sp?.t ?? cb.anyType()) };
}
let ticking = false;
export async function tickPastures() {
    if (!api.connected || ticking) return;
    ticking = true;
    try {
        const now = gameTime(cb.PASTURE_TICKS), { mirror } = cb.timing();
        // the TICKER runs when the game time is a multiple of 40, and the Mirror Herb when it is one of mirrorHerbTimeInTicks
        const mirrorNow = Math.floor(now / mirror) !== Math.floor((now - cb.PASTURE_TICKS) / mirror);
        const groups = new Map();
        for (const { pasture, pokemon } of await api.request("pasture.list")) groups.set(keyOf(pasture), pokemon);
        for (const key of new Set([...groups.keys(), ...indexed(), ...Object.keys(activated())])) {
            try { await tickPasture(key, groups.get(key) ?? [], now, mirrorNow); } catch (e) { console.warn(`[cobbreeding] pasture ${key}: ${e?.message ?? e}`); }
        }
    } catch (e) { warn("pastures")(e); }
    finally { ticking = false; }
}

// --- what Cobblemon asks of it -----------------------------------------------------------------------------------------
// PastureBlockMixin.onUse: the bottom with eggs in it gives one, in place of the pasture screen
export function useAnswer({ player, pasture, part }) {
    if (part !== "bottom" || !pasture) return null;
    const key = keyOf(pasture), d = data(key);
    if (!cb.hasEggs(d)) return null;
    const egg = cb.takeEgg(d);
    save(key, d);
    const p = world.getPlayers().find((x) => x.id === String(player));
    if (p) {
        const left = p.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(eggItem(egg));
        if (left) p.dimension.spawnItem(left, p.location);
    }
    showEgg(pasture, cb.hasEggs(d));
    return { handled: true };
}
// PastureBreedingButton, crossed out while breeding is off
export function pastureButtons({ pasture }) {
    if (!pasture) return null;
    return { id: "breeding", label: "Toggle breeding", icon: `${ICONS}/breed_${activated()[keyOf(pasture)] !== undefined ? "y" : "n"}` };
}
// ToggleBreedingPacket: off for anyone; on for a player under the activation limit
export function toggleBreeding({ player, pasture, id }) {
    if (id !== "breeding" || !pasture) return false;
    const key = keyOf(pasture), active = activated();
    if (active[key] !== undefined) { delete active[key]; setActivated(active); return false; }
    const mine = Object.values(active).filter((p) => p === String(player)).length;
    if (!cb.canActivate(mine)) { world.getPlayers().find((x) => x.id === String(player))?.sendMessage(cb.TEXT.tooMany); return false; }
    active[key] = String(player);
    setActivated(active);
    return true;
}
// PastureBlockMixin.onBroken: its breeding goes, eggs and all, and it is no longer activated
export function pastureBroken({ dimension, location }) {
    const place = { dimension, x: location.x, y: location.y, z: location.z }, key = keyOf(place);
    if (data(key)) save(key, null);
    const active = activated();
    if (active[key] !== undefined) { delete active[key]; setActivated(active); }
    showEgg(place, false);
}
// ToggleNeuterButton on your own Pokemon, crossed out while it is neutered
export async function summaryButtons({ pokemon, own }) {
    if (!own) return null;
    const neutered = await api.request("pokemon.data.get", { ...pokemon, key: cb.NEUTERED });
    return { id: "neuter", label: "neuter", icon: `${ICONS}/neuter_${neutered ? "y" : "n"}` };
}
// ToggleNeuterPacket: only the original trainer may (the OT kept through trades, else the one who has it)
export async function toggleNeuter({ player, pokemon, id }) {
    if (id !== "neuter") return false;
    const p = world.getPlayers().find((x) => x.id === String(player));
    const state = await api.request("pokemon.get", pokemon);
    if (state.originalTrainer && p && state.originalTrainer !== p.name) { p.sendMessage(cb.TEXT.notOt); return false; }
    const neutered = await api.request("pokemon.data.get", { ...pokemon, key: cb.NEUTERED });
    await api.request("pokemon.data.set", { ...pokemon, key: cb.NEUTERED, ...(neutered ? {} : { value: true }) });   // none clears it
    if (pokemon.entity) parentCache.delete(pokemon.entity);
    try { p?.playSound("random.click"); } catch (e) { }
    return !neutered;
}

api.answer("pasture.use", useAnswer);
api.answer("pasture.buttons", pastureButtons);
api.answer("pasture.button", toggleBreeding);
api.answer("summary.buttons", summaryButtons);
api.answer("summary.button", toggleNeuter);
api.on("pasture.broken", pastureBroken);
// the species' names, and the ones this world can breed: again whenever an add-on registers species (MissingMons')
const syncSpecies = () => api.request("species.list").then((list) => {
    for (const s of list) names.set(s.species, s.name);
    cb.keepSpecies(new Set(list.map((s) => s.species)));
    speciesList = null;   // kinds() asks again
}).catch(warn("species.list"));
api.on("content.registered", ({ species }) => { if (species?.length) syncSpecies(); });
api.onReady(() => {
    syncSpecies();
});
system.runInterval(() => { tickEggs().catch(warn("eggs")); }, 20);
system.runInterval(() => { tickPastures(); }, cb.PASTURE_TICKS);

// --- the commands and the settings ------------------------------------------------------------------------------------
// CobbreedingCommand: givepokemonegg (egg give), hatchpokemonegg (egg hatch) and cobbreeding info and decrypt; its reload
// is the settings' script event, which reads them at once
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
const holding = (player) => {
    const inv = player?.getComponent(EntityComponentTypes.Inventory)?.container, item = inv?.getItem(player.selectedSlotIndex);
    return item?.typeId === cb.EGG ? { inv, item, slot: player.selectedSlotIndex } : null;
};
const playerOf = (origin, players) => (players ?? []).find((p) => p?.isValid) ?? (origin.sourceEntity?.typeId === "minecraft:player" ? origin.sourceEntity : undefined);
// getEggFromPokemonProperties: a species ("random" for the egg two Ditto lay), the rest of the words kept for the hatch
export async function eggFromWords(text) {
    const words = String(text ?? "").split(/\s+/).filter(Boolean);
    const named = words.find((w) => !w.includes("=")) ?? words.find((w) => w.toLowerCase().startsWith("species="))?.split("=")[1];
    if (!named) return null;
    const rest = words.filter((w) => w !== named && !w.toLowerCase().startsWith("species="));
    const flag = (k) => rest.find((w) => w.toLowerCase().startsWith(`${k}=`))?.split("=")[1];
    if (named.toLowerCase() === "random") return { p: { species: "random", words: rest }, m: cb.eggTimer(cb.anyType()) };
    const s = await api.request("species.get", { species: named }).catch(() => null);
    if (!s) return null;
    const p = { species: cb.keyOfType(s.species), words: rest.filter((w) => !/^(form|neutered)=/i.test(w)) };
    if (flag("form")) p.form = flag("form");
    if (flag("neutered")) p.neutered = /^(true|yes)$/i.test(flag("neutered"));
    return { p, m: cb.eggTimer(s.species) };
}
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    const P = CustomCommandParamType;
    try {
        registry.registerCommand({ name: `${ns}:givepokemonegg`, description: "Gives a player a Pokemon egg of these properties (Cobbreeding's egg give)",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: P.PlayerSelector, name: "player" }, { type: P.String, name: "properties" }] },
        (origin, players, properties) => {
            const player = playerOf(origin, players);
            if (!player) return bad("No player");
            system.run(() => eggFromWords(properties).then((egg) => {
                if (!egg) { (origin.sourceEntity ?? player).sendMessage?.(`§c${cb.TEXT.noSpecies}`); return; }
                const left = player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(eggItem(egg));
                if (left) player.dimension.spawnItem(left, player.location);
                (origin.sourceEntity ?? player).sendMessage?.(cb.TEXT.gave(player.name));
            }, warn("givepokemonegg")));
            return ok("");
        });
        registry.registerCommand({ name: `${ns}:hatchpokemonegg`, description: "Hatches the Pokemon egg a player holds (Cobbreeding's egg hatch)",
            permissionLevel: CommandPermissionLevel.GameDirectors, mandatoryParameters: [{ type: P.PlayerSelector, name: "player" }] },
        (origin, players) => {
            const player = playerOf(origin, players), held = holding(player);
            if (!held) return bad("No Pokemon egg in the main hand.");
            system.run(() => { held.item.setDynamicProperty(cb.TIMER, 0); held.inv.setItem(held.slot, held.item); });
            return ok(cb.TEXT.hatched(player.name));
        });
        registry.registerEnum(`${ns}:cobbreedingaction`, ["info", "decrypt"]);
        registry.registerCommand({ name: `${ns}:cobbreeding`, description: "Cobbreeding: info, or decrypt to show the Pokemon in the egg a player holds",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: P.Enum, name: `${ns}:cobbreedingaction` }], optionalParameters: [{ type: P.PlayerSelector, name: "player" }] },
        (origin, action, players) => {
            if (action === "info") return ok(cb.TEXT.info());
            const player = playerOf(origin, players), held = holding(player);
            if (!held) return bad("No Pokemon egg in the main hand.");
            return ok(`${cb.propertiesString(eggOf(held.item) ?? {})}\n${cb.TEXT.decrypted(player.name)}`);
        });
    } catch (e) { console.warn(`[cobbreeding] commands: ${e}`); }
});
system.run(() => { try { cb.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:cobbreeding_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:cobbreeding_config`) return;
    const said = cb.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobbreeding] ${said}`);
}, { namespaces: [ns] });
