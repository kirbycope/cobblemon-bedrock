// Terastallization, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck
// for who may use it (a Tera Orb with charge left or an Omni Ring, anywhere in the inventory, Bedrock having no accessory
// slots), CobbleEvents for what it looks like and costs (terrastallizationUsed, healedPokemons, dropShardPokemon), its
// Tera Shards and Tera Pouches. What Terastallizing does in battle (the one type, the STAB, the 60 power floor, Tera
// Blast, the type lock) is Cobblemon's own (scripts/gimmicks.js), keyed by the Pokemon's Tera Type, which is Cobblemon's
// own data too: this offers the button (battle.gimmicks), Terastallizes the Pokemon (battle.before_moves' state effect)
// and puts on its look: the crystals for play_tera's three seconds, then its Tera hat and crystal colour, through the
// properties every Pokemon carries for them (cobblemon:tera, tera_rgb and tera_play), which the core takes off again.
import { system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { TERA_TYPES, TERA_SHARDS, TERA_ORB, OMNI_RINGS, TERA_POUCHES, POUCH_SLOTS, TERA_TINT, SHARDS_REQUIRED, SHARD_DROP_RATE, STELLAR_DROP_RATE,
    TERA_TEXT } from "./tera_data.js";
import { carried, carries, putBack, cap, particle, sound } from "./util.js";
import { tr, keyed, join, pokemonText } from "./text.js";

const TERA_PROP = "cobblemon:tera", TINT_PROP = "cobblemon:tera_rgb", PLAY_PROP = "cobblemon:tera_play";
const RINGS = new Set(OMNI_RINGS), POUCHES = new Set(TERA_POUCHES), POUCH_DATA = "mega_showdown:tera_pouch";
export const TERAPAGOS = "cobblemon:p1024_terapagos";
export const isTeraShard = (id) => !!TERA_SHARDS[id];
export const isTeraPouch = (id) => POUCHES.has(id);
export const TERA_SHARD_IDS = Object.keys(TERA_SHARDS);

// --- who may Terastallize ---------------------------------------------------------------------------------------------
// AccessoriesUtils.findFirstItemWithTag(TERA_ORB): the first Tera Orb carried, with where it is
function teraOrb(player) { return carried(player).find(([, , it]) => it.typeId === TERA_ORB) ?? null; }
function orbDamage(item) { try { return item.getComponent("minecraft:durability")?.damage ?? 0; } catch (e) { return 0; } }
// GimmickTurnCheck.hasGimmick(TERASTALLIZATION): an Omni Ring, or a Tera Orb whose damage is under 100; a Terapagos in
// the party (PlayerUtils.hasPokemon) keeps it full
export function hasTeraOrb(player, hasTerapagos) {
    if (carries(player, RINGS)) return true;
    const orb = teraOrb(player);
    if (orb && hasTerapagos) rechargeTeraOrb(player);
    return !!orb && (hasTerapagos || orbDamage(orb[2]) < 100);
}
// the Tera Orb's ten uses: each Terastallization adds 10 damage (an Omni Ring's holder spends nothing)
export function spendOrb(player, hasTerapagos) {
    if (carries(player, RINGS) || hasTerapagos) return;
    const orb = teraOrb(player);
    if (!orb) return;
    try { const d = orb[2].getComponent("minecraft:durability"); d.damage = Math.min(d.maxDurability, d.damage + 10); putBack(orb[0], orb[1], orb[2]); } catch (e) { }
}
// healedPokemons: a full heal (a Healing Machine, a party heal) charges the Tera Orb again (party.healed)
export function rechargeTeraOrb(player) {
    const orb = teraOrb(player);
    if (!orb || !orbDamage(orb[2])) return;
    try { orb[2].getComponent("minecraft:durability").damage = 0; putBack(orb[0], orb[1], orb[2]); } catch (e) { }
}

// canTerastallize (battle-actions.ts): not Terastallized or Dynamaxed already, not with a Z-Crystal held or a Mega
// Evolution it could take, and only with the Orb's charge or an Omni Ring
export function canTera(p, player, { zCrystal, megaPossible, hasTerapagos }) {
    if (!p || p.hp <= 0 || p.tera || p.dynamaxed || zCrystal || megaPossible) return false;
    return TERA_TYPES.includes(p.teraType) && hasTeraOrb(player, hasTerapagos);
}

// --- Terastallizing ---------------------------------------------------------------------------------------------------
// pokemon.terastallize: the state for the battle, the line, the Orb's charge, and the look (the tera_init effect's
// particle and sound at once, the crystals for 3 seconds, the hat and crystal colour from 1.5 seconds)
export function teraEffects(p, player, hasTerapagos) {
    const type = p.teraType;
    spendOrb(player, hasTerapagos);
    teraLook(p.entity, p.species, type, true);
    return [{ state: { pokemon: p.entity, tera: type, keep: true } },
        { say: join("§d", tr("cobblemon.battle.terastallize", TERA_TEXT.terastallize, pokemonText(p), keyed(`cobblemon.type.${type}`, cap(type)))) }];
}
// TeraHatsLayer and the crystal shader leave Terapagos as it is
export function teraLook(entity, species, type, play) {
    if (!entity?.isValid || species === TERAPAGOS) return;
    const n = TERA_TYPES.indexOf(type) + 1;
    if (!play) { setLook(entity, n, type); return; }
    try { entity.setProperty(PLAY_PROP, true); } catch (e) { }
    particle(entity, `cobblemon:tera_event_${type}`);
    sound(entity, "mega_showdown.terastallization", { volume: 0.4, pitch: 0.95 });
    system.runTimeout(() => setLook(entity, n, type), 30);
    system.runTimeout(() => { try { if (entity.isValid) entity.setProperty(PLAY_PROP, false); } catch (e) { } }, 60);
}
function setLook(entity, n, type) {
    try { if (!entity.isValid) return; entity.setProperty(TINT_PROP, TERA_TINT[type] ?? 0xffffff); entity.setProperty(TERA_PROP, n); } catch (e) { }
}
// the look off (the core takes it off at a faint and at the battle's end; this is the test command's)
export function clearTeraLook(entity) {
    try { if (entity?.isValid) { entity.setProperty(TERA_PROP, 0); entity.setProperty(PLAY_PROP, false); } } catch (e) { }
}

// --- Tera Shards ------------------------------------------------------------------------------------------------------
// TeraShard.applyToPokemon: fifty of a type's shards, in the hand, change the Pokemon's Tera Type to it, with Mega
// Showdown's glow particles; fewer say so, and the type it has already, or a Tera Type nothing changes (Ogerpon's,
// Terapagos's), does nothing. The edit to make and the message, or null
export function teraShardUse(player, pokemon, id, fixed) {
    const type = TERA_SHARDS[id];
    if (!type || fixed || pokemon.teraType === type) return null;
    const hand = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    if (hand?.typeId !== id || hand.amount < SHARDS_REQUIRED) return { text: join("§c", tr("message.mega_showdown.tera_requirements", TERA_TEXT.tera_requirements, SHARDS_REQUIRED)) };
    return { set: { teraType: type }, spend: SHARDS_REQUIRED };
}
// the shards spent from the hand (not in creative)
export function spendShards(player, id, n) {
    try {
        if (player.getGameMode?.() === "Creative") return;
        const inv = player.getComponent("minecraft:inventory")?.container, hand = inv?.getItem(player.selectedSlotIndex);
        if (hand?.typeId !== id) return;
        if (hand.amount > n) { hand.amount -= n; inv.setItem(player.selectedSlotIndex, hand); } else inv.setItem(player.selectedSlotIndex, undefined);
    } catch (e) { }
}
export function glow(entity) {
    if (!entity?.isValid) return;
    for (let i = 0; i < 12; i++) try {
        entity.dimension.spawnParticle("minecraft:villager_happy", { x: entity.location.x + (Math.random() - 0.5) * 1.4, y: entity.location.y + Math.random() * 1.6, z: entity.location.z + (Math.random() - 0.5) * 1.4 });
    } catch (e) { }
}

// dropShardPokemon: a wild Pokemon's loot gains, one time in ten, a Tera Shard of its primary type, else one time in a
// hundred a Stellar one
export function teraShardDrops(primaryType, random = Math.random) {
    if (SHARD_DROP_RATE > 0 && random() < SHARD_DROP_RATE / 100) return `mega_showdown:${primaryType}_tera_shard`;
    if (STELLAR_DROP_RATE > 0 && random() < STELLAR_DROP_RATE / 100) return "mega_showdown:stellar_tera_shard";
    return null;
}

// --- the Tera Pouch -----------------------------------------------------------------------------------------------------
// TeraPouchScreenHandler's nineteen slots, one a Tera Type's shards (TeraShardSlots), kept on the pouch itself. Bedrock has
// no container in an item, so using it opens a form: put every Tera Shard carried in, or take a type's out
export function pouchContents(item) {
    try { const data = JSON.parse(item.getDynamicProperty(POUCH_DATA) ?? "{}"); return typeof data === "object" && data ? data : {}; } catch (e) { return {}; }
}
function savePouch(player, slot, item, data) {
    try {
        item.setDynamicProperty(POUCH_DATA, JSON.stringify(data));
        const lines = POUCH_SLOTS.filter((t) => data[t] > 0).map((t) => `§7${cap(t)} x${data[t]}`);
        item.setLore(lines.slice(0, 19));
        player.getComponent("minecraft:inventory").container.setItem(slot, item);
    } catch (e) { }
}
export function openTeraPouch(player) {
    if (player.isSneaking) return;
    const slot = player.selectedSlotIndex, inv = player.getComponent("minecraft:inventory")?.container, item = inv?.getItem(slot);
    if (!item || !POUCHES.has(item.typeId)) return;
    const data = pouchContents(item);
    const held = POUCH_SLOTS.filter((t) => data[t] > 0);
    const typeText = (t) => keyed(`cobblemon.type.${t}`, cap(t));
    const form = new ActionFormData().title(keyed(`item.${item.typeId}.name`, "Tera Pouch"))
        .body(held.length ? join(...held.flatMap((t, i) => [...(i ? ["\n"] : []), typeText(t), `: ${data[t]}`])) : join("§7", keyed("cbm.msd.empty", "Empty")));
    form.button(keyed("cbm.msd.put_in_shards", "Put in all Tera Shards"));
    for (const t of held) form.button(tr("cbm.msd.take_out_shards", "Take out %1$s", keyed(`item.mega_showdown:${t}_tera_shard.name`, `${cap(t)} Tera Shards`)));
    form.show(player).then((r) => {
        if (r.canceled || !player.isValid) return;
        const now = inv.getItem(slot);
        if (!now || now.typeId !== item.typeId) return;
        const cur = pouchContents(now);
        if (r.selection === 0) {
            let moved = 0;
            for (let i = 0; i < inv.size; i++) {
                const it = inv.getItem(i), type = it && TERA_SHARDS[it.typeId];
                if (!type) continue;
                cur[type] = (cur[type] ?? 0) + it.amount; moved += it.amount;
                inv.setItem(i, undefined);
            }
            if (!moved) { player.sendMessage(join("§7", keyed("cbm.msd.no_shards", "You have no Tera Shards to put in."))); return; }
            savePouch(player, slot, now, cur);
            try { player.playSound("armor.equip_leather"); } catch (e) { }
            return;
        }
        const type = held[r.selection - 1], have = cur[type] ?? 0;
        if (!type || !have) return;
        let left = have;
        while (left > 0) {
            const n = Math.min(64, left);
            const rest = inv.addItem(new ItemStack(`mega_showdown:${type}_tera_shard`, n));
            left -= n - (rest?.amount ?? 0);
            if (rest) break;
        }
        if (left > 0) cur[type] = left; else delete cur[type];
        savePouch(player, slot, now, cur);
        if (left > 0) player.sendMessage(join("§7", keyed("cbm.msd.inventory_full", "Your inventory is full.")));
    }).catch(() => { });
}
