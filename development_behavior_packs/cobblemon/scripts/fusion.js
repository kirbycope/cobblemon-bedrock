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
//
// Ogerpon and Terapagos: Ogerpon's masks (FormChangeHeldItem) give it their look and Tera Type when held and take them
// back when taken; Terastallizing, it takes its Embody Aspect look and raises a stat. Terapagos is always Stellar, turns
// Terastal entering battle (Tera Shift), shrugs off the first hit at full HP (Tera Shell) and turns Stellar when it
// Terastallizes, clearing the weather and terrain (Teraform Zero). Liko's Pendant, carried for an hour, gives a Terapagos.
import { system } from "@minecraft/server";
import { FUSION_ITEMS, FUSION_EFFECTS, ULTRA, FUSION_TEXT, HELD_FORMS, PENDANT } from "./fusion_data.js";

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

// Myths and Legends' form changes (myths_and_legends.js): a form (or the standard one, null) at once, false when the
// species has no look for it
export function setForm(player, e, form) { const change = formChange(player, e, form); if (!change) return false; change(); return true; }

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
    keepForm(battle, f);
    D.say(battle, `§e${FUSION_TEXT.ultra.replace("%1$s", f.info.name)}`);
    playEffect(f.entity, "ultra_burst", true, null);
    if (other) D.entryAbility(battle, f, other);
    return true;
}
// the form a Pokemon took for the rest of the battle (Ultra Burst, Embody Aspect, Stellar), which it comes back in
function keepForm(battle, f) { (D.realBattle(battle).keptForms ??= {})[D.memberKey(f.entity)] = f.form; }
// one that burst (or Terastallized into another form) earlier in the battle comes back so, quietly
export function restoreUltra(battle, f) {
    const form = D?.realBattle(battle).keptForms?.[D.memberKey(f?.entity)];
    if (!form || f.form === form) return;
    if (D.changeForm(battle, f, form, null)) f.ability = f.info.ability ?? f.ability;
}

// --- Ogerpon's masks (FormChangeHeldItem) -------------------------------------------------------------------------------
const OGERPON = "cobblemon:p1017_ogerpon", TERAPAGOS = "cobblemon:p1024_terapagos";
const heldFormOf = (id, e) => (id && HELD_FORMS[id]?.species === e?.typeId ? HELD_FORMS[id] : null);
// CobbleEvents.heldItemChange: the item given back reverts its look and Tera Type, then the one given applies its own,
// at once (the masks name no effect)
export function heldChanged(player, e, from, to) {
    if (from === to || !e?.isValid) return;
    const off = heldFormOf(from, e), on = heldFormOf(to, e);
    if (!off && !on) return;
    D.setProp(e, D.TERA_TYPE, on ? on.tera[0] : off.tera[1]);
    formChange(player, e, on ? on.apply : off.revert)?.();
}
// the masks' onTakeItem: nothing takes a mask from Ogerpon (Knock Off, Trick, Thief)
export const heldFixed = (f) => !!heldFormOf(f?.held, f?.entity);
// and their onBasePower: Ogerpon holding its own mask hits 1.2 times as hard
// (f.form is a battle form only; the mask's own look is the Pokemon's variant, read when no battle form is on)
const lookIn = (f) => f.form ?? (f.entity ? formOf(f.entity) : null) ?? "";
export const maskBoost = (f) => heldFixed(f) && lookIn(f).includes(HELD_FORMS[f.held].apply);
// Ivy Cudgel's onPrepareHit: the type of the mask Ogerpon wears, or its own (Grass) with none
const CUDGEL = { "wellspring-mask": "water", "hearthflame-mask": "fire", "cornerstone-mask": "rock" };
export const ivyCudgelType = (f) => (f?.entity?.typeId === OGERPON && CUDGEL[lookIn(f).match(/[a-z]+-mask/)?.[0]]) || null;
// a Tera Type nothing changes (fixTera, the masks' callbacks, TeraShard's refusal): Ogerpon's its mask's, Terapagos's Stellar
export function fixedTera(e) {
    if (e?.typeId === TERAPAGOS) return "stellar";
    if (e?.typeId !== OGERPON) return null;
    const form = formOf(e) ?? "", mask = Object.values(HELD_FORMS).find((m) => m.species === OGERPON && form.includes(m.apply));
    return mask ? mask.tera[0] : "grass";
}
// TeraHatsLayer and the crystal shader leave Terapagos as it is
export const teraLookless = (e) => e?.typeId === TERAPAGOS;

// --- in battle ----------------------------------------------------------------------------------------------------------
const EMBODY = { embodyaspectteal: "spe", embodyaspecthearthflame: "atk", embodyaspectwellspring: "spd", embodyaspectcornerstone: "def" };
// battle_form ogerpon_embody and terapagos_stellar: the form, its ability, and Mega Showdown's effect for it
function battleForm(battle, f, form, effect) {
    if (!D.changeForm(battle, f, form, null)) return false;
    f.ability = f.info.ability ?? f.ability;
    keepForm(battle, f);
    if (effect && f.entity?.isValid) playEffect(f.entity, effect, true, null);
    return true;
}
// Showdown's terastallize: Ogerpon takes its Embody Aspect form (its mask's with embody-aspect) and raises its stat; a
// Terastal Terapagos turns Stellar; then AfterTerastallization, Teraform Zero
export function teraForm(battle, f) {
    const e = f?.entity;
    if (e?.typeId === OGERPON && !f.transformed) {
        const mask = lookIn(f).match(/[a-z]+-mask/)?.[0];
        // a look of two aspects is named by them sorted (port.py's look_combos): cornerstone-mask_embody-aspect
        if (battleForm(battle, f, mask ? [mask, "embody-aspect"].sort().join("_") : "embody-aspect", "end_rod")) embody(battle, f);
    } else if (e?.typeId === TERAPAGOS && f.form === "terastal-form" && !f.transformed) {
        battleForm(battle, f, "stellar-form", "end_rod");
        if (f.ability === "teraformzero") D.teraformZero(battle, f);
    }
}
// Embody Aspect's onStart: Terastallized Ogerpon raises its stat, entering or Terastallizing
export function embody(battle, f) {
    const stat = EMBODY[f?.ability];
    if (stat && f.tera && f.entity?.typeId === OGERPON) D.boost(battle, f, { [stat]: 1 }, f);
}
// Tera Shift (onSwitchIn): Terapagos turns Terastal entering battle, with Mega Showdown's terapagos_effect
export function teraShift(battle, f) {
    if (f?.ability !== "terashift" || f.entity?.typeId !== TERAPAGOS || f.transformed || f.form === "terastal-form") return false;
    D.say(battle, `§7${FUSION_TEXT.ability_generic.replace("%1$s", f.info.name).replace("%2$s", "Tera Shift")}`);
    return battleForm(battle, f, "terastal-form", "terapagos_effect");
}
// Tera Shell (onEffectiveness): at full HP, a damaging move that can hit it is not very effective, once worked out for the
// whole move (Mold Breaker passes through it, the ability being breakable)
export function teraShell(battle, d, move, ability, eff) {
    if (ability !== "terashell" || d?.form !== "terastal-form" || eff === 0 || move.category === "Status" || move.id === "struggle" || d.hp < d.stats.hp) return eff;
    d.gleam = `§7${FUSION_TEXT.terashell.replace("%1$s", d.info.name)}`;   // said after the move's own line (shellGleam)
    return 0.5;
}
// Tera Shell's -activate line, which Showdown sends after the move's: said once the move's first line is out
export function shellGleam(battle, d) { if (d?.gleam) { D.say(battle, d.gleam); d.gleam = null; } }
// Tera Starstorm (onModifyType, onModifyMove): Stellar-type from Terapagos-Stellar, Physical when Terastallized with the
// higher Attack, and striking every foe beside it
export function starstorm(a, move) {
    if (move?.id !== "terastarstorm" || a?.form !== "stellar-form") return null;
    const st = (k) => a.stats[k] * D.stage(a.stages[k] ?? 0);
    return { type: "stellar", category: a.tera && st("atk") > st("spa") ? "Physical" : move.category, target: "allAdjacentFoes" };
}

// --- Liko's Pendant (LikosPendant.inventoryTick) -----------------------------------------------------------------------
// each second a pendant in a player's inventory counts down (its time left as its lore); at nought it is used up and a
// wild Terapagos, Stellar and shiny at the shiny rate, appears two blocks before the player, hovering with no AI for a
// while, with the pendant_effect particle and terapagos_spawn sound
export function pendantTick(player, slot, stack) {
    if (!PENDANT || stack?.typeId !== PENDANT.item) return null;
    const left = Math.max(0, (stack.getDynamicProperty("mega_showdown:pendant_ticks") ?? PENDANT.ticks) - 20);
    if (left > 0) {
        stack.setDynamicProperty("mega_showdown:pendant_ticks", left);
        const m = Math.floor(left / 1200), sec = String(Math.floor((left % 1200) / 20)).padStart(2, "0");
        stack.setLore([`§f${m > 0 ? `${m}:${sec}` : sec}`]);
        return stack;
    }
    const yaw = (player.getRotation().y * Math.PI) / 180, at = { x: player.location.x - Math.sin(yaw) * 2, y: player.location.y, z: player.location.z + Math.cos(yaw) * 2 };
    const e = D.spawnWild(player.dimension, PENDANT.species, at);
    if (e) {
        try {
            e.addEffect("levitation", 100, { amplifier: 0, showParticles: false }); e.addEffect("slow_falling", 120, { amplifier: 0, showParticles: false });
            e.addEffect("slowness", 20000000, { amplifier: 255, showParticles: false });   // setNoAi, as the no_ai property is here (rules.js)
        } catch (err) { }
        playEffect(e, "pendant_effect", true, null);
    }
    return undefined;   // used up
}
