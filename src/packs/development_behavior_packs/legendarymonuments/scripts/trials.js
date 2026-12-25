// The Pokemon Trial Spawner (PokemonTrialSpawnerBlockEntity): a player in Survival within five blocks wakes it, and it calls
// its waves of Pokemon, which nobody can catch, each wave once the last is beaten; then it gives what it holds and rests for
// half an hour. With nobody left within thirty blocks it takes its Pokemon back and waits. port.py's LM_TRIALS has the waves
// and gifts of the buildings' own; one placed by hand has Java's three waves of Zorua.
import { world, system, ItemStack } from "@minecraft/server";
import { LM_TRIALS } from "./monuments_data.js";

const NS = "legendarymonuments", ID = `${NS}:pokemon_trial_spawner`, STATE = `${NS}:trial`, MARK = `${NS}:trial`, PLACED = "lm:trials";
const WAKES = 5, LEAVES = 30, PAUSE = 40, REST = 36000, STEP = 10;
export const PLAIN = {
    waves: [[["zorua level=25 uncatchable=true", 3]], [["zorua level=35 uncatchable=true", 3]], [["zoroark level=50 uncatchable=true", 1]]],
    gives: [["minecraft:emerald", 2, 5, 0.8], ["minecraft:gold_ingot", 3, 8, 0.7], ["minecraft:diamond", 1, 2, 0.25]],
};
let ask = () => Promise.reject(new Error("not connected"));
export function setAsk(fn) { ask = fn; }
const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
const spawners = new Map();   // "<dimension>:<x>,<y>,<z>" -> { dimId, l, trial }
const running = new Map();    // the same -> { wave, mobs, quiet, calling }, of those with a trial on
const keyOf = (dimId, l) => `${dimId}:${l.x},${l.y},${l.z}`;
const know = (dimId, l, trial) => spawners.set(keyOf(dimId, l), { dimId, l, trial });
export function addTrials(dimId, origin, trials) { for (const [x, y, z, n] of trials) know(dimId, { x: origin.x + x, y: origin.y + y, z: origin.z + z }, LM_TRIALS[n]); }
const placed = () => { try { return JSON.parse(world.getDynamicProperty(PLACED) ?? "[]"); } catch (e) { return []; } };
export function recallPlaced() { for (const [dimId, x, y, z] of placed()) know(dimId, { x, y, z }, PLAIN); }
export function trialPlaced(block) {
    const { x, y, z } = block.location, dimId = block.dimension.id;
    know(dimId, { x, y, z }, PLAIN);
    world.setDynamicProperty(PLACED, JSON.stringify([...placed().filter((p) => p.join() !== [dimId, x, y, z].join()), [dimId, x, y, z]]));
}
export function trialGone(dimId, l) {
    const key = keyOf(dimId, l);
    end(key); spawners.delete(key);
    world.setDynamicProperty(PLACED, JSON.stringify(placed().filter((p) => p.join() !== [dimId, l.x, l.y, l.z].join())));
}

const far = (p, l) => Math.hypot(p.location.x - l.x - 0.5, p.location.y - l.y - 0.5, p.location.z - l.z - 0.5);
const fights = (p) => { const mode = p.getGameMode(); return mode !== "Creative" && mode !== "Spectator"; };
const alive = (id) => { try { const e = world.getEntity(id); return !!e?.isValid && !(e.getComponent("minecraft:health")?.currentValue <= 0); } catch (e) { return false; } };
const restKey = (key) => `lm:rest:${key}`;
function end(key) {
    for (const entity of running.get(key)?.mobs ?? []) ask("pokemon.despawn", { entity }).catch(() => { });
    running.delete(key);
}
async function callWave(dim, l, trial, run) {
    run.calling = true; run.quiet = 0;
    const spot = { x: l.x + 0.5, y: l.y, z: l.z + 0.5 };
    try { dim.playSound("trial_spawner.spawn_mob", spot); } catch (e) { }
    for (const [properties, count] of trial.waves[run.wave] ?? []) for (let n = 0; n < count; n++) {
        const angle = Math.random() * Math.PI * 2, radius = 1.5 + Math.random() * 0.75;
        try {
            const { entity } = await ask("pokemon.spawn", { dimension: dim.id, location: { x: spot.x + Math.cos(angle) * radius, y: l.y, z: spot.z + Math.sin(angle) * radius }, properties });
            try { world.getEntity(entity)?.addTag(MARK); } catch (e) { }
            run.mobs.push(entity);
        } catch (e) { warn(properties)(e); }
    }
    run.calling = false;
}
function reward(dim, l, trial, rand = Math.random) {
    for (const [item, low, high, chance] of trial.gives) {
        if (rand() > chance) continue;
        try { dim.spawnItem(new ItemStack(item, low + Math.floor(rand() * (high - low + 1))), { x: l.x + 0.5, y: l.y + 1.1, z: l.z + 0.5 }); } catch (e) { warn(item)(e); }
    }
}
// one spawner's step, every STEP ticks a player is about; answers the state it is left in
export function stepTrial(key, { l, trial }, dim, players) {
    let block;
    try { block = dim.getBlock(l); } catch (e) { return undefined; }
    if (!block) return undefined;
    if (block.typeId !== ID) { end(key); spawners.delete(key); return undefined; }
    const state = block.permutation.getState(STATE), near = (d) => players.some((p) => fights(p) && far(p, l) <= d);
    const turn = (to) => { block.setPermutation(block.permutation.withState(STATE, to)); return to; };
    const noise = (id) => { try { dim.playSound(id, { x: l.x + 0.5, y: l.y + 0.5, z: l.z + 0.5 }); } catch (e) { } };
    if (state === "inactive") return near(WAKES) ? turn("waiting") : state;
    if (state === "waiting") {
        if (!near(WAKES)) return state;
        const run = { wave: 0, mobs: [], quiet: 0, calling: false };
        running.set(key, run);
        noise("trial_spawner.detect_player");
        run.called = callWave(dim, l, trial, run);
        return turn("active");
    }
    if (state === "active") {
        const run = running.get(key);
        // a world closed in the middle of it: its Pokemon go, and it begins again
        if (!run) {
            try { for (const e of dim.getEntities({ tags: [MARK], location: l, maxDistance: LEAVES })) if (![...running.values()].some((r) => r.mobs.includes(e.id))) ask("pokemon.despawn", { entity: e.id }).catch(() => { }); } catch (e) { }
            return turn("waiting");
        }
        if (run.calling) return state;
        if (!near(LEAVES)) { end(key); return turn("waiting"); }
        run.mobs = run.mobs.filter(alive);
        if (run.mobs.length) return state;
        if ((run.quiet += STEP) <= PAUSE) return state;
        if (++run.wave < trial.waves.length) { run.called = callWave(dim, l, trial, run); return state; }
        running.delete(key);
        return turn("ejecting");
    }
    if (state === "ejecting") {
        reward(dim, l, trial);
        noise("trial_spawner.eject_item");
        world.setDynamicProperty(restKey(key), world.getAbsoluteTime() + REST);
        return turn("cooldown");
    }
    if (world.getAbsoluteTime() < (world.getDynamicProperty(restKey(key)) ?? 0)) return state;
    world.setDynamicProperty(restKey(key), undefined);
    return turn("waiting");
}
export const trialRun = (key) => running.get(key);
export function stepTrials() {
    if (!spawners.size) return;
    const players = world.getAllPlayers();
    for (const [key, spawner] of [...spawners]) {
        const here = players.filter((p) => p.dimension.id === spawner.dimId);
        // one with a trial on is stepped with nobody near too, to take its Pokemon back
        if (!running.has(key) && !here.some((p) => far(p, spawner.l) <= LEAVES + 2)) continue;
        try { stepTrial(key, spawner, world.getDimension(spawner.dimId), here); } catch (e) { warn(key)(e); }
    }
}
export function startTrials() { system.runInterval(stepTrials, STEP); }
