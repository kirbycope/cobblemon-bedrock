// Cobblemon Counter for Cobblemon for Bedrock (MIT, see COUNTER_LICENSE.txt): each player's counts and streaks of the
// Pokemon they capture, knock out, resurrect, fish up, hatch and draw with a snack (counter.js), kept in their own records
// (store.js), with the Counter item that shows them and the /cobbled_counter command. Cobblemon runs in another pack and
// tells this one through the cobblemon-api (api/REFERENCE.md): pokemon.captured, pokemon.fainted (a wild one, on the
// foe's side) and pokemon.spawned (a fossil revived, a Pokemon fished up, one drawn by a snack), each with the Pokemon's
// form name, and answers Unchained's "scores" and "break_streak". In Cobblemon EX, the same pack as Cobblemon, Cobblemon
// records in place instead (store.record), at the moment each of Java's events comes, so Unchained's boosters after it
// read the record, and an egg hatching is recorded too.
import { world, system, CommandPermissionLevel, CustomCommandParamType as P, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as counter from "./counter.js";
import * as store from "./store.js";

export const api = createAddon({ id: "cobbled_counter", name: "Cobblemon Counter", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobbled_counter] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const inPack = ns !== api.id;   // Cobblemon EX: Cobblemon's host is in this pack, and records in place

store.setLookup((species) => api.request("species.get", { species }).then((s) => s?.name));
const playerOf = (id) => world.getPlayers().find((p) => p.id === id);
const isPokemon = (e) => /^cobblemon:p\d+_/.test(e?.typeId ?? "");
const SPAWN_TYPES = { fossil: "resurrection", fished: "fish", snack: "snack" };

if (!inPack) {
    // Counter's CatchHandler, BattleFaintedHandler (a wild Pokemon knocked out on the other side of a player's battle),
    // FossilRevivedHandler, FishedUpHandler and SnackedHandler
    api.on("pokemon.captured", ({ player, species, formName }) => store.record(playerOf(player), species, formName, "capture"));
    api.on("pokemon.fainted", ({ species, formName, side, wild, players }) => {
        if (side !== "foe" || !wild) return;
        for (const id of players ?? []) store.record(playerOf(id), species, formName, "ko");
    });
    api.on("pokemon.spawned", ({ species, formName, cause, player }) => {
        const type = SPAWN_TYPES[cause];
        if (type && player) store.record(playerOf(player), species, formName, type);
    });
}
system.run(() => { try { counter.loadSettings(); } catch (e) { } });   // the saved settings

// for Unchained's boosters: a player's scores for one species and form (every counter type's count and streak), and their
// streaks broken when a booster says so
const online = (id) => {
    const p = playerOf(id);
    if (!p) throw Object.assign(new Error(`${id} is not online`), { code: "not_found" });
    return p;
};
api.answer("scores", ({ player, species, form }) => {
    const data = store.data(online(player)), sp = counter.speciesOf(species), f = form ?? "Normal";
    return Object.fromEntries(counter.COUNTER_TYPES.map((t) => [t, Object.fromEntries(counter.SCORE_TYPES.map((st) => [st, counter.score(data, t, st, sp, f)]))]));
});
api.answer("break_streak", ({ player, types }) => {
    const p = online(player), data = store.data(p), list = (Array.isArray(types) ? types : [types]).filter((t) => counter.COUNTER_TYPES.includes(t));
    for (const t of list) counter.breakStreak(data, t);
    if (list.length) { store.save(p); store.lore(p); }
    return list;
});

// CounterItem: used on a Pokemon it shows that species and form's counts (Count Mode); used in the air, the streaks. A
// usable item's right press reaches the scripts as a use, on a Pokemon or not, so the use looks where the player does: a
// Pokemon within reach is the Count Mode's, and anything else switches back to Streak Mode
const REACH = 6;
function countMode(player, target) {
    api.request("pokemon.get", { entity: target.id })
        .then((p) => store.setMode(player, { species: counter.speciesOf(p.species), form: p.formName ?? "Normal" }))
        .catch(() => { });
}
world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const { player, target, itemStack } = event;
    if (itemStack?.typeId !== counter.ITEM || !isPokemon(target)) return;
    event.cancel = true;
    system.run(() => countMode(player, target));
});
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    if (itemStack?.typeId !== counter.ITEM || !player?.isValid) return;
    let target;
    try { target = player.getEntitiesFromViewDirection({ maxDistance: REACH }).map((hit) => hit.entity).find((e) => e?.isValid && isPokemon(e)); } catch (e) { }
    if (target) countMode(player, target);
    else if (store.mode(player)) store.setMode(player, null);
});

// /cobbled_counter for one player: the species by name or identifier, the form by name (any case), both asked of
// Cobblemon; a changed count is told to them as a record is, a changed streak is not (CounterManager.setCountScore and
// setStreakScore's patches)
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
function run(player, args, reply) {
    const data = store.data(player);
    const r = counter.runCommand(data, { ...args, player: player.name }, store.nameOf);
    if (r.error) return reply(r.error, false);
    if (r.changed) system.run(() => {
        try {
            store.save(player);
            if (args.scoreType === "count") store.tell(player, counter.broadcastLine(args.type, store.nameOf(args.species), args.form, counter.countScore(data, args.type, args.species, args.form), null));
            store.lore(player);
        } catch (e) { }
    });
    return reply(r.text, true);
}
async function resolve(args) {
    const s = await api.request("species.get", { species: args.species }).catch(() => null);
    if (!s) return { error: `Unknown species ${args.species}` };
    const species = counter.speciesOf(s.species);
    store.remember(species, s.name);
    if (!args.form) return { species, form: null };
    const named = await Promise.all((s.forms ?? []).map((f) => api.request("species.get", { species: s.species, form: f }).then((x) => x.formName).catch(() => null)));
    const form = ["Normal", ...new Set(named.filter(Boolean))].find((f) => f.toLowerCase() === String(args.form).toLowerCase());
    return form ? { species, form } : { error: `Unknown form ${args.form} for ${s.name}` };
}
function command(origin, action, players, type, scoreType, species, form, score) {
    const src = origin.sourceEntity ?? origin.initiator, by = src?.typeId === "minecraft:player" ? src : undefined;
    if (counter.OPERATOR_ACTIONS.includes(action) && by && by.playerPermissionLevel < 2) return bad("You do not have permission to change a score");
    const player = players?.[0];
    if (!player) return bad("No player was found");
    const args = { action, type, scoreType, species: null, form: null, score };
    if (!species) return run(player, args, (text, good) => (good ? ok(text) : bad(text)));
    // a species named: Cobblemon is asked for it, and the answer comes back as a message
    const say = (text, good) => {
        try { if (by) by.sendMessage(good ? text : `§c${text}`); else console.warn(`[cobbled_counter] ${text}`); } catch (e) { }
    };
    resolve({ species, form }).then((r) => (r.error ? say(r.error, false) : run(player, { ...args, ...r }, say)));
    return undefined;
}
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    try {
        // Counter's /cobbled_counter (GetScoreCommand and the rest): anyone may read a score, an operator change one
        registry.registerEnum(`${ns}:counteraction`, counter.ACTIONS);
        registry.registerEnum(`${ns}:countertype`, counter.COUNTER_TYPES);
        registry.registerEnum(`${ns}:scoretype`, counter.SCORE_TYPES);
        registry.registerCommand({
            name: `${ns}:cobbled_counter`, permissionLevel: CommandPermissionLevel.Any,
            description: "Counter: a player's capture, KO, resurrection, fishing, hatching or snacking count or streak",
            mandatoryParameters: [{ type: P.Enum, name: `${ns}:counteraction` }, { type: P.PlayerSelector, name: "player" },
                { type: P.Enum, name: `${ns}:countertype` }, { type: P.Enum, name: `${ns}:scoretype` }],
            optionalParameters: [{ type: P.String, name: "species" }, { type: P.String, name: "form" }, { type: P.Integer, name: "score" }],
        }, command);
    } catch (e) { console.warn(`[cobbled_counter] commands: ${e}`); }
});
// the settings: "/scriptevent <namespace>:counter_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:counter_config`) return;
    const said = counter.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobbled_counter] ${said}`);
}, { namespaces: [ns] });
