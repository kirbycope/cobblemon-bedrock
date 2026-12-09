// Cobblemon Pokemon Badges, an add-on in its own packs (development_*_packs/cobblemonpokemonbadges): the eight Kanto
// badges as items with the mod's icons and names, no scripts, and the credits; Cobblemon's own packs hold none of it
import { check } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const has = (path) => existsSync(new URL(path, root));
const BADGES = ["boulder_badge", "cascade_badge", "thunder_badge", "rainbow_badge", "marsh_badge", "soul_badge", "volcano_badge", "rising_badge"];
const BP = "development_behavior_packs/cobblemonpokemonbadges", RP = "development_resource_packs/cobblemonpokemonbadges";

{
    const textures = json(`${RP}/textures/item_texture.json`).texture_data;
    const items = BADGES.map((b) => json(`${BP}/items/${b}.json`)["minecraft:item"]);
    check("badges: the eight Kanto badges, one to a stack, each with the mod's name", items.every((item, n) => item.description.identifier === `cobblemonpokemonbadges:${BADGES[n]}`
        && item.components["minecraft:max_stack_size"] === 1 && item.components["minecraft:icon"] === `cpb_${BADGES[n]}`)
        && items[0].components["minecraft:display_name"].value === "Boulder Badge" && items[7].components["minecraft:display_name"].value === "Rising Badge",
        items.map((i) => i.components["minecraft:display_name"].value).join(", "));
    check("badges: each icon is the mod's, named in the pack's item textures", BADGES.every((b) => textures[`cpb_${b}`]?.textures[0] === `textures/items/badges/${b}` && has(`${RP}/textures/items/badges/${b}.png`)));
    const parts = json("tools/split/parts.json").parts.cobblemonpokemonbadges;
    const bp = json(`${BP}/manifest.json`), rp = json(`${RP}/manifest.json`), cobblemon = json("development_resource_packs/cobblemon/manifest.json");
    check("badges: its own packs, on parts.json's UUIDs and Cobblemon's version", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && rp.header.uuid === parts.uuids.resource_header
        && (EX || bp.header.version.join() === cobblemon.header.version.join()));
    check("badges: its one script registers the badges' icons and nothing else",
        bp.modules.some((m) => m.type === "script" && m.uuid === parts.uuids.behavior_script && m.entry === "scripts/main.js")
        && BADGES.every((b) => read(`${BP}/scripts/content.js`).includes(`"cobblemonpokemonbadges:${b}":"items/badges/${b}"`))
        && read(`${BP}/scripts/main.js`).includes('api.request("content.register", CONTENT)'));
    check("badges: the credits to the mod's author and the designs' artist", /Jamesssssssssssssss/.test(read(`${BP}/BADGES_CREDITS.txt`)) && /SireSolo/.test(read(`${BP}/BADGES_CREDITS.txt`)));
    if (EX) {
        check("badges: EX holds the items, icons and credits, and imports its script",
            has("development_behavior_packs/cobblemon/items/boulder_badge.json") && has("development_resource_packs/cobblemon/textures/items/badges/boulder_badge.png")
            && json("development_resource_packs/cobblemon/textures/item_texture.json").texture_data.cpb_boulder_badge !== undefined
            && has("development_behavior_packs/cobblemon/BADGES_CREDITS.txt") && read("development_behavior_packs/cobblemon/scripts/ex.js").includes("./addons/cobblemonpokemonbadges/main.js"));
    } else {
        check("badges: Cobblemon's packs hold none of it", !has("development_behavior_packs/cobblemon/items/boulder_badge.json") && !has("development_behavior_packs/cobblemon/BADGES_CREDITS.txt")
            && !has("development_resource_packs/cobblemon/textures/items/badges"));
    }
}
