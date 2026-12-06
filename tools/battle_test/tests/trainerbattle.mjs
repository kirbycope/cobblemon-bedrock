// scripts/trainerbattle.js (Cobblemon Trainer Battle, GPL-3.0): the presets port.py writes, a battle's checks and
// levels, the Gen5 AI, the end of a battle (history, advancements, token, commands), fleeing, the rental Pokemon and the
// swapped party, the status a trainer's hit gives, the spawner's seekers and what port.py writes for the entities
import { D, M, check, mod, flush } from "../harness.mjs";
import { world, queue } from "../stub_server.mjs";
import { readFileSync } from "node:fs";

const T = await mod("trainerbattle.js");
const { TB_TRAINERS, TB_SKINS, TB_TICKETS, TB_SEEKERS, TB_ADVANCEMENTS } = await mod("trainerbattle_data.js");
const root = new URL("../../../", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf-8"));
const BP = "development_behavior_packs/cobblemon", RP = "development_resource_packs/cobblemon";

// --- the presets ----------------------------------------------------------------------------------------------------------
const ids = Object.keys(TB_TRAINERS);
check("3559 presets, each with a team of Pokemon the pack has", ids.length === 3559
    && ids.every((id) => TB_TRAINERS[id].m.every((m) => D.POKEMON[m[0]] && Number.isInteger(m[1]))), ids.length);
check("each preset's skin is one of the skins", ids.every((id) => TB_SKINS[TB_TRAINERS[id].x ?? 0]) && TB_SKINS.length === 66);
check("tickets name presets that exist", Object.values(TB_TICKETS).every((id) => TB_TRAINERS[id]) && Object.keys(TB_TICKETS).length > 0);
check("six VS Seekers, each with its group", Object.keys(TB_SEEKERS).length === 6 && Object.values(TB_SEEKERS).every(([name, prefix]) => name && prefix !== undefined)
    && TB_SEEKERS["cobblemontrainerbattle:red_vs_seeker"][1] === "radicalred/");
{
    const all = new Set(TB_ADVANCEMENTS.map((a) => a[0]));
    check("69 advancements in one tree under root", TB_ADVANCEMENTS.length === 69
        && TB_ADVANCEMENTS.every((a) => (a[0] === "root" ? a[1] === null : all.has(a[1])))
        && TB_ADVANCEMENTS.every((a) => !a[6] || TB_TRAINERS[a[6]]));
}
check("a preset with no display name is called by its full identifier, as the mod does",
    T.trainerName("radicalred/leader_brock") === "cobblemontrainerbattle:radicalred/leader_brock"
    && T.trainerName("cobblemontrainerbattle:entity/champion_cynthia") === TB_TRAINERS["entity/champion_cynthia"].n);
check("Brock's Alolan Geodude keeps its form", TB_TRAINERS["radicalred/leader_brock"].m.some((m) => m[0] === "cobblemon:p0074_geodude" && /alola/i.test(m[10] ?? "")),
    JSON.stringify(TB_TRAINERS["radicalred/leader_brock"].m.map((m) => [m[0], m[10]])));

// --- a stand-in world: players, their party, battles ------------------------------------------------------------------------
const said = [], commands = [], toasts = [], started = [], ended = [];
world.sendMessage = (t) => said.push(String(t));
world.getDimension = () => ({ runCommand: (c) => commands.push(c) });
world.getEntity = () => undefined;
let battles = [], partyStore = new Map(), swappedTo = new Map();
const member = (t, level, extra = {}) => ({ typeId: t, level, fainted: false, status: undefined, types: D.POKEMON[t].types, rec: { t, lv: level, hp: 1, k: { "cobblemon:status": "brn" } }, ...extra });
function player(id = "p", party = []) {
    const props = new Map();
    partyStore.set(id, party);
    return { id, name: id === "p" ? "Ash" : "Gary Oak", isValid: true, said: [], location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
             getViewDirection: () => ({ x: 0, y: 0, z: 1 }), getDynamicProperty: (k) => props.get(k), getDynamicPropertyIds: () => [...props.keys()],
             setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), sendMessage(t) { this.said.push(String(t)); } };
}
T.init({
    POKEMON: D.POKEMON, MOVES: D.MOVES, NATURES: D.NATURES ?? { hardy: {}, sassy: {} }, ABILITY_NAMES: D.ABILITY_NAMES ?? {}, TYPES: D.TYPES,
    STRUGGLE: { id: "struggle" }, movesAt: M.movesAt, expFor: M.expFor, newPid: () => String(Math.random()).slice(2, 8),
    recordFor: (t, { level }) => ({ t, lv: level, mv: JSON.stringify(M.movesAt(D.POKEMON[t], level).slice(-4)), k: {} }),
    canPick: (f, m) => m.left > 0, effectiveness: M.effectiveness, hudToast: (p, icon, title, text) => toasts.push([title, text]),
    prop: () => undefined, inBattle: (p) => battles.some((b) => b.player === p), battleOf: (p) => battles.find((b) => b.player === p), allBattles: () => battles,
    startTeamBattle: (p, npc, team, data) => { started.push({ p, npc, team, data }); battles.push({ player: p, gym: { ...data, turns: 0 } }); },
    startDoubleBattle: (p, npc, team, data, n) => { started.push({ p, npc, team, data, double: n }); battles.push({ player: p, gym: { ...data, turns: 0 } }); },
    endBattle: (b, why) => { ended.push([b, why]); battles = battles.filter((x) => x !== b); },
    summaryParty: (p) => partyStore.get(p.id) ?? [], partyOf: (id) => (swappedTo.get(id) ?? []).map((s) => ({ ...s, out: null })),
    swapParty: (id, slots) => { swappedTo.set(id, slots); return ["own party"]; }, restoreParty: (id, own) => { swappedTo.delete(id); restored.push([id, own]); },
    recallAll: () => { }, recordOf: (e) => e.rec, specRecord: (spec) => ({ t: spec.t, lv: spec.lv, k: {} }), isFainted: (e) => e.fainted,
    levelOf: (e) => e.level, typesOf: (e) => e.types, heldOf: (e) => e.held, abilityOf: (e) => e.ability, moveIdsOf: (e) => e.moves ?? [],
    formName: () => undefined, statusOf: (e) => e.status, setStatus: (e, s) => { e.status = s; }, genderOf: () => "male", natureOf: () => "hardy",
    nicknameOf: () => "", isShiny: () => false,
});
const restored = [];
const reset = () => { battles = []; started.length = ended.length = said.length = commands.length = toasts.length = restored.length = 0; queue.length = 0; };

// --- starting a battle: AbstractPokemonBattle's checks in order, then the team at its levels ------------------------------
const CHAR = "cobblemon:p0006_charizard", PIKA = "cobblemon:p0025_pikachu", MEW = "cobblemon:p0151_mew";
{
    reset();
    const ash = player("p", [member(CHAR, 50)]);
    check("an unknown trainer is refused", T.startTrainerBattle(ash, "nobody/nowhere") === false && ash.said.at(-1).includes("Unknown trainer"));
    ash.said.length = 0;
    check("a normal battle: the trainer's team at the preset's own levels, Gen5 AI, a stand-in 4 blocks ahead",
        T.startTrainerBattle(ash, "radicalred/leader_brock") === true && started[0].team.map((s) => s.lv).join() === TB_TRAINERS["radicalred/leader_brock"].m.map((m) => m[1]).join()
        && started[0].data.tbAi === "gen5" && started[0].data.tb.id === "radicalred/leader_brock" && started[0].npc.standIn && started[0].npc.location.z === 4,
        JSON.stringify(started[0]?.team.map((s) => s.lv)));
    check("the preset's zero IVs and EVs are kept as zero", started[0].team.every((s) => Object.values(s.ivs).every((v) => v === 0)) || TB_TRAINERS["radicalred/leader_brock"].m.some((m) => m[5] !== 0));
    check("a second battle while in one is refused", T.startTrainerBattle(ash, "radicalred/leader_brock") === false && ash.said.at(-1).includes("already in another"));
}
{
    reset();
    const ash = player("p", [member(CHAR, 37), member(PIKA, 12)]);
    const rel = "entity/champion_cynthia";
    T.startTrainerBattle(ash, rel);
    check("a relative battle: the player's highest level plus the preset's", started[0].team.map((s) => s.lv).join() === TB_TRAINERS[rel].m.map((m) => Math.min(100, Math.max(1, 37 + m[1]))).join(),
        JSON.stringify([started[0].team.map((s) => s.lv), TB_TRAINERS[rel].m.map((m) => m[1])]));
    check("Cynthia's victory commands come with her preset", TB_TRAINERS[rel].v?.length > 0);
}
{
    reset();
    const fainted = player("p", [member(CHAR, 50, { fainted: true })]);
    check("a party with nobody able is refused", T.startTrainerBattle(fainted, "radicalred/leader_brock") === false && fainted.said.at(-1).includes("no Pokémon ready"));
}
// the conditions and level modes no shipped preset uses, on a preset made for the test
TB_TRAINERS["test/rules"] = { m: [[PIKA, 5, null, null, ["thundershock"], 0, 0, null, null, 0, null]], x: 0, nr: 1, cd: 60,
    c: { maximum_party_level: 40, required_type: [["fire", "*"]], forbidden_label: ["mythical"], allowed_held_item: ["cobblemon:leftovers"] } };
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    check("maximum party level", T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Required maximum party level: 40"));
    partyStore.set("p", [member(PIKA, 30)]);
    check("a required type, with the ANY* wildcard", T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Required type: Fire/ANY*"), p.said.at(-1));
    partyStore.set("p", [member(CHAR, 30), member(MEW, 30)]);
    check("a forbidden label", T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Forbidden label: mythical"), p.said.at(-1));
    partyStore.set("p", [member(CHAR, 30, { held: "cobblemon:life_orb" })]);
    check("an item outside the allowed ones", T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Not allowed held item: cobblemon:life_orb"), p.said.at(-1));
    partyStore.set("p", [member(CHAR, 30, { held: "cobblemon:leftovers" })]);
    check("a party that keeps every rule battles", T.startTrainerBattle(p, "test/rules") === true);
    const b = battles[0];
    b.gym.won = true; b.player = p;
    T.battleEnded(b);
    check("a win is counted and stamped", T.historyOf(p, "test/rules").victory === 1 && T.historyOf(p, "test/rules").timestamp > 0);
    battles = [];
    check("no rematch after a win where the preset says so", T.startTrainerBattle(p, "test/rules") === false && p.said.at(-1).includes("Rematch is not allowed"));
    delete TB_TRAINERS["test/rules"].nr;
    check("then the cooldown", T.startTrainerBattle(p, "test/rules") === false && /Remaining cooldown: (59|60) seconds/.test(p.said.at(-1)), p.said.at(-1));
}

// --- the Gen5 AI -------------------------------------------------------------------------------------------------------------
const mv = (id, left = 10) => ({ ...D.MOVES[id], id, left });
const fighter = (t, level, moves, extra = {}) => ({ info: D.POKEMON[t], level, stats: { atk: 100, def: 100, spa: 100, spd: 100 }, hp: 100, moves, status: undefined, ...extra });
{
    const foe = fighter(PIKA, 50, [mv("thundershock"), mv("thunderbolt"), mv("growl")]);
    const battle = (ally, ai = "gen5") => ({ gym: { tbAi: ai, turns: 0 }, foe, ally });
    const water = fighter("cobblemon:p0007_squirtle", 50, [], { hp: 500 });
    check("Gen5: the most damaging move when none knocks out", T.foeAction(battle(water)).id === "thunderbolt");
    const picks = new Set();
    for (let i = 0; i < 40; i++) picks.add(T.foeAction(battle({ ...water, hp: 1 })).id);
    check("Gen5: any move that knocks out, at random among them", picks.has("thundershock") && picks.has("thunderbolt") && !picks.has("growl"), [...picks].join());
    check("Gen5: an absorbing ability scores the move at nothing, so the first move is kept", T.foeAction(battle({ ...water, ability: "voltabsorb" })).id === "thundershock");
    const none = { gym: { tbAi: "gen5", turns: 0 }, foe: { ...foe, moves: [mv("thunderbolt", 0)] }, ally: water };
    check("nothing usable is Struggle", T.foeAction(none).id === "struggle");
    const rand = new Set();
    for (let i = 0; i < 60; i++) rand.add(T.foeAction(battle(water, "random")).id);
    check("the random AI picks any usable move, Growl included", rand.has("growl") && rand.size === 3);
    const left = [[{ spec: { moves: ["tackle"] } }, 1], [{ spec: { moves: ["vinewhip"] } }, 2], [{ spec: { moves: ["ember"] } }, 3]];
    check("a forced switch sends the one whose best move hits hardest by power and type", T.forcedSwitch(battle(water), left)[1] === 2);
}

// --- the end of a battle --------------------------------------------------------------------------------------------------
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    const removed = [], drops = [];
    const entity = { id: "e1", isValid: true, typeId: T.TRAINER, location: { x: 1, y: 2, z: 3 }, dimension: { id: "minecraft:overworld", spawnItem: (s) => drops.push(s.typeId) },
                     remove() { removed.push(this.id); this.isValid = false; }, triggerEvent() { }, getDynamicProperty: () => "entity/champion_cynthia", setDynamicProperty() { }, setProperty() { } };
    T.startTrainerBattle(p, "entity/champion_cynthia", entity);
    check("a trainer in a battle is busy", T.isBusy(entity));
    const random = Math.random;
    Math.random = () => 0.1;
    try { const b = battles[0]; b.gym.won = true; T.battleEnded(b); } finally { Math.random = random; }
    flush();
    check("a win runs the preset's victory commands with %player%, quoted for a name with a space or not",
        commands.length === TB_TRAINERS["entity/champion_cynthia"].v.length && !commands.some((c) => c.includes("%player%")), commands.join(" | "));
    check("a beaten trainer drops a token half the times and is gone", drops.join() === "cobblemontrainerbattle:trainer_token" && removed.join() === "e1" && !T.isBusy(entity));
    check("Defeat Cynthia and The First Victory, toasted and told to everyone", toasts.some(([, t]) => t === "My Queen") && toasts.some(([, t]) => t === "The First Victory")
        && said.some((t) => t.includes("Ash has made the advancement") && t.includes("My Queen")), JSON.stringify(toasts));
    toasts.length = 0;
    T.battleEnded({ player: p, gym: { tb: { id: "entity/champion_cynthia", entity: null }, won: true } });
    check("an advancement is made once", !toasts.some(([, t]) => t === "My Queen"));
}
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    const events = [];
    const mannequin = { id: "m1", isValid: true, typeId: T.MANNEQUIN, location: { x: 0, y: 0, z: 0 }, dimension: { id: "minecraft:overworld" }, triggerEvent: (e) => events.push(e), remove() { events.push("removed"); } };
    T.startTrainerBattle(p, "bdsp/100_jogger_scott", mannequin);
    T.battleEnded(Object.assign(battles[0], { gym: { ...battles[0].gym, won: false } }));
    check("a loss is counted, and the mannequin is free and stays", T.historyOf(p, "bdsp/100_jogger_scott").defeat === 1 && events.join() === "cobblemontrainerbattle:busy,cobblemontrainerbattle:free");
}
{
    reset();
    const p = player("p", [member(CHAR, 50)]);
    T.startTrainerBattle(p, "radicalred/leader_brock");
    p.location = { x: 0, y: 64, z: 133 };   // 129 from the stand-in at z 4
    T.checkFlee();
    check("128 blocks from where the trainer stood is a fled, lost battle", ended.length === 1 && ended[0][1].includes("fled"));
    reset();
    p.location = { x: 0, y: 64, z: 0 };
    T.startTrainerBattle(p, "radicalred/leader_brock");
    p.dimension = { id: "minecraft:the_nether" };
    T.checkFlee();
    check("so is another dimension", ended.length === 1);
}

// --- rental battles: the party swapped for clones and back ---------------------------------------------------------------
{
    reset();
    const p = player("r", [member(CHAR, 50), member(PIKA, 20)]);
    check("no rental battle without rentals", T.startRentalBattle(p, "bdsp/102_ace_trainer_garrett") === false && p.said.at(-1).includes("no rental"));
    T.rentalCommand(p, "clone");
    check("clone needs three", p.said.at(-1).includes("A minimum of 3"));
    T.rentalCommand(p, "random");
    check("random: three at 50, shown as the mod shows them", p.said.filter((t) => /^§e\[\d\]/.test(t)).length === 3 && p.said.some((t) => t.startsWith("IVs : HP")));
    check("a trainer without exactly three is refused", T.startRentalBattle(p, "radicalred/leader_brock") === false && p.said.at(-1).includes("no rental"));
    check("a rental battle starts with the clones in the party", T.startRentalBattle(p, "bdsp/102_ace_trainer_garrett") === true && T.swappedFor(p)
        && swappedTo.get("r").length === 3 && swappedTo.get("r").every((s) => s.rec.lv === 50 && s.pid.startsWith("tb") && !s.rec.k["cobblemon:status"])
        && started[0].team.every((s) => s.lv === 50));
    const b = battles[0];
    b.gym.won = true;
    T.battleEnded(b);
    check("the win: the player's own party back, the trainer's three tradable", !T.swappedFor(p) && restored[0][1][0] === "own party"
        && T.historyOf(p, "bdsp/102_ace_trainer_garrett").victory === 0);
    p.said.length = 0;
    T.rentalCommand(p, "showtradable");
    check("showtradable lists the trainer's three", p.said.filter((t) => /^§e\[\d\]/.test(t)).length === 3);
    T.rentalCommand(p, "trade", 1, 2);
    check("trade swaps one of the player's for one of the trainer's, once", p.said.at(-1).startsWith("Traded"));
    T.rentalCommand(p, "trade", 1, 2);
    check("and the tradables are gone after", p.said.at(-1).includes("no tradable"));
    T.rentalCommand(p, "random");
    T.startRentalBattle(p, "bdsp/102_ace_trainer_garrett");
    T.onPlayerLeave("r");
    check("a player who leaves mid-battle gets their own party back", !T.swappedFor(p));
}
{
    reset();
    const p = player("f", [member(CHAR, 70)]);
    TB_TRAINERS["test/flat"] = { m: [[PIKA, 5, null, null, ["thundershock"], 0, 0, null, null, 0, null]], x: 0, l: "flat", c: { maximum_party_level: 10 } };
    check("a flat battle skips the level rules, clones the party at 50 and the trainer's at 50", T.startTrainerBattle(p, "test/flat") === true && T.swappedFor(p)
        && swappedTo.get("f")[0].rec.lv === 50 && started[0].team[0].lv === 50);
    T.battleEnded(Object.assign(battles[0], { gym: { ...battles[0].gym, won: false } }));
    check("and gives the party back after", !T.swappedFor(p));
}

// --- the rest -----------------------------------------------------------------------------------------------------------
{
    const p = player("s", [member(CHAR, 50, { status: "par" }), member(PIKA, 20)]);
    T.onTrainerHit(p);
    const [c, k] = partyStore.get("s");
    check("a trainer's hit gives a status to one healthy Pokemon without one", c.status === "par" && ["par", "brn", "frz", "slp", "psn", "tox"].includes(k.status));
    k.status = undefined;
    T.configure("doTrainerApplyStatusCondition false");
    T.onTrainerHit(p);
    check("unless the setting is off", k.status === undefined);
    T.configure("reset");
}
check("a VS Seeker's lore names its group", T.loreOf("cobblemontrainerbattle:red_vs_seeker")?.[0]?.includes(TB_SEEKERS["cobblemontrainerbattle:red_vs_seeker"][0]) && T.loreOf("minecraft:stick") === undefined);
check("tickets are told apart", T.isTicket("cobblemontrainerbattle:leader_brock_ticket") && !T.isTicket("cobblemontrainerbattle:leader_brock_token"));

// --- what port.py writes ---------------------------------------------------------------------------------------------------
{
    const client = json(`${RP}/entity/cobblemontrainerbattle_trainer.entity.json`)["minecraft:client_entity"].description;
    check("the trainer's walk animation has its v.tcos0", client.scripts.pre_animation.some((l) => l.includes("variable.tcos0")) && client.scripts.animate.includes("move"));
    const recipe = json(`${BP}/recipes/cobblemontrainerbattle_elite_aaron_ticket.json`)["minecraft:recipe_shapeless"];
    check("recipes use Bedrock's item ids (cobweb is web)", recipe.ingredients.some((i) => i.item === "minecraft:web") && !recipe.ingredients.some((i) => i.item === "minecraft:cobweb"));
    const behavior = json(`${BP}/entities/cobblemontrainerbattle_mannequin.behavior.json`)["minecraft:entity"].components;
    check("a mannequin is hurt by nothing (only /kill removes it) and stays", behavior["minecraft:damage_sensor"].triggers[0].deals_damage === false && behavior["minecraft:persistent"]);
    check("the GPL text ships with the pack", readFileSync(new URL(`${BP}/TRAINER_BATTLE_LICENSE.txt`, root), "utf-8").includes("GNU GENERAL PUBLIC LICENSE"));
}
