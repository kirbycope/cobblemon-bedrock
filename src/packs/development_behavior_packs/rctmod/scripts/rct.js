// Radical Cobblemon Trainers by HDainester (MCOML, see RCT_LICENSE.txt), ported to Bedrock: the series and their trainer
// graphs, the level cap, talking to a trainer and battling it, the wins and their loot, the Trainer Card and the Trainer
// Association. The battle itself is Cobblemon's: this pack starts it with the cobblemon-api's battle.start and chooses
// the trainer's side as its actor (rct_ai.js), and Cobblemon caps experience at the cobblemon_api.level_cap score this
// pack keeps. Trainers in the world (spawning, despawning, the blocks) are rct_world.js.
//
// A trainer offers a battle unless (TrainerMob.canBattleAgainst) the player has beaten it already (maxTrainerDefeats
// 1), has not beaten the trainers it requires (requiredDefeats, one of each group), it is still resting from the last
// battle (battleCooldownTicks 240), or the player's strongest Pokemon is over their level cap. The cap
// (LevelUtils.getLevelCap) is the lowest level among the trainers next in line, never under 15, and 100 once none are
// left. A player is on that path once they have chosen a series at a Trainer Association; a trainer turns away a player
// in no series, or another one ("wrong_series").
import { DimensionTypes, world, system, ItemStack, EntityComponentTypes, EquipmentSlot, BlockVolume } from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import { makeSettings } from "./settings.js";
import { RCT_TRAINER_IDS, RCT_TRAINERS, RCT_INITIAL_CAP, RCT_SERIES_DATA, RCT_TEXT, RCT_LOOT, RCT_DIALOG, RCT_TYPES } from "./rct_trainers.js";
import { initRctWorld, TRAINER, trainerOf, typeOf, rctLine, speak, record, addRecord, spawnTrainer } from "./rct_world.js";
import * as ai from "./rct_ai.js";
import { tr, keyed, join } from "./text.js";
import { TC_BUTTONS, TC_ROWS, TC_RIGHT, ROUTE_TITLE_WIDTH } from "./card_layout.js";

let api;   // the add-on's cobblemon-api connection (main.js)

// small helpers the core has its own of
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const itemName = (id) => id.slice(id.indexOf(":") + 1).split("_").map(cap).join(" ");
function jsonProp(entity, key, fallback) { try { return JSON.parse(entity.getDynamicProperty(key) ?? "null") ?? fallback; } catch (e) { return fallback; } }
const utf8Length = (ch) => { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };
function padBytes(value, width) {
    let out = "", used = 0;
    for (const ch of String(value ?? "")) { const n = utf8Length(ch); if (used + n > width) break; out += ch; used += n; }
    return out + " ".repeat(width - used);
}
const playerById = (id) => world.getPlayers().find((p) => p.id === String(id));
const entityById = (id) => { try { const e = world.getEntity(String(id)); return e?.isValid ? e : undefined; } catch (e) { return undefined; } };

// The player's progress: defeats by trainer, the series, the series completed and the one Freeroam paused. Cobblemon EX
// keeps the keys these had when RCT was part of Cobblemon, so a world from before keeps its progress there.
export const RCT_DEFEATS = "cobblemon:rct_defeats", RCT_SERIES = "cobblemon:rct_series", RCT_COMPLETED = "cobblemon:rct_completed";
export const RCT_PREVIOUS = "cobblemon:rct_previous_series";
// trainers in the same group of a requirement stand in for each other (SeriesManager's siblings): the two Agathas
const RCT_SIBLINGS = new Map();
for (const t of Object.values(RCT_TRAINERS)) for (const group of t.requires) if (group.length > 1) for (const id of group) RCT_SIBLINGS.set(id, group);
// the trainers somebody requires: one nobody requires that requires nobody is alone (TrainerNode.isAlone) and sets no cap
const RCT_REQUIRED = new Set();
for (const t of Object.values(RCT_TRAINERS)) for (const group of t.requires) for (const id of group) RCT_REQUIRED.add(id);
export function rctDefeats(player) { return jsonProp(player, RCT_DEFEATS, {}); }
const rctDoneIn = (d, id) => (RCT_SIBLINGS.get(id) ?? [id]).some((s) => (d[s] ?? 0) > 0);
export function rctDone(player, id) { return rctDoneIn(rctDefeats(player), id); }
// TrainerMobData.isOfSeries: a trainer with no series belongs to every one, the empty series and Freeroam among them
// the species this world has (species.list, asked again on content.registered): the teams name MissingMons' too, which
// a trainer brings only with that add-on in. Each call starts again from the data's own teams, so species an add-on
// registers later come back; a trainer whose level was its team's highest takes the highest of what is left
const FULL_TEAMS = new Map();
export function keepSpecies(known) {
    for (const [id, t] of Object.entries(RCT_TRAINERS)) {
        if (!FULL_TEAMS.has(id)) FULL_TEAMS.set(id, { team: t.team, level: t.level });
        const full = FULL_TEAMS.get(id), team = full.team.filter((m) => known.has(m.t));
        const top = full.team.length ? Math.max(...full.team.map((m) => m.lv)) : null;
        t.team = team;
        t.level = team.length && team.length < full.team.length && full.level === top ? Math.max(...team.map((m) => m.lv)) : full.level;
    }
}
export function rctInSeries(id, sid) { const t = RCT_TRAINERS[id]; return !!t && (!t.series.length || (!!sid && t.series.includes(sid))); }
// a group of required trainers is met by one of them beaten, or one not of the player's series (getMissingRequirements
// counts only the series' trainers, so a requirement from another series never bars the way)
const rctUnlockedIn = (d, sid, id) => RCT_TRAINERS[id].requires.every((group) => group.some((r) => !RCT_TRAINERS[r] || !rctInSeries(r, sid) || rctDoneIn(d, r)));
export function rctUnlocked(player, id) { return rctUnlockedIn(rctDefeats(player), rctSeries(player), id); }
// the player's series (TrainerPlayerData.getCurrentSeries): "radicalred", "bdsp", "unbound", "freeroam", or undefined
// for none; a world from before the Trainer Association kept true for "started", which is Radical Red
export function rctSeries(player) {
    const s = player?.getDynamicProperty?.(RCT_SERIES);
    return s === true ? "radicalred" : s || undefined;
}
// the series' graph (SeriesManager): its key trainers are those not optional and not alone; getNext is those not beaten
// whose every requirement is met, the trainers the Trainer Card marks and the level cap follows
export function rctGraph(sid) { return RCT_TRAINER_IDS.filter((id) => !RCT_TRAINERS[id].optional && rctInSeries(id, sid) && (RCT_TRAINERS[id].requires.length > 0 || RCT_REQUIRED.has(id))); }
export function rctNext(player) {
    const sid = rctSeries(player);
    if (!sid || sid === "freeroam") return [];
    const d = rctDefeats(player);
    return rctGraph(sid).filter((id) => !rctDoneIn(d, id) && rctUnlockedIn(d, sid, id));
}
// isSeriesCompleted: every key trainer of the series beaten (getRemaining empty); Freeroam counts as completed
export function rctSeriesDone(player) {
    const sid = rctSeries(player);
    if (!sid) return false;
    if (sid === "freeroam") return true;
    const d = rctDefeats(player), graph = rctGraph(sid);
    return graph.length > 0 && graph.every((id) => rctDoneIn(d, id));
}
// RCT's server config, as far as it is ported (IServerConfig), a world setting: "/scriptevent rctmod:config
// <setting> [value]". initialLevelCap (1 to 100) is the cap before a series and the least it is in one; allowOverLeveling
// lets Pokemon gain experience past the cap, while RCT's trainers still refuse a party over it
const CONFIG = makeSettings("Radical Cobblemon Trainers", "rctmod:settings", { initialLevelCap: RCT_INITIAL_CAP, allowOverLeveling: false });
export const loadSettings = CONFIG.load;
export function configure(message) {
    const said = CONFIG.configure(message);
    for (const player of world.getPlayers()) rctSyncCap(player);
    return said;
}
export const rctInitialCap = () => Math.max(1, Math.min(100, Math.trunc(CONFIG.values.initialLevelCap)));
// LevelUtils.levelCap: the lowest level among the trainers next in line, never under the initial cap (15), 100 once none
// are left; with no series yet (RCT's empty series, its initialSeries) the initial cap, and 100 in Freeroam
export function rctLevelCap(player) {
    const sid = rctSeries(player);
    if (!sid) return rctInitialCap();
    if (sid === "freeroam") return 100;
    const next = rctNext(player);
    return next.length ? Math.max(rctInitialCap(), Math.min(...next.map((id) => RCT_TRAINERS[id].level))) : 100;
}
// the cap as the cobblemon_api.level_cap score, which Cobblemon reads as it adds experience: set whenever the series or
// its defeats change, as a player joins, and every few seconds in case another pack reset it. getScore throws for a
// player with no score yet (a new player, or one reset), which is read as no score so the cap is still set. With
// allowOverLeveling the score is 100, no cap (ModServer checks the setting before it holds experience back)
export const LEVEL_CAP_OBJECTIVE = "cobblemon_api.level_cap";
export function rctSyncCap(player) {
    try {
        const board = world.scoreboard;
        const objective = board.getObjective(LEVEL_CAP_OBJECTIVE) ?? board.addObjective(LEVEL_CAP_OBJECTIVE, "Level cap");
        const cap = CONFIG.values.allowOverLeveling ? 100 : rctLevelCap(player);
        let score;
        try { score = objective.getScore(player); } catch (e) { }
        if (score !== cap) objective.setScore(player, cap);
    } catch (e) { }
}

// The players' parties as Cobblemon reports them (party.get): the strongest Pokemon's level (TrainerManager.getPlayerLevel)
// and how many there are, asked as a player joins, after each battle and every ten seconds; the spawner and the stare
// read these, and talking to a trainer asks afresh
const parties = new Map();   // player id -> { level, count }
export async function refreshParty(player) {
    try {
        const slots = await api.request("party.get", { player: player.id });
        const info = { level: Math.max(0, ...slots.map((s) => s.level ?? 0)), count: slots.length };
        parties.set(player.id, info);
        return info;
    } catch (e) { return parties.get(player.id) ?? { level: 0, count: 0 }; }
}
export const partyLevel = (player) => parties.get(player.id)?.level ?? 0;

// The trainer battles this pack started, by Cobblemon's battle id: the trainer, its entity, the player, and the AI's
// state (rct_ai.js). A battle is pending from its start until Cobblemon answers, so neither side is offered another.
const battles = new Map();
const pending = new Set();   // trainer entity ids and player ids with a battle.start in flight
const inBattle = new Set();  // player ids in any of Cobblemon's battles (battle.started, battle.ended)
const trainerBusy = (npc) => pending.has(npc.id) || [...battles.values()].some((b) => b.npc === npc.id);
// TrainerMob.finishBattle's rest: the cooldown plus the extra so far, the extra growing by the rest (240, 480, 960 ticks
// for battles in a row) and wearing off a tick at a time once the rest is over
const GYM_COOLDOWN = 240, rests = new Map();   // trainer entity id -> { until, extra }
function rest(npcId, cooldown) {
    const r = rests.get(npcId) ?? { until: 0, extra: 0 }, now = system.currentTick;
    const extra = Math.max(0, r.extra - Math.max(0, now - r.until)), total = (cooldown ?? GYM_COOLDOWN) + extra;
    rests.set(npcId, { until: now + total, extra: extra + total });
}

// the trainer's dialogue, on Cobblemon's dialogue screen (the core's cbm:dialogue form) with the face from its skin
const TRAINER_FACES = {};
export function gymSay(player, npc, text, options = []) {
    const id = trainerOf(npc), n = RCT_TRAINER_IDS.indexOf(id);
    const layout = !options.length ? "n" : options.length <= 2 ? "h" : "v";
    const form = new ActionFormData().title("cbm:dialogue" + (RCT_TRAINERS[id]?.name ?? "Trainer")).body(padBytes(`rct_${TRAINER_FACES[n] ?? n}`, 16) + layout + text.replace(/%/g, "%%"));
    if (layout === "n") form.button("", "textures/ui/cobblemon/hit");
    for (const [label] of options) form.button(label, `textures/ui/cobblemon/dialogue/${layout === "h" ? "button" : "button_full"}`);
    form.show(player).then((r) => { if (!r.canceled && layout !== "n") options[r.selection]?.[1]?.(); }).catch(() => { });
}
// the group of required trainers the player still lacks for this one, if any
function gymMissing(player, data) {
    const d = rctDefeats(player), sid = rctSeries(player);
    return data.requires.find((group) => !group.some((r) => !RCT_TRAINERS[r] || !rctInSeries(r, sid) || rctDoneIn(d, r)));
}
// TrainerMob.canBattleAgainst and replyTo: why this trainer will not battle the player, as the context of the line it
// speaks (data/rctmod/dialogs/trainers/default.json), or null when it will. The record is the entity's own
// (winsAndDefeats): a leader called back by the gym's button is a fresh trainer and battles again
export function gymCanBattle(player, npc, party = parties.get(player.id)) {
    const id = trainerOf(npc), data = RCT_TRAINERS[id];
    if (!data?.team.length) return "unknown_reason";
    if (trainerBusy(npc)) return "trainer_busy";
    const [wins, defeats] = record(npc, player);
    if (data.maxDefeats >= 0 && defeats >= data.maxDefeats) return "trainer_lost";
    if (data.maxWins >= 0 && wins >= data.maxWins) return "trainer_won";
    if ((rests.get(npc.id)?.until ?? 0) > system.currentTick) return "on_cooldown";
    if (inBattle.has(player.id) || pending.has(player.id)) return "player_busy";
    if (!rctInSeries(id, rctSeries(player)) && !(rctDefeats(player)[id] > 0)) return "wrong_series";
    const missing = gymMissing(player, data);
    if (missing) { const type = `missing_required_trainer_${RCT_TRAINERS[missing[0]]?.type ?? "normal"}`; return RCT_DIALOG[type] ? type : "missing_required_trainer"; }
    if ((party?.level ?? 0) > rctLevelCap(player)) return "over_level_cap";
    if (!party?.count) return "missing_pokemon";
    return null;
}
export async function gymTalk(player, npc) {
    const id = trainerOf(npc), data = RCT_TRAINERS[id];
    if (!data) return;
    const why = gymCanBattle(player, npc, await refreshParty(player));
    if (why) {
        // RCT's own line for the reason (ChatUtils.reply), with the names or the cap the lines leave unsaid
        let line = rctLine(why, "I can't battle you right now.");
        if (why.startsWith("missing_required_trainer")) { const g = gymMissing(player, data); if (g) line += ` §7(${g.map((r) => RCT_TRAINERS[r]?.name ?? r).join(" or ")})`; }
        else if (why === "over_level_cap") line += ` §7(Lv. ${rctLevelCap(player)})`;
        gymSay(player, npc, line);
        return;
    }
    gymSay(player, npc, `I'm ${data.name}. Will you take on my challenge?`, [["Battle", () => { if (gymCanBattle(player, npc) === null) startGymBattle(player, npc, id); }], ["Not now", null]]);
}

// RCT's team members as battle.start's specs
const teamSpec = (m) => ({ species: m.t, level: m.lv, moves: m.moves, gender: m.female ? "female" : "male", shiny: !!m.shiny, form: m.form, ability: m.ability,
    nature: m.nature, ivs: m.ivs, evs: m.evs, heldItem: m.held, ball: m.ball });
// TrainerMob.startBattleWith: the trainer's line as a speech bubble, then Cobblemon's battle against its team, with this
// pack as its actor. A trainer battle started without the order or the level cap (cobblemon:gym, testing) goes the
// same way
export function startGymBattle(player, npc, id) {
    const data = RCT_TRAINERS[id];
    if (!data?.team.length || pending.has(player.id) || pending.has(npc.id)) return Promise.resolve(null);
    speak(npc, rctLine("on_battle_start", "Let the battle begin!"));
    pending.add(player.id); pending.add(npc.id);
    return api.request("battle.start", { player: player.id, team: data.team.map(teamSpec),
        trainer: { entity: npc.id, name: data.name, actor: api.id, data: { id }, format: data.doubles ? "doubles" : "singles", cooldown: data.cooldown ?? GYM_COOLDOWN } })
        .then(({ battle }) => {
            battles.set(battle, { id, npc: npc.id, player: player.id, cooldown: data.cooldown, state: ai.newState(data) });
            return battle;
        }, (e) => { console.warn(`[rctmod] the battle with ${data.name} did not start: ${e.message}`); return null; })
        .finally(() => { pending.delete(player.id); pending.delete(npc.id); });
}
// the AI's state for a battle Cobblemon asks about; one it was not told of (the script reloaded mid-battle) gets a fresh one
function stateFor(view) {
    let b = battles.get(view.battle);
    if (!b) {
        const id = view.trainer?.data?.id;
        b = { id, npc: null, player: null, state: ai.newState(RCT_TRAINERS[id] ?? {}) };
        battles.set(view.battle, b);
    }
    return b.state;
}
export const choose = (view) => ai.choose(view, stateFor(view));
export const next = (view) => ai.next(view, stateFor(view));

// the battle over: a win counts the defeat (TrainerBattle.distributeRewards) and drops the trainer's loot, a loss (a
// forfeit is one) is the trainer's win against the player; either way the trainer rests
function battleEnded({ battle, players, winners, trainer }) {
    for (const id of players ?? []) inBattle.delete(String(id));
    const b = battles.get(battle);
    battles.delete(battle);
    if (trainer?.actor !== api.id) return;
    const id = trainer.data?.id ?? b?.id, player = playerById(b?.player ?? players?.[0]), npc = entityById(trainer.entity ?? b?.npc);
    if (player) refreshParty(player);
    finishBattle(player, npc, id, !!player && (winners ?? []).includes(player.id), b?.cooldown);
}
export function finishBattle(player, npc, id, won, cooldown) {
    if (npc) rest(npc.id, cooldown);
    if (!player || !RCT_TRAINERS[id]) return;
    if (won) rctWon(player, npc, id);
    else if (npc) { addRecord(npc, player, 1, 0); speak(npc, rctLine("on_battle_won", "That was easy.")); }
}
function rctWon(player, npc, id) {
    const before = rctLevelCap(player), defeats = rctDefeats(player), sid = rctSeries(player), wasDone = rctSeriesDone(player);
    defeats[id] = (defeats[id] ?? 0) + 1;
    player.setDynamicProperty(RCT_DEFEATS, JSON.stringify(defeats));
    rctSyncCap(player);
    // the entity's own defeat (its record), and the trainer's line on losing
    if (npc) { addRecord(npc, player, 0, 1); speak(npc, rctLine("on_battle_lost", "Oh no...")); }
    if (sid && sid !== "freeroam" && !wasDone && rctSeriesDone(player)) {
        // the series completed (TrainerPlayerData's completed series): counted, Freeroam offered from now on
        const completed = jsonProp(player, RCT_COMPLETED, {});
        completed[sid] = (completed[sid] ?? 0) + 1;
        player.setDynamicProperty(RCT_COMPLETED, JSON.stringify(completed));
        try { player.onScreenDisplay.setTitle(RCT_TEXT["gui.rctmod.title.series_completed"] ?? "Completed", { subtitle: RCT_SERIES_DATA[sid]?.title ?? sid, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }); } catch (e) { }
    }
    const after = rctLevelCap(player);
    if (after > before) player.sendMessage(join("§b", tr("cbm.rct.cap_rose", "Your level cap rose to Lv. %1$s.", after)));
    dropRctLoot(npc, player, id);
}
// RCT's battle loot (TrainerMob.dropBattleLoot), dropped at the trainer on every win: its loot table rolled with the
// player's bonus luck (TrainerPlayerData.getBonusLuck: each completed series' difficulty counted, r += (1 - r) / (8i)),
// an entry's weight raised by its quality times the luck (LootPoolSingletonContainer), and rctmod:level_range tested
// against the team's highest level
export function rctLuck(player) {
    const completed = jsonProp(player, RCT_COMPLETED, {});
    const n = Object.entries(completed).reduce((sum, [id, count]) => sum + (RCT_SERIES_DATA[id]?.difficulty ?? 0) * count, 0);
    let r = 0;
    for (let i = 1; i <= n; i++) r += (1 - r) / (i * 8);
    return r;
}
// rctmod:defeat_count (DefeatCountCondition): the player's defeats of the trainer, this one counted, against the entry's
// count by its comparator (an Ancient Origin Ball on the first defeat only, #343)
const DEFEAT_CMP = { "==": (a, b) => a === b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b, "%": (a, b) => b > 0 && a % b === 0 };
export function rollRctLoot(table, level, luck, out = [], defeats = 1) {
    for (const pool of RCT_LOOT.tables[table] ?? []) {
        const r = pool.rolls;
        let rolls = r.c ?? (r.u ? ri(r.u[0], r.u[1]) : [...Array(r.b[0])].filter(() => Math.random() < r.b[1]).length);
        rolls += Math.floor((pool.bonus ?? 0) * luck);
        for (let k = 0; k < rolls; k++) {
            const live = pool.entries.filter((e) => (!e.l || (level >= e.l[0] && level <= e.l[1])) && (!e.d || (DEFEAT_CMP[e.d[0]] ?? DEFEAT_CMP["=="])(defeats, e.d[1])))
                .map((e) => [e, Math.max(Math.floor(e.w + e.q * luck), 0)]).filter(([, w]) => w > 0);
            const total = live.reduce((sum, [, w]) => sum + w, 0);
            if (!total) continue;
            let roll = Math.floor(Math.random() * total);
            const [entry] = live.find(([, w]) => (roll -= w) < 0);
            if (entry.t) rollRctLoot(entry.t, level, luck, out, defeats);
            else out.push([entry.i, entry.n ? ri(entry.n[0], entry.n[1]) : 1]);
        }
    }
    return out;
}
function dropRctLoot(npc, player, id) {
    const table = RCT_LOOT.trainers[id];
    if (!table || !npc?.isValid) return;
    const level = Math.max(...(RCT_TRAINERS[id]?.team ?? []).map((m) => m.lv), 0);
    for (const [item, count] of rollRctLoot(table, level, rctLuck(player), [], rctDefeats(player)[id] ?? 1)) {
        try { npc.dimension.spawnItem(new ItemStack(item, count), npc.location); } catch (e) { }
    }
}

// RCT's Trainer Card (TrainerCard.java, TrainerCardScreen, TargetArrowRenderer). Used, it opens the card: the player's
// level cap, how many gym trainers they have beaten, and those trainers in order of their teams' level, a beaten one by
// name, the next one to beat hidden as RCT hides its key trainer, the rest as "???"; picking a beaten or next one shows
// its type, the level cap it needs and gives, and who must be beaten first. Held, it points at the next trainer the
// player can battle, if one is loaded (RCT draws a small arrow over the card in the hand; here an arrow over the hotbar),
// spinning when that trainer is in another dimension. Cobblemon EX's gyms add the places their trainers stand
// (setTrainerSites), for a trainer who only comes out once a player steps on the gym's doorway plate.
export const CARD = "rctmod:trainer_card", CARD_GLINT = "rctmod:trainer_card_glint";
export const isCard = (id) => id === CARD || id === CARD_GLINT;   // the card and its glinting twin
const hasCard = (player) => countItem(player, CARD) + countItem(player, CARD_GLINT) > 0;
function countItem(player, typeId) {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    let n = 0;
    for (let i = 0; inv && i < inv.size; i++) { const it = inv.getItem(i); if (it?.typeId === typeId) n += it.amount; }
    return n;
}
function takeItem(player, typeId, count) {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    for (let i = 0; inv && i < inv.size && count > 0; i++) {
        const it = inv.getItem(i);
        if (it?.typeId !== typeId) continue;
        const n = Math.min(count, it.amount);
        count -= n;
        if (it.amount === n) inv.setItem(i, undefined); else { it.amount -= n; inv.setItem(i, it); }
    }
}
// where trainers stand that are not out yet: (player, next) -> [{ dim, x, z }], and a search run when there is nothing to
// point at; Cobblemon EX's Radical Gyms sets both
let trainerSites = () => [], siteScan = () => { };
export function setTrainerSites(sites, scan) { trainerSites = sites; siteScan = scan ?? (() => { }); }
const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
// TrainerListWidget: the trainers of the player's series (every trainer with no series among them) by their teams' level
const rctOrder = (player) => { const sid = rctSeries(player); return RCT_TRAINER_IDS.filter((id) => RCT_TRAINERS[id].team.length && rctInSeries(id, sid)).sort((a, b) => RCT_TRAINERS[a].level - RCT_TRAINERS[b].level || RCT_TRAINERS[a].name.localeCompare(RCT_TRAINERS[b].name)); };
const REGIONAL = { alolan: "Alolan ", galarian: "Galarian ", hisuian: "Hisuian ", paldean: "Paldean " };   // as the battle names them
const rctType = (id) => typeOf(id).name;   // TrainerType's name: Leader, E4, Champ, Rival, Team Rocket...
// RCT's biome tag as the card's Spawning page shows a biome: is_mountain "Mountain", has_structure/end_city "End City"
const rctBiomeName = (tag) => tag.replace(/^has_structure\//, "").replace(/^is_/, "").split("_").map(cap).join(" ");
// the next trainer to battle as { dim, x, z }: one standing about that could battle the player, else the nearest place a
// trainer up next stands (Cobblemon EX's gyms); in no series, or with the series done, the nearest Trainer Association
// instead (TrainerCard.inventoryTick's first branch)
export function cardTarget(player) {
    if (!rctSeries(player) || rctSeriesDone(player)) return nearestAssociation(player);
    let best, bestD = Infinity;
    const consider = (dim, x, z) => {
        const d = dim === player.dimension.id ? Math.hypot(x - player.location.x, z - player.location.z) : Infinity;
        if (!best || d < bestD) { best = { dim, x, z }; bestD = d; }
    };
    // a key trainer about that could battle the player (couldBattleAgainst: its own record not used up, isKeyTrainer)
    const next = new Set(rctNext(player));
    for (const { typeId: id } of DimensionTypes.getAll()) {
        let list = [];
        try { list = world.getDimension(id).getEntities({ type: TRAINER }); } catch (e) { continue; }
        for (const npc of list) {
            const tid = trainerOf(npc);
            if (!tid || !next.has(tid)) continue;
            const [wins, defeats] = record(npc, player), t = RCT_TRAINERS[tid];
            if ((t.maxDefeats >= 0 && defeats >= t.maxDefeats) || (t.maxWins >= 0 && wins >= t.maxWins)) continue;
            consider(npc.dimension.id, npc.location.x, npc.location.z);
        }
    }
    if (best) return best;
    for (const site of trainerSites(player, next)) consider(site.dim, site.x, site.z);
    return best;
}
// RCT's Trainer Association (TrainerAssociation.java): where a player chooses a series. Every 400 ticks a player gets
// one within 25 to 70 blocks (TrainerSpawner.nextPos) unless one is already within 70: near a village (a bell and three
// villagers within 48, standing in for RCT's bell and three occupied beds) one that stays about; else, for a player who
// carries a Trainer Card and is in no series or has finished theirs, one sent to them, which walks to them (here by
// following them as its owner) and which the card points at. One no player has come within 128 blocks of for 600
// ticks goes. Used, it shows what it offers: a Trainer Card for emeralds and apricorns (2 to 4 times, restocked after
// 6000 to 24000 ticks), and each series the player may start, paid with a Trainer Card, which comes back named for the
// series (SeriesSwitchOffer). Starting a series resets the progress of the one before; Freeroam, once a series is done,
// pauses it with no level cap, and choosing that series again continues it.
export const TA = "cobblemon:trainer_association";
const TA_SPAWN_TICKS = 400, TA_MIN = 25, TA_MAX = 70, TA_VERTICAL = 30;
const TA_DESPAWN_DISTANCE = 128, TA_DESPAWN_TICKS = 600, TA_OFFER = "cobblemon:ta_offer";
const APRICORNS = ["black", "blue", "green", "pink", "red", "white", "yellow"].map((c) => `cobblemon:${c}_apricorn`);
const taFor = new Map();       // player id -> the Association sent to them
const taIdle = new Map();      // Association id -> ticks with no player near
function nearestAssociation(player) {
    let best, bestD = Infinity;
    for (const { typeId: id } of DimensionTypes.getAll()) {
        let list = [];
        try { list = world.getDimension(id).getEntities({ type: TA }); } catch (e) { continue; }
        for (const ta of list) {
            const d = ta.dimension.id === player.dimension.id ? Math.hypot(ta.location.x - player.location.x, ta.location.z - player.location.z) : Infinity;
            if (!best || d < bestD) { best = { dim: ta.dimension.id, x: ta.location.x, z: ta.location.z }; bestD = d; }
        }
    }
    return best;
}
// a spot 25 to 70 blocks off along each axis, either way, on the ground, as nextPos picks it
function associationSpot(player) {
    const dim = player.dimension, { x: px, y: py, z: pz } = player.location;
    for (let tries = 0; tries < 8; tries++) {
        const off = () => (TA_MIN + Math.floor(Math.random() * (TA_MAX - TA_MIN))) * (Math.random() < 0.5 ? -1 : 1);
        const x = Math.floor(px) + off(), z = Math.floor(pz) + off();
        for (let y = Math.floor(py) + TA_VERTICAL; y >= Math.floor(py) - TA_VERTICAL; y--) {
            let ground, feet, head;
            try { ground = dim.getBlock({ x, y, z }); feet = ground?.above(); head = feet?.above(); } catch (e) { break; }
            if (!ground || !feet || !head) continue;
            if (ground.isAir || ground.isLiquid || !feet.isAir || !head.isAir) continue;
            return { x: x + 0.5, y: y + 1, z: z + 0.5 };
        }
    }
    return undefined;
}
function nearVillage(player) {
    const dim = player.dimension, at = player.location;
    if (dim.getEntities({ type: "minecraft:villager_v2", location: at, maxDistance: 48 }).length < 3) return false;
    try {
        const volume = new BlockVolume({ x: at.x - 48, y: at.y - 16, z: at.z - 48 }, { x: at.x + 48, y: at.y + 16, z: at.z + 48 });
        return dim.getBlocks(volume, { includeTypes: ["minecraft:bell"] }, true).getCapacity() > 0;
    } catch (e) { return false; }
}
function spawnAssociation(player, sentTo) {
    const spot = associationSpot(player);
    if (!spot) return false;
    let ta;
    try { ta = player.dimension.spawnEntity(TA, spot); } catch (e) { return false; }
    ta.nameTag = RCT_TEXT["entity.rctmod.trainer_association"] ?? "Trainer Association";
    if (sentTo) {
        try { ta.getComponent(EntityComponentTypes.Tameable)?.tame(player); ta.triggerEvent("cobblemon:follow"); } catch (e) { }
        taFor.set(player.id, ta.id);
    }
    return true;
}
// the Association's item offer, rolled once per Association and kept on it: emeralds and apricorns for a Trainer Card
function associationOffer(ta) {
    let offer;
    try { offer = JSON.parse(ta.getDynamicProperty(TA_OFFER) ?? "null"); } catch (e) { }
    if (!offer) {
        const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
        offer = { emeralds: between(1, 8), apricorn: APRICORNS[between(0, APRICORNS.length - 1)], apricorns: between(1, 5), max: between(2, 4), used: 0, restock: 0 };
    }
    if (offer.used > 0 && system.currentTick >= offer.restock) { offer.used = 0; offer.restock = 0; }
    ta.setDynamicProperty(TA_OFFER, JSON.stringify(offer));
    return offer;
}
const stars = (n, m = 10) => "★".repeat(Math.floor(Math.min(n, m) / 2)) + (n % 2 ? "⯪" : "") + "☆".repeat(Math.floor((m - Math.min(n, m)) / 2));
// the series a player may start here (TrainerAssociation.updateOffersFor): not the one they are in; Freeroam only once
// a series is completed (freeroamRequiresCompletedSeries); in Freeroam, only the series they paused
export function associationSeries(player) {
    const current = rctSeries(player), completed = jsonProp(player, RCT_COMPLETED, {});
    return Object.keys(RCT_SERIES_DATA).filter((sid) => sid !== current)
        .filter((sid) => sid !== "freeroam" || Object.values(completed).some((n) => n > 0))
        .filter((sid) => current !== "freeroam" || !player.getDynamicProperty(RCT_PREVIOUS) || sid === player.getDynamicProperty(RCT_PREVIOUS))
        .filter((sid) => RCT_SERIES_DATA[sid].requiredSeries.every((group) => group.some((r) => (completed[r] ?? 0) > 0)));
}
function showAssociation(player, ta) {
    const offer = associationOffer(ta), series = associationSeries(player);
    const t = (k) => RCT_TEXT[k] ?? k;
    const emeraldLeft = offer.max - offer.used;
    const apricornName = offer.apricorn.split(":")[1].replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const form = new ActionFormData().title(t("entity.rctmod.trainer_association"));
    const actions = [];
    form.button(join(CARD_TITLE, "\n", tr("cbm.rct.card_price", "%1$s Emerald, %2$s %3$s", offer.emeralds, offer.apricorns, keyed(`item.${offer.apricorn}.name`, apricornName)), emeraldLeft > 0 ? "" : keyed("cbm.rct.sold_out", " (sold out)")), "textures/items/rct/trainer_card");
    actions.push(() => {
        if (emeraldLeft <= 0) { player.sendMessage(join("§7", keyed("cbm.rct.no_cards", "The Trainer Association has no more cards for now."))); return; }
        if (countItem(player, "minecraft:emerald") < offer.emeralds || countItem(player, offer.apricorn) < offer.apricorns) {
            player.sendMessage(join("§7", tr("cbm.rct.need_price", "You need %1$s Emerald and %2$s %3$s.", offer.emeralds, offer.apricorns, keyed(`item.${offer.apricorn}.name`, apricornName)))); return;
        }
        takeItem(player, "minecraft:emerald", offer.emeralds); takeItem(player, offer.apricorn, offer.apricorns);
        player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(new ItemStack(CARD, 1));
        offer.used++;
        if (!offer.restock) offer.restock = system.currentTick + 6000 + Math.floor(Math.random() * 18000);
        ta.setDynamicProperty(TA_OFFER, JSON.stringify(offer));
    });
    for (const sid of series) {
        const data = RCT_SERIES_DATA[sid];
        form.button(`${data.title}\n${sid === "freeroam" ? "" : stars(data.difficulty)}`, "textures/items/rct/trainer_card");
        actions.push(() => showSeriesOffer(player, ta, sid));
    }
    if (!series.length) form.body(join("§7", keyed("cbm.rct.no_series", "There is no other series for you to start right now.")));
    form.show(player).then((r) => { if (!r.canceled) actions[r.selection]?.(); }).catch(() => { });
}
// a series chosen: the card is taken and given back named for the series (SeriesSwitchOffer)
export function startSeries(player, sid, ta) {
    const data = RCT_SERIES_DATA[sid], t = (k) => RCT_TEXT[k] ?? k;
    const resuming = rctSeries(player) === "freeroam" && player.getDynamicProperty(RCT_PREVIOUS) === sid;
    takeItem(player, countItem(player, CARD) > 0 ? CARD : CARD_GLINT, 1);
    const card = new ItemStack(CARD, 1);
    card.nameTag = data.title;
    try { card.setLore([data.description]); } catch (e) { }
    player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(card);
    const before = rctSeries(player);
    if (sid === "freeroam") player.setDynamicProperty(RCT_PREVIOUS, before);
    else if (!resuming) player.setDynamicProperty(RCT_DEFEATS, undefined);   // a new series starts from nothing
    player.setDynamicProperty(RCT_SERIES, sid);
    rctSyncCap(player);
    const title = sid === "freeroam" ? "gui.rctmod.title.series_paused" : resuming ? "gui.rctmod.title.series_continued" : "gui.rctmod.title.series_started";
    try { player.onScreenDisplay.setTitle(t(title), { subtitle: RCT_SERIES_DATA[sid === "freeroam" ? before : sid]?.title ?? data.title, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }); } catch (e) { }
    // the one sent to this player has done its job: it stops following them
    if (ta && taFor.get(player.id) === ta.id) { try { ta.triggerEvent("cobblemon:stay"); } catch (e) { } taFor.delete(player.id); }
}
function showSeriesOffer(player, ta, sid) {
    const data = RCT_SERIES_DATA[sid], t = (k) => RCT_TEXT[k] ?? k;
    const completed = jsonProp(player, RCT_COMPLETED, {})[sid] ?? 0;
    const resuming = rctSeries(player) === "freeroam" && player.getDynamicProperty(RCT_PREVIOUS) === sid;
    const body = [data.description, ""];
    if (sid !== "freeroam") {
        body.push(`${t("gui.rctmod.trainer_association.difficulty")}: ${stars(data.difficulty)}`, `${t("gui.rctmod.trainer_association.completed")}: ${completed}`, "");
        body.push(resuming ? `§6${t("gui.rctmod.trainer_association.series_continue")}` : `§l§6${t("gui.rctmod.trainer_association.important")}§r\n§6${t("gui.rctmod.trainer_association.series_reset")}`);
    }
    new MessageFormData().title(data.title).body(body.join("\n") + "\n\n§7Costs one Trainer Card.")
        .button1("Not now").button2(sid === "freeroam" ? "Take a break" : resuming ? "Continue" : "Start")
        .show(player).then((r) => {
            if (r.canceled || r.selection !== 1) return;
            if (!hasCard(player)) { player.sendMessage(join("§7", keyed("cbm.rct.need_card", "You need a Trainer Card to start a series."))); return; }
            startSeries(player, sid, ta);
        }).catch(() => { });
}
// TrainerCardScreen, on RCT's own card (port.py's create_trainer_card_ui): the player's face, level cap and wins, and the
// trainers of the series, filtered by type with RCT's cycle button (the series' title for all of them, then each type the
// series has), a page of TC_ROWS at a time; the box leaves out the trainers not beaten yet but the next ones. A trainer
// tapped shows its own pages in the same rows (TrainerInfoWidget). The card remembers the filter, the box and the page.
const CARD_TITLE = keyed("gui.rctmod.trainer_card.title", "Trainer Card"), LEVEL_CAP = keyed("gui.rctmod.trainer_card.level_cap", "Level Cap");
const TOTAL = keyed("gui.rctmod.trainer_card.total", "Total"), TYPE = keyed("gui.rctmod.trainer_card.type", "Type");
const CARD_PAGES = {
    overview: keyed("gui.rctmod.trainer_card.overview", "Overview"), spawning: keyed("gui.rctmod.trainer_card.spawning", "Spawning"), team: keyed("gui.rctmod.trainer_card.team", "Team"),
};
const CARD_UI = "textures/ui/cobblemon/trainer_card", GREEN = "§a", NEXT = "§6", ROW_WIDTH = 150;
const cardView = new Map();   // player id -> { filter, page, undefeated }
const speciesNames = new Map();   // a team member's species -> its name, as Cobblemon gives it (species.get)
async function speciesName(typeId) {
    if (!speciesNames.has(typeId)) {
        let name;
        try { name = (await api.request("species.get", { species: typeId })).name; } catch (e) { name = itemName(typeId.replace(/:p\d+_/, ":")); }
        speciesNames.set(typeId, name);
    }
    return speciesNames.get(typeId);
}
// a string's width in the game's font, and the string cut to one (Java scrolls a long name; a label here would wrap it)
const NARROW = { " ": 4, i: 2, "!": 2, ".": 2, ",": 2, ":": 2, ";": 2, "|": 2, "'": 2, l: 3, "`": 3, t: 4, I: 4, "[": 4, "]": 4, f: 5, k: 5, "(": 5, ")": 5 };
const textWidth = (s) => [...s].reduce((n, c) => n + (NARROW[c] ?? 6), 0);
export function fitText(s, width) {
    if (textWidth(s) <= width) return s;
    let out = "";
    for (const c of s) { if (textWidth(`${out}${c}..`) > width) break; out += c; }
    return `${out.trimEnd()}..`;
}
// a row's button text: the right part padded with "`" to TC_RIGHT bytes (the screen takes the padding off), then the left
// part, which may be a RawMessage
function cardRow(left, right = "", colour = GREEN) {
    const end = right === "" ? "" : `${colour}${right}`;
    let used = 0;
    for (const c of end) used += utf8Length(c);
    const head = `${end}${"`".repeat(Math.max(0, TC_RIGHT - used))}${colour}`;
    return typeof left === "string" ? head + fitText(left, ROW_WIDTH - textWidth(String(right))) : join(head, left);
}
const cardNumber = (n) => `${String(n).padStart(4, "0")}: `;
// a trainer as the list and its own pages name it: its name once beaten, "Next: Leader" while it is up next (RCT scrambles
// its name, which a form shows as noise), ??? before that
function cardName(id, number, beaten, isNext) {
    if (beaten) return cardNumber(number) + RCT_TRAINERS[id].name;
    return isNext ? join(cardNumber(number), tr("cbm.rct.next_row", "Next: %1$s", rctType(id))) : `${cardNumber(number)}???`;
}
const winCount = (n) => (n > 9000 ? ">9k" : n > 999 ? `${n % 1000 ? ">" : ""}${Math.floor(n / 1000)}k` : String(n));   // TrainerListWidget.createEntry
// the list as the card shows it: the types its button goes through, the entries of the chosen one and the total
// (PlayerInfoWidget.getTotalDefeats: every win, or with the box off each trainer beaten once)
export function cardList(player, view) {
    const defeats = rctDefeats(player), next = new Set(rctNext(player)), typeId = (id) => RCT_TRAINERS[id]?.type ?? "normal";
    const all = rctOrder(player).map((id, i) => ({ id, number: i + 1, wins: defeats[id] ?? 0, next: next.has(id) }));
    const has = new Set(all.map((e) => typeId(e.id))), filters = ["all", ...Object.keys(RCT_TYPES).filter((t) => has.has(t))];
    const filter = filters.includes(view.filter) ? view.filter : "all", ofType = (id) => filter === "all" || typeId(id) === filter;
    const entries = all.filter((e) => ofType(e.id) && (view.undefeated || e.next || e.wins > 0));
    const total = Object.entries(defeats).reduce((n, [id, c]) => n + (c > 0 && ofType(id) ? (view.undefeated ? c : 1) : 0), 0);
    return { filters, filter, entries, total };
}
// a trainer's own pages (TrainerInfoWidget): Overview (its type, the cap it needs and gives, the trainers still required),
// Spawning once it is up next (its signature item, the biome tags it spawns in and keeps out of) and Team once beaten
export async function cardInfo(player, id, isNext) {
    const t = RCT_TRAINERS[id], sid = rctSeries(player), beaten = (rctDefeats(player)[id] ?? 0) > 0;
    const later = rctOrder(player).filter((x) => RCT_TRAINERS[x].requires.some((g) => g.includes(id))).map((x) => RCT_TRAINERS[x].level);
    const cap = Math.max(rctInitialCap(), t.level), reward = later.length ? Math.max(cap, Math.min(...later)) : 100;
    const missing = t.requires.filter((g) => !g.some((x) => !RCT_TRAINERS[x] || !rctInSeries(x, sid) || rctDone(player, x)));
    const line = (left, right) => cardRow(typeof left === "string" ? `  ${left}` : join("  ", left), right);
    const pages = [["overview", [line(join(TYPE, ":"), rctType(id)), line(join(LEVEL_CAP, ":"), `${cap} -> ${reward}`),
        ...(missing.length ? [line(keyed("gui.rctmod.trainer_card.required_trainers", "Required Trainers"))] : []),
        // the trainers that can stand in for each other (the two Agathas), each name once
        ...missing.map((g) => line(`  ${[...new Set(g.map((x) => RCT_TRAINERS[x]?.name ?? x))].join(" / ")}`))]]];
    if (beaten || isNext) pages.push(["spawning", [
        ...(t.sig ? [line(keyed("gui.rctmod.trainer_card.signature_item", "Signature Item")), line(join("  ", keyed(`item.${t.sig}.name`, itemName(t.sig))))] : []),
        ...(t.swf <= 0 ? [line(keyed("cbm.rct.gym_only", "Found in its gym only"))] : []),
        line(keyed("gui.rctmod.trainer_card.biomes", "Biomes")),
        ...(t.biomes.length ? t.biomes.map((b) => line(`  ${rctBiomeName(b)}`)) : [line(join("  ", keyed("cbm.rct.anywhere", "anywhere")))]),
        ...t.noBiomes.map((b) => line(join("  ", tr("cbm.rct.not_biomes", "(not %1$s)", rctBiomeName(b)))))]]);
    if (beaten) pages.push(["team", await Promise.all(t.team.map(async (m) => line(`${REGIONAL[m.form] ?? ""}${await speciesName(m.t)}`, `Lv. ${m.lv}`)))]);
    return pages;
}
// the form's buttons in the order the screen draws them (TC_BUTTONS, then the rows)
export function cardButtons({ type, typeOn, box, prev, next, name, cap, total, rows }) {
    const face = { type: [type, typeOn ? "type" : "type_none"], box: ["", box], prev: ["", prev ? "prev" : "prev_none"], next: ["", next ? "next" : "next_none"], close: ["", "close"],
        name: [`§f§o${name}`], cap_label: [LEVEL_CAP], cap: [`§f${cap}`], total_label: [TOTAL], total: [`§f${total}`],
        hint: [join("§7", keyed("cbm.rct.hold_hint", "Hold the card to point at your next trainer."))] };
    const buttons = TC_BUTTONS.map((b) => [face[b][0], `${CARD_UI}/${face[b][1] ?? "none"}`]);
    for (let i = 0; i < TC_ROWS; i++) buttons.push(rows[i] === undefined ? ["", `${CARD_UI}/none`] : [rows[i], `${CARD_UI}/row`]);
    return buttons;
}
// the card shown: resolves to the button chosen (its name in TC_BUTTONS, or a row's index), nothing when it was closed
async function cardForm(player, parts) {
    const form = new ActionFormData().title("cbm:trainer_card");
    for (const [text, texture] of cardButtons({ name: player.name, cap: rctLevelCap(player), ...parts })) form.button(text, texture);
    // the routed form's last element (Cobblemon's route_forms): the title padded, so the client builds the header route's screens alone
    form.header(padBytes("cbm:trainer_card", ROUTE_TITLE_WIDTH));
    const r = await form.show(player);
    if (r.canceled || r.selection === undefined || TC_BUTTONS[r.selection] === "close") return undefined;
    return TC_BUTTONS[r.selection] ?? r.selection - TC_BUTTONS.length;
}
export async function showTrainerCard(player) {
    const view = { filter: "all", page: 0, undefeated: true, ...cardView.get(player.id) };
    for (;;) {
        const { filters, filter, entries, total } = cardList(player, view), pages = Math.max(1, Math.ceil(entries.length / TC_ROWS));
        view.filter = filter; view.page = Math.min(view.page, pages - 1);
        cardView.set(player.id, view);
        const shown = entries.slice(view.page * TC_ROWS, (view.page + 1) * TC_ROWS), series = RCT_SERIES_DATA[rctSeries(player)];
        const picked = await cardForm(player, {
            type: filter !== "all" ? RCT_TYPES[filter].name : series ? fitText(series.title, 140) : keyed("cbm.rct.no_series_name", "No Series"), typeOn: true,
            box: view.undefeated ? "box_tick" : "box", prev: view.page > 0, next: view.page < pages - 1, total,
            rows: shown.map((e) => cardRow(cardName(e.id, e.number, e.wins > 0, e.next), winCount(e.wins), e.next && !e.wins ? NEXT : GREEN)),
        });
        if (picked === undefined) return;
        if (picked === "type") { view.filter = filters[(filters.indexOf(filter) + 1) % filters.length]; view.page = 0; }
        else if (picked === "box") { view.undefeated = !view.undefeated; view.page = 0; }
        else if (picked === "prev") view.page = Math.max(0, view.page - 1);
        else if (picked === "next") view.page = Math.min(pages - 1, view.page + 1);
        else if (shown[picked] && !await showCardTrainer(player, shown[picked])) return;
    }
}
// a trainer's pages; resolves to true to go back to the list, false when the card was closed
async function showCardTrainer(player, entry) {
    const pages = await cardInfo(player, entry.id, entry.next);
    for (let page = 0; ;) {
        const [key, lines] = pages[page];
        const picked = await cardForm(player, {
            type: join("§7", CARD_PAGES[key]), typeOn: false, box: "box_none", prev: page > 0, next: page < pages.length - 1, total: entry.wins,
            rows: [cardRow(cardName(entry.id, entry.number, entry.wins > 0, entry.next), "§c[X]", entry.next && !entry.wins ? NEXT : GREEN), ...lines],
        });
        if (picked === undefined) return false;
        if (picked === 0) return true;   // the first row, whose right end is RCT's red [X]
        if (picked === "prev") page = Math.max(0, page - 1);
        else if (picked === "next") page = Math.min(pages.length - 1, page + 1);
    }
}

// the testing script events: "/scriptevent rctmod:gym <id or name>" battles a trainer without the order or the level
// cap (the nearest one within 16 blocks, or one called up beside the player), "/scriptevent rctmod:gym_reset" forgets
// the player's series and defeats. Cobblemon EX answers its old cobblemon:gym and cobblemon:gym_reset too.
function scriptEvent(id, source, message) {
    const what = id.slice(id.indexOf(":") + 1);
    if (source?.typeId !== "minecraft:player") return;
    if (what === "gym") {
        const want = message.trim().toLowerCase(), n = RCT_TRAINER_IDS.findIndex((tid) => tid.includes(want) || RCT_TRAINERS[tid].name.toLowerCase().includes(want));
        if (!want || n < 0) { source.sendMessage(`§7Any of RCT's ${RCT_TRAINER_IDS.length} trainers by part of its id or name`); return; }
        let npc = source.dimension.getEntities({ type: TRAINER, location: source.location, maxDistance: 16 }).find((e) => trainerOf(e) === RCT_TRAINER_IDS[n]);
        if (!npc) npc = spawnTrainer(source.dimension, { x: source.location.x + 3, y: source.location.y, z: source.location.z }, RCT_TRAINER_IDS[n]);
        if (npc) system.runTimeout(() => startGymBattle(source, npc, RCT_TRAINER_IDS[n]), 2);
    } else if (what === "gym_reset") {
        source.setDynamicProperty(RCT_DEFEATS, undefined); source.setDynamicProperty(RCT_SERIES, undefined); source.setDynamicProperty(RCT_PREVIOUS, undefined);
        rctSyncCap(source);
        source.sendMessage(`§7Your gym challenge is reset: no trainers beaten, level cap back to ${rctInitialCap()}.`);
    }
}

// everything in the world this pack listens to, started once the add-on is connected (main.js)
let started = false;
export function initRct(connection) {
    api = connection;
    if (started) return;
    started = true;
    loadSettings();
    initRctWorld({ level: partyLevel, series: rctSeries, levelCap: rctLevelCap, unlocked: rctUnlocked, next: rctNext,
        canBattle: (player, npc) => gymCanBattle(player, npc), startBattle: startGymBattle, inBattle: (npc) => trainerBusy(npc) });
    api.on("battle.started", ({ players }) => { for (const id of players ?? []) inBattle.add(String(id)); });
    api.on("battle.ended", battleEnded);
    world.afterEvents.playerSpawn.subscribe(({ player }) => { rctSyncCap(player); refreshParty(player); });
    for (const player of world.getPlayers()) { rctSyncCap(player); refreshParty(player); }
    system.runInterval(() => { for (const player of world.getPlayers()) { rctSyncCap(player); refreshParty(player); } }, 200);
    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
        const type = event.target?.typeId;
        if (type !== TRAINER && type !== TA) return;
        event.cancel = true;
        const { player, target } = event;
        system.run(() => { if (target.isValid) (type === TA ? showAssociation : gymTalk)(player, target); });
    });
    world.afterEvents.itemUse.subscribe(({ itemStack, source }) => {
        if (isCard(itemStack?.typeId) && source?.typeId === "minecraft:player") showTrainerCard(source).catch((e) => console.warn(`[rctmod] the Trainer Card: ${e?.message ?? e}`));
    });
    system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity, message }) => {
        if (id === "rctmod:config") {
            const said = configure(message);
            try { sourceEntity?.sendMessage?.(said); } catch (e) { }
            console.warn(`[rctmod] ${said}`);
            return;
        }
        if (["rctmod:gym", "rctmod:gym_reset", "cobblemon:gym", "cobblemon:gym_reset"].includes(id)) scriptEvent(id, sourceEntity, message ?? "");
    });
    // the Associations: one near a village, or one sent to a player with a card and no series to play
    system.runInterval(() => {
        for (const player of world.getPlayers()) {
            // in any dimension, as RCT's spawns (canSpawnNearby, with no dimension blacklisted)
            const near = player.dimension.getEntities({ type: TA, location: player.location, maxDistance: TA_MAX });
            if (near.length) continue;
            const sent = taFor.get(player.id) && world.getEntity(taFor.get(player.id));
            if (!sent) taFor.delete(player.id);
            if (nearVillage(player)) spawnAssociation(player, false);
            else if (!sent && hasCard(player) && (!rctSeries(player) || rctSeriesDone(player))) spawnAssociation(player, true);
        }
    }, TA_SPAWN_TICKS);
    system.runInterval(() => {
        for (const ta of DimensionTypes.getAll().flatMap(({ typeId: d }) => { try { return world.getDimension(d).getEntities({ type: TA }); } catch (e) { return []; } })) {
            const near = ta.dimension.getPlayers({ location: ta.location, maxDistance: TA_DESPAWN_DISTANCE }).length > 0;
            const idle = near ? 0 : (taIdle.get(ta.id) ?? 0) + 20;
            if (idle >= TA_DESPAWN_TICKS) { taIdle.delete(ta.id); try { ta.remove(); } catch (e) { } continue; }
            taIdle.set(ta.id, idle);
        }
    }, 20);
    // the held card: its glint while it has a target, and the arrow pointing there
    system.runInterval(() => {
        for (const player of world.getPlayers()) {
            let held;
            try { held = player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Mainhand)?.typeId; } catch (e) { }
            if (!isCard(held)) continue;
            const target = cardTarget(player);
            // TrainerCard.isFoil: the card glints while it has a target. A Bedrock item's glint is fixed, so the held card
            // is swapped for its glinting twin (rctmod:trainer_card_glint) and back, keeping its name and lore
            const want = target ? CARD_GLINT : CARD;
            if (held !== want) {
                try {
                    const equip = player.getComponent(EntityComponentTypes.Equippable), old = equip?.getEquipment(EquipmentSlot.Mainhand);
                    if (old) { const swap = new ItemStack(want, 1); swap.nameTag = old.nameTag; try { swap.setLore(old.getLore()); } catch (e) { } equip.setEquipment(EquipmentSlot.Mainhand, swap); }
                } catch (e) { }
            }
            if (!target) {
                // nothing to point at yet: no Association about for a player in no series, or no trainer to battle near a
                // player in one, who may be standing at a gym whose spot marker has not had its random tick yet
                if (rctSeries(player) && !rctSeriesDone(player)) siteScan(player);
                const line = rctSeries(player) && !rctSeriesDone(player) ? "§7No gym found yet. Explore: the card points to the next one you pass near."
                    : "§7A Trainer Association will find you soon: keep the card on you.";
                try { player.onScreenDisplay.setActionBar(line); } catch (e) { }
                continue;
            }
            let arrow;
            if (target.dim !== player.dimension.id) arrow = ARROWS[Math.floor(system.currentTick / 5) % 8];
            else {
                const yaw = player.getRotation().y, dx = target.x - player.location.x, dz = target.z - player.location.z;
                const bearing = (Math.atan2(-dx, dz) * 180) / Math.PI;   // Minecraft yaw: 0 is south, 90 west
                arrow = ARROWS[(Math.round((((bearing - yaw) % 360) + 360) % 360 / 45)) % 8];
            }
            try { player.onScreenDisplay.setActionBar(`§c${arrow}`); } catch (e) { }
        }
    }, 5);
}
