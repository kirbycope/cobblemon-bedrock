// Mega Showdown's fusions (DuFusion, SoloFusion) and Ultra Burst (UltraGimmick), from scripts/fusion_data.js, on
// Cobblemon's API: the Pokemon are Cobblemon's, so this changes them only by request (pokemon.edit's form and trade lock,
// pokemon.data for what it keeps on a Pokemon, party.take and party.give for the one a fusion item holds).
//
// A fusion item holds one Pokemon (PokemonStorge). Used on one of your own partner Pokemon out in the world (Zekrom or
// Reshiram for the DNA Splicers, Spectrier or Glastrier for the Reins of Unity, Lunala for the N-Lunarizer, Solgaleo for
// the N-Solarizer) it takes it from the party into the item. Used on the main Pokemon (Kyurem, Calyrex, Necrozma) it fuses
// the partner in: the main one keeps the partner's record (its fusion_pokemon), can no longer be traded, and takes its
// fusion form when Mega Showdown's effect for it has played. Used on a fused one it splits them, the partner back to the
// party (or the PC). Used in the air with a Pokemon in it, it gives the Pokemon back, unless that Pokemon was fused and
// is someone else's. None of it works on a Pokemon in battle, part way through a form change, or in a pasture.
//
// Ultra Burst: a Dusk Mane or Dawn Wings Necrozma holding the Ultranecrozium Z, its trainer carrying a Z-Ring, becomes
// Ultra Necrozma: in battle from a gimmick button, once a battle, until the battle ends; out of battle from its
// interaction wheel (rule.wheel), until the wheel turns it back or its Ultranecrozium Z is taken.
//
// Ogerpon and Terapagos: Ogerpon's masks (FormChangeHeldItem) give it their look and Tera Type when held and take them
// back when taken; Terastallizing, it takes its Embody Aspect look (its stat is the core's Embody Aspect). Terapagos is
// always Stellar, turns Terastal entering battle (Tera Shift) and Stellar when it Terastallizes (Teraform Zero and Tera
// Shell are the core's). Liko's Pendant, carried for an hour, gives a Terapagos.
import { system } from "@minecraft/server";
import { FUSION_ITEMS, FUSION_EFFECTS, ULTRA, FUSION_TEXT, HELD_FORMS, PENDANT } from "./fusion_data.js";
import { handOf, entityOf } from "./util.js";
import { sizeOf } from "./looks.js";
import { tr, keyed, join, pokemonText } from "./text.js";

let api;   // the cobblemon-api add-on (main.js)
export function initFusion(addon) { api = addon; }
const STORED = "mega_showdown:pokemon";   // on an item: { rec, owner } (PokemonStorge and its lastOwner)
const FUSED = "fusion_pokemon", ULTRA_FROM = "necrozma_form";   // pokemon.data: the partner's record; the fusion an Ultra Necrozma came from
const changing = new Set();   // entity ids part way through a form change's effect
export const isFusionItem = (id) => !!FUSION_ITEMS[id];
export const FUSION_ITEM_IDS = Object.keys(FUSION_ITEMS);
export const OGERPON = "cobblemon:p1017_ogerpon", TERAPAGOS = "cobblemon:p1024_terapagos";
const edit = (entity, set) => api.request("pokemon.edit", { entity, set });
const data = (entity, key) => api.request("pokemon.data.get", { entity, key });
const setData = (entity, key, value) => api.request("pokemon.data.set", { entity, key, value });
const warn = (what) => (e) => console.warn(`[mega_showdown] ${what}: ${e?.message ?? e}`);

// --- effects -----------------------------------------------------------------------------------------------------------
const later = (seconds, fn) => { if (seconds > 0) system.runTimeout(fn, Math.round(seconds * 20)); else fn(); };
// MinecraftParticle: 100 x width x height particles at random round the Pokemon, at most 80 here, since each is a call
function ring(e, particle, size) {
    const w = size?.width ?? 1, h = size?.height ?? w, radius = w * 0.9, count = Math.min(80, Math.max(8, Math.floor(100 * w * h)));
    for (let i = 0; i < count; i++) {
        const a = Math.random() * 2 * Math.PI;
        try { e.dimension.spawnParticle(particle, { x: e.location.x + Math.cos(a) * radius, y: e.location.y + Math.random() * h, z: e.location.z + Math.sin(a) * radius }); } catch (err) { }
    }
}
// Effect.applyEffects or revertEffects: the ring, the sounds and cries at their times, the snowstorm particle (at the
// feet for root, else the middle of the body), then the change when the plan says (at once with no snowstorm part)
export function playEffect(e, name, applying, change, size) {
    const plan = FUSION_EFFECTS[name]?.[applying ? "apply" : "revert"];
    if (!plan || !e?.isValid) { change?.(); return; }
    if (plan.ring) ring(e, plan.ring, size);
    for (const [at, sound] of plan.sounds) later(at, () => { try { if (e.isValid) e.dimension.playSound(sound, e.location); } catch (err) { } });
    if (plan.particle) {
        const up = plan.locator === "root" ? 0 : (size?.height ?? size?.width ?? 1) / 2;
        try { e.dimension.spawnParticle(plan.particle, { ...e.location, y: e.location.y + up }); } catch (err) { }
    }
    if (!change) return;
    if (plan.at > 0) { changing.add(e.id); later(plan.at, () => { changing.delete(e.id); change(); }); } else change();
}

// --- the items ---------------------------------------------------------------------------------------------------------
function storedOf(stack) { try { return JSON.parse(stack?.getDynamicProperty(STORED) ?? "null"); } catch (err) { return null; } }
function putBack(hand, stored, name) {
    try { hand.stack.setDynamicProperty(STORED, stored ? JSON.stringify(stored) : undefined); } catch (err) { }
    hand.stack.nameTag = name;
    hand.inv.setItem(hand.slot, hand.stack);
}
function refuse(player, text) { try { player.onScreenDisplay.setActionBar(join("§c", text)); } catch (err) { } }
// whether the item takes this use: the player's own Pokemon, out of battle, not changing form and not in a pasture (the
// core refuses party.take in battle or a pasture, and a form change in battle)
function usable(player, pokemon) { return pokemon && pokemon.owner === player.id && !pokemon.inBattle && !pokemon.pastured && !changing.has(pokemon.entity); }

// DuFusion.use and SoloFusion.use on a Pokemon (item.use, with the core's pokemon.get answer)
export async function useOn(player, target, itemId, pokemon) {
    const item = FUSION_ITEMS[itemId], hand = handOf(player);
    if (!item || !target?.isValid || hand.stack?.typeId !== itemId || !usable(player, pokemon)) return;
    const stored = storedOf(hand.stack), form = pokemon.form ?? null;
    if (target.typeId === item.main && item.fusions.includes(form)) {
        // split: the partner back, the main one to its own form
        if (stored) { refuse(player, keyed("message.mega_showdown.already_fused", FUSION_TEXT.already_fused)); return; }
        const inside = await data(target.id, FUSED);
        if (!inside) return;
        try { await api.request("party.give", { player: player.id, record: inside }); } catch (e) { refuse(player, "Your party and PC are full"); return; }
        const effect = item.parts[inside.t]?.[1] ?? Object.values(item.parts)[0][1];
        await setData(target.id, FUSED, null);
        await edit(target.id, { tradeable: true });
        putBack(hand, null, item.inactive);
        playEffect(target, effect, false, () => edit(target.id, { form: null }).catch(warn("split")), sizeOf(pokemon.species));
    } else if (stored && target.typeId === item.main) {
        // fuse: the partner goes in, and the main one takes the form it gives
        const part = item.parts[stored.rec?.t] ?? Object.values(item.parts)[Object.keys(item.parts).length - 1];
        await setData(target.id, FUSED, stored.rec);
        await edit(target.id, { tradeable: false });
        putBack(hand, null, item.inactive);
        playEffect(target, part[1], true, () => edit(target.id, { form: part[0] }).catch(warn("fuse")), sizeOf(pokemon.species));
    } else if (!stored && item.parts[target.typeId]) {
        // store: the partner from the party into the item
        let taken;
        try { taken = await api.request("party.take", { player: player.id, entity: target.id }); } catch (e) { refuse(player, e?.message ?? "It can't be taken now"); return; }
        putBack(handOf(player), { rec: taken.record, owner: player.id }, item.charged);
    }
}
// a use on a Pokemon is not also a use in the air (Item.interactLivingEntity's success skips Item.use), but Bedrock can
// fire the air use for the same press once the Pokemon taken into the item has left the crosshair; such an air use, ten
// ticks or fewer after a use on a Pokemon, is that press
const entityUse = new Map();
export function noteEntityUse(player) { entityUse.set(player.id, system.currentTick); }
// used in the air: the Pokemon in it back to the party (or the PC)
export async function useInAir(player, itemId) {
    const item = FUSION_ITEMS[itemId], hand = handOf(player), stored = storedOf(hand.stack);
    if (!item || hand.stack?.typeId !== itemId || !stored) return;
    if (system.currentTick - (entityUse.get(player.id) ?? -Infinity) <= 10) return;
    if (stored.rec?.k?.["cobblemon:tradeable"] === false && stored.owner !== player.id) { refuse(player, keyed("message.mega_showdown.untradable", FUSION_TEXT.untradable)); return; }
    try { await api.request("party.give", { player: player.id, record: stored.rec }); } catch (e) { refuse(player, "Your party and PC are full"); return; }
    putBack(handOf(player), null, item.inactive);
}

// --- Ultra Burst -------------------------------------------------------------------------------------------------------
const isUltra = (pokemon) => pokemon?.species === ULTRA.species && pokemon.form === ULTRA.form;
// UltraGimmick.canUltraBurst: a fused Necrozma holding the Ultranecrozium Z, its trainer with a Z-Ring
const canUltraBurst = (pokemon, hasZRing) => pokemon?.species === ULTRA.species && ULTRA.from.includes(pokemon.form) && pokemon.heldItem === ULTRA.item && hasZRing;
// the wheel's option (CobbleClientEvents' Ultra Burst), on a Necrozma holding its Ultranecrozium Z
export const WHEEL_OPTION = { id: "ultra", place: "southeast", icon: "ultra", tip: FUSION_TEXT.ultra_burst, species: [ULTRA.species], held: [ULTRA.item] };
// UltraGimmick.ultraBurstToggle, out of battle
export async function ultraToggle(player, e, pokemon, hasZRing) {
    if (!e?.isValid || changing.has(e.id) || !pokemon || pokemon.owner !== player.id || pokemon.inBattle) return;
    if (isUltra(pokemon)) {
        const back = (await data(e.id, ULTRA_FROM)) ?? ULTRA.from[0];
        await setData(e.id, ULTRA_FROM, null);
        if (!(await data(e.id, FUSED))) await edit(e.id, { tradeable: true });   // still fused, it still cannot be traded
        playEffect(e, "ultra_burst", false, () => edit(e.id, { form: back }).catch(warn("ultra")), sizeOf(pokemon.species));
    } else if (canUltraBurst(pokemon, hasZRing)) {
        await setData(e.id, ULTRA_FROM, pokemon.form);
        await edit(e.id, { tradeable: false });
        playEffect(e, "ultra_burst", true, () => edit(e.id, { form: ULTRA.form }).catch(warn("ultra")), sizeOf(pokemon.species));
    } else refuse(player, "It needs its Ultranecrozium Z and your Z-Ring");
}
// in battle: Showdown's canUltraBurst, the Z-Ring as Mega Showdown asks; once a side a battle is the core's
export function canUltra(p, hasZRing) {
    return !!p && p.hp > 0 && !p.dynamaxed && !p.transformed && p.species === ULTRA.species && ULTRA.from.includes(p.form) && p.heldItem === ULTRA.item && hasZRing;
}
// Showdown's runMegaEvo for Ultra Burst ("-burst"): the form for the battle with its ability, and Mega Showdown's line and effect
export function ultraEffects(p) {
    playEffect(entityOf(p.entity), "ultra_burst", true, null);
    return [{ form: { pokemon: p.entity, form: ULTRA.form, ability: true, keep: true, text: join("§e", tr("cobblemon.battle.ultra", FUSION_TEXT.ultra, pokemonText(p))) } }];
}

// --- Ogerpon's masks (FormChangeHeldItem) -------------------------------------------------------------------------------
// Myths and Legends' own three masks are these, when it is in the world beside this pack: its held item forms give way to
// these for them (myths_and_legends.js's MSD_MASKS), which carry their Tera Types and hold too
for (const m of ["cornerstone", "wellspring", "hearthflame"]) HELD_FORMS[`mythsandlegends:${m}_mask`] ??= HELD_FORMS[`mega_showdown:${m}_mask`];
const heldFormOf = (id, species) => (id && HELD_FORMS[id]?.species === species ? HELD_FORMS[id] : null);
// rule.held_locked: the masks' onTakeItem, nothing takes a mask from Ogerpon (Knock Off, Trick, Thief)
export const MASK_LOCKS = Object.fromEntries(Object.entries(HELD_FORMS).map(([id, m]) => [id, [m.species]]));
// CobbleEvents.heldItemChange (pokemon.held_item_changed): the item given back reverts its look and Tera Type, then the
// one given applies its own, at once (the masks name no effect); the Ultranecrozium Z taken from an Ultra Necrozma
// turns it back
export async function heldChanged(player, e, pokemon, from, to, hasZRing) {
    if (!e?.isValid || from === to || !pokemon) return;
    if (from === ULTRA.item && isUltra(pokemon)) { await ultraToggle(player, e, pokemon, hasZRing); return; }
    const off = heldFormOf(from, pokemon.species), on = heldFormOf(to, pokemon.species);
    if (!off && !on) return;
    await edit(e.id, { teraType: on ? on.tera[0] : off.tera[1], form: on ? on.apply : off.revert });
}
// a Tera Type nothing changes (fixTera, the masks' callbacks, TeraShard's refusal): Ogerpon's its mask's, Terapagos's Stellar
export function fixedTera(species, form) {
    if (species === TERAPAGOS) return "stellar";
    if (species !== OGERPON) return null;
    const mask = Object.values(HELD_FORMS).find((m) => m.species === OGERPON && String(form ?? "").includes(m.apply));
    return mask ? mask.tera[0] : "grass";
}

// --- in battle ----------------------------------------------------------------------------------------------------------
// Showdown's terastallize: Ogerpon takes its Embody Aspect form (its mask's with embody-aspect), whose ability raises its
// stat as it comes; a Terastal Terapagos turns Stellar, its ability Teraform Zero then clearing the weather and terrain
export function teraFormEffects(p) {
    if (p.transformed) return [];
    if (p.species === OGERPON) {
        const mask = String(p.form ?? "").match(/[a-z]+-mask/)?.[0];
        // a look of two aspects is named by them sorted (port.py's look_combos): cornerstone-mask_embody-aspect
        playEffect(entityOf(p.entity), "end_rod", true, null);
        return [{ form: { pokemon: p.entity, form: mask ? [mask, "embody-aspect"].sort().join("_") : "embody-aspect", ability: true, keep: true } }];
    }
    if (p.species === TERAPAGOS && p.form === "terastal-form") {
        playEffect(entityOf(p.entity), "end_rod", true, null);
        return [{ form: { pokemon: p.entity, form: "stellar-form", ability: true, keep: true } }];
    }
    return [];
}
// Tera Shift (onSwitchIn): Terapagos turns Terastal entering battle, with Mega Showdown's terapagos_effect
export function teraShiftEffects(p) {
    if (p.ability !== "terashift" || p.species !== TERAPAGOS || p.transformed || p.form === "terastal-form" || p.form === "stellar-form") return [];
    playEffect(entityOf(p.entity), "terapagos_effect", true, null);
    return [{ say: join("§7", tr("cobblemon.battle.ability.generic", FUSION_TEXT.ability_generic, pokemonText(p), keyed("cobblemon.ability.terashift", "Tera Shift"))) },
        { form: { pokemon: p.entity, form: "terastal-form", ability: true, keep: true } }];
}

// --- Liko's Pendant (LikosPendant.inventoryTick) -----------------------------------------------------------------------
// each second a pendant in a player's inventory counts down (its time left as its lore); at nought it is used up and a
// wild Terapagos, Stellar and shiny at the shiny rate, appears two blocks before the player, hovering with no AI for a
// while, with the pendant_effect particle and terapagos_spawn sound
export function pendantTick(player, stack) {
    if (!PENDANT || stack?.typeId !== PENDANT.item) return null;
    const left = Math.max(0, (stack.getDynamicProperty("mega_showdown:pendant_ticks") ?? PENDANT.ticks) - 20);
    if (left > 0) {
        stack.setDynamicProperty("mega_showdown:pendant_ticks", left);
        const m = Math.floor(left / 1200), sec = String(Math.floor((left % 1200) / 20)).padStart(2, "0");
        stack.setLore([`§f${m > 0 ? `${m}:${sec}` : sec}`]);
        return stack;
    }
    const yaw = (player.getRotation().y * Math.PI) / 180, at = { x: player.location.x - Math.sin(yaw) * 2, y: player.location.y, z: player.location.z + Math.cos(yaw) * 2 };
    api.request("pokemon.spawn", { dimension: player.dimension.id, location: at, properties: PENDANT.species.split(":p")[1]?.replace(/^\d+_/, "") ?? "terapagos" }).then(({ entity }) => {
        const e = entityOf(entity);
        if (!e) return;
        edit(entity, { teraType: "stellar" }).catch(warn("pendant"));
        try {
            e.addEffect("levitation", 100, { amplifier: 0, showParticles: false }); e.addEffect("slow_falling", 120, { amplifier: 0, showParticles: false });
            e.addEffect("slowness", 20000000, { amplifier: 255, showParticles: false });   // setNoAi, as the no_ai property is here (rules.js)
        } catch (err) { }
        playEffect(e, "pendant_effect", true, null);
    }).catch(warn("pendant"));
    return undefined;   // used up
}
