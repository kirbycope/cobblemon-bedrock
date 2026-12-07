// scripts/cobblecuisine.js (CobbleCuisine): the effect mappings, the pot's meal seasonings and their lore, MealLoadout's
// combine, the active meals, the spawn leaning and powers, the catch and EXP boosts, main.js's hooks and what port.py
// writes for it
import { M, check, mod } from "../harness.mjs";
import { clock } from "../stub_server.mjs";
import { ItemStack } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const C = await mod("cobblecuisine.js");
const { CC_ITEMS } = await mod("cobblecuisine_data.js");
const { POT_SHAPELESS, SEASONINGS } = await mod("pot.js");
const root = new URL("../../../", import.meta.url);
const BP = "development_behavior_packs/cobblemon";
const near = (a, b) => Math.abs(a - b) < 1e-9;
function player() {
    const store = new Map(), said = [];
    return { typeId: "minecraft:player", id: "p", isValid: true, said, sendMessage: (m) => said.push(m), getComponent: () => undefined, getGameMode: () => "Creative",
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)) };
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
// a drink: only the species giving its EV yield
const coffee = C.combine({ primary: C.primaryOf("cobblecuisine:coffee"), seasonings: [], slots: 0, potency: {} });
check("cc: a drink keeps out species without its yield", C.spawnMultiplier(rattata, [coffee]) === null && C.spawnMultiplier(squirtle, [coffee]) === 1);
// dubious food: nothing spawns
const dubious = C.combine({ primary: { type: "dubious", target: "" }, seasonings: [], slots: 0, potency: {} });
check("cc: dubious food stops every spawn", C.spawnMultiplier(charmander, [dubious]) === null && dubious.effects["dubious|"] > 0);
// shiny and catch with gold nuggets
const shiny = C.combine({ primary: { type: "shiny", target: "" }, seasonings: [], slots: 0, potency: { gold_nuggets: 2 } });
check("cc: a shiny meal", near(shiny.effects["shiny|"], 0.75));
check("cc: the shiny multiplier by nuggets", near(C.shinyMultiplier(0), 1.5) && near(C.shinyMultiplier(2), 2) && near(C.shinyMultiplier(9), 2.25));
check("cc: additionalRollChance", near(C.additionalRollChance(8192, 2), (2 / 8192 - 1 / 8192) / (1 - 1 / 8192)) && C.additionalRollChance(8192, 1) === 0);
check("cc: IV range", JSON.stringify(C.ivRange(0)) === "[10,20]" && JSON.stringify(C.ivRange(3)) === "[25,31]", `${C.ivRange(0)} ${C.ivRange(3)}`);
// tera, nature, hidden ability, size, alpha
const tera = C.combine({ primary: C.primaryOf("cobblecuisine:sour_pickle_sandwich"), seasonings: [{ type: "tera", target: "psychic", count: 1 }, { type: "tera", target: "fire", count: 2 },
    { type: "nature", target: "adamant", count: 1 }, { type: "hidden_ability", target: "", count: 3 }, { type: "giant", target: "", count: 1 }, { type: "alpha_frequency_increase", target: "", count: 1 }], slots: 3, potency: {} });
check("cc: tera base plus seasonings", near(tera.effects["tera|psychic"], 0.65) && near(tera.effects["tera|fire"], 0.2));
check("cc: tera chooses by weight", C.chooseTarget(tera, "tera", 0) === "fire" && C.chooseTarget(tera, "tera", 0.99) === "psychic");
check("cc: nature and hidden ability seasonings", near(tera.effects["nature|adamant"], 0.375) && near(tera.effects["hidden_ability|"], 0.999));
check("cc: a giant seasoning", near(tera.effects["scale_seasoning|giant"], 0.1));
check("cc: an alpha seasoning", near(tera.effects["alpha_chance|"], 0.05));
check("cc: scale selector", near(C.selectScale(true, 1, 0, 0, 0.95, 1.05), 0.95) && C.selectScale(false, 1, 0, 0.5, 0.95, 1.05) > 1.03);
check("cc: a neutral nature is one of the five", ["hardy", "docile", "serious", "bashful", "quirky"].includes(C.natureFor("neutral", 0.5)) && C.natureFor("bold", 0.5) === "bold");

// the pot: seasonings from Cobblemon's mints and CobbleCuisine's sauces, read back from the lore
const recipe = POT_SHAPELESS.find((r) => r.out === "cobblecuisine:bean_medley_curry");
check("cc: its recipes run the meal processor", recipe?.proc.includes("cobblecuisine:meal_effects"));
const ids = ["cobblecuisine:sweet_fruit_sauce", "cobblemon:adamant_mint", "cobblecuisine:roasted_cheri_berry"];
const meta = M.seasonResult(recipe, ids);
check("cc: the seasoned meal", meta?.meal?.seasonings?.length >= 2 && meta.meal.slots === 3, JSON.stringify(meta));
check("cc: a mint is used up", M.consumesSeasoning(recipe, "cobblemon:adamant_mint"));
const stack = M.slotStack([recipe.out, 1, meta]);
const back = M.stackSlot(stack);
check("cc: the meal's lore reads back the same", JSON.stringify(back[2]?.meal) === JSON.stringify(meta.meal), `${stack.getLore().join(" / ")} -> ${JSON.stringify(back[2]?.meal)}`);
check("cc: lore lines are not mistaken for effects", !back[2]?.effects);

// eating: the meal, its time, milk
clock.ticks = 1000;
const p = player();
C.eatMeal(p, "cobblecuisine:drought_katsu_curry", back[2].meal);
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
// the duration seasoning
C.eatMeal(p, "cobblecuisine:drought_katsu_curry", { seasonings: [{ type: "duration", target: "", count: 2 }], slots: 2, potency: {} });
check("cc: an Extend seasoning adds 150 s each", JSON.parse(p.getDynamicProperty("cobblemon:cc_meals"))[0].x === 2000 + 6000 + 2 * 3000);

// the catch and EXP meals
const q = player();
C.eatMeal(q, "cobblecuisine:" + Object.keys(CC_ITEMS).map((id) => id.split(":")[1]).find((id) => CC_ITEMS["cobblecuisine:" + id].effect?.[0] === "cobblecuisine:catch_boost"), { seasonings: [], slots: 0, potency: { gold_nuggets: 1 } });
check("cc: a catch meal raises the catch rate", near(C.catchRateFor(q, 100), 175) && C.catchRateFor(player(), 100) === 100, `${C.catchRateFor(q, 100)}`);
const r = player();
C.eatMeal(r, "cobblecuisine:" + Object.keys(CC_ITEMS).map((id) => id.split(":")[1]).find((id) => CC_ITEMS["cobblecuisine:" + id].effect?.[0] === "cobblecuisine:exp_boost"), null);
r.said.length = 0;
check("cc: an EXP meal multiplies experience", C.expFor(r, 100, "Pikachu") === 150 && r.said.some((m) => m === "Pikachu gained 50 extra EXP!"), r.said.join(" | "));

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
// keeping a spawn: the leaning's share of the most any species gets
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

// what port.py wrote
const read = (path) => readFileSync(new URL(path, root), "utf-8");
check("cc: the licence ships", existsSync(new URL(`${BP}/COBBLECUISINE_LICENSE.txt`, root)) && /MIT/.test(read(`${BP}/COBBLECUISINE_LICENSE.txt`)));
check("cc: the bean crop block", existsSync(new URL(`${BP}/blocks/cobblecuisine_bean_crop.json`, root)));
// the Mixer screen's textures go by a fixed three-letter colour code, the same width as the layout's col field, so the
// form's binding slices the body without stripping padding (a padded name showed the missing texture in game)
const { MIXER_LAYOUT } = await mod("mixer_layout.js");
check("cc: the Mixer screen's colour field is three wide", MIXER_LAYOUT.find(([k]) => k === "col")?.[1] === 3, JSON.stringify(MIXER_LAYOUT));
check("cc: the jar's texture name leads the body, eight wide (red_mf05)", MIXER_LAYOUT[0][0] === "jar" && MIXER_LAYOUT[0][1] === "red_mf05".length);
check("cc: each colour's screen textures by its code", ["red", "blu", "gre", "yel", "pin", "whi", "bla"].every((c) =>
    existsSync(new URL(`development_resource_packs/cobblemon/textures/ui/cobblemon/mixer/base_${c}.png`, root)) &&
    existsSync(new URL(`development_resource_packs/cobblemon/textures/ui/cobblemon/mixer/fill_${c}_mf12.png`, root))));
const { ITEM_ICONS } = await mod("pot.js");
check("cc: the Mixers have inventory icons", ["red", "blue", "green", "yellow", "pink", "white", "black"].every((c) => ITEM_ICONS[`cobblecuisine:mixer_${c}`] === `items/cobblecuisine/mixer_${c}` &&
    existsSync(new URL(`development_resource_packs/cobblemon/textures/items/cobblecuisine/mixer_${c}.png`, root))));
check("cc: sauces are seasonings with meal effects", SEASONINGS["cobblecuisine:sweet_fruit_sauce"]?.mobEffects?.some((e) => C.fromStatusEffectId(e.effect)));
check("cc: main.js hooks", ["cc.keepsSpawn", "cc.onSpawn", "cc.expFor", "cc.catchRateFor", "cc.seasonedMeal", "cc.mealFromLore", "cc.suppressesAlpha"].every((h) => read(`${BP}/scripts/main.js`).includes(h)));

// feeding: beans, Poke Puffs, malasadas, shakes and the deluxe shakes on a stand-in Pokemon
const { NATURES } = await mod("data.js");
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
const fp = player();
const bean = pet();
check("cc: a bean raises friendship by 1 and fills", C.feed(fp, bean, "cobblecuisine:red_bean", []) && bean.st.friendship === 101 && bean.st.fed === 4, JSON.stringify(bean.st));
check("cc: a full Pokemon takes no bean", !C.feed(fp, pet({ fullness: 3 }), "cobblecuisine:red_bean", []));
check("cc: nor one at the friendship cap", !C.feed(fp, pet({ friendship: 255 }), "cobblecuisine:red_bean", []));
const puff = pet();
C.feed(fp, puff, "cobblecuisine:sweet_pokepuff", []);
check("cc: a plain Poke Puff gives half its 6 friendship and 20 healing", puff.st.friendship === 103 && puff.st.hp === 20, JSON.stringify(puff.st));
const sweet = pet();   // Timid likes sweet: 12 x 1.5 x 0.5, 20 x 1.5 x 0.5
C.feed(fp, sweet, "cobblecuisine:sweet_malasada", []);
check("cc: a liked malasada", sweet.st.friendship === 109 && fp.said.at(-1).includes("loved the flavor"), `${sweet.st.friendship} ${fp.said.at(-1)}`);
const sugared = pet();
C.feed(fp, sugared, "cobblecuisine:sweet_malasada", ["§6+ Sugar x2", "§8Seasoned 2/3"]);
check("cc: sugar raises a malasada's friendship", sugared.st.friendship === 100 + Math.round(18 * 1), `${sugared.st.friendship}`);
check("cc: Timid's flavours", C.flavours("timid", NATURES).liked === "sweet" && C.flavours("timid", NATURES).disliked === "spicy" && !C.flavours("hardy", NATURES).liked);
const shake = pet();
C.feed(fp, shake, "cobblecuisine:low_green_shake", C.shakeExtrasLore({ atk: 2 }, null));
check("cc: a low shake's 4 HP EVs, and its seasoning's", shake.st.evs.hp === 4 && shake.st.evs.atk === 2 && fp.said.at(-1).includes("+4 HP"), `${JSON.stringify(shake.st.evs)} ${fp.said.at(-1)}`);
const liked = pet();
C.feed(fp, liked, "cobblecuisine:high_green_shake", C.shakeExtrasLore({}, "sweet"));
check("cc: a liked shake's EVs are 1.2 times", liked.st.evs.hp === Math.round(8 * 1.2));
check("cc: a shake on a Pokemon with every EV is refused", !C.feed(fp, pet({ evs: { hp: 252, atk: 252, def: 6, spa: 0, spd: 0, spe: 0 } }), "cobblecuisine:low_green_shake", []));
check("cc: the shake lore reads back", JSON.stringify(C.shakeFromLore(C.shakeExtrasLore({ spe: 3, hp: 2 }, "bitter"))) === JSON.stringify({ extras: { spe: 3, hp: 2 }, flavour: "bitter" }));
const jewel = pet();
check("cc: Deluxe Jewel raises the Dynamax Level 2 or 3", C.feed(fp, jewel, "cobblecuisine:deluxe_jewel_shake", [], () => 0.9) && jewel.st.dmax === 3);
check("cc: not past 10", !C.feed(fp, pet({ dmax: 10 }), "cobblecuisine:deluxe_jewel_shake", []));
const earthy = pet({ evs: { hp: 4, atk: 0, def: 8, spa: 0, spd: 0, spe: 0 } });
check("cc: Deluxe Earthy clears the EVs", C.feed(fp, earthy, "cobblecuisine:deluxe_earthy_shake", []) && earthy.st.evs.def === 0 && /HP, Defense/.test(fp.said.at(-1)), fp.said.at(-1));
const coral = pet();
check("cc: Deluxe Coral gives 2 levels", C.feed(fp, coral, "cobblecuisine:deluxe_coral_shake", [], () => 0) && coral.st.level === 52);
check("cc: Deluxe Verdant heals and restores PP", C.feed(fp, pet({ pp: true }), "cobblecuisine:deluxe_verdant_shake", []) && /HP and PP/.test(fp.said.at(-1)));
check("cc: and fails on a healthy Pokemon with full PP", !C.feed(fp, pet({ hp: 20 }), "cobblecuisine:deluxe_verdant_shake", []));
check("cc: Deluxe BB raises max PP", C.feed(fp, pet({ ppUp: 4 }), "cobblecuisine:deluxe_bb_shake", []) && /on 4 moves/.test(fp.said.at(-1)));
check("cc: Deluxe Violet teaches egg moves", C.feed(fp, pet({ egg: 5 }), "cobblecuisine:deluxe_violet_shake", [], () => 0) && /2 egg moves/.test(fp.said.at(-1)));
check("cc: a fainted Pokemon takes no level shake", !C.feed(fp, pet({ fainted: true }), "cobblecuisine:deluxe_coral_shake", []));
check("cc: base EVs by power", C.baseEv(1, 0) === 4 && C.baseEv(3, 0) === 8 && C.baseEv(3, 2) === 12);
check("cc: main.js feeds through ccFeeding", read(`${BP}/scripts/main.js`).includes("cc.feed(player, ccFeeding(target, player)"));

// the Mixer: its recipes, three berries of a colour blending the shake of their ranks, seasonings' extra EVs and flavour
const { CC_TAGS } = await mod("cobblecuisine_data.js");
const { MIXER_RECIPES } = await mod("pot.js");
check("cc: 36 Mixer recipes", MIXER_RECIPES.length === 36, `${MIXER_RECIPES.length}`);
const red = (rank) => CC_TAGS[`cobblecuisine:red_group${rank}`].find((id) => CC_TAGS["cobblecuisine:red_berry"].includes(id));
const milk = "minecraft:milk_bucket", bottle = "minecraft:glass_bottle";
const shakeRecipe = M.mixerRecipe([red(1), red(1), red(1), milk, bottle]);
check("cc: three red berries, milk and a bottle are a red shake", shakeRecipe?.out === "cobblecuisine:medium_red_shake", shakeRecipe?.id);
check("cc: ranks 1+1+1 blend a low shake", C.blendShake([red(1), red(1), red(1), milk, bottle]) === "cobblecuisine:low_red_shake");
check("cc: 2+2+2 a medium one, 3+3+3 a high one", C.blendShake([red(2), red(2), red(2)]) === "cobblecuisine:medium_red_shake" && C.blendShake([red(3), red(3), red(3)]) === "cobblecuisine:high_red_shake");
check("cc: an extra ingredient matches nothing", M.mixerRecipe([red(1), red(1), red(1), milk, bottle, "minecraft:dirt"]) === null);
const pink = CC_TAGS["cobblecuisine:pink_berry"][0];
const made = M.mixerResult(shakeRecipe, [red(3), red(3), red(3), milk, bottle], [pink, "cobblemon:protein"]);
check("cc: the shake takes its seasonings' EVs", made[0] === "cobblecuisine:high_red_shake" && made[2]?.shake?.extras?.atk === 2 && made[2].shake.extras.spe >= 1, JSON.stringify(made));
check("cc: and their flavour", typeof made[2]?.shake?.flavour === "string", JSON.stringify(made[2]));
const shakeStack = M.slotStack(made), shakeBack = M.stackSlot(shakeStack);
check("cc: a shake's lore reads back", JSON.stringify(shakeBack[2]) === JSON.stringify(made[2]), `${shakeStack.getLore().join(" / ")} -> ${JSON.stringify(shakeBack[2])}`);
check("cc: a shake seasoning is used up", M.consumesSeasoning(shakeRecipe, "cobblemon:protein") && M.consumesSeasoning(shakeRecipe, pink));
const deluxe = MIXER_RECIPES.find((r) => r.id === "cobblecuisine_mixer_deluxe_coral_red_pink");
const deluxeIds = deluxe.ing.map((i) => i[0]);
check("cc: a deluxe shake recipe matches its own ingredients", M.mixerRecipe([...deluxeIds].reverse())?.out === "cobblecuisine:deluxe_coral_shake");
const coffee2 = MIXER_RECIPES.find((r) => r.out === "cobblecuisine:coffee");
const coffeeMade = M.mixerResult(coffee2, coffee2.ing.map((i) => i[0]), ["cobblemon:adamant_mint"]);
check("cc: a Mixer drink takes meal seasonings", coffeeMade[2]?.meal?.seasonings?.[0]?.type === "nature", JSON.stringify(coffeeMade));
check("cc: Aprijuice in the Mixer", M.mixerRecipe(["cobblemon:red_apricorn", "cobblemon:pep_up_flower", "cobblemon:energy_root"])?.out === "cobblemon:aprijuice_red");
// the treat picker lists the party and feeds only the one picked: partySelect(player, id, title, keep, apply). Passing the
// feeding as the fourth argument made it the filter, which fed every party member as the list was drawn (in game a
// shake meant for the last slot went to the first)
{   // last: it replaces the deps main.js gave the module
    let call = null, fed = 0;
    C.init({ partySelect: (...args) => { call = args; }, feeding: () => { fed++; return null; } });
    C.pickAndFeed(player(), "cobblecuisine:red_bean");
    check("cc: the treat picker gets a filter and a separate feed", call?.length === 5 && typeof call[3] === "function" && typeof call[4] === "function", `${call?.length}`);
    check("cc: its filter keeps everyone and feeds no one", call && call[3]({ rec: {} }) === true && fed === 0);
    call?.[4]({}, null);
    check("cc: picking one feeds that one", fed === 1);
}
