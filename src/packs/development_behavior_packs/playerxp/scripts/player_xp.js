// PlayerXP: a modified version of Cobblemon: PlayerXP by chadlymasterson, MIT (https://github.com/chudders1231/PlayerXP;
// licence in PLAYER_XP_LICENSE.txt). The player earns vanilla experience alongside their Pokemon.
//
// - A catch (POKEMON_CAPTURED) pays baseXP (5) points per level of the Pokemon caught.
// - A battle won (BATTLE_VICTORY) pays each winning player for the levels of every Pokemon on the losing side added
//   together: a wild battle always, a battle against a trainer or a player while xpFromPlayerBattles is on (it is). A
//   wild Pokemon caught in battle is a victory too, as Cobblemon posts it, so it pays both.
// - A Lucky Egg anywhere in the inventory multiplies the points by 1.5 (luckyEggXpMultiplier).
// - An Exp. Share used on another player binds them to it (expShareSize, one), or unbinds them if already bound. With an
//   Exp. Share in the inventory, the points are split evenly between the player and the players bound to any Exp. Share
//   they carry who are within 35 blocks.
// - shouldGiveLevels (off) pays baseLevels levels per Pokemon level instead, worked out as the points between the player's
//   level and that many above, by Java's level curve, which Bedrock shares.
//
// The mod drops one experience orb of the amount at the player's feet; a Bedrock orb's value cannot be set, so the points
// go straight to the player with the orb's pickup sound. Bound players live in the Exp. Share's lore (the item stacks
// to 64, and only an item that does not stack can hold dynamic properties), which is the mod's tooltip as well, and they
// are found by name, which Bedrock players are known by.
//
// The settings are the mod's config, kept as a world property of the changes: "/scriptevent <namespace>:player_xp_config"
// (playerxp beside Cobblemon, cobblemon inside Cobblemon EX) lists what was changed, "<setting>" shows one,
// "<setting> <value>" sets it, "reset [setting]" puts one or all back.
import { world, system } from "@minecraft/server";
import { makeSettings } from "./settings.js";

const config = makeSettings("PlayerXP", "cobblemon:player_xp_config", {
    shouldGiveLevels: false,
    baseXP: 5.0,
    baseLevels: 1,
    xpFromPlayerBattles: true,
    luckyEggXpBoost: true,
    luckyEggXpMultiplier: 1.5,
    shouldExpShare: true,
    expShareSize: 1,
    expShareRadius: 35.0,
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

const EXP_SHARE = "cobblemon:exp_share", LUCKY_EGG = "cobblemon:lucky_egg";
const BOUND_HEADER = "Bound players";

// getExperienceForLevel: the points from level 0 to that level, Java's curve with its int casts
export function experienceForLevel(level) {
    if (level <= 16) return level * level + 6 * level;
    if (level <= 31) return Math.trunc(2.5 * level * level - 40.5 * level + 360);
    return Math.trunc(4.5 * level * level - 162.5 * level + 2220);
}
// handleXP's amount before any split: points per Pokemon level (at least 1), or the points for so many levels; then the
// Lucky Egg (Java's int *= float: the product in float, cut to an int)
export function rewardPoints(pokemonLevel, playerLevel, hasEgg, s = SETTINGS) {
    let xp;
    if (!s.shouldGiveLevels) xp = s.baseXP * pokemonLevel < 1 ? 1 : Math.floor(Math.fround(Math.fround(s.baseXP) * pokemonLevel));
    else { const target = playerLevel + s.baseLevels * pokemonLevel; xp = experienceForLevel(target) - experienceForLevel(playerLevel); }
    if (s.luckyEggXpBoost && hasEgg) xp = Math.trunc(Math.fround(xp * Math.fround(s.luckyEggXpMultiplier)));
    return xp;
}
// BATTLE_VICTORY's levels: the losing side's Pokemon, added up
export function victoryLevels(levels) { return levels.reduce((a, b) => a + b, 0); }
// whether the winner is paid: a wild battle always, a trainer's or a player's only with xpFromPlayerBattles
export function paysVictory(trainerOrPlayer, s = SETTINGS) { return !trainerOrPlayer || !!s.xpFromPlayerBattles; }

// --- the Exp. Share's bound players, kept in its lore --------------------------------------------------------------------
const plain = (t) => String(t).replace(/§./g, "");
export function boundNames(lore) {
    const lines = (lore ?? []).map(plain), at = lines.findIndex((l) => l.startsWith(BOUND_HEADER));
    if (at < 0) return [];
    const out = [];
    for (const l of lines.slice(at + 1)) { if (!l.trim()) break; out.push(l.trim()); }
    return out;
}
// the tooltip, as onItemTooltipCallback writes it for a bound share; an unbound share carries none, so it stacks again
export function boundLore(names, s = SETTINGS) {
    if (!names.length) return [];
    return [`§6${BOUND_HEADER} (${names.length} / ${s.expShareSize}): `, ...names.map((n) => `§r${n}`), "", `§7Shares Exp with bound players within ${Number(s.expShareRadius).toFixed(1)} blocks`];
}
// addPlayer: a bound player is unbound; a new one is added while there is room
export function toggleBound(names, name, s = SETTINGS) {
    if (names.includes(name)) return names.filter((n) => n !== name);
    if (names.length >= s.expShareSize) return names;
    return [...names, name];
}

function inventoryItems(player) {
    const out = [];
    try {
        const inv = player.getComponent("minecraft:inventory").container;
        for (let i = 0; i < inv.size; i++) { const it = inv.getItem(i); if (it) out.push(it); }
    } catch (e) { }
    return out;
}
const carries = (player, id) => inventoryItems(player).some((it) => it.typeId === id);

function give(player, amount) {
    if (!(amount > 0) || !player?.isValid) return;
    try { player.addExperience(amount); } catch (e) { }
    try { player.playSound("random.orb", { volume: 0.5, pitch: 0.8 + Math.random() * 0.4 }); } catch (e) { }
}

// handleXP
export function handleXP(player, pokemonLevel) {
    if (!player?.isValid) return;
    const xp = rewardPoints(pokemonLevel, player.level ?? 0, SETTINGS.luckyEggXpBoost && carries(player, LUCKY_EGG));
    if (!(SETTINGS.shouldExpShare && carries(player, EXP_SHARE))) { give(player, xp); return; }
    // every bound player online within the radius, from each Exp. Share carried: a list in points mode (one bound to two
    // shares counts twice), a set in levels mode, as the mod has it
    const found = [];
    for (const it of inventoryItems(player).filter((i) => i.typeId === EXP_SHARE)) {
        let lore = [];
        try { lore = it.getLore(); } catch (e) { }
        for (const name of boundNames(lore)) {
            const other = world.getPlayers({ name })[0];
            if (!other || other.dimension.id !== player.dimension.id) continue;
            const d = Math.hypot(other.location.x - player.location.x, other.location.y - player.location.y, other.location.z - player.location.z);
            if (d <= SETTINGS.expShareRadius) found.push(other);
        }
    }
    let players = [...found, player];
    if (SETTINGS.shouldGiveLevels) players = [...new Map(players.map((p) => [p.id, p])).values()];
    for (const p of players) give(p, Math.trunc(xp / players.length));
}

// onEntityCallback: an Exp. Share used on another player binds or unbinds them
function bind(player, target) {
    try {
        const inv = player.getComponent("minecraft:inventory").container, slot = player.selectedSlotIndex, it = inv.getItem(slot);
        if (it?.typeId !== EXP_SHARE) return;
        const before = boundNames(it.getLore()), after = toggleBound(before, target.name);
        if (after.length === before.length && after.every((n, i) => n === before[i])) return;
        it.setLore(boundLore(after));
        inv.setItem(slot, it);
        player.onScreenDisplay?.setActionBar?.(after.includes(target.name) ? `§a${target.name} is bound to the Exp. Share.` : `§7${target.name} is no longer bound to the Exp. Share.`);
    } catch (e) { }
}

export function startPlayerXp() {
    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
        if (event.itemStack?.typeId !== EXP_SHARE || event.target?.typeId !== "minecraft:player") return;   // whatever shouldExpShare says, as the mod binds
        event.cancel = true;
        const { player, target } = event;
        system.run(() => bind(player, target));
    });
}
