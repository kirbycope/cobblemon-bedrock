// CobbleHats & More by Lenar (https://modrinth.com/mod/cobblehats, MIT; see COBBLEHATS_LICENSE.txt), its data pack's functions
// and advancements: a bag gives one hat at random, a catch may bring a bag up, and each new hat counts towards three
// rewards. hats_data.js has the hats and the odds. Java shows a new hat as a title; the title is where Cobblemon's own HUD is
// drawn here, so it is a chat line.
import { ItemStack } from "@minecraft/server";
import { HATS, SHINY, SHINY_CHANCE, FISHING_CHANCE } from "./hats_data.js";
import { tr, keyed, join } from "./text.js";

export const POKEBAG = "cobblehats:mystery_pokebag", MASTERBAG = "cobblehats:mystery_masterbag";
const OWNED = "cobblehats:owned";
const NAMES = new Map([...HATS, ...SHINY]);
export const TOTAL = NAMES.size;
// advancement/hats: how many different hats, and the bag each gives (function/milestone)
export const MILESTONES = [[1, POKEBAG], [10, POKEBAG], [25, MASTERBAG]];

const hatName = (id) => keyed(`item.${id}.name`, NAMES.get(id));
const bagName = (id) => (id === MASTERBAG ? keyed("item.cobblehats:mystery_masterbag.name", "Mystery Masterbag") : keyed("item.cobblehats:mystery_pokebag.name", "Mystery Pokebag"));
function sound(player, id) { try { player.playSound(id); } catch (e) { } }

export function give(player, id) {
    const rest = player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(id, 1));
    if (rest) player.dimension.spawnItem(rest, player.location);
}
// loot_table/bag/roll: one of the hats, each as likely, or in 5 of 100 one of the shiny; a Masterbag's is always shiny
export function draw(shiny, random = Math.random) {
    const from = shiny || random() < SHINY_CHANCE ? SHINY : HATS;
    return from[Math.floor(random() * from.length)][0];
}
// function/bag/open: the bag is used up by its own use
export function opened(player, id, random) {
    if (!player?.isValid || (id !== POKEBAG && id !== MASTERBAG)) return;
    sound(player, "armor.equip_leather");
    give(player, draw(id === MASTERBAG, random));
}
// function/fishing/hooked
export function fished(player, random = Math.random) {
    if (!player?.isValid || random() >= FISHING_CHANCE) return;
    give(player, POKEBAG);
    sound(player, "random.pop");
    player.sendMessage(join("§b", tr("cobblehats.fishing.found", "You fished up: "), "§e", bagName(POKEBAG)));
}

// the hats a player has had, by id (advancement/hats, one a hat)
export function owned(player) { try { return JSON.parse(player.getDynamicProperty(OWNED) ?? "[]"); } catch (e) { return []; } }
export function found(player, id) {
    if (!NAMES.has(id) || !player?.isValid) return;
    const had = owned(player);
    if (had.includes(id)) return;
    had.push(id);
    player.setDynamicProperty(OWNED, JSON.stringify(had));
    player.sendMessage(join("§e§l", tr("cobblehats.collection.new", "NEW!"), "§r §6", hatName(id), `§r ${had.length}/${TOTAL}`));
    sound(player, "random.orb");
    for (const [count, bag] of MILESTONES) if (had.length === count) {
        give(player, bag);
        player.sendMessage(join("§6", tr("cobblehats.milestone.reward", "Reward unlocked: "), "§e", bagName(bag)));
    }
}
// the hats a player already carries when they join
export function lookOver(player) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    for (let i = 0; i < (inv?.size ?? 0); i++) found(player, inv.getItem(i)?.typeId);
}
