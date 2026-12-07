// Terastallization, from Mega Showdown by Yajat Kaul (https://modrinth.com/mod/cobblemon-mega-showdown): GimmickTurnCheck
// for who may use it (a Tera Orb with charge left or an Omni Ring, anywhere in the inventory, Bedrock having no accessory
// slots), CobbleEvents for what it looks like and costs (terrastallizationUsed, healedPokemons, dropShardPokemon), its
// Tera Shards and Tera Pouches, and Showdown's battle-actions.ts and pokemon.ts for what it does. Once a battle a trainer's
// Pokemon may Terastallize into its Tera Type: its types become that one type (a Stellar one keeps its own), a move of
// its Tera Type that was one of its own types is twice as strong rather than one and a half, a move of its Tera Type
// below 60 power is raised to 60, Tera Blast takes the Tera Type, and nothing changes its types for the rest of the
// battle. Every Pokemon has a Tera Type from the start (cobblemon:tera_type), one of its own types but one time in twenty.
// main.js hands over what this needs (initTera) and shows the Terastallize button (BattleGimmickButton) while canTera holds.
import { system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { TERA_TYPES, TERA_SHARDS, TERA_ORB, OMNI_RINGS, TERA_POUCHES, POUCH_SLOTS, TERA_TINT, SHARDS_REQUIRED, SHARD_DROP_RATE, STELLAR_DROP_RATE,
    TERA_TYPE_RATE, TERA_TEXT } from "./tera_data.js";

let D = null;   // main.js's functions and constants
export function initTera(deps) { D = deps; }
export const TERA_TYPE = "cobblemon:tera_type";
const TERA_PROP = "cobblemon:tera", TINT_PROP = "cobblemon:tera_rgb", PLAY_PROP = "cobblemon:tera_play";
const RINGS = new Set(OMNI_RINGS), POUCHES = new Set(TERA_POUCHES), POUCH_DATA = "mega_showdown:tera_pouch";
export function isTeraShard(id) { return !!TERA_SHARDS[id]; }
export function isTeraPouch(id) { return POUCHES.has(id); }
export function isOmniRing(id) { return RINGS.has(id); }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// PokemonProperties.roll: one in teraTypeRate Pokemon gets a Tera Type at random from the eighteen (never Stellar, which
// is not legalAsStatic) that is none of its types; the rest one of its own types at random
export function rollTeraType(types, random = Math.random) {
    const own = (types ?? []).filter((t) => TERA_TYPES.includes(t));
    if (!own.length || random() < 1 / TERA_TYPE_RATE) {
        const others = TERA_TYPES.filter((t) => t !== "stellar" && !own.includes(t));
        return others[Math.floor(random() * others.length)];
    }
    return own[Math.floor(random() * own.length)];
}
// Pokemon.teraType: rolled once, when the Pokemon is first seen, and kept from then on, through evolution too
export function teraTypeOf(entity, types) {
    const fixed = D.fixedTera?.(entity);   // Ogerpon's its mask's, Terapagos's Stellar (fusion.js)
    if (fixed) { if (D.prop(entity, TERA_TYPE) !== fixed) D.setProp(entity, TERA_TYPE, fixed); return fixed; }
    const kept = D.prop(entity, TERA_TYPE);
    if (TERA_TYPES.includes(kept)) return kept;
    const rolled = rollTeraType(types ?? D.formTypes(entity));
    D.setProp(entity, TERA_TYPE, rolled);
    return rolled;
}
// the Summary's and the PC's three-byte "tera" field: the type's place in TERA_TYPES, its icon tera_x<NN>
export function teraCode(type) { const n = TERA_TYPES.indexOf(type); return n < 0 ? "x--" : `x${String(n).padStart(2, "0")}`; }

// --- who may Terastallize ---------------------------------------------------------------------------------------------
function inventoryItems(player) {
    const out = [];
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) { const it = inv.getItem(i); if (it) out.push([inv, i, it]); }
        const eq = player.getComponent("minecraft:equippable"), off = eq?.getEquipment("Offhand");
        if (off) out.push([eq, "Offhand", off]);
    } catch (e) { }
    return out;
}
export function hasOmniRing(player) { return inventoryItems(player).some(([, , it]) => RINGS.has(it.typeId)); }
// AccessoriesUtils.findFirstItemWithTag(TERA_ORB): the first Tera Orb carried, with where it is
function teraOrb(player) { return inventoryItems(player).find(([, , it]) => it.typeId === TERA_ORB) ?? null; }
function orbDamage(item) { try { return item.getComponent("minecraft:durability")?.damage ?? 0; } catch (e) { return 0; } }
function putBack(where, slot, item) { try { if (slot === "Offhand") where.setEquipment("Offhand", item); else where.setItem(slot, item); } catch (e) { } }
// GimmickTurnCheck.hasGimmick(TERASTALLIZATION): an Omni Ring, or a Tera Orb whose damage is under 100
export function hasTeraOrb(player) {
    if (hasOmniRing(player)) return true;
    const orb = teraOrb(player);
    if (orb && D.hasTerapagos?.(player)) rechargeTeraOrb(player);   // a Terapagos in the party keeps it full
    return !!orb && (D.hasTerapagos?.(player) || orbDamage(orb[2]) < 100);
}
// the Tera Orb's ten uses: each Terastallization adds 10 damage (an Omni Ring's holder spends nothing)
function spendOrb(player) {
    if (hasOmniRing(player) || D.hasTerapagos?.(player)) return;
    const orb = teraOrb(player);
    if (!orb) return;
    try { const d = orb[2].getComponent("minecraft:durability"); d.damage = Math.min(d.maxDurability, d.damage + 10); putBack(orb[0], orb[1], orb[2]); } catch (e) { }
}
// healedPokemons: a full heal (a Healing Machine, a party heal) charges the Tera Orb again
export function rechargeTeraOrb(player) {
    const orb = teraOrb(player);
    if (!orb || !orbDamage(orb[2])) return;
    try { orb[2].getComponent("minecraft:durability").damage = 0; putBack(orb[0], orb[1], orb[2]); } catch (e) { }
}

// canTerastallize (battle-actions.ts): not with a Z-Crystal held, a Mega Evolution to come or while Dynamaxed, once a
// side's battle, and only the player's Pokemon with the Orb's charge or an Omni Ring
export function canTera(battle, f) {
    if (!D || !f?.entity?.isValid || battle.teraUsed || f.hp <= 0 || f.tera || f.dmax) return false;
    if (D.isZCrystal(f.held) || D.canMega(battle, f)) return false;
    return hasTeraOrb(battle.player);
}

// --- Terastallizing ---------------------------------------------------------------------------------------------------
// pokemon.terastallize: the type change, the line, and Mega Showdown's look (the tera_init effect's particle and sound at
// once, the crystals round it for play_tera's 3 seconds, its Tera hat and crystal colour from 1.5 seconds) and the Orb's charge
export function terastallize(battle, f) {
    const type = teraTypeOf(f.entity, f.info.types);
    battle.teraUsed = true;
    (D.realBattle(battle).teras ??= {})[D.memberKey(f.entity)] = type;
    applyTera(f, type);
    spendOrb(battle.player);
    D.say(battle, `§d${TERA_TEXT.terastallize.replace("%1$s", f.info.name).replace("%2$s", cap(type))}`);
    teraLook(f.entity, type, true);
    D.teraForm?.(battle, f);   // Ogerpon's Embody Aspect, Terapagos's Stellar Form (fusion.js)
    return true;
}
// the battle state: the Tera Type, the types before (getTypes(false, true), which STAB still counts) and, unless Stellar,
// the one type it has now
function applyTera(f, type) {
    f.tera = type;
    f.preTeraTypes = [...f.info.types];
    f.stellarBoosted = [];
    if (type !== "stellar") f.info = { ...f.info, types: [type] };
}
// a Pokemon that Terastallized earlier in the battle comes back so (Showdown keeps it for the battle), quietly
export function restoreTera(battle, f) {
    const type = D?.realBattle(battle).teras?.[D.memberKey(f?.entity)];
    if (!type) return;
    if (!f.tera) applyTera(f, type);
    teraLook(f.entity, type, false);
}
// a form change or a Transform builds the types afresh; a Terastallized Pokemon keeps its Tera Type
export function keepTera(f) { if (f?.tera && f.tera !== "stellar") f.info = { ...f.info, types: [f.tera] }; }
// setType and addType fail on a Terastallized Pokemon (Soak, Conversion, Protean, Color Change, Mimicry, Burn Up and the rest)
export function typeLocked(f) { return !!f?.tera; }
export function teraLook(entity, type, play) {
    if (!entity?.isValid || D.teraLookless?.(entity)) return;
    const n = TERA_TYPES.indexOf(type) + 1;
    if (!play) { setLook(entity, n, type); return; }
    try { entity.setProperty(PLAY_PROP, true); } catch (e) { }
    try { entity.dimension.spawnParticle(`cobblemon:tera_event_${type}`, entity.location); } catch (e) { }
    try { entity.dimension.playSound("mega_showdown.terastallization", entity.location, { volume: 0.4, pitch: 0.95 }); } catch (e) { }
    system.runTimeout(() => setLook(entity, n, type), 30);
    system.runTimeout(() => { try { if (entity.isValid) entity.setProperty(PLAY_PROP, false); } catch (e) { } }, 60);
}
function setLook(entity, n, type) {
    try { if (!entity.isValid) return; entity.setProperty(TINT_PROP, TERA_TINT[type] ?? 0xffffff); entity.setProperty(TERA_PROP, n); } catch (e) { }
}
// the msd:tera aspect and play_tera gone at a faint or the battle's end
export function clearTeraLook(entity) {
    try { if (entity?.isValid) { entity.setProperty(TERA_PROP, 0); entity.setProperty(PLAY_PROP, false); } } catch (e) { }
}

// --- what it does to a move -------------------------------------------------------------------------------------------
// modifySTAB: 1.5 for a type the Pokemon has or had before it Terastallized, 2 for its Tera Type that was also one of its
// own (Adaptability 2.25, and 2 for any other type it has); Stellar instead strengthens each type's first move, by 2 if
// it is a type of its own and by 4915/4096 if not (count marks the hit that uses the boost up, not an estimate)
export function stabOf(a, type, count = false) {
    if (!type || type === "???") return 1;
    const own = a.info.types.includes(type), pre = (a.preTeraTypes ?? []).includes(type);
    const isStab = own || pre;
    if (a.tera === "stellar") {
        const fresh = !(a.stellarBoosted ?? []).includes(type);
        // Terapagos-Stellar never spends it (modifySTAB)
        if (fresh) { if (count && a.form !== "stellar-form") a.stellarBoosted.push(type); return isStab ? 2 : 4915 / 4096; }
        return isStab ? 1.5 : 1;
    }
    let stab = isStab ? 1.5 : 1;
    if (a.tera && a.tera === type && pre) stab = 2;
    if (a.ability === "adaptability" && own) stab = stab === 2 ? 2.25 : 2;
    return stab;
}
// getDamage's Terastallization floor: a move of a type the Terastallized user has, below 60 power, not a priority move,
// not a multi-hit one and not one whose power is worked out (a basePowerCallback with 0 or 150 listed), is 60
const FULL_HP_POWER = new Set(["eruption", "waterspout", "dragonenergy"]);   // the basePowerCallback moves listed at 150
export function teraPower(a, move, power) {
    if (!a?.tera || power >= 60 || (move.priority ?? 0) > 0 || move.multihit) return power;
    if (!(a.tera === "stellar" ? a.info.types : [a.tera]).includes(move.type)) return power;
    const listed = D.MOVES[move.id]?.power ?? move.power;
    if (listed === 0 || (listed === 150 && FULL_HP_POWER.has(move.id))) return power;
    return 60;
}
// Tera Blast (moves.ts): its user's Tera Type, Physical where its Attack (with stages) beats its Sp. Atk, and as Stellar
// 100 power that lowers the user's Attack and Sp. Atk by one each
export function teraBlast(a, move) {
    if (move.id !== "terablast" || !a?.tera) return move;
    const st = (k) => a.stats[k] * D.stage(a.stages[k] ?? 0);
    const out = { ...move, type: a.tera, category: st("atk") > st("spa") ? "Physical" : "Special" };
    if (a.tera === "stellar") Object.assign(out, { power: 100, stellarBlast: true });
    return out;
}
// and Stellar Tera Blast hits a Terastallized Pokemon super effectively (onEffectiveness, once for each of its types)
export function teraEffectiveness(move, d, eff) {
    return move.stellarBlast && d?.tera ? 2 ** d.info.types.length : eff;
}

// --- Tera Shards ------------------------------------------------------------------------------------------------------
// TeraShard.applyToPokemon: fifty of a type's shards, in the hand, change the Pokemon's Tera Type to it, with Mega
// Showdown's glow particles; fewer say so, and the type it has already does nothing
export function useTeraShard(player, target, id, itemStack) {
    const type = TERA_SHARDS[id];
    if (!type || D.fixedTera?.(target) || teraTypeOf(target) === type) return { text: null };   // not Ogerpon or Terapagos
    if ((itemStack?.amount ?? 0) < SHARDS_REQUIRED) return { text: `§c${TERA_TEXT.tera_requirements.replace("%d", SHARDS_REQUIRED)}`, keep: true };
    D.setProp(target, TERA_TYPE, type);
    try {
        const inv = player.getComponent("minecraft:inventory")?.container, hand = inv?.getItem(player.selectedSlotIndex);
        if (hand?.typeId === id && player.getGameMode?.() !== "Creative") {
            if (hand.amount > SHARDS_REQUIRED) { hand.amount -= SHARDS_REQUIRED; inv.setItem(player.selectedSlotIndex, hand); } else inv.setItem(player.selectedSlotIndex, undefined);
        }
    } catch (e) { }
    if (!target.isProxy) for (let i = 0; i < 12; i++) try {
        target.dimension.spawnParticle("minecraft:villager_happy", { x: target.location.x + (Math.random() - 0.5) * 1.4, y: target.location.y + Math.random() * 1.6, z: target.location.z + (Math.random() - 0.5) * 1.4 });
    } catch (e) { }
    return { text: null, used: true };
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
    const form = new ActionFormData().title("Tera Pouch").body(held.length ? held.map((t) => `${cap(t)}: ${data[t]}`).join("\n") : "§7Empty");
    form.button("Put in all Tera Shards");
    for (const t of held) form.button(`Take out ${cap(t)} Tera Shards`);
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
            if (!moved) { player.sendMessage("§7You have no Tera Shards to put in."); return; }
            savePouch(player, slot, now, cur);
            try { player.playSound("armor.equip_leather"); } catch (e) { }
            return;
        }
        const type = held[r.selection - 1], have = cur[type] ?? 0;
        if (!type || !have) return;
        let left = have;
        while (left > 0) {
            const n = Math.min(64, left);
            const stack = new ItemStack(`mega_showdown:${type}_tera_shard`, n);
            const rest = inv.addItem(stack);
            const placed = n - (rest?.amount ?? 0);
            left -= placed;
            if (rest) break;
        }
        if (left > 0) cur[type] = left; else delete cur[type];
        savePouch(player, slot, now, cur);
        if (left > 0) player.sendMessage("§7Your inventory is full.");
    }).catch(() => { });
}
