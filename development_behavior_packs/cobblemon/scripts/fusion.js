// Mega Showdown's fusions (DuFusion, SoloFusion) and Ultra Burst (UltraGimmick), from scripts/fusion_data.js.
//
// A fusion item holds one Pokemon (PokemonStorge). Used on one of your own partner Pokemon out in the world (Zekrom or
// Reshiram for the DNA Splicers, Spectrier or Glastrier for the Reins of Unity, Lunala for the N-Lunarizer, Solgaleo for
// the N-Solarizer) it takes it from the party into the item. Used on the main Pokemon (Kyurem, Calyrex, Necrozma) it fuses
// the partner in: the main one keeps the partner's record (fusion_pokemon), can no longer be traded, and takes its fusion
// form when Mega Showdown's effect for it has played. Used on a fused one it splits them, the partner back to the party
// (or the PC). Used in the air with a Pokemon in it, it gives the Pokemon back, unless that Pokemon was fused and is
// someone else's. None of it works on a Pokemon in battle, part way through a form change, or tethered to a pasture.
//
// Ultra Burst: a Dusk Mane or Dawn Wings Necrozma holding the Ultranecrozium Z, its trainer carrying a Z-Ring, becomes
// Ultra Necrozma: in battle from a gimmick button, once a battle, until the battle ends; out of battle from its
// interaction wheel, until the wheel turns it back or its Ultranecrozium Z is taken.
import { system } from "@minecraft/server";
import { FUSION_ITEMS, FUSION_EFFECTS, ULTRA, FUSION_TEXT } from "./fusion_data.js";

let D;
export function initFusion(deps) { D = deps; }
const STORED = "mega_showdown:pokemon";   // on an item: { rec, owner } (PokemonStorge and its lastOwner)
const FUSED = "mega_showdown:fusion_pokemon";   // on a fused Pokemon: the partner's record
const CHANGING = "mega_showdown:form_changing";   // a form change part way through its effect
const ULTRA_FROM = "mega_showdown:necrozma_form";   // the fusion an Ultra Necrozma out of battle came from
const TRADEABLE = "cobblemon:tradeable", ABILITY = "cobblemon:ability";
export const isFusionItem = (id) => !!FUSION_ITEMS[id];

// --- forms -------------------------------------------------------------------------------------------------------------
function lookOf(typeId, variant) { return D.VARIANT_LOOKS[typeId]?.[variant] ?? [null, 0, 0]; }
export function formOf(e) { return lookOf(e.typeId, D.variantOf(e))[0] ?? null; }
// the variant with that form and the same gender and shininess, or -1
function variantWith(typeId, variant, form) {
    const [, female, shiny] = lookOf(typeId, variant);
    return D.VARIANT_LOOKS[typeId]?.findIndex((l) => (l[0] ?? null) === form && l[1] === female && l[2] === shiny) ?? -1;
}
// Pokemon.attemptAbilityUpdate: the ability keeps its slot in the new form, hidden or not
function abilityAfter(typeId, from, to, ability) {
    const before = D.formInfo(typeId, from), after = D.formInfo(typeId, to);
    if (!before || !after || !ability) return undefined;
    const hidden = (before.hidden ?? []).indexOf(ability), slot = (before.abilities ?? []).indexOf(ability);
    return hidden >= 0 ? (after.hidden ?? [])[hidden] ?? (after.hidden ?? [])[0] : (after.abilities ?? [])[Math.max(0, slot)] ?? (after.abilities ?? [])[0];
}
// the change itself, worked out now and made later: on the entity if it is still out, else on its party record (one
// called back part way through the effect still changes, as Mega Showdown's change is the Pokemon's and not the entity's)
function formChange(player, e, form) {
    const from = D.variantOf(e), n = variantWith(e.typeId, from, form);
    if (n < 0) return null;
    const typeId = e.typeId, ability = abilityAfter(typeId, from, n, D.prop(e, ABILITY)), pid = D.prop(e, D.PID);
    return () => {
        if (e.isValid) {
            try { e.triggerEvent(`cobblemon:set_variant_${n}`); } catch (err) { }
            if (ability) D.setProp(e, ABILITY, ability);
            D.setProp(e, CHANGING, undefined);
            const slot = D.slotOf(player, e);
            if (slot) { slot.rec = D.partySnapshot(e); slot.rec.v = n; D.saveParty(player.id); }
            return;
        }
        const slot = pid && D.partyOf(player.id).find((s) => s.pid === pid);
        if (!slot) return;
        slot.rec.v = n;
        slot.rec.k ??= {};
        if (ability) slot.rec.k[ABILITY] = ability;
        delete slot.rec.k[CHANGING];
        D.saveParty(player.id);
    };
}

// --- effects -----------------------------------------------------------------------------------------------------------
const later = (seconds, fn) => { if (seconds > 0) system.runTimeout(fn, Math.round(seconds * 20)); else fn(); };
function cry(e) { try { const c = D.POKEMON[e.typeId]?.cry; if (c && e.isValid) e.dimension.playSound(c, e.location); } catch (err) { } }
// MinecraftParticle: 100 x width x height particles at random round the Pokemon, at most 80 here, since each is a call
function ring(e, particle) {
    const info = D.POKEMON[e.typeId] ?? {}, w = info.width ?? 1, h = info.height ?? w, radius = w * 0.9;
    const count = Math.min(80, Math.max(8, Math.floor(100 * w * h)));
    for (let i = 0; i < count; i++) {
        const a = Math.random() * 2 * Math.PI;
        try { e.dimension.spawnParticle(particle, { x: e.location.x + Math.cos(a) * radius, y: e.location.y + Math.random() * h, z: e.location.z + Math.sin(a) * radius }); } catch (err) { }
    }
}
// the snowstorm particle at its locator: root at the feet, any other (Kyurem's "target") at the middle of the body
function burst(e, plan) {
    const info = D.POKEMON[e.typeId] ?? {}, up = plan.locator === "root" ? 0 : (info.height ?? info.width ?? 1) / 2;
    try { e.dimension.spawnParticle(plan.particle, { ...e.location, y: e.location.y + up }); } catch (err) { }
}
// Effect.applyEffects or revertEffects: the ring, the sounds and cries at their times, the particle, then the change when
// the plan says (at once with no snowstorm part)
export function playEffect(e, name, applying, change) {
    const plan = FUSION_EFFECTS[name]?.[applying ? "apply" : "revert"];
    if (!plan || !e?.isValid) { change?.(); return; }
    if (plan.ring) ring(e, plan.ring);
    for (const [at, sound] of plan.sounds) later(at, () => { try { if (e.isValid) e.dimension.playSound(sound, e.location); } catch (err) { } });
    for (const at of plan.cries) later(at, () => cry(e));
    if (plan.particle) burst(e, plan);
    if (change) { if (plan.at > 0) D.setProp(e, CHANGING, true); later(plan.at, change); }
}

// --- the items ---------------------------------------------------------------------------------------------------------
function storedOf(stack) { try { return JSON.parse(stack?.getDynamicProperty(STORED) ?? "null"); } catch (err) { return null; } }
function handOf(player) {
    const inv = player.getComponent("minecraft:inventory")?.container, slot = player.selectedSlotIndex;
    return { inv, slot, stack: inv?.getItem(slot) };
}
function putBack(hand, stored, name) {
    try { hand.stack.setDynamicProperty(STORED, stored ? JSON.stringify(stored) : undefined); } catch (err) { }
    hand.stack.nameTag = name;
    hand.inv.setItem(hand.slot, hand.stack);
}
function refuse(player, text) { try { player.onScreenDisplay.setActionBar(`§c${text}`); } catch (err) { } }
// whether the item takes this use: the Pokemon is the player's, out of battle, not changing form and not in a pasture
export function fusionTarget(player, target) {
    return D.POKEMON[target?.typeId] && D.prop(target, D.OWNER) === player.id && !D.inBattle(target) && !D.prop(target, CHANGING) && !D.prop(target, D.PASTURE_AT);
}
// DuFusion.use and SoloFusion.use on a Pokemon
export function useOn(player, target, itemId) {
    const item = FUSION_ITEMS[itemId], hand = handOf(player);
    if (!item || !target?.isValid || hand.stack?.typeId !== itemId || !fusionTarget(player, target)) return;
    const stored = storedOf(hand.stack), form = formOf(target);
    if (target.typeId === item.main && item.fusions.includes(form)) {
        // split: the partner back, the main one to its own form
        if (stored) { refuse(player, FUSION_TEXT.already_fused); return; }
        let inside;
        try { inside = JSON.parse(D.prop(target, FUSED) ?? "null"); } catch (err) { }
        if (!inside) return;
        if (!D.addRecord(player, inside)) { refuse(player, "Your party and PC are full"); return; }
        const effect = item.parts[inside.t]?.[1] ?? Object.values(item.parts)[0][1];
        D.setProp(target, FUSED, undefined); D.setProp(target, TRADEABLE, undefined);
        playEffect(target, effect, false, formChange(player, target, null));
        putBack(hand, null, item.inactive);
    } else if (stored && target.typeId === item.main) {
        // fuse: the partner goes in, and the main one takes the form it gives
        const part = item.parts[stored.rec?.t] ?? Object.values(item.parts)[Object.keys(item.parts).length - 1];
        const change = formChange(player, target, part[0]);
        if (!change) return;
        D.setProp(target, FUSED, JSON.stringify(stored.rec)); D.setProp(target, TRADEABLE, false);
        putBack(hand, null, item.inactive);
        playEffect(target, part[1], true, change);
    } else if (!stored && item.parts[target.typeId]) {
        // store: the partner from the party into the item
        const slot = D.slotOf(player, target);
        if (!slot) return;
        const rec = D.partySnapshot(target);
        D.removeMember(player, slot);
        putBack(hand, { rec, owner: player.id }, item.charged);
    }
}
// a use on a Pokemon is not also a use in the air (Item.interactLivingEntity's success skips Item.use), but Bedrock can
// fire the air use for the same press once the Pokemon taken into the item has left the crosshair; such an air use, ten
// ticks or fewer after a use on a Pokemon, is that press
const entityUse = new Map();
export function noteEntityUse(player) { entityUse.set(player.id, system.currentTick); }
// used in the air: the Pokemon in it back to the party (or the PC)
export function useInAir(player, itemId) {
    const item = FUSION_ITEMS[itemId], hand = handOf(player), stored = storedOf(hand.stack);
    if (!item || hand.stack?.typeId !== itemId || !stored) return;
    if (system.currentTick - (entityUse.get(player.id) ?? -Infinity) <= 10) return;
    if (stored.rec?.k?.[TRADEABLE] === false && stored.owner !== player.id) { refuse(player, FUSION_TEXT.untradable); return; }
    if (!D.addRecord(player, stored.rec)) { refuse(player, "Your party and PC are full"); return; }
    putBack(hand, null, item.inactive);
}

// --- Ultra Burst -------------------------------------------------------------------------------------------------------
export const isUltra = (e) => e?.typeId === ULTRA.species && formOf(e) === ULTRA.form;
// UltraGimmick.canUltraBurst: a fused Necrozma holding the Ultranecrozium Z, its trainer with a Z-Ring
export function canUltraBurst(e, player) {
    return e?.typeId === ULTRA.species && ULTRA.from.includes(formOf(e)) && D.heldItem(e) === ULTRA.item && !!player && D.hasZRing(player);
}
// the wheel's option (CobbleClientEvents' Ultra Burst): shown on a Necrozma, offered when it can go either way
export function wheelOption(player, target) {
    if (target?.typeId !== ULTRA.species) return null;
    return { icon: "ultra", tip: FUSION_TEXT.ultra_burst, on: isUltra(target) || canUltraBurst(target, player), act: () => ultraToggle(player, target) };
}
// UltraGimmick.ultraBurstToggle, out of battle
export function ultraToggle(player, e) {
    if (!e?.isValid || D.prop(e, CHANGING) || D.inBattle(e)) return;
    if (isUltra(e)) {
        const back = D.prop(e, ULTRA_FROM) ?? ULTRA.from[0];
        D.setProp(e, ULTRA_FROM, undefined);
        if (!D.prop(e, FUSED)) D.setProp(e, TRADEABLE, undefined);   // still fused, it still cannot be traded
        playEffect(e, "ultra_burst", false, formChange(player, e, back));
    } else if (canUltraBurst(e, player)) {
        D.setProp(e, ULTRA_FROM, formOf(e)); D.setProp(e, TRADEABLE, false);
        playEffect(e, "ultra_burst", true, formChange(player, e, ULTRA.form));
    }
}
// the Ultranecrozium Z taken from an Ultra Necrozma turns it back (CobbleEvents' held item change)
export function heldTaken(player, e, itemId) { if (itemId === ULTRA.item && isUltra(e) && !D.inBattle(e)) ultraToggle(player, e); }

// in battle: Showdown's canUltraBurst (the item as getItem has it, Embargo or not), once a side a battle, not while Dynamaxed, and the Z-Ring as Mega Showdown asks
export function canUltra(battle, f) {
    if (!D || !f?.entity?.isValid || battle.ultraUsed || f.hp <= 0 || f.dmax || f.transformed) return false;
    if (f.entity.typeId !== ULTRA.species || !ULTRA.from.includes(f.form ?? formOf(f.entity)) || f.held !== ULTRA.item) return false;
    return D.hasZRing(battle.player);
}
// Showdown's runMegaEvo for Ultra Burst ("-burst"): the form for the battle, its ability, and Mega Showdown's line and effect
export function ultraBurst(battle, f, other) {
    if (!D.changeForm(battle, f, ULTRA.form, null)) return false;
    f.ability = f.info.ability ?? f.ability;
    battle.ultraUsed = true;
    (D.realBattle(battle).ultras ??= {})[D.memberKey(f.entity)] = ULTRA.form;
    D.say(battle, `§e${FUSION_TEXT.ultra.replace("%1$s", f.info.name)}`);
    playEffect(f.entity, "ultra_burst", true, null);
    if (other) D.entryAbility(battle, f, other);
    return true;
}
// one that burst earlier in the battle comes back Ultra, quietly
export function restoreUltra(battle, f) {
    const form = D?.realBattle(battle).ultras?.[D.memberKey(f?.entity)];
    if (!form || f.form === form) return;
    if (D.changeForm(battle, f, form, null)) f.ability = f.info.ability ?? f.ability;
}
