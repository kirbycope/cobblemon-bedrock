// Fight or Flight's fight_or_flight.js (an add-on in its own packs, development_*_packs/fightorflight), the port of
// Cobblemon Fight or Flight Reborn at its defaults: the aggression terms and
// thresholds, who fights and who runs, the attack mode by the first move, the damage formula and its clamps, type
// effectiveness against Pokemon and mobs, the defence share, the attack timing and the move effects' data
import { M, D, check, mod, addonMod } from "../harness.mjs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/fightorflight/${name}`) : addonMod("fightorflight", name));
const F = await own("fight_or_flight.js");
const { FOF, FOF_MOVES, FOF_MOVE_EFFECTS } = await own("fight_or_flight_data.js");
// the core's own functions stand in for the add-on's views of its Pokemon (main.js's D), which read the same things
// through pokemon.get
const variant = (e) => { try { return e.getComponent?.("minecraft:variant")?.value ?? 0; } catch (err) { return 0; } };
const infoOf = (e) => M.formInfo(e.typeId, variant(e)), levelOf = (e) => M.prop(e, "cobblemon:level") ?? infoOf(e)?.level ?? 1;
F.initFightOrFlight({ ...M, POKEMON: D.POKEMON, MOVES: D.MOVES, TYPES: D.TYPES, LEVEL: "cobblemon:level", OWNER: "cobblemon:owner", FAINTED: "cobblemon:fainted",
    MOVESET: "cobblemon:moves", aspectsOf: () => [], inBattle: () => false, infoOf, statsOf: (e) => M.statsOf(e, infoOf(e), levelOf(e)),
    owned: (e) => M.prop(e, "cobblemon:owner") !== undefined, movesAt: (e) => M.movesAt(infoOf(e), levelOf(e)), setStaying: () => { } });
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// the settings came through from the config models
check("the defaults: neutral 20, aggressive 100, level 5 to fight back, aggressive Pokemon uncatchable",
    FOF.neutral_threshold === 20 && FOF.aggressive_threshold === 100 && FOF.minimum_attack_level === 5 && FOF.aggressive_pokemon_catchable === false);
check("wild Pokemon do not shoot or use moves by default, alphas do", !FOF.wild_pokemon_ranged_attack && !FOF.wild_pokemon_can_use_move && FOF.wild_alpha_ranged_attack && FOF.wild_alpha_can_use_move);
check("base power 60 and the move lists", FOF_MOVES.base_power === 60 && FOF_MOVES.special_contact_moves.length > 0 && FOF_MOVES.single_beam_moves.length > 0 && FOF_MOVES.sound_based_moves.includes("hypervoice"), FOF_MOVES.base_power);

// FOFAggressionCalculator
check("the thresholds: aggressive 200, neutral 60, peaceful -120", F.aggressiveValue() === 200 && F.neutralValue() === 60 && F.peacefulValue() === -120);
check("(Atk + SpA - Def - SpD) / level x 30: 10 more offence at level 10 is +30", near(F.atkDefTerm({ atk: 30, spa: 20, def: 20, spd: 20 }, 10), 30));
check("level 100 adds 40, level 50 adds 20", near(F.levelTerm(100), 40) && near(F.levelTerm(50), 20));
check("natures: Adamant +80, Hardy +40, Calm -40, Timid -80, Serious 0",
    F.natureTerm("adamant") === 80 && F.natureTerm("hardy") === 40 && F.natureTerm("calm") === -40 && F.natureTerm("timid") === -80 && F.natureTerm("serious") === 0);
check("sizes: S -30, M 0, XL +50", F.sizeTerm("S") === -30 && F.sizeTerm("M") === 0 && F.sizeTerm("XL") === 50);
check("a Ghost type in the dark +30, in bright light -30, a Normal type 0",
    F.darknessTerm(["ghost"], 3) === 30 && F.darknessTerm(["dark", "flying"], 14) === -30 && F.darknessTerm(["ghost"], 9) === 0 && F.darknessTerm(["normal"], 0) === 0);

// the attack mode by the first move
const mv = (id) => ({ id, ...D.MOVES[id] });
check("Tackle is a melee move, Flamethrower a ranged one", F.isMeleeMove(mv("tackle")) && !F.isRangeMove(mv("tackle")) && F.isRangeMove(mv("flamethrower")) && !F.isMeleeMove(mv("flamethrower")));
const contact = FOF_MOVES.special_contact_moves.find((id) => D.MOVES[id]?.category === "Special");
check("a special contact move fights in melee", !!contact && F.isMeleeMove(mv(contact)), contact);
const rangedPhysical = FOF_MOVES.single_bullet_moves.find((id) => D.MOVES[id]?.category === "Physical");
check("a physical bullet move shoots", !!rangedPhysical && F.isRangeMove(mv(rangedPhysical)), rangedPhysical);
check("a status move does neither", !F.isMeleeMove(mv("growl")) && !F.isRangeMove(mv("growl")));

// calculatePokemonDamage
const plain = F.damageFormula({ attack: 200, special: false, power: 60, multiplier: 1, boost: 0, ranged: false, ownedBy: false });
check("a wild strike at Attack 200 with base power 60 does 60/40 x 4 = 6", near(plain, 6), plain);
const weak = F.damageFormula({ attack: 50, special: false, power: 60, multiplier: 1, boost: 0, ranged: false, ownedBy: false });
check("at Attack 50 it does 1.5 x 4 x sqrt(0.25) = 3", near(weak, 3), weak);
check("Attack above 200 adds nothing", near(F.damageFormula({ attack: 400, special: false, power: 60, multiplier: 1, boost: 0, ranged: false, ownedBy: false }), 6));
check("the floor is 1 wild and 1.2 owned", F.damageFormula({ attack: 1, special: false, power: 10, multiplier: 0.1, boost: 0, ranged: false, ownedBy: false }) === 1
    && near(F.damageFormula({ attack: 1, special: false, power: 10, multiplier: 0.1, boost: 0, ranged: false, ownedBy: true }), 1.2));
check("the ceiling is 50 wild and 60 owned", F.damageFormula({ attack: 200, special: true, power: 250, multiplier: 8, boost: 0, ranged: true, ownedBy: false }) === 50
    && near(F.damageFormula({ attack: 200, special: true, power: 250, multiplier: 8, boost: 0, ranged: true, ownedBy: true }), 60));
check("Strength II adds 6, Weakness I takes 4", F.mobEffectBoost(2, 0) === 6 && F.mobEffectBoost(0, 1) === -4);
check("held items: Life Orb 1.3, Choice Band on a physical move 1.5, Charcoal on a Fire move 1.2, Charcoal on a Water move 1",
    F.heldMultiplier("cobblemon:life_orb", null, null) === 1.3 && F.heldMultiplier("cobblemon:choice_band", mv("tackle"), "normal") === 1.5
    && F.heldMultiplier("cobblemon:charcoal", mv("flamethrower"), "fire") === 1.2 && F.heldMultiplier("cobblemon:charcoal", mv("surf"), "water") === 1);
check("abilities: Technician on a 60 power move 1.5, Iron Fist on a punch 1.2, Tough Claw in melee 1.3",
    F.offensiveAbility("technician", mv("tackle"), 40, "normal", true, false) === 1.5 && F.offensiveAbility("ironfist", mv("firepunch"), 75, "fire", true, false) === 1.2
    && F.offensiveAbility("toughclaw", mv("tackle"), 90, "normal", true, false) === 1.3 && F.offensiveAbility("toughclaw", mv("tackle"), 90, "normal", false, false) === 1);

// TypeEffectiveness: stages from the chart, 2 per weakness, half per resistance, a tenth for no effect
check("Water on Fire/Rock is 4x", F.resultOf(F.stageAgainst("water", ["fire", "rock"])) === 4);
check("Fire on Water/Dragon is a quarter", F.resultOf(F.stageAgainst("fire", ["water", "dragon"])) === 0.25);
check("Normal on Ghost has no effect: a tenth", near(F.resultOf(F.stageAgainst("normal", ["ghost"])), 0.1));

// PokemonEntityMixin.hurtDamageTweak
check("a Pokemon shrugs off up to 16 percent, 19.2 owned, at Defence 161 or more",
    near(F.reductionShare(161, 50, false), 0.16) && near(F.reductionShare(300, 50, true), 0.192) && near(F.reductionShare(80.5, 0, false), 0.08));
check("an Assault Vest counts Special Defence 30 percent higher", near(F.reductionShare(0, 100, false, true), 0.4 * 0.4 * 130 / 161));

// calculateAttackTime
check("a melee strike every 28 ticks, a shot every 20 to 60 by distance", F.attackTime(true, 1) === 28 && F.attackTime(false, 0) === 20 && F.attackTime(false, 16) === 60 && F.attackTime(false, 8) === 40);
check("the fighting pace runs from 1.3 to 2 times by Speed", near(F.extraSpeed(0), 1.3) && near(F.extraSpeed(548), 2.0));

// the move effects
check("Flamethrower burns 10 percent of the time, on a hit", FOF_MOVE_EFFECTS.flamethrower?.some((x) => x.name === "burn" && x.chance === 0.1 && x.trigger === "on_hit"));
check("the charge moves wait a turn first", FOF_MOVE_EFFECTS.solarbeam?.some((x) => x.name === "charge_1_turn" && x.trigger === "before_use"));

// a wild Rattata: level 5, its terms adding up, a peaceful nature sending it below the neutral threshold
const store = new Map(), rattata = { typeId: "cobblemon:p0019_rattata", id: "r1", isValid: true, location: { x: 0, y: 64, z: 0 },
    getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => store.set(k, v), getComponent: () => undefined, getProperty: () => false,
    dimension: { id: "minecraft:overworld", getEntities: () => [], getBiome: () => ({ id: "minecraft:plains" }) } };
store.set("cobblemon:level", 5); store.set("cobblemon:nature", "timid"); store.set("cobblemon:scale", 1.0);
store.set("cobblemon:ivs", JSON.stringify({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 })); store.set("cobblemon:evs", JSON.stringify({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }));
const c = F.coefficient(rattata), stats = F.statsFor(rattata);
const expect = F.atkDefTerm(stats, 5) + F.levelTerm(5) + F.natureTerm("timid") + F.sizeTerm(M.sizeCategory(rattata));
check("a Timid Rattata's aggression is its terms added up, and below 20", near(c, expect) && c < 20, `${c} vs ${expect}`);
store.set("cobblemon:nature", "adamant");
const adamant = F.atkDefTerm(F.statsFor(rattata), 5) + F.levelTerm(5) + F.natureTerm("adamant") + F.sizeTerm(M.sizeCategory(rattata));
check("an Adamant one's has the nature's 80 and its stats' shift, and fights back", near(F.coefficient(rattata), adamant) && F.coefficient(rattata) >= 20, `${F.coefficient(rattata)} vs ${adamant}`);
check("a wild Rattata strikes in melee with no move", F.attackMode(rattata).mode === 1 && F.attackMode(rattata).move === null);
check("Mankey is always aggressive, Slowpoke never", F.coefficient({ ...rattata, typeId: "cobblemon:p0056_mankey" }) === 200 && F.coefficient({ ...rattata, typeId: "cobblemon:p0079_slowpoke" }) === -120);
check("the Deep Dark makes any Pokemon peaceful", F.coefficient({ ...rattata, dimension: { ...rattata.dimension, getBiome: () => ({ id: "minecraft:deep_dark" }) } }) === -120);

// a fighting Pokemon does not step off a ledge: ground within three blocks under the spot, or it stays put
const column = (solidAt) => ({ getBlock: ({ y }) => ({ isAir: y !== solidAt }) });
check("it steps where the ground is one to three blocks down, or onto water", F.groundBelow(column(63), { x: 0, y: 64, z: 0 }) && F.groundBelow(column(60), { x: 0, y: 64, z: 0 }));
check("it does not step over a drop deeper than that", !F.groundBelow(column(50), { x: 0, y: 64, z: 0 }));
check("an unloaded chunk does not stop it", F.groundBelow({ getBlock: () => undefined }, { x: 0, y: 64, z: 0 }));

// modifyElementalTypeByAbility and multiplierFromTypeChangingAbility
const withAbility = (a) => { store.set("cobblemon:ability", a); return rattata; };
check("Pixilate makes a Normal move Fairy at 1.2 times the power", F.moveType(withAbility("pixilate"), mv("tackle")) === "fairy" && F.typeChangePower(rattata, mv("tackle")) === 1.2, D.MOVES.tackle.type);
check("an -ate ability leaves a move of another type alone", F.moveType(withAbility("galvanize"), mv("flamethrower")) === "fire" && F.typeChangePower(rattata, mv("flamethrower")) === 1);
check("Liquid Voice makes a sound move Water, Normalize every move Normal (1.2 on one that was not)",
    F.moveType(withAbility("liquidvoice"), mv("hypervoice")) === "water" && F.moveType(withAbility("normalize"), mv("flamethrower")) === "normal" && F.typeChangePower(rattata, mv("flamethrower")) === 1.2);
check("with no move it is the Pokemon's own first type", F.moveType(withAbility("pixilate"), null) === "normal");
const plainDamage = F.damage(withAbility("runaway"), { typeId: "minecraft:zombie", isValid: true, location: { x: 0, y: 64, z: 0 }, getComponent: () => undefined, matches: () => false, getEffects: () => [] }, mv("tackle"), false);
const aerilate = F.damage(withAbility("aerilate"), { typeId: "minecraft:zombie", isValid: true, location: { x: 0, y: 64, z: 0 }, getComponent: () => undefined, matches: () => false, getEffects: () => [] }, mv("tackle"), false);
check("Aerilate's Tackle loses Normal STAB but gains 1.2 times the power", aerilate < plainDamage && aerilate > 0, `${aerilate} vs ${plainDamage}`);
store.delete("cobblemon:ability");

// fof_ability_trigger: the defender's reaction to a hit
const { FOF_ABILITY_TRIGGERS } = await own("fight_or_flight_data.js");
check("the mod's 19 ability triggers came through", FOF_ABILITY_TRIGGERS.length === 19, FOF_ABILITY_TRIGGERS.length);
const defender = (a, typeId = "cobblemon:p0019_rattata") => {
    const props = new Map([["cobblemon:ability", a]]);
    let hp = 5;
    const effects = [];
    return { typeId, id: "d" + a, isValid: true, location: { x: 0, y: 64, z: 0 }, getDynamicProperty: (k) => props.get(k), getProperty: () => false,
        getComponent: (c) => c === "minecraft:health" ? { currentValue: hp, effectiveMax: 20, setCurrentValue: (v) => { hp = v; } } : undefined,
        addEffect: (id, ticks, o) => effects.push([id, ticks, o.amplifier]), effects, hp: () => hp, dimension: rattata.dimension };
};
store.set("cobblemon:ability", "runaway");
check("Flash Fire takes a Fire hit as no effect, a Water hit as normal", F.defensiveMultiplier(rattata, defender("flashfire"), "fire", "ember") === 0.1 && F.defensiveMultiplier(rattata, defender("flashfire"), "water", "watergun") === 1);
check("Dry Skin takes a quarter more from Fire", F.defensiveMultiplier(rattata, defender("dryskin"), "fire", "ember") === 1.25);
check("Levitate is immune to Ground, Justified takes Dark as normal", F.defensiveMultiplier(rattata, defender("levitate"), "ground", "") === 0.1 && F.defensiveMultiplier(rattata, defender("justified"), "dark", "bite") === 1);
const fireMon = defender("flashfire");
F.onMoveHit(rattata, fireMon, "fire", "ember", true);
check("Flash Fire's hit gives it Strength for 600 ticks", fireMon.effects.some(([id, t, a]) => id === "strength" && t === 600 && a === 0), JSON.stringify(fireMon.effects));
const voltMon = defender("voltabsorb");
F.onMoveHit(rattata, voltMon, "electric", "thundershock", true);
check("Volt Absorb heals a quarter of its health from an Electric hit", voltMon.hp() === 10, voltMon.hp());
const missed = defender("voltabsorb");
F.onMoveHit(rattata, missed, "electric", "thundershock", false);
check("a hit that did not land fires nothing (no trigger here is a zero multiplier)", missed.hp() === 5);
store.set("cobblemon:ability", "moldbreaker");
check("Mold Breaker gets past Levitate", F.defensiveMultiplier(rattata, defender("levitate"), "ground", "") === 1);
store.set("cobblemon:ability", "runaway");
check("Sunsteel Strike gets past it too", F.defensiveMultiplier(rattata, defender("levitate"), "ground", "sunsteelstrike") === 1);
const cube = defender("", "minecraft:magma_cube");
F.onMoveHit(rattata, cube, "water", "watergun", true);
check("a magma cube hit by Water gains Resistance, by its entity type", cube.effects.some(([id]) => id === "resistance") && F.defensiveMultiplier(rattata, cube, "water", "watergun") === 1);
store.delete("cobblemon:ability");

// a bolt's hit: Entity.applyDamage throws on the projectile cause unless a projectile entity is given, and the throw was
// swallowed, so no ranged shot did any damage until 1.0.582
const { readFileSync } = await import("node:fs");
const fofJs = readFileSync(new URL("../../../development_behavior_packs/fightorflight/scripts/fight_or_flight.js", import.meta.url), "utf-8");
check("no damage is applied with the projectile cause, which applyDamage refuses without a projectile entity", !/EntityDamageCause\.projectile|cause:\s*"projectile"/.test(fofJs));
