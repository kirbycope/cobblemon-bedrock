// Fight or Flight's fight_or_flight.js (an add-on in its own packs) beyond phase 1: the settings script event, the move a Pokemon fights with and switching it,
// the charge, area, multi-shot and resistance_weakened numbers, who a hit may land on, the experience of a kill, the Poke
// Staff's modes and orders, the generated items and recipes, and what the add-on asks of the core (its views from
// pokemon.get_many, rule.combat, pokemon.engage, pokemon.broke_free, cobblemon:no_catch, cobblemon:scripted_combat)
import { M, D, check, mod, addonMod, startAddon, flush } from "../harness.mjs";
import { world } from "../stub_server.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/fightorflight/${name}`) : addonMod("fightorflight", name));
const F = await own("fight_or_flight.js");
const { FOF, FOF_MOVES, FOF_VISUAL } = await own("fight_or_flight_data.js");
// the core's own functions stand in for the add-on's views of its Pokemon (main.js's D), which read the same things
// through pokemon.get
const variant = (e) => { try { return e.getComponent?.("minecraft:variant")?.value ?? 0; } catch (err) { return 0; } };
const infoOf = (e) => M.formInfo(e.typeId, variant(e)), levelOf = (e) => M.prop(e, "cobblemon:level") ?? infoOf(e)?.level ?? 1;
F.initFightOrFlight({ ...M, POKEMON: D.POKEMON, MOVES: D.MOVES, TYPES: D.TYPES, LEVEL: "cobblemon:level", OWNER: "cobblemon:owner", FAINTED: "cobblemon:fainted",
    MOVESET: "cobblemon:moves", aspectsOf: () => [], inBattle: () => false, infoOf, statsOf: (e) => M.statsOf(e, infoOf(e), levelOf(e)),
    owned: (e) => M.prop(e, "cobblemon:owner") !== undefined, movesAt: (e) => M.movesAt(infoOf(e), levelOf(e)), setStaying: () => { } });
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// a Pokemon as the scripts see one: dynamic properties, a health component, effects
function pokemon(typeId, props = {}, hp = 20) {
    const store = new Map(Object.entries(props)), effects = [];
    let health = hp;
    return { typeId, id: `${typeId}#${Math.random()}`, isValid: true, location: { x: 0, y: 64, z: 0 },
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)), getProperty: () => false,
        getComponent: (c) => (c === "minecraft:health" ? { currentValue: health, effectiveMax: hp, setCurrentValue: (v) => { health = v; } } : undefined),
        addEffect: (id, ticks, o) => effects.push([id, ticks, o?.amplifier]), getEffects: () => [], effects, hp: () => health, store,
        dimension: { id: "minecraft:overworld", getEntities: () => [], getBiome: () => ({ id: "minecraft:plains" }), spawnParticle: () => { }, playSound: () => { } } };
}

// the visual settings came through, and the settings script event
check("the visual settings: the move indicator, the switch message, the angry and soul moves",
    FOF_VISUAL.enable_move_indicator === true && FOF_VISUAL.show_switch_move_msg_server === true && FOF_VISUAL.self_angry_moves.length > 0 && FOF_VISUAL.target_soul_moves.length > 0);
const saved = {};
const say = (m) => F.configure(m, saved, () => { });
check("a boolean setting is set and shown", /now true/.test(say("do_pokemon_attack_unprovoked true")) && FOF.do_pokemon_attack_unprovoked === true && saved.do_pokemon_attack_unprovoked === true);
check("a number setting is set", /now 30/.test(say("aggressive_threshold 30")) && FOF.aggressive_threshold === 30);
check("a move list is set from commas, and the move lists are built again", /now/.test(say("charge_moves tackle,quickattack")) && FOF_MOVES.charge_moves.length === 2
    && F.isMeleeMove({ id: "tackle", ...D.MOVES.tackle }) && F.isChargeMove({ id: "tackle", ...D.MOVES.tackle }));
check("a wrong value or name is refused, nothing changed", /takes true or false/.test(say("do_pokemon_attack_unprovoked maybe")) && /no setting/.test(say("not_a_setting 1"))
    && FOF.do_pokemon_attack_unprovoked === true);
check("the list names what was changed", /aggressive_threshold=30/.test(say("list")));
check("setting a value back to its default drops it from the changes", /now 100/.test(say("aggressive_threshold 100")) && !("aggressive_threshold" in saved));
check("reset puts everything back", /back to its default/.test(say("reset")) && FOF.do_pokemon_attack_unprovoked === false && !F.isChargeMove({ id: "tackle", ...D.MOVES.tackle })
    && FOF_MOVES.charge_moves.includes("flareblitz") && Object.keys(saved).length === 0);

// the move it fights with
const mon = pokemon("cobblemon:p0025_pikachu", { "cobblemon:level": 20, "cobblemon:moves": JSON.stringify(["thundershock", "quickattack", "thunderwave", "irontail"]),
    "cobblemon:owner": "player1" });
check("its first move until another is chosen", F.currentMove(mon).id === "thundershock" && F.firstMove(mon).id === "thundershock");
check("switching to Quick Attack: chosen, and it fights in melee with it", F.switchMove(mon, "quickattack") === "ok" && F.currentMove(mon).id === "quickattack" && F.attackMode(mon).mode === 1);
mon.store.set("fightorflight:move", "surf");
check("a chosen move it no longer knows falls back to the first", F.currentMove(mon).id === "thundershock");
mon.store.set("cobblemon:held", "cobblemon:choice_band");
check("a Choice Band locks it to its move", F.choiceLocked(mon) && F.switchMove(mon, "irontail") === "choice" && F.currentMove(mon).id === "thundershock");
mon.store.set("cobblemon:ability", "klutz");
check("unless it has Klutz", !F.choiceLocked(mon) && F.switchMove(mon, "irontail") === "ok");
mon.store.delete("cobblemon:ability"); mon.store.delete("cobblemon:held");
F.stateOf(mon).charging = { at: 0 };
check("a shot being charged does not stop a switch, and is dropped", F.switchMove(mon, "thundershock") === "ok" && F.stateOf(mon).charging === null);
F.stateOf(mon).statusUntil = 1e9;
check("a status move under way does (canChangeMove: getMoveDuration)", F.switchMove(mon, "irontail") === "busy" && F.currentMove(mon).id === "thundershock");
F.stateOf(mon).statusUntil = 0;
check("Thunder Wave is a status move: no attack", F.switchMove(mon, "thunderwave") === "ok" && F.attackMode(mon).mode === 0);

// the attacks' numbers
const mv = (id) => ({ id, ...D.MOVES[id] });
check("Flare Blitz charges in melee; Surf is a wide charge, in melee too", F.isChargeMove(mv("flareblitz")) && F.isMeleeMove(mv("surf")) && !F.isRangeMove(mv("surf")));
let plan = F.chargePlan(5, 1, 1);
check("a charge to a target 5 away (both 1 wide) travels 3.85 blocks in 10 ticks", near(plan.travel, 3.85) && plan.ticks === 10, JSON.stringify(plan));
check("next to it the charge still goes 2 blocks, and at most 8", near(F.chargePlan(1, 1, 1).travel, 2) && near(F.chargePlan(20, 1, 1).travel, 8) && F.chargePlan(20, 1, 1).ticks === 20);
check("the area radius runs 1.5 to 3 by the stat over 200", near(F.aoeRadius(0), 1.5) && near(F.aoeRadius(100), 2.25) && near(F.aoeRadius(400), 3));
check("the area falloff as the mod has it: full inside 1.5, then 0.6 rising to full at the edge", F.aoeFalloff(1, 3) === 1 && near(F.aoeFalloff(1.5, 3), 0.6) && near(F.aoeFalloff(3, 3), 1));
const shooter = pokemon("cobblemon:p0015_beedrill");
check("a multi-shot move fires 2 to 5", F.shotCount(shooter, 0) === 2 && F.shotCount(shooter, 0.99) === 5);
shooter.store.set("cobblemon:held", "cobblemon:loaded_dice");
check("4 or 5 with a Loaded Dice", F.shotCount(shooter, 0) === 4 && F.shotCount(shooter, 0.99) === 5);
shooter.store.set("cobblemon:ability", "skilllink");
check("always 5 with Skill Link", F.shotCount(shooter, 0) === 5);
check("resistance_weakened: 1.25 times at the first level, 5 at the fourth and beyond", near(F.weakenedMultiplier(0), 1.25) && near(F.weakenedMultiplier(1), 5 / 3) && F.weakenedMultiplier(3) === 5 && F.weakenedMultiplier(6) === 5);

// a lowered Defence makes the next hit hurt more
const zombie = pokemon("minecraft:zombie", {}, 20);
F.applyEffect(mon, zombie, { kind: "stat", name: "defense", stage: -1, target: "target", chance: 1, sheer: false });
zombie.getComponent("minecraft:health").setCurrentValue(16);   // a hit of 4 landed
F.onHurt({ hurtEntity: zombie, damageSource: {}, damage: 4 });
check("after Tail Whip's -1, a hit of 4 takes 1 more", near(zombie.hp(), 15), zombie.hp());

// who a hit may land on
const owner = { typeId: "minecraft:player", id: "player1", isValid: true };
const mine = pokemon("cobblemon:p0004_charmander", { "cobblemon:owner": "player1" }), wild = pokemon("cobblemon:p0019_rattata");
const dog = { typeId: "minecraft:wolf", id: "dog", isValid: true, getComponent: (c) => (c === "minecraft:tameable" ? { tamedToPlayerId: "player1" } : undefined) };
const dragon = { typeId: "minecraft:ender_dragon", id: "dragon", isValid: true };
check("a player's Pokemon never hurts a player, its trainer's Pokemon or tamed animals", !F.hurtAllowed(mon, owner) && !F.hurtAllowed(mon, mine) && !F.hurtAllowed(mon, dog));
check("it hurts a wild Pokemon and the ender dragon; a wild one does not hurt the dragon", F.hurtAllowed(mon, wild) && F.hurtAllowed(mon, dragon) && !F.hurtAllowed(wild, dragon) && F.hurtAllowed(wild, owner));

// FOFExpCalculator
check("a level 10 Pikachu beaten by a level 10 Pokemon: (112 x 10 / 5) + 1, times 2 and 0.5, plus 1 = 226",
    F.fofExp({ baseExp: 112, foeLevel: 10, level: 10 }) === 226, F.fofExp({ baseExp: 112, foeLevel: 10, level: 10 }));
check("shared by two it is 114, with a Lucky Egg 339", F.fofExp({ baseExp: 112, foeLevel: 10, level: 10, count: 2 }) === 114 && F.fofExp({ baseExp: 112, foeLevel: 10, level: 10, luckyEgg: true }) === 339);
check("a much higher level earns less", F.fofExp({ baseExp: 112, foeLevel: 10, level: 50 }) < 100);

// the Poke Staff
check("sneak-use cycles the modes: Send, Select move slot, Choose the command", F.nextStaffMode("SEND") === "SETMOVE" && F.nextStaffMode("SETMOVE") === "SETCMDMODE" && F.nextStaffMode("SETCMDMODE") === "SEND");
const cycle = []; let c = "MOVE_ATTACK";
for (let i = 0; i < 8; i++) { cycle.push(c); c = F.nextStaffCommand(c); }
check("the orders cycle as the mod's do", cycle.join(",") === "MOVE_ATTACK,MOVE,STAY,ATTACK,ATTACK_POSITION,AUTO_BATTLE,NOCMD,CLEAR" && c === "MOVE_ATTACK");
check("the names are the mod's own", F.STAFF_CMD_NAMES.STAY === "Hold Position" && F.STAFF_MODE_NAMES.SETMOVE === "Select move slot");
const taunter = pokemon("cobblemon:p0056_mankey", { "cobblemon:moves": JSON.stringify(["scratch", "taunt"]) });
check("a Pokemon that knows Taunt can taunt, one without cannot", F.canTaunt(taunter) && !F.canTaunt(mon));

// what port.py wrote
const BP = "development_behavior_packs/fightorflight", RP = "development_resource_packs/fightorflight";
const staff = JSON.parse(read(`${BP}/items/fight_or_flight/pokestaff.json`))["minecraft:item"];
const egg = JSON.parse(read(`${BP}/items/fight_or_flight/oran_lucky_egg.json`))["minecraft:item"];
check("the Poke Staff is one per stack and usable", staff.description.identifier === "fightorflight:pokestaff" && staff.components["minecraft:max_stack_size"] === 1 && !!staff.components["minecraft:use_modifiers"]);
check("the Oran Lucky Egg is an item", egg.description.identifier === "fightorflight:oran_lucky_egg");
const staffRecipe = JSON.parse(read(`${BP}/recipes/fightorflight_pokestaff.json`))["minecraft:recipe_shaped"];
const eggRecipe = JSON.parse(read(`${BP}/recipes/fightorflight_oran_lucky_egg.json`))["minecraft:recipe_shapeless"];
check("the staff is a stick over a white over a red apricorn", staffRecipe.pattern.join("|") === "S|W|R" && staffRecipe.key.W.item === "cobblemon:white_apricorn" && staffRecipe.key.R.item === "cobblemon:red_apricorn");
check("the egg is an egg and an Oran Berry", eggRecipe.ingredients.map((i) => i.item).sort().join(",") === "cobblemon:oran_berry,minecraft:egg");
const lang = read(`${RP}/texts/en_US.lang`);
check("both have their English names, once", (lang.match(/^item\.fightorflight:pokestaff\.name=Poke Staff$/gm) ?? []).length === 1 && /^item\.fightorflight:oran_lucky_egg\.name=Oran Lucky Egg$/m.test(lang));
check("and their icons", existsSync(new URL(`${RP}/textures/items/fightorflight_pokestaff.png`, root)) && /fightorflight_oran_lucky_egg/.test(read(`${RP}/textures/item_texture.json`)));
if (!EX) check("the core's packs carry none of it", !existsSync(new URL("development_behavior_packs/cobblemon/items/fight_or_flight/pokestaff.json", root))
    && !existsSync(new URL("development_behavior_packs/cobblemon/scripts/fight_or_flight.js", root)) && !/fightorflight:pokestaff/.test(read("development_resource_packs/cobblemon/texts/en_US.lang")));

// FoF's health curve, which only Cobblemon EX writes into the species' entities (a separate pack cannot change another's
// entity), and the core's own: its HP stat at its spawn level; suffocation immunity and the scripted combat hook in every
// species' entity
const fofHealth = (stat) => { const s = Math.min(Math.max(stat, 20), 500); return Math.floor((s < 160 ? 8 + (s - 20) / 140 * 32 : 40 + (s - 160) / 340 * 60) + 0.5); };
const hpAt = (base, level) => Math.floor((2 * base + 31) * level / 100) + level + 10;
check("the curve: HP stat 20 is 8, 160 is 40, 500 is 100, 42 is 13", fofHealth(20) === 8 && fofHealth(160) === 40 && fofHealth(500) === 100 && fofHealth(42) === 13);
const dir = new URL("development_behavior_packs/cobblemon/entities/", root);
let checked = 0, wrong = [], open = [], hooks = [];
for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.behavior\.json$/.test(f))) {
    const entity = JSON.parse(readFileSync(new URL(file, dir), "utf-8"))["minecraft:entity"];
    const info = D.POKEMON[entity.description.identifier];
    const health = entity.components["minecraft:health"];
    if (info && health) {
        checked++;
        // the entity's spawn level is Cobblemon's own lowest, which can be 1 where data.js's level starts at 5
        // (the lowest of its spawns), or the low end of its wild range
        if (![info.level, 1, info.range?.[0]].some((l) => l && health.max === hpAt(info.stats.hp, l))) wrong.push(`${file} ${health.max}`);
    }
    const sensor = entity.components["minecraft:environment_sensor"]?.triggers ?? [];
    if (info && (entity.description.properties?.["cobblemon:scripted_combat"]?.default !== false || !sensor.some((t) => t.event === "cobblemon:scripted_combat")
        || !entity.events["cobblemon:scripted_combat"] || !entity.component_groups["cobblemon:fof_fleeing"])) hooks.push(file);
    const suff = (entity.components["minecraft:damage_sensor"]?.triggers ?? []).find((t) => t.cause === "suffocation");
    if (!suff || suff.on_damage || (suff.deals_damage !== false && suff.deals_damage !== "no")) open.push(file);
}
if (!EX) check("every species' entity health is Cobblemon's own, its HP stat at its spawn level", checked > 800 && wrong.length === 0, `${checked} checked; ${wrong.slice(0, 5).join(", ")}`);
check("every species carries the scripted combat hook: the property, its sensor and event, and the run's group", hooks.length === 0, hooks.slice(0, 5).join(", "));
check("every Pokemon is immune to suffocation, wild ones too", open.length === 0, open.slice(0, 5).join(", "));

// the core: no Fight or Flight left in it, and the hooks it offers in its place
const main = read("development_behavior_packs/cobblemon/scripts/main.js");
check("the core names none of Fight or Flight's functions, and offers rule.combat, pokemon.engage and pokemon.broke_free",
    !/\bfof\./.test(main) && !/fightorflight/.test(main) && /"rule\.combat"/.test(main) && /"pokemon\.engage"/.test(main) && /"pokemon\.broke_free"/.test(main));
const core = globalThis[Symbol.for("cobblemon-api")];
const ask = (op, args, from = "test_fof") => core.request(from, op, args);
const refused = async (op, args) => { try { await ask(op, args); return null; } catch (e) { return e.code; } };
const getEntity = world.getEntity, getPlayers = world.getPlayers;
try {
    // pokemon.get's stats, types and staying; pokemon.get_many
    const pika = M.fighter(pokemon("cobblemon:p0025_pikachu", { "cobblemon:level": 20 }))?.entity ?? null;
    const rattata = pokemon("cobblemon:p0019_rattata", { "cobblemon:level": 4 });
    const charm = pokemon("cobblemon:p0004_charmander", { "cobblemon:level": 12, "cobblemon:owner": "player1", "cobblemon:pid": "pid-charm" });
    charm.triggerEvent = (ev) => { charm.events = [...(charm.events ?? []), ev]; };
    const all = [rattata, charm, ...(pika ? [pika] : [])];
    world.getEntity = (x) => all.find((e) => e.id === x);
    const r = await ask("pokemon.get", { entity: rattata.id });
    check("pokemon.get gives its stats at its level, its types and whether it stays", r.stats && r.stats.hp > 0 && r.stats.spe > 0 && r.types.includes("normal") && r.staying === false,
        JSON.stringify([r.stats, r.types, r.staying]));
    const many = await ask("pokemon.get_many", { entities: [rattata.id, "nobody", charm.id] });
    check("pokemon.get_many: each one's pokemon.get, null for one not in the world", many.length === 3 && many[0].species === rattata.typeId && many[1] === null && many[2].owner === "player1");
    check("more than 64 at once is refused", await refused("pokemon.get_many", { entities: Array.from({ length: 65 }, (_, i) => `e${i}`) }) === "bad_args");
    // species.list's body sizes, base experience, cry and base stats
    const list = await ask("species.list");
    const p = list.find((s) => s.species === "cobblemon:p0025_pikachu");
    check("species.list carries each species' width, height, base experience, cry and base stats", p.width > 0 && p.height > 0 && p.baseExp > 0 && typeof p.cry === "string" && p.baseStats.spe === 90,
        JSON.stringify({ ...p, icon: undefined }));
    // pokemon.edit's staying, pokemon.used_move
    const staying = await ask("pokemon.edit", { entity: charm.id, set: { staying: true } });
    check("pokemon.edit's staying holds a player's Pokemon where it is", staying.staying === true && charm.store.get("cobblemon:staying") === true && charm.events.includes("cobblemon:stay"));
    await ask("pokemon.edit", { entity: charm.id, set: { staying: false } });
    check("and lets it follow again", charm.store.get("cobblemon:staying") === undefined && charm.events.includes("cobblemon:follow"));
    check("a wild one cannot be told to stay", await refused("pokemon.edit", { entity: rattata.id, set: { staying: true } }) === "bad_args");
    await ask("pokemon.used_move", { entity: charm.id, move: "ember" });
    await ask("pokemon.used_move", { entity: charm.id, move: "ember" });
    check("pokemon.used_move counts a move toward its evolutions", JSON.parse(charm.store.get("cobblemon:progress") ?? "{}").used?.ember === 2, charm.store.get("cobblemon:progress"));
    check("a move that does not exist, or a wild Pokemon, is refused", await refused("pokemon.used_move", { entity: charm.id, move: "nomove" }) === "bad_args"
        && await refused("pokemon.used_move", { entity: rattata.id, move: "tackle" }) === "denied");
    check("pokemon.recall refuses a wild Pokemon", await refused("pokemon.recall", { entity: rattata.id }) === "denied");
    check("battle.start refuses an opponent who is not a player in the world, and a lead not in the party",
        await refused("battle.start", { player: "player1", opponent: "nobody" }) !== null && await refused("battle.start", { player: "player1", foe: rattata.id, lead: "nobody" }) !== null);

    // rule.combat and pokemon.engage: the core leaves the fight to the add-on that registered it
    check("with no rule.combat the core fights itself", !M.scriptedCombat());
    await ask("rule.combat", { owned: true });
    const said = [];
    const heard = core.hello({ v: 1, from: "test_fof_events", instance: "f1", name: "Engage listener", version: "1.0.0", api: "^1.0.0", events: ["pokemon.engage"], answers: [] },
        { serve: async () => ({ ok: true, value: null }), deliver(event, data) { said.push({ event, data }); } });
    check("an add-on listening for pokemon.engage connects", heard.ok, JSON.stringify(heard));
    check("rule.combat (owned) has the core leave fighting outside battle to the add-on", M.scriptedCombat());
    const zombie = { typeId: "minecraft:zombie", id: "zombie1", isValid: true, location: { x: 1, y: 64, z: 0 } };
    M.chaseAndStrike(charm, zombie);
    M.chaseAndStrike(charm, zombie);
    await flush();
    const engages = said.filter((m) => m.event === "pokemon.engage");
    check("chaseAndStrike sends pokemon.engage with the Pokemon and its foe, once for the same foe within 10 ticks", engages.length === 1 && engages[0].data.pokemon === charm.id && engages[0].data.foe === "zombie1",
        JSON.stringify(said).slice(0, 300));
    await ask("rule.combat", { clear: true });
    check("cleared, the core fights again", !M.scriptedCombat());
} finally { world.getEntity = getEntity; world.getPlayers = getPlayers; }

// the add-on's views of the core's Pokemon (main.js's D), fed from pokemon.get_many
{
    await startAddon("fightorflight");
    const X = await own("main.js");
    await X.welcome.done;
    check("the add-on knows the species from species.list, with their sizes and cries", X.SPECIES["cobblemon:p0025_pikachu"]?.name === "Pikachu" && X.SPECIES["cobblemon:p0025_pikachu"].cry);
    check("and the type chart turned to the core's shape: Fire against Grass doubled", X.TYPES.grass?.fire === 2 && X.TYPES.fire?.water === 2);
    const wild = pokemon("cobblemon:p0019_rattata", { "cobblemon:level": 7 });
    const getEntity2 = world.getEntity;
    world.getEntity = (x) => (x === wild.id ? wild : getEntity2(x));
    try {
        check("a Pokemon not yet seen has no view, and is asked for", X.viewOf(wild) === undefined);
        await X.fetchViews();
        await flush();
        const v = X.viewOf(wild);
        check("pokemon.get_many fills its view: level 7, wild, its stats and moves", v?.level === 7 && !v.owner && v.stats?.hp > 0 && X.D.prop(wild, X.D.LEVEL) === 7 && X.D.prop(wild, X.D.OWNER) === undefined,
            JSON.stringify(v ?? null).slice(0, 200));
        check("the module reads it through D: its stats, its types, its moves", X.D.statsOf(wild).atk === v.stats.atk && X.D.infoOf(wild).types.includes("normal") && X.D.movesAt(wild).length > 0);
        check("and its own properties as its own", (wild.setDynamicProperty("fightorflight:move", "tackle"), X.D.prop(wild, "fightorflight:move")) === "tackle");
        const props = [];
        wild.getProperty = (k) => (k === "cobblemon:scripted_combat" ? props.includes(true) : false);
        wild.setProperty = (k, val) => { if (k === "cobblemon:scripted_combat") props.push(val); };
        wild.matches = () => false;
        X.takeOver(wild);
        check("a wild Pokemon is taken over: cobblemon:scripted_combat set", props.length === 1 && props[0] === true);
        X.takeOver(wild);
        check("once", props.length === 1);
    } finally { world.getEntity = getEntity2; }
}
