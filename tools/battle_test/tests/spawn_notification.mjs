// scripts/spawn_notification.js (Cobblemon Spawn Notification): the data port.py writes, the situations a trigger finds,
// the chat text the segments build (with the default config's per-situation segments), the colours, the sound, who it
// goes to, the settings that stop it, Tim Core's buckets in the matcher, and main.js's views of a Pokemon
import { check, mod, M } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const S = await mod("spawn_notification.js");
const { SN_SITUATIONS, SN_SEGMENTS, SN_BROADCASTS, SN_LABELS } = await mod("spawn_notification_data.js");
const { SHINY_VARIANTS } = await mod("variants.js");
const U = await mod("unchained.js");
const root = new URL("../../../", import.meta.url);
const strip = (s) => String(s ?? "").replace(/§./g, "");

const PIKACHU = "cobblemon:p0025_pikachu", MEWTWO = "cobblemon:p0150_mewtwo", WAKE = "cobblemon:p1009_walkingwake";
const shiny = (t) => SHINY_VARIANTS[t][0];
// a Pokemon as main.js hands it over: a record's view, its name, its bucket
function mon(t, { v = 0, k = {}, bucket, name } = {}) {
    if (bucket) k[S.SPAWNED_IN_BUCKET] = bucket;
    return M.snPokemonOf(M.recordView({ t, v, lv: 20, k }), name ?? { [PIKACHU]: "Pikachu", [MEWTWO]: "Mewtwo", [WAKE]: "Walking Wake" }[t], t, v, bucket);
}
const ctx = (pokemon, extra = {}) => ({ pokemon, dimension: "minecraft:overworld", position: { x: 10.7, y: 64, z: -2.5 }, player: null,
    biomeName: "Plains", nearestPlayerName: () => null, ...extra });
const steve = { name: "Steve", spectator: false };
const players = [{ name: "Steve", dimension: "minecraft:overworld", location: { x: 0, y: 64, z: 0 } }, { name: "Alex", dimension: "minecraft:nether", location: { x: 0, y: 64, z: 0 } }];
const chat = (c, trigger, settings) => S.plan(c, trigger, players, settings).filter((a) => a.kind === "chat").map((a) => strip(a.text));
const settings = (over) => ({ ...S.DEFAULTS, ...over });

// --- the data -----------------------------------------------------------------------------------------------------------
check("sn: 60 situations, 19 segments, 10 broadcasts", Object.keys(SN_SITUATIONS).length === 60 && Object.keys(SN_SEGMENTS).length === 19 && Object.keys(SN_BROADCASTS).length === 10,
    `${Object.keys(SN_SITUATIONS).length} ${Object.keys(SN_SEGMENTS).length} ${Object.keys(SN_BROADCASTS).length}`);
check("sn: shiny spawned names the special situation", SN_SITUATIONS["spawn_notification:shiny/spawned"].otherSituations[0] === "spawn_notification:special/spawned");
check("sn: the shiny chime is a broadcast", SN_BROADCASTS["spawn_notification:sound/shiny_spawned"].broadcast.sound === "cobblemon:particle.wild_shiny_chime");
check("sn: labels (Pikachu gen1, Mewtwo legendary, Walking Wake paradox)", SN_LABELS[PIKACHU].includes("gen1") && S.labelsOf(MEWTWO, 0).includes("legendary") && S.labelsOf(WAKE, 0).includes("paradox"));
check("sn: a Mega look has its form's labels", S.labelsOf("cobblemon:p0003_venusaur", 4).includes("mega"));
check("sn: the licence notice", existsSync(new URL("development_behavior_packs/cobblemon/SPAWN_NOTIFICATION_LICENSE.txt", root))
    && readFileSync(new URL("development_behavior_packs/cobblemon/SPAWN_NOTIFICATION_LICENSE.txt", root), "utf-8").includes("Timothy Metcalfe"));

// --- the matcher main.js builds ------------------------------------------------------------------------------------------
check("sn: the matcher sees a shiny", mon(PIKACHU, { v: shiny(PIKACHU) }).matches("shiny") && !mon(PIKACHU).matches("shiny"));
check("sn: the matcher sees a legendary and a paradox", mon(MEWTWO).matches("labels=legendary") && mon(WAKE).matches("labels=paradox") && !mon(PIKACHU).matches("labels=legendary"));
check("sn: any_label", mon(WAKE).matches("labels=legendary,mythical,ultra_beast,paradox any_label") && !mon(PIKACHU).matches("labels=legendary,mythical,ultra_beast,paradox any_label"));
check("sn: the matcher sees an alpha", mon(PIKACHU, { k: { "cobblemon:alpha": true } }).matches("alpha=true") && !mon(PIKACHU).matches("alpha=true"));
const perfect = JSON.stringify({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 });
check("sn: max_ivs=6", mon(PIKACHU, { k: { "cobblemon:ivs": perfect } }).matches("max_ivs=6") && !mon(PIKACHU, { k: { "cobblemon:ivs": JSON.stringify({ hp: 30, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }) } }).matches("max_ivs=6"));
check("sn: Tim Core's buckets", mon(PIKACHU, { bucket: "ultra-rare" }).matches("buckets=ultra-rare") && !mon(PIKACHU, { bucket: "common" }).matches("buckets=ultra-rare") && !mon(PIKACHU).matches("buckets=ultra-rare"));
check("sn: not_buckets", U.matcherMatches("not_buckets=common", { bucket: "rare", matchesProps: () => true }) && !U.matcherMatches("not_buckets=common", { bucket: "common", matchesProps: () => true }));

// --- situations ------------------------------------------------------------------------------------------------------------
check("sn: a plain Pikachu is in no situation", S.findMatches(ctx(mon(PIKACHU)), "spawned").length === 0);
check("sn: a shiny's spawn", JSON.stringify(S.findMatches(ctx(mon(PIKACHU, { v: shiny(PIKACHU) })), "spawned")) === JSON.stringify(["spawn_notification:shiny/spawned", "spawn_notification:special/spawned"]));
const both = S.findMatches(ctx(mon(MEWTWO, { v: shiny(MEWTWO) })), "spawned");
check("sn: shiny and legendary, the special situation once", both.includes("spawn_notification:legendary/spawned") && both.includes("spawn_notification:shiny/spawned") && both.filter((s) => s === "spawn_notification:special/spawned").length === 1);
check("sn: no alpha hatches (the mod has none)", S.findMatches(ctx(mon(PIKACHU, { k: { "cobblemon:alpha": true } })), "hatched").length === 0
    && S.findMatches(ctx(mon(PIKACHU, { k: { "cobblemon:alpha": true } })), "captured").includes("spawn_notification:alpha/captured"));

// --- the chat text -----------------------------------------------------------------------------------------------------------
const shinyPika = () => mon(PIKACHU, { v: shiny(PIKACHU) });
check("sn: a shiny spawned, with biome, dimension and place", chat(ctx(shinyPika()), "spawned")[0] === "The Shiny Pikachu spawned in a Plains biome in the Overworld at 10, 64, -3!", chat(ctx(shinyPika()), "spawned")[0]);
check("sn: one message for a shiny legendary, its words in order", JSON.stringify(chat(ctx(mon(MEWTWO, { v: shiny(MEWTWO) })), "spawned")) === JSON.stringify(["The Shiny Legendary Mewtwo spawned in a Plains biome in the Overworld at 10, 64, -3!"]),
    JSON.stringify(chat(ctx(mon(MEWTWO, { v: shiny(MEWTWO) })), "spawned")));
check("sn: caught by a player, without the place", chat(ctx(shinyPika(), { player: steve }), "captured")[0] === "The Shiny Pikachu was captured by Steve!", chat(ctx(shinyPika(), { player: steve }), "captured")[0]);
check("sn: knocked out, by whom and where", chat(ctx(shinyPika(), { player: steve }), "fainted")[0] === "The Shiny Pikachu was knocked out by Steve in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: slain with nobody near is by someone", chat(ctx(shinyPika()), "died")[0] === "The Shiny Pikachu was slain by someone in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: the nearest player when there is none", chat(ctx(shinyPika(), { nearestPlayerName: () => "Alex" }), "died")[0].includes("by Alex"));
check("sn: fished up, snacked, despawned, revived, hatched", chat(ctx(shinyPika(), { player: steve }), "fished")[0] === "The Shiny Pikachu was fished up by Steve!"
    && chat(ctx(shinyPika(), { player: steve }), "snacked")[0] === "The Shiny Pikachu found a snack in a Plains biome in the Overworld at 10, 64, -3!"
    && chat(ctx(shinyPika()), "despawned")[0] === "The Shiny Pikachu despawned in a Plains biome in the Overworld at 10, 64, -3!"
    && chat(ctx(shinyPika(), { player: steve }), "resurrected")[0] === "The Shiny Pikachu was resurrected by Steve!"
    && chat(ctx(shinyPika(), { player: steve }), "hatched")[0] === "The Shiny Pikachu was hatched by Steve!");
check("sn: an alpha, a paradox", chat(ctx(mon(PIKACHU, { k: { "cobblemon:alpha": true } })), "spawned")[0].startsWith("The Alpha Pikachu spawned")
    && chat(ctx(mon(WAKE)), "spawned")[0].startsWith("The Paradox Walking Wake spawned"));
check("sn: the ultra-rare bucket's name", chat(ctx(mon(PIKACHU, { bucket: "ultra-rare" })), "spawned")[0].startsWith("The Ultra Rare Pikachu spawned"), chat(ctx(mon(PIKACHU, { bucket: "ultra-rare" })), "spawned")[0]);
check("sn: max IVs ride along", chat(ctx(mon(PIKACHU, { v: shiny(PIKACHU), k: { "cobblemon:ivs": perfect } })), "spawned")[0].startsWith("The Shiny Max IV Pikachu spawned"));
check("sn: the Nether", chat(ctx(shinyPika(), { dimension: "minecraft:nether" }), "spawned")[0].includes("in the Nether at"));
check("sn: a nickname is the name", chat(ctx(mon(PIKACHU, { v: shiny(PIKACHU), name: "Sparky" }), { player: steve }), "captured")[0] === "The Shiny Sparky was captured by Steve!");

// --- colours -------------------------------------------------------------------------------------------------------------------
const raw = S.plan(ctx(shinyPika()), "spawned", players).find((a) => a.kind === "chat").text;
check("sn: gray, the label gold, the name white", raw.startsWith("§r§7The ") && raw.includes("§6Shiny") && raw.includes("§r§fPikachu"), raw);
check("sn: after the label's reset, gray again", /Shiny§r§r§7/.test(raw) || /Shiny§r§7/.test(raw), raw);
check("sn: colour names as Java reads them", S.formatCode("GRAY") === "7" && S.formatCode("dark_gray") === "8" && S.formatCode("LIGHT_PURPLE") === "d" && S.formatCode("nope") === null);
check("sn: a base colour of the settings", S.plan(ctx(shinyPika()), "spawned", players, settings({ baseColor: "YELLOW" })).find((a) => a.kind === "chat").text.startsWith("§r§eThe "));

// --- sound and who hears ---------------------------------------------------------------------------------------------------------
const shinyPlan = S.plan(ctx(shinyPika()), "spawned", players);
check("sn: a shiny's spawn chimes, loud", shinyPlan.some((a) => a.kind === "sound" && a.id === "cobblemon.particle.wild_shiny_chime" && a.volume === 10));
check("sn: a legendary does not chime, a caught shiny does not", !S.plan(ctx(mon(MEWTWO)), "spawned", players).some((a) => a.kind === "sound")
    && !S.plan(ctx(shinyPika(), { player: steve }), "captured", players).some((a) => a.kind === "sound"));
check("sn: chat to the players in the dimension", JSON.stringify(shinyPlan.find((a) => a.kind === "chat").to.map((p) => p.name)) === '["Steve"]');
check("sn: across dimensions", S.plan(ctx(shinyPika()), "spawned", players, settings({ broadcastAcrossDimensions: true })).find((a) => a.kind === "chat").to.length === 2);
const crowd = [0, 50, 200].map((x, i) => ({ name: `P${i}`, dimension: "minecraft:overworld", location: { x, y: 64, z: 0 } }));
check("sn: a range, and a limit by distance", S.relevantPlayers(crowd, ctx(null), 100, -1, false).length === 2 && S.relevantPlayers(crowd, ctx(null), -1, 1, false)[0].name === "P0");
check("sn: the action bar", S.plan(ctx(shinyPika()), "spawned", players, settings({ actionBar: true })).find((a) => a.kind === "chat").actionBar === true);

// --- settings ---------------------------------------------------------------------------------------------------------------------
check("sn: a disabled situation", !S.plan(ctx(shinyPika()), "spawned", players, settings({ disabledSituations: ["spawn_notification:shiny/*"] })).length);
check("sn: the matcher blacklist", !S.plan(ctx(shinyPika()), "spawned", players, settings({ matcherBlacklist: ["pikachu"] })).length && S.plan(ctx(shinyPika()), "spawned", players, settings({ matcherBlacklist: ["mewtwo"] })).length > 0);
check("sn: dimension lists, Java's ids or Bedrock's", !S.plan(ctx(shinyPika(), { dimension: "minecraft:nether" }), "spawned", players, settings({ dimensionBlacklist: ["minecraft:the_nether"] })).length
    && !S.plan(ctx(shinyPika()), "spawned", players, settings({ dimensionWhitelist: ["minecraft:the_end"] })).length);
check("sn: a spectator's catch is not told", !S.plan(ctx(shinyPika(), { player: { name: "Steve", spectator: true } }), "captured", players).length
    && S.plan(ctx(shinyPika(), { player: { name: "Steve", spectator: true } }), "captured", players, settings({ ignoreSpectators: false })).length > 0);
check("sn: a disabled segment", strip(S.plan(ctx(shinyPika()), "spawned", players, settings({ disabledSegments: ["spawn_notification:coordinates"] })).find((a) => a.kind === "chat").text)
    === "The Shiny Pikachu spawned in a Plains biome in the Overworld!");
check("sn: no per-situation rules puts the player into a spawn", strip(S.plan(ctx(shinyPika(), { player: steve }), "spawned", players, settings({ disabledSegmentsBySituation: [] })).find((a) => a.kind === "chat").text)
    === "The Shiny Pikachu spawned by Steve in a Plains biome in the Overworld at 10, 64, -3!");
check("sn: wildcards match the whole id", S.wildcard("spawn_notification:*/captured", "spawn_notification:shiny/captured") && !S.wildcard("spawn_notification:*/captured", "spawn_notification:shiny/captured2"));
check("sn: the settings scriptevent", /Spawn Notification: actionBar is now true/.test(S.configure("actionBar true", {}, () => { })) && /takes JSON/.test(S.configure("disabledSituations nope", {}, () => { })));
check("sn: Java sound ids", S.soundId("cobblemon:particle.wild_shiny_chime") === "cobblemon.particle.wild_shiny_chime" && S.soundId("minecraft:random.orb") === "random.orb");
