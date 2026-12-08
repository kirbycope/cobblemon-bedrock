// scripts/cobbreeding.js (Cobbreeding): which pairs make which egg, what the egg inherits, the pasture's laying, the
// egg's timer and hatch, the Mirror Herb, the settings, and main.js's hooks, toggles, commands and licence
import { M, D, check, mod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";
import { ItemStack, BlockPermutation, world, clock } from "../stub_server.mjs";

const C = await mod("cobbreeding.js");
const B = await mod("cobbreeding_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...C.SETTINGS, ...over });
const id = (name) => Object.keys(D.POKEMON).find((t) => D.POKEMON[t].name === name);
// a scripted Math.random: each call takes the next value
const rolls = (...values) => { let n = 0; return () => values[n++ % values.length]; };
// a Pokemon as main.js's cbParent gives it
const P = (name, over = {}) => ({ t: id(name), look: null, aspects: [over.gender ?? "male"], gender: "male", neutered: false, held: "", nature: "hardy",
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, ability: D.POKEMON[id(name)].abilities?.[0], ball: "cobblemon:poke_ball",
    shiny: false, ot: "Ash", alpha: false, bias: undefined, known: [], ...over });
const F = (name, over = {}) => P(name, { gender: "female", aspects: ["female"], ...over });
const babyOf = (eggs) => eggs.map((e) => `${D.POKEMON[e.baby.t]?.name}|${e.baby.form}`).sort().join(",");

// --- the data -------------------------------------------------------------------------------------------------------------
check("every species has its egg groups and cycles", Object.keys(D.POKEMON).every((t) => B.BREEDING[t]?.g?.length && B.BREEDING[t].c > 0),
    Object.keys(D.POKEMON).filter((t) => !B.BREEDING[t]?.g?.length).slice(0, 5).join());
check("an evolution names its line's root: Raichu's is Pichu, Charizard's Charmander", B.BREEDING[id("Raichu")].r === id("Pichu") && B.BREEDING[id("Charizard")].r === id("Charmander") && !B.BREEDING[id("Pichu")].r);
check("Meowth's forms in Cobblemon's order, the standard first", JSON.stringify(B.BREEDING[id("Meowth")].f.map((f) => f[0])) === '["Normal","Alola","Galar","Gmax"]');
check("the inherited features' aspects (cloaks, stripes, colours, regional flags)", ["sandy-cloak", "bluestriped", "color-red", "alolan", "aqua-breed", "wooper_heart"].every((a) => B.INHERITED_ASPECTS.includes(a)));

// --- which eggs --------------------------------------------------------------------------------------------------------
{
    check("a female and a male of a shared group lay the root of the mother's line", babyOf(C.possibleEggs([F("Raichu"), P("Pikachu")])) === "Pichu|0");
    check("two males lay nothing, nor two of no shared group", !C.possibleEggs([P("Pikachu"), P("Raichu")]).length && !C.possibleEggs([F("Pikachu"), P("Magikarp")]).length);
    check("a Ditto with anything breedable lays that one's baby, the other as the father", (() => {
        const eggs = C.possibleEggs([P("Ditto", { gender: "genderless", aspects: [] }), P("Charizard")]);
        return babyOf(eggs) === "Charmander|0" && D.POKEMON[eggs[0].couples[0][0].t].name === "Charizard" && D.POKEMON[eggs[0].couples[0][1].t].name === "Ditto";
    })());
    check("two Ditto lay nothing unless dittoAndDittoRandomEgg is on", !C.possibleEggs([P("Ditto"), P("Ditto")]).length
        && C.possibleEggs([P("Ditto"), P("Ditto")], S({ dittoAndDittoRandomEgg: true }))[0].baby.t === "random");
    // Manaphy and Phione are not in the port yet; the rule is there for when they are
    if (id("Manaphy") && id("Phione")) check("a Ditto and Manaphy lay Phione", babyOf(C.possibleEggs([P("Ditto"), P("Manaphy", { gender: "genderless" })])) === "Phione|0");
    check("a neutered Pokemon breeds with nobody", !C.possibleEggs([F("Raichu", { neutered: true }), P("Pikachu")]).length);
    check("the Undiscovered group breeds with nobody, not even a Ditto", !C.possibleEggs([P("Ditto"), P("Pichu")]).length);
    const nido = babyOf(C.possibleEggs([F("Nidoran♀"), P("Nidoking")]));
    check("Nidoran F's egg is Nidoran M's too (Nidoqueen herself is Undiscovered)", nido === "Nidoran♀|0,Nidoran♂|0", nido);
    check("a regional mother lays her form: Galarian Meowth a Galarian Meowth", babyOf(C.possibleEggs([F("Meowth", { aspects: ["galarian", "female"] }), P("Meowth")])) === "Meowth|2");
    check("Perrserker lays Galarian Meowth, Sirfetch'd Galarian Farfetch'd", C.getBaby(id("Perrserker")).form === 2 && C.getBaby(id("Perrserker")).t === id("Meowth")
        && C.getBaby(id("Sirfetch'd")).t === id("Farfetch'd") && C.getBaby(id("Sirfetch'd")).form === 1);
}

// --- what the egg carries ------------------------------------------------------------------------------------------------
{
    // IVs no scripted roll below can make (floor(roll x 32) gives 3, 6, 9, 12, 16, 19, 22, 25, 28 and 31)
    const dad = P("Pikachu", { ivs: { hp: 1, atk: 2, def: 4, spa: 5, spd: 7, spe: 8 } }), mum = F("Raichu", { ivs: { hp: 11, atk: 13, def: 14, spa: 15, spd: 17, spe: 18 } });
    const knot = P("Pikachu", { held: "destiny_knot", ivs: dad.ivs });
    const from = (out) => C.STATS.filter((k) => [dad.ivs[k], mum.ivs[k]].includes(out[k])).length;
    check("three IVs come from the parents, five with a Destiny Knot", from(C.calcStats([dad, mum], rolls(0.99, 0.1, 0.3, 0.5, 0.7, 0.9, 0.2, 0.4, 0.6))) === 3
        && from(C.calcStats([knot, mum], rolls(0.99, 0.1, 0.3, 0.5, 0.7, 0.9, 0.2, 0.4, 0.6, 0.8))) === 5);
    const power = C.calcStats([P("Pikachu", { held: "power_anklet", ivs: { ...dad.ivs, spe: 30 } }), mum], rolls(0.99));
    check("a Power Anklet passes its holder's Speed first", power.spe === 30);
    check("an Everstone holder passes its nature", C.calcNature([P("Pikachu", { held: "everstone", nature: "timid" }), mum], () => "hardy") === "timid"
        && C.calcNature([dad, mum], () => "quiet") === "quiet");
    check("egg moves: what either parent knows that the baby learns as an egg move", JSON.stringify(C.calcEggMoves([P("Pikachu", { known: ["wish", "tackle"] }), F("Raichu", { known: ["charge"] })], { t: id("Pichu") }, ["wish", "charge", "fakeout"])) === '["wish","charge"]');
    check("Volt Tackle for a Pichu when a parent holds a Light Ball", C.calcEggMoves([P("Pikachu", { held: "light_ball" }), mum], { t: id("Pichu") }, []).includes("volttackle"));
    const abilities = () => ({ n: ["static"], h: ["lightningrod"] });
    check("the mother's normal ability is kept at a roll under 8", C.calcAbility([dad, F("Raichu", { ability: "static" })], { t: id("Pichu") }, abilities, S(), rolls(0.79)) === "static"
        && C.calcAbility([dad, F("Raichu", { ability: "static" })], { t: id("Pichu") }, abilities, S(), rolls(0.8, 0)) === "lightningrod");
    check("a hidden one is kept at a roll under 6", C.calcAbility([dad, F("Raichu", { ability: "lightningrod" })], { t: id("Pichu") }, abilities, S(), rolls(0.59)) === "lightningrod"
        && C.calcAbility([dad, F("Raichu", { ability: "lightningrod" })], { t: id("Pichu") }, abilities, S(), rolls(0.6, 0)) === "static");
    check("with hiddenAbilitiesEnabled off a lost ability never becomes the hidden one", C.calcAbility([dad, F("Raichu", { ability: "static" })], { t: id("Pichu") }, () => ({ n: ["static", "plus"], h: ["lightningrod"] }), S({ hiddenAbilitiesEnabled: false }), rolls(0.9, 0.99)) === "plus");
    check("the ball is the mother's, the father's beside a Ditto, and a Master Ball a Poke Ball",
        C.calcBall([P("Pikachu", { ball: "cobblemon:great_ball" }), F("Raichu", { ball: "cobblemon:ultra_ball" })]) === "cobblemon:ultra_ball"
        && C.calcBall([P("Pikachu", { ball: "cobblemon:great_ball" }), P("Ditto", { ball: "cobblemon:ultra_ball" })]) === "cobblemon:great_ball"
        && C.calcBall([dad, F("Raichu", { ball: "cobblemon:master_ball" })]) === "cobblemon:poke_ball");
    // 8192 / 4 = 2048 with the Masuda method: a roll of 0 out of 2048 is shiny, 1 is not
    check("the Masuda method: 1 in 2048 when the trainers differ, 1 in 8192 when not",
        C.calcShiny([P("Pikachu", { ot: "Misty" }), mum], 8192, S(), rolls(0.4 / 2048)) === true && C.calcShiny([P("Pikachu", { ot: "Misty" }), mum], 8192, S(), rolls(1.5 / 2048)) === false
        && C.calcShiny([dad, mum], 8192, S(), rolls(1.5 / 8192)) === false);
    check("a shiny method of 0 never gives a shiny", C.calcShiny([dad, mum], 8192, S({ always: 0 }), rolls(0)) === false);
    check("the mother's inherited feature and region bias go to the egg", JSON.stringify(C.calcFeatures([dad, F("Burmy", { look: "sandy-cloak", bias: "galar" })])) === '{"look":"sandy-cloak","region_bias":"galar"}'
        && !C.calcFeatures([dad, F("Meowth", { look: "gmax" })]).look);
}

// --- the hatch's timer ----------------------------------------------------------------------------------------------------
check("an egg takes eggCycles x 600 ticks: Pichu's 10 cycles are 6000", C.eggTimer(id("Pichu")) === B.BREEDING[id("Pichu")].c * 600);
check("a second takes 20 ticks off, 40 with an incubating ability", C.tickEgg(600, false).timer === 580 && C.tickEgg(600, true).timer === 560 && C.tickEgg(undefined, false).timer === 580);
check("it hatches the second after the timer reached 0", !C.tickEgg(20, false).hatch && C.tickEgg(0, false).hatch && C.tickEgg(-20, true).hatch);
check("the time reads minutes:seconds, the seconds alone under a minute", C.ticksToTime(6000) === "5:00" && C.ticksToTime(1300) === "1:05" && C.ticksToTime(100) === "05");
check("the alpha roll: floor(random x 100) <= 5", C.rollAlpha({}, S(), () => 0.059) === true && C.rollAlpha({}, S(), () => 0.06) === false && C.rollAlpha({ alpha: true }, S(), () => 0.9) === true);
// any of the four slots may take one, a default move's included (PokemonProperties.apply's replaceableIndices)
check("egg moves go into random slots, each once, and may take a default move's place", (() => {
    const outs = [0.05, 0.3, 0.6, 0.95].map((r) => C.applyEggMoves(["thundershock", "growl"], ["wish", "wish", "charge"], rolls(r, 1 - r, r / 2)));
    return outs.every((out) => out.length <= 4 && out.includes("wish") && out.includes("charge") && out.filter((m) => m === "wish").length === 1)
        && outs.some((out) => out.length < 4);
})());
check("five egg moves for four slots fill all four", C.applyEggMoves(["a"], ["b", "c", "d", "e", "f"], rolls(0.2, 0.7)).length === 4);

// --- the pasture ----------------------------------------------------------------------------------------------------------
{
    const data = C.newPasture(0, S(), rolls(0));
    check("a new pasture's first egg takes 8000 to 14000 ticks, and it holds 5", data.r === 8000 && data.e.length === 5);
    const egg = (n) => () => ({ p: { n }, m: 1 });
    check("before the time comes nothing is laid", C.tickPasture(data, 7999, true, [{}], egg(1), S(), rolls(0)) === 0 && !C.hasEggs(data));
    check("at the time one egg is laid, and the count restarts", C.tickPasture(data, 8000, true, [{}], egg(1), S(), rolls(0)) === 1 && data.e[0]?.p.n === 1 && data.t === 8000);
    check("a long wait lays several at once, until the pasture is full", C.tickPasture(data, 8000 + 100000, true, [{}], egg(2), S(), rolls(0)) === 4 && data.e.every(Boolean));
    check("a full pasture lays nothing more", C.tickPasture(data, 900000, true, [{}], egg(3), S(), rolls(0)) === 0);
    check("an egg is taken from the first full slot and laid in the first empty one", C.takeEgg(data).p.n === 1 && data.e[0] === null);
    C.tickPasture(data, 900000 + 8000, true, [{}], egg(4), S(), rolls(0));
    check("(the freed first slot)", data.e[0]?.p.n === 4);
    check("switched off, or with no pair, the count stops (-1)", (C.tickPasture(data, 1, false, [{}], egg(5)), data.t === -1));
}

// --- the Mirror Herb --------------------------------------------------------------------------------------------------------
{
    const herb = P("Pikachu", { held: "mirror_herb" }), other = F("Raichu", { known: ["wish", "tackle"] });
    check("a Mirror Herb holder learns its baby's egg moves the others know", JSON.stringify(C.mirrorHerbMoves(herb, [herb, other], () => ["wish", "charge"])) === '["wish"]');
}

// --- the settings --------------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    check("a setting is changed and saved", C.configure("pastureInventorySize 3", {}, save).includes("now 3") && saved.pastureInventorySize === 3 && C.timing().slots === 3);
    check("reset puts it back", C.configure("reset", { ...saved }, save).includes("back to its default") && C.timing().slots === 5);
    check("the config's clamps: at least 20 ticks, max at least min", C.timing(S({ minBreedingTimeInTicks: 5, maxBreedingTimeInTicks: 1 })).min === 20 && C.timing(S({ minBreedingTimeInTicks: 5, maxBreedingTimeInTicks: 1 })).max === 20);
    check("the activation limit: -1 is none", C.canActivate(99) && !C.canActivate(2, S({ maxNumberOfActivatedPasturePerPlayer: 2 })) && C.canActivate(1, S({ maxNumberOfActivatedPasturePerPlayer: 2 })));
}

// --- main.js, end to end --------------------------------------------------------------------------------------------------------
{
    const log = [];
    const p = { id: "cb-player", name: "Tester", isValid: true, location: { x: 0, y: 64, z: 0 }, sendMessage: (t) => log.push(String(t)), playSound() { },
        props: {}, getDynamicProperty(k) { return this.props[k]; }, setDynamicProperty(k, v) { this.props[k] = v; } };
    // a couple of party Pokemon as cbParent reads them
    const slot = (pid, name, k = {}) => ({ pid, rec: { t: id(name), v: 0, lv: 30, k, mv: JSON.stringify(["thunderbolt", "wish"]) }, out: null });
    M.partyOf(p.id).push(slot("cb-a", "Pikachu", { "cobblemon:gender": "male", "cobblemon:held": "cobblemon:everstone", "cobblemon:nature": "timid" }),
        slot("cb-b", "Raichu", { "cobblemon:gender": "female", "cobblemon:caught_ball": "cobblemon:great_ball" }));
    const [a, b] = M.summaryParty(p).map(M.cbParent);
    check("cbParent reads the gender, item, nature, ball and every move it knows", a.gender === "male" && a.held === "everstone" && a.nature === "timid" && b.ball === "cobblemon:great_ball" && a.known.includes("wish"));
    const eggs = C.possibleEggs([a, b]);
    const egg = M.cbMakeEgg(eggs);
    check("the egg: a Pichu with the Everstone's nature, the mother's ball and a timer of its cycles", egg.p.species === "pichu" && egg.p.nature === "timid"
        && egg.p.pokeball === "cobblemon:great_ball" && egg.m === C.eggTimer(id("Pichu")), JSON.stringify(egg));
    const item = M.cbEggItem(egg);
    check("as an item: the egg with its Pokemon and timer on it, the species and time in its lore", item.typeId === C.EGG && JSON.parse(item.getDynamicProperty(C.EGG_DATA)).species === "pichu"
        && item.lore.join("|") === `§r§fPichu|§r§f${C.ticksToTime(egg.m)}`, JSON.stringify(item.lore));
    p.props = {};
    const before = M.partyOf(p.id).length;
    const rec = M.cbHatch(p, { ...egg.p, moves: ["wish"], shiny: false });
    const hatched = M.partyOf(p.id).at(-1)?.rec;
    check("it hatches into the party at level 1 with friendship 120 and its egg move", rec && M.partyOf(p.id).length === before + 1 && hatched.t === id("Pichu") && hatched.lv === 1
        && hatched.k["cobblemon:friendship"] === 120 && JSON.parse(hatched.mv).includes("wish") && hatched.k["cobblemon:nature"] === "timid", JSON.stringify(hatched));
    check("an egg of an unknown species is deleted with the mod's words", M.cbHatch(p, { species: "notamon" }) === null && log.at(-1) === C.TEXT.unresolved);
    const wooloo = M.cbHatch(p, { species: "wooloo", shiny: false });
    check("a Wooloo hatches already shorn", wooloo?.k["cobblemon:sheared"] === true);

    // the pasture's 40-tick pass, twice: the first starts the breeding timer and keeps it, the second lays (4 Dec 2026, in game:
    // a new pasture's data was saved only when its first pass changed it, which it never does, so it restarted every pass)
    const pastureBlock = { typeId: "cobblemon:pasture", location: { x: 3, y: 64, z: 3 }, dimension: { playSound() { } },
        permutation: BlockPermutation.resolve("cobblemon:pasture", { "cobblemon:part": "bottom", "cobbreeding:breeding": true, "cobbreeding:has_egg": false }),
        setPermutation(perm) { this.permutation = perm; } };
    const getDimension = world.getDimension;
    world.getDimension = () => ({ getBlock: () => pastureBlock });
    const key = "minecraft:overworld|3,64,3", parents = M.summaryParty(p).slice(0, 2);
    const fast = {}; C.configure("minBreedingTimeInTicks 100", fast, () => { }); C.configure("maxBreedingTimeInTicks 100", fast, () => { });
    M.cbTickPasture(key, parents, 1000, false);
    const started = M.cbData(key);
    check("a pasture's first breeding pass saves its timer", started?.t === 1000 && started?.r === 100 && M.cbIndex().includes(key), JSON.stringify(started));
    M.cbTickPasture(key, parents, 1040, false);
    check("and it is not restarted by the next", M.cbData(key)?.t === 1000);
    M.cbTickPasture(key, parents, 1120, false);
    check("an egg is laid once the time is up, and the block shows it", C.hasEggs(M.cbData(key)) && pastureBlock.permutation.getState("cobbreeding:has_egg") === true, JSON.stringify(M.cbData(key)));
    C.configure("reset", {}, () => { });
    M.cbSave(key, null); world.getDimension = getDimension;
    // 4 Dec 2026, in game: getAbsoluteTime stands still with the daylight cycle off, so the pastures count their own time
    clock.ticks = 5000; world.setDynamicProperty("cobbreeding:game_time", undefined);
    const t0 = M.cbGameTime(40), t1 = M.cbGameTime(40);
    check("it starts from the world's absolute time", t0 === 5040);
    check("the pastures' game time advances and is saved whatever the time of day does", t1 === t0 + 40 && world.getDynamicProperty("cobbreeding:game_time") === t1);
    check("and the pasture pass runs on it", read("development_behavior_packs/cobblemon/scripts/main.js").includes("const now = cbGameTime(cobbreeding.PASTURE_TICKS)"));

    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("the pasture's bottom gives an egg before the screen opens", /if \(cbCollectEgg\(block, player\)\) return;[^\n]*\n\s*openPasture\(block, player\);/.test(main));
    check("breaking a pasture clears its breeding", main.includes("cbPastureBroken(keyOf(block.dimension, bottom.location));"));
    check("the pasture screen's breeding toggle is button 66, the Summary's neuter toggle 87 + SWAP_ROWS", main.includes("if (pick === 66) { cbToggleBreeding(block, player);")
        && main.includes("if (pick === 87 + SWAP_ROWS) {") && main.includes("cobbreeding.TEXT.notOt"));
    check("the commands and the settings event", ['add("givepokemonegg"', 'add("hatchpokemonegg"', 'add("cobbreeding"', '"cobblemon:cobbreeding_config"'].every((x) => main.includes(x)));
    const form = JSON.parse(read("development_resource_packs/cobblemon/ui/server_form.json"));
    const pasture = JSON.stringify(form.cobblemon_pasture), summary = JSON.stringify(form);
    check("the screens carry the two buttons", pasture.includes('"collection_index":66') && summary.includes('"button_107"'));
    const block = JSON.parse(read("development_behavior_packs/cobblemon/blocks/pasture.json"))["minecraft:block"];
    check("the pasture has the egg and breeding states, and an egg model on the bottom", block.description.states["cobbreeding:has_egg"] && block.description.states["cobbreeding:breeding"]
        && block.permutations.some((x) => x.condition.includes("q.block_state('cobbreeding:has_egg')") && !x.condition.includes("!q.block_state('cobbreeding:has_egg')")));
    check("the egg item stacks to 1", JSON.parse(read("development_behavior_packs/cobblemon/items/cobbreeding/pokemon_egg.json"))["minecraft:item"].components["minecraft:max_stack_size"] === 1);
    check("the toggle textures are in the resource pack", ["pc/breed_y", "pc/breed_n", "summary/neuter_y", "summary/neuter_n"].every((n) => existsSync(new URL(`development_resource_packs/cobblemon/textures/ui/cobblemon/${n}.png`, root))));
    check("the mod's licence ships with the pack, whole", existsSync(new URL("development_behavior_packs/cobblemon/COBBREEDING_LICENSE.txt", root))
        && read("development_behavior_packs/cobblemon/COBBREEDING_LICENSE.txt").includes("may NOT be used for the purpose of training"));
}
