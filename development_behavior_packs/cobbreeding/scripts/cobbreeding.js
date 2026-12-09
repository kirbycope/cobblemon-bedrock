// Cobbreeding: a modified version of Cobbreeding by Ludichat and Fuzuki (https://modrinth.com/mod/cobbreeding,
// https://gitlab.com/ludichat/Cobbreeding at 0dbb654, 2.4.1; licence in COBBREEDING_LICENSE.txt), at its default settings.
//
// - A pasture whose breeding is switched on (its toggle above the pasture screen; off when placed) looks at its Pokemon
//   every 40 ticks (pastureBlockUpdateTicks). Any two that are not neutered, neither in the Undiscovered group, make an
//   egg if one is a Ditto, or if they share an egg group and are a female and a male (getPossibleEggs). The baby is the
//   root of the mother's line (getBaby), in the form whose showdown id holds hers.
// - Once one is possible, an egg is laid after a random 8000 to 14000 ticks, and the pasture holds 5 (the pasture's own
//   inventory): an egg sits on its bottom, and using the bottom takes one (PastureBlockMixin).
// - The egg carries a whole Pokemon (chooseEgg): egg moves from what either parent knows or can relearn, the mother's
//   ability slot (kept 8 times in 10, 6 for a hidden one), three IVs from the parents (five with a Destiny Knot, the
//   first from a Power item), an Everstone holder's nature, the mother's ball, shininess at 1 in 8192 (2048 when the
//   original trainers differ, the Masuda method) and the mother's inherited species features.
// - It hatches in the inventory after eggCycles x 600 ticks, 20 a second, 40 with Magma Armor, Flame Body or Steam
//   Engine in the party (PokemonEgg.inventoryTick), at level 1 with friendship 120, and 1 time in about 16 an alpha.
// - A Pokemon holding a Mirror Herb in a pasture learns, every 600 ticks, the egg moves the others know (applyMirrorHerb).
// - The Summary's neuter button (only the original trainer's) keeps a Pokemon from breeding.
//
// The settings are the mod's config, kept as a world property of the changes: "/scriptevent cobbreeding:config" lists
// what was changed, "<setting>" shows one, "<setting> <value>" sets it, "reset [setting]" puts one or all back.
//
// This module is the mod's rules alone; main.js keeps the pastures, the eggs and the hatching, and asks Cobblemon, in
// another pack, what it needs through the cobblemon-api.
import { makeSettings } from "./settings.js";
import { BREEDING, INHERITED_ASPECTS } from "./cobbreeding_data.js";

export const EGG = "cobbreeding:pokemon_egg";
export const EGG_DATA = "cobbreeding:egg", TIMER = "cobbreeding:timer";   // on the egg item: its Pokemon's properties, and the ticks left
export const NEUTERED = "neutered";                                       // a Pokemon's pokemon.data (NeuterProperty's persistentData "neutered")
export const DEFAULT_TIMER = 600;      // PokemonEgg.DEFAULT_TIMER: ticks an egg cycle
export const PASTURE_TICKS = 40;       // Cobblemon's pastureBlockUpdateTicks
export const VERSION = "2.3.0";        // Cobbreeding.VERSION, which the info command prints
export const INCUBATORS = ["magmaarmor", "flamebody", "steamengine"];

const config = makeSettings("Cobbreeding", "cobbreeding:config", {
    minBreedingTimeInTicks: 8000,
    maxBreedingTimeInTicks: 14000,
    mirrorHerbTimeInTicks: 600,
    eggHatchMultiplier: 1.0,
    masuda: 4, crystal: 1, always: 1,   // shinyMethod
    hiddenAbilitiesEnabled: true,
    dittoAndDittoRandomEgg: false,
    dittoAndDittoAllowLegendary: false,
    dittoAndDittoAllowParadox: false,
    dittoAndDittoAllowUltraBeast: false,
    dittoAndDittoAllowUndiscovered: false,
    maxNumberOfActivatedPasturePerPlayer: -1,
    pastureInventorySize: 5,
    alphaChances: 0.05,
    inheritAlpha: false,
});
export const SETTINGS = config.values;
export const { parse: parseSetting, apply: applySettings, load: loadSettings, configure } = config;
// Config.clamp
export function timing(s = SETTINGS) {
    const min = Math.max(20, s.minBreedingTimeInTicks);
    return { min, max: Math.max(min, s.maxBreedingTimeInTicks), mirror: s.mirrorHerbTimeInTicks > 0 ? s.mirrorHerbTimeInTicks : 600,
             hatch: s.eggHatchMultiplier > 0 ? s.eggHatchMultiplier : 1, slots: Math.max(1, Math.floor(s.pastureInventorySize)) };
}

export const TEXT = {
    hatchFail: "Failed to hatch pokemon egg.",
    notOt: "Only the original trainer can do this.",
    activateFail: "Failed to activate this pasture.",
    tooMany: "Too many pastures are activated for you.",
    noSpecies: "A Pokémon species must be specified.",
    gave: (name) => `Successfully gave an egg to ${name}.`,
    hatched: (name) => `Pokémon egg held by ${name} successfully hatched.`,
    decrypted: (name) => `Pokémon egg held by ${name} successfully decrypted.`,
    info: () => `Cobbreeding (${VERSION}) is installed!`,
    unresolved: "Couldn't resolve pokemon species to hatch, deleting egg.",
};

// Random.nextInt(n): 0 to n - 1; nextInt(a, b): a to b - 1; a list's random()
const nextInt = (rand, a, b) => (b === undefined ? Math.floor(rand() * a) : a + Math.floor(rand() * (b - a)));
const pick = (list, rand) => list[nextInt(rand, list.length)];
const shuffle = (list, rand) => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = nextInt(rand, i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; };
export const keyOfType = (typeId) => String(typeId).slice(String(typeId).indexOf("_") + 1);
const TYPE_BY_KEY = new Map(Object.keys(BREEDING).map((t) => [keyOfType(t), t]));
export const typeOfKey = (key) => TYPE_BY_KEY.get(key);
// the species this world has (species.list, asked again on content.registered): the data names MissingMons' too, which
// breed only with that add-on in. Each call starts again from the data's own table, so species registered later come back
const FULL_BREEDING = { ...BREEDING };
export function keepSpecies(known) {
    for (const [t, entry] of Object.entries(FULL_BREEDING)) {
        if (known.has(t)) { BREEDING[t] = entry; TYPE_BY_KEY.set(keyOfType(t), t); }
        else { delete BREEDING[t]; TYPE_BY_KEY.delete(keyOfType(t)); }
    }
}
export const showdownId = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "");
const isDitto = (p) => groupsOf(p).includes("ditto");

// a species' forms as Cobblemon orders them, the standard one first ([name, aspects, egg groups or null])
export function formsOf(typeId) { return BREEDING[typeId]?.f ?? []; }
// Species.getForm(aspects): the last form whose aspects the Pokemon all has, else the standard one (index 0)
export function formIndex(typeId, aspects) {
    const forms = formsOf(typeId);
    for (let i = forms.length - 1; i > 0; i--) if (forms[i][1].every((a) => aspects.includes(a))) return i;
    return 0;
}
// FormData.eggGroups: the form's own, else the species'
export function groupsOf(p) {
    const form = formsOf(p.t)[formIndex(p.t, p.aspects ?? [])];
    return form?.[2] ?? BREEDING[p.t]?.g ?? [];
}

// getBaby: the root of the line by species, in the form whose showdown id holds the parent form's; the regional
// evolutions with no regional pre-evolution of their own take the root's second form, Perrserker and Basculegion its third
const SECOND_FORM = ["sirfetchd", "cursola", "obstagoon", "runerigus", "clodsire", "overqwil", "sneasler"], THIRD_FORM = ["perrserker", "basculegion"];
export function getBaby(typeId, form = 0) {
    const root = BREEDING[typeId]?.r ?? typeId, forms = formsOf(root), key = keyOfType(typeId);
    if (SECOND_FORM.includes(key)) return { t: root, form: forms.length > 1 ? 1 : 0 };
    if (THIRD_FORM.includes(key)) return { t: root, form: forms.length > 2 ? 2 : 0 };
    const own = showdownId(formsOf(typeId)[form]?.[0] ?? "Normal");
    const i = forms.findIndex((f) => showdownId(f[0]).includes(own));
    return { t: root, form: i < 0 ? 0 : i };
}
// dittoBreed: Manaphy makes Phione; two Ditto make a random egg only with dittoAndDittoRandomEgg
function dittoBreed(other, s) {
    if (keyOfType(other.t) === "manaphy") return { t: typeOfKey("phione"), form: 0 };
    if (isDitto(other)) return s.dittoAndDittoRandomEgg ? { t: "random", form: 0 } : null;
    return getBaby(other.t, formIndex(other.t, other.aspects ?? []));
}

// getPossibleEggs: each baby with the couples that make it, [father, mother] ([the other, Ditto] with a Ditto)
export function possibleEggs(pokemon, s = SETTINGS) {
    const eggs = new Map();
    const add = (baby, couple) => { if (!baby?.t) return; const k = `${baby.t}|${baby.form}`; if (!eggs.has(k)) eggs.set(k, { baby, couples: [] }); eggs.get(k).couples.push(couple); };
    for (let i = 0; i < pokemon.length; i++) {
        const a = pokemon[i], ga = groupsOf(a);
        if (a.neutered) continue;
        for (let j = i + 1; j < pokemon.length; j++) {
            const b = pokemon[j], gb = groupsOf(b);
            if (b.neutered) continue;
            if (ga.includes("undiscovered") || gb.includes("undiscovered")) continue;
            if (ga.includes("ditto")) add(dittoBreed(b, s), [b, a]);
            else if (gb.includes("ditto")) add(dittoBreed(a, s), [a, b]);
            else if (ga.some((g) => gb.includes(g))) {
                if (a.gender === "female" && b.gender === "male") add(getBaby(a.t, formIndex(a.t, a.aspects ?? [])), [b, a]);
                else if (b.gender === "female" && a.gender === "male") add(getBaby(b.t, formIndex(b.t, b.aspects ?? [])), [a, b]);
            }
        }
    }
    // Nidoran and Volbeat and Illumise lay both of their pair's eggs
    const mirror = (x, y) => {
        const kx = `${typeOfKey(x)}|0`, ky = `${typeOfKey(y)}|0`;
        if (eggs.has(kx)) { eggs.set(ky, { baby: { t: typeOfKey(y), form: 0 }, couples: eggs.get(kx).couples }); return true; }
        return false;
    };
    if (!mirror("nidoranf", "nidoranm")) mirror("nidoranm", "nidoranf");
    if (!mirror("illumise", "volbeat")) mirror("volbeat", "illumise");
    return [...eggs.values()];
}

// calcStats: random IVs, then one from a parent's Power item (or a random stat of a random parent), then two more
// (four with a Destiny Knot on either) of random stats from random parents
export const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
const POWER_ITEMS = { power_weight: "hp", power_bracer: "atk", power_belt: "def", power_lens: "spa", power_band: "spd", power_anklet: "spe" };
export function calcStats([father, mother], rand = Math.random) {
    const out = Object.fromEntries(STATS.map((k) => [k, nextInt(rand, 32)]));
    const left = [...STATS];
    const powered = [father, mother].filter((p) => POWER_ITEMS[p.held]);
    let stat, parent;
    if (!powered.length) { stat = pick(left, rand); parent = pick([father, mother], rand); }
    else { parent = pick(powered, rand); stat = POWER_ITEMS[parent.held]; }
    if (parent.ivs?.[stat] !== undefined) out[stat] = parent.ivs[stat];
    left.splice(left.indexOf(stat), 1);
    for (let n = father.held === "destiny_knot" || mother.held === "destiny_knot" ? 4 : 2; n > 0; n--) {
        stat = pick(left, rand); parent = pick([father, mother], rand);
        if (parent.ivs?.[stat] !== undefined) out[stat] = parent.ivs[stat];
        left.splice(left.indexOf(stat), 1);
    }
    return out;
}
// calcNature: an Everstone holder's at random, else a random nature
export function calcNature([father, mother], randomNature, rand = Math.random) {
    const holders = [father, mother].filter((p) => p.held === "everstone");
    return holders.length ? pick(holders, rand).nature : randomNature();
}
// calcEggMoves: each parent's moves and the moves it can relearn that are the baby's egg moves, the first parent's
// first; Volt Tackle for a Pichu with a Light Ball on a parent
export function calcEggMoves([father, mother], baby, eggMoves) {
    const moves = [];
    for (const p of [father, mother]) for (const m of p.known ?? []) if (eggMoves.includes(m)) moves.push(m);
    if (keyOfType(baby.t) === "pichu" && [father, mother].some((p) => p.held === "light_ball")) moves.push("volttackle");
    return moves;
}
// calcAbility: the mother's (the father's beside a Ditto) slot, found by its ability in her form's lists, normal ones
// first; the baby's ability in that slot, else that list's first, else its first normal one. Kept 8 times in 10 (6 for a
// hidden one), else one of the baby's others, hidden ones only with hiddenAbilitiesEnabled; Ferroseed, whose normal
// and hidden ability are the same, turns on the roll itself
export function calcAbility([father, mother], baby, abilitiesOf, s = SETTINGS, rand = Math.random) {
    const ancestor = keyOfType(mother.t) === "ditto" ? father : mother;
    const own = abilitiesOf(ancestor.t, ancestor.aspects ?? []), kid = abilitiesOf(baby.t, baby.aspects ?? []);
    let priority = "n", index = own.n.indexOf(ancestor.ability);
    if (index < 0) { index = own.h.indexOf(ancestor.ability); priority = index < 0 ? "n" : "h"; if (index < 0) index = 0; }
    const list = priority === "h" ? kid.h : kid.n;
    const inherited = list[index] ?? list[0] ?? kid.n[0] ?? null;
    const remaining = (s.hiddenAbilitiesEnabled ? [...kid.n, ...kid.h] : kid.n).filter((a) => a !== inherited);
    const chance = priority === "h" ? 6 : 8;
    if (keyOfType(baby.t) === "ferroseed") {
        const r = nextInt(rand, 10);
        if ((r < chance && priority !== "h") || (r >= chance && priority === "h")) return null;
    }
    return !remaining.length || nextInt(rand, 10) < chance ? inherited : pick(remaining, rand);
}
// calcBall: the mother's, either parent's for one species, the father's beside a Ditto; a Cherish or Master Ball is a Poke Ball
export function calcBall([father, mother], rand = Math.random) {
    let ball = mother.ball;
    if (father.t === mother.t) ball = pick([father, mother], rand).ball;
    if (keyOfType(mother.t) === "ditto") ball = father.ball;
    ball = ball ?? "cobblemon:poke_ball";
    return ball === "cobblemon:cherish_ball" || ball === "cobblemon:master_ball" ? "cobblemon:poke_ball" : ball;
}
// calcShiny: Cobblemon's 1 in 8192, divided by "always", by "crystal" for each shiny parent and by "masuda" when the
// original trainers differ; under 1 is always shiny, a method of 0 never
export function calcShiny([father, mother], shinyRate = 8192, s = SETTINGS, rand = Math.random) {
    let odds = shinyRate;
    const divide = (n) => { if (!n) throw new Error("zero"); odds /= n; };
    try {
        divide(s.always);
        if (father.shiny) divide(s.crystal);
        if (mother.shiny) divide(s.crystal);
        if (father.ot !== mother.ot) divide(s.masuda);
    } catch (e) { return false; }
    return odds < 1 ? true : nextInt(rand, 0, Math.floor(odds)) === 0;
}
// calcFeatures: the mother's (the non-Ditto's) inherited species features: her look's aspect and her region bias
export function calcFeatures([father, mother]) {
    const m = keyOfType(mother.t) === "ditto" ? father : mother, out = {};
    if (m.look && INHERITED_ASPECTS.includes(m.look)) out.look = m.look;
    if (m.bias) out.region_bias = m.bias;
    return out;
}
// calcAlpha: the mother's alpha with inheritAlpha, else left to the hatch's roll
export function calcAlpha([father, mother], s = SETTINGS) {
    const m = keyOfType(mother.t) === "ditto" ? father : mother;
    return s.inheritAlpha && m.alpha ? true : undefined;
}

// chooseEgg: a random baby, a random couple of those making it, and the egg's properties in parseProps' shape (with
// species and form, Cobblemon's PokemonProperties for it). `io`: eggMoves(typeId, aspects), abilities(typeId, aspects) ->
// { n, h }, randomNature(), shinyRate
export function chooseEgg(eggs, io, s = SETTINGS, rand = Math.random) {
    if (!eggs.length) return null;
    const entry = pick(eggs, rand), couple = pick(entry.couples, rand), [father, mother] = couple;
    const props = {};
    if (isDitto(father) && isDitto(mother)) props.species = "random";
    else {
        const form = formsOf(entry.baby.t)[entry.baby.form], baby = { t: entry.baby.t, aspects: form?.[1] ?? [] };
        props.species = keyOfType(entry.baby.t);
        props.form = showdownId(form?.[0] ?? "Normal");
        props.moves = calcEggMoves(couple, baby, io.eggMoves(baby.t, baby.aspects));
        const ability = calcAbility(couple, baby, io.abilities, s, rand);
        if (ability) props.ability = ability;
    }
    props.ivs = calcStats(couple, rand);
    props.nature = calcNature(couple, io.randomNature, rand);
    props.pokeball = calcBall(couple, rand);
    props.shiny = calcShiny(couple, io.shinyRate, s, rand);
    Object.assign(props, calcFeatures(couple));
    const alpha = calcAlpha(couple, s);
    if (alpha !== undefined) props.alpha = alpha;
    return props;
}

// randomEgg: a random species and form until one the settings allow (no legendary, mythical, paradox, ultra beast or
// Undiscovered by default), then its baby. `info(typeId)` gives the species' { legendary, mythical, ultraBeast }
export function randomEgg(info, s = SETTINGS, rand = Math.random) {
    const all = Object.keys(BREEDING);
    for (let tries = 0; tries < 10000; tries++) {
        const t = pick(all, rand), forms = formsOf(t), form = forms.length ? nextInt(rand, forms.length) : 0;
        const p = { t, aspects: forms[form]?.[1] ?? [] }, i = info(t) ?? {};
        const legendary = !!(i.legendary || i.mythical), paradox = !!BREEDING[t].p, beast = !!i.ultraBeast, undiscovered = groupsOf(p).includes("undiscovered");
        const allowed = (!legendary && !paradox && !beast && !undiscovered) || (s.dittoAndDittoAllowLegendary && legendary)
            || (!legendary && s.dittoAndDittoAllowParadox && paradox) || (!legendary && !paradox && s.dittoAndDittoAllowUltraBeast && beast)
            || (!legendary && !paradox && !beast && s.dittoAndDittoAllowUndiscovered);
        if (allowed) return getBaby(t, form);
    }
    return null;
}

// the egg's species and form from its properties: { t, form } (a form named by its showdown id), or null
export function eggSpecies(props) {
    const t = typeOfKey(showdownId(props.species ?? ""));
    if (!t) return null;
    const want = props.form ? showdownId(props.form) : null, forms = formsOf(t);
    const i = want ? forms.findIndex((f) => showdownId(f[0]) === want) : -1;
    return { t, form: i < 0 ? 0 : i };
}
// EggUtilities.calculateTimer: the species' egg cycles x 600 x eggHatchMultiplier
// any species that breeds, for a random egg's timer before its species is picked
export function anyType(rand = Math.random) { return pick(Object.keys(BREEDING), rand); }
export function eggTimer(typeId, s = SETTINGS) { return Math.floor((BREEDING[typeId]?.c ?? 20) * DEFAULT_TIMER * timing(s).hatch); }
// the egg's name (PokemonEgg's NAME): the species, then the form's name when it is not the standard one
export function eggName(props, speciesName) {
    const sp = eggSpecies(props);
    if (!sp) return [];
    const form = formsOf(sp.t)[sp.form];
    return props.form && form && sp.form > 0 ? [speciesName(sp.t), form[0]] : [speciesName(sp.t)];
}
// PokemonEgg.ticksToTime: minutes and seconds, or the seconds alone under a minute (Kotlin's integer division)
export function ticksToTime(ticks) {
    const minutes = Math.trunc(ticks / 1200), seconds = String(Math.trunc((ticks % 1200) / 20)).padStart(2, "0");
    return minutes <= 0 ? seconds : `${minutes}:${seconds}`;
}
// PokemonEgg.inventoryTick, once a second: 20 off (40 with an incubating ability in the party), hatching once the
// timer it started the second on was 0 or less. Returns { timer, hatch }
export function tickEgg(timer, incubating) {
    const before = timer ?? DEFAULT_TIMER;
    return { timer: before - (incubating ? 40 : 20), hatch: before <= 0 };
}
// resolveForm: the form's aspects, and region_bias the last part of each (as the mod sets it, "alolan" for an Alolan
// form); with none, the mother's region bias stays. The looks to try, in order: the mother's inherited feature (a
// species without that look ignores it, as a flag it has no use for), then the form's own aspects
export function resolveForm(t, form, props) {
    const aspects = formsOf(t)[form]?.[1] ?? [];
    let bias = props.region_bias ?? null;
    for (const a of aspects) bias = a.split("-").at(-1);
    return { looks: [...(props.look ? [props.look] : []), ...aspects], bias };
}
// the hatch's alpha: the egg's own, else floor(random x 100) <= floor(alphaChances x 100)
export function rollAlpha(props, s = SETTINGS, rand = Math.random) {
    return props.alpha !== undefined ? !!props.alpha : Math.floor(rand() * 100) <= Math.floor(s.alphaChances * 100);
}
// PokemonProperties.apply's moves: the default moveset kept, the egg moves shuffled into the slots (0 to 3, an empty
// one included, in a random order) not already holding one of them, those already known left out. Cobbreeding lists a
// move once for each parent that knows it, which would put it in two slots; here each goes in once
export function applyEggMoves(base, moves, rand = Math.random) {
    const templates = shuffle([...new Set(moves)], rand);
    const slots = [0, 1, 2, 3].map((i) => base[i] ?? null);
    const replaceable = shuffle([0, 1, 2, 3].filter((i) => !(slots[i] && templates.includes(slots[i]))), rand);
    const insertable = templates.filter((m) => !slots.includes(m));
    insertable.slice(0, Math.min(replaceable.length, insertable.length)).forEach((m, i) => { slots[replaceable[i]] = m; });
    return slots.filter(Boolean);
}
// applyMirrorHerb: a holder learns (as a benched move) its baby's egg moves that any Pokemon in the pasture, itself
// included, knows or can relearn
export function mirrorHerbMoves(holder, pokemon, eggMovesOf) {
    const baby = getBaby(holder.t, formIndex(holder.t, holder.aspects ?? []));
    const eggMoves = eggMovesOf(baby.t, formsOf(baby.t)[baby.form]?.[1] ?? []);
    const out = new Set();
    for (const p of pokemon) for (const m of p.known ?? []) if (eggMoves.includes(m)) out.add(m);
    return [...out];
}

// a pasture's breeding (PastureBreedingData and the TICKER): { t: the time breeding started counting (-1 idle), r:
// the ticks the next egg takes, e: its inventory, pastureInventorySize slots, each an egg ({ p: properties, m: ticks
// to hatch }) or null }. An egg goes in the first empty slot and is taken from the first full one (PastureInventory)
export function newBreedingTime(s = SETTINGS, rand = Math.random) { const { min, max } = timing(s); return nextInt(rand, min, max + 1); }
export function newPasture(now, s = SETTINGS, rand = Math.random) { return { t: now, r: newBreedingTime(s, rand), e: Array(timing(s).slots).fill(null) }; }
export function fitSlots(data, s = SETTINGS) {
    const n = timing(s).slots;
    while (data.e.length < n) data.e.push(null);
    return data;
}
export const hasEggs = (data) => !!data?.e?.some(Boolean);
export function takeEgg(data) {
    const i = data.e.findIndex(Boolean);
    if (i < 0) return null;
    const egg = data.e[i];
    data.e[i] = null;
    return egg;
}
// one 40-tick pass: lays the eggs the time since breeding started allows. Returns the number laid
export function tickPasture(data, now, active, eggs, makeEgg, s = SETTINGS, rand = Math.random) {
    fitSlots(data, s);
    let laid = 0;
    if (active && eggs.length) {
        if (data.e.some((x) => !x)) {
            const start = data.t === -1 ? now : data.t;
            data.t = start;
            let diff = now - start;
            while (diff >= data.r) {
                laid++;
                const egg = makeEgg(eggs), free = data.e.findIndex((x) => !x);
                if (egg && free >= 0) data.e[free] = egg;
                data.r = newBreedingTime(s, rand);   // addEgg's own new time
                diff -= data.r;
                data.r = newBreedingTime(s, rand);
                if (!data.e.some((x) => !x)) break;
            }
            if (laid) data.t = now;
        }
    } else data.t = -1;
    return laid;
}
// the activation limit (ToggleBreedingPacket): -1 is none
export function canActivate(count, s = SETTINGS) { return s.maxNumberOfActivatedPasturePerPlayer === -1 || count < s.maxNumberOfActivatedPasturePerPlayer; }
// PokemonProperties.asString(" "): what decrypt prints
const IV_NAMES = { hp: "hp", atk: "attack", def: "defence", spa: "special_attack", spd: "special_defence", spe: "speed" };
export function propertiesString(p) {
    const out = [];
    for (const k of ["species", "form", "level", "shiny", "gender", "nature", "ability", "pokeball", "region_bias", "alpha", "neutered"]) {
        if (p[k] !== undefined && p[k] !== null && p[k] !== "") out.push(`${k === "pokeball" ? "pokeball" : k}=${String(p[k]).replace(/^cobblemon:/, "")}`);
    }
    if (p.moves?.length) out.push(`moves=${p.moves.join(",")}`);
    for (const [k, v] of Object.entries(p.ivs ?? {})) out.push(`${IV_NAMES[k] ?? k}_iv=${v}`);
    if (p.look) out.push(`aspect=${p.look}`);
    return out.join(" ");
}
