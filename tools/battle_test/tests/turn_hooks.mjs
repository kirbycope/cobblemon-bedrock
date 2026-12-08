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
