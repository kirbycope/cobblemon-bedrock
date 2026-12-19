// Pokerus: a modified version of Pokerus by timinc (Timothy Metcalfe), MIT
// (https://github.com/timinc-cobble/cobblemon-pokerus, v1.8.4/main; licence in POKERUS_LICENSE.txt).
//
// - After a wild battle ends with a winner (BattleVictoryEvent, isPvW), each player in it has their party rolled
//   (PokerusSpreadHandler, PokerusManager.affectTeamPostBattle): one in 65536 chances out of 3 that a party member that
//   never had it catches it, and each member that has it passes it, one time in 3, to each neighbour in the party
//   (the slots either side) that never had it.
// - The strain is two numbers: x from 1 to 15, and y, the days it has left, (x & 3) + 1. A spread copies both.
// - Each such battle also ticks the party's days (PokerusCureHandler, tickDay): a play day is 24000 ticks of the
//   owner's play time (Minecraft's PLAY_TIME stat; Bedrock has none, so the port counts the player's online ticks).
//   Each member remembers the last day it was checked; on a later day an infected one loses a day, and at 0 it is cured.
// - Infected is the pokerus:pokerus mark, cured the pokerus:pokerus_cured mark; each replaces the other and becomes the
//   active mark. A Pokemon that has ever had it gains EVs from battle at evMultiplier times (PokerusEvBoost; Cobblemon
//   applies it, from the boost main.js registers).
//
// The settings are the mod's config, kept as a world property of the changes: "/scriptevent <namespace>:pokerus_config"
// (pokerus beside Cobblemon, cobblemon inside Cobblemon EX) lists what was changed, "<setting>" shows one,
// "<setting> <value>" sets it, "reset [setting]" puts one or all back.
import { makeSettings } from "./settings.js";
import { tr } from "./text.js";

export const INFECTED = "pokerus:pokerus", CURED = "pokerus:pokerus_cured";
export const X = "pokerus_x", Y = "pokerus_y", LAST_CHECKED_DAY = "last_checked_day";   // the Pokemon's own data (pokemon.data)
export const PLAY_TICKS = "pokerus:play_ticks";   // on the player: the stand-in for PLAY_TIME
export const TICKS_PER_DAY = 20 * 60 * 20;

const config = makeSettings("Pokerus", "cobblemon:pokerus_config", {
    wildInfectionChangeNumerator: 3,   // the mod's own spelling
    wildInfectionChanceDenominator: 65536,
    chanceToSpread: 3,
    onlyInfectNewIfNobodyOnTeamHas: false,
    evMultiplier: 2,
    onlyInBattle: true,
});
export const SETTINGS = config.values;
export const { parse: parseSetting, apply: applySettings, load: loadSettings, configure } = config;

export const GAINED = (name) => tr("pokerus.notifications.pokerus.gained", "%1$s has been infected with Pokérus!", name);
export const CURED_TEXT = (name) => tr("pokerus.notifications.pokerus.cured", "%1$s's Pokérus has been cured.", name);

// Random.nextInt(n): 0 to n - 1; nextInt(a, b): a to b - 1
const nextInt = (rand, a, b) => (b === undefined ? Math.floor(rand() * a) : a + Math.floor(rand() * (b - a)));

// `io` reaches the Pokemon: { marks(e) -> ids, setMarks(e, ids), setActive(e, id), get(e, key), set(e, key, value), tell(e, text) }
// (main.js's works on a copy of each party member read through the cobblemon-api, and writes back what changed)
export function hasPokerus(io, e) { return io.marks(e).includes(INFECTED); }
export function hadPokerus(io, e) { return io.marks(e).includes(CURED); }
export function neverHadPokerus(io, e) { return !hasPokerus(io, e) && !hadPokerus(io, e); }
export function hasEverHadPokerus(io, e) { return hasPokerus(io, e) || hadPokerus(io, e); }

// Pokemon.exchangeMark(mark, true): the marks it replaces go, it is added, and it becomes the active mark
function exchangeMark(io, e, id, replaced) {
    const marks = io.marks(e).filter((m) => m !== replaced && m !== id);
    io.setMarks(e, [...marks, id]);
    io.setActive(e, id);
}

export function getPokerus(io, e, rand = Math.random) {
    const sx = io.get(e, X), sy = io.get(e, Y);
    if ((sx === undefined || sy === undefined) && !hasPokerus(io, e)) return null;
    const x = sx ?? nextInt(rand, 1, 16);
    const y = sy ?? (x & 3) + 1;
    return [x, y];
}

export function infectWithPokerus(io, e, spreadFrom = null, rand = Math.random) {
    if (hasEverHadPokerus(io, e)) return false;
    exchangeMark(io, e, INFECTED, CURED);
    const x = spreadFrom ? spreadFrom[0] : nextInt(rand, 1, 16);
    const y = spreadFrom ? spreadFrom[1] : (x & 3) + 1;
    io.set(e, X, x);
    io.set(e, Y, y);
    io.tell(e, GAINED);
    return true;
}

export function curePokerus(io, e) {
    if (!hasPokerus(io, e)) return false;
    io.tell(e, CURED_TEXT);
    exchangeMark(io, e, CURED, INFECTED);
    return true;
}

export function tickPokerus(io, e, rand = Math.random) {
    const strain = getPokerus(io, e, rand);
    if (!strain) return;
    if (strain[1] === 0) { curePokerus(io, e); return; }
    io.set(e, Y, strain[1] - 1);
}

// PokerusManager.affectTeamPostBattle: `party` in slot order
export function affectTeamPostBattle(io, party, s = SETTINGS, rand = Math.random) {
    if (!party.length) return;
    const infected = party.map((e, i) => (hasPokerus(io, e) ? i : -1)).filter((i) => i >= 0);
    tryInfectRandomPartyMember(io, party, s, rand);
    for (const i of infected) {
        for (const offset of [-1, 1]) {
            const target = party[i + offset];
            if (!target) continue;
            const roll = nextInt(rand, s.chanceToSpread);
            if (neverHadPokerus(io, target) && roll === 0) {
                const strain = getPokerus(io, party[i], rand);
                if (strain) infectWithPokerus(io, target, strain, rand);
            }
        }
    }
}
function tryInfectRandomPartyMember(io, party, s, rand) {
    if (party.some((e) => hasEverHadPokerus(io, e)) && s.onlyInfectNewIfNobodyOnTeamHas) return;
    if (nextInt(rand, s.wildInfectionChanceDenominator) >= s.wildInfectionChangeNumerator) return;
    const eligible = party.filter((e) => neverHadPokerus(io, e));
    if (!eligible.length) return;
    infectWithPokerus(io, eligible[nextInt(rand, eligible.length)], null, rand);
}

// PokerusManager.tickDay, with the owner's play time in ticks
export function playDay(playTicks) { return Math.floor(playTicks / TICKS_PER_DAY) + 1; }
export function tickDay(io, party, playTicks, rand = Math.random) {
    const day = playDay(playTicks);
    for (const e of party) {
        const last = io.get(e, LAST_CHECKED_DAY);
        io.set(e, LAST_CHECKED_DAY, day);
        if (last === undefined || day <= last) continue;
        tickPokerus(io, e, rand);
    }
}

// PokerusEvBoost: the EVs a Pokemon gains, multiplied when it has ever had Pokerus (from battle only, by default)
export function evAmount(io, e, amount, fromBattle, s = SETTINGS) {
    return (!s.onlyInBattle || fromBattle) && hasEverHadPokerus(io, e) ? amount * s.evMultiplier : amount;
}
