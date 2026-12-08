// RCTBattleAI, Radical Cobblemon Trainers' battle AI (RCTBattleAI.java, ResponseBuilder, MoveType, TypeChart), as an
// actor of the cobblemon-api's battle extension: it reads the view the core sends with battle.choose and battle.next
// (api/REFERENCE.md, "Battles") and answers a move, a switch or a potion. Each choice weighs every option (the moves
// against each opponent, the potions in the trainer's bag, the switches), and one of the best, within the trainer's
// random margin, is picked. What RCT keeps on its BattlePokemon (the opponents each one has faced, the kind of move it
// last used) is kept here, in the battle's state, by the Pokemon's key.

// the type chart (type.chart): attacking type to defending type to its multiplier, set once from the core
let CHART = {};
export function setChart(chart) { CHART = chart ?? {}; }
const typeEff = (at, types) => types.reduce((p, dt) => p * (CHART[at]?.[dt] ?? 1), 1);

// RCT's trainer defaults where its data leaves them out, and its potions (RCTBattleAI's heal amounts)
export const STATUS_BIAS = 0.85, ITEM_BIAS = 0.85;
export const HEALS = { "cobblemon:potion": 20, "cobblemon:super_potion": 50, "cobblemon:hyper_potion": 200, "cobblemon:max_potion": Infinity, "cobblemon:full_restore": Infinity };

// a battle's state for one trainer: its biases and margin from its data, its bag and uses left, and what its Pokemon
// have faced and used
export function newState(data = {}) {
    return { margin: data.margin ?? 0, moveBias: data.moveBias, statusMoveBias: data.statusMoveBias, switchBias: data.switchBias, itemBias: data.itemBias,
        itemsLeft: data.maxItemUses === undefined || data.maxItemUses < 0 ? Infinity : data.maxItemUses, bag: (data.bag ?? []).map(([item, n]) => [item, n]),
        faced: new Map(), used: new Map() };
}

// the random draws RCT's AI is made of
function gaussian(mean, sd) { return mean + sd * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }
export function gaussClamp(mean, sig3, min, max) { return Math.min(max, Math.max(min, gaussian(mean, sig3 / 3))); }
export const gaussNorm = (mean = 0.5, sig3 = 1) => gaussClamp(mean, sig3, 0, 1);
export const rngSin = () => Math.sin(Math.random() * Math.PI / 2 * Math.PI / 2);
export const rngRange = (min, max, optimistic = false) => min + (optimistic ? rngSin() : 1 - rngSin()) * (max - min);

// ResponseBuilder.response: each option weighs 1 - its evaluation, lightest first (ties in the order offered: moves,
// items, switches); those within the turn's margin of the lightest are kept (takeWithMargin), and the k-th of them
// (k from 2) takes the pick with a chance of 1 in k + floor(16 w), w its distance behind the first over the margin, or
// 1 when the margin is 0 (getRandom, MAX_CHOICE_RNG)
export function pick(options, maxMargin) {
    const margin = Math.random() * maxMargin;
    const sorted = options.map((o) => ({ ...o, w: 1 - o.e })).sort((x, y) => x.w - y.w);
    const start = sorted[0].w;
    let chosen = sorted[0];
    sorted.filter((o) => o.w - start <= margin).forEach((o, i) => {
        const w = margin > 0 ? (o.w - start) / margin : 1;
        if (i > 0 && Math.floor(Math.random() * (i + 1 + Math.floor(w * 16))) === 0) chosen = o;
    });
    return chosen;
}

// MoveType.MOVE_TYPES, where it differs from what MoveType.of falls back on (a Status move STATUS, any other DAMAGE)
export const MOVE_KINDS = Object.fromEntries(Object.entries({
    BUFF: "acidarmor acupressure agility amnesia aromaticmist auroraveil autotomize barrier bellydrum bulkup calmmind charge clangoroussoul coaching coil cosmicpower cottonguard decorate defendorder defensecurl dragoncheer dragondance flowershield focusenergy gearup geomancy growth harden helpinghand honeclaws howl irondefense laserfocus lightscreen magneticflux meditate nastyplot quiverdance reflect rockpolish sharpen shellsmash shiftgear spicyextract stockpile swordsdance tailglow tailwind workup",
    HEAL: "aquaring floralhealing healingwish healorder healpulse ingrain junglehealing lifedew milkdrink moonlight morningsun recover refresh rest revivalblessing roost shoreup slackoff softboiled strengthsap synthesis wish",
    CURE: "aromatherapy healbell psychoshift purify",
    MALUS: "babydolleyes captivate charm corrosivegas cottonspore eerieimpulse faketears featherdance flatter gastroacid growl leer metalsound nobleroar partingshot playnice sandattack scaryface screech smokescreen swagger tailwhip tarshot tearfullook tickle topsyturvy venomdrench",
}).flatMap(([kind, ids]) => ids.split(" ").map((id) => [id, kind])));
export function moveKind(move) { return MOVE_KINDS[move.id] ?? (move.category === "Status" ? "STATUS" : "DAMAGE"); }

// BattleEffects.Pokemon: Boost.avg (atk, def, spa, spd twice and evasion, each stage over 6, averaged over 6) and
// Volatile.any (any volatile condition on it)
const boostAverage = (f) => ["atk", "def", "spa", "spd", "spd", "evasion"].reduce((t, k) => t + (f.stages?.[k] ?? 0) / 6, 0) / 6;
const VOLATILES = ["confused", "attracted", "seeded", "taunt", "yawn", "cursed", "ingrain", "aquaring", "encore", "disabled", "torment", "nightmare", "trapped", "bound", "magnetrise", "telekinesis", "substitute", "focusenergy"];
const has = (f, v) => (f.volatiles ?? []).includes(v);
const anyVolatile = (f) => VOLATILES.some((v) => has(f, v));
const share = (f) => Math.max(0, f.hp) / Math.max(1, f.maxHp);
// held, as the battle reads it: nothing under Magic Room
const heldOf = (view, f) => (view.field?.magicRoom > 0 || !f.heldItem ? null : String(f.heldItem).replace(/^cobblemon:/, ""));

// TypeChart.getEffectiveness: one attacking type against one defending type, an absorbing ability counting nothing and
// a Ground move nothing into a raised Pokemon (neutral into a grounded Flying one); a move's type against a Pokemon is
// the product over its types (nothing under 2 into Wonder Guard), a Pokemon against a Pokemon over both types
export const ABSORBS = { water: ["stormdrain", "waterabsorb", "dryskin"], electric: ["voltabsorb", "lightningrod", "motordrive"], ground: ["eartheater", "levitate"], fire: ["flashfire", "wellbakedbody"], grass: ["sapsipper"] };
function typeOn(at, dt, d) {
    if ((ABSORBS[at] ?? []).includes(d.ability)) return 0;
    if (at === "ground") { if (d.grounded === false) return 0; if (dt === "flying") return 1; }
    return typeEff(at, [dt]);
}
export function moveEff(type, d) {
    const e = d.types.reduce((p, dt) => p * typeOn(type, dt, d), 1);
    return e < 2 && d.ability === "wonderguard" ? 0 : e;
}
const pairEff = (aTypes, d) => aTypes.reduce((p, at) => p * d.types.reduce((q, dt) => q * typeOn(at, dt, d), 1), 1);

// PokeMath.damage: the Gen V formula on the Pokemon's stats without their stages, each factor truncated (a burn halving
// a physical move unless Guts, Guts' 1.5, rain and sun, STAB or Adaptability's 2, the type), then the 0.85 to 1 roll
// (at least 1) and RCT's own accuracy factor, acc + random * (1 - acc), with Cobblemon's -1 for a move that cannot
// miss (Moves), rounded up
export function damage(view, a, d, move) {
    if (move.category === "Status") return 0;
    const physical = move.category === "Physical", weather = view.field?.weather, type = move.type;
    let base = Math.trunc((((2 * a.level) / 5 + 2) * (move.power ?? 0) * (physical ? a.stats.atk : a.stats.spa) / Math.max(1, physical ? d.stats.def : d.stats.spd)) / 50) + 2;
    if (physical && a.status === "brn" && a.ability !== "guts") base = Math.trunc(base * 0.5);
    if (a.status && a.ability === "guts") base = Math.trunc(base * 1.5);
    if ((weather === "sun" && type === "fire") || (weather === "rain" && type === "water")) base = Math.trunc(base * 1.5);
    if ((weather === "sun" && type === "water") || (weather === "rain" && type === "fire")) base = Math.trunc(base * 0.5);
    const stab = move.stab ?? (a.types.includes(type) ? (a.ability === "adaptability" ? 2 : 1.5) : 1);
    if (stab !== 1) base = Math.trunc(base * stab);
    base = Math.trunc(base * moveEff(type, d));
    const rolled = base > 0 ? Math.max(1, base * (Math.random() * 0.15 + 0.85)) : base;
    const acc = (move.accuracy === true ? -1 : move.accuracy ?? 100) / 100;
    return Math.ceil((acc + Math.random() * (1 - acc)) * rolled);
}

// MoveType.MOVE_EVALUATORS: a move that would do nothing now is worth nothing (or little), one that suits the moment more
// (c: { view, from, to, own (the user's side), theirs (the target's side), turns, alive })
const asleep = (f) => f.status === "slp" || f.ability === "comatose";
const noItem = (c, f) => !heldOf(c.view, f);
const sacrifice = (c) => (c.alive < 2 ? 0 : 1 - 0.5 * share(c.from));
const confuses = (c) => (has(c.to, "confused") || (c.to.grounded !== false && c.view.field?.terrain === "misty") ? 0 : 1);
const protects = (c) => (c.from.protectChain > 0 ? 0.15 : 1);
const paralyses = (types) => (c) => (c.to.status || types.some((t) => c.to.types.includes(t)) || ["limber", "comatose", "purifyingsalt"].includes(c.to.ability) ? 0 : 1);
const poisons = (types, no = 0) => (c) => (c.to.status || (types.some((t) => c.to.types.includes(t)) && c.from.ability !== "corrosion") || ["immunity", "comatose", "purifyingsalt", "pastelveil"].includes(c.to.ability) ? no : 1);
const sleeps = (abilities = [], grass = false) => (c) => (c.to.status || (grass && c.to.types.includes("grass")) || ["insomnia", "vitalspirit", "purifyingsalt", "comatose", ...abilities].includes(c.to.ability) ? 0 : 1);
const weatherIs = (kinds) => (c) => (kinds.includes(c.view.field?.weather) ? 0 : 1);
const terrainIs = (kind) => (c) => (c.view.field?.terrain === kind ? 0 : 1);
const trapped = (c) => (c.to.trapped ? 0 : 1);
const firstTurn = (c) => (c.turns > 1 ? 0 : 1.75);
const doubles = () => 0.1;   // RCT weighs them for one Pokemon a side
const fieldOn = (c, k) => !!c.own?.[k];
export const MOVE_EVALUATORS = {
    attract: (c) => (has(c.to, "attracted") ? 0 : 1),
    confuseray: confuses, flatter: confuses, supersonic: confuses, swagger: confuses, sweetkiss: confuses, teeterdance: confuses,
    curse: (c) => (c.from.types.includes("ghost") && has(c.to, "cursed") ? 0 : 1),
    leechseed: (c) => (has(c.to, "seeded") ? 0 : 1),
    ingrain: (c) => (has(c.from, "ingrain") ? 0 : 1), aquaring: (c) => (has(c.from, "aquaring") ? 0 : 1),
    telekinesis: (c) => (c.to.grounded !== false ? 1 : 0), magnetrise: (c) => (c.from.grounded !== false ? 1 : 0),
    flowershield: (c) => (c.from.types.includes("grass") ? 1 : 0),
    auroraveil: (c) => (!fieldOn(c, "auroraveil") && c.view.field?.weather === "snow" ? 1 : 0),
    reflect: (c) => (fieldOn(c, "reflect") || fieldOn(c, "auroraveil") ? 0 : 1),
    lightscreen: (c) => (fieldOn(c, "lightscreen") || fieldOn(c, "auroraveil") ? 0 : 1),
    sunnyday: weatherIs(["sun"]), raindance: weatherIs(["rain"]), sandstorm: weatherIs(["sand"]), hail: weatherIs(["snow"]),
    electricterrain: terrainIs("electric"), grassyterrain: terrainIs("grassy"), mistyterrain: terrainIs("misty"), psychicterrain: terrainIs("psychic"),
    wish: (c) => (fieldOn(c, "wish") ? 0 : 1),
    meanlook: trapped, spiderweb: trapped, block: trapped,
    fakeout: firstTurn, firstimpression: firstTurn,
    tailwind: (c) => (fieldOn(c, "tailwind") ? 0 : 1),
    gravity: (c) => (c.view.field?.gravity > 0 ? 0 : 1),
    trickroom: (c) => (c.view.field?.trickRoom > 0 ? 0 : 1),
    spikes: (c) => (3 - (c.theirs?.spikes ?? 0)) / 3,
    stealthrock: (c) => (c.theirs?.stealthrock ? 0 : 1),
    toxicspikes: (c) => (2 - (c.theirs?.toxicspikes ?? 0)) / 2,
    stickyweb: (c) => (c.theirs?.stickyweb ? 0 : 1),
    protect: protects, detect: protects, endure: protects, wideguard: protects, quickguard: protects, spikyshield: protects, kingsshield: protects, banefulbunker: protects,
    taunt: (c) => (has(c.to, "taunt") ? 0 : 1),
    glare: paralyses(["electric"]), stunspore: paralyses(["electric", "grass"]), thunderwave: paralyses(["electric", "ground"]),
    poisongas: poisons(["poison", "steel"]), poisonpowder: poisons(["poison", "steel", "grass"]), toxicthread: poisons(["poison", "steel"], 0.25), toxic: poisons(["poison", "steel"]),
    willowisp: (c) => (c.to.status || c.to.types.includes("fire") || ["waterveil", "waterbubble", "comatose", "thermalexchange", "purifyingsalt"].includes(c.to.ability) ? 0 : 1),
    grasswhistle: sleeps(["soundproof"]), hypnosis: sleeps(), lovelykiss: sleeps(), sing: sleeps(["soundproof"]), sleeppowder: sleeps(["overcoat"], true), spore: sleeps(["overcoat"], true),
    yawn: (c) => (has(c.to, "yawn") || c.to.status || ["insomnia", "vitalspirit", "purifyingsalt", "comatose"].includes(c.to.ability) ? 0 : 1),
    sleeptalk: (c) => (asleep(c.from) ? 1 : 0), snore: (c) => (asleep(c.from) ? 1 : 0),
    explosion: (c) => (c.to.ability === "damp" ? 0 : sacrifice(c)), mistyexplosion: (c) => (c.to.ability === "damp" ? 0 : sacrifice(c)),
    selfdestruct: (c) => (c.to.ability === "damp" ? 0 : sacrifice(c)),
    finalgambit: sacrifice, memento: sacrifice, healingwish: sacrifice,
    allyswitch: doubles, followme: doubles, ragepowder: doubles, helpinghand: doubles, afteryou: doubles, instruct: doubles, coaching: doubles,
    dreameater: (c) => (asleep(c.to) ? 1 : 0), nightmare: (c) => (asleep(c.to) ? 1 : 0), wakeupslap: (c) => (asleep(c.to) ? 1.75 : 1),
    acrobatics: (c) => (noItem(c, c.from) || heldOf(c.view, c.from) === "flying_gem" ? 1.75 : 1),
    bestow: (c) => (noItem(c, c.from) ? 0 : 1), fling: (c) => (noItem(c, c.from) ? 0 : 1),
    switcheroo: (c) => (noItem(c, c.from) && noItem(c, c.to) ? 0 : 1), trick: (c) => (noItem(c, c.from) && noItem(c, c.to) ? 0 : 1),
    recycle: (c) => (!c.from.heldItem && c.from.lastItem ? 1 : 0),
    teatime: (c) => ([c.from, c.to].some((f) => f.hp > 0 && heldOf(c.view, f)?.endsWith("_berry")) ? 1 : 0),
    batonpass: (c) => (c.alive > 1 && boostAverage(c.from) > 0 ? 1 : 0),
};
// MoveType.MOVE_TYPE_EVALUATORS: a malus is worth nothing into Clear Body, and a malus or status move is divided by the
// worst type matchup the user has faced (the product over both types, at least 1)
export function kindValue(state, from, to, kind) {
    if (kind === "MALUS" && to.ability === "clearbody") return 0;
    if (kind !== "MALUS" && kind !== "STATUS") return 1;
    return 1 / Math.max(1, ...[...(state.faced.get(from.key)?.values() ?? [])].map((types) => pairEff(types, from)));
}
// the trainer's Pokemon still able to battle, the one choosing counted (RCTBattleAI's alive count)
const aliveCount = (view) => 1 + (view.bench ?? []).filter((b) => !b.fainted).length;

// RCTBattleAI.evalMove: a move's worth by its kind (MoveType.of), each draw of rngSin a fresh one. Damage is the share of
// the target's health it takes plus a random floor up to the trainer's maxSelectMargin, times its moveBias; the rest
// carry its statusMoveBias: a heal the user's missing health (a random floor at least), a cure more for a status on
// it, a buff or a malus less for the stages already on its target (Boost.avg times 5) and by the health of the one it
// lands on squared, a status move more for a target with no status or volatile condition, less the longer status
// moves have run (USED_STATUS's age). A move aimed at the wrong side is -1. Then MoveType's evaluators by move and by
// kind, and, when the user is slower on its stats (not for a move on its own side or a priority move), rngRange(health,
// 1, true)
export function moveValue(view, state, from, opp, move) {
    const maxMargin = state.margin ?? 0, smb = state.statusMoveBias ?? STATUS_BIAS, kind = moveKind(move), turns = view.turnsOut ?? 1;
    // ResponseBuilder's targets: a move aimed at one Pokemon goes at the player's (Acupressure's at the user), one aimed
    // at no one in particular is weighed on the user's side for a heal, cure or buff and on the player's otherwise
    const self = move.target === "adjacentAllyOrSelf" || (!["any", "normal", "adjacentFoe"].includes(move.target) && ["HEAL", "CURE", "BUFF"].includes(kind));
    const to = self ? from : opp;
    let e;
    if (kind === "HEAL") e = self ? Math.max(rngSin() * maxMargin, 1 - share(to)) * smb : 0;
    else if (kind === "CURE") e = self ? (to.status ? rngSin() : rngSin() * maxMargin) * smb : 0;
    else if (kind === "BUFF") e = self ? (1 - rngSin()) * Math.min(1, Math.max(0, rngSin() - boostAverage(to) * 5)) * smb * share(from) ** 2 : 0;
    else if (kind === "MALUS") e = !self ? (1 - rngSin()) * Math.min(1, Math.max(0, rngSin() + boostAverage(to) * 5)) * smb * share(to) ** 2 : 0;
    else if (kind === "STATUS") {
        e = !self ? (!to.status && !anyVolatile(to) ? 1 - rngSin() : rngSin() * maxMargin) * smb : 0;
        const last = state.used.get(from.key), used = last?.kind === "STATUS" ? turns - last.since : 0;
        e *= 1 - Math.min(1, used) * rngSin();
    } else e = !self ? Math.min(1, Math.min(to.hp, damage(view, from, to, move)) / Math.max(1, to.hp) + (1 - rngSin()) * maxMargin) * (state.moveBias ?? 1) : 0;
    if (e === 0) return -1;
    const faster = self || from.stats.spe >= to.stats.spe || (move.priority ?? 0) > 0;
    const speed = faster ? 1 : rngRange(share(from), 1, true);
    const c = { view, from, to, own: view.field?.own, theirs: self ? view.field?.own : view.field?.opponent, turns, alive: aliveCount(view) };
    return (MOVE_EVALUATORS[move.id]?.(c) ?? 1) * kindValue(state, from, to, kind) * speed * e;
}

// RCTBattleAI.evalSwitch: how much better off the trainer is with a bench Pokemon in, from the leaving one's stat stages
// and status, the two's type matchups against the player's Pokemon (the heaviest), their health, and the bench one's
// stats against the player's; each term blurred by a normal spread, the sum pushed up by the trainer's switch bias, a
// Pokemon in its first turn kept in more often, and the rating bent down by a random power
export const SWITCH_WEIGHTS = { boosts: 6, status: 8, typing: 48, health: 6 };
// TypeChart.getAverageEffectiveness: every attacking type against every defending type, averaged, an absorbing ability
// counting nothing
export function averageEffectiveness(attackTypes, defendTypes, ability) {
    let sum = 0;
    for (const at of attackTypes) for (const dt of defendTypes) sum += (ABSORBS[at] ?? []).includes(ability) ? 0 : typeEff(at, [dt]);
    return attackTypes.length && defendTypes.length ? sum / (attackTypes.length * defendTypes.length) : 0;
}
const STATS = ["atk", "def", "spa", "spd", "spe"];
export function switchRating(view, state, from, opp, member) {
    const turns = view.turnsOut ?? 1;
    const parts = [];
    parts.push([gaussNorm(Math.max(0, Math.min(1, 0.5 - boostAverage(from))), 0.125), SWITCH_WEIGHTS.boosts]);
    parts.push([gaussNorm(from.status || has(from, "confused") ? 0.5 : 0, 0.125), SWITCH_WEIGHTS.status]);
    const eff = (a, d, ab) => Math.min(1, averageEffectiveness(a, d, ab) / 2);
    const effFrom = (eff(from.types, opp.types, opp.ability) + 1 - eff(opp.types, from.types, from.ability)) / 2;
    const effTo = (eff(member.types, opp.types, opp.ability) + 1 - eff(opp.types, member.types, member.ability)) / 2;
    parts.push([gaussClamp(Math.sin((effTo - effFrom) * Math.PI / 2), 0.125, -1, 1), SWITCH_WEIGHTS.typing]);
    const oppAvg = STATS.reduce((t, k) => t + (opp.stats[k] ?? 0), 0) / 5;
    const statsFactor = oppAvg > 0 ? STATS.reduce((t, k) => t + (member.stats[k] ?? 0), 0) / 5 / oppAvg : 1;
    parts.push([gaussClamp(share(member) - share(from), 0.125, -1, 1), SWITCH_WEIGHTS.health]);
    const total = parts.reduce((t, [, w]) => t + w, 0), delta = Math.max(0, parts.reduce((t, [x, w]) => t + x * w, 0)) / total;
    const biased = gaussClamp(delta, (state.switchBias ?? 0.5) / 2, delta, 1);
    const age = turns > 1 || (view.turn ?? 1) <= 1 ? 1 : gaussNorm();
    const rating = Math.min(1, biased * age * statsFactor);
    return rngRange(Math.pow(rating, 1.25), rating);
}

// RCTBattleAI.evalItem: the share of its health the potion is, times the share missing, times how much of the potion
// would heal (a Full Restore on a statused one counting 1.25), times the item bias; on the field, a normal draw about
// its turns out over 3
export function itemValue(view, state, f, item) {
    const amount = Math.min(HEALS[item], f.maxHp);
    const heals = (Math.min(f.maxHp, f.hp + amount) - f.hp) / amount, cures = item === "cobblemon:full_restore" && f.status ? 1.25 : 1;
    return gaussNorm(Math.min(1, (view.turnsOut ?? 1) / 3)) * Math.min(1, (amount / f.maxHp) * (1 - share(f)) * Math.min(1, heals * cures) * (state.itemBias ?? ITEM_BIAS));
}

// battle.choose: the moves against each opponent, the potions and the switches, weighed together; the answer the core
// applies. RCT's BattlePokemon.facedOpponents and MoveType.registerUsedMoveType are kept in the state as it goes.
export function choose(view, state) {
    const from = view.self, opponents = (view.opponents ?? []).filter((o) => o.hp > 0);
    if (!from || !opponents.length) return null;
    const faced = state.faced.get(from.key) ?? new Map();
    for (const o of opponents) faced.set(o.key ?? o.species, [...o.types]);
    state.faced.set(from.key, faced);
    const usable = from.moves.filter((m) => m.usable);
    if (!usable.length) return null;   // Struggle is the core's
    const options = [];
    for (const move of usable) for (const opp of opponents) options.push({ move, opp, e: moveValue(view, state, from, opp, move) });
    if (state.itemsLeft > 0 && from.hp < from.maxHp) {
        for (const slot of state.bag) if (HEALS[slot[0]] && slot[1] > 0) options.push({ item: slot, e: itemValue(view, state, from, slot[0]) });
    }
    // a switch is weighed with the moves and items (ResponseBuilder.suggestSwitches), unless it is trapped, against the
    // player's Pokemon it would face first
    if (!from.trapped) for (const member of view.bench ?? []) if (!member.fainted && !member.out) options.push({ swap: member.index, e: switchRating(view, state, from, opponents[0], member) });
    const chosen = pick(options, state.margin ?? 0);
    if (chosen.swap !== undefined) return { switch: chosen.swap };
    if (chosen.item) {
        const [item] = chosen.item;
        chosen.item[1]--; state.itemsLeft--;
        // RCT's own amounts: the core heals an item's MEDICINE amount unless told otherwise
        return Number.isFinite(HEALS[item]) ? { item, heal: HEALS[item] } : { item };
    }
    const kind = moveKind(chosen.move), last = state.used.get(from.key);
    if (last?.kind !== kind) state.used.set(from.key, { kind, since: view.turnsOut ?? 1 });
    return view.format === "singles" ? { move: chosen.move.id } : { move: chosen.move.id, target: chosen.opp.slot };
}
// battle.next: after a faint or a selfSwitch move, an RCT trainer's forced switch (RCTBattleAI.choose with forceSwitch)
// offers only switches, each rated by evalSwitch against the one leaving and picked by ResponseBuilder's margin
export function next(view, state) {
    const from = view.self, opp = (view.opponents ?? []).find((o) => o.hp > 0) ?? view.opponents?.[0];
    const choices = (view.bench ?? []).filter((b) => (view.choices ?? []).includes(b.index));
    if (!choices.length) return null;
    if (!from || !opp) return { switch: choices[0].index };
    return { switch: pick(choices.map((member) => ({ swap: member.index, e: switchRating(view, state, from, opp, member) })), state.margin ?? 0).swap };
}
