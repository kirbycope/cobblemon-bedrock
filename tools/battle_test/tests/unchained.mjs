// scripts/unchained.js (Cobblemon Unchained, which reads the Counter add-on's records, tests/counter.mjs, and uses Tim
// Core's matcher and reservations, tests/tim_core.mjs): the boosters' points, rolls and boosts, main.js's hooks and views,
// the object settings, and what port.py writes for it
import { M, D, check, mod, flush } from "../harness.mjs";
import { readFileSync } from "node:fs";

const C = await mod("addons/cobbled_counter/counter.js");   // Cobblemon EX's copy, which main.js records into
const St = await mod("addons/cobbled_counter/store.js");
const U = await mod("unchained.js");
const { makeSettings } = await mod("settings.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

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
    const props = new Map(), tags = new Set(), e = { typeId, id: `m-${Math.random()}`, isValid: true, variant, props, tags,
        getTags: () => [...tags], hasTag: (t) => tags.has(t), addTag: (t) => { tags.add(t); return true; }, removeTag: (t) => tags.delete(t),
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getDynamicPropertyIds: () => [...props.keys()],
        getComponent: (c) => (c === "minecraft:variant" ? { value: e.variant } : undefined), triggerEvent: (ev) => { const m = /set_variant_(\d+)/.exec(ev); if (m) e.variant = Number(m[1]); } };
    return e;
};
const PIKACHU = "cobblemon:p0025_pikachu", VULPIX = "cobblemon:p0037_vulpix";
{
    const keep = JSON.parse(JSON.stringify(U.SETTINGS.shinySpawnBooster));
    U.SETTINGS.shinySpawnBooster = { ...keep, thresholds: { 0: 8192 } };   // a boost of 8192 in 8192: always shiny
    const player = fakePlayer("boost1"), wild = fakeMon(VULPIX, 2);
    M.unchainedBoost(player, M.entityView(wild), "spawn");
    const look = (await mod("variants.js")).VARIANT_LOOKS[VULPIX][wild.variant];
    check("a boosted spawn turns the shiny look of its own form", look[0] === "alolan" && look[2] === 1 && player.said.some((t) => t === "Your hunt draws out a shiny Alola Vulpix!"), `${JSON.stringify(look)} ${player.said.join(" | ")}`);
    U.SETTINGS.shinySpawnBooster = keep;
    const eggPlayer = fakePlayer("egg1"), d = St.data(eggPlayer);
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
    M.entityView(wild).reserve("holder");
    check("a booster's lockToPlayer reserves a wild Pokemon with Cobblemon's tag, which Cobblemon enforces",
        wild.hasTag("cobblemon:reserved:holder") && M.reservedForOther(wild, other, "ball") && !M.reservedForOther(wild, holder, "ball"));
}
flush();

// --- the hooks, the commands and the pack -----------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("every context records and boosts", ["\"capture\");", "\"resurrection\");", "\"hatch\");", "\"fish\");", "\"snack\");", "\"ko\");"].every((s) => main.includes(`ctrRecord(`) && main.includes(s))
        && ["\"capture\");", "\"resurrection\");", "\"egg\");", "\"fish\");", "\"snack\");", "\"spawn\");"].every((s) => main.includes(`unchainedBoost(`) && main.includes(s)));
    check("the settings event and the reservations are wired", main.includes('"cobblemon:unchained_config"') && main.includes("unchained.loadSettings();")
        && main.includes('reservedForOther(target, player, "ball")'));
    check("Unchained's text is its own generated module", (await mod("unchained_data.js")).UNCHAINED_TEXT["unchained.notification.hidden.spawn"] !== undefined);
    check("the three mods' licences ship with the pack", ["UNCHAINED_LICENSE.txt", "COUNTER_LICENSE.txt", "TIM_CORE_LICENSE.txt"].every((f) => /MIT License/.test(read(`development_behavior_packs/cobblemon/${f}`))));
}
