// Cobblemon Unchained for Cobblemon for Bedrock (MIT, see UNCHAINED_LICENSE.txt): a player's Counter records unlock better
// chances of a hidden ability, perfect IVs and shininess for the Pokemon they meet (unchained.js). Cobblemon runs in
// another pack, or in the same one in Cobblemon EX, and this pack talks to it through the cobblemon-api
// (api/REFERENCE.md):
// - it hears of each Pokemon a player meets: pokemon.spawned (a natural spawn about the nearest player, a habitat's, a
//   fossil revived, one fished up or drawn by a snack), pokemon.captured and pokemon.hatched;
// - it reads the Pokemon and its species from Cobblemon (pokemon.get, species.get), the player's scores from the Counter
//   add-on ("scores"), and whether a booster's whitelist and blacklist take it from the Tim Core add-on ("match");
// - a booster that wins changes the Pokemon with pokemon.edit (ability, IVs, shiny), breaks Counter's streaks it names
//   ("break_streak") and reserves a wild one for the player through Tim Core ("reserve").
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as un from "./unchained.js";

export const api = createAddon({ id: "unchained", name: "Cobblemon Unchained", version: "2.0.0" });
const ns = api.commandNamespace;

const SPAWN_REACH = 128;   // Bedrock spawns mobs up to 128 blocks from a player
// the context each kind of spawn boosts in (a herd member's or a command's, none)
const CONTEXTS = { natural: "spawn", habitat: "spawn", fossil: "resurrection", fished: "fish", snack: "snack" };
// Java runs the fishing and snack boosters before Counter records the Pokemon; here Counter has recorded it already when
// its scores are asked for, so that one record comes off them
const RECORDED_FIRST = { fish: "fish", snack: "snack" };
const playerOf = (id) => world.getPlayers().find((p) => p.id === String(id));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const counterSpecies = (typeId) => String(typeId ?? "").replace(/^[^:]*:/, "").replace(/^p\d+_/, "");

// AbstractBoosterRunner for each booster of a context, in order (hidden, IVs, shiny), for the player the Pokemon came to.
// ref names the Pokemon as the requests take it; entity is its entity id when it is out in the world, for a reservation.
// Each booster reads the player's scores afresh, as the one before may have broken a streak.
export async function boost(player, ref, context, entity = null) {
    if (!player?.isValid) return;
    const names = un.boostersFor(context).filter((name) => un.SETTINGS[name]?.enabled);
    if (!names.length) return;
    const pokemon = await api.request("pokemon.get", ref);
    const species = await api.request("species.get", { species: pokemon.species, ...(pokemon.form ? { form: pokemon.form } : {}) });
    const speciesName = pokemon.form ? (await api.request("species.get", { species: pokemon.species })).name : species.name;   // the species', not the form's
    // the ability it has, or (one that has not been in battle yet) the one it would roll
    let ability = pokemon.ability ?? pick(species.abilities?.length ? species.abilities : [null]), ivs = { ...(pokemon.ivs ?? {}) }, shiny = !!pokemon.shiny;
    const form = pokemon.formName ?? "Normal", less = RECORDED_FIRST[context];
    for (const name of names) {
        try {
            const cfg = un.SETTINGS[name], edits = {};
            const scores = await api.request("scores", { player: player.id, species: pokemon.species, form }, "cobbled_counter");
            const scoreOf = (ct, st) => Math.max(0, (scores?.[ct]?.[st] ?? 0) - (ct === less ? 1 : 0));
            // Tim Core's matchers for the whitelist and blacklist, asked in one request
            const listed = [...new Set([...(cfg.whitelist ?? []), ...(cfg.blacklist ?? [])].map(String))];
            const answers = listed.length ? await api.request("match", { ...ref, matchers: listed }, "tim_core") : [];
            const matched = new Map(listed.map((m, i) => [m, !!answers[i]]));
            const view = {
                species: counterSpecies(pokemon.species), form, speciesName,
                info: { abilities: species.abilities ?? [], hidden: species.hidden ?? [] }, ability, ivs, shiny,
                matches: (m) => matched.get(String(m)) ?? false,
                setAbility: (a) => { edits.ability = ability = a; },
                setIvs: (v) => { edits.ivs = ivs = v; },
                makeShiny: () => { edits.shiny = shiny = true; },
            };
            const r = un.runBooster(name, view, scoreOf);
            for (const line of r.log) console.warn(`[unchained] ${line}`);
            if (!r.applied) continue;
            await api.request("pokemon.edit", { ...ref, set: edits });
            if (r.breaks.length) await api.request("break_streak", { player: player.id, types: r.breaks }, "cobbled_counter");
            if (r.reserve && entity) await api.request("reserve", { entity, player: player.id }, "tim_core");
            if (r.notify) player.sendMessage(r.notify);
        } catch (e) { console.warn(`[unchained] ${name}: ${e?.message ?? e}`); }
    }
}

// the Pokemon a player meets
api.on("pokemon.spawned", ({ entity, cause, player }) => {
    const context = CONTEXTS[cause];
    if (!context || (cause === "habitat" && !un.SETTINGS.boostActivatedHabitatSpawns)) return;
    if (cause !== "natural") { const p = playerOf(player); if (p) boost(p, { entity }, context, entity).catch(() => { }); return; }
    // a natural spawn: for the nearest player (PlayerSpawner's cause), once its wild level is set
    system.runTimeout(() => {
        try {
            const e = world.getEntity(String(entity));
            if (!e?.isValid) return;
            const p = e.dimension.getPlayers({ location: e.location, maxDistance: SPAWN_REACH, closest: 1 })[0];
            if (p) boost(p, { entity }, "spawn", entity).catch(() => { });
        } catch (err) { }
    }, 2);
});
// the party slot or PC box position it went to
const keptRef = (player, pid, box, slot) => (pid !== null && pid !== undefined ? { owner: player, pid } : { owner: player, box, slot });
api.on("pokemon.captured", ({ player, pid, box, slot }) => {
    const p = playerOf(player);
    if (p && (pid != null || (box != null && slot != null))) boost(p, keptRef(player, pid, box, slot), "capture").catch(() => { });
});
api.on("pokemon.hatched", ({ player, pid, box, slot }) => {
    const p = playerOf(player);
    if (p && (pid != null || (box != null && slot != null))) boost(p, keptRef(player, pid, box, slot), "egg").catch(() => { });
});

system.run(() => { try { un.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:unchained_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:unchained_config`) return;
    const said = un.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[unchained] ${said}`);
}, { namespaces: [ns] });
