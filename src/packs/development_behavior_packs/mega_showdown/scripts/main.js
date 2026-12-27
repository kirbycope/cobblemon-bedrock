// Mega Showdown for Cobblemon for Bedrock (by Yajat Kaul, https://modrinth.com/mod/cobblemon-mega-showdown; see
// MEGA_SHOWDOWN_LICENSE.txt): Mega Evolution, Z-Moves, Dynamax and Gigantamax, Terastallization, Ultra Burst, the fusions
// and Ogerpon's and Terapagos's forms, its items and its Pedestal. Cobblemon runs in another pack, or in this one in
// Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - content.register: its species, and the Mega, Gigantamax and fusion looks of Cobblemon's, into the core's tables
//   (content.js); its entities and their looks are this pack's own files, which take the place of Cobblemon's;
// - battle.gimmicks, battle.before_moves and battle.switch_in: the gimmick buttons, and the forms and states they give
//   (what Tera, Dynamax and Z-Moves do inside a move is Cobblemon's own, scripts/gimmicks.js);
// - rule.item_use and item.use: Tera Shards, Max Soup, Dynamax Candy and the fusion items used on a Pokemon;
// - rule.held_locked (Z-Crystals, Ogerpon's masks), rule.wheel and wheel.use (Ultra Burst), rule.battle_items (Max Mushrooms);
// - pokemon.held_item_changed, party.healed, pokemon.loot_dropped and pokemon.spawned.
import { world, system, ItemStack } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import { canMega, megaEffects, isMegaForm } from "./mega.js";
import { zOffer, zEffects, isZCrystal, hasZRing, Z_CRYSTAL_IDS } from "./zmoves.js";
import { maxOffer, maxEffects, dynamaxItem, DYNAMAX_ITEMS } from "./dynamax.js";
import { canTera, teraEffects, teraLook, clearTeraLook, rechargeTeraOrb, teraShardUse, spendShards, glow, teraShardDrops, isTeraShard,
    isTeraPouch, openTeraPouch, TERA_SHARD_IDS, TERAPAGOS } from "./tera.js";
import * as fusion from "./fusion.js";
import { registerPedestal, sweepPedestals, useIcons } from "./pedestal.js";
import { watchMegaroids } from "./megaroid.js";
import { playerOf, entityOf, sound } from "./util.js";
import { tr, keyed, join, pokemonText } from "./text.js";

export const api = createAddon({ id: "mega_showdown", name: "Mega Showdown", version: "2.0.0" });
fusion.initFusion(api);
const warn = (what) => (e) => console.warn(`[mega_showdown] ${what}: ${e?.message ?? e}`);
const itemName = (id) => api.request("item.name", { item: id }).catch(() => id);
const hasTerapagos = (player) => api.request("party.get", { player: player.id }).then((party) => party.some((s) => s.species === TERAPAGOS)).catch(() => false);

api.onReady(() => {
    api.request("content.register", CONTENT).catch(warn("content.register"));
    api.request("rule.held_locked", { items: Z_CRYSTAL_IDS, species: fusion.MASK_LOCKS }).catch(warn("rule.held_locked"));
    api.request("rule.item_use", { items: [...TERA_SHARD_IDS, ...DYNAMAX_ITEMS, ...fusion.FUSION_ITEM_IDS], sneaking: fusion.FUSION_ITEM_IDS }).catch(warn("rule.item_use"));
    api.request("rule.wheel", { options: [fusion.WHEEL_OPTION] }).catch(warn("rule.wheel"));
    // MaxMushroom's bag item: Attack, Defense, Sp. Atk, Sp. Def and Speed up a stage each
    api.request("rule.battle_items", { items: { "mega_showdown:max_mushroom": { boostAll: true } } }).catch(warn("rule.battle_items"));
    // MaxMushroomBlock.randomTick: one in five, any light, to its fourth age, on Cobblemon's cobblemon:grows
    api.request("rule.crops", { blocks: { "mega_showdown:max_mushroom": { chance: 1 / 5, light: false, maxAge: 3 } } }).catch(warn("rule.crops"));
});

// --- battles ------------------------------------------------------------------------------------------------------------
// the buttons the player's Pokemon is offered, in ShowdownMoveset.getGimmicks' order; the core leaves out any its side has
// used, Dynamax beside Mega Evolution, and everything in a battle between players
api.answer("battle.gimmicks", async (view) => {
    const p = view.pokemon, player = playerOf(view.player);
    if (!p || view.side !== "player" || !player) return {};
    // each once a side a battle (Showdown's side.megaEvoUsed, zMoveUsed, dynamaxUsed, terastallizationUsed): view.used
    const used = new Set(view.used ?? []), mega = !used.has("mega") && canMega(p, player), zRing = hasZRing(player), out = {};
    if (mega) out.mega = true;
    if (!used.has("ultra") && fusion.canUltra(p, zRing)) out.ultra = true;
    const z = !used.has("zmove") && zOffer(p, player);
    if (z) out.zmove = z;
    const max = !used.has("max") && maxOffer(p, player, mega);
    if (max) out.max = max;
    if (!used.has("terastal") && canTera(p, player, { zCrystal: isZCrystal(p.heldItem), megaPossible: mega, hasTerapagos: await hasTerapagos(player) })) out.terastal = true;
    return out;
});
// the gimmicks picked, before anyone moves: Terastallization first of all, then Mega Evolution and Ultra Burst, then
// Dynamax, each pick's in turn; a Z-Move turns the move it was picked with
api.answer("battle.before_moves", async ({ picks, player: playerId }) => {
    // each pick is the hook view (the Pokemon under pokemon), with the gimmick and the move picked
    const player = playerOf(playerId), out = [], mine = (picks ?? []).filter((p) => p.side === "player" && p.gimmick && p.pokemon)
        .map((p) => ({ ...p.pokemon, gimmick: p.gimmick, move: p.move }));
    if (!player) return out;
    const terapagos = mine.some((p) => p.gimmick === "terastal") ? await hasTerapagos(player) : false;
    for (const p of mine.filter((p) => p.gimmick === "terastal" && p.teraType)) out.push(...teraEffects(p, player, terapagos), ...fusion.teraFormEffects(p));
    for (const p of mine.filter((p) => p.gimmick === "mega")) out.push(...megaEffects(p, player, await itemName(p.heldItem)));
    for (const p of mine.filter((p) => p.gimmick === "ultra")) out.push(...fusion.ultraEffects(p));
    for (const p of mine.filter((p) => p.gimmick === "max")) out.push(...maxEffects(p));
    for (const p of mine.filter((p) => p.gimmick === "zmove")) out.push(...zEffects(p, p.move));
    return out;
});
// a Pokemon coming in: one Terastallized earlier wears its look again (the core gave its Tera Type back), and Terapagos
// turns Terastal (Tera Shift)
api.answer("battle.switch_in", (view) => {
    const p = view.pokemon;
    if (!p) return [];
    if (p.tera) teraLook(entityOf(p.entity), p.species, p.tera, false);
    return fusion.teraShiftEffects(p);
});

// --- items used on a Pokemon (rule.item_use) -----------------------------------------------------------------------------
api.answer("item.use", async ({ player: playerId, entity, item }) => {
    const player = playerOf(playerId), target = entityOf(entity);
    if (!player || !target) return { consume: false };
    const pokemon = await api.request("pokemon.get", { entity });
    if (fusion.isFusionItem(item)) {
        fusion.noteEntityUse(player);
        await fusion.useOn(player, target, item, pokemon);
        return { consume: false };
    }
    if (pokemon.owner !== player.id) return { consume: false, message: join("§7", keyed("cbm.msd.not_yours", "That isn't your Pokemon.")) };
    if (isTeraShard(item)) {
        const r = teraShardUse(player, pokemon, item, fusion.fixedTera(pokemon.species, pokemon.form));
        if (!r) return { consume: false };
        if (!r.set) return { consume: false, message: r.text };
        await api.request("pokemon.edit", { entity, set: r.set });
        spendShards(player, item, r.spend);
        glow(target);
        return { consume: false };
    }
    if (DYNAMAX_ITEMS.has(item)) {
        const name = pokemon.nickname || (await api.request("species.get", { species: pokemon.species }).then((s) => s.name, () => "It"));
        const r = dynamaxItem(item, pokemon, name);
        if (!r) return { consume: false, message: join("§7", keyed("cbm.no_effect", "It won't have any effect.")) };
        if (r.keep) return { consume: false, message: r.text };
        await api.request("pokemon.edit", { entity, set: r.set });
        if (r.drink) sound(target, "random.drink", { volume: 0.4, pitch: 0.5 + Math.random() * 0.5 });
        if (r.sparkle) try { target.dimension.spawnParticle("minecraft:villager_happy", { ...target.location, y: target.location.y + 1 }); } catch (e) { }
        if (r.bowl && player.getGameMode?.() !== "Creative") system.run(() => { try { player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack("minecraft:bowl")); } catch (e) { } });
        return { consume: true, message: r.text };
    }
    return { consume: false };
});
// used in the air: a fusion item gives its Pokemon back, a Tera Pouch opens
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source?.typeId !== "minecraft:player") return;
    if (fusion.isFusionItem(itemStack?.typeId)) fusion.useInAir(source, itemStack.typeId).catch(warn("fusion"));
    else if (isTeraPouch(itemStack?.typeId)) openTeraPouch(source);
});

// --- the wheel, held items, heals, loot and spawns -------------------------------------------------------------------------
api.answer("wheel.use", async ({ player: playerId, entity, option }) => {
    const player = playerOf(playerId), target = entityOf(entity);
    if (option !== fusion.WHEEL_OPTION.id || !player || !target) return null;
    await fusion.ultraToggle(player, target, await api.request("pokemon.get", { entity }), hasZRing(player));
    return null;
});
api.on("pokemon.held_item_changed", async ({ player: playerId, entity, old, new: now }) => {
    const player = playerOf(playerId), target = entityOf(entity);
    if (!player || !target) return;
    await fusion.heldChanged(player, target, await api.request("pokemon.get", { entity }), old, now, hasZRing(player));
});
api.on("party.healed", ({ player }) => { const p = playerOf(player); if (p) rechargeTeraOrb(p); });
// dropShardPokemon: a Tera Shard of its primary type now and then, with a wild Pokemon's loot
api.on("pokemon.loot_dropped", ({ types, dimension, location }) => {
    const shard = teraShardDrops(types?.[0] ?? "normal");
    if (shard) try { world.getDimension(dimension).spawnItem(new ItemStack(shard, 1), location); } catch (e) { }
});
// Ogerpon and Terapagos have the Tera Type their form gives (fixTera)
api.on("pokemon.spawned", ({ entity, species, form }) => {
    const fixed = fusion.fixedTera(species, form);
    if (fixed) api.request("pokemon.edit", { entity, set: { teraType: fixed } }).catch(warn("fixed Tera Type"));
});

// Liko's Pendant: each second, every pendant carried counts down, and at nought gives a Terapagos
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) {
            const it = inv.getItem(i);
            if (it?.typeId !== "mega_showdown:likos_pendant") continue;
            try { inv.setItem(i, fusion.pendantTick(player, it)); } catch (e) { }
        }
    }
}, 20);
useIcons((item) => api.request("display.icon", { item }));
system.runInterval(sweepPedestals, 10);
watchMegaroids();

// testing: "/execute as <pokemon> run scriptevent mega_showdown:tera_look <type>" plays Terastallization's look in that
// Tera Type (the crystals, then the hat and tint), outside a battle; with no type it takes the look off
system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== "mega_showdown:tera_look" || !event.sourceEntity) return;
    const type = event.message.trim().toLowerCase();
    if (type) teraLook(event.sourceEntity, event.sourceEntity.typeId, type, true); else clearTeraLook(event.sourceEntity);
}, { namespaces: ["mega_showdown"] });

// the Pedestal's block component
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => registerPedestal(blockComponentRegistry));
