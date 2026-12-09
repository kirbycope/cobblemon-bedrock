// The battle extension (api/REFERENCE.md, "Battles"): what an actor is shown (battle.choose's view), its answers turned
// into the engine's actions (a move, a switch, a medicine, or StrongBattleAI's when it gives none it may take), battle.next
// for the one sent in, battle.start's checks and team specs, battle.ended's trainer and the type chart
import { M, D, mon, battle, check, flush } from "../harness.mjs";
import { world } from "../stub_server.mjs";

const core = globalThis[Symbol.for("cobblemon-api")];
const settle = () => new Promise((r) => setImmediate(r));

// an actor in this pack: it answers battle.choose and battle.next with what the test sets, and keeps what it was shown
const actor = { choose: null, next: null, shown: [] };
const hello = core.hello({ v: 1, from: "test_actor", instance: "a1", name: "Test actor", version: "1.0.0", api: "^1.0.0", events: [], answers: ["battle.choose", "battle.next"] }, {
    serve: async ({ op, args }) => { actor.shown.push([op, args]); return { ok: true, value: op === "battle.choose" ? actor.choose : actor.next }; },
    deliver() { },
});
check("an add-on answering battle.choose and battle.next connects", hello.ok, JSON.stringify(hello));

let players = 0;
// a trainer's team battle: the foe out, a bench behind it, the trainer an entity that sends Pokemon out
function teamBattle(foeName, bench, allyName, extra = {}) {
    const foe = mon(foeName, { level: 30, moves: ["tackle", "ember", "growl"] }), ally = mon(allyName, { level: 30, moves: ["tackle"] });
    const npc = { id: "npc-1", isValid: true, location: { x: 0, y: 0, z: 0 }, getHeadLocation: () => ({ x: 0, y: 1, z: 0 }), dimension: { spawnEntity: (t) => mon(t, { level: 30 }).entity } };
    const b = battle(ally, foe, { apiId: "player@1", trainer: "Test" });
    b.player.location = { x: 4, y: 0, z: 0 }; b.player.id = `actor-player-${++players}`;
    b.gym = { npc, at: 0, turns: 0, itemsLeft: 0, bag: [], margin: 0, name: "Test", skill: 5, actor: "test_actor", data: { leader: "brock" },
              party: [{ spec: { t: foe.entity.typeId, lv: 30, moves: ["tackle", "ember", "growl"] }, down: false, out: true },
                      ...bench.map((n) => ({ spec: { t: mon(n).entity.typeId, lv: 30, moves: ["vinewhip", "growl"], nature: "adamant", ivs: { atk: 31 }, evs: { atk: 252 } }, down: false }))],
              ...extra };
    return b;
}

// --- what an actor is shown ----------------------------------------------------------------------------------------------
{
    const b = teamBattle("Charmander", ["Bulbasaur"], "Bulbasaur");
    const view = M.apiBattleView(b, b.foe);
    const ember = view.self.moves.find((m) => m.id === "ember");
    check("the view: the trainer's Pokemon, its moves with the core's damage estimate and effectiveness against each opponent",
        view.self.species === b.foe.entity.typeId && view.self.hp === b.foe.hp && ember.against[0].effectiveness === 2 && ember.against[0].damage > 0 && ember.stab === 1.5
        && ember.usable && view.self.moves.find((m) => m.id === "growl").against[0].damage === 0, JSON.stringify(ember));
    check("the view: the player's Pokemon out, its stats, stages, status and moves", view.opponents.length === 1 && view.opponents[0].types.includes("grass")
        && view.opponents[0].stats.atk > 0 && view.opponents[0].stages.atk === 0 && view.opponents[0].moves[0].id === "tackle", JSON.stringify(view.opponents[0]).slice(0, 300));
    check("the view: the bench, at its level with its nature, IVs and EVs, and what it will come in with", view.bench.length === 1 && view.bench[0].index === 1
        && view.bench[0].stats.atk > view.bench[0].stats.spa && view.bench[0].hp === view.bench[0].maxHp && view.bench[0].moves[0].type === "grass", JSON.stringify(view.bench[0]));
    check("the view: the format, the trainer's own data, the field and each side's conditions", view.format === "singles" && view.trainer.data.leader === "brock"
        && view.field.weather === null && typeof view.field.own === "object" && view.turnsOut === 1 && view.battle === "player@1", JSON.stringify(view.field));
    b.foe.confused = 2; b.foe.sub = 10;
    check("the view: volatile conditions by name, and whether it is trapped or grounded", JSON.stringify(M.apiBattleView(b, b.foe).self.volatiles) === '["confused","substitute"]'
        && view.self.grounded === true && view.self.trapped === false);
    check("the view is plain JSON", (() => { try { return JSON.stringify(JSON.parse(JSON.stringify(view))) === JSON.stringify(view); } catch (e) { return false; } })());
}

// --- asked with the player, answered as the engine's action ---------------------------------------------------------------
{
    const plain = teamBattle("Charmander", ["Bulbasaur"], "Bulbasaur", { actor: undefined });
    check("a battle with no actor asks nothing (nothing waits on it)", M.askActor(plain) === null);

    const b = teamBattle("Charmander", ["Bulbasaur"], "Bulbasaur");
    actor.choose = { move: "ember" }; actor.shown.length = 0;
    await M.askActor(b);
    check("battle.choose is asked for the trainer's Pokemon out, with the view", actor.shown.length === 1 && actor.shown[0][0] === "battle.choose" && actor.shown[0][1].self.species === b.foe.entity.typeId);
    const m = M.gymFoeAction(b);
    check("the actor's move is the trainer's move", m?.id === "ember" && b.gym.turns === 1, m?.id);

    actor.choose = { switch: 1 };
    await M.askActor(b);
    const s = M.gymFoeAction(b);
    check("the actor's switch goes before any move, to the party member it named", s?.gymSwitch && s.to === 1 && s.priority > 5, JSON.stringify(s));

    b.foe.hp = 5; b.log.length = 0;
    actor.choose = { item: "cobblemon:super_potion" };
    await M.askActor(b);
    const item = M.gymFoeAction(b);
    check("the actor's medicine heals the trainer's Pokemon by MEDICINE's amount, and is said", item?.name === "(item)" && b.foe.hp === Math.min(b.foe.stats.hp, 65)
        && b.log.some((l) => l.includes("Test used a") && l.includes("Super Potion")), `${b.foe.hp} ${b.log.join(" | ")}`);

    for (const [answer, why] of [[{ move: "hyperbeam" }, "a move it does not know"], [{ switch: 0 }, "a switch to the one out"], [{ item: "cobblemon:revive" }, "a revive on one standing"], [null, "no answer"]]) {
        actor.choose = answer;
        await M.askActor(b);
        const a = M.gymFoeAction(b);
        check(`StrongBattleAI chooses when the actor gives ${why}`, a && !a.gymSwitch && a.name !== "(item)" && b.foe.moves.includes(a), JSON.stringify(answer));
    }
    actor.choose = { move: "ember" };
    b.foe.mustRecharge = true; actor.shown.length = 0;
    await M.askActor(b);
    check("a trainer's Pokemon that must recharge is not asked about", actor.shown.length === 0);
    b.foe.mustRecharge = false;
}

// --- an actor that is gone --------------------------------------------------------------------------------------------------
{
    const b = teamBattle("Charmander", ["Bulbasaur"], "Bulbasaur", { actor: "no_such_addon" });
    const warn = console.warn; let warned = 0; console.warn = () => warned++;
    try { await M.askActor(b); await M.askActor(b); } finally { console.warn = warn; }
    const a = M.gymFoeAction(b);
    check("an actor that is not there leaves the turn to StrongBattleAI, warned once a battle", warned === 1 && b.foe.moves.includes(a), String(warned));
}

// --- battle.next ----------------------------------------------------------------------------------------------------------------
{
    const b = teamBattle("Charmander", ["Bulbasaur", "Squirtle"], "Bulbasaur");
    actor.next = { switch: 2 }; actor.shown.length = 0;
    b.foe.hp = 0; M.holdBattle(b);   // a battle under way, as the engine keeps it
    const coming = M.gymNextPokemon(b);
    check("after a faint, a trainer with Pokemon left says one is coming at once", coming === true && b.gym.party[0].down);
    await settle(); await settle();
    const asked = actor.shown.find(([op]) => op === "battle.next");
    check("battle.next is asked, with the reason and the party indexes it may pick", asked && asked[1].reason === "faint" && JSON.stringify(asked[1].choices) === "[1,2]", JSON.stringify(asked?.[1]?.choices));
    check("the one the actor named is sent in", b.gym.at === 2, String(b.gym.at));
    flush();

    const c = teamBattle("Charmander", ["Bulbasaur", "Squirtle"], "Bulbasaur");
    actor.next = { switch: 0 };   // the one fainted: not a choice
    c.foe.hp = 0; M.holdBattle(c);
    M.gymNextPokemon(c);
    await settle(); await settle();
    check("an index it may not pick leaves the pick to StrongBattleAI's best matchup", c.gym.at === 1 || c.gym.at === 2, String(c.gym.at));
    flush();
}

// --- battle.start, battle.ended and the type chart ----------------------------------------------------------------------------
{
    const fails = async (args, code) => { try { await core.request("test_actor", "battle.start", args); return false; } catch (e) { return e.code === code; } };
    check("battle.start: an unknown player is not found", await fails({ player: "nobody", team: [{ species: "pikachu" }], trainer: { entity: "x" } }, "not_found"));
    const spec = M.apiTeamSpec({ species: "cobblemon:pikachu", level: 25, moves: ["thunderbolt", "nosuchmove"], ability: "lightningrod", nature: "timid", heldItem: "cobblemon:light_ball", gender: "female", shiny: true });
    check("battle.start's team specs: a species by name, its level, known moves, ability, nature, held item, gender and shininess",
        spec.t === "cobblemon:p0025_pikachu" && spec.lv === 25 && JSON.stringify(spec.moves) === '["thunderbolt"]' && spec.ability === "lightningrod" && spec.nature === "timid"
        && spec.held === "cobblemon:light_ball" && spec.female && spec.shiny, JSON.stringify(spec));
    const learnt = M.apiTeamSpec({ species: "cobblemon:p0004_charmander", level: 20 });
    check("battle.start's team specs: no moves given, the ones it knows at its level", learnt.moves.length > 0 && learnt.moves.every((m) => D.MOVES[m]), JSON.stringify(learnt.moves));
    check("battle.start's team specs: an unknown species is refused", (() => { try { M.apiTeamSpec({ species: "notamon" }); return false; } catch (e) { return e.code === "bad_args"; } })());

    const b = teamBattle("Charmander", ["Bulbasaur"], "Bulbasaur");
    const result = M.apiBattleResult(b);
    check("battle.ended carries the trainer: its name, entity, actor and data", result.kind === "npc" && result.trainer?.actor === "test_actor" && result.trainer.data.leader === "brock"
        && result.trainer.entity === "npc-1", JSON.stringify(result.trainer));
    check("a wild battle's battle.ended has no trainer", M.apiBattleResult(battle(mon("Pikachu"), mon("Eevee"))).trainer === null);

    const chart = await core.request("test_actor", "type.chart", {});
    check("type.chart: every type against every type", chart.chart.fire.grass === 2 && chart.chart.water.fire === 2 && chart.chart.normal.ghost === 0 && chart.types.length >= 18,
        JSON.stringify(chart.types));
}

{
    // the cobblemon_api.level_cap score: an add-on sets it, the core caps experience at it; out of 1 to 99, no cap
    const board = world.scoreboard, objective = board.getObjective("cobblemon_api.level_cap") ?? board.addObjective("cobblemon_api.level_cap", "Level cap");
    const p = { id: "cap-player", name: "Cap", sendMessage() { }, playSound() { }, location: { x: 0, y: 0, z: 0 }, getComponent: () => ({ container: { size: 0, addItem() { } } }), onScreenDisplay: { setActionBar() { } } };
    check("no score, no cap", M.levelCapOf(p) === 100, String(M.levelCapOf(p)));
    objective.setScore(p, 20);
    check("a score of 20 is a cap of 20", M.levelCapOf(p) === 20, String(M.levelCapOf(p)));
    const a = mon("Raticate", { level: 19 }), b = battle(a, mon("Pidgey", { level: 5 }), { player: p });
    M.gainExperience(b, a, null, 50000);
    check("experience stops at the score's level", a.level === 20 && (M.prop(a.entity, "cobblemon:exp") ?? 0) === M.expFor("medium_fast", 20), `Lv ${a.level}`);
    objective.setScore(p, 0);
    check("a score of 0 is no cap", M.levelCapOf(p) === 100, String(M.levelCapOf(p)));
    objective.removeParticipant(p);
}

// --- battle.start's party, battle.end, hud.toast, pokemon.edit's status (what Trainer Battle asks of the core) ------------
{
    const getPlayers = world.getPlayers, titles = [];
    const p = { id: "swap-player", name: "Swapper", isValid: true, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getDynamicProperty() { }, setDynamicProperty() { }, getComponent: () => undefined, sendMessage() { }, playSound() { },
        getViewDirection: () => ({ x: 0, y: 0, z: 1 }), onScreenDisplay: { setTitle: (t) => titles.push(t), setActionBar() { } } };
    world.getPlayers = () => [p];
    try {
        const id = (name) => Object.keys(D.POKEMON).find((k) => D.POKEMON[k].name === name);
        M.partyOf(p.id).push({ pid: "own-1", rec: { t: id("Charmander"), v: 0, lv: 12, xp: 900, hp: 0.4, k: { "cobblemon:status": JSON.stringify({ s: "brn", left: 100 }) } }, out: null },
            { pid: "own-2", rec: { t: id("Pidgey"), v: 0, lv: 7, f: true, k: {} }, out: null });
        const fails = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
        const flat = M.apiPartyRecords(p, { level: 50 });
        check("party { level }: the player's party cloned at that level, healed, the status gone", flat.length === 2 && flat.every((r) => r.lv === 50 && r.hp === 1 && !r.f && !r.k["cobblemon:status"])
            && flat[0].xp === M.expFor(D.POKEMON[id("Charmander")].expGroup, 50) && M.partyOf(p.id)[0].rec.lv === 12, JSON.stringify(flat[0]));
        const rentals = M.apiPartyRecords(p, { team: [{ species: "cobblemon:pikachu", level: 50, moves: ["thunderbolt"], nature: "timid", ivs: { spe: 31 } }] });
        check("party { team }: the specs as records at their levels", rentals.length === 1 && rentals[0].t === id("Pikachu") && rentals[0].lv === 50 && rentals[0].mv === '["thunderbolt"]'
            && rentals[0].k["cobblemon:nature"] === "timid", JSON.stringify(rentals[0]));
        check("party: neither, both, or seven is refused", fails(() => M.apiPartyRecords(p, {}), "bad_args") && fails(() => M.apiPartyRecords(p, { level: 50, team: [] }), "bad_args")
            && fails(() => M.apiPartyRecords(p, { team: Array(7).fill({ species: "cobblemon:pikachu" }) }), "bad_args") && fails(() => M.apiPartyRecords(p, { level: 101 }), "bad_args"));
        check("the clones swap in", M.swapPartyIn(p, flat) && M.partyOf(p.id).length === 2 && M.partyOf(p.id).every((s) => s.rec.lv === 50 && s.pid.startsWith("tb")));
        check("only once", !M.swapPartyIn(p, rentals));
        const shown = await core.request("test_actor", "party.get", { player: p.id });
        check("party.get says they are rentals", shown.length === 2 && shown.every((s) => s.rental && s.level === 50), JSON.stringify(shown));
        M.swapPartyOut(p.id);
        const back = await core.request("test_actor", "party.get", { player: p.id });
        check("and the player's own party comes back as it was", back.length === 2 && back[0].pid === "own-1" && back[0].level === 12 && back[1].fainted && !back[0].rental, JSON.stringify(back));
        const standIn = M.trainerStandIn(p);
        check("a trainer with no entity stands 4 blocks ahead of the player", standIn.isValid && standIn.standIn && standIn.location.z === 4 && standIn.dimension === p.dimension);

        const refused = async (op, args, from = "test_actor") => { try { await core.request(from, op, args); return null; } catch (e) { return e.code; } };
        check("battle.end: no battle is not found", await refused("battle.end", { player: p.id }) === "not_found");
        await core.request("test_actor", "hud.toast", { player: p.id, icon: "textures/items/apple", title: "Advancement Made!", description: "My Queen", ticks: 100 });
        check("hud.toast puts the toast on the player's HUD", titles.some((t) => t.startsWith("cbm:toasty") && t.includes("Advancement Made!") && t.includes("My Queen")), JSON.stringify(titles));
        check("hud.toast: an unknown player is not found", await refused("hud.toast", { player: "nobody", title: "x" }) === "not_found");

        const vulpix = mon("Vulpix", { level: 10 }).entity, getEntity = world.getEntity;
        vulpix.setDynamicProperty("cobblemon:owner", p.id);
        world.getEntity = (x) => (x === vulpix.id ? vulpix : getEntity(x));
        try {
            await core.request("test_actor", "pokemon.edit", { entity: vulpix.id, set: { status: "par" } });
            check("pokemon.edit's status: set, as a battle leaves it", M.statusOf(vulpix) === "par");
            await core.request("test_actor", "pokemon.edit", { entity: vulpix.id, set: { status: null } });
            check("and cleared with null", M.statusOf(vulpix) === undefined);
            check("an unknown status is refused", await refused("pokemon.edit", { entity: vulpix.id, set: { status: "sick" } }) === "bad_args");
        } finally { world.getEntity = getEntity; }
    } finally { world.getPlayers = getPlayers; M.partyOf(p.id).length = 0; }
}
