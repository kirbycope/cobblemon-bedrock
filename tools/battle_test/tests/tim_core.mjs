// Cobblemon Tim Core, an add-on in its own packs (development_*_packs/tim_core): its matcher, the view it builds from
// Cobblemon's answers, the match request with the words Cobblemon matches itself, reservations as Cobblemon's tag and
// Cobblemon's enforcement of them, the refusal message, the core's species data the matcher reads (egg groups, labels,
// form names), and the port's outputs
import { check, M, addonMod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const X = await addonMod("tim_core", "matcher.js");
const T = await addonMod("tim_core", "tim_core.js");
const core = globalThis[Symbol.for("cobblemon-api")];   // the core's host, as main.js started it
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the packs read are build/ex's
const PIKACHU = "cobblemon:p0025_pikachu", VULPIX = "cobblemon:p0037_vulpix", MEWTWO = "cobblemon:p0150_mewtwo", WAKE = "cobblemon:p1009_walkingwake";

// a Pokemon in the world with tags and dynamic properties
const fakeMon = (typeId, variant = 0) => {
    const props = new Map(), tags = new Set();
    return { typeId, id: `m-${Math.random()}`, isValid: true, props, tags,
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getDynamicPropertyIds: () => [...props.keys()],
        getTags: () => [...tags], hasTag: (t) => tags.has(t), addTag: (t) => { tags.add(t); return true; }, removeTag: (t) => tags.delete(t),
        getComponent: (c) => (c === "minecraft:variant" ? { value: variant } : undefined) };
};

// --- the matcher ------------------------------------------------------------------------------------------------------------
{
    const view = { level: 20, ivs: { hp: 31, atk: 31, def: 0, spa: 0, spd: 0, spe: 0 }, friendship: 70, labels: ["legendary"], types: ["electric"], primaryType: "electric",
        secondaryType: undefined, eggGroups: ["field", "fairy"], ability: "static", form: "Normal", aspects: [], moves: ["thundershock"], matchesProps: (words) => words.join(" ") === "pikachu" };
    check("tim core: ranges, level_min and level_max, max_ivs", X.matcherMatches("level_min=10 level_max=20", view) && !X.matcherMatches("level_min=21", view) && X.matcherMatches("max_ivs=2", view) && !X.matcherMatches("max_ivs=3", view));
    check("tim core: sets, every listed type, any with any_type, none of not_types", !X.matcherMatches("types=electric,flying", view) && X.matcherMatches("types=electric,flying any_type", view)
        && !X.matcherMatches("not_types=electric", view) && X.matcherMatches("egg_groups=fairy", view) && X.matcherMatches("labels=legendary", view));
    check("tim core: the other words are Cobblemon's Pokemon properties", X.matcherMatches("pikachu", view) && !X.matcherMatches("raichu", view) && X.matcherMatches("pikachu level_min=5", view));
    check("tim core: buckets, and not_buckets", X.matcherMatches("buckets=rare", { ...view, bucket: "rare" }) && !X.matcherMatches("buckets=rare", view)
        && X.matcherMatches("not_buckets=common", { ...view, bucket: "rare" }) && !X.matcherMatches("not_buckets=common", { ...view, bucket: "common" }));
    const { rest } = X.parseMatcher("shiny Level_Min=5 labels=gen1 nature=bold");
    check("tim core: a matcher's own keys are split from the property words, keys lowercased", JSON.stringify(rest) === '["shiny","nature=bold"]', JSON.stringify(rest));
}

// --- the core's species data and the view ---------------------------------------------------------------------------------
{
    const alolan = await core.request("tim_core", "species.get", { species: VULPIX, form: "alolan" });
    const plain = await core.request("tim_core", "species.get", { species: VULPIX });
    check("species.get: a form's name, Normal for the species itself", alolan.formName === "Alola" && plain.formName === "Normal", `${alolan.formName} ${plain.formName}`);
    check("species.get: egg groups and labels", plain.eggGroups.includes("field") && plain.labels.includes("gen1")
        && (await core.request("tim_core", "species.get", { species: MEWTWO })).labels.includes("legendary")
        && (await core.request("tim_core", "species.get", { species: WAKE })).labels.includes("paradox"), JSON.stringify([plain.eggGroups, plain.labels]));
    const pokemon = { species: VULPIX, form: "alolan", level: 12, ivs: { hp: 31 }, ability: null, gender: "female", shiny: true, moves: ["powdersnow"], friendship: 80, entity: "e1" };
    const view = X.viewOf(pokemon, alolan, "rare");
    check("the view: types, egg groups and labels from species.get, the rest from pokemon.get", view.types.join() === alolan.types.join() && view.primaryType === "ice"
        && view.eggGroups.includes("field") && view.form === "Alola" && view.level === 12 && view.friendship === 80 && view.bucket === "rare" && view.moves[0] === "powdersnow",
        JSON.stringify(view));
    check("the view: its aspects are its look's, shiny and its gender; an ability not rolled yet is the species' first",
        JSON.stringify(view.aspects) === '["alolan","shiny","female"]' && view.ability === alolan.abilities[0], JSON.stringify([view.aspects, view.ability]));
}

// --- the match request --------------------------------------------------------------------------------------------------------
{
    const asked = [];
    const pikachu = { species: PIKACHU, form: null, level: 30, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, ability: "static", gender: "male", shiny: false, moves: [], friendship: 50, entity: "e2" };
    const ask = async (op, args) => {
        asked.push(op === "pokemon.matches" ? `${op} ${args.properties}` : op);
        if (op === "pokemon.get") return pikachu;
        if (op === "species.get") return core.request("tim_core", op, args);
        if (op === "pokemon.matches") return args.properties === "pikachu";
        throw new Error(op);
    };
    check("match: one matcher, its own keys and then its property words", await T.match(ask, { entity: "e2", matcher: "pikachu max_ivs=6 labels=gen1" }) === true
        && asked.includes("pokemon.matches pikachu"), asked.join(" | "));
    asked.length = 0;
    const answers = await T.match(ask, { entity: "e2", matchers: ["raichu", "level_min=31", "pikachu level_max=30"] }, () => "ultra-rare");
    check("match: several at once, answered in order, and Cobblemon not asked when its own keys already fail", JSON.stringify(answers) === "[false,false,true]"
        && asked.filter((a) => a.startsWith("pokemon.matches")).length === 2 && asked.filter((a) => a === "pokemon.get").length === 1, `${JSON.stringify(answers)} ${asked.join(" | ")}`);
    check("match: the bucket kept on the Pokemon", await T.match(ask, { entity: "e2", matcher: "buckets=ultra-rare" }, () => "ultra-rare")
        && !(await T.match(ask, { entity: "e2", matcher: "buckets=ultra-rare" }, () => undefined)));
    let refused = null;
    try { await T.match(ask, { matcher: "pikachu" }); } catch (e) { refused = e.code; }
    check("match: a request naming no Pokemon is bad_args", refused === "bad_args");
}

// --- Cobblemon's property matcher (pokemon.matches) --------------------------------------------------------------------------
{
    const wild = fakeMon(PIKACHU);
    wild.props.set("cobblemon:level", 20);
    const rec = M.entityRecord(wild);
    check("pokemon.matches: an entity read as a record", rec.t === PIKACHU && rec.v === 0);
    check("pokemon.matches: the species and its properties", M.recordMatches(rec, "pikachu") && !M.recordMatches(rec, "raichu") && !M.recordMatches(rec, ["pikachu", "shiny"]));
}

// --- reservations ---------------------------------------------------------------------------------------------------------------
{
    const wild = fakeMon(PIKACHU);
    T.reserve(wild, "holder");
    check("reserve: the Pokemon carries Cobblemon's reservation tag for that player", wild.hasTag("cobblemon:reserved:holder") && T.holderOf(wild) === "holder");
    T.reserve(wild, "other");
    check("reserve: a new holder replaces the old one", wild.getTags().join() === "cobblemon:reserved:other");
    T.reserve(wild);
    check("reserve: none frees it", !wild.getTags().length && T.holderOf(wild) === undefined);

    // the core refuses another player's ball or attack, and tells the add-ons that asked
    const got = [];
    const hello = core.hello({ v: 1, from: "tim_core_watch", instance: "t1", name: "watch", version: "1.0.0", api: "^1.0.0", events: ["pokemon.reservation_refused"], answers: [] },
        { deliver: (event, data) => got.push([event, data]), serve: async () => ({}) });
    const other = { id: "other" }, holder = { id: "holder" };
    T.reserve(wild, "holder");
    check("Cobblemon: a Pokemon reserved for another player is not theirs to catch or hurt", hello.ok && M.reservedForOther(wild, other, "ball") === true);
    check("Cobblemon: its holder's are", M.reservedForOther(wild, holder, "ball") === false);
    wild.props.set("cobblemon:owner", "someone");
    check("Cobblemon: a reservation on an owned Pokemon is not enforced", M.reservedForOther(wild, other, "attack") === false);
    wild.props.delete("cobblemon:owner");
    check("Cobblemon: an unreserved one is anyone's", M.reservedForOther(fakeMon(PIKACHU), other, "ball") === false);
    await null; await null;
    const told = got.find(([e]) => e === "pokemon.reservation_refused")?.[1];
    check("Cobblemon: the refusal goes to the add-ons as pokemon.reservation_refused, with the Pokemon's name and who holds it",
        got.length === 1 && told.player === "other" && told.holder === "holder" && told.name === "Pikachu" && told.by === "ball" && told.entity === wild.id, JSON.stringify(got));
    const msg = T.refusedMessage("Pikachu", undefined), named = T.refusedMessage("Pikachu", "Ash");
    check("tim core: the player is told who it is reserved for, someone else when they are not online",
        msg.rawtext[0].translate === "tim_core.feedback.reserved" && msg.rawtext[0].with.rawtext[0].text === "Pikachu" && msg.rawtext[0].with.rawtext[1].translate === "tim_core.bits.someone_else"
        && named.rawtext[0].with.rawtext[1].text === "Ash");
    check("tim core: the bucket names", T.bucketKey("ultra-rare") === "tim_core.buckets.ultra_rare" && T.bucketKey(undefined) === "tim_core.buckets.unknown");
}

// --- the packs ---------------------------------------------------------------------------------------------------------------------
{
    const parts = json("tools/split/parts.json").parts.tim_core;
    const bp = json("development_behavior_packs/tim_core/manifest.json"), rp = json("development_resource_packs/tim_core/manifest.json");
    const cobblemon = json("development_resource_packs/cobblemon/manifest.json");
    check("tim core: its own packs, on parts.json's UUIDs and Cobblemon's version", bp.header.uuid === parts.uuids.behavior_header && rp.header.uuid === parts.uuids.resource_header
        && (EX || bp.header.version.join() === cobblemon.header.version.join()) && bp.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js"));
    const lang = read("development_resource_packs/tim_core/texts/en_US.lang");
    check("tim core: its text, the reservation message and the bucket names", lang.includes("tim_core.feedback.reserved=That %1$s is reserved for %2$s.")
        && lang.includes("tim_core.buckets.ultra_rare=Ultra Rare") && lang.includes("tim_core.bits.someone_else=someone else"));
    check("tim core: its licence notice", /MIT License/.test(read("development_behavior_packs/tim_core/TIM_CORE_LICENSE.txt")) && read("development_behavior_packs/tim_core/TIM_CORE_LICENSE.txt").includes("Timothy Metcalfe"));
    const library = read("development_behavior_packs/tim_core/scripts/cobblemon-api.js");
    check("tim core: its cobblemon-api library is the one in api/", library === read("api/cobblemon-api.js"));
    const main = read("development_behavior_packs/tim_core/scripts/main.js");
    check("tim core: main.js answers match, reserve and bucket, and listens for spawns and refusals",
        ["\"match\"", "\"reserve\"", "\"bucket\"", "\"pokemon.spawned\"", "\"pokemon.reservation_refused\""].every((s) => main.includes(s)));
    if (EX) {
        const scripts = "development_behavior_packs/cobblemon/scripts";
        check("EX holds all of it: its scripts, its text and its licence", existsSync(new URL(`${scripts}/addons/tim_core/main.js`, root)) && read(`${scripts}/ex.js`).includes("./addons/tim_core/main.js")
            && read("development_resource_packs/cobblemon/texts/en_US.lang").includes("tim_core.buckets.ultra_rare=Ultra Rare")
            && /MIT License/.test(read("development_behavior_packs/cobblemon/TIM_CORE_LICENSE.txt")));
    } else {
        const vanilla = read("development_behavior_packs/cobblemon/scripts/main.js");
        check("Cobblemon's packs hold none of Tim Core: no matcher, no text, no licence", !vanilla.includes("matcherMatches") && !vanilla.includes("tim_core.")
            && !existsSync(new URL("development_behavior_packs/cobblemon/TIM_CORE_LICENSE.txt", root)) && !read("development_resource_packs/cobblemon/texts/en_US.lang").includes("tim_core."));
        check("Cobblemon enforces the reservation tag on its own", vanilla.includes('const RESERVED_TAG = "cobblemon:reserved:"') && vanilla.includes('reservedForOther(target, player, "ball")'));
    }
}
