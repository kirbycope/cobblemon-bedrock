// What Legendary Monuments' blocks and items do: the pedestals that call a legendary Pokemon for the right item, the locks
// their keys open, the Nether's stakes and shrines, Snowpoint Temple's lights and statues, the Meloetta Jukebox, the Tree
// of Life's X, the Sanctuary, the urns, the lakes' Proofs of Conquest, the shards dragons drop and the couch (trials.js has
// the Pokemon Trial Spawners). A pedestal's item stands in Cobblemon's display case holder entity, as Mega Showdown's Pedestal
// has it. main.js wires `ask` to the cobblemon-api.
import { world, system, BlockVolume, ItemStack, MolangVariableMap } from "@minecraft/server";
import { LM_SHARDS, LM_GATES } from "./monuments_data.js";
import { tr, keyed, join } from "./text.js";

const NS = "legendarymonuments";
let ask = () => Promise.reject(new Error("not connected"));
export function setAsk(fn) { ask = fn; }
const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
const centre = (l, up = 0.5) => ({ x: l.x + 0.5, y: l.y + up, z: l.z + 0.5 });
const sound = (dim, id, at, options) => { try { dim.playSound(id, at, options); } catch (e) { } };
// variable.direction is what vanilla's soul and electric spark particles read, note_color its note; one that gets none
// logs a Molang error
export const drift = () => {
    const vars = new MolangVariableMap(), hue = () => Math.random();
    vars.setVector3("variable.direction", { x: Math.random() - 0.5, y: Math.random() * 0.5, z: Math.random() - 0.5 });
    vars.setColorRGB("variable.note_color", { red: hue(), green: hue(), blue: hue() });
    return vars;
};
const glow = (dim, id, at, count = 12, spread = 1) => {
    for (let n = 0; n < count; n++) try { dim.spawnParticle(id, { x: at.x + (Math.random() - 0.5) * spread, y: at.y + Math.random() * spread, z: at.z + (Math.random() - 0.5) * spread }, drift()); } catch (e) { return; }
};
const creative = (player) => { try { return player.getGameMode() === "Creative"; } catch (e) { return false; } };
const state = (block, name) => { try { return block.permutation.getState(`${NS}:${name}`); } catch (e) { return undefined; } };
function readWorld(key, fallback) { try { return JSON.parse(world.getDynamicProperty(key) ?? "null") ?? fallback; } catch (e) { return fallback; } }
function writeWorld(key, value) { try { world.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value)); } catch (e) { warn(key)(e); } }
const placeKey = (block) => `${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;

// --- the hand and the inventory --------------------------------------------------------------------------------------
const bag = (player) => player.getComponent("minecraft:inventory")?.container;
const inHand = (player) => bag(player)?.getItem(player.selectedSlotIndex);
function takeOne(player, id) {
    if (creative(player)) return;
    const inv = bag(player), slot = player.selectedSlotIndex, stack = inv?.getItem(slot);
    if (!stack || (id && stack.typeId !== id)) return;
    if (stack.amount > 1) { stack.amount--; inv.setItem(slot, stack); } else inv.setItem(slot, undefined);
}
export function give(player, stack) {
    const left = bag(player)?.addItem(stack);
    if (left) try { player.dimension.spawnItem(left, player.location); } catch (e) { }
}
const itemText = (id, english) => keyed(`item.${id}.name`, english);

// --- calling a Pokemon --------------------------------------------------------------------------------------------------
// the species Cobblemon and its add-ons have, by their name without its marks (chiyu, tinglu)
let species = new Map();
export function useSpecies(list) { species = new Map(list.map((s) => [s.name.toLowerCase().replace(/[^a-z0-9]/g, ""), s])); }
// the species a name stands for, if this world has it (cobblemon:p0891_kubfu)
export const known = (id) => species.get(id)?.species;
const nameOf = (id) => { const s = species.get(id); return s ? keyed(`entity.${s.species}.name`, s.name) : id; };
export const englishName = (typeId) => [...species.values()].find((s) => s.species === typeId)?.name ?? typeId;
const SHINY = 0.02;   // GameplayConfig.regularShinyChance
// PerfectIvHelper.enforceAtLeastThreePerfectIvs: 31 in three stats at least
export function threePerfect(ivs, rand = Math.random) {
    const out = { ...ivs }, rest = ["hp", "atk", "def", "spa", "spd", "spe"].filter((k) => out[k] !== 31);
    for (let have = 6 - rest.length; have < 3; have++) out[rest.splice(Math.floor(rand() * rest.length), 1)[0]] = 31;
    return out;
}
// { shiny, name, entity }: thrown when the species is not there (MissingMons' Chien-Pao without MissingMons)
export async function summon(dim, at, id, level, rand = Math.random, extra = "") {
    const shiny = rand() < SHINY;
    const { entity } = await ask("pokemon.spawn", { dimension: dim.id, location: at, properties: `${id} level=${level}${shiny ? " shiny=true" : ""}${extra}` });
    system.runTimeout(async () => {
        try { await ask("pokemon.edit", { entity, set: { ivs: threePerfect((await ask("pokemon.get", { entity })).ivs ?? {}) } }); } catch (e) { warn(`${id}'s IVs`)(e); }
    }, 4);
    return { shiny, name: nameOf(id), entity };
}
const appears = ({ shiny, name }) => (shiny ? tr("cbm.lm.appears_shiny", "A SHINY %1$s appears!", name) : tr("cbm.lm.appears", "%1$s appears!", name));
export const absent = (id) => tr("cbm.lm.absent", "Nothing answers: %1$s is not in this world. It needs another Cobblemon add-on.", nameOf(id));
const received = (item) => tr("cbm.lm.received", "You received a %1$s!", item);

// --- the pedestals ------------------------------------------------------------------------------------------------------
// each pedestal's rites (PedestalBlockEntity.handleSpecialAction): the item, or the two on two pedestals of its kind within
// ten blocks (DualPedestalBlockEntity), the Pokemon and its level, what is said (its colours, the shiny one's gold), what
// the player is given
const BOTTLES = ["mega_showdown:prison_bottle", "mythsandlegends:prison_bottle"], ORBS = ["mega_showdown:griseous_orb", "mythsandlegends:griseous_orb"];
const RITES = {
    heatran_pedestal: [{ items: ["magma_stone"], call: "heatran", level: 50, colours: ["§c§l", "§4§l"], sounds: [["random.fizz", 0.5], ["random.explode", 0.6]], particle: "minecraft:lava_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.heatran_shiny", "The magma churns violently!") : tr("cbm.lm.heatran", "The magma begins to bubble!")) }],
    lugia_pedestal: [{ items: ["vortex_stone"], call: "lugia", level: 60, colours: ["§b§l", "§9§l"], sounds: [["ambient.weather.thunder", 1.2]], particle: "minecraft:water_splash_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.lugia_shiny", "A mighty wind whips around you!") : tr("cbm.lm.lugia", "A strong wind surrounds you!")), gives: ["lugia_key", "Lugia Key"] }],
    steed_pedestal: [
        { items: ["iceroot_carrot"], call: "glastrier", level: 70, aside: true, colours: ["§b§l", "§3§l"], sounds: [["random.glass", 0.6]], particle: "minecraft:snowflake_particle",
            says: (shiny) => (shiny ? tr("cbm.lm.glastrier_shiny", "A blizzard surges from the pedestal!") : tr("cbm.lm.glastrier", "Icy wind gathers around the pedestal!")) },
        { items: ["shaderoot_carrot"], call: "spectrier", level: 70, aside: true, colours: ["§5§l", "§8§l"], sounds: [["mob.wither.ambient", 0.6]], particle: "minecraft:soul_particle",
            says: (shiny) => (shiny ? tr("cbm.lm.spectrier_shiny", "A haunted chill tears through the pedestal!") : tr("cbm.lm.spectrier", "Shadowy frost spills from the pedestal!")) }],
    reshiram_pedestal: [{ items: ["lightstone", "cobblemon:fire_gem"], call: "reshiram", level: 60, colours: ["§f§l", "§7§l"], sounds: [["mob.enderdragon.growl", 1.2]], particle: "minecraft:endrod",
        says: (shiny) => (shiny ? tr("cbm.lm.reshiram_shiny", "The blinding light of truth shines!") : tr("cbm.lm.reshiram", "The essence of truth resonates!")), gives: ["truthbottle", "Truth Bottle"] }],
    zekrom_pedestal: [{ items: ["darkstone", "cobblemon:electric_gem"], call: "zekrom", level: 60, colours: ["§8§l", "§9§l"], sounds: [["mob.enderdragon.growl", 0.8]], particle: "minecraft:electric_spark_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.zekrom_shiny", "The ideals manifest with intense power!") : tr("cbm.lm.zekrom", "The power of ideals surges!")), gives: ["idealsbottle", "Ideals Bottle"] }],
    kyurem_pedestal: [{ items: ["truthbottle", "idealsbottle"], call: "kyurem", level: 60, colours: ["§b§l", "§3§l"], sounds: [["random.glass", 0.5]], particle: "minecraft:snowflake_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.kyurem_shiny", "A primal frost engulfs the area!") : tr("cbm.lm.kyurem", "Ancient ice begins to form!")) }],
    // a Red Chain comes back in pieces (RedChainItem)
    dialga_pedestal: [{ items: ["red_chain"], back: "fragmented_red_chain", call: "dialga", level: 70, colours: ["§9§l", "§1§l"], sounds: [["beacon.power", 0.5], ["block.bell.hit", 0.6]], particle: "minecraft:electric_spark_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.dialga_shiny", "Time fractures intensely!") : tr("cbm.lm.dialga", "Time fractures!")), gives: ["time_globe", "Time Globe"] }],
    palkia_pedestal: [{ items: ["red_chain"], back: "fragmented_red_chain", call: "palkia", level: 70, colours: ["§d§l", "§5§l"], sounds: [["mob.endermen.portal", 0.5]], particle: "minecraft:endrod",
        says: (shiny) => (shiny ? tr("cbm.lm.palkia_shiny", "Distorted space ripples intensely!") : tr("cbm.lm.palkia", "Distorted space ripples!")), gives: ["space_globe", "Space Globe"] }],
    mew_pedestal: [{ items: ["old_sea_map"], call: "mew", level: 40, colours: ["§d§l", "§d§l"], sounds: [["chime.amethyst_block", 1.4]], particle: "minecraft:endrod",
        says: (shiny) => (shiny ? tr("cbm.lm.mew_shiny", "A gentle aura radiates brightly!") : tr("cbm.lm.mew", "A gentle aura radiates!")), gives: ["tuft_of_mew_hair", "Tuft of Mew Hair"] }],
    latias_pedestal: [
        { items: ["latias_treat"], call: "latias", level: 50, colours: ["§c§l", "§c§l"], sounds: [["chime.amethyst_block", 1.2]], particle: "minecraft:endrod",
            says: (shiny) => (shiny ? tr("cbm.lm.latias_shiny", "A beautiful red mirage appears!") : tr("cbm.lm.latias", "A gentle red mist forms!")) },
        { items: ["latios_treat"], call: "latios", level: 50, colours: ["§9§l", "§9§l"], sounds: [["chime.amethyst_block", 0.9]], particle: "minecraft:endrod",
            says: (shiny) => (shiny ? tr("cbm.lm.latios_shiny", "A mysterious blue mirage appears!") : tr("cbm.lm.latios", "A swirling blue mist forms!")) }],
    // the rusted sword and shield are Myths and Legends'; without it the hero's own comes back (resolveLegacyRewardItem)
    zacian_pedestal: [{ items: ["minecraft:totem_of_undying", "herosword"], call: "zacian", level: 60, colours: ["§9§l", "§b§l"], sounds: [["random.anvil_land", 1.4]], particle: "minecraft:totem_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.zacian_shiny", "The Hero Sword glows with brilliant light!") : tr("cbm.lm.zacian", "The Hero Sword resonates with ancient power!")), gives: ["mythsandlegends:rusted_sword", "Rusted Sword", "herosword", "Hero Sword"] }],
    zamazenta_pedestal: [{ items: ["minecraft:totem_of_undying", "heroshield"], call: "zamazenta", level: 60, colours: ["§c§l", "§b§l"], sounds: [["random.anvil_land", 1]], particle: "minecraft:totem_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.zamazenta_shiny", "The Hero Shield glows with brilliant light!") : tr("cbm.lm.zamazenta", "The Hero Shield resonates with ancient power!")), gives: ["mythsandlegends:rusted_shield", "Rusted Shield", "heroshield", "Hero Shield"] }],
    // the End's, the Distortion World's and the village's. Mega Showdown has the bottle and the orb, or Myths and Legends
    hoopa_pedestal: [{ items: ["temple_key", BOTTLES], back: "bottle", call: "hoopa", level: 70, colours: ["§d§l", "§5§l"], sounds: [["mob.endermen.portal", 0.7]], particle: "minecraft:endrod",
        says: (shiny) => (shiny ? tr("cbm.lm.hoopa_shiny", "A powerful dimensional rift appears!") : tr("cbm.lm.hoopa", "A dimensional portal opens!")) }],
    giratina_pedestal: [{ items: [ORBS], call: "giratina", level: 70, colours: ["§4§l", "§c§l"], sounds: [["mob.wither.spawn", 0.6]], particle: "minecraft:soul_particle", breaks: true,
        says: (shiny) => (shiny ? tr("cbm.lm.giratina_shiny", "Reality distorts violently!") : tr("cbm.lm.giratina", "Reality distorts!")), gives: ["antimatter_globe", "Antimatter Globe"] }],
    raikou_pedestal: [{ items: ["raikou_treat"], call: "raikou", level: 40, colours: ["§e§l", "§6§l"], sounds: [["ambient.weather.thunder", 1.2]], particle: "minecraft:electric_spark_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.raikou_shiny", "Lightning strikes intensely!") : tr("cbm.lm.raikou", "Lightning strikes!")), gives: ["yellow_feather", "Yellow Feather"] }],
    entei_pedestal: [{ items: ["entei_treat"], call: "entei", level: 40, colours: ["§c§l", "§4§l"], sounds: [["mob.blaze.shoot", 0.7]], particle: "minecraft:lava_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.entei_shiny", "The flames roar intensely!") : tr("cbm.lm.entei", "The flames ignite!")), gives: ["red_feather", "Red Feather"] }],
    suicune_pedestal: [{ items: ["suicune_treat"], call: "suicune", level: 40, colours: ["§b§l", "§9§l"], sounds: [["random.splash", 0.8]], particle: "minecraft:water_splash_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.suicune_shiny", "The waters surge intensely!") : tr("cbm.lm.suicune", "The waters surge!")), gives: ["blue_feather", "Blue Feather"] }],
    ho_oh_pedestal: [{ items: ["rainbow_feather"], call: "hooh", level: 60, colours: ["§6§l", "§c§l"], sounds: [["random.totem", 1]], particle: "minecraft:totem_particle",
        says: (shiny) => (shiny ? tr("cbm.lm.ho_oh_shiny", "The rainbow shines with brilliant colors!") : tr("cbm.lm.ho_oh", "A rainbow forms in the sky!")) }],
};
const full = (item) => (item.includes(":") ? item : `${NS}:${item}`);
// an item of a rite may be any of a few
const wants = (item, id) => [item].flat().some((i) => full(i) === id);
const HOLDER = "cobblemon:display_case_item", HELD_UP = 0.85, OWN = `${NS}:pedestal`;
function holderOf(block) { try { return block.dimension.getEntities({ type: HOLDER, tags: [OWN], location: centre(block.location, HELD_UP), maxDistance: 0.4 })[0]; } catch (e) { return undefined; } }
const heldBy = (holder) => { try { return holder?.getComponent("minecraft:inventory")?.container?.getItem(0); } catch (e) { return undefined; } };
function stand(block, stack) {
    const holder = block.dimension.spawnEntity(HOLDER, centre(block.location, HELD_UP)), one = stack.clone();
    // cobblemon:display_kept keeps Cobblemon's sweep off it, cobblemon:display_own Mega Showdown's
    for (const tag of [OWN, "cobblemon:display_kept", "cobblemon:display_own"]) holder.addTag(tag);
    one.amount = 1;
    holder.getComponent("minecraft:inventory")?.container?.setItem(0, one);
    ask("display.icon", { item: one.typeId }).then(({ index, block: cube }) => {
        if (holder.isValid) { holder.setProperty("cobblemon:display_block", cube); holder.setProperty("cobblemon:display_index", cube ? 0 : index); }
    }).catch(() => { });
}
const usedKey = (block) => `lm:used:${placeKey(block)}`;
export const usedBy = (block, player) => readWorld(usedKey(block), []).includes(player.id);
function markUsed(block, player) { const used = readWorld(usedKey(block), []); if (!used.includes(player.id)) writeWorld(usedKey(block), [...used, player.id]); }
// the other pedestal of a pair: one of its kind within ten blocks with the other item on it
function partnerOf(block, item) {
    let holders = [];
    try { holders = block.dimension.getEntities({ type: HOLDER, tags: [OWN], location: centre(block.location, HELD_UP), maxDistance: 18 }); } catch (e) { }
    for (const holder of holders) {
        if (!wants(item, heldBy(holder)?.typeId)) continue;
        const l = holder.location, other = block.dimension.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) });
        if (other?.typeId === block.typeId && ["x", "y", "z"].every((k) => Math.abs(other.location[k] - block.location[k]) <= 10)) return { block: other, holder };
    }
    return undefined;
}
// SteedPedestalBlockEntity: two blocks to a side with room, else two up
function asideOf(block) {
    const l = block.location;
    for (const [dx, dz] of [[0, -2], [2, 0], [0, 2], [-2, 0]]) try {
        if ([0, 1].every((dy) => block.dimension.getBlock({ x: l.x + dx, y: l.y + dy, z: l.z + dz })?.isAir)) return centre({ x: l.x + dx, y: l.y, z: l.z + dz }, 0);
    } catch (e) { }
    return centre(l, 2);
}
const calling = new Set();   // pedestals with a Pokemon on its way
export async function usePedestal(block, player) {
    const kind = block.typeId.slice(NS.length + 1), dim = block.dimension, key = placeKey(block), holder = holderOf(block), kept = heldBy(holder), hand = inHand(player);
    if (calling.has(key)) return "busy";
    if (kept) {
        if (hand) return "full";
        holder.remove(); bag(player)?.setItem(player.selectedSlotIndex, kept);
        sound(dim, "random.pop", block.location, { pitch: 1 });
        return "taken";
    }
    if (!hand) return "empty";
    const put = () => { stand(block, hand); takeOne(player, hand.typeId); sound(dim, "random.pop", block.location, { pitch: 2 }); return "put"; };
    const rite = RITES[kind]?.find((r) => r.items.some((i) => wants(i, hand.typeId)));
    if (!rite) return put();
    if (usedBy(block, player)) { player.onScreenDisplay.setActionBar(join("§c", tr("cbm.lm.pedestal_used", "This pedestal has already been used by you."))); return put(); }
    const other = rite.items.length > 1 ? partnerOf(block, rite.items.find((i) => !wants(i, hand.typeId))) : undefined;
    if (rite.items.length > 1 && !other) {
        player.onScreenDisplay.setActionBar(join("§e§o", tr("cbm.lm.pedestal_pair", "You sense that another pedestal must be activated nearby...")));
        return put();
    }
    const a = block.location, b = other?.block.location ?? a;
    const spot = rite.aside ? asideOf(block) : other ? { x: (a.x + b.x) / 2 + 0.5, y: Math.max(a.y, b.y) + 1, z: (a.z + b.z) / 2 + 0.5 } : centre(a, 1);
    calling.add(key);
    try {
        const came = await summon(dim, spot, rite.call, rite.level).catch((e) => { warn(rite.call)(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent(rite.call))); return "absent"; }
        const used = [hand.typeId, other && heldBy(other.holder)?.typeId];
        takeOne(player, hand.typeId);
        markUsed(block, player);
        if (other) { markUsed(other.block, player); other.holder.remove(); }
        for (const [id, pitch] of rite.sounds) sound(dim, id, spot, { pitch });
        glow(dim, rite.particle, spot, 30, 2);
        const [says, name] = came.shiny ? ["§6§l", "§6§l"] : rite.colours;
        player.sendMessage(join(says, rite.says(came.shiny), " ", name, appears(came)));
        if (rite.back) give(player, new ItemStack(rite.back === "bottle" ? used.find((id) => BOTTLES.includes(id)) : full(rite.back), 1));
        if (rite.breaks) clearAbout(dim, a, [50, 50, 50], ["minecraft:ice", "minecraft:packed_ice"]);   // GiratinaPedestalBlockEntity lets it out of its cage
        if (rite.gives) {
            let [item, english, other, otherEnglish] = rite.gives, stack;
            try { stack = new ItemStack(full(item), 1); } catch (e) { if (!other) throw e; [item, english] = [other, otherEnglish]; stack = new ItemStack(full(item), 1); }
            give(player, stack);
            player.sendMessage(join("§a", received(itemText(full(item), english))));
        }
        return "called";
    } finally { calling.delete(key); }
}
// a pedestal taken away (in Creative) drops what stood on it
export function pedestalGone(block) {
    const holder = holderOf(block), kept = heldBy(holder);
    if (kept) try { block.dimension.spawnItem(kept, centre(block.location)); } catch (e) { }
    try { holder?.remove(); } catch (e) { }
}

// --- the locks ----------------------------------------------------------------------------------------------------------
// every block of some types within a distance taken away, a box of 32,768 at a time (fillBlocks' most)
function clearAbout(dim, l, [rx, ry, rz], types) {
    const range = dim.heightRange;
    system.runJob((function* () {
        for (let x = l.x - rx; x <= l.x + rx; x += 32) for (let y = Math.max(range.min, l.y - ry); y <= Math.min(range.max - 1, l.y + ry); y += 32) for (let z = l.z - rz; z <= l.z + rz; z += 32) {
            try {
                dim.fillBlocks(new BlockVolume({ x, y, z }, { x: Math.min(x + 31, l.x + rx), y: Math.min(y + 31, l.y + ry, range.max - 1), z: Math.min(z + 31, l.z + rz) }), "minecraft:air",
                    { blockFilter: { includeTypes: types }, ignoreChunkBoundErrors: true });
            } catch (e) { }
            yield;
        }
    })());
}
const LOCKS = {
    // LugiaLockBlock: the wickered wool within 50 blocks and the harsh quilted within 6 (as port.py's LM_CHIPPED has them)
    lugia_lock: { key: "lugia_key", opens(block) { clearAbout(block.dimension, block.location, [50, 50, 50], ["minecraft:light_blue_wool"]); clearAbout(block.dimension, block.location, [6, 6, 6], ["minecraft:cyan_wool"]); } },
    // TempleLockBlock: the gold within 3 blocks, in the wall the lock stands in
    temple_lock: { key: "temple_key", opens(block) {
        const side = block.permutation.getState("minecraft:cardinal_direction"), across = side === "north" || side === "south";
        clearAbout(block.dimension, block.location, across ? [3, 3, 0] : [0, 3, 3], ["minecraft:gold_block"]);
        wakeHoopa(block.dimension, block.location).catch(warn("Hoopa"));
    } },
};
// HoopaBossSummonBlock: a lock opened in Hoopa's Pyramid calls the Hoopa that keeps it to the marker in its middle, which no
// ball catches and whose Temple Key opens the next lock
async function wakeHoopa(dim, l) {
    const range = dim.heightRange, marker = `${NS}:hoopa_boss_summon`, marks = [];
    const volume = new BlockVolume({ x: l.x - 32, y: Math.max(range.min, l.y - 24), z: l.z - 32 }, { x: l.x + 32, y: Math.min(range.max - 1, l.y + 24), z: l.z + 32 });
    for (const at of dim.getBlocks(volume, { includeTypes: [marker] }, true).getBlockLocationIterator()) marks.push(at);
    if (!marks.length) return;
    const mean = (k) => Math.round(marks.reduce((n, m) => n + m[k], 0) / marks.length), spot = centre({ x: mean("x"), y: mean("y"), z: mean("z") }, 0);
    const { entity } = await ask("pokemon.spawn", { dimension: dim.id, location: spot, properties: `hoopa level=70 shiny=true aspect=unbound uncatchable=true held_item=${NS}:temple_key scale_modifier=0.64` });
    for (const at of marks) dim.getBlock(at)?.setType("minecraft:air");
    sound(dim, "mob.enderdragon.growl", spot); glow(dim, "minecraft:totem_particle", spot, 4, 2);
    ask("pokemon.edit", { entity, set: { nickname: "Hoopa Boss" } }).catch(warn("Hoopa's name"));
}
// AreaClearingLockBlock: Snowpoint Temple's, whose doors port.py worked out from the template (LM_GATES), one step from the
// lock each, for Chipped's blocks stand in for as walls too
const DOORS = ["minecraft:iron_block", "minecraft:packed_mud", "minecraft:granite", "minecraft:blue_ice", "minecraft:packed_ice", "minecraft:white_concrete", "minecraft:black_concrete",
    "minecraft:gold_block", "minecraft:obsidian", "minecraft:raw_gold_block", "minecraft:netherrack"];
function openGate(block) {
    const l = block.location, dim = block.dimension;
    for (const [x, y, z] of LM_GATES[block.typeId.slice(NS.length + 1)] ?? []) try {
        const b = dim.getBlock({ x: l.x + x, y: l.y + y, z: l.z + z });
        if (DOORS.includes(b?.typeId)) b.setType("minecraft:air");
    } catch (e) { }
}
for (const [lock, ...keys] of [["registeel_lock", "steel_golem_key"], ["regirock_lock", "rock_golem_key"], ["regice_lock", "ice_golem_key"], ["regigigas_lock", "titan_key"],
    ["elekidrago_lock", "electric_golem_key", "dragon_golem_key"]]) LOCKS[lock] = { key: keys, opens: openGate };
const BEHIND = { north: [0, 5], south: [0, -5], east: [-5, 0], west: [5, 0] };
export async function useLock(block, player) {
    const kind = block.typeId.slice(NS.length + 1), hand = inHand(player), dim = block.dimension, l = block.location;
    if (state(block, "activated")) return "open";
    const lit = () => block.setPermutation(block.permutation.withState(`${NS}:activated`, true));
    if (kind === "victini_lock") {
        if (hand?.typeId !== `${NS}:liberty_pass`) return "locked";
        if (usedBy(block, player)) { player.onScreenDisplay.setActionBar(join("§c", tr("cbm.lm.pass_used", "This lock has already responded to your Liberty Pass."))); return "used"; }
        const [dx, dz] = BEHIND[block.permutation.getState("minecraft:cardinal_direction")] ?? [0, 5], spot = centre({ x: l.x + dx, y: l.y + 1, z: l.z + dz }, 0);
        lit();
        const came = await summon(dim, spot, "victini", 60).catch((e) => { warn("victini")(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent("victini"))); return "absent"; }
        takeOne(player, hand.typeId); markUsed(block, player);
        sound(dim, "beacon.activate", l); glow(dim, "minecraft:totem_particle", spot, 4, 2);
        player.sendMessage(came.shiny ? join("§6§l", tr("cbm.lm.victini_shiny", "A radiant presence fills the air!"), " ", appears(came)) : join("§6§l", tr("cbm.lm.victini", "Victory burns bright!"), " §c§l", appears(came)));
        // dark again after ten minutes, for the next player (a world closed before then finds it so on its next click)
        writeWorld(`lm:lit:${placeKey(block)}`, world.getAbsoluteTime() + 12000);
        return "called";
    }
    const lock = LOCKS[kind];
    if (!lock || !hand || ![lock.key].flat().map(full).includes(hand.typeId)) return "locked";
    takeOne(player, hand.typeId); lit();
    sound(dim, "random.door_open", l, { pitch: 0.7 }); glow(dim, "minecraft:endrod", centre(l), 20, 1.5);
    system.runTimeout(() => { try { const now = dim.getBlock(l); lock.opens(now); now.setType("minecraft:air"); sound(dim, "beacon.activate", l); } catch (e) { warn(kind)(e); } }, 40);
    return "opened";
}
// the Victini locks whose ten minutes are over
export function darkenLocks() {
    for (const key of world.getDynamicPropertyIds()) {
        if (!key.startsWith("lm:lit:") || world.getAbsoluteTime() < readWorld(key, 0)) continue;
        const [, dim, place] = /^lm:lit:(\w+:\w+):(.+)$/.exec(key) ?? [], [x, y, z] = (place ?? "").split(",").map(Number);
        try {
            const block = world.getDimension(dim).getBlock({ x, y, z });
            if (!block) continue;   // not loaded: later
            if (block.typeId === `${NS}:victini_lock`) block.setPermutation(block.permutation.withState(`${NS}:activated`, false));
        } catch (e) { continue; }
        writeWorld(key, undefined);
    }
}

// --- the stakes and the shrines ----------------------------------------------------------------------------------------
const SEALS = { firescourge: ["chiyu", "Firescourge"], grasswither: ["wochien", "Grasswither"], groundblight: ["tinglu", "Groundblight"], icerend: ["chienpao", "Icerend"] };
const stakesOf = (player, kind) => { try { return Number(player.getDynamicProperty(`lm:stakes:${kind}`) ?? 0); } catch (e) { return 0; } };
const setStakes = (player, kind, n) => player.setDynamicProperty(`lm:stakes:${kind}`, n);
export function useStake(block, player) {
    const kind = /:(\w+)_stake$/.exec(block.typeId)[1], n = stakesOf(player, kind) + 1, l = block.location;
    setStakes(player, kind, n);
    block.setType("minecraft:air");
    player.onScreenDisplay.setActionBar(join("§6", tr("cbm.lm.seal", "The %1$s Seal Weakens. Progress: %2$s/8", SEALS[kind][1], n)));
    sound(block.dimension, "random.orb", l, { pitch: 1.5 }); glow(block.dimension, "minecraft:endrod", centre(l), 20, 1);
    return n;
}
export async function useShrine(block, player) {
    const kind = /:(\w+)_shrine$/.exec(block.typeId)[1], [call, seal] = SEALS[kind], have = stakesOf(player, kind), dim = block.dimension;
    if (have < 8) { player.onScreenDisplay.setActionBar(join("§6", tr("cbm.lm.shrine_needs", "You need to collect more power from %1$s stakes. Current progress: %2$s/8", seal, have))); return "needs"; }
    const part = state(block, "part") ?? 4, l = { x: block.location.x + 1 - (part % 3), y: block.location.y + 1 - Math.floor(part / 3), z: block.location.z };
    const key = `${dim.id}:${l.x},${l.y},${l.z}`;
    if (calling.has(key)) return "busy";
    calling.add(key);
    try {
        const came = await summon(dim, centre(l, 1), call, 50).catch((e) => { warn(call)(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent(call))); return "absent"; }
        setStakes(player, kind, have - 8);
        clearAbout(dim, l, [10, 10, 10], [block.typeId, "minecraft:bedrock"]);
        sound(dim, "mob.wither.spawn", l); glow(dim, "minecraft:soul_particle", centre(l), 40, 3);
        const shrine = keyed(`tile.${block.typeId}.name`, `${seal} Shrine`);
        player.sendMessage(came.shiny ? join("§6§l", tr("cbm.lm.shrine_shiny", "The %1$s has summoned a SHINY %2$s!", shrine, came.name)) : join("§4§l", tr("cbm.lm.shrine", "The %1$s has summoned a %2$s!", shrine, came.name)));
        return "called";
    } finally { calling.delete(key); }
}

// --- Snowpoint Temple's lights and statues ---------------------------------------------------------------------------
// CorrectRegiLightBlock: a player who steps on a light turns it on or off; a statue within ten blocks (three up or down)
// whose own lights that near are all on wakes, and three seconds later its Regi stands where it did
const STATUE = `${NS}:regi_statue`, LIGHT = `${NS}:correct_regi_light`, ABOUT = [10, 3, 10];
const REGIS = { regirock: ["regirock_tablet", "Regirock Tablet"], registeel: ["registeel_tablet", "Registeel Tablet"], regice: ["regice_tablet", "Regice Tablet"], regieleki: ["regieleki_tablet", "Regieleki Tablet"],
    regidrago: ["regidrago_tablet", "Regidrago Tablet"], regigigas: ["titan_core", "Titan Core"] };
function* foundAbout(dim, l, type) {
    const [rx, ry, rz] = ABOUT, volume = new BlockVolume({ x: l.x - rx, y: l.y - ry, z: l.z - rz }, { x: l.x + rx, y: l.y + ry, z: l.z + rz });
    for (const at of dim.getBlocks(volume, { includeTypes: [type] }, true).getBlockLocationIterator()) { const block = dim.getBlock(at); if (block) yield block; }
}
const waking = new Set();   // the statues about to
export function stepOnLight(block) {
    const dim = block.dimension, on = !state(block, "lit"), woken = [];
    block.setPermutation(block.permutation.withState(`${NS}:lit`, on));
    sound(dim, "random.click", block.location, { pitch: on ? 1.2 : 0.8 });
    for (const statue of [...foundAbout(dim, block.location, STATUE)]) {
        const lower = lowerOf(statue), regi = state(lower, "regi");
        // (one a closed world left awake is called again)
        if (waking.has(placeKey(lower)) || ![...foundAbout(dim, statue.location, LIGHT)].every((b) => state(b, "lit"))) continue;
        for (const half of [lower, lower.above()]) if (half?.typeId === STATUE) half.setPermutation(half.permutation.withState(`${NS}:activated`, true));
        sound(dim, "beacon.activate", lower.location, { pitch: 0.6 });
        system.runTimeout(() => wakeRegi(dim, lower.location, regi).catch(warn(regi)), 60);
        waking.add(placeKey(lower)); woken.push(regi);
    }
    return woken;
}
async function wakeRegi(dim, l, regi) {
    let block;
    try { block = dim.getBlock(l); } catch (e) { }
    if (!block) { system.runTimeout(() => wakeRegi(dim, l, regi).catch(warn(regi)), 20); return; }   // not loaded: later
    waking.delete(placeKey(block));
    if (block.typeId !== STATUE || !state(block, "activated")) return;
    const came = await summon(dim, centre(l, 0), regi, 70), [tablet, english] = REGIS[regi], far = (p) => Math.hypot(p.location.x - l.x, p.location.y - l.y, p.location.z - l.z);
    const near = world.getAllPlayers().filter((p) => p.dimension.id === dim.id).sort((a, b) => far(a) - far(b));
    for (const half of [block.above(), block]) if (half?.typeId === STATUE) half.setType("minecraft:air");
    sound(dim, "random.explode", l, { pitch: 0.8 }); glow(dim, "minecraft:totem_particle", centre(l, 1), 4, 2);
    if (near[0] && far(near[0]) <= 16) { give(near[0], new ItemStack(full(tablet), 1)); near[0].sendMessage(join("§a", received(itemText(full(tablet), english)))); }
    else dim.spawnItem(new ItemStack(full(tablet), 1), centre(l));
    for (const p of near) if (far(p) <= 10) p.sendMessage(came.shiny ? join("§6", tr("cbm.lm.awakened_shiny", "A shiny %1$s has awakened!", came.name)) : join("§d", tr("cbm.lm.awakened", "%1$s has awakened!", came.name)));
}

// What a player steps on: the lights and the plates are a sixteenth high, too thin for Bedrock to say that they are stepped
// on, so the block at each player's feet is looked at
const PLATE = `${NS}:sandstone_pressure_plate`, onPlate = new Map(), onLight = new Map();   // player's id -> where they stand on one
export function watchFeet() {
    const players = world.getAllPlayers(), ids = new Set(players.map((p) => p.id)), plates = [];
    for (const player of players) {
        const { x, y, z } = player.location;
        let block;
        if (y - Math.floor(y) < 0.1) try { block = player.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }); } catch (e) { }
        const id = block?.typeId, here = id === LIGHT || id === PLATE ? placeKey(block) : undefined, was = onPlate.get(player.id);
        // ShadowIchorBlock withers what stands in it
        try { if (inIchor(player) && !creative(player) && (player.getEffect("wither")?.duration ?? 0) < 40) player.addEffect("wither", 100); } catch (e) { }
        if (id === LIGHT) { if (onLight.get(player.id) !== here) stepOnLight(block); onLight.set(player.id, here); } else onLight.delete(player.id);
        if (id === PLATE) { if (was?.here !== here) stepOnPlate(block, true); onPlate.set(player.id, { here, block }); } else onPlate.delete(player.id);
        if (was && was.here !== onPlate.get(player.id)?.here) plates.push(was);
    }
    for (const [id, was] of onPlate) if (!ids.has(id)) { onPlate.delete(id); plates.push(was); }
    for (const id of onLight.keys()) if (!ids.has(id)) onLight.delete(id);
    for (const { here, block } of plates) try { if (![...onPlate.values()].some((o) => o.here === here) && block.typeId === PLATE) stepOnPlate(block, false); } catch (e) { }
}
const ICHOR = `${NS}:shadow_ichor_block`;
function inIchor(player) {
    const { x, y, z } = player.location, at = (dy) => player.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y + dy), z: Math.floor(z) })?.typeId;
    return at(0) === ICHOR || at(1) === ICHOR;
}
// SandstonePressurePlateBlock: a player on it, and the TNT under the sand it lies on goes off
export function stepOnPlate(block, on) {
    if (state(block, "powered") === on) return;
    block.setPermutation(block.permutation.withState(`${NS}:powered`, on));
    sound(block.dimension, on ? "click_on.stone_pressure_plate" : "click_off.stone_pressure_plate", block.location);
    if (!on && block.below()?.isAir) block.setType("minecraft:air");   // the sand it lay on fell in after the TNT
}

// Snowpoint Temple's two floors of buttons on the way to Registeel. Java's pistons are moved by a button two blocks over
// them, through the glass between (quasi-connectivity), which Bedrock's are not, so the block under the piston powers it
// for as long as the button is in. No press of theirs reaches the wires the floors feed, so here the ten buttons on tinted
// panes open the first, the wire under its wall fed for good, and the seven with nothing
// under them the second, whose door flies aside
const temples = [];
const floorKey = ({ dimId, origin: o }, floor) => `lm:floor:${dimId}:${o.x},${o.y},${o.z}:${floor}`;
const from = (o) => (x, y, z) => ({ x: o.x + x, y: o.y + y, z: o.z + z });
// (raised: built just now, its floors not begun)
export function addTemple(dim, origin, [sx, sy, sz], raised) {
    const temple = { dimId: dim.id, origin, last: { x: origin.x + sx, y: origin.y + sy, z: origin.z + sz } }, at = from(origin);
    if (raised) {
        for (const floor of Object.keys(FLOORS)) writeWorld(floorKey(temple, floor), undefined);
        for (const z of Object.values(GATES)) try {
            dim.fillBlocks(new BlockVolume(at(66, 28, z), at(82, 43, z)), GATE_STONE, { blockFilter: { includeTypes: ["minecraft:sticky_piston"] } });
            dim.fillBlocks(new BlockVolume(at(72, 32, z), at(76, 37, z)), GATE_STONE);
        } catch (e) { warn("a gate")(e); }
    }
    temples.push(temple);
}
// The gates at the two ends of the hall over them, which a button hidden in its wall opens for good: Java's are walls of
// pistons that Bedrock's timing leaves half open, so theirs are stone here and the gate goes at once
const GATES = { "75,34,35": 30, "73,34,81": 86 }, GATE_STONE = "minecraft:chiseled_stone_bricks";
const FLOORS = {
    14: { of: 10, right: (block) => block.below()?.typeId === "minecraft:light_gray_stained_glass", open: (dim, at) => dim.getBlock(at(116, 11, 69))?.setType("minecraft:redstone_block") },
    3: {
        of: 7, right: (block) => !!block.below(2)?.isAir,
        // (Bedrock's flying machines jam on one another here, so what is still in the way after five seconds goes)
        open: (dim, at) => {
            dim.getBlock(at(100, 0, 59))?.setType("minecraft:redstone_block");
            system.runTimeout(() => { try { dim.fillBlocks(new BlockVolume(at(122, 2, 61), at(124, 7, 65)), "minecraft:air"); } catch (e) { warn("a door")(e); } }, 100);
        },
    },
};
// The Hoopa Pyramid's machines, which Java drives by redstone that Bedrock's runs otherwise: the button at the top clears the
// way in, and the right lever of each of Hoopa's three questions (the Prison Bottle, Dark, the sixth generation) lets the
// minecart with the reward fall. Known by what stands about the block, so they need nothing remembered
const ENTRY = [32, 36, 27], ANSWERS = [[20, 10, 20], [21, 11, 19], [27, 10, 22]];
const about = (l, [x, y, z]) => from({ x: l.x - x, y: l.y - y, z: l.z - z });
const every = (dim, spots, type) => spots.every((s) => { try { return dim.getBlock(s)?.typeId === type; } catch (e) { return false; } });
function pyramidDoor(dim, l) {
    const at = about(l, ENTRY);
    if (!every(dim, [at(27, 35, 35), at(32, 35, 35), at(27, 37, 35), at(32, 37, 35)], "minecraft:sticky_piston")) return false;
    dim.fillBlocks(new BlockVolume(at(28, 35, 35), at(31, 37, 35)), "minecraft:air");
    sound(dim, "tile.piston.in", at(30, 36, 35));
    return true;
}
export function pullLever(block) {
    const l = block.location, dim = block.dimension;
    for (const answer of ANSWERS) {
        const at = about(l, answer), hatch = [11, 12, 13].flatMap((y) => [at(23, y, 17), at(24, y, 17)]);
        if (!every(dim, hatch, "minecraft:iron_trapdoor")) continue;
        if (!ANSWERS.every((a) => dim.getBlock(at(...a))?.permutation.getState("open_bit"))) return "waiting";
        dim.fillBlocks(new BlockVolume(at(23, 11, 17), at(24, 13, 17)), "minecraft:air");
        sound(dim, "open.iron_trapdoor", at(23, 11, 17));
        return "opened";
    }
    return undefined;
}
export function pushButton(block, player) {
    const l = block.location, dim = block.dimension;
    if (pyramidDoor(dim, l)) return "opened";
    const temple = temples.find((t) => t.dimId === dim.id && ["x", "y", "z"].every((k) => l[k] >= t.origin[k] && l[k] < t.last[k]));
    if (!temple) return undefined;
    const o = temple.origin, gate = GATES[`${l.x - o.x},${l.y - o.y},${l.z - o.z}`];
    if (gate) {
        if (dim.getBlock(from(o)(74, 34, gate))?.isAir) return "open";
        dim.fillBlocks(new BlockVolume(from(o)(73, 33, gate), from(o)(75, 36, gate)), "minecraft:air");
        sound(dim, "tile.piston.in", l); sound(dim, "random.door_open", l, { pitch: 0.5 });
        return "opened";
    }
    if (!block.permutation.matches(block.typeId, { facing_direction: 1 })) return undefined;
    const under = block.below(3), was = under?.permutation;
    if (/piston$/.test(block.below(2)?.typeId ?? "") && was && under.typeId !== "minecraft:redstone_block") {
        under.setType("minecraft:redstone_block");
        system.runTimeout(() => { try { dim.getBlock(under.location)?.setPermutation(was); } catch (e) { warn("a button")(e); } }, 20);
    }
    const floor = FLOORS[l.y - o.y];
    if (!floor?.right(block)) return "nothing";
    const key = floorKey(temple, l.y - o.y), found = readWorld(key, []), spot = `${l.x - o.x},${l.z - o.z}`;
    if (found.length >= floor.of) return "open";
    if (!found.includes(spot)) { found.push(spot); writeWorld(key, found); }
    player?.onScreenDisplay?.setActionBar(join("§b", tr("cbm.lm.floor", "Something moves under the floor. (%1$s/%2$s)", found.length, floor.of)));
    sound(dim, "chime.amethyst_block", l, { pitch: 0.6 + 0.08 * found.length });
    if (found.length < floor.of) return "found";
    floor.open(dim, from(o));
    sound(dim, "random.door_open", l, { pitch: 0.5 }); sound(dim, "beacon.activate", l);
    return "opened";
}

// --- a block two high (StatueBlock) -----------------------------------------------------------------------------------------
export function tallPlaced(block) {
    if (state(block, "half") !== "lower") return;
    const above = block.above();
    if (above?.typeId === block.typeId) return;
    if (!above?.isAir) { const id = block.typeId; block.setType("minecraft:air"); try { block.dimension.spawnItem(new ItemStack(id, 1), centre(block.location)); } catch (e) { } return; }
    above.setPermutation(block.permutation.withState(`${NS}:half`, "upper"));
}
export function tallGone(dim, l, id, half) { try { const block = dim.getBlock({ ...l, y: l.y + (half === "upper" ? -1 : 1) }); if (block?.typeId === id) block.setType("minecraft:air"); } catch (e) { } }

// --- the Tree of Life ---------------------------------------------------------------------------------------------------------
// AuroraEssenceBlock: an essence goes into a jar; sixteen in the X wake it, and a click then calls Xerneas out of the tree
const JARS = 16, AURORA = ["aurora_log", "aurora_wood", "aurora_x_log", "aurora_x_log_activated"].map((n) => `${NS}:${n}`);
export function useEssence(block, player) {
    if (inHand(player)?.typeId !== `${NS}:jar`) { player.onScreenDisplay.setActionBar(join("§9", tr("cbm.lm.essence_jar", "You need an empty jar to capture this aurora essence."))); return "jar"; }
    const { dimension: dim, location: l } = block;
    takeOne(player, `${NS}:jar`); give(player, new ItemStack(`${NS}:aurora_essence_jar`, 1));
    sound(dim, "bottle.fill", l, { pitch: 1.5 }); sound(dim, "chime.amethyst_block", l, { pitch: 1.4 });
    block.setType("minecraft:air");
    return "filled";
}
export async function useAuroraX(block, player) {
    const { dimension: dim, location: l } = block, key = `lm:jars:${placeKey(block)}`;
    if (block.typeId === `${NS}:aurora_x_log`) {
        const have = readWorld(key, 0), hand = inHand(player), jar = `${NS}:aurora_essence_jar`;
        const offered = (n) => player.onScreenDisplay.setActionBar(join("§d", tr("cbm.lm.jars", "%1$s/%2$s Aurora Essence Jars offered", n, JARS)));
        if (hand?.typeId !== jar) { offered(have); return "waits"; }
        const n = Math.min(hand.amount, JARS - have);
        if (!creative(player)) {
            const inv = bag(player), slot = player.selectedSlotIndex;
            if (hand.amount > n) { hand.amount -= n; inv.setItem(slot, hand); } else inv.setItem(slot, undefined);
            give(player, new ItemStack(`${NS}:jar`, n));
        }
        sound(dim, "respawn_anchor.charge", l, { pitch: 0.9 + n * 0.02 }); glow(dim, `${NS}:aurora_essence`, centre(l), 2, 1);
        if (have + n < JARS) { writeWorld(key, have + n); offered(have + n); return "offered"; }
        writeWorld(key, undefined);
        const side = block.permutation.getState("minecraft:cardinal_direction");
        block.setType(`${NS}:aurora_x_log_activated`);
        try { block.setPermutation(block.permutation.withState("minecraft:cardinal_direction", side)); } catch (e) { }
        player.onScreenDisplay.setActionBar(join("§d§l", tr("cbm.lm.aurora_wakes", "The aurora wood awakens.")));
        return "awake";
    }
    if (calling.has(key)) return "busy";
    calling.add(key);
    try {
        // Java rolls no shiny one and sets no IVs here (AuroraXLogActivatedBlock)
        const came = await ask("pokemon.spawn", { dimension: dim.id, location: centre(l, 1), properties: "xerneas level=70" }).catch((e) => { warn("xerneas")(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent("xerneas"))); return "absent"; }
        sound(dim, "chime.amethyst_block", l, { pitch: 0.7 }); sound(dim, "beacon.activate", l, { pitch: 1.3 }); glow(dim, `${NS}:aurora_essence`, centre(l, 1), 12, 5);
        clearAbout(dim, l, [50, 50, 50], AURORA);
        player.onScreenDisplay.setActionBar(join("§d§l", tr("cbm.lm.xerneas", "Xerneas answers the aurora.")));
        return "called";
    } finally { calling.delete(key); }
}

// --- the cocoons ---------------------------------------------------------------------------------------------------------------
// EternatusCocoonBlock: five hundred Galar Particles, as many at a click as the player carries, wake what lies in it
const PARTICLES = 500;
export async function useEternatusCocoon(block, player) {
    const [x, y, z] = ["x", "y", "z"].map((k) => state(block, k) ?? 1), l = block.location, dim = block.dimension, low = { x: l.x - x, y: l.y - y, z: l.z - z };
    const place = `${dim.id}:${low.x},${low.y},${low.z}`, key = `lm:particles:${place}`, particle = `${NS}:galar_particle`, inv = bag(player);
    if (calling.has(place)) return "busy";
    let have = readWorld(key, 0);
    if (have < PARTICLES) {
        const slots = Array.from({ length: inv.size }, (_, i) => i).filter((i) => inv.getItem(i)?.typeId === particle);
        if (!slots.length) { player.onScreenDisplay.setActionBar(join("§5", tr("cbm.lm.no_particles", "You don't have any galar particles"))); return "needs"; }
        for (const i of slots) {
            const stack = inv.getItem(i), taken = Math.min(PARTICLES - have, stack.amount);
            if (!taken) break;
            have += taken;
            if (creative(player)) continue;
            if (stack.amount > taken) { stack.amount -= taken; inv.setItem(i, stack); } else inv.setItem(i, undefined);
        }
        writeWorld(key, have);
        sound(dim, "respawn_anchor.charge", l, { pitch: 1.5 }); glow(dim, "minecraft:endrod", centre({ x: low.x + 1, y: low.y + 1, z: low.z + 1 }), 20, 4);
        if (have < PARTICLES) { player.onScreenDisplay.setActionBar(join("§5", tr("cbm.lm.particles", "%1$s/%2$s galar particles consumed", have, PARTICLES))); return "offered"; }
    }
    const spot = centre({ x: low.x + 1, y: low.y + 1, z: low.z + 1 }, 0);
    return hatch(place, dim, spot, "eternatus", player, () => {
        writeWorld(key, undefined);
        clearAbout(dim, { x: low.x + 1, y: low.y + 1, z: low.z + 1 }, [1, 1, 1], [block.typeId]);
    }, (shiny) => (shiny ? join("§6", tr("cbm.lm.eternatus_shiny", "Shiny Eternatus is here, brace yourself for annihilation")) : join("§5", tr("cbm.lm.eternatus", "Eternatus is here, brace yourself for annihilation"))));
}
async function hatch(place, dim, spot, call, player, clear, says) {
    calling.add(place);
    try {
        const came = await summon(dim, spot, call, 70).catch((e) => { warn(call)(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent(call))); return "absent"; }
        clear();
        sound(dim, "random.explode", spot, { pitch: 0.8 }); glow(dim, "minecraft:totem_particle", spot, 6, 3);
        player.sendMessage(says(came.shiny));
        return "called";
    } finally { calling.delete(place); }
}
// a block of two halves, gone; the one that was clicked may be either
function clearHalves(low) {
    const id = low.typeId;
    for (const half of [low.above(), low]) if (half?.typeId === id) half.setType("minecraft:air");
}
// YveltalCocoonBlock: sixteen Soul Jars, whose jars come back empty
export async function useYveltalCocoon(block, player) {
    const low = state(block, "half") === "upper" ? block.below() : block, dim = block.dimension, l = low.location, place = placeKey(low), key = `lm:souls:${place}`;
    if (calling.has(place)) return "busy";
    const hand = inHand(player), jar = `${NS}:soul_jar`;
    let have = readWorld(key, 0);
    const offered = () => player.onScreenDisplay.setActionBar(join("§4", tr("cbm.lm.souls", "%1$s/%2$s soul jars offered", have, JARS)));
    if (have < JARS) {
        if (hand?.typeId !== jar) { offered(); return "waits"; }
        const n = Math.min(hand.amount, JARS - have);
        if (!creative(player)) {
            const inv = bag(player), slot = player.selectedSlotIndex;
            if (hand.amount > n) { hand.amount -= n; inv.setItem(slot, hand); } else inv.setItem(slot, undefined);
            give(player, new ItemStack(`${NS}:jar`, n));
        }
        have += n; writeWorld(key, have); offered();
        sound(dim, "respawn_anchor.charge", l, { pitch: 0.9 + n * 0.02 }); glow(dim, "minecraft:soul_particle", centre(l, 1), 12, 2);
        if (have < JARS) return "offered";
    }
    return hatch(place, dim, centre(l, 1), "yveltal", player, () => {
        writeWorld(key, undefined);
        clearHalves(low);
    }, (shiny) => (shiny ? join("§6", tr("cbm.lm.yveltal_shiny", "Shiny Yveltal has awakened, the harbinger of destruction!")) : join("§c", tr("cbm.lm.yveltal", "Yveltal has awakened, the harbinger of destruction!"))));
}

// IlexShrineBlock: a GS Ball calls Celebi, and the shrine crumbles
const GS_BALLS = [`${NS}:gs_ball`, "mythsandlegends:gs_ball"];
export async function useIlex(block, player) {
    const low = state(block, "half") === "upper" ? block.below() : block, dim = block.dimension, spot = centre(low.location, 1), place = placeKey(low), hand = inHand(player);
    if (calling.has(place)) return "busy";
    if (!GS_BALLS.includes(hand?.typeId)) { player.onScreenDisplay.setActionBar(join("§2", tr("cbm.lm.ilex", "This ancient Ilex Shrine seems to be awaiting a special pokeball..."))); return "waits"; }
    calling.add(place);
    try {
        const came = await summon(dim, centre(low.location, 2.2), "celebi", 40).catch((e) => { warn("celebi")(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent("celebi"))); return "absent"; }
        clearHalves(low);
        const left = inHand(player);
        if (!creative(player) && left?.typeId === hand.typeId) { const n = left.amount - 1; if (n) left.amount = n; bag(player).setItem(player.selectedSlotIndex, n ? left : undefined); }
        sound(dim, "random.levelup", spot); glow(dim, "minecraft:villager_happy", spot, 50, 1);
        player.sendMessage(came.shiny ? join("§6", tr("cbm.lm.celebi_shiny", "The Ilex Shrine crumbles as a SHINY Celebi emerges from the flow of time!"))
            : join("§2", tr("cbm.lm.celebi", "The Ilex Shrine crumbles as Celebi emerges from the flow of time!")));
        return "called";
    } finally { calling.delete(place); }
}

// --- what lies about to be gathered -------------------------------------------------------------------------------------------
// RestlessSoulBlock: a soul goes into a jar
export function useSoul(block, player) {
    if (inHand(player)?.typeId !== `${NS}:jar`) { player.onScreenDisplay.setActionBar(join("§7", tr("cbm.lm.soul_jar", "You need an empty jar to capture this soul."))); return "jar"; }
    const { dimension: dim, location: l } = block;
    takeOne(player, `${NS}:jar`); give(player, new ItemStack(`${NS}:soul_jar`, 1));
    sound(dim, "bottle.fill", l, { pitch: 1.35 }); sound(dim, "particle.soul_escape", l, { pitch: 0.8 });
    block.setType("minecraft:air");
    return "filled";
}
export function soulDrifts(block) {
    const l = block.location, near = (spread, up) => ({ x: l.x + 0.5 + (Math.random() - 0.5) * spread, y: l.y + 0.1 + Math.random() * up, z: l.z + 0.5 + (Math.random() - 0.5) * spread });
    for (const [id, chance, spread, up] of [["minecraft:blue_flame_particle", 0.85, 0.3, 1.8], ["minecraft:sculk_soul_particle", 0.35, 0.5, 1.6], ["minecraft:soul_particle", 0.18, 0.2, 1.2]])
        if (Math.random() < chance) try { block.dimension.spawnParticle(id, near(spread, up), drift()); } catch (e) { }
}
// FootprintTracker: fifty of a kind, and the Pokemon that left them comes, with what Keldeo's curry is cooked from
const GATHERED = 50, PRINTS = {
    terrakion: ["Terrakion", ["special_spices", "Special Spices"]], cobalion: ["Cobalion", ["special_meat_chunks", "Special Meat Chunks"]],
    virizion: ["Virizion", ["special_leafy_greens", "Special Leafy Greens"]],
};
const gathered = (player, kind) => { try { return Number(player.getDynamicProperty(`lm:found:${kind}`) ?? 0); } catch (e) { return 0; } };
async function gather(player, kind, call, level, progress, complete, gives) {
    const n = Math.min(GATHERED, gathered(player, kind) + 1), dim = player.dimension;
    player.onScreenDisplay.setActionBar(progress(n));
    if (n < GATHERED) { player.setDynamicProperty(`lm:found:${kind}`, n); return n; }
    player.setDynamicProperty(`lm:found:${kind}`, GATHERED - 1);   // until it is here
    const spot = { ...player.location }, came = await summon(dim, spot, call, level).catch((e) => { warn(call)(e); return undefined; });
    if (!came) { player.sendMessage(join("§c", absent(call))); return "absent"; }
    player.setDynamicProperty(`lm:found:${kind}`, 0);
    glow(dim, "minecraft:totem_particle", spot, 4, 2); sound(dim, "random.levelup", spot);
    player.sendMessage(complete(came));
    if (gives) {
        give(player, new ItemStack(full(gives[0]), 1));
        player.sendMessage(join("§a", tr("cbm.lm.ingredient", "You received a special ingredient from %1$s!", came.name), " §7", itemText(full(gives[0]), gives[1])));
    }
    return "called";
}
export function useFootprints(block, player) {
    const kind = /:(\w+)_footprints$/.exec(block.typeId)[1], [english, gives] = PRINTS[kind], name = nameOf(kind) ?? english;
    block.setType("minecraft:air");
    sound(player.dimension, "random.orb", block.location, { pitch: 1.5 });
    return gather(player, kind, kind, 40, (n) => join("§6", tr("cbm.lm.footprints", "%1$s/%2$s %3$s footprints found", n, GATHERED, name)),
        (came) => join("§6", tr("cbm.lm.footprints_all", "You have collected all %1$s footprints!", name), " ", came.shiny ? "§e§l" : "§a", appears(came)), gives);
}
// CosmicDustBlock: the End's dust, into a Cosmic Catalyst
export function useDust(block, player) {
    if (inHand(player)?.typeId !== `${NS}:cosmic_bag`) { player.onScreenDisplay.setActionBar(join("§5", tr("cbm.lm.dust_needs", "You need a Cosmic Catalyst to collect this cosmic dust."))); return "needs"; }
    const l = block.location;
    block.setType("minecraft:air");
    sound(player.dimension, "chime.amethyst_block", l, { pitch: 1.2 }); sound(player.dimension, "random.orb", l, { pitch: 1.5, volume: 0.4 });
    return gather(player, "cosmic_dust", "cosmog", 5, (n) => join("§d", tr("cbm.lm.dust", "%1$s/%2$s Cosmic Dust particles collected", n, GATHERED)),
        (came) => join("§d", tr("cbm.lm.dust_all", "You have collected all Cosmic Dust particles! A Cosmog has emerged from the void!"), ...(came.shiny ? [" §e§l", appears(came)] : [])));
}
// KeldeoDangoItem: the Curry of Justice, cooked in a Campfire Pot from the three's ingredients
export const isCurry = (id) => id === `${NS}:curry_of_justice`;
export async function useCurry(player) {
    if (pouring.has(player.id)) return undefined;
    const look = player.getViewDirection(), dim = player.dimension, spot = { x: player.location.x + look.x * 3, y: player.location.y + 1, z: player.location.z + look.z * 3 };
    pouring.add(player.id);
    try {
        const came = await summon(dim, spot, "keldeo", 50, Math.random, " moves=secretsword,calmmind,surf,lowkick").catch((e) => { warn("keldeo")(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent("keldeo"))); return "absent"; }
        takeOne(player, `${NS}:curry_of_justice`);
        sound(dim, "random.levelup", spot); glow(dim, "minecraft:water_splash_particle", spot, 30, 2);
        player.sendMessage(join("§b§l", came.shiny ? tr("cbm.lm.keldeo_shiny", "The Curry of Justice tasted amazingly!") : tr("cbm.lm.keldeo", "The Curry of Justice tasted great!"), came.shiny ? " §6§l" : " §9§l", appears(came)));
        return "called";
    } finally { pouring.delete(player.id); }
}

// --- the Suitcase, which has the trade of Java's Entrepreneur a player needs for the Latias and Latios treats --------------
const PRICE = [["minecraft:emerald", 32], ["cobblemon:relic_coin", 32]];
export function useSuitcase(block, player) {
    const inv = bag(player), slots = Array.from({ length: inv?.size ?? 0 }, (_, i) => i), count = (id) => slots.reduce((n, i) => { const s = inv.getItem(i); return n + (s?.typeId === id ? s.amount : 0); }, 0);
    if (!creative(player) && PRICE.some(([id, n]) => count(id) < n)) {
        player.onScreenDisplay.setActionBar(join("§e", tr("cbm.lm.suitcase", "A Poketreat Box costs 32 Emeralds and 32 Relic Coins.")));
        return "price";
    }
    if (!creative(player)) for (const [id, n] of PRICE) for (let left = n, i = 0; left > 0 && i < inv.size; i++) {
        const stack = inv.getItem(i);
        if (stack?.typeId !== id) continue;
        const taken = Math.min(left, stack.amount);
        left -= taken;
        if (stack.amount > taken) { stack.amount -= taken; inv.setItem(i, stack); } else inv.setItem(i, undefined);
    }
    give(player, new ItemStack(`${NS}:poketreat_box`, 1));
    sound(block.dimension, "random.levelup", block.location, { pitch: 1.4 });
    player.sendMessage(join("§a", received(itemText(`${NS}:poketreat_box`, "Poketreat Box"))));
    return "sold";
}

// --- the Meloetta Jukebox -----------------------------------------------------------------------------------------------
const DISCS = ["minecraft:music_disc_pigstep", "minecraft:music_disc_5", "minecraft:music_disc_creator", "minecraft:music_disc_relic"];
export function useJukebox(block, player) {
    if (inHand(player)?.typeId !== `${NS}:disc_of_the_first_song`) return "silent";
    const dim = block.dimension, l = block.location, key = placeKey(block), found = new Map();
    if (calling.has(key)) return "busy";
    const near = dim.getBlocks(new BlockVolume({ x: l.x - 20, y: Math.max(dim.heightRange.min, l.y - 20), z: l.z - 20 }, { x: l.x + 20, y: Math.min(dim.heightRange.max - 1, l.y + 20), z: l.z + 20 }), { includeTypes: ["minecraft:jukebox"] }, true);
    for (const at of near.getBlockLocationIterator()) {
        let disc;
        try { disc = dim.getBlock(at)?.getComponent("minecraft:record_player")?.getRecord()?.typeId; } catch (e) { }
        if (DISCS.includes(disc) && !found.has(disc)) found.set(disc, at);
    }
    if (found.size < DISCS.length) { player.onScreenDisplay.setActionBar(join("§7", tr("cbm.lm.jukebox_needs", "The melodies seem incomplete... You need Pigstep, 5, Creator and Relic in nearby jukeboxes."))); return "needs"; }
    calling.add(key);
    takeOne(player, `${NS}:disc_of_the_first_song`);
    for (let n = 0; n < 80; n += 5) system.runTimeout(() => {
        for (const at of found.values()) glow(dim, "minecraft:note_particle", centre(at, 1.1), 2, 0.6);
        const share = n / 80;
        for (const at of found.values()) glow(dim, "minecraft:endrod", { x: at.x + (l.x - at.x) * share + 0.5, y: at.y + (l.y + 0.7 - at.y) * share + 0.5, z: at.z + (l.z - at.z) * share + 0.5 }, 3, 0.3);
        sound(dim, "note.harp", l, { pitch: 1 + share / 2, volume: 0.5 });
    }, n + 1);
    system.runTimeout(async () => {
        try {
            for (const at of found.values()) try { dim.getBlock(at)?.getComponent("minecraft:record_player")?.setRecord(undefined); } catch (e) { warn("jukebox")(e); }
            const spot = centre(l, 6), came = await summon(dim, spot, "meloetta", 50);
            sound(dim, "random.levelup", l, { pitch: 1.2 }); glow(dim, "minecraft:totem_particle", centre(l, 1.2), 4, 2);
            try { world.getEntity(came.entity)?.addEffect("slow_falling", 80, { showParticles: false }); } catch (e) { }
            if (player.isValid) player.sendMessage(came.shiny ? join("§6§l", tr("cbm.lm.meloetta_shiny", "The aria sparkles! A SHINY %1$s appears!", came.name)) : join("§d§l", tr("cbm.lm.meloetta", "The aria takes form... %1$s appears!", came.name)));
        } catch (e) { warn("meloetta")(e); } finally { calling.delete(key); }
    }, 81);
    return "playing";
}

// --- the Sanctuary -------------------------------------------------------------------------------------------------------
// [dimension, x, y, z, its reach across, its reach up and down, 1 while it is active] of each lower half in the world
const SANCTUARIES = "lm:sanctuaries";
let sanctuaries;
export const allSanctuaries = () => (sanctuaries ??= readWorld(SANCTUARIES, []));
const saveSanctuaries = () => writeWorld(SANCTUARIES, sanctuaries);
export function addSanctuary(dimId, l, across = 50, up = 50, active = true) {
    const rest = allSanctuaries().filter((s) => !(s[0] === dimId && s[1] === l.x && s[2] === l.y && s[3] === l.z));
    sanctuaries = [...rest, [dimId, l.x, l.y, l.z, across, up, active ? 1 : 0]]; saveSanctuaries();
}
export function guarded(dimId, l) {
    return allSanctuaries().some(([dim, x, y, z, across, up, on]) => on && dim === dimId && Math.abs(l.y - y) <= up && Math.hypot(l.x - x, l.z - z) <= across);
}
const lowerOf = (block) => (state(block, "half") === "upper" ? block.below() : block);
export function useSanctuary(block, player) {
    const lower = lowerOf(block), dim = block.dimension, l = lower.location;
    let entry = allSanctuaries().find((s) => s[0] === dim.id && s[1] === l.x && s[2] === l.y && s[3] === l.z);
    if (!entry) { addSanctuary(dim.id, l, 50, 50, state(lower, "active")); entry = sanctuaries[sanctuaries.length - 1]; }
    const on = !entry[6];
    entry[6] = on ? 1 : 0; saveSanctuaries();
    for (const half of [lower, lower.above()]) if (half?.typeId === block.typeId) half.setPermutation(half.permutation.withState(`${NS}:active`, on));
    sound(dim, on ? "beacon.activate" : "beacon.deactivate", l); glow(dim, on ? "minecraft:endrod" : "minecraft:basic_smoke_particle", centre(l, 1), 40, 6);
    player.onScreenDisplay.setActionBar(on ? join("§a", tr("cbm.lm.sanctuary_on", "The Sanctuary has been activated. Area is now protected.")) : join("§e", tr("cbm.lm.sanctuary_off", "The Sanctuary has been deactivated. Area protection removed.")));
    return on;
}
// one placed by hand: its upper half goes on, or it goes back when there is no room
export function sanctuaryPlaced(block) {
    if (state(block, "half") !== "lower") return;
    const above = block.above();
    if (!above?.isAir) { block.setType("minecraft:air"); return; }
    above.setPermutation(block.permutation.withState(`${NS}:half`, "upper"));
    addSanctuary(block.dimension.id, block.location);
}
export function sanctuaryGone(dim, l, half) {
    const lower = half === "upper" ? { ...l, y: l.y - 1 } : l, other = half === "upper" ? lower : { ...l, y: l.y + 1 };
    try { const block = dim.getBlock(other); if (block?.typeId === `${NS}:sanctuary_block`) block.setType("minecraft:air"); } catch (e) { }
    sanctuaries = allSanctuaries().filter((s) => !(s[0] === dim.id && s[1] === lower.x && s[2] === lower.y && s[3] === lower.z)); saveSanctuaries();
}

// --- the urns -----------------------------------------------------------------------------------------------------------
const URNS = {
    [`${NS}:urn_of_embers`]: { type: "fire", call: "moltres", gives: ["molten_stone", "Molten Stone"], colour: "§c" },
    [`${NS}:urn_of_storms`]: { type: "electric", call: "zapdos", gives: ["zap_stone", "Zap Stone"], colour: "§e" },
    [`${NS}:urn_of_frost`]: { type: "ice", call: "articuno", gives: ["arctic_stone", "Arctic Stone"], colour: "§b" },
};
const URN_NEEDS = 50, URN_PROGRESS = "lm:progress";
const progressOf = (stack) => { try { return Number(stack.getDynamicProperty(URN_PROGRESS) ?? 0); } catch (e) { return 0; } };
// a wild Pokemon knocked out in a battle charges the first urn of its type each player within 32 blocks carries
export function chargeUrns({ dim, at, types, species: id, name }) {
    for (const player of world.getAllPlayers()) {
        const p = player.location;
        if (player.dimension.id !== dim.id || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > 32) continue;
        const inv = bag(player);
        for (let slot = 0; inv && slot < inv.size; slot++) {
            const stack = inv.getItem(slot), urn = URNS[stack?.typeId];
            if (!urn || !types.includes(urn.type) || progressOf(stack) >= URN_NEEDS) continue;
            const n = progressOf(stack) + 1;
            stack.setDynamicProperty(URN_PROGRESS, n);
            stack.setLore([`§7${n}/${URN_NEEDS}`]);
            inv.setItem(slot, stack);
            player.onScreenDisplay.setActionBar(join(urn.colour, tr("cbm.lm.urn_absorbs", "Your urn absorbs energy from %1$s! Progress: %2$s/%3$s", keyed(`entity.${id}.name`, name), n, URN_NEEDS)));
            if (n >= URN_NEEDS) player.sendMessage(join("§a", tr("cbm.lm.urn_full", "Your urn is now fully charged! Right-click again to summon a legendary Pokémon!")));
            break;
        }
    }
}
const pouring = new Set();
export async function useUrn(player) {
    const stack = inHand(player), urn = URNS[stack?.typeId], dim = player.dimension;
    if (!urn || pouring.has(player.id)) return undefined;
    if (progressOf(stack) < URN_NEEDS) { player.onScreenDisplay.setActionBar(join(urn.colour, tr("cbm.lm.urn_progress", "Progress: %1$s/%2$s", progressOf(stack), URN_NEEDS))); return "charging"; }
    const look = player.getViewDirection(), spot = { x: player.location.x + look.x * 3, y: player.location.y + 1, z: player.location.z + look.z * 3 };
    pouring.add(player.id);
    try {
        const came = await summon(dim, spot, urn.call, 40).catch((e) => { warn(urn.call)(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent(urn.call))); return "absent"; }
        takeOne(player, stack.typeId);
        sound(dim, "ambient.weather.thunder", spot); glow(dim, "minecraft:totem_particle", spot, 4, 2);
        player.sendMessage(came.shiny ? join("§6§l", tr("cbm.lm.urn_shiny", "The power of the urn summons a SHINY %1$s!", came.name)) : join(urn.colour, "§l", tr("cbm.lm.urn", "The power of the urn summons %1$s!", came.name)));
        give(player, new ItemStack(full(urn.gives[0]), 1));
        player.sendMessage(join("§a", received(itemText(full(urn.gives[0]), urn.gives[1]))));
        return "called";
    } finally { pouring.delete(player.id); }
}
export const isUrn = (id) => id in URNS;

// --- the lakes' Proofs of Conquest, which call the lake's guardian (ProofOfConquestUItem, -AItem, -MItem) ----------------------
const PROOFS = {
    [`${NS}:proof_of_conquest_u`]: { call: "uxie", gives: ["uxie_claw", "Uxie Claw"], colour: "§6",
        says: (shiny) => (shiny ? tr("cbm.lm.uxie_shiny", "The Proof of Conquest radiates infinite knowledge!") : tr("cbm.lm.uxie", "The Proof of Conquest glows with ancient wisdom!")) },
    [`${NS}:proof_of_conquest_a`]: { call: "azelf", gives: ["azelf_fang", "Azelf Fang"], colour: "§9",
        says: (shiny) => (shiny ? tr("cbm.lm.azelf_shiny", "The Proof of Conquest blazes with determination!") : tr("cbm.lm.azelf", "The Proof of Conquest surges with willpower!")) },
    [`${NS}:proof_of_conquest_m`]: { call: "mesprit", gives: ["mesprit_plume", "Mesprit Plume"], colour: "§d",
        says: (shiny) => (shiny ? tr("cbm.lm.mesprit_shiny", "The Proof of Conquest overflows with psychic energy!") : tr("cbm.lm.mesprit", "The Proof of Conquest resonates with emotion!")) },
};
export const isProof = (id) => id in PROOFS;
export async function useProof(player) {
    const stack = inHand(player), proof = PROOFS[stack?.typeId], dim = player.dimension;
    if (!proof || pouring.has(player.id)) return undefined;
    const look = player.getViewDirection(), spot = { x: player.location.x + look.x * 3, y: player.location.y + 1, z: player.location.z + look.z * 3 };
    pouring.add(player.id);
    try {
        const came = await summon(dim, spot, proof.call, 50).catch((e) => { warn(proof.call)(e); return undefined; });
        if (!came) { player.sendMessage(join("§c", absent(proof.call))); return "absent"; }
        takeOne(player, stack.typeId);
        sound(dim, "random.totem", spot, { pitch: 1.2 }); glow(dim, "minecraft:totem_particle", spot, 4, 2);
        player.sendMessage(join("§e§l", proof.says(came.shiny), " ", came.shiny ? "§6§l" : `${proof.colour}§l`, appears(came)));
        give(player, new ItemStack(full(proof.gives[0]), 1));
        player.sendMessage(join(proof.colour, "§o", received(itemText(full(proof.gives[0]), proof.gives[1]))));
        return "called";
    } finally { pouring.delete(player.id); }
}

// RedChainItem: a Fragmented Red Chain is made whole with Origin Ingots, ten of them, which Java's anvil does
export const isBrokenChain = (id) => id === `${NS}:fragmented_red_chain`;
export function mendChain(player) {
    const inv = bag(player), slot = player.selectedSlotIndex, chain = inHand(player);
    let have = Number(chain?.getDynamicProperty(URN_PROGRESS) ?? 0), used = 0;
    for (let i = 0; i < inv.size && have < 10; i++) {
        const stack = inv.getItem(i);
        if (stack?.typeId !== `${NS}:origin_ingot`) continue;
        const taken = Math.min(10 - have, stack.amount);
        have += taken; used += taken;
        if (stack.amount > taken) { stack.amount -= taken; inv.setItem(i, stack); } else inv.setItem(i, undefined);
    }
    if (used) sound(player.dimension, "random.anvil_use", player.location);
    if (have >= 10) { inv.setItem(slot, new ItemStack(`${NS}:red_chain`, 1)); return "whole"; }
    if (used) { chain.setDynamicProperty(URN_PROGRESS, have); chain.setLore([`§7${have}/10`]); inv.setItem(slot, chain); }
    player.onScreenDisplay.setActionBar(join("§c", tr("cbm.lm.chain", "Origin Ingots mend the chain: %1$s/10", have)));
    return used ? "mended" : "broken";
}

// --- the shards ----------------------------------------------------------------------------------------------------------
// what a dragon slain drops (cobblemon_drops/species_additions), each shard at its own chance
export function shardsOf(id, rand = Math.random) {
    const name = id.replace(/^cobblemon:(p\d{4}_)?/, "");
    return Object.entries(LM_SHARDS[name] ?? {}).filter(([, pct]) => rand() * 100 < pct).map(([item]) => `${NS}:${item}`);
}
// a Warden or a Wither drops one or the other
export const bossShard = (id, rand = Math.random) => (id === "minecraft:warden" || id === "minecraft:wither" ? `${NS}:${rand() < 0.5 ? "lightstone_shard" : "darkstone_shard"}` : undefined);

// --- the furniture ------------------------------------------------------------------------------------------------------
// RedCouchBlock.resolvePart: a couch with another of its facing on both its sides is a middle, with one on one side an end
const CCW = { north: [-1, 0], west: [0, 1], south: [1, 0], east: [0, -1] };
export function fitCouch(block) {
    if (block?.typeId !== `${NS}:red_couch`) return;
    const side = block.permutation.getState("minecraft:cardinal_direction"), [dx, dz] = CCW[side], l = block.location;
    const same = (sign) => { try { const b = block.dimension.getBlock({ x: l.x + dx * sign, y: l.y, z: l.z + dz * sign }); return b?.typeId === block.typeId && b.permutation.getState("minecraft:cardinal_direction") === side; } catch (e) { return false; } };
    const left = same(1), right = same(-1), part = left && right ? "center" : right ? "left" : left ? "right" : "single";
    if (state(block, "part") !== part) block.setPermutation(block.permutation.withState(`${NS}:part`, part));
}
export function fitCouchesAbout(dim, l) { for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) try { fitCouch(dim.getBlock({ x: l.x + dx, y: l.y, z: l.z + dz })); } catch (e) { } }
const SEAT = `${NS}:seat`, FACING_YAW = { south: 0, west: 90, north: 180, east: -90 };
const seatIn = (dim, l) => { try { return dim.getEntities({ type: SEAT, location: centre(l, 0.2), maxDistance: 0.6 })[0]; } catch (e) { return undefined; } };
const riders = (seat) => { try { return seat.getComponent("minecraft:rideable")?.getRiders() ?? []; } catch (e) { return []; } };
export function sit(block, player) {
    if (player.isSneaking || player.getComponent("minecraft:riding")?.entityRidingOn || inHand(player)?.typeId === block.typeId) return false;
    const old = seatIn(block.dimension, block.location);
    if (old && riders(old).length) return false;
    const seat = old ?? block.dimension.spawnEntity(SEAT, centre(block.location, block.typeId.endsWith("stool") ? 0.25 : 0.1));
    let side; try { side = block.permutation.getState("minecraft:cardinal_direction"); } catch (e) { }
    if (side) try { seat.setRotation({ x: 0, y: FACING_YAW[side] }); } catch (e) { }
    if (seat.getComponent("minecraft:rideable")?.addRider(player)) return true;
    seat.remove();
    return false;
}
// seats nobody sits on, or whose block is gone
export function sweepSeats() {
    for (const id of new Set(world.getAllPlayers().map((p) => p.dimension.id))) for (const seat of world.getDimension(id).getEntities({ type: SEAT })) {
        let block; try { block = seat.dimension.getBlock(seat.location); } catch (e) { continue; }
        if (!riders(seat).length || (block && !/:(red_couch|stool)$/.test(block.typeId))) seat.remove();
    }
}

// a click on any of the blocks above (the legendarymonuments:monument component)
export function useMonument(block, player) {
    const id = block.typeId;
    if (id.endsWith("_pedestal")) return usePedestal(block, player);
    if (id.endsWith("_lock")) return useLock(block, player);
    if (id.endsWith("ilex_shrine")) return useIlex(block, player);
    if (id.endsWith("_shrine")) return useShrine(block, player);
    if (id.endsWith("_stake")) return useStake(block, player);
    if (id.endsWith("jukebox")) return useJukebox(block, player);
    if (id.endsWith("sanctuary_block")) return useSanctuary(block, player);
    if (id.endsWith("aurora_essence")) return useEssence(block, player);
    if (id.includes(":aurora_x_log")) return useAuroraX(block, player);
    if (id.endsWith("suitcase_block")) return useSuitcase(block, player);
    if (id.endsWith("eternatus_cocoon")) return useEternatusCocoon(block, player);
    if (id.endsWith("yveltal_cocoon")) return useYveltalCocoon(block, player);
    if (id.endsWith("restless_soul")) return useSoul(block, player);
    if (id.endsWith("_footprints")) return useFootprints(block, player);
    if (id.endsWith("cosmic_dust_block")) return useDust(block, player);
    return undefined;
}
