// CobbleCuisine's Mixer (MixerBlock, MixerBlockEntity, MixerMenu): six crafting slots (2 by 3, shapeless), three
// seasoning slots and the result. Its run button starts and stops it; running, with redstone power (mixerRequiresRedstone)
// and a recipe in the slots whose result fits, it mixes one a tick to 100, then the result goes in (three berries of
// one colour blend the shake of their ranks, ShakeBlendMath), each crafting slot gives up one (a bucket or bottle left
// goes to a container beside it, down first, else it drops on top) and each seasoning a processor reads is used up.
// Kept as a world property per Mixer: { s: [6 crafting, 3 seasoning, result], r: running }, each slot [id, count] or
// [id, count, { name, lore }] with the stack's own name and lore kept as they are. Hoppers fill it from above (a
// seasoning to the seasoning slots) and the sides, and take the result from below. Broken, it drops what it held.
// Cobblemon seasons the result as its campfire pot does (pot.season: an Aprijuice's ride boosts, a drink's seasonings);
// the shakes' EVs and flavour and the drinks' meal powers are this add-on's (cobblecuisine.js).
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import * as cc from "./cobblecuisine.js";
import { MIXER_RECIPES } from "./mixer_recipes.js";
import { MIXER_LAYOUT } from "./mixer_layout.js";
import { keyed } from "./text.js";

let api = null, SEASONINGS = {}, warn = () => () => { };
let FILTERS = {}, POT_SEASONINGS = new Set(), FLAVOURED = {};   // Cobblemon's campfire pot's, with this add-on's (pot.seasonings)
export function init(deps) { ({ api, SEASONINGS, warn } = deps); }
export async function learnSeasonings() {
    const pot = await api.request("pot.seasonings");
    FILTERS = pot.filters ?? {}; POT_SEASONINGS = new Set(pot.items ?? []);
    FLAVOURED = Object.fromEntries(Object.entries(pot.flavours ?? {}).map(([id, flavours]) => [id, { flavours }]));
}

const UI = "textures/ui/cobblemon";
const COLOURS = ["red", "blue", "green", "yellow", "pink", "white", "black"];
export const colourOf = (typeId) => (typeId?.startsWith("cobblecuisine:mixer_") && COLOURS.includes(typeId.slice(20)) ? typeId.slice(20) : null);
const SITES = "cobblemon:mixer_sites", TIME = 100, RESULT = 9;
const keyOf = (block) => `cobblemon:mixer|${block.dimension.id}|${block.location.x},${block.location.y},${block.location.z}`;
const progressOf = new Map(), open = new Map();
const REMAINDERS = { "minecraft:milk_bucket": "minecraft:bucket", "minecraft:water_bucket": "minecraft:bucket", "minecraft:honey_bottle": "minecraft:glass_bottle",
    "minecraft:potion": "minecraft:glass_bottle", "minecraft:dragon_breath": "minecraft:glass_bottle" };
const HOPPER_INTO = [["above", 0, true], ["north", 3], ["south", 2], ["west", 5], ["east", 4]];   // where the hopper is, the facing_direction that points at the Mixer
const INV = [...Array(27).keys()].map((i) => i + 9).concat([...Array(9).keys()]);   // the form's inventory rows, then the hotbar
const UI_SLOTS = [RESULT, 0, 1, 2, 3, 4, 5, 6, 7, 8];

// --- slots: an item stack as [id, count, { name, lore }] and back -------------------------------------------------------------
export function stackSlot(item) {
    if (!item) return null;
    const lore = item.getLore?.() ?? [], name = item.nameTag || null;
    return lore.length || name ? [item.typeId, item.amount, { ...(name ? { name } : {}), ...(lore.length ? { lore } : {}) }] : [item.typeId, item.amount];
}
export function slotStack(s) {
    const stack = new ItemStack(s[0], s[1]);
    if (s[2]?.name) stack.nameTag = s[2].name;
    if (s[2]?.lore?.length) stack.setLore(s[2].lore);
    return stack;
}
export const sameSlot = (a, b) => !!a && !!b && a[0] === b[0] && JSON.stringify(a[2] ?? null) === JSON.stringify(b[2] ?? null);
function maxStack(id) { try { return new ItemStack(id, 1).maxAmount; } catch (e) { return 64; } }
const fits = (here, item) => !here || (sameSlot(here, item) && here[1] < maxStack(item[0]));
// into the given slots: onto stacks of the same item first, then empty ones (moveItemStackTo); the count left
function moveInto(slots, get, set, item, count) {
    const most = maxStack(item[0]);
    for (const pass of [true, false]) for (const n of slots) {
        if (!count) return 0;
        const here = get(n);
        if (pass ? !(sameSlot(here, item) && here[1] < most) : here) continue;
        const take = Math.min(count, most - (here?.[1] ?? 0));
        set(n, [item[0], (here?.[1] ?? 0) + take, ...item.slice(2)]); count -= take;
    }
    return count;
}
const less = (s) => (s[1] > 1 ? [s[0], s[1] - 1, ...s.slice(2)] : null);

// --- a Mixer's state -----------------------------------------------------------------------------------------------------------
function dataOf(block) {
    try { return JSON.parse(world.getDynamicProperty(keyOf(block)) ?? "null") ?? { s: Array(10).fill(null), r: false }; } catch (e) { return { s: Array(10).fill(null), r: false }; }
}
function site(block, on) {
    const sites = new Set(JSON.parse(world.getDynamicProperty(SITES) ?? "[]")), key = keyOf(block);
    if (on === sites.has(key)) return;
    if (on) sites.add(key); else sites.delete(key);
    world.setDynamicProperty(SITES, JSON.stringify([...sites]));
}
function save(block, data) { world.setDynamicProperty(keyOf(block), data ? JSON.stringify(data) : undefined); }
function playAt(block, sound) { try { block.dimension.playSound(sound, { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 }); } catch (e) { } }
const isSeasoning = (id) => POT_SEASONINGS.has(id) || !!SEASONINGS[id];

// MixerShapelessRecipe.matches: each stack takes the first ingredient left that accepts it, and none may be left over
export function recipeFor(ids) {
    const items = ids.filter(Boolean);
    return MIXER_RECIPES.find((r) => {
        const left = [...r.ing];
        for (const id of items) { const i = left.findIndex((ing) => ing.includes(id)); if (i < 0) return false; left.splice(i, 1); }
        return !left.length;
    }) ?? null;
}
// the stack the recipe makes from these slots, as a slot, and the seasonings it uses up: its result (or the blended shake)
// seasoned by Cobblemon (pot.season), then the shake's EVs and flavour or the drink's meal powers
const seasoned = new Map();   // the last answers, by what was asked: a tick does not wait on the core
export function resultKey(recipe, grid, seasoningIds) { return JSON.stringify([recipe.id, grid, seasoningIds]); }
export async function resultOf(recipe, grid, seasoningIds) {
    const shake = cc.feedKind(recipe.out) === "shake" ? cc.blendShake(grid) : null, out = shake ?? recipe.out;
    const filter = FILTERS[recipe.tag] ?? [], used = seasoningIds.filter((id) => id && filter.includes(id));
    const core = await api.request("pot.season", { out, count: recipe.n, proc: recipe.proc, seasonings: used });
    const lore = [...(core.lore ?? [])], consumes = new Set(core.consumes ?? []);
    if (recipe.proc.includes("cobblecuisine:meal_effects")) lore.push(...cc.mealLore(cc.seasonedMeal(used, SEASONINGS)));
    const sh = cc.shakeSeasoned(recipe.proc, used, { ...FLAVOURED, ...SEASONINGS });   // a berry's flavours are Cobblemon's
    if (sh) lore.push(...cc.shakeExtrasLore(sh.extras, sh.flavour));
    if (recipe.proc.includes("cobblecuisine:shake_effects")) for (const id of used) if (cc.seasoningStat(id)) consumes.add(id);
    const extra = { ...(core.name ? { name: core.name } : {}), ...(lore.length ? { lore } : {}) };
    return { slot: Object.keys(extra).length ? [core.item, core.count, extra] : [core.item, core.count], consumes: [...consumes] };
}
function cachedResult(recipe, grid, seasoningIds) {
    const key = resultKey(recipe, grid, seasoningIds);
    if (!seasoned.has(key)) {
        seasoned.set(key, null);
        resultOf(recipe, grid, seasoningIds).then((r) => { seasoned.set(key, r); if (seasoned.size > 256) seasoned.delete(seasoned.keys().next().value); })
            .catch((e) => { seasoned.delete(key); warn("mixer")(e); });
    }
    return seasoned.get(key);
}
function powered(block) {
    if (!cc.SETTINGS.globalSettings.mixerRequiresRedstone) return true;
    for (const side of ["above", "below", "north", "south", "east", "west"]) {
        try { if ((block[side]()?.getRedstonePower() ?? 0) > 0) return true; } catch (e) { }
    }
    try { return (block.getRedstonePower() ?? 0) > 0; } catch (e) { return false; }
}
function showState(block, cooking, hasResult) {
    try {
        let p = block.permutation;
        if (p.getState("cobblemon:cooking") !== cooking) p = p.withState("cobblemon:cooking", cooking);
        if (p.getState("cobblemon:has_result") !== hasResult) p = p.withState("cobblemon:has_result", hasResult);
        if (p !== block.permutation) block.setPermutation(p);
    } catch (e) { }
}
// a remainder into a container beside the Mixer (REMAINDER_OUTPUT_ORDER), else dropped on top
function leftover(block, id, count) {
    let left = new ItemStack(id, count);
    for (const side of ["below", "north", "south", "east", "west", "above"]) {
        try { const c = block[side]()?.getComponent("minecraft:inventory")?.container; if (c) left = c.addItem(left); } catch (e) { }
        if (!left) return;
    }
    try { const e = block.dimension.spawnItem(left, { x: block.location.x + 0.5, y: block.location.y + 1.1, z: block.location.z + 0.5 }); e.clearVelocity(); e.applyImpulse({ x: 0, y: 0.1, z: 0 }); } catch (e) { }
}
const ids = (slots) => slots.map((s) => s?.[0] ?? null);
function tick(block) {
    const key = keyOf(block), data = dataOf(block);
    let progress = progressOf.get(key) ?? 0, cooking = false;
    const recipe = data.r && powered(block) ? recipeFor(ids(data.s.slice(0, 6))) : null;
    const made = recipe && cachedResult(recipe, ids(data.s.slice(0, 6)), ids(data.s.slice(6, 9)));
    if (made) {
        const out = data.s[RESULT];
        if (!out || (sameSlot(out, made.slot) && out[1] + made.slot[1] <= maxStack(made.slot[0]))) {
            cooking = true;
            progress += 2;
            if (progress % 20 === 0) playAt(block, "block.brewing_stand.brew");
            if (progress >= TIME) {
                progress = 0;
                data.s[RESULT] = [made.slot[0], (out?.[1] ?? 0) + made.slot[1], ...made.slot.slice(2)];
                const remainders = {};
                for (let n = 0; n < 6; n++) {
                    const s = data.s[n];
                    if (!s) continue;
                    if (REMAINDERS[s[0]]) remainders[REMAINDERS[s[0]]] = (remainders[REMAINDERS[s[0]]] ?? 0) + 1;
                    data.s[n] = less(s);
                }
                for (let n = 6; n < 9; n++) {
                    const s = data.s[n];
                    if (!s || !made.consumes.includes(s[0])) continue;
                    if (REMAINDERS[s[0]]) remainders[REMAINDERS[s[0]]] = (remainders[REMAINDERS[s[0]]] ?? 0) + 1;
                    data.s[n] = less(s);
                }
                for (const [id, count] of Object.entries(remainders)) leftover(block, id, count);
                save(block, data);
                playAt(block, "block.brewing_stand.brew");
            }
        }
    }
    if (!cooking) progress = 0;
    progressOf.set(key, progress);
    showState(block, cooking, !!data.s[RESULT]);
    if (cooking && Math.random() < 0.33) try { block.dimension.spawnParticle("minecraft:bubble_column_up_particle", { x: block.location.x + 0.5, y: block.location.y + 0.8, z: block.location.z + 0.5 }); } catch (e) { }
    return data;
}
function hopperAt(block) {
    if (block?.typeId !== "minecraft:hopper") return null;
    try { if (block.permutation.getState("toggle_bit")) return null; } catch (e) { }
    return block.getComponent("minecraft:inventory")?.container ?? null;
}
// the hoppers: one item each eight ticks, from above (a seasoning to the seasoning slots, else crafting) and the sides
// (crafting), the result into a hopper below (MixerBlockEntity.canInsert, canExtract)
function hoppers(block) {
    let data = null, changed = false;
    for (const [side, facing, seasoningSlots] of HOPPER_INTO) {
        let from; try { from = block[side](); } catch (e) { continue; }
        const container = hopperAt(from);
        if (!container) continue;
        try { if (from.permutation.getState("facing_direction") !== facing) continue; } catch (e) { continue; }
        data ??= dataOf(block);
        for (let i = 0; i < container.size; i++) {
            const item = stackSlot(container.getItem(i));
            if (!item) continue;
            const slots = seasoningSlots && isSeasoning(item[0]) ? [6, 7, 8] : [0, 1, 2, 3, 4, 5];
            const n = slots.find((k) => fits(data.s[k], item));
            if (n === undefined) continue;
            data.s[n] = [item[0], (data.s[n]?.[1] ?? 0) + 1, ...item.slice(2)];
            container.setItem(i, item[1] > 1 ? slotStack(less(item)) : undefined);
            changed = true;
            break;
        }
    }
    const below = hopperAt(block.below());
    if (below) {
        data ??= dataOf(block);
        const out = data.s[RESULT];
        if (out && !below.addItem(slotStack([out[0], 1, ...out.slice(2)]))) { data.s[RESULT] = less(out); changed = true; }
    }
    if (changed) save(block, data);
}
let ticks = 0;
system.runInterval(() => {
    ticks += 2;
    for (const key of JSON.parse(world.getDynamicProperty(SITES) ?? "[]")) {
        const [, dimId, pos] = key.split("|"), [x, y, z] = pos.split(",").map(Number);
        let block;
        try { block = world.getDimension(dimId).getBlock({ x, y, z }); } catch (e) { continue; }
        if (!block) continue;   // not loaded
        if (!colourOf(block.typeId)) {
            // gone some way other than a player breaking it (an explosion): what it held drops there
            const data = (() => { try { return JSON.parse(world.getDynamicProperty(key) ?? "null"); } catch (e) { return null; } })();
            for (const s of data?.s ?? []) if (s) try { block.dimension.spawnItem(slotStack(s), { x: x + 0.5, y: y + 0.5, z: z + 0.5 }); } catch (e) { }
            world.setDynamicProperty(key, undefined);
            const sites = new Set(JSON.parse(world.getDynamicProperty(SITES) ?? "[]")); sites.delete(key);
            world.setDynamicProperty(SITES, JSON.stringify([...sites]));
            continue;
        }
        if (ticks % 8 === 0) hoppers(block);
        tick(block);
    }
}, 2);
world.afterEvents.playerPlaceBlock.subscribe(({ block }) => { if (colourOf(block?.typeId)) { save(block, null); site(block, true); } });
world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation }) => {
    if (!colourOf(brokenBlockPermutation?.type?.id)) return;
    const data = dataOf(block), at = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
    for (const s of data.s) if (s) try { block.dimension.spawnItem(slotStack(s), at); } catch (e) { }
    save(block, null); site(block, false);
});
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { block, player, isFirstEvent } = event;
    if (!colourOf(block?.typeId) || player.isSneaking) return;
    event.cancel = true;
    if (!isFirstEvent) return;
    system.run(() => { if (block.isValid) { site(block, true); show(block, player).catch(warn("mixer screen")); } });
});

// --- MixerScreen, as the form cbm:mixer --------------------------------------------------------------------------------------------
// Its slots in MixerMenu's order (the result, the six crafting slots, the three seasoning slots), then the inventory, the
// run button and the result's preview. As with the campfire pot, an inventory slot clicked is picked up, a Mixer slot then
// takes one of it (a seasoning slot only a seasoning), the picked slot clicked again moves its stack in (quickMoveStack), a
// Mixer slot clicked with nothing picked goes back to the inventory, and the screen is shown again after every click.
// The icons and names are Cobblemon's (item.icons, item.name)
const icons = new Map(), names = new Map();
async function learn(idList) {
    const want = [...new Set(idList.filter((id) => id && !icons.has(id)))];
    if (want.length) Object.entries((await api.request("item.icons", { items: want })).icons ?? {}).forEach(([id, path]) => icons.set(id, path));
    for (const id of new Set(idList.filter((id) => id && !names.has(id)))) names.set(id, String(await api.request("item.name", { item: id }).catch(() => id)));
}
const iconOf = (id) => (id ? icons.get(id) ?? `${UI}/pot/unknown` : `${UI}/pot/none`);
function utf8Length(ch) { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
export function padBytes(value, width) {
    let out = "", used = 0;
    for (const ch of String(value ?? "")) { const n = utf8Length(ch); if (used + n > width) break; out += ch; used += n; }
    return out + " ".repeat(width - used);
}
async function show(block, player) {
    const colour = colourOf(block.typeId);
    if (!colour) return;
    const st = open.get(player.id) ?? { picked: null };
    st.block = block; open.set(player.id, st);
    const data = dataOf(block), inv = player.getComponent("minecraft:inventory")?.container;
    const progress = progressOf.get(keyOf(block)) ?? 0;
    const recipe = recipeFor(ids(data.s.slice(0, 6)));
    const preview = recipe && !data.s[RESULT] ? (await resultOf(recipe, ids(data.s.slice(0, 6)), ids(data.s.slice(6, 9))).catch(() => null))?.slot : null;
    const invItems = INV.map((slot) => inv?.getItem(slot));
    await learn([...data.s.map((s) => s?.[0]), ...invItems.map((it) => it?.typeId), preview?.[0]]);
    const v = { jar: progress > 0 ? `${colour.slice(0, 3)}_mf${String(Math.min(12, Math.floor((progress * 48) / TIME / 4))).padStart(2, "0")}` : "nonenone",   // the jar's fill texture, by name
                sel: st.picked === null ? "s--" : `s${String(st.picked).padStart(2, "0")}`, col: colour.slice(0, 3), title: "Mixer" };   // the screen's textures go by the colour's first three letters
    const form = new ActionFormData().title("cbm:mixer").body(MIXER_LAYOUT.map(([key, width]) => (width ? padBytes(v[key] ?? "", width) : v[key] ?? "")).join(""));
    const slotText = (id, count, shown) => (!id ? "" : padBytes(count > 1 ? `§r${count}` : "", 5) + (shown ?? names.get(id) ?? id).replace(/§./g, ""));
    for (const n of UI_SLOTS) { const s = data.s[n]; form.button(slotText(s?.[0], s?.[1] ?? 0, s?.[2]?.name), iconOf(s?.[0])); }
    for (const it of invItems) form.button(slotText(it?.typeId, it?.amount ?? 0, it?.nameTag || undefined), iconOf(it?.typeId));
    const on = powered(block);
    form.button(data.r ? (on ? keyed("cbm.cc.stop", "Stop") : keyed("cbm.cc.needs_power", "Needs redstone power")) : keyed("cbm.cc.start", "Start"), `${UI}/mixer/${data.r ? (on ? "run_stop" : "run_nopower") : "run_start"}`);
    form.button("", preview ? iconOf(preview[0]) : `${UI}/pot/none`);
    const r = await form.show(player);
    if (r.canceled || !block.isValid || !colourOf(block.typeId)) { open.delete(player.id); return; }
    const pick = r.selection, d = dataOf(block), first = UI_SLOTS.length, runAt = first + 36;
    const invGet = (n) => stackSlot(inv.getItem(INV[n - first]));
    const invSet = (n, s) => inv.setItem(INV[n - first], s ? slotStack(s) : undefined);
    const toInventory = (s) => moveInto([...Array(36).keys()].map((i) => i + first), invGet, invSet, s, s[1]);
    const set = (n, s) => { d.s[n] = s; };
    if (pick === runAt) {
        d.r = !d.r;   // MixerMenu.onButtonClick: TOGGLE_RUNNING
        playAt(block, "random.click");
    } else if (pick >= first && pick < runAt) {
        const here = invGet(pick);
        if (st.picked === pick && here) {
            let left = moveInto([0, 1, 2, 3, 4, 5], (n) => d.s[n], set, here, here[1]);
            if (left && isSeasoning(here[0])) left = moveInto([6, 7, 8], (n) => d.s[n], set, here, left);
            invSet(pick, left ? [here[0], left, ...here.slice(2)] : null); st.picked = null;
        } else st.picked = here ? pick : null;
    } else if (pick < first) {
        const n = UI_SLOTS[pick], held = st.picked !== null ? invGet(st.picked) : null;
        if (held && n !== RESULT && (n < 6 || isSeasoning(held[0]))) {
            const there = d.s[n];
            if (!there) {
                d.s[n] = [held[0], 1, ...held.slice(2)]; invSet(st.picked, less(held));
                if (held[1] > 1) { save(block, d); system.run(() => show(block, player).catch(warn("mixer screen"))); return; }
            } else if (sameSlot(there, held)) {
                const take = Math.min(maxStack(held[0]) - there[1], held[1]);
                d.s[n] = [there[0], there[1] + take, ...there.slice(2)]; invSet(st.picked, held[1] - take ? [held[0], held[1] - take, ...held.slice(2)] : null);
            } else { d.s[n] = held; invSet(st.picked, there); }
            st.picked = null;
        } else if (d.s[n]) {
            const left = toInventory(d.s[n]);
            d.s[n] = left ? [d.s[n][0], left, ...d.s[n].slice(2)] : null;
        }
    }
    save(block, d);
    showState(block, (progressOf.get(keyOf(block)) ?? 0) > 0, !!d.s[RESULT]);
    system.run(() => show(block, player).catch(warn("mixer screen")));
}
