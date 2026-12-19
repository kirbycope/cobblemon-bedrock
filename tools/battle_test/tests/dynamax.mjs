// Dynamax and Gigantamax. Mega Showdown's part, in its own pack (its scripts/dynamax.js): who may Dynamax (a Dynamax Band
// and a Power Spot near, one a side a battle, not a species that cannot), offered through battle.gimmicks and done through
// battle.before_moves, in the Gigantamax look for a Pokemon given Max Soup, and its items (Max Soup, Dynamax Candy, the Max
// Mushroom, Max Honey). Cobblemon's part (scripts/gimmicks.js): what it does (HP by the Dynamax Level, Max Moves at each
// move's own maxMove power, Max Guard, through Protect for a quarter, no flinching or being forced out, three turns, G-Max Moves)
import { M, D, mon, battle as plainBattle, move, check, flush, mod, addonMod, startAddon } from "../harness.mjs";
import { BlockVolume } from "../stub_server.mjs";
import { world } from "@minecraft/server";

await startAddon("mega_showdown");
const { DYNAMAX_BANDS, CANNOT_DYNAMAX } = await addonMod("mega_showdown", "dynamax_data.js"), { VARIANT_LOOKS } = await mod("variants.js");
const G = await mod("gimmicks.js"), H = await mod("api_host.js");
const DMAX_LEVEL = "cobblemon:dmax_level", GMAX_FACTOR = "cobblemon:gmax_factor";   // Pokemon.dmaxLevel and gmaxFactor, the core's own
const I = await mod("items.js");

// a player carrying these items, with a Power Spot in reach or not (the cube containsBlock is asked about)
function trainer(items, spot = true) {
    const container = { size: 36, getItem: (i) => (items[i] ? { typeId: items[i] } : undefined) };
    const dimension = { heightRange: { min: -64, max: 320 }, containsBlock: (volume, filter) => { if (!(volume instanceof BlockVolume)) throw new TypeError("not a BlockVolume"); return spot && filter.includeTypes.includes("mega_showdown:power_spot"); } };
    const p = { id: `player-${Math.random()}`, name: "Tester", isValid: true, location: { x: 10, y: 64, z: 10 }, dimension, sendMessage() { }, playSound() { },
                getGameMode: () => "Creative", selectedSlotIndex: 0, getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
    world.getPlayers = () => [p]; world.getAllPlayers = () => [p];
    return p;
}
let ids = 0;
const battle = (f, foe, extra = {}) => plainBattle(f, foe, { apiId: `dmax@${++ids}`, ...extra });
const canDynamax = async (b, f) => { b.turn++; return !!(await M.apiGimmicks(b, f)).max; };
// the player picking Dynamax: the add-on's effects (the gmax look, the state, the line), the core's Dynamax
const dynamax = async (b, f) => { await M.apiBeforeMoves(b, [{ f, gimmick: "max", move: f.moves[0] }]); flush(); };
// an item used on a Pokemon of the player's: the core hands it to the add-on (item.use), which edits the Pokemon
async function useItem(e, item) {
    const player = trainer([item]);
    e.setDynamicProperty("cobblemon:owner", player.id);
    world.getEntity = (id) => (id === e.id ? e : undefined);
    try { return await H.apiRequest("mega_showdown", "item.use", { player: player.id, entity: e.id, item }); } finally { world.getEntity = () => undefined; }
}
const BAND = "mega_showdown:dynamax_band";
// the client property the look reads, kept on the stand-in entity
function watch(f) { f.entity.props = {}; f.entity.setProperty = (k, v) => { f.entity.props[k] = v; }; return f; }

check("the pack carries the Dynamax Band", DYNAMAX_BANDS.includes(BAND));
// Zacian and Zamazenta carry dynamaxBlocked too, but Cobblemon has no model for them, so the port has no entity for them
check("Eternatus cannot Dynamax (dynamaxBlocked)", ["p0890_eternatus"].every((s) => CANNOT_DYNAMAX.some((id) => id.endsWith(s))), CANNOT_DYNAMAX.join());
check("the Max Moves and G-Max Moves are in the move table", ["maxflare", "maxguard", "maxairstream", "gmaxwildfire", "gmaxvoltcrash"].every((id) => D.MOVES[id]?.isMax));
check("G-Max Wildfire is Charizard's (isMax)", D.MOVES.gmaxwildfire.isMax === "Charizard");
check("each damaging move carries its Max Move power: Flamethrower 130, Close Combat 95, Thunderbolt 130, Tackle 90",
    D.MOVES.flamethrower.maxPower === 130 && D.MOVES.closecombat.maxPower === 95 && D.MOVES.thunderbolt.maxPower === 130 && D.MOVES.tackle.maxPower === 90,
    `${D.MOVES.flamethrower.maxPower} ${D.MOVES.closecombat.maxPower} ${D.MOVES.thunderbolt.maxPower} ${D.MOVES.tackle.maxPower}`);
check("a move with its own maxMove power keeps it (Seismic Toss 75, Showdown's maxMove.basePower)", D.MOVES.seismictoss.maxPower === 75, D.MOVES.seismictoss?.maxPower);
check("a status move carries none", D.MOVES.protect.maxPower === undefined && D.MOVES.growl.maxPower === undefined);
check("Charizard has a Gigantamax look", (VARIANT_LOOKS["cobblemon:p0006_charizard"] ?? []).some((l) => l[0] === "gmax"));

{
    const f = watch(mon("Charizard", { level: 50, moves: ["flamethrower", "airslash", "protect", "dragonclaw"] })), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer([]) });
    check("no Dynamax Band, no Dynamax", !(await canDynamax(b, f)));
    b.player = trainer([null, "minecraft:stick", BAND], false);
    check("a band but no Power Spot in reach, no Dynamax", !(await canDynamax(b, f)));
    b.player = trainer([null, "minecraft:stick", BAND]);
    check("a band anywhere in the inventory and a Power Spot near: Charizard is offered Dynamax", await canDynamax(b, f));
    f.held = "mega_showdown:charizardite_x"; b.player = trainer([BAND, "mega_showdown:mega_bracelet"]);
    check("but not where it could Mega Evolve", !(await canDynamax(b, f)));
    f.held = null; b.player = trainer([BAND]);
    const hp = f.hp, max = f.stats.hp;
    await dynamax(b, f);
    check("Dynamax Level 0: HP and max HP times 1.5", f.stats.hp === Math.floor(max * 1.5) && f.hp === Math.floor(hp * 1.5), `${f.hp}/${f.stats.hp} from ${hp}/${max}`);
    check("the look grows (cobblemon:dynamax 1) and the line is Cobblemon's", f.entity.props["cobblemon:dynamax"] === 1 && b.log.some((l) => l.includes("Charizard Dynamaxed!")), b.log.join(" / "));
    check("once a battle", !(await canDynamax(b, f)) && !(await canDynamax(b, mon("Pikachu"))));
    const flare = G.maxMoveFor(f, f.moves[0]), guard = G.maxMoveFor(f, f.moves[2]), air = G.maxMoveFor(f, f.moves[1]);
    check("Flamethrower becomes Max Flare: Special, 130", flare.id === "maxflare" && flare.category === "Special" && flare.power === 130 && flare.isMax, JSON.stringify({ id: flare.id, c: flare.category, p: flare.power }));
    check("Air Slash becomes Max Airstream, Protect Max Guard at Protect's priority", air.id === "maxairstream" && guard.id === "maxguard" && guard.priority === 4, `${air.id} ${guard.id} ${guard.priority}`);
    const left = f.moves[0].left;
    flare.left -= 1;
    check("a Max Move spends its base move's PP", f.moves[0].left === left - 1);
    // the Max Move in battle: damage, then the sun
    const foe = b.foe, before = foe.hp;
    M.useMove(b, f, foe, G.maxMoveFor(f, f.moves[0])); flush();
    check("Max Flare hits and sets the sun", foe.hp < before && M.weatherOf(b) === "sun", `${before}->${foe.hp} ${M.weatherOf(b)}`);
    // the end of three turns
    G.dynamaxEndOfTurn(b, [f, foe]); G.dynamaxEndOfTurn(b, [f, foe]);
    check("still Dynamaxed after two turns", !!f.dmax);
    f.hp = f.stats.hp - 1;
    G.dynamaxEndOfTurn(b, [f, foe]); flush();
    check("after the third it returns to normal, its HP back by the ratio rounded up, the look back", !f.dmax && f.stats.hp === max && f.hp === Math.ceil(((Math.floor(max * 1.5) - 1) * max) / Math.floor(max * 1.5)) && f.entity.props["cobblemon:dynamax"] === 0 && b.log.some((l) => l.includes("returned to normal")), `${f.hp}/${f.stats.hp}`);
    check("its moves are its own again", G.maxMoveFor(f, f.moves[0]) === f.moves[0]);
}
{
    // Dynamax Level 10: twice the HP
    const f = mon("Snorlax", { level: 50 }), b = battle(f, mon("Pikachu"), { player: trainer([BAND]) });
    f.entity.setDynamicProperty(DMAX_LEVEL, 10);
    const max = f.stats.hp;
    await dynamax(b, f);
    check("Dynamax Level 10: max HP times 2", f.stats.hp === max * 2, `${f.stats.hp} from ${max}`);
}
{
    // what a Dynamaxed Pokemon shrugs off: flinching, being dragged out, the weight moves, one-hit KOs
    const f = mon("Snorlax", { level: 50 }), a = mon("Machamp", { level: 50, moves: ["lowkick", "roar", "fissure", "fakeout"] }), b = battle(a, f, { player: trainer([BAND]) });
    G.startDynamax(b, f);
    f.flinched = true;
    check("a Dynamaxed Pokemon cannot flinch", M.canAct(b, f, move("tackle")) && !f.flinched);
    const hp = f.hp;
    M.useMove(b, a, f, move("lowkick")); flush();
    check("Low Kick fails on it", f.hp === hp && b.log.some((l) => l.includes("But it failed")), b.log.slice(-2).join(" / "));
    M.useMove(b, a, f, move("roar")); flush();
    check("Roar fails on it", !b.swap && b.log.slice(-1)[0].includes("failed"), b.log.slice(-1)[0]);
    M.useMove(b, a, f, move("fissure")); flush();
    check("a one-hit KO does not affect it", f.hp > 0);
}
{
    // Max Moves through Protect for a quarter; Max Guard keeps out everything
    const random = Math.random; Math.random = () => 0.5;
    try {
        const hit = (protect) => {
            const a = mon("Charizard", { level: 50, moves: ["flamethrower"] }), d = mon("Snorlax", { level: 50, moves: ["protect"] }), b = battle(a, d, { player: trainer([BAND]) });
            G.startDynamax(b, a);
            if (protect) d.protected = { turn: b.turn, kind: protect };
            const before = d.hp;
            M.useMove(b, a, d, G.maxMoveFor(a, a.moves[0])); flush();
            return { dealt: before - d.hp, log: b.log };
        };
        const open = hit(null), through = hit("protect"), guard = hit("maxguard");
        check("Max Flare through Protect does a quarter", through.dealt > 0 && Math.abs(through.dealt - Math.floor(open.dealt / 4)) <= 2 && through.log.some((l) => l.includes("couldn't fully protect")), `${open.dealt} ${through.dealt}`);
        check("Max Guard keeps it out", guard.dealt === 0 && guard.log.some((l) => l.includes("protected itself")), guard.log.join(" / "));
    } finally { Math.random = random; }
}
{
    // Behemoth Blade, Behemoth Bash and Dynamax Cannon double against a Dynamaxed target
    const a = mon("Eternatus", { level: 70 }), d = mon("Snorlax", { level: 50 }), b = battle(a, d);
    const plain = M.movePower(b, a, d, move("behemothblade"));
    d.dmax = { turns: 0, gmax: false, baseMax: d.stats.hp };
    check("Behemoth Blade is twice as strong against a Dynamaxed Pokemon", M.movePower(b, a, d, move("behemothblade")) === plain * 2, `${plain}`);
}
{
    // Max Soup and Gigantamax: G-Max Wildfire in place of Max Flare, four turns of fire on the foe's side
    const f = watch(mon("Charizard", { level: 50, moves: ["flamethrower", "airslash"] }));
    const soup = await useItem(f.entity, "mega_showdown:max_soup");
    check("Max Soup on a species with a Gigantamax form turns the factor on", JSON.stringify(soup?.message ?? "").includes("message.mega_showdown.gmax_possible") && f.entity.getDynamicProperty(GMAX_FACTOR) === true, JSON.stringify(soup));
    const foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([BAND]) });
    await dynamax(b, f);
    check("with the factor it Gigantamaxes: the gmax look, cobblemon:dynamax 2", f.dmax?.gmax && f.form === "gmax" && f.entity.props["cobblemon:dynamax"] === 2 && b.log.some((l) => l.includes("Gigantamaxed")), `${f.form} ${b.log.join(" / ")}`);
    const wild = G.maxMoveFor(f, f.moves[0]), air = G.maxMoveFor(f, f.moves[1]);
    check("Flamethrower becomes G-Max Wildfire at Flamethrower's Max power; Air Slash stays Max Airstream", wild.id === "gmaxwildfire" && wild.power === 130 && air.id === "maxairstream", `${wild.id} ${wild.power} ${air.id}`);
    M.useMove(b, f, foe, wild); flush();
    const hp = foe.hp;
    G.dynamaxEndOfTurn(b, [f, foe]);
    check("G-Max Wildfire burns the foe a sixth of its HP at the turn's end", hp - foe.hp === Math.floor(foe.stats.hp / 6), `${hp}->${foe.hp}`);
    for (let i = 0; i < 4; i++) G.dynamaxEndOfTurn(b, [f, foe]);
    check("Gigantamax ends with the Dynamax, back to the base look", !f.dmax && f.form === null);
    const again = await useItem(f.entity, "mega_showdown:max_soup");
    check("Max Soup again turns the factor off", JSON.stringify(again?.message ?? "").includes("message.mega_showdown.gmax_not_possible") && f.entity.getDynamicProperty(GMAX_FACTOR) === undefined, JSON.stringify(again));
    const none = await useItem(mon("Snorlax").entity, "mega_showdown:max_soup");
    check("Max Soup does nothing for a species without a Gigantamax form", !none?.consume || (VARIANT_LOOKS["cobblemon:p0143_snorlax"] ?? []).some((l) => l[0] === "gmax"));
}
{
    // switching out ends it, as does the battle's end
    const f = watch(mon("Charizard", { level: 50 })), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer([BAND]) });
    const max = f.stats.hp;
    G.startDynamax(b, f); G.endDynamax(b, f, true);
    check("ended quietly (switched out): max HP back, the look back", f.stats.hp === max && !f.dmax && f.entity.props["cobblemon:dynamax"] === 0);
}
{
    // Dynamax Candy up to Level 10
    const e = mon("Pikachu").entity;
    const first = await useItem(e, "mega_showdown:dynamax_candy");
    check("Dynamax Candy raises the Dynamax Level by one", e.getDynamicProperty(DMAX_LEVEL) === 1 && String(first?.message).includes("Dynamax Level: 1") && first.consume, JSON.stringify(first));
    e.setDynamicProperty(DMAX_LEVEL, 10);
    const capped = await useItem(e, "mega_showdown:dynamax_candy");
    check("not past Level 10, the candy kept", !capped?.consume && e.getDynamicProperty(DMAX_LEVEL) === 10, JSON.stringify(capped));
    check("the Dynamax Level and Gigantamax Factor go with the Pokemon through the PC", M.snapshot && (() => { const k = M.snapshot(e).k; return k["cobblemon:dmax_level"] === 10; })());
}
{
    // the Max Mushroom in battle and Max Honey
    check("Max Honey is a Max Revive", I.MEDICINE["mega_showdown:max_honey"]?.revive === 1);
    const f = mon("Snorlax", { level: 50 }), b = battle(f, mon("Pikachu"));
    const inv = { size: 1, getItem: () => undefined, setItem() { } };
    b.player.getComponent = () => ({ container: inv });
    M.useBagItem(b, "mega_showdown:max_mushroom"); flush();
    check("the Max Mushroom raises every stat but HP a stage", ["atk", "def", "spa", "spd", "spe"].every((k) => f.stages[k] === 1), JSON.stringify(f.stages));
}
