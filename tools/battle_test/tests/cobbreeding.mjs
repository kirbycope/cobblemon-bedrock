// Cobbreeding, an add-on in its own packs (development_*_packs/cobbreeding): cobbreeding.js's rules (which pairs make
// which egg, what the egg inherits, the pasture's laying, the egg's timer and hatch, the Mirror Herb, the settings), and
// main.js through Cobblemon's API: the parents read with pokemon.get and pokemon.moves, the hatch through party.give, the
// pasture's use, button and breaking, the Summary's neuter switch, and the add-on's packs
import { M, D, check, mod, mon, addonMod, startAddon } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";
import { world, clock } from "@minecraft/server";

const EX = !!process.env.COBBLEMON_EX;
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const started = EX ? null : await startAddon("cobbreeding");
const C = await own("cobbreeding", "cobbreeding.js");
const B = await own("cobbreeding", "cobbreeding_data.js");
const XM = await own("cobbreeding", "main.js");
const api = started ?? XM.api;
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...C.SETTINGS, ...over });
const id = (name) => Object.keys(D.POKEMON).find((t) => D.POKEMON[t].name === name);
// a scripted Math.random: each call takes the next value
const rolls = (...values) => { let n = 0; return () => values[n++ % values.length]; };
// a Pokemon as main.js's parent() gives it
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

// --- the add-on through Cobblemon -------------------------------------------------------------------------------------------
{
    const log = [], items = [];
    const p = { id: "cb-player", name: "Tester", isValid: true, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld", spawnItem() { } },
        sendMessage: (t) => log.push(String(t)), playSound() { }, getDynamicProperty: () => undefined, setDynamicProperty() { },
        getComponent: (t) => (t === "Inventory" ? { container: { addItem: (i) => { items.push(i); } } } : undefined) };
    const getPlayers = world.getPlayers, getEntity = world.getEntity, getDimension = world.getDimension;
    world.getPlayers = () => [p];
    // two parents out of their balls, as pokemon.get, pokemon.moves and pokemon.data read them
    const dad = mon("Pikachu", { level: 30, gender: "male", held: "everstone", moves: ["thunderbolt", "wish"] }).entity;
    const mum = mon("Raichu", { level: 30, gender: "female", moves: ["thunderbolt"] }).entity;
    dad.setDynamicProperty("cobblemon:nature", "timid");
    dad.setDynamicProperty("cobblemon:held", "cobblemon:everstone");
    mum.setDynamicProperty("cobblemon:caught_ball", "cobblemon:great_ball");
    world.getEntity = (x) => [dad, mum].find((e) => e.id === x);
    const [a, b] = await Promise.all([XM.parent(dad.id), XM.parent(mum.id)]);
    check("a parent as Cobblemon gives it: gender, item, nature, ball and every move it knows", a.gender === "male" && a.held === "everstone" && a.nature === "timid"
        && b.ball === "cobblemon:great_ball" && a.known.includes("wish"), JSON.stringify([a.gender, a.held, a.nature, b.ball, a.known.slice(0, 5)]));
    const eggs = C.possibleEggs([a, b]);
    await XM.prefetch(eggs);
    const props = C.chooseEgg(eggs, XM.io);
    check("the egg: a Pichu with the Everstone's nature and the mother's ball", props?.species === "pichu" && props.nature === "timid" && props.pokeball === "cobblemon:great_ball", JSON.stringify(props));
    check("its egg moves and abilities come from species.get", XM.io.abilities(id("Pichu"), []).n.length > 0 && Array.isArray(XM.io.eggMoves(id("Pichu"), [])) && XM.io.eggMoves(id("Pichu"), []).length > 0);
    const egg = { p: props, m: C.eggTimer(id("Pichu")) }, item = XM.eggItem(egg);
    check("as an item: its Pokemon and timer on it, the species and time in its lore", item.typeId === C.EGG && JSON.parse(item.getDynamicProperty(C.EGG_DATA)).species === "pichu"
        && item.lore.join("|") === `§r§fPichu|§r§f${C.ticksToTime(egg.m)}`, JSON.stringify(item.lore));

    const before = M.partyOf(p.id).length;
    const given = await XM.hatch(p, { ...props, moves: ["wish"], shiny: false, neutered: true });
    const hatched = M.partyOf(p.id).at(-1);
    check("it hatches through party.give into the party at level 1 and friendship 120, with its nature", given?.where === "party" && M.partyOf(p.id).length === before + 1
        && hatched.rec.t === id("Pichu") && hatched.rec.lv === 1 && hatched.rec.k["cobblemon:friendship"] === 120 && hatched.rec.k["cobblemon:nature"] === "timid", JSON.stringify(hatched?.rec));
    check("its IVs and ball are the egg's", JSON.parse(hatched.rec.k["cobblemon:ivs"] ?? "{}").hp === props.ivs.hp && hatched.rec.k["cobblemon:caught_ball"] === "cobblemon:great_ball");
    check("its egg move is laid into its moveset with pokemon.edit", JSON.parse(hatched.rec.mv ?? "[]").includes("wish"), hatched.rec.mv);
    check("and a neutered egg hatches neutered, in the add-on's own data", await api.request("pokemon.data.get", { owner: p.id, pid: hatched.pid, key: C.NEUTERED }) === true);
    check("an egg of an unknown species is deleted with the mod's words", await XM.hatch(p, { species: "notamon" }) === null && log.at(-1) === C.TEXT.unresolved);
    await XM.hatch(p, { species: "wooloo", shiny: false });
    check("a Wooloo hatches already shorn", M.partyOf(p.id).at(-1)?.rec.k["cobblemon:sheared"] === true, JSON.stringify(M.partyOf(p.id).at(-1)?.rec.k));
    check("the hatchpokemonegg words: level 1, friendship 120, the IVs by Cobblemon's names", XM.hatchWords("cobblemon:p0172_pichu", { ivs: { hp: 3, spe: 9 }, nature: "bold" }, null, true).join(" ")
        === "cobblemon:p0172_pichu level=1 friendship=120 alpha nature=bold hp_iv=3 speed_iv=9");

    // the pasture's 40-tick pass, twice: the first starts the breeding timer and keeps it, the second lays (4 Dec 2026, in game:
    // a new pasture's data was saved only when its first pass changed it, which it never does, so it restarted every pass)
    const pasture = { dimension: "minecraft:overworld", x: 3, y: 64, z: 3 }, key = XM.keyOf(pasture), shown = [];
    const block = { typeId: "cobblemon:pasture", dimension: { playSound() { } } };
    world.getDimension = () => ({ getBlock: () => block, getEntities: () => shown.filter((e) => e.isValid),
        spawnEntity: (t, at) => { const e = { typeId: t, location: at, isValid: true, remove() { this.isValid = false; } }; shown.push(e); return e; } });
    check("the pasture screen's button is the breeding switch, off at first", XM.pastureButtons({ pasture }).icon === "textures/ui/cobbreeding/breed_n");
    check("pressing it switches breeding on", XM.toggleBreeding({ player: p.id, pasture, id: "breeding" }) === true && XM.pastureButtons({ pasture }).icon === "textures/ui/cobbreeding/breed_y");
    const fast = {}; C.configure("minBreedingTimeInTicks 100", fast, () => { }); C.configure("maxBreedingTimeInTicks 100", fast, () => { });
    await XM.tickPasture(key, [dad.id, mum.id], 1000, false);
    check("a pasture's first breeding pass saves its timer", XM.data(key)?.t === 1000 && XM.data(key)?.r === 100 && XM.indexed().includes(key), JSON.stringify(XM.data(key)));
    await XM.tickPasture(key, [dad.id, mum.id], 1040, false);
    check("and it is not restarted by the next", XM.data(key)?.t === 1000);
    await XM.tickPasture(key, [dad.id, mum.id], 1120, false);
    check("an egg is laid once the time is up, and the pasture shows it", C.hasEggs(XM.data(key)) && shown.filter((e) => e.isValid && e.typeId === XM.EGG_ENTITY).length === 1, JSON.stringify(XM.data(key)));
    check("a use of the pasture's top opens its screen as ever", XM.useAnswer({ player: p.id, pasture, part: "top" }) === null);
    check("a use of its bottom gives the egg in place of the screen", XM.useAnswer({ player: p.id, pasture, part: "bottom" })?.handled === true && items.at(-1)?.typeId === C.EGG
        && !C.hasEggs(XM.data(key)) && !shown.some((e) => e.isValid));
    check("with no egg left the bottom opens the screen again", XM.useAnswer({ player: p.id, pasture, part: "bottom" }) === null);
    C.configure("reset", {}, () => { });
    XM.pastureBroken({ dimension: pasture.dimension, location: { x: 3, y: 64, z: 3 } });
    check("breaking the pasture clears its breeding and its switch", XM.data(key) === null && !XM.indexed().includes(key) && XM.activated()[key] === undefined);
    // 4 Dec 2026, in game: getAbsoluteTime stands still with the daylight cycle off, so the pastures count their own time
    clock.ticks = 5000; world.setDynamicProperty("cobbreeding:game_time", undefined);
    const t0 = XM.gameTime(40), t1 = XM.gameTime(40);
    check("the pastures' clock starts from the world's absolute time", t0 === 5040);
    check("and advances and is saved whatever the time of day does", t1 === t0 + 40 && world.getDynamicProperty("cobbreeding:game_time") === t1);

    // the neuter switch on the Summary of one's own Pokemon
    const ref = { entity: dad.id };
    check("the Summary shows no switch on another's Pokemon", await XM.summaryButtons({ pokemon: ref, own: false }) === null);
    check("on one's own it shows the neuter switch, off", (await XM.summaryButtons({ pokemon: ref, own: true }))?.icon === "textures/ui/cobbreeding/neuter_n");
    check("pressing it neuters, and again undoes it", await XM.toggleNeuter({ player: p.id, pokemon: ref, id: "neuter" }) === true
        && (await XM.summaryButtons({ pokemon: ref, own: true })).icon === "textures/ui/cobbreeding/neuter_y"
        && await XM.toggleNeuter({ player: p.id, pokemon: ref, id: "neuter" }) === false);
    dad.setDynamicProperty("cobblemon:ot", "Someone Else");
    check("only the original trainer may", await XM.toggleNeuter({ player: p.id, pokemon: ref, id: "neuter" }) === false && log.at(-1) === C.TEXT.notOt);
    check("the egg command words: a species and its form, or random", (await XM.eggFromWords("pikachu form=alolan neutered=true"))?.p.neutered === true
        && (await XM.eggFromWords("random")).p.species === "random" && await XM.eggFromWords("notamon") === null);
    world.getPlayers = getPlayers; world.getEntity = getEntity; world.getDimension = getDimension;
}

// --- Cobblemon's side, and the packs ------------------------------------------------------------------------------------------
{
    check("pasture.list answers the pastures with Pokemon out", Array.isArray(await api.request("pasture.list")));
    const core = read("src/scripts/main.js");
    check("Cobblemon asks the add-ons on a pasture's use, for its button and for the Summary's", ['askFirst("pasture.use"', 'askFirst("pasture.buttons"', 'askFirst("summary.buttons"'].every((x) => core.includes(x)));
    check("and tells them when a pasture is broken", core.includes('apiEmit("pasture.broken"'));
    check("Cobblemon alone has no Cobbreeding left", !/cobbreeding/i.test(core.replace(/\/\/[^\n]*/g, "")));
    const bp = "development_behavior_packs/cobbreeding", rp = "development_resource_packs/cobbreeding";
    check("the egg item stacks to 1", JSON.parse(read(`${bp}/items/pokemon_egg.json`))["minecraft:item"].components["minecraft:max_stack_size"] === 1);
    check("the pasture's egg is an entity that takes no harm and does not fall", (() => {
        const c = JSON.parse(read(`${bp}/entities/pasture_egg.json`))["minecraft:entity"].components;
        return c["minecraft:physics"].has_gravity === false && c["minecraft:damage_sensor"].triggers[0].deals_damage === "no" && "minecraft:persistent" in c;
    })());
    check("drawn by the mod's three egg cubes", JSON.parse(read(`${rp}/models/entity/pasture_egg.geo.json`))["minecraft:geometry"][0].bones[0].cubes.length === 3);
    check("the toggle textures and their hovers are in the add-on's resource pack", ["breed_y", "breed_n", "neuter_y", "neuter_n"].every((n) =>
        existsSync(new URL(`${rp}/textures/ui/cobbreeding/${n}.png`, root)) && existsSync(new URL(`${rp}/textures/ui/cobbreeding/${n}_hover.png`, root))));
    check("the mod's licence ships with the add-on, whole", read(`${bp}/COBBREEDING_LICENSE.txt`).includes("may NOT be used for the purpose of training")
        && !existsSync(new URL("development_behavior_packs/cobblemon/COBBREEDING_LICENSE.txt", root)));
}
