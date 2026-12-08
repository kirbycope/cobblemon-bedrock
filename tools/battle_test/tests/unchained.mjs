// scripts/counter.js and scripts/unchained.js (Cobblemon Counter and Cobblemon Unchained, with Tim Core's matcher and
// reservations): the records, streaks and scores, the chat line, the Counter's lines and commands, the boosters' points,
// rolls and boosts, the matcher, main.js's hooks and views, the object settings, and what port.py writes for them
import { M, D, check, mod, flush } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const C = await mod("counter.js");
const U = await mod("unchained.js");
const { makeSettings } = await mod("settings.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };
const name = (s) => ({ pikachu: "Pikachu", vulpix: "Vulpix", unown: "Unown", aegislash: "Aegislash" })[s] ?? s;
const S = (over = {}) => ({ ...C.SETTINGS, ...over });

// --- Counter: the data ------------------------------------------------------------------------------------------------
check("a species is its identifier's path, the dex number left off", C.speciesOf("cobblemon:p0025_pikachu") === "pikachu" && C.speciesOf("cobblemon:p0122_mrmime") === "mrmime");
check("a look's form is Cobblemon's name for it, Normal for the species itself",
    C.formOf("cobblemon:p0037_vulpix", 0) === "Normal" && C.formOf("cobblemon:p0037_vulpix", 2) === "Alola" && C.formOf("cobblemon:p0201_unown", 6) === "B");
check("the mod's 33 species form overrides", (await mod("counter_data.js")).COUNTER_OVERRIDES.length === 33);
check("an override counts Blade Aegislash as the Normal one, and an Unown letter as Normal",
    C.overrideFor("aegislash", "Blade")?.form === "Normal" && C.overrideFor("unown", "B")?.form === "Normal" && C.overrideFor("pikachu", "Normal") === null);

// --- Counter: records and streaks ---------------------------------------------------------------------------------------
{
    const d = C.emptyData();
    C.record(d, "ko", "pikachu", "Normal"); const r = C.record(d, "ko", "pikachu", "Normal");
    check("a record adds to the count and the streak goes on", r.count === 2 && r.streak === 2 && d.ko.streak.species === "pikachu");
    const v = C.record(d, "ko", "vulpix", "Normal");
    check("another species starts the streak again at 1, the counts kept", v.streak === 1 && C.countScore(d, "ko", "pikachu") === 2 && C.streakScore(d, "ko", "pikachu") === 0);
    const a = C.record(d, "ko", "vulpix", "Alola");
    check("another form of the same species breaks the streak too", a.streak === 1 && d.ko.streak.form === "Alola");
    check("each counter type keeps its own", C.countScore(d, "capture") === 0 && C.countScore(d, "ko") === 4);
    const u = C.emptyData(); C.record(u, "capture", "unown", "B"); const u2 = C.record(u, "capture", "unown", "C");
    check("overridden forms share a streak (every Unown letter is Normal)", u2.streak === 2 && u2.form === "Normal" && C.countScore(u, "capture", "unown", "Z") === 2);
    const g = C.emptyData(), s = S({ ignoreFormFor: ["hatch"] });
    C.record(g, "hatch", "vulpix", "Normal", s); const g2 = C.record(g, "hatch", "vulpix", "Alola", s);
    check("a counter type in ignoreFormFor counts every form as one (untracked)", g2.form === "untracked" && g2.streak === 2 && C.streakScore(g, "hatch", "vulpix", "Normal", s) === 2);
    check("a species' count is every form's, a form's its own", C.countScore(d, "ko", "vulpix") === 2 && C.countScore(d, "ko", "vulpix", "Alola") === 1);
    check("a streak score with no species is the streak's count", C.streakScore(d, "ko") === 1);
    C.breakStreak(d, "ko");
    check("breakStreak with no cause leaves no streak at all", d.ko.streak.species === C.EMPTY && d.ko.streak.count === 0);
    C.setScore(d, "capture", "streak", "pikachu", "Normal", 30);
    check("a streak set is that species and form's", C.streakScore(d, "capture", "pikachu", "Normal") === 30 && C.streakScore(d, "capture", "vulpix", "Normal") === 0);
    C.adjustScore(d, "capture", "count", "pikachu", "Normal", -5);
    check("a score is never taken under 0", C.countScore(d, "capture", "pikachu", "Normal") === 0);
    const old = C.normalize({ ko: { count: { pikachu: { Normal: 3 } }, streak: { species: "pikachu", form: "Normal", count: 3 } } });
    check("saved records missing a counter type get an empty one", old.capture.streak.species === C.EMPTY && old.ko.count.pikachu.Normal === 3);
}

// --- Counter: what is told and shown -------------------------------------------------------------------------------------
check("a record is told with its count and streak", C.broadcastLine("ko", "Pikachu", "Normal", 12, 5) === "Knocked out a Pikachu (Count 12/Streak 5)");
check("a form other than Normal is named after the species", C.broadcastLine("capture", "Vulpix", "Alola", 1, 1) === "Captured a Vulpix Alola (Count 1/Streak 1)");
check("a set count is told without a streak", C.broadcastLine("fish", "Magikarp", "Normal", 30, null) === "Fished a Magikarp (Count 30)");
check("noBroadcastFor and minimumStreakForBroadcast keep it quiet",
    C.broadcastLine("ko", "Pikachu", "Normal", 1, 1, S({ noBroadcastFor: ["ko"] })) === null && C.broadcastLine("ko", "Pikachu", "Normal", 1, 4, S({ minimumStreakForBroadcast: 5 })) === null
    && C.broadcastLine("ko", "Pikachu", "Normal", 1, 5, S({ minimumStreakForBroadcast: 5 })) !== null);
{
    const d = C.emptyData();
    C.record(d, "capture", "pikachu", "Normal"); C.record(d, "capture", "pikachu", "Normal"); C.record(d, "ko", "vulpix", "Alola");
    const streak = C.tooltipLines(d, null, name);
    check("the Counter in Streak Mode: each counter type's streak, or none", streak[0] === "§3Streak Mode" && streak[1] === "Captured 2 Pikachu in a row"
        && streak[2] === "Knocked out 1 Alola Vulpix in a row" && streak[3] === "No active resurrection streak" && streak.at(-1) === "§2Use on a Pokemon to switch to Count Mode", streak.join(" | "));
    const count = C.tooltipLines(d, { species: "pikachu", form: "Normal" }, name);
    check("used on a Pokemon, its species and form's counts (Count Mode)", count[0] === "§2Count Mode" && count[1] === "Captured 2 Pikachu" && count[2] === "Knocked out 0 Pikachu"
        && count.at(-1) === "§3Use to switch to Streak Mode", count.join(" | "));
}
{
    const d = C.emptyData();
    C.record(d, "capture", "pikachu", "Normal"); C.record(d, "capture", "vulpix", "Normal");
    const get = C.runCommand(d, { action: "get", player: "Ash", type: "capture", scoreType: "count" }, name);
    check("/cobbled_counter get: the player's total", get.score === 2 && get.text === "Ash Capture Count: 2", get.text);
    const sp = C.runCommand(d, { action: "get_species", player: "Ash", type: "capture", scoreType: "streak", species: "vulpix" }, name);
    check("get_species: a species' score", sp.score === 1 && sp.text === "Ash Vulpix Capture Streak: 1", sp.text);
    const fm = C.runCommand(d, { action: "get_form", player: "Ash", type: "capture", scoreType: "count", species: "pikachu", form: "Normal" }, name);
    check("get_form: a form's score", fm.text === "Ash Pikachu Normal Capture Count: 1", fm.text);
    const set = C.runCommand(d, { action: "set", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 30 }, name);
    check("set, add and reduce change a score and say so in the mod's words", set.text === "Set Ash Knock Out Streak to 30" && C.streakScore(d, "ko", "pikachu", "Normal") === 30
        && C.runCommand(d, { action: "add", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 5 }, name).text === "Added 5 to Ash Knock Out Streak"
        && C.runCommand(d, { action: "reduce", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 10 }, name).text === "Reduced 10 by Ash Knock Out Streak"
        && C.streakScore(d, "ko", "pikachu", "Normal") === 25);
    check("a change needs a species, a form and a score", !!C.runCommand(d, { action: "set", player: "Ash", type: "ko", scoreType: "count" }, name).error);
}

// --- Unchained: the boosters -------------------------------------------------------------------------------------------
check("18 boosters: hidden, iv and shiny, for spawn, egg, resurrection, fish, capture and snack", Object.keys(U.BOOSTERS).length === 18
    && U.boostersFor("spawn").join() === "hiddenSpawnBooster,ivSpawnBooster,shinySpawnBooster" && U.boostersFor("egg").join() === "hiddenEggBooster,ivEggBooster,shinyEggBooster");
check("the defaults are the mod's", JSON.stringify(U.SETTINGS.shinySpawnBooster.thresholds) === '{"100":1,"300":2,"500":3}' && U.SETTINGS.hiddenSpawnBooster.marbles === 5
    && JSON.stringify(U.SETTINGS.ivEggBooster.points) === '{"hatch":{"streak":1}}' && JSON.stringify(U.SETTINGS.shinyFishBooster.thresholds) === '{"75":1,"150":2,"300":3}'
    && JSON.stringify(U.SETTINGS.hiddenCaptureBooster.points) === "{}" && U.SETTINGS.boostActivatedHabitatSpawns === true);
{
    const cfg = U.SETTINGS.shinySpawnBooster, at = (n) => U.unlockedBoost(cfg, (ct, st) => (ct === "ko" && st === "streak" ? n : 0));
    check("a KO streak of 99 unlocks no shiny boost, 100 a boost of 1, 300 of 2, 500 of 3", at(99) === 0 && at(100) === 1 && at(299) === 1 && at(300) === 2 && at(900) === 3);
    const hidden = U.SETTINGS.hiddenSpawnBooster, h = (streak, count) => U.unlockedBoost(hidden, (ct, st) => (ct !== "ko" ? 0 : st === "streak" ? streak : count));
    check("a hidden ability is unlocked by one KO of the species in a row (99 points) and any count", h(0, 98) === 0 && h(0, 99) === 1 && h(1, 1) === 1);
    check("a booster with no thresholds unlocks its defaultValue", U.unlockedBoost(U.SETTINGS.ivCaptureBooster, () => 100) === 0);
}
check("a bad config is skipped with its reasons", U.configErrors("ivSpawnBooster", { ...U.SETTINGS.ivSpawnBooster, points: { kos: { streak: 1 } }, thresholds: { 5: 1.5 } }).length === 2
    && U.configErrors("hiddenSpawnBooster", { ...U.SETTINGS.hiddenSpawnBooster, marbles: 0 }).length === 1 && U.configErrors("shinySpawnBooster").length === 0);
// a Pokemon as the boosters see it
const pk = (over = {}) => {
    const p = { species: "pikachu", form: "Normal", speciesName: "Pikachu", info: { abilities: ["static"], hidden: ["lightningrod"] }, ability: "static", ivs: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 }, shiny: false,
        matches: () => true, ...over };
    p.setAbility = (a) => { p.gave = a; }; p.setIvs = (ivs) => { p.newIvs = ivs; }; p.makeShiny = () => { p.madeShiny = true; };
    return p;
};
const scores = (ko = 0, capture = 0) => (ct, st) => (ct === "ko" ? (st === "streak" ? ko : ko) : ct === "capture" && st === "streak" ? capture : 0);
{
    const p = pk(), r = U.runBooster("hiddenSpawnBooster", p, scores(1), seq(0.1, 0));
    check("a hidden ability: a draw under the boost out of 5 marbles wins it", r.applied && p.gave === "lightningrod" && r.notify === "Your hunt draws out a Normal Pikachu with its hidden ability!", r.notify);
    const lose = pk(), r2 = U.runBooster("hiddenSpawnBooster", lose, scores(1), seq(0.2));
    check("a draw of the boost or more loses", !r2.applied && lose.gave === undefined);
    const none = pk({ info: { abilities: ["levitate"], hidden: [] }, ability: "levitate" });
    check("one whose form has no hidden ability is not boosted", !U.runBooster("hiddenSpawnBooster", none, scores(1), seq(0)).applied);
    const has = pk({ ability: "lightningrod" }), r3 = U.runBooster("hiddenSpawnBooster", has, scores(1), seq(0, 0));
    check("one that has its hidden ability already is given a common one, as Cobblemon's changer does", r3.applied && has.gave === "static");
}
{
    const p = pk(), r = U.runBooster("ivSpawnBooster", p, scores(0, 10), seq(0.5));
    check("perfect IVs: a capture streak of 10 makes two IVs 31", r.applied && Object.values(p.newIvs).filter((v) => v === 31).length === 2 && r.notify === "Your hunt draws out a Normal Pikachu with perfect IVs!");
    const done = pk({ ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } });
    check("one with every IV at 31 already gets nothing and no message", !U.runBooster("ivSpawnBooster", done, scores(0, 30)).applied);
    const most = pk({ ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 0 } }), r2 = U.runBooster("ivSpawnBooster", most, scores(0, 30));
    check("a boost past the IVs left perfects what is left", r2.applied && most.newIvs.spe === 31);
}
{
    const p = pk(), r = U.runBooster("shinySpawnBooster", p, scores(300), seq(1.9 / 8192));
    check("shiny: a boost of 2 makes it shiny at 2 in 8192", r.applied && p.madeShiny && r.notify === "Your hunt draws out a shiny Normal Pikachu!");
    check("a roll of 2 in 8192 or more does not", !U.runBooster("shinySpawnBooster", pk(), scores(300), seq(2 / 8192)).applied);
    check("one shiny already is left alone", !U.runBooster("shinySpawnBooster", pk({ shiny: true }), scores(500), seq(0)).applied);
    check("fishing's thresholds are lower: a KO streak of 75", U.runBooster("shinyFishBooster", pk(), scores(75), seq(0)).notify === "Your fishing trip fished up a shiny Normal Pikachu!");
}
{
    const settings = { ...U.SETTINGS, ivEggBooster: { ...U.SETTINGS.ivEggBooster, breakStreakOnSuccess: ["hatch"], lockToPlayer: true, notifyPlayer: false } };
    const r = U.runBooster("ivEggBooster", pk(), (ct, st) => (ct === "hatch" && st === "streak" ? 20 : 0), seq(0), settings);
    check("a booster applied breaks the streaks it names, reserves with lockToPlayer, and keeps quiet without notifyPlayer", r.applied && r.breaks.join() === "hatch" && r.reserve && r.notify === null);
    const off = { ...U.SETTINGS, ivEggBooster: { ...U.SETTINGS.ivEggBooster, enabled: false } };
    check("a disabled booster does nothing", !U.runBooster("ivEggBooster", pk(), () => 120, seq(0), off).applied);
    const white = { ...U.SETTINGS, ivSpawnBooster: { ...U.SETTINGS.ivSpawnBooster, whitelist: ["charmander"] } };
    check("a whitelist leaves out a Pokemon it does not match", !U.runBooster("ivSpawnBooster", pk({ matches: () => false }), scores(0, 30), seq(0), white).applied
        && U.runBooster("ivSpawnBooster", pk({ matches: () => true }), scores(0, 30), seq(0), white).applied);
    const black = { ...U.SETTINGS, ivSpawnBooster: { ...U.SETTINGS.ivSpawnBooster, blacklist: ["pikachu"] } };
    check("a blacklist leaves out one it matches", !U.runBooster("ivSpawnBooster", pk({ matches: () => true }), scores(0, 30), seq(0), black).applied);
    const dbg = { ...U.SETTINGS, ivSpawnBooster: { ...U.SETTINGS.ivSpawnBooster, debug: true } };
    check("debug writes the booster's reasoning", U.runBooster("ivSpawnBooster", pk(), scores(0, 0), seq(0), dbg).log.includes("No boost unlocked"));
}

// --- Tim Core's matcher ---------------------------------------------------------------------------------------------------
{
    const view = { level: 20, ivs: { hp: 31, atk: 31, def: 0, spa: 0, spd: 0, spe: 0 }, friendship: 70, labels: ["legendary"], types: ["electric"], primaryType: "electric",
        secondaryType: undefined, eggGroups: ["field", "fairy"], ability: "static", form: "Normal", aspects: [], moves: ["thundershock"], matchesProps: (words) => words.join(" ") === "pikachu" };
    check("ranges: level_min and level_max, max_ivs", U.matcherMatches("level_min=10 level_max=20", view) && !U.matcherMatches("level_min=21", view) && U.matcherMatches("max_ivs=2", view) && !U.matcherMatches("max_ivs=3", view));
    check("sets: every listed type, any with any_type, none of not_types", !U.matcherMatches("types=electric,flying", view) && U.matcherMatches("types=electric,flying any_type", view)
        && !U.matcherMatches("not_types=electric", view) && U.matcherMatches("egg_groups=fairy", view) && U.matcherMatches("labels=legendary", view));
    check("the other words are Cobblemon's Pokemon properties", U.matcherMatches("pikachu", view) && !U.matcherMatches("raichu", view) && U.matcherMatches("pikachu level_min=5", view));
}

// --- the object settings --------------------------------------------------------------------------------------------------
{
    const t = makeSettings("Test", "test:settings", { n: 1, types: [], obj: { a: 1, b: { c: 2 }, flag: false } });
    let saved = {};
    const save = (c) => { saved = JSON.parse(JSON.stringify(c)); };
    t.configure('types ["ko"]', saved, save);
    check("a list setting takes JSON", JSON.stringify(t.values.types) === '["ko"]' && JSON.stringify(saved.types) === '["ko"]');
    t.configure("obj.a 5", saved, save);
    check("one field of an object setting, by that field's kind", t.values.obj.a === 5 && t.values.obj.flag === false && saved.obj.a === 5);
    t.configure('obj.b {"c":3}', saved, save); t.configure("obj.flag true", saved, save);
    check("an object field takes JSON, a true or false field true or false", t.values.obj.b.c === 3 && t.values.obj.flag === true);
    check("a field that is not there is refused", /has no field/.test(t.configure("obj.zzz 1", saved, save)));
    check("a value that is not JSON is refused", /takes JSON/.test(t.configure("types nope", saved, save)));
    t.configure("obj.a 1", saved, save); t.configure('obj.b {"c":2}', saved, save); t.configure("obj.flag false", saved, save);
    check("an object back at its default is no change", !("obj" in saved));
    t.apply({ obj: { a: 9 } });
    check("an object saved before a field was added keeps that field's default", t.values.obj.a === 9 && t.values.obj.b.c === 2);
}

// --- main.js --------------------------------------------------------------------------------------------------------------
// stand-ins: a player whose dynamic properties, messages and inventory are kept, and a Pokemon with a look
const fakePlayer = (id = "p1") => {
    const props = new Map(), said = [];
    return { id, name: "Ash", isValid: true, said, props, getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)),
        sendMessage: (t) => said.push(String(t)), getComponent: () => undefined, onScreenDisplay: { setActionBar: (t) => said.push(`bar:${t}`) } };
};
const fakeMon = (typeId, variant = 0) => {
    const props = new Map(), e = { typeId, id: `m-${Math.random()}`, isValid: true, variant, props,
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getDynamicPropertyIds: () => [...props.keys()],
        getComponent: (c) => (c === "minecraft:variant" ? { value: e.variant } : undefined), triggerEvent: (ev) => { const m = /set_variant_(\d+)/.exec(ev); if (m) e.variant = Number(m[1]); } };
    return e;
};
const PIKACHU = "cobblemon:p0025_pikachu", VULPIX = "cobblemon:p0037_vulpix";
{
    const player = fakePlayer("rec1");
    M.ctrRecord(player, PIKACHU, 0, "ko"); M.ctrRecord(player, PIKACHU, 0, "ko");
    check("a record is saved on the player and told in chat", player.said.at(-1) === "Knocked out a Pikachu (Count 2/Streak 2)" && JSON.parse(player.props.get(C.DATA)).ko.count.pikachu.Normal === 2, player.said.join(" | "));
    M.ctrRecord(player, VULPIX, 2, "capture");
    check("a regional look is recorded as its form", player.said.at(-1) === "Captured a Vulpix Alola (Count 1/Streak 1)");
    const big = fakePlayer("rec2"), data = M.ctrData(big);
    for (let n = 0; n < 1200; n++) (data.ko.count[`species_with_a_long_name_${n}`] = { Normal: n });
    M.ctrSave(big);
    check("records too long for one property are kept in pieces, and read back whole", big.props.has(`${C.DATA}_1`) && [...big.props.values()].every((v) => typeof v !== "string" || v.length <= 8000));
    const fresh = fakePlayer("rec3"); for (const [k, v] of big.props) fresh.props.set(k, v);
    check("the pieces read back as the records", M.ctrData(fresh).ko.count.species_with_a_long_name_1199.Normal === 1199);
}
{
    const player = fakePlayer("ko1"), foe = { entity: fakeMon(PIKACHU) };
    M.recordBattleFaint({ player, foe, trainer: null }, foe, "foe", null);
    check("a wild Pokemon knocked out in a player's battle is a KO", M.ctrData(player).ko.count.pikachu?.Normal === 1);
    M.recordBattleFaint({ player, foe, trainer: { id: "x" } }, foe, "foe", null);
    const owned = { entity: fakeMon(PIKACHU) }; owned.entity.props.set("cobblemon:owner", "someone");
    M.recordBattleFaint({ player, foe: owned, trainer: null }, owned, "foe", null);
    check("a trainer's Pokemon, or anyone's, is not", M.ctrData(player).ko.count.pikachu.Normal === 1);
}
{
    const keep = JSON.parse(JSON.stringify(U.SETTINGS.shinySpawnBooster));
    U.SETTINGS.shinySpawnBooster = { ...keep, thresholds: { 0: 8192 } };   // a boost of 8192 in 8192: always shiny
    const player = fakePlayer("boost1"), wild = fakeMon(VULPIX, 2);
    M.unchainedBoost(player, M.entityView(wild), "spawn");
    const look = (await mod("variants.js")).VARIANT_LOOKS[VULPIX][wild.variant];
    check("a boosted spawn turns the shiny look of its own form", look[0] === "alolan" && look[2] === 1 && player.said.some((t) => t === "Your hunt draws out a shiny Alola Vulpix!"), `${JSON.stringify(look)} ${player.said.join(" | ")}`);
    U.SETTINGS.shinySpawnBooster = keep;
    const eggPlayer = fakePlayer("egg1"), d = M.ctrData(eggPlayer);
    C.setScore(d, "hatch", "streak", "pikachu", "Normal", 120);
    const rec = { t: PIKACHU, v: 0, lv: 1, k: {} };
    M.unchainedBoost(eggPlayer, M.recordView(rec), "egg");
    check("a hatch streak of 120 perfects four of a hatched record's IVs", Object.values(JSON.parse(rec.k["cobblemon:ivs"])).filter((v) => v === 31).length >= 4
        && eggPlayer.said.includes("Your nurturing aura coaxed out perfect IVs in your Normal Pikachu!"), eggPlayer.said.join(" | "));
    const r = M.recordView({ t: PIKACHU, v: 0, k: { "cobblemon:ability": "static" } });
    check("a record's view reads its ability and sets a new one on it", r.ability() === "static");
}
{
    const holder = fakePlayer("holder"), other = fakePlayer("other"), wild = fakeMon(PIKACHU);
    wild.props.set(U.RESERVED_FOR, "holder");
    check("a Pokemon reserved for another player is not theirs, and they are told", M.reservedForOther(wild, other) && /That Pikachu is reserved for someone else\./.test(other.said.at(-1)));
    check("its holder may", !M.reservedForOther(wild, holder));
}
check("the Counter used on a Pokemon counts its species and form", JSON.stringify(M.ctrModeFor(fakeMon(VULPIX, 2))) === '{"species":"vulpix","form":"Alola"}');
flush();

// --- the hooks, the commands and the pack -----------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("every context records and boosts", ["\"capture\");", "\"resurrection\");", "\"hatch\");", "\"fish\");", "\"snack\");", "\"ko\");"].every((s) => main.includes(`ctrRecord(`) && main.includes(s))
        && ["\"capture\");", "\"resurrection\");", "\"egg\");", "\"fish\");", "\"snack\");", "\"spawn\");"].every((s) => main.includes(`unchainedBoost(`) && main.includes(s)));
    check("the command, the settings events and the reservations are wired", main.includes('add("cobbled_counter"') && main.includes('"cobblemon:counter_config"') && main.includes('"cobblemon:unchained_config"')
        && main.includes("counter.loadSettings();") && main.includes("unchained.loadSettings();") && main.includes("reservedForOther(target, player)"));
    check("a use of the Counter looks where the player does, since a usable item's press on a Pokemon arrives as a use", /itemUse\.subscribe\(\(\{ source: player, itemStack \}\) => \{\s+if \(itemStack\?\.typeId !== counter\.ITEM[\s\S]{0,200}getEntitiesFromViewDirection/.test(main));
    const item = JSON.parse(read("development_behavior_packs/cobblemon/items/counter/counter.json"));
    check("the Counter item stacks to one and shows its icon", item["minecraft:item"].description.identifier === "cobblemon:counter" && item["minecraft:item"].components["minecraft:max_stack_size"] === 1
        && existsSync(new URL("development_resource_packs/cobblemon/textures/items/cobbled_counter_counter.png", root)));
    const recipe = JSON.parse(read("development_behavior_packs/cobblemon/recipes/cobbled_counter_counter.json"))["minecraft:recipe_shaped"];
    check("its recipe is the mod's: a stone button over stone round a redstone", recipe.pattern.join("|") === "AB |BCB| B " && recipe.key.A.item === "minecraft:stone_button" && recipe.key.C.item === "minecraft:redstone");
    check("its name", read("development_resource_packs/cobblemon/texts/en_US.lang").includes("item.cobblemon:counter.name=Counter"));
    check("the three mods' licences ship with the pack", ["UNCHAINED_LICENSE.txt", "COUNTER_LICENSE.txt", "TIM_CORE_LICENSE.txt"].every((f) => /MIT License/.test(read(`development_behavior_packs/cobblemon/${f}`))));
}
