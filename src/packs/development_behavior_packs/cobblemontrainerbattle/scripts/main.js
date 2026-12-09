// Cobblemon Trainer Battle for Bedrock (GPL-3.0, see TRAINER_BATTLE_LICENSE.txt): its trainers, mannequins, tickets,
// VS Seekers, rental Pokemon, advancements and commands (trainerbattle.js), and its AI (ai.js). Cobblemon runs in another
// pack, or in the same one in Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - battle.start runs each battle, naming this pack its actor (battle.choose and battle.next are ai.js's answers), with
//   the core's stand-in trainer when no entity stands for it, and the player's party swapped for clones at 50 (flat) or
//   for the rentals (party); battle.ended settles it, battle.end ends one the player fled or whose trainer died;
// - party.get, pokemon.get and species.get read the party for the battle's rules and the clones; pokemon.edit gives
//   the status a trainer's hit does; species.list, type.chart and move.get name the species, types and moves;
// - rule.item_lore the VS Seekers' tooltips; hud.toast the advancements.
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as tb from "./trainerbattle.js";
import * as ai from "./ai.js";

export const api = createAddon({ id: "cobblemontrainerbattle", name: "Trainer Battle", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblemontrainerbattle] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblemontrainerbattle] ${what}: ${e?.message ?? e}`);
tb.init(api);

// --- what the core knows, and what this pack tells it -------------------------------------------------------------------
export const welcome = {};
welcome.done = new Promise((resolve) => { welcome.resolve = resolve; });
api.onReady(async () => {
    try {
        const [list, chart] = await Promise.all([api.request("species.list"), api.request("type.chart")]);
        tb.useSpecies(list);
        ai.useChart(chart?.chart);
        tb.useTypes(chart?.types);
        await api.request("rule.item_lore", { items: tb.itemLore() });
    } catch (e) { warn("welcome")(e); }
    welcome.resolve();
});
// the species again whenever an add-on registers some (MissingMons'), which may connect after this one
api.on("content.registered", ({ species }) => { if (species?.length) api.request("species.list").then((list) => tb.useSpecies(list)).catch(warn("species.list")); });

// --- the battle ---------------------------------------------------------------------------------------------------------
api.answer("battle.choose", (view) => ai.choose(view, view.trainer?.data?.ai));
api.answer("battle.next", (view) => ai.next(view, view.trainer?.data?.ai));
api.on("battle.ended", (r) => { if (r.trainer?.actor === api.id) tb.battleEnded(r); });
system.runInterval(() => { try { tb.checkFlee(); } catch (e) { } }, 10);
world.afterEvents.playerLeave.subscribe(({ playerId }) => tb.onPlayerLeave(playerId));

// --- the entities and items ---------------------------------------------------------------------------------------------
system.runInterval(() => { try { tb.tickSpawner(); } catch (e) { } }, 20);
world.afterEvents.entitySpawn.subscribe(({ entity }) => tb.onEntitySpawned(entity));
world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const { player, target } = event;
    if (target?.typeId !== tb.TRAINER && target?.typeId !== tb.MANNEQUIN) return;
    event.cancel = true;
    system.run(() => { if (target.isValid && player.isValid) tb.onInteract(player, target).catch(warn("interact")); });
});
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { player, block, itemStack, isFirstEvent } = event;
    if (!tb.isTicket(itemStack?.typeId)) return;
    event.cancel = true;
    if (isFirstEvent) tb.useTicket(player, itemStack, block);
});
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
    if (hurtEntity?.typeId === "minecraft:player" && damageSource?.damagingEntity?.typeId === tb.TRAINER) tb.onTrainerHit(hurtEntity).catch(warn("hit"));
});
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
    if (deadEntity?.typeId === tb.TRAINER || deadEntity?.typeId === tb.MANNEQUIN) tb.onTrainerDied(deadEntity, damageSource?.damagingEntity);
});

// --- the commands and the game rules ------------------------------------------------------------------------------------
// each an operator's: a trainer is its preset id ("radicalred/leader_brock", the cobblemontrainerbattle: namespace
// optional) or "random"
const ok = (message = "") => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
const playerOf = (origin) => { const s = origin.sourceEntity ?? origin.initiator; return s?.typeId === "minecraft:player" ? s : undefined; };
const later = (fn) => system.run(() => { try { const r = fn(); if (r?.catch) r.catch(warn("command")); } catch (e) { warn("command")(e); } });
const trainerNamed = (name) => (String(name).trim() === "random" ? tb.randomBattleTrainer() : String(name).trim());
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    const P = CustomCommandParamType, OP = CommandPermissionLevel.GameDirectors;
    const add = (name, description, mandatoryParameters, optionalParameters, run, permissionLevel = OP) => {
        try { registry.registerCommand({ name: `${ns}:${name}`, description, permissionLevel, mandatoryParameters, optionalParameters }, run); } catch (e) { warn(`/${name}`)(e); }
    };
    try { registry.registerEnum(`${ns}:rentalaction`, ["random", "clone", "trade", "showrental", "showtradable", "clear"]); } catch (e) { warn("enum")(e); }
    add("trainerbattle", "Starts a battle with a Trainer Battle trainer (an id, or random)", [{ type: P.String, name: "trainer" }], [], (origin, name) => {
        const player = playerOf(origin);
        if (!player) return bad("Run this as a player.");
        later(() => tb.startTrainerBattle(player, trainerNamed(name), null));
        return ok();
    });
    add("trainerbattleother", "Starts a battle between a player and a Trainer Battle trainer", [{ type: P.PlayerSelector, name: "player" }, { type: P.String, name: "trainer" }], [], (origin, players, name) => {
        const player = players?.[0];
        if (!player) return bad("No player");
        later(() => tb.startTrainerBattle(player, trainerNamed(name), null));
        return ok();
    });
    add("rentalbattle", "Starts a rental battle with a Trainer Battle trainer (an id, or random)", [{ type: P.String, name: "trainer" }], [], (origin, name) => {
        const player = playerOf(origin);
        if (!player) return bad("Run this as a player.");
        later(() => tb.startRentalBattle(player, trainerNamed(name)));
        return ok();
    });
    add("rentalbattleother", "Starts a rental battle between a player and a Trainer Battle trainer", [{ type: P.PlayerSelector, name: "player" }, { type: P.String, name: "trainer" }], [], (origin, players, name) => {
        const player = players?.[0];
        if (!player) return bad("No player");
        later(() => tb.startRentalBattle(player, trainerNamed(name)));
        return ok();
    });
    add("rentalpokemon", "Your rental Pokemon: random, clone, trade <your slot> <trainer slot>, showrental, showtradable, clear",
        [{ type: P.Enum, name: `${ns}:rentalaction` }], [{ type: P.Integer, name: "playerslot" }, { type: P.Integer, name: "trainerslot" }], (origin, action, a, b) => {
            const player = playerOf(origin);
            if (!player) return bad("Run this as a player.");
            later(() => tb.rentalCommand(player, action, a, b));
            return ok();
        });
    add("exportpokemon", "Exports your party as a Showdown team", [], [], (origin) => {
        const player = playerOf(origin);
        if (!player) return bad("Run this as a player.");
        later(() => tb.exportPokemon(player));
        return ok();
    });
    add("exportpokemonother", "Exports a player's party as a Showdown team", [{ type: P.PlayerSelector, name: "player" }], [], (origin, players) => {
        const player = players?.[0], viewer = playerOf(origin) ?? player;
        if (!player) return bad("No player");
        later(() => tb.exportPokemon(player, viewer));
        return ok();
    });
    // the advancements screen's stand-in: anyone may look at their own
    add("trainerbattleadvancements", "Shows your Trainer Battle advancements", [], [], (origin) => {
        const player = playerOf(origin);
        if (!player) return bad("Run this as a player.");
        later(() => tb.showAdvancements(player));
        return ok();
    }, CommandPermissionLevel.Any);
});
system.run(() => { try { tb.loadSettings(); } catch (e) { } });
// "/scriptevent <namespace>:trainerbattle_config [rule [value] | reset [rule]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:trainerbattle_config`) return;
    const said = tb.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobblemontrainerbattle] ${said}`);
}, { namespaces: [ns] });
