// Cobblemon Trainer Battle, an add-on in its own packs (development_*_packs/cobblemontrainerbattle, GPL-3.0): the presets
// the cut wrote, a battle's checks and levels, the battle.start it asks for (the core's stand-in, the swapped party), its
// Gen5 and random AI as battle.choose and battle.next answers (ai.js), the end of a battle (history, advancements, token,
// commands), fleeing, the rental Pokemon, the status a trainer's hit gives through pokemon.edit, the seekers' lore and
// what port.py writes for the entities
import { D, check, mod, addonMod, startAddon, flush, textOf } from "../harness.mjs";
import { world } from "../stub_server.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/cobblemontrainerbattle/${name}`) : addonMod("cobblemontrainerbattle", name));
await startAddon("cobblemontrainerbattle");
const T = await own("trainerbattle.js");
const AI = await own("ai.js");
const XM = await own("main.js");
const host = await mod("api_host.js");
const { TB_TRAINERS, TB_SKINS, TB_TICKETS, TB_SEEKERS, TB_ADVANCEMENTS } = await own("trainerbattle_data.js");
await XM.welcome.done;
const root = new URL("../../../", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf-8"));
const BP = "development_behavior_packs/cobblemontrainerbattle", RP = "development_resource_packs/cobblemontrainerbattle";

// --- the presets ----------------------------------------------------------------------------------------------------------
const ids = Object.keys(TB_TRAINERS);
check("tb: 3559 presets, each with a team of Pokemon the core has", ids.length === 3559
    && ids.every((id) => TB_TRAINERS[id].m.every((m) => D.POKEMON[m[0]] && Number.isInteger(m[1]))), ids.length);
check("tb: each preset's skin is one of the skins", ids.every((id) => TB_SKINS[TB_TRAINERS[id].x ?? 0]) && TB_SKINS.length === 66);
check("tb: tickets name presets that exist", Object.values(TB_TICKETS).every((id) => TB_TRAINERS[id]) && Object.keys(TB_TICKETS).length > 0);
check("tb: six VS Seekers, each with its group", Object.keys(TB_SEEKERS).length === 6 && Object.values(TB_SEEKERS).every(([name, prefix]) => name && prefix !== undefined)
    && TB_SEEKERS["cobblemontrainerbattle:red_vs_seeker"][1] === "radicalred/");
{
    const all = new Set(TB_ADVANCEMENTS.map((a) => a[0]));
    check("tb: 69 advancements in one tree under root", TB_ADVANCEMENTS.length === 69
        && TB_ADVANCEMENTS.every((a) => (a[0] === "root" ? a[1] === null : all.has(a[1])))
        && TB_ADVANCEMENTS.every((a) => !a[6] || TB_TRAINERS[a[6]]));
}
check("tb: a preset with no display name is called by its full identifier, as the mod does",
    T.trainerName("radicalred/leader_brock") === "cobblemontrainerbattle:radicalred/leader_brock"
    && T.trainerName("cobblemontrainerbattle:entity/champion_cynthia") === TB_TRAINERS["entity/champion_cynthia"].n);
check("tb: Brock's Alolan Geodude keeps its form", TB_TRAINERS["radicalred/leader_brock"].m.some((m) => m[0] === "cobblemon:p0074_geodude" && /alola/i.test(m[10] ?? "")),
    JSON.stringify(TB_TRAINERS["radicalred/leader_brock"].m.map((m) => [m[0], m[10]])));

// --- a stand-in core: the API answers this pack asks for, and the world it reads --------------------------------------------
const asked = [], said = [], commands = [];
const parties = new Map();   // player id -> pokemon.get answers
let startFails = null;
const answers = {
    "party.get": ({ player }) => (parties.get(player) ?? []).map((p) => ({ pid: p.pid, rental: false })),
    "pokemon.get": ({ owner, pid }) => { const p = (parties.get(owner) ?? []).find((x) => x.pid === pid); if (!p) throw Object.assign(new Error("no"), { code: "not_found" }); return { ...p }; },
    "species.get": ({ species }) => ({ types: D.POKEMON[species]?.types ?? [], labels: D.POKEMON[species]?.labels ?? [], abilities: [D.POKEMON[species]?.ability].filter(Boolean) }),
    "battle.start": () => { if (startFails) throw startFails; return { battle: "b1" }; },
    "move.get": ({ moves }) => ({ moves: Object.fromEntries(moves.filter((m) => D.MOVES[m]).map((m) => [m, { name: D.MOVES[m].name }])) }),
};
const fake = { id: "cobblemontrainerbattle", request: async (op, args) => { asked.push([op, args]); const a = answers[op]; return typeof a === "function" ? a(args) : a ?? null; } };
T.init(fake);
const askedFor = (op) => asked.filter(([o]) => o === op).map(([, a]) => a);
const getPlayers = world.getPlayers, getEntity = world.getEntity, getDimension = world.getDimension, sendMessage = world.sendMessage;
let players = [];
world.getPlayers = () => players;
world.getEntity = () => undefined;
world.getDimension = () => ({ runCommand: (c) => commands.push(c) });
world.sendMessage = (t) => said.push(textOf(t));
const CHAR = "cobblemon:p0006_charizard", PIKA = "cobblemon:p0025_pikachu", MEW = "cobblemon:p0151_mew";
let pids = 0;
const member = (t, level, extra = {}) => ({ pid: `pid${++pids}`, species: t, level, fainted: false, status: null, moves: ["tackle"], ability: D.POKEMON[t].ability, ...extra });
function player(id = "p", party = []) {
    const props = new Map();
    parties.set(id, party);
    const p = { id, name: id === "p" ? "Ash" : "Gary Oak", isValid: true, said: [], location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getViewDirection: () => ({ x: 0, y: 0, z: 1 }), getDynamicProperty: (k) => props.get(k), getDynamicPropertyIds: () => [...props.keys()],
        setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), sendMessage(t) { this.said.push(textOf(t)); } };
    players = [...players.filter((x) => x.id !== id), p];
    return p;
}
const reset = () => { asked.length = said.length = commands.length = 0; startFails = null; };
const lastStart = () => askedFor("battle.start").at(-1);
// battle.ended as the core sends it for a battle this pack started
const ended = (p, won, start = lastStart()) => T.battleEnded({ players: [p.id], winners: won ? [p.id] : [], trainer: { actor: "cobblemontrainerbattle", data: start.trainer.data } });

// --- starting a battle: AbstractPokemonBattle's checks in order, then battle.start --------------------------------------------
{
    reset();
    const ash = player("p", [member(CHAR, 50)]);
    check("tb: an unknown trainer is refused", await T.startTrainerBattle(ash, "nobody/nowhere") === false && ash.said.at(-1).includes("Unknown trainer"));
    const brock = TB_TRAINERS["radicalred/leader_brock"];
    check("tb: a normal battle: battle.start with the trainer's team at the preset's own levels, this pack its actor, Gen5, the core's stand-in",
        await T.startTrainerBattle(ash, "radicalred/leader_brock") === true && lastStart().team.map((s) => s.level).join() === brock.m.map((m) => m[1]).join()
        && lastStart().trainer.actor === "cobblemontrainerbattle" && lastStart().trainer.data.ai === "gen5" && lastStart().trainer.data.tb.id === "radicalred/leader_brock"
        && lastStart().trainer.entity === undefined && lastStart().party === undefined && lastStart().trainer.format === (brock.f === "double" ? "doubles" : "singles"),
        JSON.stringify(lastStart()?.trainer));
    check("tb: the preset's zero IVs and EVs are kept as zero", lastStart().team.every((s) => Object.values(s.ivs).every((v) => v === 0)) || brock.m.some((m) => m[5] !== 0));
    check("tb: a second battle while in one is refused", await T.startTrainerBattle(ash, "radicalred/leader_brock") === false && ash.said.at(-1).includes("already in another"));
    ended(ash, false);
    startFails = Object.assign(new Error("that player is in a battle"), { code: "busy" });
    check("tb: the core's busy is the mod's message", await T.startTrainerBattle(ash, "radicalred/leader_brock") === false && ash.said.at(-1).includes("already in another"));
    startFails = null;
}
{
    reset();
    const ash = player("p", [member(CHAR, 37), member(PIKA, 12)]);
    const rel = "entity/champion_cynthia";
    await T.startTrainerBattle(ash, rel);
    check("tb: a relative battle: the player's highest level plus the preset's", lastStart().team.map((s) => s.level).join() === TB_TRAINERS[rel].m.map((m) => Math.min(100, Math.max(1, 37 + m[1]))).join(),
        JSON.stringify([lastStart().team.map((s) => s.level), TB_TRAINERS[rel].m.map((m) => m[1])]));
    check("tb: Cynthia's victory commands come with her preset", TB_TRAINERS[rel].v?.length > 0);
    ended(ash, false);
}
{
    reset();
    const fainted = player("p", [member(CHAR, 50, { fainted: true })]);
    check("tb: a party with nobody able is refused", await T.startTrainerBattle(fainted, "radicalred/leader_brock") === false && fainted.said.at(-1).includes("no Pokémon ready"));
}
// the conditions and level modes no shipped preset uses, on a preset made for the test
TB_TRAINERS["test/rules"] = { m: [[PIKA, 5, null, null, ["thundershock"], 0, 0, null, null, 0, null]], x: 0, nr: 1, cd: 60,
    c: { maximum_party_level: 40, required_type: [["fire", "*"]], forbidden_label: ["mythical"], allowed_held_item: ["cobblemon:leftovers"] } };
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    check("tb: maximum party level", await T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Required maximum party level: 40"));
    parties.set("p", [member(PIKA, 30)]);
    check("tb: a required type, with the ANY* wildcard", await T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Required type: Fire/ANY*"), p.said.at(-1));
    parties.set("p", [member(CHAR, 30), member(MEW, 30)]);
    check("tb: a forbidden label", await T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Forbidden label: mythical"), p.said.at(-1));
    parties.set("p", [member(CHAR, 30, { heldItem: "cobblemon:life_orb" })]);
    check("tb: an item outside the allowed ones", await T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Not allowed held item: cobblemon:life_orb"), p.said.at(-1));
    parties.set("p", [member(CHAR, 30, { heldItem: "cobblemon:leftovers" })]);
    check("tb: a party that keeps every rule battles", await T.startTrainerBattle(p, "test/rules") === true);
    ended(p, true);
    check("tb: a win is counted and stamped", T.historyOf(p, "test/rules").victory === 1 && T.historyOf(p, "test/rules").timestamp > 0);
    check("tb: no rematch after a win where the preset says so", await T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Rematch is not allowed"));
    delete TB_TRAINERS["test/rules"].nr;
    check("tb: then the cooldown", await T.startTrainerBattle(p, "test/rules") === false && /Remaining cooldown: (59|60) seconds/.test(p.said.at(-1)), p.said.at(-1));
}

// --- the AI, as battle.choose and battle.next answers ------------------------------------------------------------------------
{
    const move = (id, damage, extra = {}) => ({ id, usable: true, type: D.MOVES[id].type, category: D.MOVES[id].category, power: D.MOVES[id].power ?? 0,
        against: [{ key: "o1", damage, effectiveness: 1 }], ...extra });
    const view = (moves, opp = {}, format = "singles") => ({ format, self: { moves }, opponents: [{ key: "o1", slot: 0, hp: 500, types: ["water"], ability: null, ...opp }] });
    const moves = [move("thundershock", 40), move("thunderbolt", 90), move("growl", 0)];
    check("tb: Gen5: the most damaging move when none knocks out", AI.choose(view(moves))?.move === "thunderbolt");
    const picks = new Set();
    for (let i = 0; i < 40; i++) picks.add(AI.choose(view(moves, { hp: 1 })).move);
    check("tb: Gen5: any move that knocks out, at random among them", picks.has("thundershock") && picks.has("thunderbolt") && !picks.has("growl"), [...picks].join());
    check("tb: Gen5: an absorbing ability scores the move at nothing, so the first is kept", AI.choose(view(moves, { ability: "voltabsorb" })).move === "thundershock");
    check("tb: Gen5: Wonder Guard lets only a super effective type through", AI.gen5Effectiveness("electric", ["bug", "ghost"], "wonderguard") === 0
        && AI.gen5Effectiveness("fire", ["bug", "grass"], "wonderguard") === 4);
    check("tb: nothing usable leaves it to the core (Struggle)", AI.choose(view([{ ...moves[0], usable: false }])) === null);
    const rand = new Set();
    for (let i = 0; i < 60; i++) rand.add(AI.choose(view(moves), "random").move);
    check("tb: the random AI picks any usable move, Growl included", rand.has("growl") && rand.size === 3);
    const doubles = AI.choose(view(moves, {}, "doubles"));
    check("tb: in doubles it names the target", doubles.target === 0 && doubles.move === "thunderbolt");
    const bench = [[1, "tackle"], [2, "vinewhip"], [3, "ember"]].map(([index, id]) => ({ index, moves: [{ type: D.MOVES[id].type, power: D.MOVES[id].power }] }));
    check("tb: a forced switch sends the one whose best move hits the first opponent hardest by power and type",
        AI.next({ choices: [1, 2, 3], bench, opponents: [{ types: ["water"] }] }).switch === 2);
    check("tb: the random AI's forced switch is one of the choices", [1, 2, 3].includes(AI.next({ choices: [1, 2, 3], bench, opponents: [{ types: ["water"] }] }, "random").switch));
    check("tb: main.js answers battle.choose and battle.next, and listens for battle.ended",
        XM.api.answers.has("battle.choose") && XM.api.answers.has("battle.next") && (XM.api.handlers.get("battle.ended") ?? []).length === 1 && (EX || host.apiWants("battle.ended")));
}

// --- the end of a battle --------------------------------------------------------------------------------------------------
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    const removed = [], drops = [];
    const entity = { id: "e1", isValid: true, typeId: T.TRAINER, location: { x: 1, y: 2, z: 3 }, dimension: { id: "minecraft:overworld", spawnItem: (s) => drops.push(s.typeId) },
                     remove() { removed.push(this.id); this.isValid = false; }, triggerEvent() { }, getDynamicProperty: () => "entity/champion_cynthia", setDynamicProperty() { }, setProperty() { } };
    world.getEntity = (id) => (id === "e1" ? entity : undefined);
    await T.startTrainerBattle(p, "entity/champion_cynthia", entity);
    check("tb: a trainer in a battle is busy, and battle.start names it", T.isBusy(entity) && lastStart().trainer.entity === "e1");
    const random = Math.random;
    Math.random = () => 0.1;
    try { ended(p, true); } finally { Math.random = random; }
    flush();
    check("tb: a win runs the preset's victory commands with %player%, quoted for a name with a space or not",
        commands.length === TB_TRAINERS["entity/champion_cynthia"].v.length && !commands.some((c) => c.includes("%player%")), commands.join(" | "));
    check("tb: a beaten trainer drops a token half the times and is gone", drops.join() === "cobblemontrainerbattle:trainer_token" && removed.join() === "e1" && !T.isBusy(entity));
    await new Promise((r) => setImmediate(r));
    const toasts = askedFor("hud.toast").map((a) => a.description);
    check("tb: Defeat Cynthia and The First Victory, toasted through hud.toast and told to everyone", toasts.includes("My Queen") && toasts.includes("The First Victory")
        && said.some((t) => t.includes("Ash has made the advancement") && t.includes("My Queen")), JSON.stringify(toasts));
    asked.length = 0;
    T.battleEnded({ players: [p.id], winners: [p.id], trainer: { data: { tb: { id: "entity/champion_cynthia", entity: null } } } });
    check("tb: an advancement is made once", !askedFor("hud.toast").some((a) => a.description === "My Queen"));
    world.getEntity = () => undefined;
}
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    const events = [];
    const mannequin = { id: "m1", isValid: true, typeId: T.MANNEQUIN, location: { x: 0, y: 0, z: 0 }, dimension: { id: "minecraft:overworld" }, triggerEvent: (e) => events.push(e), remove() { events.push("removed"); } };
    world.getEntity = (id) => (id === "m1" ? mannequin : undefined);
    await T.startTrainerBattle(p, "bdsp/100_jogger_scott", mannequin);
    ended(p, false);
    check("tb: a loss is counted, and the mannequin is free and stays", T.historyOf(p, "bdsp/100_jogger_scott").defeat === 1 && events.join() === "cobblemontrainerbattle:busy,cobblemontrainerbattle:free");
    world.getEntity = () => undefined;
}
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    await T.startTrainerBattle(p, "radicalred/leader_brock");
    p.location = { x: 0, y: 64, z: 129 };   // 129 from where the player stood
    T.checkFlee();
    check("tb: 128 blocks from where the trainer stood is a fled, lost battle (battle.end)", askedFor("battle.end").length === 1 && askedFor("battle.end")[0].text.includes("fled")
        && askedFor("battle.end")[0].player === "p");
    T.checkFlee();
    check("tb: asked once", askedFor("battle.end").length === 1);
    ended(p, false);
    await new Promise((r) => setImmediate(r));
    reset();
    p.location = { x: 0, y: 64, z: 0 };
    await T.startTrainerBattle(p, "radicalred/leader_brock");
    p.dimension = { id: "minecraft:the_nether" };
    T.checkFlee();
    check("tb: so is another dimension", askedFor("battle.end").length === 1);
    ended(p, false);
    p.dimension = { id: "minecraft:overworld" };
}

// --- rental battles: the party swapped for clones by the core ------------------------------------------------------------------
{
    reset();
    const p = player("r", [member(CHAR, 50), member(PIKA, 20)]);
    check("tb: no rental battle without rentals", await T.startRentalBattle(p, "bdsp/102_ace_trainer_garrett") === false && p.said.at(-1).includes("no rental"));
    await T.rentalCommand(p, "clone");
    check("tb: clone needs three", p.said.at(-1).includes("A minimum of 3"));
    await T.rentalCommand(p, "random");
    check("tb: random: three at 50, shown as the mod shows them", p.said.filter((t) => /^§e\[\d\]/.test(t)).length === 3 && p.said.some((t) => t.startsWith("IVs : HP"))
        && T.rentalsOf(p).every((s) => s.level === 50 && s.nature));
    check("tb: a trainer without exactly three is refused", await T.startRentalBattle(p, "radicalred/leader_brock") === false && p.said.at(-1).includes("no rental"));
    check("tb: a rental battle asks battle.start for the rentals as the party, both sides at 50", await T.startRentalBattle(p, "bdsp/102_ace_trainer_garrett") === true
        && lastStart().party.team.length === 3 && lastStart().party.team.every((s) => s.level === 50) && lastStart().team.every((s) => s.level === 50)
        && lastStart().trainer.data.tb.rental === true, JSON.stringify(lastStart()?.party));
    ended(p, true);
    check("tb: the win: the trainer's three tradable, no history", T.tradablesOf(p)?.length === 3 && T.historyOf(p, "bdsp/102_ace_trainer_garrett").victory === 0);
    p.said.length = 0;
    await T.rentalCommand(p, "showtradable");
    check("tb: showtradable lists the trainer's three", p.said.filter((t) => /^§e\[\d\]/.test(t)).length === 3);
    await T.rentalCommand(p, "trade", 1, 2);
    check("tb: trade swaps one of the player's for one of the trainer's, once", p.said.at(-1).startsWith("Traded"));
    await T.rentalCommand(p, "trade", 1, 2);
    check("tb: and the tradables are gone after", p.said.at(-1).includes("no tradable"));
    parties.set("r", [member(CHAR, 50), member(PIKA, 20), member(MEW, 30, { nature: "timid", ivs: { hp: 31 }, evs: { hp: 4 }, moves: ["psychic"] })]);
    await T.rentalCommand(p, "clone");
    check("tb: clone copies the party's first three as specs", T.rentalsOf(p).length === 3 && T.rentalsOf(p)[2].species === MEW && T.rentalsOf(p)[2].nature === "timid"
        && T.rentalsOf(p)[2].moves[0] === "psychic");
}
{
    reset();
    const p = player("f", [member(CHAR, 70)]);
    TB_TRAINERS["test/flat"] = { m: [[PIKA, 5, null, null, ["thundershock"], 0, 0, null, null, 0, null]], x: 0, l: "flat", c: { maximum_party_level: 10 } };
    check("tb: a flat battle skips the level rules and asks for the party cloned at 50, the trainer's at 50",
        await T.startTrainerBattle(p, "test/flat") === true && lastStart().party?.level === 50 && lastStart().team[0].level === 50 && lastStart().trainer.data.tb.flat === true);
    ended(p, false);
}

// --- the rest -----------------------------------------------------------------------------------------------------------
{
    reset();
    const p = player("s", [member(CHAR, 50, { status: "par" }), member(PIKA, 20)]);
    await T.onTrainerHit(p);
    const edits = askedFor("pokemon.edit");
    check("tb: a trainer's hit gives a status, through pokemon.edit, to one healthy Pokemon without one", edits.length === 1 && edits[0].pid === parties.get("s")[1].pid
        && ["par", "brn", "frz", "slp", "psn", "tox"].includes(edits[0].set.status), JSON.stringify(edits));
    T.configure("doTrainerApplyStatusCondition false");
    await T.onTrainerHit(p);
    check("tb: unless the setting is off", askedFor("pokemon.edit").length === 1);
    T.configure("reset");
}
check("tb: a VS Seeker's lore names its group", T.loreOf("cobblemontrainerbattle:red_vs_seeker")?.[0]?.includes(TB_SEEKERS["cobblemontrainerbattle:red_vs_seeker"][0]) && T.loreOf("minecraft:stick") === undefined);
{
    const lore = host.apiRule("rule.item_lore").find(([id]) => id === "cobblemontrainerbattle")?.[1]?.items ?? {};
    check("tb: the seekers' lore as rule.item_lore", Object.keys(lore).length === 6 && lore["cobblemontrainerbattle:red_vs_seeker"]?.[0]?.includes(TB_SEEKERS["cobblemontrainerbattle:red_vs_seeker"][0]), JSON.stringify(lore));
}
check("tb: tickets are told apart", T.isTicket("cobblemontrainerbattle:leader_brock_ticket") && !T.isTicket("cobblemontrainerbattle:leader_brock_token"));

// --- the core, and what the cut and port.py wrote ---------------------------------------------------------------------------
{
    const core = readFileSync(new URL("src/scripts/main.js", root), "utf-8").replace(/\/\/.*$/gm, "");
    check("tb: the core names nothing of Trainer Battle", !/trainerbattle/i.test(core) && !existsSync(new URL("src/scripts/trainerbattle.js", root)));
    check("tb: the core answers battle.end and hud.toast", /"battle\.end": /.test(core) && /"hud\.toast": /.test(core));
    const main = readFileSync(new URL(`${BP}/scripts/main.js`, root), "utf-8");
    check("tb: main.js registers the commands under its namespace, and its settings event", main.includes("${ns}:trainerbattle_config") && main.includes("${ns}:${name}") && main.includes("${ns}:rentalaction"));
    const client = json(`${RP}/entity/cobblemontrainerbattle_trainer.entity.json`)["minecraft:client_entity"].description;
    check("tb: the trainer's walk animation has its v.tcos0", client.scripts.pre_animation.some((l) => l.includes("variable.tcos0")) && client.scripts.animate.includes("move"));
    const recipe = json(`${BP}/recipes/cobblemontrainerbattle_elite_aaron_ticket.json`)["minecraft:recipe_shapeless"];
    check("tb: recipes use Bedrock's item ids (cobweb is web)", recipe.ingredients.some((i) => i.item === "minecraft:web") && !recipe.ingredients.some((i) => i.item === "minecraft:cobweb"));
    const behavior = json(`${BP}/entities/cobblemontrainerbattle_mannequin.behavior.json`)["minecraft:entity"].components;
    check("tb: a mannequin is hurt by nothing (only /kill removes it) and stays", behavior["minecraft:damage_sensor"].triggers[0].deals_damage === false && behavior["minecraft:persistent"]);
    check("tb: the GPL text ships with the pack", readFileSync(new URL(`${BP}/TRAINER_BATTLE_LICENSE.txt`, root), "utf-8").includes("GNU GENERAL PUBLIC LICENSE"));
    if (!EX) check("tb: and not with the core", !existsSync(new URL("development_behavior_packs/cobblemon/TRAINER_BATTLE_LICENSE.txt", root)));
}

T.init(XM.api);
world.getPlayers = getPlayers; world.getEntity = getEntity; world.getDimension = getDimension; world.sendMessage = sendMessage;
