// RCTBattleAI as the RCT add-on's battle actor (development_behavior_packs/rctmod/scripts/rct_ai.js), on the views the
// core sends with battle.choose and battle.next: ResponseBuilder's pick, evalMove's kinds and MoveType's evaluators,
// PokeMath.damage's roll and accuracy factor, evalItem's potion score, evalSwitch, the trainer's biases, and the forced
// switch after a faint. Each battle is the engine's, and the AI is handed the core's own view of it.
import { M, D, mod, mon, battle, move, check, addonMod } from "../harness.mjs";

const A = await addonMod("rctmod", "rct_ai.js");
const types = Object.keys(D.TYPES);
A.setChart(Object.fromEntries(types.map((at) => [at, Object.fromEntries(types.map((dt) => [dt, M.effectiveness(at, [dt])]))])));
const { RCT_TRAINERS } = await addonMod("rctmod", "rct_trainers.js");
// Math.random answering from a list (then 0.5), for the draws a check pins
function seeded(values, fn) {
    const random = Math.random, list = [...values];
    Math.random = () => (list.length ? list.shift() : 0.5);
    try { return fn(); } finally { Math.random = random; }
}
// a trainer battle as the core keeps it; turns is the turns out before this one (the view's turnsOut is one more)
function gymBattle(foeName, allyName, extra = {}, bench = []) {
    const foe = mon(foeName, { level: 30 }), b = battle(mon(allyName, { level: 30 }), foe);
    b.gym = { npc: foe.entity, at: 0, turns: 0, itemsLeft: 0, bag: [], margin: 0.25, name: "Test", ...extra,
              party: [{ spec: { t: foe.entity.typeId, lv: 30, moves: ["tackle"] }, down: false, out: true },
                      ...bench.map((n) => ({ spec: { t: mon(n).entity.typeId, lv: 30, moves: ["tackle"], ivs: {}, evs: {} }, down: false }))] };
    return b;
}
const viewOf = (b) => M.apiBattleView(b, b.foe);
const stateOf = (b, data = {}) => A.newState({ margin: b.gym.margin, ...data });
const mv = (b, id) => M.apiMoveView(b, b.foe, move(id), [b.ally]);
// evalMove of a move against the player's Pokemon, from the view as it is now
const value = (b, id, state = stateOf(b)) => { const v = viewOf(b); return A.moveValue(v, state, v.self, v.opponents[0] ?? M.apiFighterView(b, b.ally), mv(b, id)); };

// ResponseBuilder.getRandom: the k-th option within the margin takes the pick with a chance of 1 in k + floor(16 w)
{
    const two = [{ id: "a", e: 0.75 }, { id: "b", e: 0.5 }];
    // margin 0.5 * 1 = 0.5, w = 0.25 / 0.5 = 0.5: 1 in 2 + 8, so a draw under 0.1 takes the second
    check("the second option within the margin is taken on a draw under 1 / (2 + floor(16 w))", seeded([0.5, 0.09], () => A.pick(two, 1)).id === "b");
    check("and not on a draw over it", seeded([0.5, 0.11], () => A.pick(two, 1)).id === "a");
    check("an option behind by more than the margin is never taken", seeded([0.2, 0], () => A.pick(two, 1)).id === "a");
    let tie = 0, flat = 0;
    for (let n = 0; n < 6000; n++) {
        if (A.pick([{ id: "a", e: 0.5 }, { id: "b", e: 0.5 }], 0.25).id === "b") tie++;
        if (A.pick([{ id: "a", e: 0.5 }, { id: "b", e: 0.5 }], 0).id === "b") flat++;
    }
    check("two tied options split about evenly under a margin (1 in 2)", tie > 2700 && tie < 3300, String(tie));
    check("with a margin of 0, w counts 1: the second of a tie 1 in 18", flat > 220 && flat < 450, String(flat));
}
// MoveType.MOVE_TYPES and evalMove's kinds
{
    check("Swords Dance is a buff, Growl a malus, Recover a heal, Heal Bell a cure, Toxic a status move, Tackle damage",
        ["swordsdance", "growl", "recover", "healbell", "toxic", "tackle"].map((id) => A.moveKind(move(id))).join() === "BUFF,MALUS,HEAL,CURE,STATUS,DAMAGE");
    const b = gymBattle("Bulbasaur", "Squirtle");
    check("a heal aimed at the player's Pokemon (Heal Pulse) is worth -1", value(b, "healpulse") === -1);
    let recover = 0;
    for (let n = 0; n < 500; n++) recover = Math.max(recover, value(b, "recover"));
    check("Recover at full health is worth no more than its random floor (0.25 times 0.85)", recover > 0 && recover <= 0.2125 + 1e-9, String(recover));
    b.foe.hp = Math.floor(b.foe.stats.hp / 4);
    const missing = 1 - b.foe.hp / b.foe.stats.hp;
    check("Recover at a quarter health is worth the missing share times statusMoveBias 0.85", Math.abs(value(b, "recover") - missing * 0.85) < 1e-9);
    check("a statusMoveBias of 1 (the friendly coaches') carries through", Math.abs(value(b, "recover", stateOf(b, { statusMoveBias: 1 })) - missing) < 1e-9);
}
// MoveType.MOVE_EVALUATORS and MOVE_TYPE_EVALUATORS, read off the view
{
    const ground = gymBattle("Pikachu", "Diglett");
    check("Thunder Wave into a Ground type is worth nothing", value(ground, "thunderwave") === 0);
    const clear = gymBattle("Bulbasaur", "Tentacool");
    clear.ally.ability = "clearbody";
    check("a malus into Clear Body is worth nothing", value(clear, "growl") === 0);
    const fake = gymBattle("Meowth", "Squirtle");
    const first = value(fake, "fakeout");
    fake.gym.turns = 1;
    check("Fake Out is worth 1.75 times more on the first turn out and nothing after", first > 0 && value(fake, "fakeout") === 0);
    const sleep = gymBattle("Bulbasaur", "Squirtle");
    sleep.ally.status = "slp";
    check("Sleep Powder into a sleeping Pokemon is worth nothing", value(sleep, "sleeppowder") === 0);
    const screen = gymBattle("Alakazam", "Squirtle");
    M.sideOf(screen, screen.foe).reflect = 5;
    check("Reflect is worth nothing with the trainer's side's Reflect up (field.own)", value(screen, "reflect") === 0);
    const rock = gymBattle("Geodude", "Squirtle");
    M.sideOf(rock, rock.ally).stealthrock = true;
    check("Stealth Rock is worth nothing with it on the player's side already (field.opponent)", value(rock, "stealthrock") === 0);
    const faced = gymBattle("Bulbasaur", "Charmander"), v = viewOf(faced), state = stateOf(faced);
    state.faced.set(v.self.key, new Map([["c", [...v.opponents[0].types]]]));
    check("a status move is divided by the worst matchup faced (Fire into Grass/Poison: 2)", A.kindValue(state, v.self, v.opponents[0], "STATUS") === 0.5);
    check("a buff is not", A.kindValue(state, v.self, v.opponents[0], "BUFF") === 1);
    const met = gymBattle("Bulbasaur", "Charmander"), metState = stateOf(met);
    A.choose(viewOf(met), metState);
    check("choosing notes the opponents the Pokemon has faced (facedOpponents)", metState.faced.get(viewOf(met).self.key)?.size === 1);
}
// PokeMath.damage: the stats without stages, the 0.85 to 1 roll and the accuracy factor
{
    const b = gymBattle("Charmander", "Bulbasaur");
    const a = b.foe, d = b.ally, tackle = move("tackle");
    const dmg = (id) => { const v = viewOf(b); return A.damage(v, v.self, v.opponents[0], mv(b, id)); };
    const base = Math.trunc((((2 * a.level) / 5 + 2) * tackle.power * a.stats.atk / d.stats.def) / 50) + 2;
    check("Tackle's lowest roll is the 0.85 one, rounded up", seeded([0, 0], () => dmg("tackle")) === Math.ceil(Math.max(1, base * 0.85)));
    a.stages.atk = 6;
    check("stat stages do not count", seeded([0, 0], () => dmg("tackle")) === Math.ceil(Math.max(1, base * 0.85)));
    const ember = move("ember"), fire = Math.trunc(Math.trunc(Math.trunc((((2 * a.level) / 5 + 2) * ember.power * a.stats.spa / d.stats.spd) / 50) + 2) * 1.5) * 2;
    check("STAB and the type are truncated in turn, then the roll", seeded([0.999999, 0.5], () => dmg("ember")) === Math.ceil(fire * (0.999999 * 0.15 + 0.85)));
    const rock = move("rockslide");
    check("a 90% move's damage is scaled by 0.9 at the lowest accuracy draw", seeded([0, 0], () => dmg("rockslide")) === Math.ceil(0.9 * Math.max(1, (Math.trunc((((2 * a.level) / 5 + 2) * rock.power * a.stats.atk / d.stats.def) / 50) + 2) * 0.85)));
    check("a move that cannot miss counts Cobblemon's accuracy of -1: nothing at the lowest draw", seeded([0, 0], () => dmg("swift")) <= 0);
}
// the speed penalty: a slower Pokemon's move is scaled by rngRange(health, 1, true)
{
    const b = gymBattle("Slowpoke", "Jolteon");
    b.foe.hp = Math.max(1, Math.floor(b.foe.stats.hp / 10));
    const share = b.foe.hp / b.foe.stats.hp, spe = b.foe.stats.spe;
    b.foe.stats.spe = 999;
    const full = seeded([0.3, 0.3, 0.3], () => value(b, "tackle"));
    b.foe.stats.spe = spe;
    const slow = seeded([0.3, 0.3, 0.3, 0], () => value(b, "tackle"));
    check("the slower one's move at a tenth of its health is scaled down to its health share at the lowest draw", Math.abs(slow - full * share) < 1e-9, `${slow} against ${full * share}`);
}
// RCTBattleAI.evalItem: a Max Potion at half health scores about 0.21
{
    const b = gymBattle("Bulbasaur", "Squirtle", { turns: 8 });
    b.foe.hp = b.foe.stats.hp / 2;
    const item = (id, state = stateOf(b)) => { const v = viewOf(b); return A.itemValue(v, state, v.self, id); };
    const score = seeded([0, 0], () => item("cobblemon:max_potion"));
    check("a Max Potion at half health after three turns out scores 1 x 0.5 x 0.5 x 0.85", Math.abs(score - 0.2125) < 1e-9, String(score));
    const potion = seeded([0, 0], () => item("cobblemon:potion")), amount = Math.min(20, b.foe.stats.hp);
    check("a Potion scores its share of the health times the share missing", Math.abs(potion - (amount / b.foe.stats.hp) * 0.5 * 0.85) < 1e-9, String(potion));
    check("an itemBias of 0 (the friendly coaches') never scores an item", seeded([0, 0], () => item("cobblemon:max_potion", stateOf(b, { itemBias: 0 }))) === 0);
    // a chosen potion leaves the bag, and RCT's own amount goes with it for a potion Cobblemon heals differently
    let answer;
    for (let n = 0; n < 200 && !answer?.item; n++) {
        const state = stateOf(b, { itemBias: 1, maxItemUses: 1, bag: [["cobblemon:hyper_potion", 1]] });
        b.foe.hp = 1;
        answer = A.choose(viewOf(b), state);
        if (answer?.item) check("a potion chosen is counted off the bag and the trainer's uses", state.bag[0][1] === 0 && state.itemsLeft === 0, JSON.stringify(state.bag));
    }
    check("a Hyper Potion is answered with RCT's 200 HP", answer?.item === "cobblemon:hyper_potion" && answer.heal === 200, JSON.stringify(answer));
}
// RCTBattleAIConfig carried from the trainer files
{
    const coach = RCT_TRAINERS.friendly_coach_0009, ace = RCT_TRAINERS.ace_trainer_abel_04a5;
    check("a friendly coach carries itemBias 0, moveBias 1 and statusMoveBias 1", coach.itemBias === 0 && coach.moveBias === 1 && coach.statusMoveBias === 1 && coach.switchBias === 0);
    check("another trainer has RCT's defaults, 0.85, 1 and 0.85", ace.itemBias === 0.85 && ace.moveBias === 1 && ace.statusMoveBias === 0.85 && ace.margin === 0.15);
}
// RCTBattleAI.evalSwitch, on the bench the view shows
{
    let better = 0;
    for (let n = 0; n < 300; n++) {
        const b = gymBattle("Charmander", "Squirtle", { turns: 2 }, ["Bulbasaur", "Vulpix"]), v = viewOf(b), state = stateOf(b);
        const rate = (i) => A.switchRating(v, state, v.self, v.opponents[0], v.bench.find((m) => m.index === i));
        if (rate(1) > rate(2)) better++;
    }
    check("the bench Pokemon that resists the player's types rates higher", better > 200, String(better));
    let bad = 0, good = 0, answer;
    for (let n = 0; n < 300; n++) {
        const b = gymBattle("Charmander", "Squirtle", { turns: 2 }, ["Bulbasaur"]), a = A.choose(viewOf(b), stateOf(b));
        if (a?.switch !== undefined) { bad++; answer = a; }
        const g = gymBattle("Bulbasaur", "Squirtle", { turns: 2 }, ["Charmander"]);
        if (A.choose(viewOf(g), stateOf(g))?.switch !== undefined) good++;
    }
    check("a trainer in a bad matchup switches more often than one in a good matchup", bad > good, `${bad} against ${good}`);
    check("and a switch is answered as the bench member's party index", answer?.switch === 1, JSON.stringify(answer));
    console.log(`  switches in 300 turns: bad matchup ${bad}, good ${good}`);
    const trapped = gymBattle("Charmander", "Squirtle", { turns: 2 }, ["Bulbasaur"]);
    trapped.foe.trappedBy = trapped.ally;
    let switched = 0;
    for (let n = 0; n < 200; n++) if (A.choose(viewOf(trapped), stateOf(trapped))?.switch !== undefined) switched++;
    check("a trapped Pokemon is never switched out", switched === 0 && viewOf(trapped).self.trapped, String(switched));
}
// the forced switch after a faint is rated by evalSwitch and picked by ResponseBuilder, not the best matchup outright
{
    let bulbasaur = 0;
    for (let n = 0; n < 300; n++) {
        const b = gymBattle("Charmander", "Squirtle", { turns: 2 }, ["Bulbasaur", "Vulpix"]);
        b.foe.hp = 0;
        if (A.next({ ...viewOf(b), reason: "faint", choices: [1, 2] }, stateOf(b))?.switch === 1) bulbasaur++;
    }
    check("the bench Pokemon evalSwitch rates better is the one sent in", bulbasaur > 200, String(bulbasaur));
    const b = gymBattle("Charmander", "Squirtle", {}, ["Bulbasaur", "Vulpix"]);
    check("battle.next only answers one of its choices", A.next({ ...viewOf(b), reason: "faint", choices: [2] }, stateOf(b))?.switch === 2);
}
// in a double battle the moves are weighed against each opponent, and the target named is that one's slot
{
    const b = gymBattle("Charmander", "Bulbasaur");
    const v = { ...viewOf(b), format: "doubles" }, other = { ...v.opponents[0], slot: 1, key: "other", hp: 1 };
    v.opponents = [v.opponents[0], other];
    const a = A.choose(v, stateOf(b));
    check("a double battle's move names the opponent's slot", a?.move && [0, 1].includes(a.target), JSON.stringify(a));
}
