// Legendary Monuments for Bedrock, by JorgaoMC and the builders its page credits (ported with the author's permission; see
// LEGENDARY_MONUMENTS_LICENSE.txt): legendary Pokemon's temples, towers, shrines and islands, and what calls the Pokemon
// there. sites.js puts the buildings in the world, monuments.js has what their blocks and items do, and monuments_data.js
// (written by port.py) says where each goes and what it holds. Cobblemon runs in another pack, or in the same one in
// Cobblemon EX, and this pack works through the cobblemon-api (api/REFERENCE.md):
// - pokemon.spawn, pokemon.get and pokemon.edit call a legendary Pokemon with three perfect IVs; species.list names it;
// - pokemon.fainted charges the urns, pokemon.loot_dropped drops the dragons' shards;
// - display_case.set, display.icon and item.name fill the buildings' cases, pedestals and chests;
// - rule.crops grows the two carrots, rule.item_lore gives the items their tooltips;
// - pokemon.despawn takes a wild Pokemon that spawns inside an active Sanctuary, and a trial's when nobody is left at it.
import { system, world, BlockTypes, ItemStack, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import { LM_SITES, LM_LORE } from "./monuments_data.js";
import * as sites from "./sites.js";
import * as M from "./monuments.js";
import * as T from "./trials.js";
import * as L from "./lands.js";
import * as D from "./dojo.js";
import { tr, join } from "./text.js";

const NS = "legendarymonuments";
export const api = createAddon({ id: NS, name: "Legendary Monuments", version: "2.0.0" });
const ns = api.commandNamespace;   // a pack may register commands under one namespace only: in Cobblemon EX, Cobblemon's
const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
for (const part of [sites, M, T, D]) part.setAsk((op, args) => api.request(op, args));
const learn = () => api.request("species.list").then(M.useSpecies).catch(warn("species.list"));
api.onReady(() => {
    api.request("content.register", CONTENT).catch(warn("content.register"));
    api.request("rule.item_lore", { items: Object.fromEntries(Object.entries(LM_LORE).map(([id, lines]) => [id, lines.map((l) => `§7${l}`)])) }).catch(warn("rule.item_lore"));
    // CropBlock: a random tick in about eight on farmland, two to five ages with bone meal
    api.request("rule.crops", { blocks: Object.fromEntries(["iceroot_carrot", "shaderoot_carrot"].map((n) => [`${NS}:${n}`, { chance: 1 / 8, light: true, maxAge: 7, boneMeal: [2, 5] }])) }).catch(warn("rule.crops"));
    learn();
});
api.on("content.registered", ({ species }) => { if (species?.length) learn(); });

// --- the buildings --------------------------------------------------------------------------------------------------------
sites.whenBuilt(({ name, dim, origin, site }) => {
    if (name === "snowpoint_temple") M.addTemple(dim, origin, site.size, !recalling);
    if (!recalling) for (const [x, y, z, across, up] of site.sanctuaries ?? []) M.addSanctuary(dim.id, { x: origin.x + x, y: origin.y + y, z: origin.z + z }, across, up);
    T.addTrials(dim.id, origin, site.trials ?? []);
    L.addPortals(dim, origin, site.portals ?? []);
});
sites.whenTrainer(D.place);
sites.whenBuilding(async (dim, o, { size: [sx, , sz] }) => { if (dim.id === L.DISTORTION) await L.layFor("building", dim, o.x, o.z, o.x + sx - 1, o.z + sz - 1); });
let recalling = false;   // the buildings of earlier sessions told again, whose Sanctuaries the world remembers itself
world.afterEvents.worldLoad.subscribe(() => {
    sites.releaseAll();
    recalling = true;
    try { sites.recall(); T.recallPlaced(); } finally { recalling = false; }
    T.startTrials();
    L.start();
    system.runInterval(() => { if (api.connected) sites.lookAround().catch(warn("looking around")); }, 60);
});

// --- the blocks -------------------------------------------------------------------------------------------------------------
// the biomes an Iceroot Carrot grows in (#cobblemon:is_snowy)
const SNOWY = /jagged_peaks|cold_beach|ice_plains|snowy_slopes|frozen_peaks|grove$|cold_taiga|frozen/;
system.beforeEvents.startup.subscribe(({ blockComponentRegistry: blocks, customCommandRegistry: commands }) => {
    blocks.registerCustomComponent(`${NS}:monument`, {
        onPlayerInteract({ block, player }) { if (player) Promise.resolve(M.useMonument(block, player)).catch(warn(block.typeId)); },
        onPlace({ block }) { if (block.typeId === `${NS}:sanctuary_block`) M.sanctuaryPlaced(block); },
    });
    blocks.registerCustomComponent(`${NS}:two_high`, { onPlace({ block }) { M.tallPlaced(block); } });
    blocks.registerCustomComponent(`${NS}:essence`, { onTick({ block }) { try { block.dimension.spawnParticle(`${NS}:aurora_essence`, block.bottomCenter()); } catch (e) { } } });
    blocks.registerCustomComponent(`${NS}:soul`, { onTick({ block }) { M.soulDrifts(block); } });
    blocks.registerCustomComponent(`${NS}:seat`, {
        onPlayerInteract({ block, player }) { if (player) M.sit(block, player); },
        onPlace({ block }) { M.fitCouchesAbout(block.dimension, block.location); },
    });
    blocks.registerCustomComponent(`${NS}:snowy`, {
        beforeOnPlayerPlace(event) {
            let biome = "";
            try { biome = event.block.dimension.getBiome(event.block.location).id; } catch (e) { }
            if (SNOWY.test(biome)) return;
            event.cancel = true;
            const { player } = event;
            system.run(() => player?.onScreenDisplay.setActionBar(join("§c", tr("cbm.lm.iceroot_cold", "Iceroot Carrots only grow in snowy biomes."))));
        },
    });
    // monument <building> [here]: the nearest one, as Java's /locate structure says it, or one built where the operator stands
    commands.registerEnum(`${ns}:building`, Object.keys(LM_SITES));
    commands.registerEnum(`${ns}:monument_action`, ["locate", "build"]);
    commands.registerCommand({ name: `${ns}:monument`, description: "Legendary Monuments: locate the nearest of a building, or build one here", permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false,
        mandatoryParameters: [{ type: CustomCommandParamType.Enum, name: `${ns}:monument_action` }, { type: CustomCommandParamType.Enum, name: `${ns}:building` }] },
    (origin, action, name) => {
        const source = origin.sourceEntity ?? origin.initiator;
        if (!source) return { status: CustomCommandStatus.Failure, message: "Run it as a player." };
        system.run(() => monument(source, action, name).catch(warn("monument")));
        return { status: CustomCommandStatus.Success };
    });
});
export async function monument(source, action, name) {
    const say = (text) => { try { source.sendMessage(text); } catch (e) { } }, l = source.location, label = sites.buildingName(name);
    if (action === "build") {
        const at = { x: Math.floor(l.x) + 2, y: Math.floor(l.y) - 1, z: Math.floor(l.z) + 2 };
        await sites.placeHere(name, source.dimension, at);
        say(tr("cbm.lm.built", "%1$s built at %2$s, %3$s, %4$s.", label, at.x, at.y, at.z));
        return at;
    }
    say(tr("cbm.lm.locating", "Looking for the nearest %1$s...", label));
    const found = await sites.locate(name, l);
    if (!found) say(join("§c", tr("cbm.lm.none_near", "No %1$s within reach.", label)));
    else say(tr("cbm.lm.located", "The nearest %1$s is at %2$s, %3$s (%4$s blocks away).", label, found.x, found.z, Math.round(Math.hypot(found.x - l.x, found.z - l.z))));
    return found;
}
// testing: "/scriptevent legendarymonuments:place <building> [x y z]" "legendarymonuments:locate <building>" and
// "legendarymonuments:raise <building>", its nearest spot dealt with as if a player came by
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    const [name, ...at] = message.trim().split(/\s+/);
    if (id === `${NS}:place`) {
        const here = at.length === 3 ? { x: +at[0], y: +at[1], z: +at[2] } : sourceEntity && { x: Math.floor(sourceEntity.location.x) + 2, y: Math.floor(sourceEntity.location.y) - 1, z: Math.floor(sourceEntity.location.z) + 2 };
        const dim = sourceEntity?.dimension ?? world.getDimension(LM_SITES[name]?.dimension ?? "overworld");
        sites.placeHere(name, dim, here).then(() => console.warn(`[legendary monuments] ${name} placed at ${here.x} ${here.y} ${here.z}`), warn(`placing ${name}`));
    } else if (id === `${NS}:raise`) sites.raiseNearest(name, sourceEntity?.location ?? { x: 0, z: 0 }).then((f) => console.warn(`[legendary monuments] ${name} raised: ${JSON.stringify(f)}`), warn(`raising ${name}`));
    else if (id === `${NS}:locate`) sites.locate(name, sourceEntity?.location ?? { x: 0, z: 0 }).then((f) => console.warn(`[legendary monuments] ${name}: ${JSON.stringify(f && [f.x, f.z, f.built])}`), warn(`locating ${name}`));
});

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    if (!D.isTrainer(event.target)) return;
    event.cancel = true;
    const { player, target } = event;
    system.run(() => { try { D.talk(player, target); } catch (e) { warn("talking")(e); } });
});
api.on("battle.ended", (result) => D.battleEnded(result).catch(warn("the Dojo")));
world.afterEvents.leverAction.subscribe(({ block }) => { try { M.pullLever(block); } catch (e) { warn("a lever")(e); } });
world.afterEvents.buttonPush.subscribe(({ block, source }) => { try { M.pushButton(block, source); } catch (e) { warn("a button")(e); } });
world.afterEvents.playerPlaceBlock.subscribe(({ block }) => { if (block.typeId === `${NS}:pokemon_trial_spawner`) T.trialPlaced(block); });
world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation, dimension }) => {
    const id = brokenBlockPermutation.type.id;
    if (!id.startsWith(`${NS}:`)) return;
    if (id.endsWith("_pedestal")) M.pedestalGone(block);
    else if (id.endsWith(":statue") || id.endsWith("regi_statue") || id.endsWith("yveltal_cocoon") || id.endsWith("ilex_shrine")) M.tallGone(dimension, block.location, id, brokenBlockPermutation.getState(`${NS}:half`));
    else if (id.endsWith("trial_spawner")) T.trialGone(dimension.id, block.location);
    else if (id.endsWith("sanctuary_block")) M.sanctuaryGone(dimension, block.location, brokenBlockPermutation.getState(`${NS}:half`));
    else if (id.endsWith("red_couch")) M.fitCouchesAbout(dimension, block.location);
});
system.runInterval(() => { try { M.sweepSeats(); } catch (e) { } }, 20);
system.runInterval(() => { try { M.watchFeet(); } catch (e) { warn("a step")(e); } }, 2);
system.runInterval(() => { try { M.darkenLocks(); } catch (e) { warn("locks")(e); } }, 200);

// --- inside an active Sanctuary: nothing broken, placed or blown up, and no mob spawns ---------------------------------------
world.beforeEvents.playerBreakBlock.subscribe((event) => {
    if (event.player.getGameMode() !== "Creative" && M.guarded(event.dimension.id, event.block.location)) event.cancel = true;
});
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { block, itemStack, player, blockFace } = event;
    if (!itemStack || player.getGameMode() === "Creative" || !M.guarded(block.dimension.id, block.location)) return;
    if (block.typeId.startsWith(`${NS}:`) && !player.isSneaking) return;   // the monuments' own clicks
    // a block or a bucket in the hand would be put against the face clicked; a chest, a door or a button still answers
    if (!placeable(itemStack.typeId) || (!player.isSneaking && /chest|barrel|door|button|lever|display_case|shulker/.test(block.typeId))) return;
    event.cancel = true;
});
const BLOCKS = new Map();
function placeable(id) {
    if (!BLOCKS.has(id)) { let is = /bucket$|flint_and_steel|fire_charge|_seeds$|_door$|_sign$|:bed$/.test(id); if (!is) try { is = !!BlockTypes.get(id); } catch (e) { } BLOCKS.set(id, is); }
    return BLOCKS.get(id);
}
world.beforeEvents.explosion.subscribe((event) => {
    if (!M.allSanctuaries().some((s) => s[6])) return;
    const all = event.getImpactedBlocks(), left = all.filter((b) => !M.guarded(b.dimension.id, b.location));
    if (left.length < all.length) event.setImpactedBlocks(left);
});
world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    try {
        if (cause !== "Spawned" || !entity.typeId.startsWith("minecraft:") || !entity.getComponent("minecraft:type_family")?.hasTypeFamily("mob") || !M.guarded(entity.dimension.id, entity.location)) return;
        if (!entity.nameTag) entity.remove();
    } catch (e) { }
});
api.on("pokemon.spawned", ({ entity, cause }) => {
    if (cause !== "natural") return;
    const e = world.getEntity(entity);
    if (e && M.guarded(e.dimension.id, e.location)) api.request("pokemon.despawn", { entity }).catch(() => { });
});

// --- the items ---------------------------------------------------------------------------------------------------------------
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source?.typeId !== "minecraft:player") return;
    if (M.isUrn(itemStack?.typeId)) M.useUrn(source).catch(warn("urn"));
    else if (M.isProof(itemStack?.typeId)) M.useProof(source).catch(warn("proof"));
    else if (M.isCurry(itemStack?.typeId)) M.useCurry(source).catch(warn("curry"));
    else if (itemStack?.typeId === `${NS}:azure_flute`) L.useFlute(source).catch(warn("flute"));
    else if (itemStack?.typeId === `${NS}:distortion_portal`) Promise.resolve(L.usePortalItem(source)).catch(warn("portal"));
    else if (M.isBrokenChain(itemStack?.typeId)) try { M.mendChain(source); } catch (e) { warn("chain")(e); }
});
api.on("pokemon.fainted", ({ side, wild, types, species, entity, players }) => {
    if (side !== "foe" || !wild) return;
    const e = entity && world.getEntity(entity), near = e ?? world.getAllPlayers().find((p) => players?.includes(p.id));
    if (near) M.chargeUrns({ dim: near.dimension, at: near.location, types: types ?? [], species, name: M.englishName(species) });
});
api.on("pokemon.loot_dropped", ({ species, dimension, location }) => {
    for (const id of M.shardsOf(species)) try { world.getDimension(dimension).spawnItem(new ItemStack(id, 1), location); } catch (e) { warn(id)(e); }
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    let id, at, dim;
    try { id = M.bossShard(deadEntity.typeId); at = deadEntity.location; dim = deadEntity.dimension; } catch (e) { return; }
    if (id) try { dim.spawnItem(new ItemStack(id, 1), at); } catch (e) { warn(id)(e); }
});
