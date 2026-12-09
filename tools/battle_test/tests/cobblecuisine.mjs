// CobbleCuisine, an add-on in its own packs (development_*_packs/cobblecuisine): cobblecuisine.js's rules (the effect
// mappings, MealLoadout's combine, the active meals, the spawn leaning and powers, the feeding, the shakes), main.js through
// Cobblemon's API (the pot's recipes and seasonings handed over with content.register, the meals' powers in a pot meal's
// lore, the catch and EXP boosts as rule.boosts, a treat fed through pokemon.get, pokemon.edit and pokemon.experience),
// the Mixer (mixer.js, seasoned by pot.season) and what the cut wrote for it
import { M, D, check, mod, mon, addonMod, startAddon } from "../harness.mjs";
import { clock } from "../stub_server.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/cobblecuisine/${name}`) : addonMod("cobblecuisine", name));
await startAddon("cobblecuisine");
const C = await own("cobblecuisine.js");
const XM = await own("main.js");
const MX = await own("mixer.js");
await XM.welcome.done;
const { CC_ITEMS, CC_TAGS } = await own("cobblecuisine_data.js");
const { MIXER_RECIPES } = await own("mixer_recipes.js");
const { MIXER_LAYOUT } = await own("mixer_layout.js");
const { POT_SHAPELESS, SEASONINGS, ITEM_ICONS } = await mod("pot.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const BP = "development_behavior_packs/cobblecuisine", RP = "development_resource_packs/cobblecuisine";
const near = (a, b) => Math.abs(a - b) < 1e-9;
function player(id = "p") {
    const store = new Map(), said = [];
    return { typeId: "minecraft:player", id, name: id, isValid: true, said, sendMessage: (m) => said.push(m), getComponent: () => undefined, getGameMode: () => "Creative",
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)), playSound() { },
        onScreenDisplay: { setActionBar() { } }, location: { x: 0, y: 0, z: 0 } };
}

// MealEffectMappings.fromStatusEffectId
const map = (id) => { const e = C.fromStatusEffectId(id); return e && `${e.type}:${e.target}`; };
check("cc: a type spawn effect is a TYPE power", map("cobblecuisine:fire_spawn") === "type:fire");
check("cc: tera effects, stellar too", map("cobblecuisine:tera_psychic_spawn") === "tera:psychic" && map("cobblecuisine:tera_stellar_spawn") === "tera:stellar");
check("cc: serious mint nature is neutral", map("cobblecuisine:nature_serious_spawn") === "nature:neutral" && map("cobblecuisine:nature_adamant_spawn") === "nature:adamant");
check("cc: egg groups", map("cobblecuisine:water23_eg_spawn") === "egg_group:water23" && map("cobblecuisine:humanlike_eg_spawn") === "egg_group:humanlike");
check("cc: yields by stat name", map("cobblecuisine:atkyieldspawn") === "yield:attack" && map("cobblecuisine:spdyieldspawn") === "yield:special_defence");
check("cc: the plain ones", map("cobblecuisine:shinyspawn") === "shiny:" && map("cobblecuisine:duration_extend") === "duration:" && map("cobblecuisine:alpha_frequency_decrease") === "alpha_frequency_decrease:");
check("cc: not a meal effect", map("minecraft:regeneration") === null && map("cobblecuisine:satiated") === null);

// the items: every prepared food that activates has a primary power
const meals = Object.keys(CC_ITEMS).filter(C.activatesMeal);
check("cc: curries, cakes, sandwiches and drinks activate a meal", meals.length >= 18 + 13 + 19 + 6, `${meals.length}`);
check("cc: each one's own power maps", meals.every((id) => C.primaryOf(id) || /_salad$|ceviche/.test(id) || CC_ITEMS[id].effect?.[0]?.includes("nature")), meals.filter((id) => !C.primaryOf(id)).join(", "));
check("cc: shakes and beans do not", !C.activatesMeal("cobblecuisine:red_bean") && !C.activatesMeal(Object.keys(CC_ITEMS).find((id) => CC_ITEMS[id].kind === "shake")));

// MealLoadout.combine: Drought Katsu Curry, a fire spawn, with two fire seasonings and a water one
const fire = C.combine({ primary: C.primaryOf("cobblecuisine:drought_katsu_curry"), seasonings: [{ type: "type", target: "fire", count: 2 }, { type: "type", target: "water", count: 1 }], slots: 3, potency: {} });
check("cc: the curry's type weight, its own seasonings counted", near(fire.effects["type|fire"], 2.5 * (1 + 0.5 * 2)), JSON.stringify(fire.effects));
check("cc: the cut for the other types", near(fire.effects["type_cut|"], 0.25));
check("cc: another type's seasoning", near(fire.effects["type_seasoning|water"], 1.5));
const charmander = { types: ["fire"], eggGroups: ["monster", "dragon"], evYield: { spe: 1 } }, squirtle = { types: ["water"], eggGroups: ["monster", "water_1"], evYield: { def: 1 } };
const rattata = { types: ["normal"], eggGroups: ["field"], evYield: { spe: 1 } };
check("cc: a fire Pokemon takes the weight", near(C.spawnMultiplier(charmander, [fire]), 5));
check("cc: a water one the seasoning's share of the cut", near(C.spawnMultiplier(squirtle, [fire]), Math.min(1, 0.5) * 1.5));
check("cc: anything else the cut", near(C.spawnMultiplier(rattata, [fire]), 0.25));
const coffee = C.combine({ primary: C.primaryOf("cobblecuisine:coffee"), seasonings: [], slots: 0, potency: {} });
check("cc: a drink keeps out species without its yield", C.spawnMultiplier(rattata, [coffee]) === null && C.spawnMultiplier(squirtle, [coffee]) === 1);
const dubious = C.combine({ primary: { type: "dubious", target: "" }, seasonings: [], slots: 0, potency: {} });
check("cc: dubious food stops every spawn", C.spawnMultiplier(charmander, [dubious]) === null && dubious.effects["dubious|"] > 0);
const shiny = C.combine({ primary: { type: "shiny", target: "" }, seasonings: [], slots: 0, potency: { gold_nuggets: 2 } });
check("cc: a shiny meal", near(shiny.effects["shiny|"], 0.75));
check("cc: the shiny multiplier by nuggets", near(C.shinyMultiplier(0), 1.5) && near(C.shinyMultiplier(2), 2) && near(C.shinyMultiplier(9), 2.25));
check("cc: additionalRollChance", near(C.additionalRollChance(8192, 2), (2 / 8192 - 1 / 8192) / (1 - 1 / 8192)) && C.additionalRollChance(8192, 1) === 0);
check("cc: IV range", JSON.stringify(C.ivRange(0)) === "[10,20]" && JSON.stringify(C.ivRange(3)) === "[25,31]", `${C.ivRange(0)} ${C.ivRange(3)}`);
const tera = C.combine({ primary: C.primaryOf("cobblecuisine:sour_pickle_sandwich"), seasonings: [{ type: "tera", target: "psychic", count: 1 }, { type: "tera", target: "fire", count: 2 },
    { type: "nature", target: "adamant", count: 1 }, { type: "hidden_ability", target: "", count: 3 }, { type: "giant", target: "", count: 1 }, { type: "alpha_frequency_increase", target: "", count: 1 }], slots: 3, potency: {} });
check("cc: tera base plus seasonings", near(tera.effects["tera|psychic"], 0.65) && near(tera.effects["tera|fire"], 0.2));
check("cc: tera chooses by weight", C.chooseTarget(tera, "tera", 0) === "fire" && C.chooseTarget(tera, "tera", 0.99) === "psychic");
check("cc: nature and hidden ability seasonings", near(tera.effects["nature|adamant"], 0.375) && near(tera.effects["hidden_ability|"], 0.999));
check("cc: a giant seasoning", near(tera.effects["scale_seasoning|giant"], 0.1));
check("cc: an alpha seasoning", near(tera.effects["alpha_chance|"], 0.05));
check("cc: scale selector", near(C.selectScale(true, 1, 0, 0, 0.95, 1.05), 0.95) && C.selectScale(false, 1, 0, 0.5, 0.95, 1.05) > 1.03);
check("cc: a neutral nature is one of the five", ["hardy", "docile", "serious", "bashful", "quirky"].includes(C.natureFor("neutral", 0.5)) && C.natureFor("bold", 0.5) === "bold");

// the pot: CobbleCuisine's recipes and seasonings are Cobblemon's now (content.register); the pot lists a meal's seasonings
// and this add-on adds their powers to the lore, and reads them back when it is eaten
const recipe = POT_SHAPELESS.find((r) => r.out === "cobblecuisine:bean_medley_curry");
check("cc: its pot recipes are in Cobblemon's pot, running the meal processor", recipe?.proc.includes("cobblecuisine:meal_effects"));
check("cc: sauces are seasonings with meal effects", SEASONINGS["cobblecuisine:sweet_fruit_sauce"]?.mobEffects?.some((e) => C.fromStatusEffectId(e.effect)));
const ids = ["cobblecuisine:sweet_fruit_sauce", "cobblemon:adamant_mint", "cobblecuisine:roasted_cheri_berry"];
check("cc: a mint is used up by the meal processor (POT_PROCESSORS)", M.consumesSeasoning(recipe, "cobblemon:adamant_mint"));
const potMeta = M.seasonResult(recipe, ids), potStack = M.slotStack([recipe.out, 1, potMeta]);
const potLore = potStack.getLore();
check("cc: the pot's meal lists its seasonings", potLore.some((l) => /Seasonings: /.test(l)), potLore.join(" / "));
const powered = XM.withPowers(potLore);
const expected = C.seasonedMeal(ids, SEASONINGS);
check("cc: the add-on adds the seasonings' powers under them", powered && powered.length > potLore.length && JSON.stringify(C.mealFromLore(powered)) === JSON.stringify(expected), (powered ?? []).join(" / "));
check("cc: a meal already showing them is left as it is", XM.withPowers(powered) === null);
check("cc: a meal without them is read from its seasonings when eaten", JSON.stringify(XM.mealOf(potLore)) === JSON.stringify(expected));
const reStack = M.slotStack(M.stackSlot(Object.assign(potStack, { getLore: () => powered })));
check("cc: the pot keeps the power lines through its slots", JSON.stringify(reStack.getLore()) === JSON.stringify(powered), reStack.getLore().join(" / "));
// the pot asks the add-on for the powers (pot.lore) and shows them on its result as Java's tooltip does, so a meal comes
// out of the pot with them; the Mixer's pot.season writes its own
for (let i = 0; i < 20 && !M.seasonResult(recipe, ids)?.lore; i++) await new Promise((r) => setImmediate(r));
const asked = M.seasonResult(recipe, ids);
check("cc: the pot's result shows the meal's powers, asked of the add-on (pot.lore)", JSON.stringify(asked?.lore) === JSON.stringify(C.mealLore(expected)), JSON.stringify(asked?.lore));
check("cc: a meal out of the pot needs nothing more from the inventory hook", XM.withPowers(M.slotStack([recipe.out, 1, asked]).getLore()) === null);
check("cc: pot.season (the Mixer's) leaves the powers to its caller", !M.seasonResult(recipe, ids, false)?.lore);

// eating: the meal, its time, milk
clock.ticks = 1000;
const p = player();
C.eatMeal(p, "cobblecuisine:drought_katsu_curry", expected);
check("cc: eating starts a meal", C.activeMeals(p).length === 1 && C.currentLoadout(p).effects["type|fire"] > 0);
check("cc: it tells the player", p.said.some((m) => /Satiated/.test(m) && /Fire Spawn/.test(m)), p.said.join(" | "));
C.eatMeal(p, "cobblecuisine:coffee", null);
check("cc: one meal at a time by default", C.activeMeals(p).length === 1 && !C.currentLoadout(p).effects["type|fire"]);
clock.ticks = 1000 + 6001;
check("cc: it ends with its time", C.activeMeals(p).length === 0);
clock.ticks = 2000;
C.eatMeal(p, "cobblecuisine:drought_katsu_curry", null);
C.clearMeals(p);
check("cc: milk or death ends it", C.activeMeals(p).length === 0);
C.eatMeal(p, "cobblecuisine:drought_katsu_curry", { seasonings: [{ type: "duration", target: "", count: 2 }], slots: 2, potency: {} });
check("cc: an Extend seasoning adds 150 s each", JSON.parse(p.getDynamicProperty("cobblemon:cc_meals"))[0].x === 2000 + 6000 + 2 * 3000);

// the catch and EXP meals: rule.boosts, which Cobblemon multiplies the catch rate and the experience by
const mealWith = (effect) => "cobblecuisine:" + Object.keys(CC_ITEMS).map((id) => id.split(":")[1]).find((id) => CC_ITEMS["cobblecuisine:" + id].effect?.[0] === effect);
const q = player("q"), r = player("r");
C.eatMeal(q, mealWith("cobblecuisine:catch_boost"), { seasonings: [], slots: 0, potency: { gold_nuggets: 1 } });
C.eatMeal(r, mealWith("cobblecuisine:exp_boost"), null);
const getPlayers = world.getPlayers;
world.getPlayers = () => [q, r, player("s")];
const boosts = XM.boostsNow();
check("cc: a catch meal's multiplier, 1.5 and a quarter a nugget", near(boosts.players.q?.catch, 1.75) && boosts.players.q.exp === 1, JSON.stringify(boosts));
check("cc: an EXP meal's, and no boost for a player without one", near(boosts.players.r?.exp, 1.5) && !boosts.players.s);
await XM.api.request("rule.boosts", boosts);
check("cc: Cobblemon multiplies a ball's catch rate by it", near(M.playerBoost(q, "catch"), 1.75) && M.playerBoost(player("s"), "catch") === 1);
r.said.length = 0;
check("cc: and experience, saying so", M.boostedExperience(r, 100, "Pikachu") === 150 && r.said.some((m) => m === "Pikachu gained 50 extra EXP!"), r.said.join(" | "));
await XM.api.request("rule.boosts", { clear: true });
world.getPlayers = getPlayers;

// the spawn powers on a wild Pokemon
const s = player();
C.eatMeal(s, "cobblecuisine:sour_pickle_sandwich", { seasonings: [{ type: "hidden_ability", target: "", count: 3 }, { type: "nature", target: "adamant", count: 3 }], slots: 3, potency: {} });
const done = {};
const view = { setIvs: (v) => (done.ivs = v), shiny: () => false, makeShiny: () => (done.shiny = true), shinyRate: () => 8192, setTera: (t) => (done.tera = t), setNature: (n) => (done.nature = n),
    setHiddenAbility: () => (done.hidden = true), isAlpha: () => false, makeAlpha: () => (done.alpha = true), sizeRange: () => [0.95, 1.05], setScale: (x) => (done.scale = x) };
C.onSpawn(s, view, true, () => 0);
check("cc: a tera sandwich gives its Tera Type", done.tera === "psychic", JSON.stringify(done));
check("cc: mints give their nature, sauces the hidden ability", done.nature === "adamant" && done.hidden === true);
check("cc: no IVs, shininess or alpha it did not ask for", !done.ivs && !done.shiny && !done.alpha);
const k = player();
C.eatMeal(k, "cobblecuisine:drought_katsu_curry", null);
check("cc: the top multiplier is the curry's", near(C.topMultiplier([C.currentLoadout(k)], () => [charmander, rattata]), 2.5));
check("cc: a fire spawn is always kept", C.keepsSpawn(k, charmander, null, () => 0.999));
check("cc: another is kept a tenth of the time", C.keepsSpawn(k, rattata, null, () => 0.09) && !C.keepsSpawn(k, rattata, null, () => 0.11));
check("cc: no meal keeps everything", C.keepsSpawn(player(), rattata, null, () => 0.999));

// the settings
check("cc: the settings take a field", /now 2/.test(C.configure("globalSettings.maxActiveMeals 2")) && C.SETTINGS.globalSettings.maxActiveMeals === 2);
C.configure("reset");
check("cc: and reset", C.SETTINGS.globalSettings.maxActiveMeals === 3);

// feeding: beans, Poke Puffs, malasadas, shakes and the deluxe shakes on a stand-in Pokemon
function pet(over = {}) {
    const st = { friendship: 100, hp: 10, max: 20, evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, fullness: 0, nature: "timid", fainted: false, dmax: 0, level: 50,
        pp: false, ppUp: 0, egg: 0, fed: 0, ...over };
    return { st, name: () => "Eevee", nature: () => st.nature, fainted: () => st.fainted, isFull: () => st.fullness >= 3, feed: (n) => { st.fed += n; st.fullness++; },
        friendship: () => st.friendship, addFriendship: (n) => { if (n <= 0 || st.friendship >= 255) return false; st.friendship = Math.min(255, st.friendship + n); return true; },
        fullHealth: () => st.hp >= st.max, heal: (n) => { if (st.hp >= st.max || n <= 0) return false; st.hp = Math.min(st.max, st.hp + n); return true; },
        evs: () => ({ ...st.evs }), addEvs: (s, n) => { st.evs[s] += n; return n; }, clearEvs: () => { for (const k in st.evs) st.evs[k] = 0; },
        dmax: () => st.dmax, setDmax: (n) => (st.dmax = n), level: () => st.level, raiseLevels: (n) => (st.level += n),
        restorePp: () => !!st.pp, raisePp: () => st.ppUp, learnEggMoves: (max) => Math.min(max, st.egg), eatSound() { } };
}
const NATURES = XM.NATURES;
const fp = player();
const bean = pet();
check("cc: a bean raises friendship by 1 and fills", await C.feed(fp, bean, "cobblecuisine:red_bean", []) && bean.st.friendship === 101 && bean.st.fed === 4, JSON.stringify(bean.st));
check("cc: a full Pokemon takes no bean", !(await C.feed(fp, pet({ fullness: 3 }), "cobblecuisine:red_bean", [])));
check("cc: nor one at the friendship cap", !(await C.feed(fp, pet({ friendship: 255 }), "cobblecuisine:red_bean", [])));
const puff = pet();
await C.feed(fp, puff, "cobblecuisine:sweet_pokepuff", []);
check("cc: a plain Poke Puff gives half its 6 friendship and 20 healing", puff.st.friendship === 103 && puff.st.hp === 20, JSON.stringify(puff.st));
const sweet = pet();   // Timid likes sweet: 12 x 1.5 x 0.5, 20 x 1.5 x 0.5
await C.feed(fp, sweet, "cobblecuisine:sweet_malasada", []);
check("cc: a liked malasada", sweet.st.friendship === 109 && fp.said.at(-1).includes("loved the flavor"), `${sweet.st.friendship} ${fp.said.at(-1)}`);
const sugared = pet();
await C.feed(fp, sugared, "cobblecuisine:sweet_malasada", ["§6+ Sugar x2", "§8Seasoned 2/3"]);
check("cc: sugar raises a malasada's friendship", sugared.st.friendship === 100 + Math.round(18 * 1), `${sugared.st.friendship}`);
check("cc: Timid's flavours", C.flavours("timid", NATURES).liked === "sweet" && C.flavours("timid", NATURES).disliked === "spicy" && !C.flavours("hardy", NATURES).liked);
const shake = pet();
await C.feed(fp, shake, "cobblecuisine:low_green_shake", C.shakeExtrasLore({ atk: 2 }, null));
check("cc: a low shake's 4 HP EVs, and its seasoning's", shake.st.evs.hp === 4 && shake.st.evs.atk === 2 && fp.said.at(-1).includes("+4 HP"), `${JSON.stringify(shake.st.evs)} ${fp.said.at(-1)}`);
const liked = pet();
await C.feed(fp, liked, "cobblecuisine:high_green_shake", C.shakeExtrasLore({}, "sweet"));
check("cc: a liked shake's EVs are 1.2 times", liked.st.evs.hp === Math.round(8 * 1.2));
check("cc: a shake on a Pokemon with every EV is refused", !(await C.feed(fp, pet({ evs: { hp: 252, atk: 252, def: 6, spa: 0, spd: 0, spe: 0 } }), "cobblecuisine:low_green_shake", [])));
check("cc: the shake lore reads back", JSON.stringify(C.shakeFromLore(C.shakeExtrasLore({ spe: 3, hp: 2 }, "bitter"))) === JSON.stringify({ extras: { spe: 3, hp: 2 }, flavour: "bitter" }));
const jewel = pet();
check("cc: Deluxe Jewel raises the Dynamax Level 2 or 3", await C.feed(fp, jewel, "cobblecuisine:deluxe_jewel_shake", [], () => 0.9) && jewel.st.dmax === 3);
check("cc: not past 10", !(await C.feed(fp, pet({ dmax: 10 }), "cobblecuisine:deluxe_jewel_shake", [])));
const earthy = pet({ evs: { hp: 4, atk: 0, def: 8, spa: 0, spd: 0, spe: 0 } });
check("cc: Deluxe Earthy clears the EVs", await C.feed(fp, earthy, "cobblecuisine:deluxe_earthy_shake", []) && earthy.st.evs.def === 0 && /HP, Defense/.test(fp.said.at(-1)), fp.said.at(-1));
const coral = pet();
check("cc: Deluxe Coral gives 2 levels", await C.feed(fp, coral, "cobblecuisine:deluxe_coral_shake", [], () => 0) && coral.st.level === 52);
check("cc: Deluxe Verdant heals and restores PP", await C.feed(fp, pet({ pp: true }), "cobblecuisine:deluxe_verdant_shake", []) && /HP and PP/.test(fp.said.at(-1)));
check("cc: and fails on a healthy Pokemon with full PP", !(await C.feed(fp, pet({ hp: 20 }), "cobblecuisine:deluxe_verdant_shake", [])));
check("cc: Deluxe BB raises max PP", await C.feed(fp, pet({ ppUp: 4 }), "cobblecuisine:deluxe_bb_shake", []) && /on 4 moves/.test(fp.said.at(-1)));
check("cc: Deluxe Violet teaches egg moves", await C.feed(fp, pet({ egg: 5 }), "cobblecuisine:deluxe_violet_shake", [], () => 0) && /2 egg moves/.test(fp.said.at(-1)));
check("cc: a fainted Pokemon takes no level shake", !(await C.feed(fp, pet({ fainted: true }), "cobblecuisine:deluxe_coral_shake", [])));
check("cc: base EVs by power", C.baseEv(1, 0) === 4 && C.baseEv(3, 0) === 8 && C.baseEv(3, 2) === 12);
check("cc: a move's base PP from its most and PP Ups", XM.baseOf(35, 0) === 35 && XM.baseOf(56, 3) === 35 && XM.baseOf(8, 3) === 5);

// a treat fed to a real Pokemon through Cobblemon: pokemon.get, then pokemon.edit and pokemon.experience
{
    const owner = player("cc-owner");
    owner.getGameMode = () => "Survival";
    const eevee = mon("Eevee", { level: 20, moves: ["tackle", "growl"] });
    const health = { currentValue: 10, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; } };
    eevee.entity.getComponent = (t) => (/health$/i.test(t) ? health : undefined);
    eevee.entity.setDynamicProperty("cobblemon:owner", owner.id);
    eevee.entity.setDynamicProperty("cobblemon:friendship", 100);
    const getEntity = world.getEntity;
    world.getEntity = (x) => (x === eevee.entity.id ? eevee.entity : undefined);
    world.getPlayers = () => [owner];
    const ref = { entity: eevee.entity.id }, hungry = () => eevee.entity.setDynamicProperty("cobblemon:fullness", 0);
    check("cc: a bean through the API raises its friendship", await C.feed(owner, await XM.feedingView(ref, owner), "cobblecuisine:red_bean", [])
        && eevee.entity.getDynamicProperty("cobblemon:friendship") === 101, String(eevee.entity.getDynamicProperty("cobblemon:friendship")));
    hungry();
    check("cc: a Poke Puff heals it on its own scale", await C.feed(owner, await XM.feedingView(ref, owner), "cobblecuisine:sweet_pokepuff", []) && health.currentValue > 10, String(health.currentValue));
    hungry();
    check("cc: Deluxe Coral raises it two levels", await C.feed(owner, await XM.feedingView(ref, owner), "cobblecuisine:deluxe_coral_shake", [], () => 0)
        && eevee.entity.getDynamicProperty("cobblemon:level") === 22, String(eevee.entity.getDynamicProperty("cobblemon:level")));
    hungry();
    check("cc: Deluxe BB raises its moves' PP", await C.feed(owner, await XM.feedingView(ref, owner), "cobblecuisine:deluxe_bb_shake", [])
        && (await XM.api.request("pokemon.get", ref)).pp.tackle.ups === 3);
    world.getEntity = getEntity;
    world.getPlayers = getPlayers;
}
// the treat picker lists the party and feeds only the one picked
{
    let call = null, fed = 0;
    C.init({ partySelect: (...args) => { call = args; }, feeding: async () => { fed++; return null; } });
    C.pickAndFeed(player(), "cobblecuisine:red_bean");
    check("cc: the treat picker gets the feeding apart from the list", call?.length === 4 && typeof call[3] === "function" && fed === 0, `${call?.length}`);
    await call?.[3]({}, null);
    check("cc: picking one feeds that one", fed === 1);
}

// the Mixer: its recipes, three berries of a colour blending the shake of their ranks, seasonings' extra EVs and flavour
check("cc: 36 Mixer recipes", MIXER_RECIPES.length === 36, `${MIXER_RECIPES.length}`);
const red = (rank) => CC_TAGS[`cobblecuisine:red_group${rank}`].find((id) => CC_TAGS["cobblecuisine:red_berry"].includes(id));
const milk = "minecraft:milk_bucket", bottle = "minecraft:glass_bottle";
const shakeRecipe = MX.recipeFor([red(1), red(1), red(1), milk, bottle]);
check("cc: three red berries, milk and a bottle are a red shake", shakeRecipe?.out === "cobblecuisine:medium_red_shake", shakeRecipe?.id);
check("cc: ranks 1+1+1 blend a low shake", C.blendShake([red(1), red(1), red(1), milk, bottle]) === "cobblecuisine:low_red_shake");
check("cc: 2+2+2 a medium one, 3+3+3 a high one", C.blendShake([red(2), red(2), red(2)]) === "cobblecuisine:medium_red_shake" && C.blendShake([red(3), red(3), red(3)]) === "cobblecuisine:high_red_shake");
check("cc: an extra ingredient matches nothing", MX.recipeFor([red(1), red(1), red(1), milk, bottle, "minecraft:dirt"]) === null);
const pink = CC_TAGS["cobblecuisine:pink_berry"][0];
const made = await MX.resultOf(shakeRecipe, [red(3), red(3), red(3), milk, bottle], [pink, "cobblemon:protein"]);
const madeLore = made.slot[2]?.lore ?? [];
check("cc: the shake takes its seasonings' EVs", made.slot[0] === "cobblecuisine:high_red_shake" && C.shakeFromLore(madeLore).extras.atk === 2 && C.shakeFromLore(madeLore).extras.spe >= 1, JSON.stringify(made));
check("cc: and their flavour", typeof C.shakeFromLore(madeLore).flavour === "string", madeLore.join(" / "));
check("cc: a shake seasoning is used up", made.consumes.includes("cobblemon:protein") && made.consumes.includes(pink), JSON.stringify(made.consumes));
const back = MX.stackSlot(MX.slotStack(made.slot));
check("cc: a Mixer slot keeps the stack's lore as it is", MX.sameSlot(back, made.slot), JSON.stringify(back));
const deluxe = MIXER_RECIPES.find((r) => r.id === "cobblecuisine_mixer_deluxe_coral_red_pink");
check("cc: a deluxe shake recipe matches its own ingredients", MX.recipeFor([...deluxe.ing.map((i) => i[0])].reverse())?.out === "cobblecuisine:deluxe_coral_shake");
const coffee2 = MIXER_RECIPES.find((r) => r.out === "cobblecuisine:coffee");
const coffeeMade = await MX.resultOf(coffee2, coffee2.ing.map((i) => i[0]), ["cobblemon:adamant_mint"]);
check("cc: a Mixer drink lists its seasonings and their powers", coffeeMade.slot[2]?.lore?.some((l) => /Seasonings: /.test(l)) && C.mealFromLore(coffeeMade.slot[2].lore)?.seasonings?.[0]?.type === "nature"
    && coffeeMade.consumes.includes("cobblemon:adamant_mint"), JSON.stringify(coffeeMade));
const juice = MX.recipeFor(["cobblemon:red_apricorn", "cobblemon:pep_up_flower", "cobblemon:energy_root"]);
check("cc: Aprijuice in the Mixer", juice?.out === "cobblemon:aprijuice_red");
const juiceMade = await MX.resultOf(juice, ["cobblemon:red_apricorn", "cobblemon:pep_up_flower", "cobblemon:energy_root"], ["cobblemon:cheri_berry"]);
check("cc: Cobblemon names the Aprijuice and its boosts (pot.season)", /Aprijuice/.test(juiceMade.slot[2]?.name ?? "") && juiceMade.slot[0].startsWith("cobblemon:aprijuice_red"), JSON.stringify(juiceMade));

// what the cut wrote, and the screen
check("cc: the licence ships", existsSync(new URL(`${BP}/COBBLECUISINE_LICENSE.txt`, root)) && /MIT/.test(read(`${BP}/COBBLECUISINE_LICENSE.txt`)));
check("cc: the bean crop block", existsSync(new URL(`${BP}/blocks/cobblecuisine_bean_crop.json`, root)));
check("cc: the Mixer screen's colour field is three wide", MIXER_LAYOUT.find(([k]) => k === "col")?.[1] === 3, JSON.stringify(MIXER_LAYOUT));
check("cc: the jar's texture name leads the body, eight wide (red_mf05)", MIXER_LAYOUT[0][0] === "jar" && MIXER_LAYOUT[0][1] === "red_mf05".length);
check("cc: each colour's screen textures by its code", ["red", "blu", "gre", "yel", "pin", "whi", "bla"].every((c) =>
    existsSync(new URL(`${RP}/textures/ui/cobblemon/mixer/base_${c}.png`, root)) && existsSync(new URL(`${RP}/textures/ui/cobblemon/mixer/fill_${c}_mf12.png`, root))));
check("cc: the Mixers have inventory icons", ["red", "blue", "green", "yellow", "pink", "white", "black"].every((c) => ITEM_ICONS[`cobblecuisine:mixer_${c}`] === `items/cobblecuisine/mixer_${c}` &&
    existsSync(new URL(`${RP}/textures/items/cobblecuisine/mixer_${c}.png`, root))));
const form = JSON.parse(read(`${RP}/ui/server_form.json`));
check("cc: the Mixer's screen is this pack's, put among Cobblemon's forms", !!form.cobblemon_mixer && JSON.stringify(form.cobblemon_forms?.modifications ?? []).includes("mixer@server_form.cobblemon_mixer")
    && !form.cobblemon_forms?.controls, JSON.stringify(form.cobblemon_forms));
if (!EX) check("cc: Cobblemon's own forms carry no Mixer", !read("development_resource_packs/cobblemon/ui/server_form.json").includes("cobblemon_mixer"));
check("cc: Cobblemon's scripts carry no CobbleCuisine", !/\bcc\.|cobblecuisine\.js|mixer_layout/.test(read("development_behavior_packs/cobblemon/scripts/main.js")));
