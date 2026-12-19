// Pasture Breeding, an add-on in its own packs (development_*_packs/pasture_breeding): breeding.js's rules as
// docs/pasture_breeding.md writes them down (who can breed, what the egg holds, the hatch), the pasture and egg ticks
// through a stand-in Cobblemon, the words an egg hatches with read by Cobblemon's own property parser, and the packs'
// generated files (breeding_data.js, the eggs, the nest, the switch)
import { M, check, mod, addonMod, startAddon, textOf } from "../harness.mjs";
import { existsSync, readFileSync } from "node:fs";
import { ItemStack, clock, world } from "@minecraft/server";

const EX = !!process.env.COBBLEMON_EX;
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const started = await startAddon("pasture_breeding");
const B = await own("pasture_breeding", "breeding.js");
const { BREEDING } = await own("pasture_breeding", "breeding_data.js");
const XM = await own("pasture_breeding", "main.js");
const api = started ?? XM.api;
const root = new URL("../../../", import.meta.url);
const always = (x) => () => x;
const seq = (...xs) => { let n = 0; return () => xs[Math.min(n++, xs.length - 1)]; };

// --- who can breed ---------------------------------------------------------------------------------------------------
const info = (eggGroups, extra = {}) => ({ eggGroups, abilities: ["a0", "a1"], hidden: ["h0"], ...extra });
const mon = (species, gender, eggGroups, extra = {}) => ({ species, gender, info: info(eggGroups), ...extra });
const venusaurF = mon("cobblemon:p0003_venusaur", "female", ["monster", "grass"]);
const charizardM = mon("cobblemon:p0006_charizard", "male", ["monster", "dragon"]);
const ditto = mon("cobblemon:p0132_ditto", null, ["ditto"]);
const magnemite = mon("cobblemon:p0081_magnemite", null, ["mineral"]);
const mewtwo = mon("cobblemon:p0150_mewtwo", null, ["undiscovered"]);
let pair = B.pairUp(charizardM, venusaurF);
check("a male and a female sharing an egg group breed, the female the mother", pair?.[0] === venusaurF && pair?.[1] === charizardM);
check("two of one gender do not", !B.pairUp(venusaurF, { ...charizardM, gender: "female" }));
check("nor a pair with no egg group in common", !B.pairUp(venusaurF, mon("cobblemon:p0025_pikachu", "male", ["field", "fairy"])));
pair = B.pairUp(ditto, magnemite);
check("Ditto breeds with a genderless Pokemon, which counts as the mother", pair?.[0] === magnemite && pair?.[1] === ditto);
check("but not with another Ditto", !B.pairUp(ditto, { ...ditto }));
check("and nothing in the Undiscovered group breeds, Ditto or not", !B.pairUp(ditto, mewtwo) && !B.pairUp(mewtwo, venusaurF));
check("two genderless Pokemon without a Ditto do not breed", !B.pairUp(magnemite, { ...magnemite }));
check("among several Pokemon a compatible pair is chosen", B.choosePair([magnemite, charizardM, mewtwo, venusaurF], always(0))?.[0] === venusaurF);
check("and none when no two are compatible", B.choosePair([magnemite, mewtwo, charizardM], Math.random) === null);

// --- what the egg holds ---------------------------------------------------------------------------------------------
check("the baby is the lowest stage of the mother's line (Venusaur's is Bulbasaur)", B.babySpecies(venusaurF) === "cobblemon:p0001_bulbasaur");
const nidorina = { species: "cobblemon:p0030_nidorina" };
check("a Nidorina mother gives either Nidoran", B.babySpecies(nidorina, always(0)) === "cobblemon:p0029_nidoranf" && B.babySpecies(nidorina, always(0.9)) === "cobblemon:p0032_nidoranm");
check("Volbeat gives Volbeat or Illumise", B.babySpecies({ species: "cobblemon:p0313_volbeat" }, always(0.9)) === "cobblemon:p0314_illumise");
check("a Pokemon already at its line's start gives its own species", B.babySpecies({ species: "cobblemon:p0004_charmander" }) === "cobblemon:p0004_charmander");
check("breeding_data.js has each species' egg cycles (Dratini's 40, Magikarp's 5)", BREEDING["cobblemon:p0147_dratini"]?.cycles === 40 && BREEDING["cobblemon:p0129_magikarp"]?.cycles === 5,
    JSON.stringify([BREEDING["cobblemon:p0147_dratini"], BREEDING["cobblemon:p0129_magikarp"]]));
check("a regional line keeps its form to the baby (Perrserker's is a Galarian Meowth)",
    BREEDING["cobblemon:p0863_perrserker"]?.baby === "cobblemon:p0052_meowth" && BREEDING["cobblemon:p0863_perrserker"]?.form === "galarian");
check("so the form asked for is the line's, else the mother's, and a Rotom's none",
    B.wantedForm({ species: "cobblemon:p0863_perrserker" }, "cobblemon:p0052_meowth") === "galarian"
    && B.wantedForm({ species: "cobblemon:p0053_persian", form: "alolan" }, "cobblemon:p0052_meowth") === "alolan"
    && B.wantedForm({ species: "cobblemon:p0479_rotom", form: "wash" }, "cobblemon:p0479_rotom") === null);
check("and kept only where the baby species has it", B.formFrom({ species: "x", form: "alolan" }, { forms: ["alolan"] }, "y", {}) === "alolan"
    && B.formFrom({ species: "x", form: "alolan" }, { forms: [] }, "y", {}) === null);

check("an Everstone passes its holder's nature", B.natureFrom({ heldItem: "cobblemon:everstone", nature: "adamant" }, {}, always(0)) === "adamant");
check("and without one the nature is left to Cobblemon's roll", B.natureFrom({ nature: "adamant" }, { nature: "bold" }) === null);
const parentA = { ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } }, parentB = { ivs: { hp: 30, atk: 30, def: 30, spa: 30, spd: 30, spe: 30 } };
const inherited = (ivs) => Object.values(ivs).filter((v) => v >= 30).length;
let ivs = B.ivsFrom(parentA, parentB, always(0.1));
check("three IVs come from the parents, the rest random", inherited(ivs) === 3 && Object.values(ivs).filter((v) => v === 3).length === 3, JSON.stringify(ivs));
ivs = B.ivsFrom({ ...parentA, heldItem: "cobblemon:destiny_knot" }, parentB, always(0.1));
check("five with a Destiny Knot on either parent", inherited(ivs) === 5, JSON.stringify(ivs));
ivs = B.ivsFrom(parentA, { ivs: { ...parentB.ivs, spe: 7 }, heldItem: "cobblemon:power_anklet" }, always(0.1));
check("a Power Anklet passes its holder's Speed", ivs.spe === 7 && inherited(ivs) === 2, JSON.stringify(ivs));

const babyInfo = { abilities: ["overgrow"], hidden: ["chlorophyll"] };
const mother = (ability) => ({ ability, motherInfo: { abilities: ["overgrow"], hidden: ["chlorophyll"] } });
check("the mother's regular ability slot is kept 80 percent of the time", B.abilityFrom(mother("overgrow"), babyInfo, always(0.79)) === "overgrow");
check("and otherwise the baby gets another of its abilities, the Hidden one among them", B.abilityFrom(mother("overgrow"), babyInfo, seq(0.81, 0)) === "chlorophyll");
check("a Hidden Ability is kept 60 percent of the time", B.abilityFrom(mother("chlorophyll"), babyInfo, always(0.59)) === "chlorophyll"
    && B.abilityFrom(mother("chlorophyll"), babyInfo, seq(0.61, 0)) === "overgrow");

const bulbasaur = { abilities: ["overgrow"], hidden: ["chlorophyll"], eggMoves: ["petaldance", "skullbash", "curse"], learnset: [[1, "tackle"], [1, "growl"], [3, "vinewhip"]], types: ["grass", "poison"], maleRatio: 0.875 };
const eggMoves = B.eggMovesFrom(bulbasaur, { moves: ["petaldance"] }, { benchedMoves: ["curse"] });
check("an egg move either parent knows, in its moveset or benched, is passed down", eggMoves.join() === "petaldance,curse", eggMoves.join());
check("after the level 1 moves, the last four kept", B.startingMoves(bulbasaur, ["petaldance", "curse", "skullbash"]).join() === "growl,petaldance,curse,skullbash");
check("a Master Ball or Cherish Ball is not passed down", B.ballFrom({ ball: "cobblemon:master_ball" }) === "cobblemon:poke_ball" && B.ballFrom({ ball: "cobblemon:dusk_ball" }) === "cobblemon:dusk_ball");
check("the shiny chance is 1 in 8192, four times that from trainers of two players",
    B.shinyChance({ originalTrainer: "A" }, { originalTrainer: "A" }) === 1 / 8192 && B.shinyChance({ originalTrainer: "A" }, { originalTrainer: "B" }) === 4 / 8192
    && B.shinyChance({ trainer: "A" }, { originalTrainer: "B" }) === 4 / 8192 && B.shinyChance({ trainer: "A" }, { originalTrainer: "A" }) === 1 / 8192);
check("the gender comes from the baby's ratio, none for a genderless one", B.genderFrom(bulbasaur, always(0.5)) === "male" && B.genderFrom({ maleRatio: -1 }) === null);

// the whole egg, and Cobblemon reading its words as /givepokemon's
const mom = { species: "cobblemon:p0003_venusaur", gender: "female", ability: "overgrow", motherInfo: { abilities: ["overgrow"], hidden: ["chlorophyll"] },
    ivs: parentA.ivs, moves: ["petaldance"], ball: "cobblemon:dusk_ball", originalTrainer: "A", heldItem: "cobblemon:everstone", nature: "modest" };
const egg = B.makeEgg(mom, { ...charizardM, ivs: parentB.ivs, originalTrainer: "A" }, M.apiSpecies({ species: "cobblemon:p0001_bulbasaur" }), "cobblemon:p0001_bulbasaur", always(0.1));
check("an egg is the baby's species, type and cycles", egg.species === "cobblemon:p0001_bulbasaur" && egg.type === "grass" && egg.cycles === 20, JSON.stringify(egg));
const props = M.parseProps(egg.properties.split(" "));
const rec = M.recordFor(M.speciesNamed(props.species), props);
check("Cobblemon reads the egg's words: level 1, the nature, ability and ball", rec.t === "cobblemon:p0001_bulbasaur" && rec.lv === 1 && rec.k["cobblemon:nature"] === "modest"
    && rec.k["cobblemon:ability"] === "overgrow" && rec.k["cobblemon:caught_ball"] === "cobblemon:dusk_ball", JSON.stringify(rec));
check("the IVs and the egg move", JSON.parse(rec.k["cobblemon:ivs"] ?? "{}").hp === 31 && JSON.parse(rec.mv).includes("petaldance"), JSON.stringify([rec.k["cobblemon:ivs"], rec.mv]));
check("and no original trainer of its own, so Cobblemon counts it the hatcher's", !/\bot=/.test(egg.properties) && rec.k["cobblemon:ot"] === undefined);
check("and not shiny, the roll having been made when it was laid", !M.isShiny?.({ isProxy: true, slot: { rec } }) && / shiny=no/.test(egg.properties));

// Mirror Herb: a holder learns its species' egg moves that its pasture mates know, as benched moves
const herb = { heldItem: "cobblemon:mirror_herb", moves: ["tackle"], benchedMoves: [], info: { eggMoves: ["curse", "petaldance"] } };
const lessons = B.mirrorLessons([herb, { moves: ["curse", "ember"] }]);
check("a Mirror Herb holder learns its egg moves the others know, benched", lessons.length === 1 && lessons[0].benched.join() === "curse");
check("and nobody learns without one", B.mirrorLessons([{ ...herb, heldItem: null }, { moves: ["curse"] }]).length === 0);

check("a pasture checks every 12,000 ticks, catching up after time away", B.checksBetween(0, 11999) === 0 && B.checksBetween(0, 36000) === 3);
check("a 20-cycle egg hatches after 12,000 ticks", B.hatchTicks(20) === 12000);

// --- the pasture, through a stand-in Cobblemon ----------------------------------------------------------------------
const pasture = { dimension: "minecraft:overworld", x: 5, y: 64, z: -3 };
const speciesInfo = { "cobblemon:p0003_venusaur": { ...info(["monster", "grass"]), forms: [] }, "cobblemon:p0006_charizard": { ...info(["monster", "dragon"]), forms: [] },
    "cobblemon:p0001_bulbasaur": { ...bulbasaur, species: "cobblemon:p0001_bulbasaur", forms: [] } };
const states = { v: { species: "cobblemon:p0003_venusaur", gender: "female", ability: "a0", ivs: parentA.ivs, moves: [], benchedMoves: [] },
    c: { species: "cobblemon:p0006_charizard", gender: "male", ability: "a0", ivs: parentB.ivs, moves: [], benchedMoves: [] } };
const asked = [];
const fakeApi = { connected: true, request: async (op, args) => {
    asked.push(op);
    if (op === "pasture.list") return [{ pasture, pokemon: ["v", "c"] }];
    if (op === "pokemon.get_many") return args.entities.map((id) => ({ ...states[id] }));
    if (op === "species.get") return speciesInfo[args.species];
    if (op === "pokemon.edit") return {};
    throw new Error(op);
} };
const key = "overworld|5|64|-3";
clock.ticks = 1000;
B.saveState(key, { on: true, eggs: [], last: 1000 });
await B.tickPastures(fakeApi, always(0));
check("a breeding pasture lays nothing before its first check is due", B.loadState(key).eggs.length === 0);
clock.ticks = 1000 + 3 * 12000;
await B.tickPastures(fakeApi, always(0));
let s = B.loadState(key);
check("three checks due lay three eggs when each roll passes", s.eggs.length === 3 && s.eggs.every((e) => e.species === "cobblemon:p0001_bulbasaur"), JSON.stringify(s.eggs.map((e) => e.species)));
check("and the clock moves on by the checks run", s.last === 1000 + 3 * 12000);
clock.ticks += 100 * 12000;
await B.tickPastures(fakeApi, always(0));
check("a pasture holds five eggs at most", B.loadState(key).eggs.length === 5);
clock.ticks += 12000;
B.saveState(key, { ...B.loadState(key), eggs: [] });
await B.tickPastures(fakeApi, always(0.6));
check("a check whose roll fails (half of them) lays nothing", B.loadState(key).eggs.length === 0);
const off = "overworld|9|64|9";
B.saveState(off, { on: false, eggs: [], last: 0 });
check("a pasture with breeding off stores nothing at all", world.getDynamicProperty(`pasture_breeding:p:${off}`) === undefined);

// taking an egg from the nest, and the switch
const given = [];
const player = { id: "p1", name: "Tester", location: { x: 0, y: 64, z: 0 }, messages: [], sendMessage(m) { this.messages.push(m); }, playSound() { },
    dimension: { spawnItem: () => { } }, getComponent: () => ({ container: { addItem: (it) => { given.push(it); return undefined; } } }) };
B.saveState(key, { on: true, eggs: [egg], last: clock.ticks });
check("using the pasture's bottom with an egg in it hands the egg over", B.takeEgg(player, pasture) && given[0]?.typeId === "pasture_breeding:egg_grass" && B.loadState(key).eggs.length === 0);
check("the egg item carries its contents and its time left", JSON.parse(given[0].getDynamicProperty("pasture_breeding:egg")).species === egg.species
    && given[0].getDynamicProperty("pasture_breeding:left") === 12000 && given[0].getLore().length === 1);
check("and an empty nest gives nothing, so the screen opens", !B.takeEgg(player, pasture));
const before = B.breedingButton(pasture);
B.toggleBreeding(player, pasture);
check("the screen's switch says and flips breeding", textOf(before.label) === "Breeding: On" && textOf(B.breedingButton(pasture).label) === "Breeding: Off"
    && B.breedingButton(pasture).icon === "textures/ui/pasture_breeding/breeding_off");

// --- hatching -------------------------------------------------------------------------------------------------------
function holder(items) {
    const slots = [...items];
    return { id: "p2", name: "Hatcher", location: { x: 0, y: 64, z: 0 }, messages: [], sendMessage(m) { this.messages.push(m); }, playSound() { }, dimension: { spawnItem: () => { } },
        slots, getComponent: () => ({ container: { size: slots.length, getItem: (i) => slots[i], setItem: (i, it) => { slots[i] = it; } } }) };
}
const gives = [];
const hatchApi = (party, full = false) => ({ connected: true, request: async (op, args) => {
    if (op === "party.get") return party;
    if (op === "party.give") { if (full) throw new Error("denied"); gives.push(args); return { where: "party" }; }
    if (op === "species.get") return { name: "Bulbasaur" };
    throw new Error(op);
} });
let h = holder([B.eggItem(egg, 150)]);
await B.tickEggs(hatchApi([]), h);
check("an egg in the inventory counts down", h.slots[0]?.getDynamicProperty("pasture_breeding:left") === 50);
await B.tickEggs(hatchApi([]), h);
check("and hatches into the hatcher's party, told as a hatch", h.slots[0] === undefined && gives.length === 1 && gives[0].hatched === true
    && gives[0].properties === egg.properties && h.messages.some((m) => textOf(m).includes("Bulbasaur")), JSON.stringify(gives));
h = holder([B.eggItem(egg, 1000)]);
await B.tickEggs(hatchApi([{ ability: "flamebody", fainted: false }]), h);
check("Flame Body in the party makes it count down twice as fast", h.slots[0].getDynamicProperty("pasture_breeding:left") === 800);
h = holder([B.eggItem(egg, 50)]);
await B.tickEggs(hatchApi([], true), h);
check("an egg ready with no room in the party or PC waits in the inventory", h.slots[0]?.typeId === "pasture_breeding:egg_grass");

// --- the add-on in Cobblemon ----------------------------------------------------------------------------------------
check("the add-on answers the pasture's use and its screen's button", ["pasture.use", "pasture.buttons", "pasture.button"].every((op) => api.answers.has(op)));
check("and hears a pasture broken", api.handlers.has("pasture.broken"));

// --- the packs --------------------------------------------------------------------------------------------------------
const bp = new URL("development_behavior_packs/pasture_breeding/", root), rp = new URL("development_resource_packs/pasture_breeding/", root);
check("each of the eighteen types has its egg, one to a stack", B.TYPES.every((t) => {
    const f = new URL(`items/egg_${t}.json`, bp);
    return existsSync(f) && JSON.parse(readFileSync(f, "utf-8"))["minecraft:item"].components["minecraft:max_stack_size"] === 1;
}));
const atlas = JSON.parse(readFileSync(new URL("textures/item_texture.json", rp), "utf-8")).texture_data;
check("with its icon", B.TYPES.every((t) => existsSync(new URL(`${atlas[`pasture_breeding_egg_${t}`].textures}.png`, rp))));
const nest = JSON.parse(readFileSync(new URL("entities/pasture_breeding_nest.json", bp), "utf-8"))["minecraft:entity"];
check("the nest counts up to five eggs", JSON.stringify(nest.description.properties["pasture_breeding:eggs"].range) === "[0,5]");
check("the switch has its art and the _hover beside it", ["on", "off"].every((w) => ["", "_hover"].every((x) => existsSync(new URL(`textures/ui/pasture_breeding/breeding_${w}${x}.png`, rp)))));
check("the licence notice ships in the behavior pack", existsSync(new URL("PASTURE_BREEDING_LICENSE.txt", bp)));
