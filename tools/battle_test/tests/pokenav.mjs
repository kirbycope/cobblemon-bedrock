// PokeNav, an add-on in its own packs (development_*_packs/cobblenav): pokenav.js's catalogue and its command, the spawns
// weighed by bucket, the conditions, the Finder's rating, the PokeFinder's filters and the arrows; main.js hearing
// Cobblemon's events (pokemon.spawned, battle.started) and asking for the spawns, the Pokedex and the species; Cobblemon's
// side of it (spawn.nearby, spawn.fishing, spawn.ids, pokedex.get, species.list's types, labels and EV yields, the ability
// pokemon.get rolls, announceSpawn) and what port.py writes for it
import { M, D, F, check, mod, addonMod, startAddon, textOf } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const started = await startAddon("cobblenav");
const N = await own("cobblenav", "pokenav.js");
const XM = await own("cobblenav", "main.js");
const api = started ?? XM.api;
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const typeOf = (name) => Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name === name);

// a player with dynamic properties, as Bedrock keeps them
function player(id = "pn") {
    const props = new Map(), log = [];
    return {
        id, name: id, typeId: "minecraft:player", isValid: true, log, location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld" },
        getDynamicProperty: (k) => props.get(k), getDynamicPropertyIds: () => [...props.keys()],
        setDynamicProperty: (k, v) => { if (v === undefined) props.delete(k); else { if (typeof v === "string" && v.length > 32767) throw new Error("too long"); props.set(k, v); } },
        sendMessage: (t) => log.push(textOf(t)), playSound() { }, props,
    };
}

// --- the buckets ------------------------------------------------------------------------------------------------------
check("the Location screen's buckets: the boss bucket last, the rest by weight", N.bucketsOrdered(F.BUCKETS).join() === "common,uncommon,rare,ultra-rare,boss", N.bucketsOrdered(F.BUCKETS).join());
const shares = N.bucketShares(F.BUCKETS);
check("each bucket's share of the weights (calculateWeightedBuckets)", Math.abs(Object.values(shares).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Math.abs(shares.common - 0.94) < 1e-9);

// --- the Location screen (cbm:pokenav, port.py's create_pokenav_ui) ----------------------------------------------------
{
    const L = await own("cobblenav", "pn_layout.js");
    check("the Location screen's clock reads the world's time as Java's status bar does", N.clockText(0) === "06:00 AM" && N.clockText(6000) === "12:00 PM"
        && N.clockText(18000) === "12:00 AM" && N.clockText(13500) === "07:30 PM", [0, 6000, 18000, 13500].map(N.clockText).join());
    check("a spawn's portrait is the one Cobblemon's screens use", N.portraitOf("cobblemon:p0278_wingull") === "textures/ui/cobblemon/icons/i7q00", N.portraitOf("cobblemon:p0278_wingull"));
    const list = [{ known: true, chance: 75, sp: { entity: "cobblemon:p0278_wingull" } }, { known: false, chance: 25, sp: { entity: "cobblemon:p0940_wattrel" } }];
    const b = N.locationView({ bucket: "common", ascending: false, applyBucket: true, biome: "Deep Cold Ocean", day: false, clock: "07:00 AM", list, shown: (d) => d.chance });
    const at = (name) => b[L.PN_BUTTONS.indexOf(name)];
    check("the screen's buttons come in the order port.py draws them, then one cell for each of its cells",
        b.length === L.PN_BUTTONS.length + L.PN_CELLS && at("biome")[0] === "Deep Cold Ocean" && at("biome")[1].endsWith("/night") && at("clock")[0] === "07:00 AM"
        && at("apply")[1].endsWith("/apply_on") && at("sort")[1].endsWith("/sort_descending"), b.slice(0, L.PN_BUTTONS.length).map((x) => x[1]).join());
    const cell = (i) => b[L.PN_BUTTONS.length + i];
    check("a known spawn's cell is its chance after \u00a7r, an unknown one's after \u00a7f (drawn black), the rest empty",
        cell(0)[0] === "\u00a7r75.0%%" && cell(0)[1].endsWith("i7q00") && cell(1)[0].startsWith("\u00a7f") && cell(2)[1].endsWith("/none"), `${cell(0)[0]} ${cell(1)[0]} ${cell(2)[1]}`);
    const ui = json("development_resource_packs/cobblenav/ui/cobblemon_addon_screens_nav.json");
    check("PokeNav's screen sits in the second add-on slot, gated on its title, with a cell for each", ui.namespace === "cobblemon_addon_screens_nav"
        && JSON.stringify(ui).includes("cbm:pokenav") && (JSON.stringify(ui.cobblenav_location_cells).match(/"button_\d+"/g) ?? []).length === L.PN_CELLS);
    const core = json("development_resource_packs/cobblemon/ui/_ui_defs.json");
    check("Cobblemon lists both add-on screen slots", core.ui_defs.includes("ui/cobblemon_addon_screens.json") && core.ui_defs.includes("ui/cobblemon_addon_screens_nav.json"));
}

// --- the spawns weighed ------------------------------------------------------------------------------------------------
{
    const a = { id: "a-1", entity: "x:a", bucket: "common", weight: 10 }, b = { id: "b-1", entity: "x:b", bucket: "common", weight: 30 };
    const h1 = { id: "h-1", entity: "x:h", bucket: "common", weight: 5, herd: true }, h2 = { id: "h-1", entity: "x:i", bucket: "common", weight: 5, herd: true };
    const r = { id: "r-1", entity: "x:r", bucket: "rare", weight: 99 };
    const samples = [{ pool: [a, b, r], here: { m: 1 } }, { pool: [a, h1, h2], here: { m: 2 } }];
    const list = N.weighSpawns(samples, "common", (sp, here) => sp.weight * (sp === a ? here.m : 1));
    const by = Object.fromEntries(list.map((d) => [d.id, d]));
    check("a spawn counts once, at the greatest weight it has at any sampled spot", by["a-1"].weight === 20);
    check("a herd's members are one spawn detail, their weights summed", by["h-1"].weight === 10 && by["h-1"].members.length === 2 && by["h-1"].herd);
    check("only the chosen bucket's spawns", !by["r-1"] && list.length === 3);
    check("the chances in a bucket come to 100%", Math.abs(list.reduce((s, d) => s + d.chance, 0) - 100) < 1e-9 && Math.abs(by["b-1"].chance - 50) < 1e-9);
    check("sorted by chance, descending or ascending", N.sortSpawns(list, false).map((d) => d.id).join() === "b-1,a-1,h-1" && N.sortSpawns(list, true).map((d) => d.id).join() === "h-1,a-1,b-1");
    check("a herd is known when the share of its species registered reaches percentageForKnownHerd", N.isKnown(by["h-1"], (t) => (t === "x:h" ? 1 : 0), { percentageForKnownHerd: 0.5 })
        && !N.isKnown(by["h-1"], (t) => (t === "x:h" ? 1 : 0), { percentageForKnownHerd: 0.75 }) && !N.isKnown(by["a-1"], () => 0) && N.isKnown(by["a-1"], () => 2));
    // as the API gives them: [key, weight] lists and the spawns by key, one object a spawn in every sample
    const { samples: s2, weightOf } = XM.samplesOf([[["s0", 20], ["s1", 30]], [["s0", 4]]], { s0: { ...a }, s1: { ...b } });
    const l2 = N.weighSpawns(s2, "common", weightOf);
    check("the API's samples weigh the same way: a spawn at its greatest weight", l2.find((d) => d.id === "a-1").weight === 20 && l2.find((d) => d.id === "b-1").weight === 30
        && s2[0].pool[0] === s2[1].pool[0]);
}
check("chances shown to a sensible number of places", N.percent(50) === "50.0%" && N.percent(1.234) === "1.23%" && N.percent(0.00123) === "0.0012%" && N.percent(0) === "0%");

// --- the conditions -----------------------------------------------------------------------------------------------------
{
    const sp = { biome: { any_of: [{ test: "has_biome_tag", operator: "==", value: "forest" }, { test: "has_biome_tag", operator: "!=", value: "taiga" }] },
        notBiome: { test: "has_biome_tag", operator: "==", value: "beach" }, minSkyLight: 8, maxSkyLight: 15, timeRange: "night", isRaining: true, moonPhase: "0-1", canSeeSky: true,
        wm: [[5, { isThundering: true }]] };
    const { own: ownLines, anti: antiLines } = N.conditionLines(sp);
    const mine = ownLines.map(String), anti = antiLines.map(String);   // messages, read in English
    check("a spawn's conditions: its biomes, sky light, time, weather, moon and weight multipliers",
        mine.includes("Biomes: Forest") && mine.includes("Sky Light: 8-15") && mine.includes("Time Period: Night") && mine.includes("Weather: Raining")
        && mine.includes("Moon Phase: Full Moon, Waning Gibbous") && mine.includes("Under Open Sky: Yes") && mine.includes("Weight: x5 Thundering"), mine.join(" | "));
    check("and its anti-conditions: the biomes it is kept out of", anti.join().includes("Taiga") && anti.join().includes("Beach"), anti.join(" | "));
}

// --- the catalogue -----------------------------------------------------------------------------------------------------
{
    const p = player();
    check("a new spawn joins the catalogue and is counted as newly catalogued", N.catalogue(p, ["pikachu-1", "pikachu-1"]).join() === "pikachu-1" && p.getDynamicProperty(N.NEWLY) === 1);
    check("one already there is not added again", N.catalogue(p, ["pikachu-1"]).length === 0 && N.readCatalogue(p).size === 1);
    check("revoked by id", N.uncatalogue(p, ["pikachu-1"]).join() === "pikachu-1" && N.readCatalogue(p).size === 0);
    const all = await api.request("spawn.ids");
    check("spawn.ids: the spawn tables' detail ids", all.length > 1500 && all.includes("pikachu-1"), `${all.length} ids`);
    const pika = await api.request("spawn.ids", { species: "pikachu" });
    check("spawn.ids of a species: its spawns, by its name or its identifier", pika.length > 0 && pika.every((id) => id.startsWith("pikachu"))
        && (await api.request("spawn.ids", { species: typeOf("Pikachu") })).join() === pika.join());
    check("every natural spawn has its id", F.WORLD_SPAWNS.every((sp) => typeof sp.id === "string") && F.FISHING_SPAWNS.every((sp) => typeof sp.id === "string"));
    check("grant all: every id, kept in pieces under a dynamic property's length", (await N.catalogueCommand([p], "grant", "all")).startsWith(`Catalogued ${all.length}`)
        && N.readCatalogue(p).size === all.length && p.getDynamicProperty(`${N.CATALOGUE}_1`) !== undefined);
    check("revoke all empties it, pieces and all", (await N.catalogueCommand([p], "revoke", "all")) && N.readCatalogue(p).size === 0 && p.getDynamicProperty(`${N.CATALOGUE}_0`) === undefined);
    await N.catalogueCommand([p], "grant", "species", "Pikachu");
    check("grant by species: the species' spawns", N.readCatalogue(p).has("pikachu-1") && [...N.readCatalogue(p)].every((id) => id.startsWith("pikachu")), [...N.readCatalogue(p)].join());
    check("grant by an id the tables lack does nothing", (await N.catalogueCommand([p], "grant", "id", "missingno-1")).startsWith("Catalogued 0") && !N.readCatalogue(p).has("missingno-1"));
    check("grant without a value is refused", (await N.catalogueCommand([p], "grant", "id", "")) === null);
    const listed = await N.catalogueCommand([p], "list");
    check("list prints the player and their ids", listed.includes("pikachu-1") && listed.startsWith("pn\n------"));
    const q = player("pn2"), wild = { props: new Map(), setDynamicProperty(k, v) { this.props.set(k, v); }, getDynamicProperty(k) { return this.props.get(k); } };
    N.markSpawn(wild, "zubat-1", q);
    check("a spawn's id is kept on its Pokemon and catalogued for its cause", wild.getDynamicProperty(N.DETAIL) === "zubat-1" && N.readCatalogue(q).has("zubat-1"));
    const r = player("pn3");
    N.onEncounter(r, wild);
    check("a battle with it catalogues it for the one battling (PokemonEncounteredEvent)", N.readCatalogue(r).has("zubat-1"));
}

// --- main.js hearing Cobblemon -------------------------------------------------------------------------------------------
{
    const ash = player("pn-ash"), near = player("pn-near"), getEntity = world.getEntity, getPlayers = world.getPlayers;
    const wild = { id: "-77", typeId: typeOf("Zubat"), isValid: true, location: { x: 3, y: 64, z: 3 }, props: new Map(),
        setDynamicProperty(k, v) { this.props.set(k, v); }, getDynamicProperty(k) { return this.props.get(k); },
        dimension: { getPlayers: ({ maxDistance }) => (maxDistance === N.CAUSE_RANGE ? [near] : []) } };
    world.getEntity = (id) => (id === wild.id ? wild : undefined);
    world.getPlayers = () => [ash, near];
    try {
        XM.spawned({ entity: wild.id, species: wild.typeId, cause: "fished", player: ash.id, spawn: "zubat-9" });
        check("pokemon.spawned keeps the spawn on the Pokemon and catalogues it for the player named", wild.props.get(N.DETAIL) === "zubat-9" && N.readCatalogue(ash).has("zubat-9"));
        XM.spawned({ entity: wild.id, species: wild.typeId, cause: "natural", player: null, spawn: "zubat-8" });
        check("a natural spawn with no player named comes about the nearest within the spawning zone's reach", N.readCatalogue(near).has("zubat-8") && !N.readCatalogue(ash).has("zubat-8"));
        XM.spawned({ entity: wild.id, species: wild.typeId, cause: "command", player: ash.id, spawn: "zubat-7" });
        XM.spawned({ entity: wild.id, species: wild.typeId, cause: "natural", player: ash.id, spawn: null });
        check("a command's spawn and one without a spawn entry are not catalogued", !N.readCatalogue(ash).has("zubat-7") && N.readCatalogue(ash).size === 1);
        const brock = player("pn-brock");
        world.getPlayers = () => [ash, near, brock];
        XM.battleStarted({ kind: "npc", players: [brock.id], foe: wild.id });
        check("an NPC battle catalogues nothing", N.readCatalogue(brock).size === 0);
        XM.battleStarted({ kind: "wild", players: [brock.id], foe: wild.id });
        check("battle.started with a wild Pokemon catalogues its spawn for the players in it", N.readCatalogue(brock).has("zubat-8"));
    } finally { world.getEntity = getEntity; world.getPlayers = getPlayers; }
}

// --- Cobblemon's side ----------------------------------------------------------------------------------------------------
{
    await XM.loadSpecies();
    const list = await api.request("species.list"), pika = list.find((s) => s.name === "Pikachu");
    check("species.list gives each species' types, labels and EV yield too", pika.types.join() === "electric" && pika.labels.includes("gen1") && pika.evYield.spe === 2, JSON.stringify(pika));
    const spec = await api.request("species.get", { species: typeOf("Pikachu") });
    check("species.get gives the learnset, egg moves, evolution moves and dex number", Array.isArray(spec.learnset[0]) && spec.eggMoves.length > 0 && Array.isArray(spec.evolutionMoves) && spec.dex === 25);
    const ash = player("pn-dex"), getPlayers = world.getPlayers;
    world.getPlayers = () => [ash];
    try {
        M.register(ash, typeOf("Pikachu"), 2);
        M.register(ash, typeOf("Zubat"), 1);
        const some = await api.request("pokedex.get", { player: ash.id, species: [typeOf("Pikachu"), typeOf("Zubat"), typeOf("Mew")] });
        check("pokedex.get: each species asked for, caught 2, seen 1, neither 0", some[typeOf("Pikachu")] === 2 && some[typeOf("Zubat")] === 1 && some[typeOf("Mew")] === 0, JSON.stringify(some));
        const all = await api.request("pokedex.get", { player: ash.id });
        check("and with none asked for, every species seen or caught", Object.keys(all).length === 2 && all[typeOf("Pikachu")] === 2);
        const statusOf = await XM.statuses(ash, [typeOf("Pikachu"), typeOf("Mew")]);
        check("the add-on's statuses read it", statusOf(typeOf("Pikachu")) === 2 && statusOf(typeOf("Mew")) === 0);
        let refused = "";
        try { await api.request("spawn.nearby", { player: ash.id, snack: { x: 0, y: 0, z: 0 } }); } catch (e) { refused = e.code; }
        check("spawn.nearby refuses a snack that is not there", refused === "not_found" || refused === "internal", refused);
    } finally { world.getPlayers = getPlayers; }
    const samples = [{ pool: [F.WORLD_SPAWNS[0], F.WORLD_SPAWNS[1], F.WORLD_SPAWNS[0]], here: {} }, { pool: [F.WORLD_SPAWNS[1]], here: {} }];
    const out = M.apiSamples(samples, (sp) => (sp === F.WORLD_SPAWNS[1] ? 0 : 5));
    check("the API's samples: each spawn once by key, with a weight where it has one", Object.keys(out.spawns).length === 1 && out.samples[0].length === 2
        && out.samples[0][0][1] === 5 && out.samples[1].length === 0 && out.spawns[out.samples[0][0][0]] === F.WORLD_SPAWNS[0]);
    const zubat = typeOf("Zubat"), info = D.POKEMON[zubat];
    const e = { id: "-5", typeId: zubat, isValid: true, props: new Map(), getDynamicProperty(k) { return this.props.get(k); }, setDynamicProperty(k, v) { this.props.set(k, v); },
        getDynamicPropertyIds() { return [...this.props.keys()]; } };
    const ability = M.apiAbility(e);
    check("pokemon.get's ability is rolled once for a wild Pokemon, as the Summary rolls it, and kept", [...(info.abilities ?? [info.ability]), ...(info.hidden ?? [])].includes(ability)
        && M.apiAbility(e) === ability && e.props.get("cobblemon:ability") === ability);
}
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("Cobblemon has none of PokeNav's code", !/pokenav\./.test(main) && !/pokenav_config|pnLocationSamples|pnFishingContext/.test(main) && !/import .*pokenav/.test(main));
    check("its own spawner's spawns (special, an add-on's PLAYER_SPAWNS, spawn.force's) are told once, with their player", /announceSpawn\(spawnedNow, drawn, player\)/.test(main) && /announceSpawn\(e, draw\.drawn, player\)/.test(main)
        && /announceSpawn\(entity, drawn, p, "forced"\)/.test(main) && /if \(!announced\.has\(entity\.id\)\) apiEmit\("pokemon\.spawned"/.test(main));
    check("the spawn requests and the Pokedex are in the API", /"spawn\.nearby": apiSpawnNearby/.test(main) && /"spawn\.fishing": apiSpawnFishing/.test(main)
        && /"spawn\.ids": apiSpawnIds/.test(main) && /"pokedex\.get": apiPokedex/.test(main));
}
{
    const xm = read("development_behavior_packs/cobblenav/scripts/main.js");
    check("the add-on hears spawns and wild battles, and asks for the spawns, the Pokedex and the species", /api\.on\("pokemon\.spawned", spawned\)/.test(xm) && /api\.on\("battle\.started", battleStarted\)/.test(xm)
        && /"spawn\.nearby"/.test(xm) && /"spawn\.fishing"/.test(xm) && /"pokedex\.get"/.test(xm) && /"species\.list"/.test(xm));
    check("the items' uses, the overlays, the command and the settings event are the add-on's", /pokenav\.usePokenav\(player\)/.test(xm) && /pokenav\.openPokefinder\(player\)/.test(xm)
        && /pokenav\.openFishingnav\(player\)/.test(xm) && /pokenav\.tickOverlays\(\)/.test(xm) && /name: `\$\{ns\}:pokenav`/.test(xm) && /`\$\{ns\}:pokenav_config`/.test(xm)
        && /CommandPermissionLevel\.GameDirectors/.test(xm));
}

// --- the Finder ------------------------------------------------------------------------------------------------------
{
    check("perfect stats are the IVs at 31", N.perfectIvs({ hp: 31, atk: 31, def: 0, spa: 31, spd: 30, spe: 12 }) === 3);
    const form = { learnset: [[1, "tackle"], [5, "growl"]], eggMoves: ["tackle", "wish", "curse"], evolutionMoves: [] };
    check("an egg move is one of the form's egg moves that it does not learn by level or evolution",
        N.eggMoveOf(["tackle", "wish"], form) === "wish" && N.eggMoveOf(["tackle"], form) === undefined && N.eggMoveOf(["curse"], { ...form, evolutionMoves: ["curse"] }) === undefined);
    const W = N.FEATURE_WEIGHTS;
    check("the rating: shiny 10, n perfect stats n, a hidden ability 1, an egg move 1", N.rate({ shiny: true, stars: 3, hidden: true, eggMove: true }, W) === 15 && N.rate({ stars: 0 }, W) === 0);
    const best = N.selectBest([{ id: 1, stars: 2, distance: 5 }, { id: 2, stars: 4, distance: 50 }, { id: 3, stars: 4, distance: 20 }, { id: 4, shiny: true, stars: 0, distance: 90 }], W);
    check("the best is the nearest of those rated highest (a shiny outranks four perfect stats)", best.id === 4);
    check("among equals, the nearest", N.selectBest([{ id: 2, stars: 4, distance: 50 }, { id: 3, stars: 4, distance: 20 }], W).id === 3);
    check("nothing found is nothing", N.selectBest([], W) === null);
    const box = N.searchArea({ location: { x: 100, y: 64, z: -20 } });
    check("the search area is searchAreaWidth by searchAreaHeight about the player", box.location.x === 36 && box.volume.x === 128 && box.volume.y === 128 && box.location.y === 0);
}

// --- the PokeFinder's filters -----------------------------------------------------------------------------------------
{
    const r = (v) => JSON.stringify(N.parseSizes(v));
    check("size ranges as SizeFilter reads them", r("0.8-1.2") === "[[0.8,1.2]]" && r(">=1.2") === JSON.stringify([[1.2, Infinity]]) && r("<=0.8") === "[[0,0.8]]"
        && Math.abs(N.parseSizes(">1.2")[0][0] - 1.2001) < 1e-9 && Math.abs(N.parseSizes("1.5")[0][0] - 1.495) < 1e-9 && r("1.2-0.8") === "[[0.8,1.2]]" && r("x, ,") === "[]");
    const pika = { name: "Pikachu", labels: ["gen1"], evYield: { spe: 2 }, caught: false, size: 1.3, owned: false, matchesProps: (w) => w.join(" ") === "shiny=yes" };
    const T = (f, mon = pika, s = N.SETTINGS) => N.filterTest(f, mon, s);
    check("the name filter, any of its names, any case", T({ t: "name", v: "zubat, pikachu" }) && !T({ t: "name", v: "zubat" }));
    check("the label filter needs every label it names", T({ t: "label", v: "GEN1" }) && !T({ t: "label", v: "gen1, legendary" }));
    check("the EV yield filter needs a yield in each stat it names", T({ t: "ev", v: ["spe"] }) && !T({ t: "ev", v: ["spe", "atk"] }));
    check("the uncaught filter", T({ t: "uncaught" }) && !T({ t: "uncaught" }, { ...pika, caught: true }));
    check("the size filter", T({ t: "size", v: ">1.2" }) && !T({ t: "size", v: "<1" }));
    check("the properties filter asks the Pokemon", T({ t: "properties", v: "shiny=yes" }) && !T({ t: "properties", v: "level=5" }));
    check("without synced labels or EV yields those filters find nothing", !T({ t: "label", v: "gen1" }, pika, { ...N.SETTINGS, syncLabelsWithClient: false })
        && !T({ t: "ev", v: ["spe"] }, pika, { ...N.SETTINGS, syncEvYieldWithClient: false }));
    check("filters pass a Pokemon when any active one does", N.settingsTest({ filters: [{ t: "name", v: "zubat" }, { t: "size", v: ">1" }] }, pika)
        && !N.settingsTest({ filters: [{ t: "name", v: "zubat" }, { t: "size", v: "<1" }] }, pika));
    check("an empty filter is not active, and none active shows every Pokemon", N.settingsTest({ filters: [{ t: "name", v: "" }, { t: "ev", v: [] }] }, pika) && N.settingsTest({ filters: [] }, pika));
    check("ignore owned hides a Pokemon with an owner", !N.settingsTest({ filters: [], ignoreOwned: true }, { ...pika, owned: true }) && N.settingsTest({ filters: [], ignoreOwned: false }, { ...pika, owned: true }));
    const p = player("pf");
    N.addToFinder(p, "Pikachu"); N.addToFinder(p, "Zubat"); N.addToFinder(p, "pikachu");
    check("the Finder's PokeFinder button adds the species to the name filter once", N.finderSettings(p).filters.length === 1 && N.finderSettings(p).filters[0].v === "Pikachu, Zubat");
    const me = { ...player("pr"), getRotation: () => ({ y: 0 }), dimension: { id: "minecraft:overworld" } };
    const mon = (id, x, z, name) => ({ e: { id, isValid: true, location: { x, y: 64, z }, dimension: me.dimension }, name });
    const lines = N.radarLines(me, [mon("1", 0, 30, "Zubat"), mon("2", 0, 5, "Pikachu"), mon("3", 1000, 0, "Gone")]);
    check("the radar: the heading and place, then the Pokemon found, nearest first, with the way to each", String(lines[0]).startsWith(`${N.TEXT.finder} S  0 64 0`)
        && lines[1] === "↑ Pikachu 5" && lines[2] === "↑ Zubat 30" && lines.length === 4, lines.join(" | "));
}

// --- the arrows ------------------------------------------------------------------------------------------------------
{
    const o = { x: 0, y: 0, z: 0 };
    check("facing south, a point south is ahead", N.arrowTo(o, { x: 0, y: 0, z: 10 }, 0) === "↑");
    check("facing south, west is to the right and east to the left", N.arrowTo(o, { x: -10, y: 0, z: 0 }, 0) === "→" && N.arrowTo(o, { x: 10, y: 0, z: 0 }, 0) === "←");
    check("facing north, a point south is behind", N.arrowTo(o, { x: 0, y: 0, z: 10 }, 180) === "↓" && N.arrowTo(o, { x: 0, y: 0, z: 10 }, -180) === "↓");
    check("the heading by yaw", N.heading(0) === "S" && N.heading(180) === "N" && N.heading(-90) === "E" && N.heading(90) === "W" && N.heading(-135) === "NE");
    // the Java overlay is client state, so leaving the world ends the tracking; here the player's leaving does
    const who = { id: "track-test" };
    N.track(who, { isValid: true });
    check("tracking ends when the player leaves", N.trackedBy(who) && N.stopTracking(who) && !N.trackedBy(who)
        && /playerLeave\.subscribe\([^\n]*pokenav\.stopTracking\(\{ id: playerId \}\)/.test(read("development_behavior_packs/cobblenav/scripts/main.js")));
}

// --- the settings ------------------------------------------------------------------------------------------------------
{
    const changes = {}, save = () => { };
    check("the settings are the mod's server config", N.SETTINGS.searchAreaWidth === 128 && N.SETTINGS.hideConditionsOfUnknownSpawns === true && N.SETTINGS.hideUnknownPokemon === false);
    check("a setting set by the script event", N.configure("searchAreaWidth 64", changes, save).includes("64") && N.SETTINGS.searchAreaWidth === 64);
    N.configure("reset", changes, save);
    check("and reset", N.SETTINGS.searchAreaWidth === 128);
}

// --- what port.py writes --------------------------------------------------------------------------------------------
{
    const bp = "development_behavior_packs/cobblenav", rp = "development_resource_packs/cobblenav";
    const items = `${bp}/items/pokenav`;
    const files = existsSync(new URL(items, root)) ? readdirSync(new URL(items, root)) : [];
    check("the items: nineteen PokeNavs, the Old PokeNav, seven PokeFinders and the FishingNav", files.length === 28, `${files.length}`);
    const base = json(`${items}/pokenav_item_base.json`)["minecraft:item"].components, old = json(`${items}/pokenav_item_old.json`)["minecraft:item"].components;
    check("a PokeNav is one to a stack and usable, the Old PokeNav sixteen and not", base["minecraft:max_stack_size"] === 1 && base["minecraft:use_modifiers"] && old["minecraft:max_stack_size"] === 16 && !old["minecraft:use_modifiers"]);
    check("the item tags the recipes name", base["minecraft:tags"].tags.join() === "cobblenav:pokenav" && json(`${items}/pokenav_item_red.json`)["minecraft:item"].components["minecraft:tags"].tags.sort().join() === "cobblenav:dyed_pokenav,cobblenav:pokenav");
    const recipe = json(`${bp}/recipes/cobblenav_pokenav_item.json`)["minecraft:recipe_shaped"];
    check("the PokeNav's recipe", recipe.pattern.join("/") === "CIC/EDU/CRC" && recipe.key.E.item === "cobblemon:electirizer" && recipe.result.item === "cobblenav:pokenav_item_base");
    const dye = json(`${bp}/recipes/cobblenav_pokenav_item_red.json`)["minecraft:recipe_shapeless"];
    check("a dye recolours any PokeNav", dye.ingredients.some((i) => i.tag === "cobblenav:pokenav") && dye.ingredients.some((i) => i.item === "minecraft:red_dye"));
    const recipes = readdirSync(new URL(`${bp}/recipes`, root)).filter((f) => f.startsWith("cobblenav_"));
    check("every recipe of the mod's but the two mirrored ones, which Bedrock matches anyway", recipes.length === 28, `${recipes.length}`);
    const treasure = json("development_behavior_packs/cobblemon/loot_tables/gameplay/fishing/treasure.json");
    if (!EX) check("Cobblemon's fishing treasure names PokeNav's slot, empty in its own pack", treasure.pools.some((p) => p.entries.some((e) => e.name === "loot_tables/slots/cobblenav/gameplay/fishing/treasure.json"))
        && json("development_behavior_packs/cobblemon/loot_tables/slots/cobblenav/gameplay/fishing/treasure.json").pools.length === 0
        && !treasure.pools.some((p) => p.entries.some((e) => e.name === "cobblenav:pokenav_item_old")));
    const slot = json(`${bp}/loot_tables/slots/cobblenav/gameplay/fishing/treasure.json`);
    check("the add-on fills it: the Old PokeNav at 5%", slot.pools.length === 1 && slot.pools[0].conditions[0].chance === 0.05 && slot.pools[0].entries[0].name === "cobblenav:pokenav_item_old");
    const trader = json(`${bp}/trading/economy_trades/wandering_trader_trades.json`), core = json("development_behavior_packs/cobblemon/trading/economy_trades/wandering_trader_trades.json");
    const trade = trader.tiers[0].groups.flatMap((g) => g.trades).find((t) => t.gives[0].item === "cobblenav:pokenav_item_wanderer");
    check("the Wanderer PokeNav at the Wandering Trader: 24 emeralds, one use, 60 experience", trade && trade.wants[0].quantity === 24 && trade.max_uses === 1 && trade.trader_exp === 60);
    const count = (t) => t.tiers.flatMap((x) => x.groups).flatMap((g) => g.trades).length;
    if (EX) check("EX's Wandering Trader has the add-on's trades", count(trader) === count(core) && JSON.stringify(core).includes("cobblenav:pokenav_item_wanderer"));
    else check("the add-on's trades are Cobblemon's with that one added", count(trader) === count(core) + 1 && !JSON.stringify(core).includes("cobblenav"));
    const lang = read(`${rp}/texts/en_US.lang`);
    check("their names, in the add-on's resource pack", lang.includes("item.cobblenav:pokenav_item_base.name=PokéNav") && lang.includes("item.cobblenav:pokenav_item_red.name=PokéNav (Red)")
        && lang.includes("item.cobblenav:pokenav_item_old.name=Old PokéNav") && lang.includes("item.cobblenav:fishingnav_item.name=FishingNav"));
    check("their icons and the screens'", /cobblenav_pokenav_item_base/.test(read(`${rp}/textures/item_texture.json`)) && existsSync(new URL(`${rp}/textures/items/cobblenav_fishingnav_item.png`, root))
        && existsSync(new URL(`${rp}/${N.ICONS}/button_find_button.png`, root)) && existsSync(new URL(`${rp}/${N.ICONS}/pokefinder_size.png`, root)));
    const licence = read(`${bp}/POKENAV_LICENSE.txt`);
    check("the licence notice and the MPL's text", licence.includes("gatekeep06") && licence.includes("Mozilla Public License Version 2.0")
        && read(`${bp}/scripts/pokenav.js`).startsWith("/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0."));
    if (!EX) check("Cobblemon's packs carry none of it", !existsSync(new URL("development_behavior_packs/cobblemon/items/pokenav", root))
        && !/cobblenav/.test(read("development_resource_packs/cobblemon/texts/en_US.lang")) && !existsSync(new URL("development_behavior_packs/cobblemon/POKENAV_LICENSE.txt", root)));
    const m = json(`${bp}/manifest.json`);
    check("the manifests: the add-on's own uuids, its scripts with the forms module", m.header.uuid === "dd4241af-1007-4fd4-9ad1-738d89571b34"
        && m.modules.some((x) => x.type === "script" && x.entry === "scripts/main.js") && m.dependencies.some((x) => x.module_name === "@minecraft/server-ui"));
    check("the mod's source stays out of git", /^\/java_pokenav$/m.test(read(".gitignore")));
}
