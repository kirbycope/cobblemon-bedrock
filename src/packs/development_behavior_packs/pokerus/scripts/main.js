// Pokerus for Cobblemon for Bedrock (MIT, see POKERUS_LICENSE.txt): a rare infection caught after a wild battle, which
// spreads to the party members beside it, doubles the EVs gained in battle and cures itself after some days of play
// (pokerus.js decides who and when). Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack
// talks to it through the cobblemon-api (api/REFERENCE.md):
// - content.register lays the two marks (pokerus_data.js; their pictures are in this add-on's resource pack) into
//   Cobblemon's MARKS, and the EV boost into EV_BOOSTS, which Cobblemon applies to every EV a marked Pokemon gains;
// - battle.ended says a wild battle was won, lost or ended in a catch (BattleVictoryEvent, isPvW);
// - party.get, pokemon.get and species.get give the party in order with each one's marks and name;
// - pokemon.data keeps the strain and the last day checked with each Pokemon, and pokemon.edit gives and takes the marks.
import { system, world } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as P from "./pokerus.js";
import { POKERUS_MARKS } from "./pokerus_data.js";

export const api = createAddon({ id: "pokerus", name: "Pokerus", version: "2.0.0" });
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[pokerus] ${what}: ${e?.message ?? e}`);

// PokerusEvBoost, as the settings have it: one that has ever had it, times evMultiplier, from battle unless onlyInBattle is off
export const boost = () => ({ marks: [P.INFECTED, P.CURED], multiplier: P.SETTINGS.evMultiplier, battleOnly: !!P.SETTINGS.onlyInBattle });
export const register = () => api.request("content.register", { tables: { MARKS: POKERUS_MARKS, EV_BOOSTS: { pokerus: boost() } } }).catch(warn("content.register"));
api.onReady(register);

const playerOf = (id) => world.getPlayers().find((p) => p.id === String(id));

// a copy of each party member, in slot order: its marks, active mark, Pokerus data and name
export async function readParty(player) {
    const out = [];
    for (const m of await api.request("party.get", { player })) {
        const ref = { owner: player, pid: m.pid }, state = await api.request("pokemon.get", ref);
        const props = {};
        for (const k of [P.X, P.Y, P.LAST_CHECKED_DAY]) { const v = await api.request("pokemon.data.get", { ...ref, key: k }); if (v !== null) props[k] = v; }
        const name = state.nickname || (await api.request("species.get", { species: state.species }).catch(() => null))?.name || "Your Pokemon";
        out.push({ ref, name, marks: [...state.marks], active: state.activeMark ?? null, props, before: JSON.stringify([state.marks, state.activeMark ?? null, props]), told: [] });
    }
    return out;
}
// the io pokerus.js works through, on those copies
export const io = {
    marks: (e) => e.marks, setMarks: (e, ids) => { e.marks = [...ids]; }, setActive: (e, id) => { e.active = id; },
    get: (e, k) => e.props[k], set: (e, k, v) => { e.props[k] = v; }, tell: (e, text) => e.told.push(text(e.name)),
};
// what changed goes back to Cobblemon, and the owner is told
export async function writeParty(player, party) {
    for (const e of party) {
        const [marks, active, props] = JSON.parse(e.before);
        if (JSON.stringify(marks) !== JSON.stringify(e.marks) || active !== e.active) {
            await api.request("pokemon.edit", { ...e.ref, set: { marks: e.marks, activeMark: e.active } }).catch(warn("pokemon.edit"));
        }
        for (const k of [P.X, P.Y, P.LAST_CHECKED_DAY]) {
            if (props[k] !== e.props[k]) await api.request("pokemon.data.set", { ...e.ref, key: k, value: e.props[k] ?? null }).catch(warn("pokemon.data.set"));
        }
        for (const text of e.told) { try { playerOf(player)?.sendMessage(text); } catch (err) { } }
    }
}

// Pokerus's BattleVictoryEvent handlers (isPvW): a wild battle that ended with the foe's team or the player's wiped, or the
// wild Pokemon caught; a battle fled or stopped, and a trainer's or another player's, has no such event for it. Cobblemon
// posts that event after PokemonBattle.end has paid the experience and EVs, so this waits a tick for them.
export async function battleEnded({ kind, players, wiped, captured }) {
    if (kind !== "wild" || !(wiped?.length > 0 || captured)) return;
    await new Promise((resolve) => system.run(resolve));
    for (const player of players ?? []) {
        try {
            const party = await readParty(player);
            P.affectTeamPostBattle(io, party);
            P.tickDay(io, party, Number(playerOf(player)?.getDynamicProperty(P.PLAY_TICKS) ?? 0));
            await writeParty(player, party);
        } catch (e) { warn("after the battle")(e); }
    }
}
api.on("battle.ended", battleEnded);

// testing: "/execute as <player> run scriptevent <namespace>:pokerus_clear" takes Pokerus, its marks and its numbers off
// the player's party, as if they never had it
export async function clear(player) {
    const party = await readParty(player);
    for (const e of party) {
        e.marks = e.marks.filter((m) => m !== P.INFECTED && m !== P.CURED);
        if (e.active === P.INFECTED || e.active === P.CURED) e.active = null;
        for (const k of [P.X, P.Y, P.LAST_CHECKED_DAY]) delete e.props[k];
    }
    await writeParty(player, party);
}

system.run(() => { try { P.loadSettings(); } catch (e) { } });   // the saved settings
// Pokerus's days are the owner's PLAY_TIME; Bedrock keeps no such statistic, so count each player's ticks in the world
system.runInterval(() => {
    for (const p of world.getPlayers()) { try { p.setDynamicProperty(P.PLAY_TICKS, Number(p.getDynamicProperty(P.PLAY_TICKS) ?? 0) + 20); } catch (e) { } }
}, 20);
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id === `${ns}:pokerus_clear`) {
        if (sourceEntity?.typeId !== "minecraft:player") return;
        clear(sourceEntity.id).then(() => console.warn(`[pokerus] pokerus cleared from ${sourceEntity.name}'s party`), warn("pokerus_clear"));
    } else if (id === `${ns}:pokerus_config`) {
        // the settings: "/scriptevent <namespace>:pokerus_config [setting [value] | reset [setting]]"; a change to the EV
        // boost goes to Cobblemon again
        const said = P.configure(message);
        try { sourceEntity?.sendMessage?.(said); } catch (e) { }
        console.warn(`[pokerus] ${said}`);
        if (api.connected) register();
    }
}, { namespaces: [ns] });
