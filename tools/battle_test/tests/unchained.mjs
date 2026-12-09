// Cobblemon Unchained, an add-on in its own packs (development_*_packs/unchained): the boosters' points, rolls and boosts
// (unchained.js), the object settings, and main.js running them on the Pokemon Cobblemon tells of through the cobblemon-api:
// the Pokemon and its species from Cobblemon, the player's scores from the Counter add-on, the whitelist and blacklist from
// Tim Core's matchers, and the boost made with pokemon.edit (ability, IVs, shiny) on a wild Pokemon, a party member or one
// in a PC box, Counter's streaks broken and a reservation through Tim Core; and what port.py writes for it
import { M, check, mod, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
if (!EX) for (const id of ["tim_core", "cobbled_counter", "unchained"]) await startAddon(id);   // in EX, Cobblemon's main.js starts them
const U = await own("unchained", "unchained.js");
const UM = await own("unchained", "main.js");
const St = await own("cobbled_counter", "store.js");
const C = await own("cobbled_counter", "counter.js");
const { makeSettings } = await own("unchained", "settings.js");
const { VARIANT_LOOKS } = await mod("variants.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

// --- the boosters -------------------------------------------------------------------------------------------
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

// --- main.js: the boosters on Cobblemon's Pokemon --------------------------------------------------------------------------
// stand-ins: a player online whose dynamic properties (Counter's records, the PC) and messages are kept, and a wild
// Pokemon whose look follows its set_variant events
const fakePlayer = (id) => {
    const props = new Map(), said = [];
    return { id, name: "Ash", isValid: true, said, props, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)),
        sendMessage: (t) => said.push(String(t)), getComponent: () => undefined, onScreenDisplay: { setActionBar: (t) => said.push(`bar:${t}`) } };
};
const fakeMon = (typeId, variant = 0) => {
    const props = new Map(), tags = new Set(), e = { typeId, id: `un-${Math.random()}`, isValid: true, isProxy: false, variant, props, tags,
        location: { x: 1, y: 64, z: 1 }, dimension: { id: "minecraft:overworld" },
        getTags: () => [...tags], hasTag: (t) => tags.has(t), addTag: (t) => { tags.add(t); return true; }, removeTag: (t) => tags.delete(t),
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getDynamicPropertyIds: () => [...props.keys()],
        getComponent: (c) => (/variant$/.test(c) ? { value: e.variant } : undefined), triggerEvent: (ev) => { const m = /set_variant_(\d+)/.exec(ev); if (m) e.variant = Number(m[1]); } };
    return e;
};
const PIKACHU = "cobblemon:p0025_pikachu", VULPIX = "cobblemon:p0037_vulpix", MAGIKARP = "cobblemon:p0129_magikarp";
const getEntity = world.getEntity, getPlayers = world.getPlayers;
const players = [], wilds = new Map();
world.getPlayers = () => players;
world.getEntity = (id) => wilds.get(String(id));
const wild = (typeId, variant) => { const e = fakeMon(typeId, variant); wilds.set(e.id, e); return e; };
const online = (id) => { const p = fakePlayer(id); players.push(p); return p; };
// one booster's settings for a while
async function withSetting(name, over, fn) {
    const keep = U.SETTINGS[name];
    U.SETTINGS[name] = { ...keep, ...over };
    try { await fn(); } finally { U.SETTINGS[name] = keep; }
}
const perfect = (ivs) => Object.values(ivs).filter((v) => v === 31).length;
const alolan = VARIANT_LOOKS[VULPIX].findIndex(([f, , sh]) => f === "alolan" && !sh);
{
    const player = online("un-spawn"), vulpix = wild(VULPIX, alolan);
    await withSetting("shinySpawnBooster", { thresholds: { 0: 8192 } }, () => UM.boost(player, { entity: vulpix.id }, "spawn", vulpix.id));   // a boost of 8192 in 8192
    const look = VARIANT_LOOKS[VULPIX][vulpix.variant];
    check("un: a boosted spawn turns the shiny look of its own form (pokemon.edit's shiny)", look[0] === "alolan" && look[2] === 1 && player.said.includes("Your hunt draws out a shiny Alola Vulpix!"),
        `${JSON.stringify(look)} ${player.said.join(" | ")}`);
    const plain = wild(PIKACHU, 0);
    await withSetting("shinySpawnBooster", { thresholds: { 0: 8192 }, whitelist: ["charmander"] }, () => UM.boost(player, { entity: plain.id }, "spawn", plain.id));
    check("un: a whitelist is asked of Tim Core's matchers, and leaves out a Pokemon it does not match", plain.variant === 0 && !player.said.some((t) => /Pikachu/.test(t)));
    await withSetting("shinySpawnBooster", { thresholds: { 0: 8192 }, whitelist: ["pikachu"], lockToPlayer: true }, () => UM.boost(player, { entity: plain.id }, "spawn", plain.id));
    check("un: and one it matches is boosted, and lockToPlayer reserves it for the player through Tim Core", VARIANT_LOOKS[PIKACHU][plain.variant][2] === 1
        && plain.hasTag("cobblemon:reserved:un-spawn") && M.reservedForOther(plain, fakePlayer("someone"), "ball"), [...plain.tags].join());
}
{
    // the hidden ability: one that has not been in battle yet is rolled one first, as fighter() would
    const player = online("un-hidden"), vulpix = wild(VULPIX, 0), d = St.data(player);
    C.setScore(d, "ko", "streak", "vulpix", "Normal", 1); St.save(player);
    await withSetting("hiddenSpawnBooster", { marbles: 1 }, () => UM.boost(player, { entity: vulpix.id }, "spawn", vulpix.id));
    check("un: a KO streak read from Counter (scores) unlocks the hidden ability, set with pokemon.edit", vulpix.getDynamicProperty("cobblemon:ability") === "drought"
        && player.said.includes("Your hunt draws out a Normal Vulpix with its hidden ability!"), `${vulpix.getDynamicProperty("cobblemon:ability")} ${player.said.join(" | ")}`);
}
{
    // a hatched egg in the party, and its streak broken in Counter's records (break_streak)
    const player = online("un-egg"), d = St.data(player);
    C.setScore(d, "hatch", "streak", "pikachu", "Normal", 120); St.save(player);
    M.partyOf(player.id).push({ pid: "un-egg-1", rec: { t: PIKACHU, v: 0, lv: 1, k: { "cobblemon:ivs": JSON.stringify({ hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 }) } }, out: null });
    await withSetting("ivEggBooster", { breakStreakOnSuccess: ["hatch"] }, () => UM.boost(player, { owner: player.id, pid: "un-egg-1" }, "egg"));
    const rec = M.partyOf(player.id).find((s) => s.pid === "un-egg-1").rec, ivs = JSON.parse(rec.k["cobblemon:ivs"]);
    check("un: a hatch streak of 120 perfects four of a party member's IVs", perfect(ivs) >= 4 && player.said.includes("Your nurturing aura coaxed out perfect IVs in your Normal Pikachu!"),
        `${JSON.stringify(ivs)} ${player.said.join(" | ")}`);
    check("un: breakStreakOnSuccess breaks Counter's hatch streak", C.streakScore(St.data(player), "hatch", "pikachu", "Normal") === 0);
}
{
    // a capture sent to the PC: Cobblemon answers for it by owner, box and slot
    const player = online("un-pc"), d = St.data(player);
    C.setScore(d, "capture", "streak", "magikarp", "Normal", 30); St.save(player);
    const contents = M.box(player, 1);
    contents[4] = { t: MAGIKARP, v: 0, lv: 5, k: { "cobblemon:ivs": JSON.stringify({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }) } };
    M.saveBox(player, 1, contents);
    await withSetting("ivCaptureBooster", { points: { capture: { streak: 1 } }, thresholds: { 30: 3 } }, () => UM.boost(player, { owner: player.id, box: 1, slot: 4 }, "capture"));
    const kept = M.box(player, 1)[4], ivs = JSON.parse(kept.k["cobblemon:ivs"]);
    check("un: a capture in a PC box is boosted there, and kept in its box", perfect(ivs) === 3 && kept.t === MAGIKARP, JSON.stringify(kept));
    let refused = null;
    try { await globalThis[Symbol.for("cobblemon-api")].request("unchained", "pokemon.get", { owner: player.id, box: 1, slot: 5 }); } catch (e) { refused = e.code; }
    check("un: an empty PC slot is not_found", refused === "not_found");
}
{
    // fishing: Java boosts before Counter records the Pokemon, so the record Counter has just made comes off its scores
    const player = online("un-fish"), d = St.data(player), cfg = { points: { fish: { count: 1 } }, thresholds: { 2: 1 } };
    C.setScore(d, "fish", "count", "magikarp", "Normal", 2); St.save(player);
    const a = wild(MAGIKARP, 0);
    await withSetting("ivFishBooster", cfg, () => UM.boost(player, { entity: a.id }, "fish", a.id));
    check("un: a fishing booster reads Counter's fish count less the one just made (2 is 1 before it)", perfect(JSON.parse(a.getDynamicProperty("cobblemon:ivs") ?? "{}")) === 0 || !player.said.length,
        player.said.join(" | "));
    C.setScore(d, "fish", "count", "magikarp", "Normal", 3); St.save(player);
    const b = wild(MAGIKARP, 0);
    await withSetting("ivFishBooster", cfg, () => UM.boost(player, { entity: b.id }, "fish", b.id));
    check("un: and 3 is the 2 that unlocks it", player.said.some((t) => /perfect IVs/.test(t)), player.said.join(" | "));
}
{
    // pokemon.edit's new fields refuse what a Pokemon cannot have
    const core = globalThis[Symbol.for("cobblemon-api")], mon = wild(PIKACHU, 0);
    const code = async (set) => { try { await core.request("unchained", "pokemon.edit", { entity: mon.id, set }); return "ok"; } catch (e) { return e.code; } };
    check("un: pokemon.edit refuses an ability not of the form, IVs out of range, a shiny that is not true or false",
        await code({ ability: "drought" }) === "bad_args" && await code({ ivs: { hp: 32 } }) === "bad_args" && await code({ ivs: { luck: 3 } }) === "bad_args" && await code({ shiny: "yes" }) === "bad_args");
    check("un: and sets an ability its form has, some IVs (the rest kept) and shiny", await code({ ability: "lightningrod", ivs: { spe: 31 }, shiny: true }) === "ok"
        && mon.getDynamicProperty("cobblemon:ability") === "lightningrod" && JSON.parse(mon.getDynamicProperty("cobblemon:ivs")).spe === 31
        && Object.keys(JSON.parse(mon.getDynamicProperty("cobblemon:ivs"))).length === 6 && VARIANT_LOOKS[PIKACHU][mon.variant][2] === 1);
}
world.getEntity = getEntity; world.getPlayers = getPlayers;

// --- what Cobblemon tells it, the settings event and the packs ---------------------------------------------------------------
{
    const core = read("development_behavior_packs/cobblemon/scripts/main.js"), main = read("development_behavior_packs/unchained/scripts/main.js");
    check("un: Cobblemon tells of a habitat's spawn with the player it came about, and of a capture or hatch in a PC box with its slot",
        core.includes('cause: "habitat", player: player?.id ?? null') && /apiEmit\("pokemon\.captured", \{[^}]*slot: kept\?\.index/.test(core) && /apiEmit\("pokemon\.hatched", \{[^}]*slot: where\.index/.test(read("src/scripts/main.js")));   // hatching is Cobbreeding's, in EX only
    check("un: main.js boosts each context it hears of: natural, habitat, fossil, fished and snack spawns, captures and hatches",
        main.includes('natural: "spawn", habitat: "spawn", fossil: "resurrection", fished: "fish", snack: "snack"') && main.includes('"pokemon.captured"') && main.includes('"pokemon.hatched"')
        && main.includes("boostActivatedHabitatSpawns") && main.includes("`${ns}:unchained_config`") && main.includes("un.loadSettings()"));
    check("un: Cobblemon alone runs none of Unchained", EX || (!core.includes("unchainedBoost") && !core.includes("unchained.js") && !core.includes("cobblemon:unchained_config")));
    check("un: Unchained's text is its own generated module", (await own("unchained", "unchained_data.js")).UNCHAINED_TEXT["unchained.notification.hidden.spawn"] !== undefined);
    const parts = json("tools/split/parts.json").parts.unchained;
    const bp = json("development_behavior_packs/unchained/manifest.json"), rp = json("development_resource_packs/unchained/manifest.json");
    check("un: its own packs, on parts.json's UUIDs", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && rp.header.uuid === parts.uuids.resource_header
        && bp.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js"));
    check("un: its cobblemon-api library is the one in api/", read("development_behavior_packs/unchained/scripts/cobblemon-api.js") === read("api/cobblemon-api.js"));
    check("un: its licence notice", /MIT License/.test(read("development_behavior_packs/unchained/UNCHAINED_LICENSE.txt")) && read("development_behavior_packs/unchained/UNCHAINED_LICENSE.txt").includes("Timothy Metcalfe"));
}
