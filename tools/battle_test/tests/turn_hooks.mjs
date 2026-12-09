// The turn hooks (api/REFERENCE.md, "Turn hooks"): battle.gimmicks (the gimmick buttons the add-ons offer a Pokemon),
// battle.before_moves (the turn's picks, answered with effects before anyone moves: say, form, state, move) and
// battle.switch_in, with a form or Tera Type kept for the battle coming back on switching in
import { M, mon, battle, check, flush, mod } from "../harness.mjs";

const G = await mod("gimmicks.js");

const core = globalThis[Symbol.for("cobblemon-api")];
const settle = () => new Promise((r) => setImmediate(r));

// an add-on in this pack answering the three hooks with what the test sets, keeping what it was shown
const addon = { gimmicks: null, before: null, switchIn: null, fail: false, shown: [] };
const hello = core.hello({ v: 1, from: "test_gimmicks", instance: "g1", name: "Test gimmicks", version: "1.0.0", api: "^1.0.0", events: [],
    answers: ["battle.gimmicks", "battle.before_moves", "battle.switch_in"] }, {
    serve: async ({ op, args }) => {
        addon.shown.push([op, args]);
        if (addon.fail) return { ok: false, error: { code: "internal", message: "broken" } };
        return { ok: true, value: op === "battle.gimmicks" ? addon.gimmicks : op === "battle.before_moves" ? addon.before : addon.switchIn };
    },
    deliver() { },
});
check("an add-on answering the turn hooks connects", hello.ok, JSON.stringify(hello));

// --- battle.gimmicks -------------------------------------------------------------------------------------------------------
{
    const f = mon("Pikachu", { level: 30, moves: ["thunderbolt", "growl"] }), b = battle(f, mon("Snorlax", { level: 30 }), { apiId: "hooks@1" });
    addon.gimmicks = { terastal: true, zmove: { moves: { thunderbolt: "gigavolthavoc" } }, max: { gmax: true, gmaxMove: "gmaxvoltcrash" }, nonsense: true };
    addon.shown.length = 0;
    const offer = await M.apiGimmicks(b, f);
    check("battle.gimmicks is asked with the Pokemon choosing", addon.shown[0]?.[0] === "battle.gimmicks" && addon.shown[0][1].pokemon.entity === f.entity.id
        && addon.shown[0][1].battle === "hooks@1" && addon.shown[0][1].side === "player", JSON.stringify(addon.shown[0]?.[1]).slice(0, 200));
    check("its answer is the offer: the five buttons the move screen has, nothing else", offer.terastal === true && offer.zmove.moves.thunderbolt === "gigavolthavoc"
        && offer.max.gmaxMove === "gmaxvoltcrash" && !("nonsense" in offer), JSON.stringify(offer));
    await M.apiGimmicks(b, f);
    check("asked once a turn for each Pokemon, however often the move screen opens", addon.shown.length === 1);
    const z = M.offeredZ(offer, f.moves.find((m) => m.id === "thunderbolt"));
    check("the offer's Z-Move for a move, and none for a move it does not name", z?.id === "gigavolthavoc" && z.zPowered && M.offeredZ(offer, f.moves.find((m) => m.id === "growl")) === null);
    const pvp = battle(mon("Pikachu"), mon("Snorlax"), { pvp: true });
    addon.shown.length = 0;
    check("nothing is offered in a battle between players", JSON.stringify(await M.apiGimmicks(pvp, pvp.ally)) === "{}" && addon.shown.length === 0);
}

// --- battle.before_moves -----------------------------------------------------------------------------------------------------
{
    const f = mon("Darmanitan", { level: 50, moves: ["flamethrower"] }), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { apiId: "hooks@2" });
    f.ability = "zenmode";
    addon.before = [
        { say: "§7A test line." },
        { form: { pokemon: f.entity.id, form: "zen-mode", ability: true, keep: true, text: "It changed!" } },
        { state: { pokemon: f.entity.id, tera: "water", keep: true } },
        { move: { pokemon: f.entity.id, move: "infernooverdrive" } },
        { form: { pokemon: "no-such-entity", form: "zen-mode" } },
        "junk",
    ];
    addon.shown.length = 0;
    const waiting = M.apiBeforeMoves(b, [{ f, gimmick: "terastal", move: f.moves[0] }]);
    check("battle.before_moves waits on the add-on answering it", waiting instanceof Promise);
    await waiting;
    const asked = addon.shown[0]?.[1];
    check("it is shown each Pokemon's pick: its gimmick and its move", addon.shown[0]?.[0] === "battle.before_moves" && asked.picks.length === 1
        && asked.picks[0].gimmick === "terastal" && asked.picks[0].move === "flamethrower" && asked.picks[0].pokemon.entity === f.entity.id);
    check("say: the line is said", b.log.some((l) => l.includes("A test line.")));
    check("form: the form for the battle, its text said", f.form === "zen-mode" && b.log.some((l) => l.includes("It changed!")));
    check("state: the Tera Type", f.tera === "water" && f.info.types.join() === "water");
    check("move: the move it uses this turn is to become the Z-Move", b.zNext?.get(f)?.move === "infernooverdrive");
    check("a gimmick picked is remembered for its side, and shown to battle.gimmicks after", M.hookView(b, f).used.includes("terastal"));
    // switched out and back in: what was kept comes back, quietly
    M.changeForm(b, f, null, null); f.tera = null; f.info = { ...f.info, types: ["fire"] };
    M.restoreKept(b, f);
    check("keep: the form and the Tera Type come back on switching in", f.form === "zen-mode" && f.tera === "water");
    const plain = battle(mon("Eevee"), mon("Snorlax"));
    M.restoreKept(plain, plain.ally);
    check("nothing kept, nothing changes", plain.ally.form == null && !plain.ally.tera);
}
{
    // Dynamax as a state, and the move effect in the turn's own move step
    const f = mon("Charizard", { level: 50, moves: ["flamethrower"] }), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { apiId: "hooks@3" });
    const max = f.stats.hp;
    addon.before = [{ state: { pokemon: f.entity.id, dynamax: { level: 10, gmax: true, gmaxMove: "gmaxwildfire" } } }];
    await M.apiBeforeMoves(b, [{ f, gimmick: "max", move: f.moves[0] }]);
    check("state dynamax: twice the HP at Level 10, its G-Max Move named", f.stats.hp === max * 2 && f.dmax?.gmaxMove === "gmaxwildfire" && G.maxMoveFor(f, f.moves[0]).id === "gmaxwildfire");
    const bad = mon("Pikachu", { level: 50 }), b2 = battle(bad, mon("Snorlax"));
    addon.before = [{ state: { pokemon: bad.entity.id, tera: "sound", dynamax: "big" } }, { move: { pokemon: bad.entity.id, move: "nosuchmove" } }];
    await M.apiBeforeMoves(b2, [{ f: bad, move: bad.moves[0] }]);
    check("a Tera Type that is none, a Dynamax that is not an object and a move that is none do nothing", !bad.tera && !bad.dmax && !b2.zNext?.get(bad));
}
{
    // the failing add-on is passed over with one warning, and with none answering nothing waits
    const f = mon("Pikachu", { level: 30 }), b = battle(f, mon("Snorlax"));
    addon.fail = true;
    const warn = console.warn, warned = [];
    console.warn = (t) => warned.push(String(t));
    await M.apiBeforeMoves(b, [{ f, move: f.moves[0] }]);
    await M.apiBeforeMoves(b, [{ f, move: f.moves[0] }]);
    console.warn = warn;
    addon.fail = false;
    check("an add-on that fails is passed over, warned of once a battle", warned.filter((w) => w.includes("test_gimmicks battle.before_moves")).length === 1, warned.join(" | "));
}

// --- battle.switch_in --------------------------------------------------------------------------------------------------------
{
    const f = mon("Darmanitan", { level: 50 }), b = battle(f, mon("Snorlax", { level: 50 }), { apiId: "hooks@4" });
    addon.switchIn = [{ form: { pokemon: f.entity.id, form: "zen-mode" } }, { say: "§7Welcome back." }];
    addon.shown.length = 0;
    M.apiSwitchIn(b, f);
    await settle(); flush();
    check("battle.switch_in is asked for the Pokemon coming in, and its effects applied", addon.shown[0]?.[0] === "battle.switch_in" && addon.shown[0][1].pokemon.entity === f.entity.id
        && f.form === "zen-mode" && b.log.some((l) => l.includes("Welcome back.")));
}

// with no add-on answering, the turn goes on at once
core.hello({ v: 1, from: "test_gimmicks", instance: "g1", name: "Test gimmicks", version: "1.0.0", api: "^1.0.0", events: [], answers: [] }, null);
{
    const f = mon("Pikachu", { level: 30 }), b = battle(f, mon("Snorlax"));
    check("no add-on answering battle.before_moves: nothing waits", M.apiBeforeMoves(b, [{ f, move: f.moves[0] }]) === null);
    check("and nothing is offered", JSON.stringify(await M.apiGimmicks(b, f)) === "{}");
}

// --- battle.starting, the claimed hooks, their effects and battle.apply (what Raid Dens asks of the core) -----------------
{
    const raider = { starting: [], turn: [], after: [], faint: [], shown: [] };
    const answerOf = { "battle.starting": () => raider.starting, "battle.turn_start": () => raider.turn, "battle.after_move": () => raider.after, "battle.faint": () => raider.faint };
    const said = core.hello({ v: 1, from: "test_raider", instance: "r1", name: "Test raider", version: "1.0.0", api: "^1.0.0", events: [],
        answers: ["battle.starting", "battle.turn_start", "battle.after_move", "battle.faint"] }, {
        serve: async ({ op, args }) => { raider.shown.push([op, args]); return { ok: true, value: answerOf[op]?.() ?? [] }; },
        deliver() { },
    });
    check("an add-on answering battle.starting and the claimed hooks connects", said.ok, JSON.stringify(said));

    const boss = mon("Absol", { level: 40, moves: ["slash", "perishsong", "swordsdance"] });
    const tags = new Set();
    boss.entity.hasTag = (t) => tags.has(t);
    check("battle.starting is asked only for a Pokemon tagged cobblemon:battle_hooks", !M.hooksAsked(boss.entity) && (tags.add("cobblemon:battle_hooks"), M.hooksAsked(boss.entity)));

    const ally = mon("Charizard", { level: 50, moves: ["flamethrower"] }), b = battle(ally, boss, { apiId: "raid@1" });
    M.applyStarting(b, { claims: new Set(["test_raider"]), say: ["§6The raid boss Absol stands before you!"], foe: { maxHp: 1000, hp: 700, ability: null, removeMoves: ["perishsong"] },
        rules: { noSwitch: true, fleeAtOnce: "You fled from the raid battle." } });
    check("battle.starting's answers: the foe's HP and most HP, its ability gone, a blacklisted move taken away",
        boss.stats.hp === 1000 && boss.hp === 700 && boss.ability === null && !boss.moves.some((m) => m.id === "perishsong") && boss.moves.some((m) => m.id === "slash"));
    check("and the battle's rules and claim", b.hookRules.noSwitch && b.hookRules.fleeAtOnce === "You fled from the raid battle." && b.claims.has("test_raider"));

    raider.shown.length = 0;
    const view = M.hookView(b, boss);
    check("a hook's view carries the field", view.field && "weather" in view.field && "terrain" in view.field);
    const asked = M.askClaimed(b, "battle.faint", view);
    check("a claimed battle asks the add-on that claimed it", !!asked);
    const answers = await asked;
    check("with its answers", answers.length === 1 && answers[0][0] === "test_raider" && raider.shown[0]?.[0] === "battle.faint");
    const other = battle(mon("Pikachu", { level: 20 }), mon("Rattata", { level: 5 }), { apiId: "plain@1" });
    check("a battle nobody claimed asks nobody", M.askClaimed(other, "battle.faint", M.hookView(other, other.foe)) === null);

    // the effects
    M.applyHookEffects(b, [{ hp: { pokemon: "opponent", change: -200 } }], "test_raider");
    check("hp change: by an amount", boss.hp === 500);
    M.applyHookEffects(b, [{ hp: { pokemon: boss.entity.id, hp: 900 } }, { hp: { pokemon: "player", heal: 0.5 } }], "test_raider");
    check("hp: set by its entity, and healed by a share of its most", boss.hp === 900 && ally.hp === ally.stats.hp);
    ally.hp = 10;
    M.applyHookEffects(b, [{ hp: { pokemon: "player", heal: 0.25 } }], "test_raider");
    check("a heal by a quarter", ally.hp === 10 + Math.floor(ally.stats.hp / 4));
    M.applyHookEffects(b, [{ status: { pokemon: "opponent", status: "par" } }, { stages: { pokemon: "opponent", stages: { atk: 2, spe: -9 } } }, { boost: { pokemon: "player", boosts: { atk: 1, spa: 7 } } }], "test_raider");
    check("status, stages set (kept within 6) and boosts", boss.status === "par" && boss.stages.atk === 2 && boss.stages.spe === -6 && ally.stages.atk === 1 && ally.stages.spa === 6);
    M.applyHookEffects(b, [{ status: { pokemon: "opponent", status: null } }], "test_raider");
    check("a status null cures", boss.status === null);
    M.applyHookEffects(b, [{ field: { weather: { kind: "rain", turns: 3 }, terrain: { kind: "psychic", turns: 2 } } }], "test_raider");
    check("the field set quietly", b.weather?.kind === "rain" && b.weather.turns === 3 && M.terrainOf(b) === "psychic" && !b.log.some((l) => /rain/i.test(l)));
    M.applyHookEffects(b, [{ field: { weather: null, terrain: { kind: "lava" } } }], "test_raider");
    check("and cleared; an unknown terrain is none", b.weather === null && M.terrainOf(b) === null);
    check("hold holds the battle", M.applyHookEffects(b, [{ hold: true }], "test_raider") === true && b.holding === true && M.askTurnStart(b) === true);
    b.holding = false;

    // battle.apply, tm.list, species.get's TM moves, party.heal, and the ball on cobblemon:no_catch
    const refused = async (op, args, from = "test_raider") => { try { await core.request(from, op, args); return null; } catch (e) { return e.code; } };
    check("battle.apply: an unknown battle is not found", await refused("battle.apply", { battle: "nobody@1", effects: [] }) === "not_found");
    const { tms } = await core.request("test_raider", "tm.list", {});
    check("tm.list: each TM's item, move and type", tms.length > 100 && tms.every((t) => t.item === `cobblemon:tm_${t.move}` && typeof t.type === "string") && tms.some((t) => t.move === "thunderbolt" && t.type === "electric"));
    const pika = await core.request("test_raider", "species.get", { species: "cobblemon:pikachu" });
    check("species.get: the moves it learns by TM", pika.tmMoves.includes("thunderbolt") && !pika.tmMoves.includes("hydropump"), pika.tmMoves.length);
    check("a Pokemon tagged cobblemon:no_catch cannot be caught", M.noCatch({ hasTag: (t) => t === "cobblemon:no_catch" }) && !M.noCatch({ hasTag: () => false }) && !M.noCatch(undefined));
}
