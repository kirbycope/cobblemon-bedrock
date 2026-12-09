// Cobblemon Spawn Notification, an add-on in its own packs (development_*_packs/spawn_notification): the data port.py
// writes, the Pokemon a trigger is about as main.js builds it (Cobblemon's pokemon.get and Tim Core's answers to every
// matcher named, for a Pokemon still in the world or just gone from it), the situations a trigger finds, the chat text the
// segments build (with the default config's per-situation segments), the colours, the sound, who it goes to, the settings
// that stop it, what Cobblemon tells it, and its packs
import { check, M, mod, addonMod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, Spawn Notification's under scripts/addons
const own = (name) => (EX ? mod(`addons/spawn_notification/${name}`) : addonMod("spawn_notification", name));
const S = await own("spawn_notification.js");
const { SN_SITUATIONS, SN_SEGMENTS, SN_BROADCASTS } = await own("spawn_notification_data.js");
const T = await addonMod("tim_core", "tim_core.js");
const { SHINY_VARIANTS, VARIANT_LOOKS } = await mod("variants.js");
const core = globalThis[Symbol.for("cobblemon-api")];   // the core's host, as main.js started it
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const strip = (s) => String(s ?? "").replace(/§./g, "");

const PIKACHU = "cobblemon:p0025_pikachu", MEWTWO = "cobblemon:p0150_mewtwo", WAKE = "cobblemon:p1009_walkingwake", VENUSAUR = "cobblemon:p0003_venusaur";
const shiny = (t) => SHINY_VARIANTS[t][0];
// what main.js asks Tim Core: every matcher the data and the settings name; and the ones these checks read besides
const MATCHERS = [...new Set([...S.matchersNamed(), "labels=legendary", "labels=paradox", "labels=mega", "alpha=true", "max_ivs=6", "buckets=ultra-rare", "pikachu", "mewtwo"])];
// a Pokemon as main.js hands it over: one just gone from the world (the core still answers for it by its id), Cobblemon's
// pokemon.get and species.get for it, Tim Core's answers, its bucket
let made = 0;
async function mon(t, { v = 0, k = {}, bucket, name } = {}) {
    const id = `sn-test-${++made}`, ask = (op, args) => core.request("tim_core", op, args);
    M.rememberGone(id, { t, v, lv: 20, k }, "minecraft:overworld", { x: 10, y: 64, z: -3 }, []);
    const pokemon = await core.request("spawn_notification", "pokemon.get", { entity: id });
    const answers = await T.match(ask, { entity: id, matchers: MATCHERS, ...(bucket ? { bucket } : {}) });
    const display = name ?? pokemon.nickname ?? (await core.request("spawn_notification", "species.get", { species: pokemon.species })).name;
    return S.pokemonOf(MATCHERS, answers, display, pokemon.formName, bucket);
}
const ctx = (pokemon, extra = {}) => ({ pokemon, dimension: "minecraft:overworld", position: { x: 10.7, y: 64, z: -2.5 }, player: null,
    biomeName: "Plains", nearestPlayerName: () => null, ...extra });
const steve = { name: "Steve", spectator: false };
const players = [{ name: "Steve", dimension: "minecraft:overworld", location: { x: 0, y: 64, z: 0 } }, { name: "Alex", dimension: "minecraft:nether", location: { x: 0, y: 64, z: 0 } }];
const chat = (c, trigger, settings) => S.plan(c, trigger, players, settings).filter((a) => a.kind === "chat").map((a) => strip(a.text));
const settings = (over) => ({ ...S.DEFAULTS, ...over });
const perfect = JSON.stringify({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 });
const P = {
    pika: await mon(PIKACHU), shinyPika: await mon(PIKACHU, { v: shiny(PIKACHU) }), mewtwo: await mon(MEWTWO), shinyMewtwo: await mon(MEWTWO, { v: shiny(MEWTWO) }),
    wake: await mon(WAKE), alpha: await mon(PIKACHU, { k: { "cobblemon:alpha": true } }), perfect: await mon(PIKACHU, { k: { "cobblemon:ivs": perfect } }),
    nearly: await mon(PIKACHU, { k: { "cobblemon:ivs": JSON.stringify({ hp: 30, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }) } }),
    ultra: await mon(PIKACHU, { bucket: "ultra-rare" }), common: await mon(PIKACHU, { bucket: "common" }),
    shinyPerfect: await mon(PIKACHU, { v: shiny(PIKACHU), k: { "cobblemon:ivs": perfect } }), sparky: await mon(PIKACHU, { v: shiny(PIKACHU), name: "Sparky" }),
    // a Mega look is Mega Showdown's, so only Cobblemon EX has one
    megaVenusaur: (VARIANT_LOOKS[VENUSAUR] ?? []).some(([f]) => f === "mega") ? await mon(VENUSAUR, { v: VARIANT_LOOKS[VENUSAUR].findIndex(([f]) => f === "mega") }) : null,
};

// --- the data -----------------------------------------------------------------------------------------------------------
check("sn: 60 situations, 19 segments, 10 broadcasts", Object.keys(SN_SITUATIONS).length === 60 && Object.keys(SN_SEGMENTS).length === 19 && Object.keys(SN_BROADCASTS).length === 10,
    `${Object.keys(SN_SITUATIONS).length} ${Object.keys(SN_SEGMENTS).length} ${Object.keys(SN_BROADCASTS).length}`);
check("sn: shiny spawned names the special situation", SN_SITUATIONS["spawn_notification:shiny/spawned"].otherSituations[0] === "spawn_notification:special/spawned");
check("sn: the shiny chime is a broadcast", SN_BROADCASTS["spawn_notification:sound/shiny_spawned"].broadcast.sound === "cobblemon:particle.wild_shiny_chime");
check("sn: Tim Core is asked every matcher the situations and the blacklist name", S.matchersNamed().includes("shiny") && S.matchersNamed().includes("alpha=true")
    && S.matchersNamed(settings({ matcherBlacklist: ["eevee"] })).includes("eevee"), JSON.stringify(S.matchersNamed()));

// --- the Pokemon main.js builds ------------------------------------------------------------------------------------------
check("sn: a Pokemon just gone still answers pokemon.get, its name from species.get", P.pika.displayName === "Pikachu" && P.pika.formName === "Normal" && P.sparky.displayName === "Sparky");
check("sn: the matcher sees a shiny", P.shinyPika.matches("shiny") && !P.pika.matches("shiny"));
check("sn: labels come from species.get: a legendary, a paradox, a Mega look's form", P.mewtwo.matches("labels=legendary") && P.wake.matches("labels=paradox") && !P.pika.matches("labels=legendary")
    && (!P.megaVenusaur || P.megaVenusaur.matches("labels=mega")) && (!EX || !!P.megaVenusaur));
const anyLabel = S.matchersNamed().find((m) => /any_label/.test(m) && /paradox/.test(m));
check("sn: any_label", !!anyLabel && P.wake.matches(anyLabel) && !P.pika.matches(anyLabel), anyLabel);
check("sn: the matcher sees an alpha", P.alpha.matches("alpha=true") && !P.pika.matches("alpha=true"));
check("sn: max_ivs=6", P.perfect.matches("max_ivs=6") && !P.nearly.matches("max_ivs=6"));
check("sn: Tim Core's buckets", P.ultra.matches("buckets=ultra-rare") && !P.common.matches("buckets=ultra-rare") && !P.pika.matches("buckets=ultra-rare"));
let refused = null;
try { await core.request("spawn_notification", "pokemon.get", { entity: "sn-test-never" }); } catch (e) { refused = e.code; }
check("sn: an id the core never had is not found", refused === "not_found", refused);

// --- situations ------------------------------------------------------------------------------------------------------------
check("sn: a plain Pikachu is in no situation", S.findMatches(ctx(P.pika), "spawned").length === 0);
check("sn: a shiny's spawn", JSON.stringify(S.findMatches(ctx(P.shinyPika), "spawned")) === JSON.stringify(["spawn_notification:shiny/spawned", "spawn_notification:special/spawned"]));
const both = S.findMatches(ctx(P.shinyMewtwo), "spawned");
check("sn: shiny and legendary, the special situation once", both.includes("spawn_notification:legendary/spawned") && both.includes("spawn_notification:shiny/spawned") && both.filter((s) => s === "spawn_notification:special/spawned").length === 1);
check("sn: no alpha hatches (the mod has none)", S.findMatches(ctx(P.alpha), "hatched").length === 0
    && S.findMatches(ctx(P.alpha), "captured").includes("spawn_notification:alpha/captured"));

// --- the chat text -----------------------------------------------------------------------------------------------------------
check("sn: a shiny spawned, with biome, dimension and place", chat(ctx(P.shinyPika), "spawned")[0] === "The Shiny Pikachu spawned in a Plains biome in the Overworld at 10, 64, -3!", chat(ctx(P.shinyPika), "spawned")[0]);
check("sn: one message for a shiny legendary, its words in order", JSON.stringify(chat(ctx(P.shinyMewtwo), "spawned")) === JSON.stringify(["The Shiny Legendary Mewtwo spawned in a Plains biome in the Overworld at 10, 64, -3!"]),
    JSON.stringify(chat(ctx(P.shinyMewtwo), "spawned")));
check("sn: caught by a player, without the place", chat(ctx(P.shinyPika, { player: steve }), "captured")[0] === "The Shiny Pikachu was captured by Steve!", chat(ctx(P.shinyPika, { player: steve }), "captured")[0]);
check("sn: knocked out, by whom and where", chat(ctx(P.shinyPika, { player: steve }), "fainted")[0] === "The Shiny Pikachu was knocked out by Steve in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: slain with nobody near is by someone", chat(ctx(P.shinyPika), "died")[0] === "The Shiny Pikachu was slain by someone in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: the nearest player when there is none", chat(ctx(P.shinyPika, { nearestPlayerName: () => "Alex" }), "died")[0].includes("by Alex"));
check("sn: fished up, snacked, despawned, revived, hatched", chat(ctx(P.shinyPika, { player: steve }), "fished")[0] === "The Shiny Pikachu was fished up by Steve!"
    && chat(ctx(P.shinyPika, { player: steve }), "snacked")[0] === "The Shiny Pikachu found a snack in a Plains biome in the Overworld at 10, 64, -3!"
    && chat(ctx(P.shinyPika), "despawned")[0] === "The Shiny Pikachu despawned in a Plains biome in the Overworld at 10, 64, -3!"
    && chat(ctx(P.shinyPika, { player: steve }), "resurrected")[0] === "The Shiny Pikachu was resurrected by Steve!"
    && chat(ctx(P.shinyPika, { player: steve }), "hatched")[0] === "The Shiny Pikachu was hatched by Steve!");
check("sn: an alpha, a paradox", chat(ctx(P.alpha), "spawned")[0].startsWith("The Alpha Pikachu spawned")
    && chat(ctx(P.wake), "spawned")[0].startsWith("The Paradox Walking Wake spawned"));
check("sn: the ultra-rare bucket's name", chat(ctx(P.ultra), "spawned")[0].startsWith("The Ultra Rare Pikachu spawned"), chat(ctx(P.ultra), "spawned")[0]);
check("sn: max IVs ride along", chat(ctx(P.shinyPerfect), "spawned")[0].startsWith("The Shiny Max IV Pikachu spawned"));
check("sn: the Nether", chat(ctx(P.shinyPika, { dimension: "minecraft:nether" }), "spawned")[0].includes("in the Nether at"));
check("sn: a nickname is the name", chat(ctx(P.sparky, { player: steve }), "captured")[0] === "The Shiny Sparky was captured by Steve!");

// --- colours -------------------------------------------------------------------------------------------------------------------
const raw = S.plan(ctx(P.shinyPika), "spawned", players).find((a) => a.kind === "chat").text;
check("sn: gray, the label gold, the name white", raw.startsWith("§r§7The ") && raw.includes("§6Shiny") && raw.includes("§r§fPikachu"), raw);
check("sn: after the label's reset, gray again", /Shiny§r§r§7/.test(raw) || /Shiny§r§7/.test(raw), raw);
check("sn: colour names as Java reads them", S.formatCode("GRAY") === "7" && S.formatCode("dark_gray") === "8" && S.formatCode("LIGHT_PURPLE") === "d" && S.formatCode("nope") === null);
check("sn: a base colour of the settings", S.plan(ctx(P.shinyPika), "spawned", players, settings({ baseColor: "YELLOW" })).find((a) => a.kind === "chat").text.startsWith("§r§eThe "));

// --- sound and who hears ---------------------------------------------------------------------------------------------------------
const shinyPlan = S.plan(ctx(P.shinyPika), "spawned", players);
check("sn: a shiny's spawn chimes, loud", shinyPlan.some((a) => a.kind === "sound" && a.id === "cobblemon.particle.wild_shiny_chime" && a.volume === 10));
check("sn: a legendary does not chime, a caught shiny does not", !S.plan(ctx(P.mewtwo), "spawned", players).some((a) => a.kind === "sound")
    && !S.plan(ctx(P.shinyPika, { player: steve }), "captured", players).some((a) => a.kind === "sound"));
check("sn: chat to the players in the dimension", JSON.stringify(shinyPlan.find((a) => a.kind === "chat").to.map((p) => p.name)) === '["Steve"]');
check("sn: across dimensions", S.plan(ctx(P.shinyPika), "spawned", players, settings({ broadcastAcrossDimensions: true })).find((a) => a.kind === "chat").to.length === 2);
const crowd = [0, 50, 200].map((x, i) => ({ name: `P${i}`, dimension: "minecraft:overworld", location: { x, y: 64, z: 0 } }));
check("sn: a range, and a limit by distance", S.relevantPlayers(crowd, ctx(null), 100, -1, false).length === 2 && S.relevantPlayers(crowd, ctx(null), -1, 1, false)[0].name === "P0");
check("sn: the action bar", S.plan(ctx(P.shinyPika), "spawned", players, settings({ actionBar: true })).find((a) => a.kind === "chat").actionBar === true);

// --- settings ---------------------------------------------------------------------------------------------------------------------
check("sn: a disabled situation", !S.plan(ctx(P.shinyPika), "spawned", players, settings({ disabledSituations: ["spawn_notification:shiny/*"] })).length);
check("sn: the matcher blacklist", !S.plan(ctx(P.shinyPika), "spawned", players, settings({ matcherBlacklist: ["pikachu"] })).length && S.plan(ctx(P.shinyPika), "spawned", players, settings({ matcherBlacklist: ["mewtwo"] })).length > 0);
check("sn: dimension lists, Java's ids or Bedrock's", !S.plan(ctx(P.shinyPika, { dimension: "minecraft:nether" }), "spawned", players, settings({ dimensionBlacklist: ["minecraft:the_nether"] })).length
    && !S.plan(ctx(P.shinyPika), "spawned", players, settings({ dimensionWhitelist: ["minecraft:the_end"] })).length);
check("sn: a spectator's catch is not told", !S.plan(ctx(P.shinyPika, { player: { name: "Steve", spectator: true } }), "captured", players).length
    && S.plan(ctx(P.shinyPika, { player: { name: "Steve", spectator: true } }), "captured", players, settings({ ignoreSpectators: false })).length > 0);
check("sn: a disabled segment", strip(S.plan(ctx(P.shinyPika), "spawned", players, settings({ disabledSegments: ["spawn_notification:coordinates"] })).find((a) => a.kind === "chat").text)
    === "The Shiny Pikachu spawned in a Plains biome in the Overworld!");
check("sn: no per-situation rules puts the player into a spawn", strip(S.plan(ctx(P.shinyPika, { player: steve }), "spawned", players, settings({ disabledSegmentsBySituation: [] })).find((a) => a.kind === "chat").text)
    === "The Shiny Pikachu spawned by Steve in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: wildcards match the whole id", S.wildcard("spawn_notification:*/captured", "spawn_notification:shiny/captured") && !S.wildcard("spawn_notification:*/captured", "spawn_notification:shiny/captured2"));
check("sn: the settings scriptevent", /Spawn Notification: actionBar is now true/.test(S.configure("actionBar true", {}, () => { })) && /takes JSON/.test(S.configure("disabledSituations nope", {}, () => { })));
check("sn: Java sound ids", S.soundId("cobblemon:particle.wild_shiny_chime") === "cobblemon.particle.wild_shiny_chime" && S.soundId("minecraft:random.orb") === "random.orb");

// --- main.js, what Cobblemon tells it, and the packs ---------------------------------------------------------------------
{
    const main = read("development_behavior_packs/spawn_notification/scripts/main.js");
    check("sn: main.js hears every trigger: its own spawn and death listeners, and Cobblemon's events",
        ["pokemon.spawned", "pokemon.captured", "pokemon.fainted", "pokemon.despawned", "pokemon.hatched"].every((ev) => main.includes(`api.on("${ev}"`))
        && main.includes("entitySpawn.subscribe") && main.includes("entityDie.subscribe") && main.includes('fished: "fished", snack: "snacked", fossil: "resurrected"'));
    check("sn: it asks Tim Core every matcher in one request, and its bucket", main.includes('api.request("match", { entity, matchers') && main.includes('api.request("bucket"'));
    check("sn: the settings event in the namespace it is given", main.includes("`${ns}:spawn_notification_config`") && main.includes("sn.loadSettings()"));
    const vanilla = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("sn: Cobblemon tells of a despawn and a catch with the id it answers by a while after",
        vanilla.includes('apiEmit("pokemon.despawned"') && /apiEmit\("pokemon\.captured", \{[^}]*entity: caughtId/.test(vanilla) && vanilla.includes("rememberGone(caughtId"));
    check("sn: Cobblemon's own scripts hold none of Spawn Notification", !vanilla.includes("spawn_notification.js") && !vanilla.includes("snPokemonOf")
        && !existsSync(new URL("development_behavior_packs/cobblemon/scripts/spawn_notification_data.js", root)));
    const parts = json("tools/split/parts.json").parts.spawn_notification;
    const bp = json("development_behavior_packs/spawn_notification/manifest.json"), rp = json("development_resource_packs/spawn_notification/manifest.json");
    const cobblemon = json("development_resource_packs/cobblemon/manifest.json");
    check("sn: its own packs, on parts.json's UUIDs and Cobblemon's version", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && rp.header.uuid === parts.uuids.resource_header
        && (EX || bp.header.version.join() === cobblemon.header.version.join()) && bp.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js"));
    check("sn: its cobblemon-api library is the one in api/", read("development_behavior_packs/spawn_notification/scripts/cobblemon-api.js") === read("api/cobblemon-api.js"));
    check("sn: the licence notice", /MIT License/.test(read("development_behavior_packs/spawn_notification/SPAWN_NOTIFICATION_LICENSE.txt"))
        && read("development_behavior_packs/spawn_notification/SPAWN_NOTIFICATION_LICENSE.txt").includes("Timothy Metcalfe"));
    if (EX) check("sn: EX holds it: its scripts and its licence", existsSync(new URL("development_behavior_packs/cobblemon/scripts/addons/spawn_notification/spawn_notification.js", root))
        && read("development_behavior_packs/cobblemon/scripts/ex.js").includes("./addons/spawn_notification/main.js")
        && existsSync(new URL("development_behavior_packs/cobblemon/SPAWN_NOTIFICATION_LICENSE.txt", root)));
}
