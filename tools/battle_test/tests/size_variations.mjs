// Size Variations, an add-on in its own packs (development_*_packs/cobblemonsizevariation): the two sizers, the chance, the
// custom sizes, the categories, the shoulder and ride limits (Cobblemon's rule.size_limits) and labels (rule.size_labels),
// the essences (rule.item_use), the resizes from Cobblemon's events through pokemon.edit's size (and the Mini and Jumbo
// Marks following it), /pokesizer, the settings, main.js and the packs
import { M, D, check, mod, mon, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const api = EX ? null : await startAddon("cobblemonsizevariation");   // in EX, Cobblemon's main.js starts it
const V = await own("cobblemonsizevariation", "size_variations.js");
const XM = await own("cobblemonsizevariation", "main.js");
const sv = api ?? XM.api;
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...V.SETTINGS, ...over });
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };
const near = (a, b) => Math.abs(a - b) < 1e-4;
const tick = async () => { for (let n = 0; n < 10; n++) await new Promise((r) => setImmediate(r)); };
const getEntity = world.getEntity, getPlayers = world.getPlayers;
let entities = [], players = [];
world.getEntity = (id) => entities.find((e) => e.id === id);
world.getPlayers = (q) => players.filter((p) => !q?.name || p.name === q.name);

// --- the sizers ------------------------------------------------------------------------------------------------------
check("basic: one roll across 0.2 to 2.0", near(V.basicSize(0.2, 2.0, false, () => 0), 0.2) && near(V.basicSize(0.2, 2.0, false, () => 0.5), 1.1)
    && near(V.basicSize(0.2, 2.0, false, () => 0.99999), 2.0));
check("basic with the bias: three rolls of a third of ((max - min) + min), so 0 to 2.0 about 1.0, as the mod sums it",
    near(V.basicSize(0.2, 2.0, true, () => 0.5), 1.0) && near(V.basicSize(0.2, 2.0, true, () => 0), 0) && near(V.basicSize(0.2, 2.0, true, () => 0.99999), 2.0));
check("gen9: a whole 0 to 254 put on the range, so never quite 2.0", near(V.gen9Size(0.2, 2.0, false, () => 0), 0.2)
    && near(V.gen9Size(0.2, 2.0, false, () => 0.99999), 0.2 + (254 / 255) * 1.8) && near(V.gen9Size(0.2, 2.0, false, () => 0.5), 0.2 + (127 / 255) * 1.8));
check("gen9 with the bias averages three", near(V.gen9Size(0.2, 2.0, true, seq(0, 0.99999, 0.5)), (0.2 + 0.2 + (254 / 255) * 1.8 + 0.2 + (127 / 255) * 1.8) / 3));
check("the sizer is basic unless it is set to gen9", V.sizerName(S()) === "basic" && V.sizerName(S({ sizingAlgorithm: "GEN9" })) === "gen9" && V.sizerName(S({ sizingAlgorithm: "nope" })) === "basic");
check("a Pokemon is resized half the time (sizeModificationChance)", V.rollSize("pidgey", S(), seq(0.6)) === undefined && near(V.rollSize("pidgey", S(), seq(0.4, 0.5)), 1.1));
check("a species with a custom size file spawns in its range, whatever the sizer's (the mod ships Bulbasaur at 0.2 to 2.0)",
    near(V.rollSize("bulbasaur", S({ minSizeModifier: 0.5, maxSizeModifier: 1.5 }), seq(0, 0)), 0.2) && near(V.rollSize("pidgey", S({ minSizeModifier: 0.5, maxSizeModifier: 1.5 }), seq(0, 0)), 0.5));

// --- the categories ------------------------------------------------------------------------------------------------
const name = (size, s) => V.category(size, s)?.[0];
check("basic's categories, Tiny to Huge, the ends past the range", name(0.3) === "Tiny" && name(1.0) === "Average" && name(1.7) === "Large" && name(2.5) === "Huge" && name(0.1) === "Tiny");
check("a size in a gap between two (0.505) has none, so nothing is shown", V.category(0.505) === undefined && V.categoryText(0.505) === "");
const g9 = S({ sizingAlgorithm: "gen9" });
check("gen9's on its 0 to 255 value", name(0.2, g9) === "XXXS" && name(1.1, g9) === "M" && name(2.0, g9) === "XXXL" && name(0.3, g9) === "XXS");
check("each category colour has a text colour of its own", V.colourCode("#f21800") === "§c" && V.colourCode("#f07426") === "§6" && V.colourCode("#1b88cc") === "§9" && V.colourCode("#1bcc9a") === "§3" && V.categoryText(2.0) === "§cHuge§r");

// --- shoulder and ride -----------------------------------------------------------------------------------------------
check("bigger than 1.5 will not sit on a shoulder", V.shoulderRefusal(1.6)?.includes("too chonky") && V.shoulderRefusal(1.5) === null);
check("bigger than 1.8 or smaller than 0.3 cannot be ridden", V.rideRefusal(1.9)?.includes("too big") && V.rideRefusal(0.25)?.includes("too small") && V.rideRefusal(1) === null);
await sv.request("rule.size_limits", V.sizeLimits()); await sv.request("rule.size_labels", V.sizeLabels());
{
    const sized = (size) => { const e = mon("Pidgey").entity; e.setDynamicProperty("cobblemon:scale", size); return e; };
    check("Cobblemon refuses the shoulder and the ride by the limits the add-on registered (rule.size_limits)", M.sizeRefusal(sized(1.6), "shoulder") === V.shoulderRefusal(1.6)
        && M.sizeRefusal(sized(1.5), "shoulder") === null && M.sizeRefusal(sized(1.9), "ride") === V.rideRefusal(1.9) && M.sizeRefusal(sized(0.25), "ride") === V.rideRefusal(0.25)
        && M.sizeRefusal(sized(1), "ride") === null);
    const sizes = Array.from({ length: 400 }, (_, i) => 0.05 + i * 0.006);
    const differ = (s) => sizes.filter((x) => M.sizeLabel(x) !== V.categoryText(x, s));
    const basic = differ(V.SETTINGS);
    V.configure("sizingAlgorithm gen9", {}, () => { }); await sv.request("rule.size_labels", V.sizeLabels());
    const gen9 = differ(V.SETTINGS);
    V.configure("reset", {}, () => { }); await sv.request("rule.size_labels", V.sizeLabels());
    check("and its Summary label is the add-on's category for every size, basic or gen9 (rule.size_labels)", basic.length === 0 && gen9.length === 0, `${basic.slice(0, 3)} / ${gen9.slice(0, 3)}`);
    check("a size in a gap between two categories is labelled with nothing", M.sizeLabel(0.505) === "");
}

// --- the essences ----------------------------------------------------------------------------------------------------
const E = (n) => `cobblemonsizevariation:${n}_essence`;
check("Tiny, Normal and Huge set the sizer's minimum, 1 and the maximum", near(V.essenceUse(E("tiny"), 1, "Eevee").size, 0.2) && V.essenceUse(E("normal"), 1.7, "Eevee").size === 1
    && near(V.essenceUse(E("huge"), 1, "Eevee").size, 2.0) && V.essenceUse(E("huge"), 1, "Eevee").message === "Eevee is now size 2.00");
check("Shrink and Growth move it a tenth", near(V.essenceUse(E("growth"), 1, "Eevee").size, 1.1) && near(V.essenceUse(E("shrink"), 0.25, "Eevee").size, 0.15));
check("and are kept, with a message, at the end they push toward", V.essenceUse(E("growth"), 2.0, "Eevee").size === undefined
    && V.essenceUse(E("growth"), 2.0, "Eevee").message === "Eevee is at maximum size!" && V.essenceUse(E("shrink"), 0.2, "Eevee").message === "Eevee is at minimum size!");
check("anything else is not an essence", V.essenceUse("cobblemon:rare_candy", 1, "Eevee") === undefined);
{
    const f = mon("Eevee", { level: 10 }), e = f.entity;
    e.setDynamicProperty("cobblemon:owner", "sv-owner");
    entities = [e];
    const use = sv.answers.get("item.use");
    const huge = await use({ player: "sv-owner", entity: e.id, item: E("huge"), sneaking: false });
    check("an essence used on your own Pokemon (item.use) sets its size through pokemon.edit, and is spent", near(e.getDynamicProperty("cobblemon:scale"), 2.0)
        && huge.message === "Eevee is now size 2.00" && huge.consume === true, JSON.stringify(huge));
    const again = await use({ player: "sv-owner", entity: e.id, item: E("growth"), sneaking: false });
    check("and the next Growth Essence is refused, and kept", near(e.getDynamicProperty("cobblemon:scale"), 2.0) && again.message === "Eevee is at maximum size!" && !again.consume);
    check("on anyone else's Pokemon it does nothing", (await use({ player: "someone-else", entity: e.id, item: E("tiny"), sneaking: false })) === null && near(e.getDynamicProperty("cobblemon:scale"), 2.0));
    check("Cobblemon hands the essences to the add-on, but not when sneaking (the wheel)", M.itemUseAddon(E("tiny"), false) === "cobblemonsizevariation" && !M.itemUseAddon(E("tiny"), true));
}

// --- the resizes ---------------------------------------------------------------------------------------------------------
{
    const real = Math.random;
    const wild = mon("Pidgey", { level: 5 }).entity, other = mon("Pidgey", { level: 5 }).entity, commanded = mon("Pidgey").entity;
    other.setDynamicProperty("cobblemon:scale", 1.01); commanded.setDynamicProperty("cobblemon:scale", 1.01);
    entities = [wild, other, commanded];
    Math.random = () => 0.1;
    await XM.spawned({ entity: wild.id, species: wild.typeId, cause: "natural" });
    await XM.spawned({ entity: commanded.id, species: commanded.typeId, cause: "command" });
    Math.random = () => 0.9;
    await XM.spawned({ entity: other.id, species: other.typeId, cause: "fished" });
    Math.random = real;
    check("a spawn is resized half the time to the sizer's size, kept as the Pokemon's scaleModifier", near(wild.getDynamicProperty("cobblemon:scale"), 0.1 * 1.8 + 0.2), String(wild.getDynamicProperty("cobblemon:scale")));
    check("one the chance passes by is left as it was, and a command's is never resized", other.getDynamicProperty("cobblemon:scale") === 1.01 && commanded.getDynamicProperty("cobblemon:scale") === 1.01);
    check("pokemon.get tells the size", near((await sv.request("pokemon.get", { entity: wild.id })).size, 0.1 * 1.8 + 0.2));
    const snack = mon("Pidgey").entity; entities = [snack];
    Math.random = seq(0.1, 0.5, 0.9);   // the first roll resizes it, the second passes it by
    await XM.spawned({ entity: snack.id, species: snack.typeId, cause: "snack" });
    Math.random = real;
    check("a Poke Snack's spawn rolls twice, the second only when its chance comes up", near(snack.getDynamicProperty("cobblemon:scale"), 0.5 * 1.8 + 0.2));
    const starter = mon("Charmander").entity; starter.setDynamicProperty("cobblemon:owner", "sv-owner"); entities = [starter];
    Math.random = () => 0.2;
    await XM.starterChosen({ entity: starter.id, species: starter.typeId });
    Math.random = real;
    check("a starter is resized as it is chosen", near(starter.getDynamicProperty("cobblemon:scale"), 0.2 * 1.8 + 0.2));
    check("bad sizes are refused", await sv.request("pokemon.edit", { entity: starter.id, set: { size: 40 } }).then(() => false, (e) => e.code === "bad_args"));

    // the Mini and Jumbo Marks follow a resize of a wild Pokemon whose spawn marks are worked out
    const marked = mon("Pidgey").entity; marked.isProxy = false; entities = [marked];
    marked.setDynamicProperty("cobblemon:scale", 1); marked.setDynamicProperty("cobblemon:potential_marks", "[]");
    await sv.request("pokemon.edit", { entity: marked.id, set: { size: 0.3 } });
    const mini = M.marksOf(marked);
    await sv.request("pokemon.edit", { entity: marked.id, set: { size: 1.9 } });
    const jumbo = M.marksOf(marked);
    check("a wild Pokemon resized after it spawned takes the Mini or the Jumbo Mark its size gives", mini.includes("cobblemon:mark_mini") && !jumbo.includes("cobblemon:mark_mini")
        && jumbo.includes("cobblemon:mark_jumbo"), `${mini} / ${jumbo}`);
    const mine = mon("Pidgey").entity; mine.isProxy = false; mine.setDynamicProperty("cobblemon:owner", "sv-owner"); entities = [mine];
    await sv.request("pokemon.edit", { entity: mine.id, set: { size: 0.3 } });
    check("an owned one's marks are left alone", !M.marksOf(mine).includes("cobblemon:mark_mini"));
    check("Cobblemon sends the events the add-on resizes on", ["pokemon.spawned", "pokemon.starter_chosen", "pokemon.hatched"].every((ev) => sv.handlers.has(ev))
        && read("development_behavior_packs/cobblemon/scripts/main.js").includes('apiEmit("pokemon.starter_chosen"')
        && read("development_behavior_packs/cobblemon/scripts/block_logic.js").includes("D.fossilReleased?.(e);"));
}

// --- /pokesizer ------------------------------------------------------------------------------------------------------
{
    const player = { id: "sv-cmd", name: "Ash", typeId: "minecraft:player", isValid: true, sendMessage() { } };
    players = [player];
    const bulba = Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name === "Bulbasaur"), pidgey = Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name === "Pidgey");
    M.partyOf(player.id).push({ pid: "sv-a", rec: { t: bulba, v: 0, lv: 5, k: {} }, out: null }, { pid: "sv-b", rec: { t: pidgey, v: 0, lv: 5, k: {} }, out: null });
    const size = (i) => M.scaleOf(M.summaryParty(player)[i]);
    const r = await XM.pokesizer(player, "self", "Slot1", "1.5");
    check("/pokesizer self Slot1 1.5 sets that member's size", r === "The size of your pokemon in Slot 1 was changed!" && near(size(0), 1.5), r);
    check("pokesizercheck tells it", (await XM.pokesizer(player, "self", "Slot1", "check")) === "The size of your pokemon in Slot 1 is 1.50");
    const byName = await XM.pokesizer(player, "self", "pidgey", "0.5");
    check("a member named by species", byName === "The size of your Pidgey was changed!" && near(size(1), 0.5), byName);
    check("an empty slot or a species not in the party fails", (await XM.pokesizer(player, "self", "Slot6")) === "§cYou don't have a pokemon in Slot 6"
        && (await XM.pokesizer(player, "self", "Mew")) === "§cYou don't have a Mew");
    check("a size outside the sizer's range fails", (await XM.pokesizer(player, "self", "Slot1", "5")).includes("between 0.2 and 2"));
    const all = await XM.pokesizer(player, "self");
    const sizes = [0, 1].map(size);
    check("with no member the whole team is randomized within the range", all === "The size of your team has been randomized" && sizes.every((x) => x >= 0.2 && x <= 2.0), sizes.join());
    check("another player by name, who must be online", (await XM.pokesizer(player, "Nobody")) === "§cNo player named Nobody");
}

// --- the settings ----------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("the sizer is a word setting", V.configure("sizingAlgorithm gen9", {}, save).includes("now gen9") && saved.sizingAlgorithm === "gen9" && V.sizerName() === "gen9");
    check("reset puts it back", V.configure("reset", { ...saved }, save).includes("back to its default") && V.sizerName() === "basic");
    check("and a number setting takes a number", V.configure("sizeModificationChance x", {}, save).includes("takes a number"));
}

// --- the core, main.js and the packs ------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js"), src = read("src/scripts/main.js");
    check("the core holds none of Size Variations but the rules and pokemon.edit's size", !/sizeVar|size_variations|pokesizer|resizeVariation/.test(src) && !/sizeVar|pokesizer/.test(main)
        && main.includes('const rideRefusal = (t) => sizeRefusal(t, "ride");') && main.includes('sizeRefusal(target, "shoulder")') && main.includes("sizeRefusal: rideRefusal")
        && read("development_behavior_packs/cobblemon/scripts/riding.js").includes("!refusal(player, target) && !sizeRefused(player, target)"));
    const entitiesDir = "development_behavior_packs/cobblemon/entities/";
    const species = readdirSync(new URL(entitiesDir, root)).filter((f) => /^\d{4}_.*\.behavior\.json$/.test(f));
    const narrow = species.filter((f) => { const r = JSON.parse(read(entitiesDir + f))["minecraft:entity"].description.properties?.["cobblemon:intrinsic"]?.range; return !r || r[0] > 0.05 || r[1] < 10; });
    check("every species' drawn size reaches 0.05 to 10, which main.js keeps to", species.length > 900 && narrow.length === 0 && main.includes("INTRINSIC_MIN = 0.05, INTRINSIC_MAX = 10"), narrow.slice(0, 5).join());
    const xmain = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/cobblemonsizevariation/main.js" : "development_behavior_packs/cobblemonsizevariation/scripts/main.js");
    check("the settings answer /scriptevent <namespace>:size_variations_config, and the commands are pokesizer and pokesizercheck",
        xmain.includes("${ns}:size_variations_config") && xmain.includes("${ns}:pokesizer`") && xmain.includes("${ns}:pokesizercheck`") && xmain.includes("SV.loadSettings()"));
    if (!EX) {
        const parts = JSON.parse(read("tools/split/parts.json")).parts.cobblemonsizevariation, bp = JSON.parse(read("development_behavior_packs/cobblemonsizevariation/manifest.json"));
        check("its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        const rp = "development_resource_packs/cobblemonsizevariation/";
        const icons = JSON.parse(read(rp + "textures/item_texture.json")).texture_data, lang = read(rp + "texts/en_US.lang");
        const items = V.ESSENCES.map((id) => id.split(":")[1]).filter((n) => existsSync(new URL(`development_behavior_packs/cobblemonsizevariation/items/${n}.json`, root))
            && icons[`cobblemonsizevariation_${n}`] && existsSync(new URL(`${rp}textures/items/cobblemonsizevariation_${n}.png`, root)) && lang.includes(`item.cobblemonsizevariation:${n}.name=`));
        check("the five essences with their icons and names", items.length === 5, items.join());
        check("the size-change sound", !!JSON.parse(read(rp + "sounds/sound_definitions.json")).sound_definitions["cobblemonsizevariation.size_changed"]
            && existsSync(new URL(`${rp}sounds/size_variations/change_size.ogg`, root)));
        check("the mod's licence notice ships with the pack", read("development_behavior_packs/cobblemonsizevariation/SIZE_VARIATIONS_LICENSE.txt").includes("Cudzer")
            && read("development_behavior_packs/cobblemonsizevariation/SIZE_VARIATIONS_LICENSE.txt").includes("MIT License"));
    }
}
world.getEntity = getEntity; world.getPlayers = getPlayers;
