// scripts/size_variations.js (Cobblemon Size Variations): the two sizers, the chance, the custom sizes, the categories, the
// shoulder and ride limits, the essences, /pokesizer, the settings, main.js's hooks and what port.py writes for it
import { M, D, check, mod, mon, flush } from "../harness.mjs";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const V = await mod("size_variations.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const S = (over = {}) => ({ ...V.SETTINGS, ...over });
const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };
const near = (a, b) => Math.abs(a - b) < 1e-4;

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

// --- the essences ----------------------------------------------------------------------------------------------------
const E = (n) => `cobblemonsizevariation:${n}_essence`;
check("Tiny, Normal and Huge set the sizer's minimum, 1 and the maximum", near(V.essenceUse(E("tiny"), 1, "Eevee").size, 0.2) && V.essenceUse(E("normal"), 1.7, "Eevee").size === 1
    && near(V.essenceUse(E("huge"), 1, "Eevee").size, 2.0) && V.essenceUse(E("huge"), 1, "Eevee").message === "Eevee is now size 2.00");
check("Shrink and Growth move it a tenth", near(V.essenceUse(E("growth"), 1, "Eevee").size, 1.1) && near(V.essenceUse(E("shrink"), 0.25, "Eevee").size, 0.15));
check("and are kept, with a message, at the end they push toward", V.essenceUse(E("growth"), 2.0, "Eevee").size === undefined
    && V.essenceUse(E("growth"), 2.0, "Eevee").message === "Eevee is at maximum size!" && V.essenceUse(E("shrink"), 0.2, "Eevee").message === "Eevee is at minimum size!");
check("anything else is not an essence", V.essenceUse("cobblemon:rare_candy", 1, "Eevee") === undefined);
{
    const f = mon("Eevee", { level: 10 }), e = f.entity, said = [];
    e.setDynamicProperty("cobblemon:owner", "sv-owner");
    const player = { id: "sv-owner", isValid: true, getGameMode: () => "Creative", onScreenDisplay: { setActionBar: (t) => said.push(t) } };
    M.useEssence(player, e, E("huge"));
    check("an essence used on your own Pokemon keeps its size as its scaleModifier", near(e.getDynamicProperty("cobblemon:scale"), 2.0) && said[0] === "Eevee is now size 2.00", said.join());
    M.useEssence(player, e, E("growth"));
    check("and the next Growth Essence is refused", near(e.getDynamicProperty("cobblemon:scale"), 2.0) && said[1] === "Eevee is at maximum size!");
}

// --- the spawn hooks -------------------------------------------------------------------------------------------------
{
    const real = Math.random;
    const wild = mon("Pidgey", { level: 5 }).entity; wild.getTags = () => [];
    Math.random = () => 0.1;
    M.resizeVariation(wild);
    const got = wild.getDynamicProperty("cobblemon:scale");
    Math.random = () => 0.9;
    const other = mon("Pidgey", { level: 5 }).entity; other.setDynamicProperty("cobblemon:scale", 1.01);
    M.resizeVariation(other);
    Math.random = real;
    check("a resize keeps the sizer's size as the Pokemon's scaleModifier", near(got, 0.1 * 1.8 + 0.2), String(got));
    check("and leaves one the chance passes by as it was", other.getDynamicProperty("cobblemon:scale") === 1.01);
    check("a wild Pokemon a spawner puts in the world is one the mod's spawn hook hears of", M.spawnerSpawn(wild));
    const commanded = mon("Pidgey").entity; commanded.getTags = () => ["cobblemon:commanded"];
    const trainer = mon("Pidgey").entity; trainer.getTags = () => ["trainer_pokemon"];
    const revived = mon("Pidgey").entity; revived.getTags = () => ["cobblemon:revived"];
    const owned = mon("Pidgey").entity; owned.getTags = () => []; owned.setDynamicProperty("cobblemon:owner", "someone");
    check("not a command's, a trainer's, a raid boss, a revived fossil or anyone's own", [commanded, trainer, revived, owned].every((e) => !M.spawnerSpawn(e)));
}

// --- /pokesizer ------------------------------------------------------------------------------------------------------
{
    const player = { id: "sv-cmd", name: "Ash", typeId: "minecraft:player", isValid: true, sendMessage() { } };
    const origin = { sourceEntity: player };
    const bulba = Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name === "Bulbasaur"), pidgey = Object.keys(D.POKEMON).find((id) => D.POKEMON[id].name === "Pidgey");
    M.partyOf(player.id).push({ pid: "sv-a", rec: { t: bulba, v: 0, lv: 5, k: {} }, out: null }, { pid: "sv-b", rec: { t: pidgey, v: 0, lv: 5, k: {} }, out: null });
    const r = M.pokesizer(origin, "self", "Slot1", "1.5"); flush();
    check("/pokesizer self Slot1 1.5 sets that member's size", r.message === "The size of your pokemon in Slot 1 was changed!" && near(M.scaleOf(M.summaryParty(player)[0]), 1.5), r.message);
    check("check tells it", M.pokesizer(origin, "self", "Slot1", "check").message === "The size of your pokemon in Slot 1 is 1.50");
    const byName = M.pokesizer(origin, "self", "pidgey", "0.5"); flush();
    check("a member named by species", byName.message === "The size of your Pidgey was changed!" && near(M.scaleOf(M.summaryParty(player)[1]), 0.5), byName.message);
    check("an empty slot or a species not in the party fails", M.pokesizer(origin, "self", "Slot6").message === "You don't have a pokemon in Slot 6"
        && M.pokesizer(origin, "self", "Mew").message === "You don't have a Mew");
    check("a size outside the sizer's range fails", M.pokesizer(origin, "self", "Slot1", "5").message.includes("between 0.2 and 2"));
    const all = M.pokesizer(origin, "self"); flush();
    const sizes = M.summaryParty(player).map((m) => M.scaleOf(m));
    check("with no member the whole team is randomized within the range", all.message === "The size of your team has been randomized" && sizes.every((x) => x >= 0.2 && x <= 2.0), sizes.join());
    check("another player by name, who must be online", M.pokesizer(origin, "Nobody").message === "No player named Nobody");
}

// --- the settings ----------------------------------------------------------------------------------------------------
{
    let saved = {};
    const save = (c) => { saved = { ...c }; };
    check("the sizer is a word setting", V.configure("sizingAlgorithm gen9", {}, save).includes("now gen9") && saved.sizingAlgorithm === "gen9" && V.sizerName() === "gen9");
    check("reset puts it back", V.configure("reset", { ...saved }, save).includes("back to its default") && V.sizerName() === "basic");
    check("and a number setting takes a number", V.configure("sizeModificationChance x", {}, save).includes("takes a number"));
}

// --- main.js, riding.js, block_logic.js and the pack -------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobblemon/scripts/main.js");
    const spawnAt = main.indexOf("world.afterEvents.entitySpawn.subscribe(({ entity }) => {\n    if (!POKEMON[entity?.typeId]) return;"), spawn = main.slice(spawnAt, main.indexOf("\n});", spawnAt));
    check("a spawn is resized before its size marks are given", /spawnerSpawn\(entity\)\) resizeVariation\(entity\); \}, 4\)/.test(spawn) && /spawnMarks\(entity\); \}, 6\)/.test(spawn));
    check("a Poke Snack's draw, a starter and a revived fossil roll too", main.includes("resizeVariation(pokemon);   // Size Variations' onSnackSpawn")
        && main.includes("resizeVariation(entity);   // Size Variations' onStarterChosen") && main.includes("resizeVariation(pokemon);   // Size Variations' onFossilRevived")
        && read("development_behavior_packs/cobblemon/scripts/block_logic.js").includes("D.resizeVariation?.(e);"));
    check("the shoulder and the ride ask the mod's limits", main.includes("sizeVar.shoulderRefusal(scaleOf(target))") && main.includes("riding.sizeRefused(player, target)")
        && main.includes("rideRefusal = (t) => sizeVar.rideRefusal(scaleOf(t));") && main.includes("sizeRefusal: rideRefusal")
        && read("development_behavior_packs/cobblemon/scripts/riding.js").includes("!refusal(player, target) && !sizeRefused(player, target)"));
    check("the settings answer /scriptevent cobblemon:size_variations_config and the command is pokesizer", main.includes('"cobblemon:size_variations_config"')
        && main.includes('add("pokesizer"') && main.includes('{ type: P.Float, name: "size" }') && main.includes('add("pokesizercheck"') && main.includes("sizeVar.loadSettings()"));
    const entities = "development_behavior_packs/cobblemon/entities/";
    const species = readdirSync(new URL(entities, root)).filter((f) => /^\d{4}_.*\.behavior\.json$/.test(f));
    const narrow = species.filter((f) => { const r = JSON.parse(read(entities + f))["minecraft:entity"].description.properties?.["cobblemon:intrinsic"]?.range; return !r || r[0] > 0.05 || r[1] < 10; });
    check("every species' drawn size reaches 0.05 to 10, which main.js keeps to", species.length > 900 && narrow.length === 0 && main.includes("INTRINSIC_MIN = 0.05, INTRINSIC_MAX = 10"), narrow.slice(0, 5).join());
    const rp = "development_resource_packs/cobblemon/";
    const icons = JSON.parse(read(rp + "textures/item_texture.json")).texture_data, lang = read(rp + "texts/en_US.lang");
    const items = V.ESSENCES.map((id) => id.split(":")[1]).filter((n) => existsSync(new URL(`development_behavior_packs/cobblemon/items/size_variations/${n}.json`, root))
        && icons[`cobblemonsizevariation_${n}`] && existsSync(new URL(`${rp}textures/items/cobblemonsizevariation_${n}.png`, root)) && lang.includes(`item.cobblemonsizevariation:${n}.name=`));
    check("the five essences with their icons and names", items.length === 5, items.join());
    check("the size-change sound", !!JSON.parse(read(rp + "sounds/sound_definitions.json")).sound_definitions["cobblemonsizevariation.size_changed"]
        && existsSync(new URL(`${rp}sounds/size_variations/change_size.ogg`, root)));
    check("the mod's licence notice ships with the pack", read("development_behavior_packs/cobblemon/SIZE_VARIATIONS_LICENSE.txt").includes("Cudzer")
        && read("development_behavior_packs/cobblemon/SIZE_VARIATIONS_LICENSE.txt").includes("MIT License"));
}
