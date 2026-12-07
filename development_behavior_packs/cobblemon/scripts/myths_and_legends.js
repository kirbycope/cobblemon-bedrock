// Myths and Legends by D0ctorLeon (ported with the author's permission; MYTHS_AND_LEGENDS_LICENSE.txt), from
// scripts/myths_and_legends_data.js.
//
// Spawning: the mod's spawns join the world pool (main.js's specialSpawn draws them about each player), each needing
// items in that player's inventory (ItemRequirementsCondition) and some a party (PartyRequirementsCondition); a spawn
// that comes takes the items it consumes under the item consumption mode (RequirementJson.Item.consumes,
// SpawnItemCosts). A key item used without sneaking forces a spawn (KeyItem.use, ForceSpawningUtils): one of the pool's
// spawns that names that item, in the force spawn bucket, at the first place round the player it fits, then the item's
// cooldown (CooldownLedger). Each player can turn legendary and mythical spawning off for themselves (/mal legendary,
// LegendaryPreferenceCondition, SpawnEventListener), and a legendary, mythical, Ultra Beast or shiny spawn can be
// broadcast (off by default).
//
// Form changes (mal_transformations): a held item gives its form while held (HeldItemTransformation; Ogerpon's masks
// share Mega Showdown's, fusion.js), an interaction item toggles a form from the interaction wheel, and a fusion item
// fuses a Pokemon with a partner from the party, which it keeps until unfused (FusionHandler).
//
// The Zygarde Cube holds up to 95 Zygarde Cells and 5 Zygarde Cores, each half of its charge, and has a mode (Off,
// Collect, Catch). Zygarde itself is not in the port, so the Cube keeps its cells and cores and nothing summons.
//
// Not ported: counting items inside bundles and shulker boxes (a script cannot read them), the item tooltips, the
// spawn debug command, Xaero's waypoints and the settings screen (/scriptevent cobblemon:mal_config instead).
import { world, system, ItemStack, EntityComponentTypes, EquipmentSlot, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { MAL_KEY_ITEMS, MAL_SPAWNS, MAL_RULES, MAL_TEXT } from "./myths_and_legends_data.js";
import { HELD_FORMS } from "./fusion_data.js";
import { makeSettings } from "./settings.js";
import { labelsOf } from "./spawn_notification.js";

let D;
export function initMal(deps) { D = deps; }

// ConfigVariables, its defaults; inventory_check_shulker_boxes and _bundles have nothing to switch here
const config = makeSettings("Myths and Legends", "cobblemon:mal_config", {
    item_consumption_mode: 1, form_changes: true,
    enable_force_spawning: true, force_spawning_spawn_pool: "ultra-rare", force_spawn_check_width: 100, force_spawn_check_height: 50,
    enable_vouchers: false, force_spawn_item_cooldown: 20, global_item_cooldown: false, force_spawning_vouchers: 1, global_item_vouchers: false,
    isBroadcastEnabled: false,
    broadcast: { BroadcastToAll: true, Legendarys: true, Mythicals: true, UltraBeasts: false, Location: true, Shiny: false, Level: true },
});
export const SETTINGS = config.values;
export const configure = (message) => config.configure(message);
export function loadSettings() { config.load(); }

// the mod's English text, its %s and %1$s filled in order
export function t(key, ...args) {
    let n = 0;
    return String(MAL_TEXT[key] ?? key).replace(/%(\d+\$)?s/g, (_, pos) => String(args[pos ? Number(pos.slice(0, -1)) - 1 : n++] ?? "")).replace(/%%/g, "%");
}
const KEY_ITEMS = new Set(MAL_KEY_ITEMS);
export const isKeyItem = (id) => KEY_ITEMS.has(id);
const itemLabel = (id) => MAL_TEXT[`item.${id.slice(id.indexOf(":") + 1)}`] ?? D.itemName(id);
const say = (player, text) => { try { player.sendMessage(text); } catch (e) { } };
const bar = (player, text) => { try { player.onScreenDisplay.setActionBar(text); } catch (e) { } };

// --- the player's inventory (InventoryTracking): the main inventory and the off hand ----------------------------------
function slotsOf(player) {
    const out = [], inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    for (let i = 0; inv && i < inv.size; i++) {
        const it = inv.getItem(i);
        if (it) out.push({ it, put: (s) => inv.setItem(i, s) });
    }
    try {
        const eq = player.getComponent(EntityComponentTypes.Equippable), off = eq?.getEquipment(EquipmentSlot.Offhand);
        if (off) out.push({ it: off, put: (s) => eq.setEquipment(EquipmentSlot.Offhand, s) });
    } catch (e) { }
    return out;
}
export function countOf(player, id) { return slotsOf(player).reduce((n, s) => n + (s.it.typeId === id ? s.it.amount : 0), 0); }
function take(player, id, amount) {
    for (const s of slotsOf(player)) {
        if (amount <= 0) break;
        if (s.it.typeId !== id) continue;
        const n = Math.min(amount, s.it.amount);
        amount -= n;
        if (n >= s.it.amount) s.put(undefined); else { s.it.amount -= n; s.put(s.it); }
    }
    return amount <= 0;
}

// --- requirements and costs ---------------------------------------------------------------------------------------------
// ItemRequirementsCondition.fitsInventory: the counts each item needs, summed, all held
function itemsFit(player, items) {
    const need = new Map();
    for (const [id, n] of items) need.set(id, (need.get(id) ?? 0) + n);
    for (const [id, n] of need) if (countOf(player, id) < n) return false;
    return true;
}
// PartyRequirementsCondition: so many of each species in the party
function partyFits(player, party) {
    if (!party?.length) return true;
    const names = D.partyOf(player.id).map((s) => D.speciesName(s.rec.t));
    return party.every(([species, n]) => names.filter((s) => s === species).length >= n);
}
// RequirementJson.Item.consumes: c current, k a key item's old style, x the old custom style
export function consumes([, , consume, style], mode, forced) {
    if (style === "x") return mode === 3 || (mode === 2 && forced) || ((mode === 1 || mode === 4) && consume === true);
    if (style === "k" && mode === 1) return true;
    return mode === 3 || ((mode === 1 || (mode === 2 && forced)) && consume !== false) || (mode === 4 && consume === true);
}
// SpawnItemCosts.reserve and commit: the items a spawn consumes, taken once it has come
function charge(player, entry, forced) {
    const mode = SETTINGS.item_consumption_mode;
    if (mode === 0) return;
    for (const item of entry.items ?? []) if (consumes(item, mode, forced)) take(player, item[0], item[1]);
}
// the Pokemon's labels say legendary or mythical (SpawnPoolInjectionHelper.isLegendary)
const labels = (typeId, variant) => { try { return labelsOf(typeId, variant ?? 0); } catch (e) { return []; } };
export const isLegend = (typeId, variant) => labels(typeId, variant).some((l) => l === "legendary" || l === "mythical");
// PlayerData.legendarySpawningEnabled, on by default
export const legendsOn = (player) => player.getDynamicProperty("mythsandlegends:legendary") !== false;
function fitsPlayer(player, entry) {
    if (entry.legend && !legendsOn(player)) return false;
    if (entry.thunder !== undefined && (D.weatherIn(player.dimension) === "Thunder") !== entry.thunder) return false;
    return itemsFit(player, entry.items ?? []) && partyFits(player, entry.party);
}
// the mod's spawns this player meets the items, party and preference of, for main.js's specialSpawn to add to the pool
export function entriesFor(player) { return MAL_SPAWNS.filter((e) => fitsPlayer(player, e)); }
// a spawn the pool drew for this player: a legendary one they have turned off is cancelled (SpawnEventListener)
export const refuses = (player, drawn) => !!player && !legendsOn(player) && (drawn.legend || isLegend(drawn.entity));
// a natural spawn about a player with legendary spawning off, taken back
export function refusesWild(entity) {
    if (!isLegend(entity.typeId, D.variantOf(entity))) return false;
    const player = entity.dimension.getPlayers({ location: entity.location, maxDistance: 128, closest: 1 })[0];
    return !!player && !legendsOn(player);
}
// one of the mod's spawns came for this player: its costs
export function spawned(player, drawn, forced = false) { if (drawn?.mal && player?.isValid) charge(player, drawn, forced); }

// --- broadcasts (SpawnEventListener) ------------------------------------------------------------------------------------
export function broadcast(entity, player) {
    if (!SETTINGS.isBroadcastEnabled || !entity?.isValid || D.prop(entity, D.OWNER) !== undefined) return;
    const variant = D.variantOf(entity), l = labels(entity.typeId, variant), b = SETTINGS.broadcast;
    const legendary = l.includes("legendary"), mythical = l.includes("mythical"), ultra = l.includes("ultra_beast"), shiny = !!D.VARIANT_LOOKS[entity.typeId]?.[variant]?.[2];
    if (!(legendary || mythical || ultra || (b.Shiny && shiny))) return;
    const { x, y, z } = entity.location;
    let text = t("chat.mythsandlegends.broadcast.spawn", D.POKEMON[entity.typeId]?.name ?? entity.typeId);
    if (b.Location) text += "§a" + t("chat.mythsandlegends.broadcast.location", Math.floor(x), Math.floor(y), Math.floor(z));
    if (legendary && b.Legendarys) text += "§6" + t("chat.mythsandlegends.broadcast.legendary");
    if (mythical && b.Mythicals) text += "§5" + t("chat.mythsandlegends.broadcast.mythical");
    if (ultra && b.UltraBeasts) text += "§3" + t("chat.mythsandlegends.broadcast.ultrabeast");
    if (shiny && b.Shiny) text += "§d" + t("chat.mythsandlegends.broadcast.shiny");
    if (b.Level) text += "§e" + t("chat.mythsandlegends.broadcast.level", D.prop(entity, D.LEVEL) ?? "?");
    if (b.BroadcastToAll) for (const p of world.getAllPlayers()) say(p, text);
    else if (player) say(player, text);
}

// --- cooldowns (CooldownLedger, ItemCooldownStorage) --------------------------------------------------------------------
const GLOBAL = "mythsandlegends:global_cooldown_tracker", LEDGER = "mythsandlegends:cooldowns";
function ledger() { try { return JSON.parse(world.getDynamicProperty(LEDGER) ?? "{}"); } catch (e) { return {}; } }
function saveLedger(l) { world.setDynamicProperty(LEDGER, JSON.stringify(l)); }
const entryOf = (l, player, item) => l[player]?.[item] ?? [0, 0, 0];   // [lastUse, uses, blockedUntil]
const activeUses = ([last, uses], now, window) => (now - last >= window ? 0 : uses);
const limit = () => (SETTINGS.enable_vouchers ? Math.max(1, SETTINGS.force_spawning_vouchers) : 1);
const windowMs = () => Math.max(0, SETTINGS.force_spawn_item_cooldown) * 1000;
function remaining(player, item, now = Date.now(), l = ledger()) {
    const w = windowMs();
    if (w <= 0) return 0;
    const quota = entryOf(l, player, SETTINGS.global_item_vouchers ? GLOBAL : item);
    let end = activeUses(quota, now, w) >= limit() ? quota[0] + w : 0;
    if (SETTINGS.global_item_cooldown) end = Math.max(end, entryOf(l, player, GLOBAL)[2]);
    return Math.max(0, end - now);
}
function usesOf(player, item, now = Date.now(), l = ledger()) { return activeUses(entryOf(l, player, item), now, windowMs()); }
function record(player, item, now = Date.now()) {
    const l = ledger(), w = windowMs(), lim = limit();
    const count = Math.min(lim, activeUses(entryOf(l, player, item), now, w) + 1);
    const global = entryOf(l, player, GLOBAL), total = Math.min(lim, activeUses(global, now, w) + 1);
    let blocked = global[2];
    if (SETTINGS.global_item_cooldown && (SETTINGS.global_item_vouchers ? total : count) >= lim) blocked = now + w;
    l[player] ??= {};
    l[player][item] = [now, count, 0];
    l[player][GLOBAL] = [now, total, blocked];
    saveLedger(l);
}
function hasVoucher(player, item) {
    if (windowMs() === 0) return true;
    return remaining(player, item) === 0 && usesOf(player, SETTINGS.global_item_vouchers ? GLOBAL : item) + 1 <= limit();
}
// Commands.formatTicksToTime
function formatTime(ms) {
    const s = Math.ceil(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
    return h > 0 ? `${h}h ${m % 60}m ${s % 60}s` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}
// the item's cooldown bar (ItemCooldowns), by its category, the item's own id
function showCooldown(player, item) {
    const ms = remaining(player.id, item);
    // a few ticks on, after the use's own short cooldown (the item's minecraft:cooldown) has begun
    if (ms > 0 && item !== "mythsandlegends:zygarde_cube") system.runTimeout(() => { try { player.startItemCooldown(item.replace(":", "_"), Math.ceil(ms / 50) - 3); } catch (e) { } }, 3);
}

// --- force spawning (ForceSpawningUtils.forceSpawnInternal) -------------------------------------------------------------
// ok(text) / fail(text): to the command's sender, or the player's action bar
export function forceSpawn(player, item, { consumeVoucher = true, ignoreCooldown = false, tell } = {}) {
    const fail = (text) => { if (tell) tell(false, text); else bar(player, text); return false; };
    const okay = (text) => { if (tell) tell(true, text); else bar(player, text); return true; };
    if (!SETTINGS.enable_force_spawning) return fail(t("commands.mythsandlegends.forcespawn.error.disabled"));
    if (item === "mythsandlegends:zygarde_cube") return fail(t("mythsandlegends.cube.not_ready"));
    if (!isKeyItem(item)) return fail(t("commands.mythsandlegends.forcespawn.error.invalid_item", item));
    if (countOf(player, item) < 1) return fail(t("commands.mythsandlegends.forcespawn.error.missing_key_item", itemLabel(item)));
    if (!ignoreCooldown) {
        const ms = remaining(player.id, item);
        if (ms > 0) return fail(t("commands.mythsandlegends.forcespawn.error.cooldown", formatTime(ms)));
    }
    if (SETTINGS.enable_vouchers && consumeVoucher && !hasVoucher(player.id, item)) return fail(t("commands.mythsandlegends.forcespawn.error.no_vouchers", SETTINGS.force_spawning_vouchers));
    const pool = SETTINGS.force_spawning_spawn_pool;
    const valid = MAL_SPAWNS.filter((e) => (e.items ?? []).some(([id]) => id === item) && (!pool || e.bucket.toLowerCase() === pool.toLowerCase()));
    const name = item.slice(item.indexOf(":") + 1);
    if (!valid.length) return fail(t("commands.mythsandlegends.forcespawn.error.no_match", name));
    // the details whose player conditions hold; then places across the spawning zone (width by width, height tall,
    // about the player), in random order, the first detail that fits the first place that takes one
    const fitting = valid.filter((e) => fitsPlayer(player, e));
    const half = Math.max(1, Math.floor(SETTINGS.force_spawn_check_width / 2)), height = SETTINGS.force_spawn_check_height;
    const dim = player.dimension, p = player.location;
    let found = null;
    for (let n = 0; n < 64 && fitting.length && !found; n++) {
        const c = { x: Math.floor(p.x + (Math.random() * 2 - 1) * half), y: Math.floor(p.y), z: Math.floor(p.z + (Math.random() * 2 - 1) * half) };
        const where = D.spawnerSpot(dim, c);
        if (!where || Math.abs(where.spot.y - p.y) > height / 2) continue;
        const here = D.spawnsAt(dim, where, false, fitting);
        const drawn = here?.fits.find((e) => fitting.includes(e));
        if (drawn) found = { drawn, spot: where.spot };
    }
    if (!found) return fail(t(fitting.length ? "commands.mythsandlegends.forcespawn.error.no_context" : "commands.mythsandlegends.forcespawn.error.no_match", name));
    let entity;
    try { entity = D.spawnDrawn(dim, found.drawn, found.spot); } catch (e) { }
    if (!entity) return fail(t("commands.mythsandlegends.forcespawn.error.internal", "Spawn cancelled or entity creation failed"));
    charge(player, found.drawn, true);
    if (!SETTINGS.enable_vouchers || consumeVoucher) record(player.id, item);
    if (SETTINGS.force_spawn_item_cooldown > 0) showCooldown(player, item);
    D.markSpawn(entity, found.drawn, player);
    system.runTimeout(() => broadcast(entity, player), 8);
    return okay(t("commands.mythsandlegends.forcespawn.success_spawned", D.POKEMON[found.drawn.entity]?.name ?? name));
}
// KeyItem.use: in the air, not sneaking, it forces a spawn
export function useInAir(player, item) {
    if (item === "mythsandlegends:zygarde_cube") { openCube(player); return true; }
    if (!isKeyItem(item) || player.isSneaking) return false;
    forceSpawn(player, item);
    return true;
}

// --- form changes (TransformationHelper) --------------------------------------------------------------------------------
const FUSED = "mythsandlegends:fusion";   // on a fused Pokemon: { rec, item, partner, form, wasTradable } (MythsStoredFusionPokemon...)
const TRADEABLE = "cobblemon:tradeable";
// Ogerpon's masks are Mega Showdown's too: their looks, Tera Types, power and hold (fusion.js reads HELD_FORMS)
for (const rule of MAL_RULES.held) {
    const twin = rule.form && Object.values(HELD_FORMS).find((h) => h.species === rule.species && h.apply === rule.form);
    if (twin) HELD_FORMS[rule.item] = twin;
}
const heldRules = MAL_RULES.held.filter((r) => !HELD_FORMS[r.item]);
// HeldItemTransformation: the form while the item is held, and back to the standard form when it is taken (when the
// Pokemon is in that form)
export function heldChanged(player, e, from, to) {
    if (!SETTINGS.form_changes || from === to || !e?.isValid) return;
    const off = heldRules.find((r) => r.item === from && r.species === e.typeId), on = heldRules.find((r) => r.item === to && r.species === e.typeId);
    if (off && D.formOf(e) === off.form) D.setForm(player, e, null);
    if (on) { if (!on.tradable) D.setProp(e, TRADEABLE, false); D.setForm(player, e, on.form); }
}
function mainHand(player) { return player.getComponent(EntityComponentTypes.Inventory)?.container?.getItem(player.selectedSlotIndex)?.typeId; }
function fusedOf(e) { try { return JSON.parse(D.prop(e, FUSED) ?? "null"); } catch (err) { return null; } }
// FusionHandler.handleFusion: the partner from the party into the Pokemon, which takes the fused form
function fuse(player, e, rule) {
    const slots = D.partyOf(player.id), own = D.slotOf(player, e);
    const busy = (s) => { const out = s.out && D.memberEntity(s); return !!out && D.inBattle(out); };
    const partner = slots.find((s) => s !== own && s.rec.t === rule.partner && !s.rec.k?.[FUSED] && !busy(s));
    if (!partner) return false;
    const wasTradable = D.prop(e, TRADEABLE) !== false, rec = partner.rec;
    const partnerName = rec.n || D.POKEMON[rec.t]?.name || rec.t, name = D.prop(e, D.NICK) || D.POKEMON[e.typeId]?.name;
    // the record and the trade lock first, so the form change's party record carries them
    D.setProp(e, FUSED, JSON.stringify({ rec, item: rule.item, partner: rule.partnerName, form: rule.form, wasTradable }));
    if (!rule.tradable) D.setProp(e, TRADEABLE, false);
    if (!D.setForm(player, e, rule.form)) { D.setProp(e, FUSED, undefined); D.setProp(e, TRADEABLE, wasTradable ? undefined : false); return false; }
    D.removeMember(player, partner);
    say(player, t("mythsandlegends.fusion.success", name, partnerName));
    return true;
}
// FusionHandler.handleUnfusion: the partner back to the party, which needs a free place
function unfuse(player, e) {
    const data = fusedOf(e);
    if (!data?.rec) return false;
    if (D.partyOf(player.id).length >= D.PARTY_SIZE) { say(player, t("mythsandlegends.unfusion.party_full")); return false; }
    const was = D.prop(e, FUSED), lock = D.prop(e, TRADEABLE);
    D.setProp(e, FUSED, undefined);
    D.setProp(e, TRADEABLE, data.wasTradable ? undefined : false);
    if (!D.setForm(player, e, null)) { D.setProp(e, FUSED, was); D.setProp(e, TRADEABLE, lock); return false; }
    D.addRecord(player, data.rec);
    say(player, t("mythsandlegends.unfusion.success", D.prop(e, D.NICK) || D.POKEMON[e.typeId]?.name, data.rec.n || D.POKEMON[data.rec.t]?.name));
    return true;
}
// InteractionTransformation: the form, or back to the standard form from it
function interact(player, e, rule) {
    const back = D.formOf(e) === rule.form, lock = D.prop(e, TRADEABLE);
    if (!back && !rule.tradable) D.setProp(e, TRADEABLE, false);
    if (D.setForm(player, e, back ? null : rule.form)) return true;
    D.setProp(e, TRADEABLE, lock);
    return false;
}
// MythsAndLegendsNetworking's interaction: a fused Pokemon with its item in hand unfuses; else the fusion rules, then
// the interaction rules, in order of priority, the first that applies
function transform(player, e) {
    if (!SETTINGS.form_changes || !e?.isValid || D.prop(e, D.OWNER) !== player.id || D.inBattle(e)) return;
    const hand = mainHand(player), fused = fusedOf(e);
    if (fused && hand === fused.item) { if (unfuse(player, e)) return; }
    else if (!fused) {
        const standard = D.formOf(e) === null;
        for (const rule of MAL_RULES.fusion) if (rule.item === hand && rule.species === e.typeId && standard && fuse(player, e, rule)) return;
        for (const rule of MAL_RULES.interaction) if (rule.item === hand && rule.species === e.typeId && interact(player, e, rule)) return;
    }
    say(player, t("mythsandlegends.transformation.unavailable"));
}
// the wheel's option (CobblemonGuiEventHandler): on a Pokemon the item in hand has a rule for, or one it fused
export function wheelOption(player, target) {
    const hand = mainHand(player), fused = fusedOf(target);
    const fusion = MAL_RULES.fusion.some((r) => r.species === target.typeId && r.item === hand) || (fused && fused.item === hand);
    const change = MAL_RULES.interaction.some((r) => r.species === target.typeId && r.item === hand);
    if (!fusion && !change) return null;
    return { icon: fusion ? "mal_fuse" : "mal_form", tip: t(fusion ? "mythsandlegends.ui.interact.fuse.tooltip" : "mythsandlegends.ui.interact.change_form.tooltip"),
             on: true, act: () => transform(player, target) };
}

// --- the Zygarde Cube (ZygardeCubeBundleItem, ZygardeState) ---------------------------------------------------------------
const CELL = "mythsandlegends:zygarde_cell", CORE = "mythsandlegends:zygarde_core", CUBE = "mythsandlegends:zygarde_cube";
const MAX_CELLS = 95, MAX_CORES = 5, MODES = ["off", "collect", "catch"];
export function cubeState(stack) {
    try { return { cells: stack.getDynamicProperty("mythsandlegends:cells") ?? 0, cores: stack.getDynamicProperty("mythsandlegends:cores") ?? 0, mode: stack.getDynamicProperty("mythsandlegends:mode") ?? "off" }; }
    catch (e) { return { cells: 0, cores: 0, mode: "off" }; }
}
// each chamber is half the charge
export const fill = (s) => Math.floor((s.cells / MAX_CELLS) * 50 + (s.cores / MAX_CORES) * 50);
export function writeCube(stack, s) {
    stack.setDynamicProperty("mythsandlegends:cells", s.cells);
    stack.setDynamicProperty("mythsandlegends:cores", s.cores);
    stack.setDynamicProperty("mythsandlegends:mode", s.mode);
    stack.setLore([`§7${t("mythsandlegends.cube.fill", fill(s))}`, `§7${t("mythsandlegends.cube.chambers", s.cells, MAX_CELLS, s.cores, MAX_CORES)}`,
                   `§7${t("mythsandlegends.cube.current", t(`mythsandlegends.cube.mode.${s.mode}`))}`]);
}
function giveStack(player, stack) {
    const left = player.getComponent(EntityComponentTypes.Inventory)?.container?.addItem(stack);
    if (left) player.dimension.spawnItem(left, player.location);
}
function openCube(player) {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container, slot = player.selectedSlotIndex, stack = inv?.getItem(slot);
    if (stack?.typeId !== CUBE) return;
    const s = cubeState(stack);
    const body = [t("mythsandlegends.cube.status"), t("mythsandlegends.cube.fill", fill(s)), t("mythsandlegends.cube.chambers", s.cells, MAX_CELLS, s.cores, MAX_CORES),
                  t("mythsandlegends.cube.current", t(`mythsandlegends.cube.mode.${s.mode}`)), "", t(`mythsandlegends.cube.${s.mode}.desc`)].join("\n");
    const form = new ActionFormData().title(t("mythsandlegends.cube.title")).body(body);
    const acts = [];
    for (const m of MODES) { const name = t(`mythsandlegends.cube.mode.${m}`); form.button(m === s.mode ? `> ${name} <` : name); acts.push(() => { s.mode = m; }); }
    // a bundle's insert and remove (BundleItem's clicks), as buttons
    form.button("Put in Cells and Cores"); acts.push(() => {
        const cells = Math.min(MAX_CELLS - s.cells, countOf(player, CELL)), cores = Math.min(MAX_CORES - s.cores, countOf(player, CORE));
        if (cells > 0 && take(player, CELL, cells)) s.cells += cells;
        if (cores > 0 && take(player, CORE, cores)) s.cores += cores;
    });
    form.button("Take out Cells and Cores"); acts.push(() => {
        if (s.cells > 0) giveStack(player, new ItemStack(CELL, s.cells));
        if (s.cores > 0) giveStack(player, new ItemStack(CORE, s.cores));
        s.cells = 0; s.cores = 0;
    });
    form.show(player).then((r) => {
        if (r.canceled || r.selection === undefined || !player.isValid) return;
        const now = inv.getItem(slot);
        if (now?.typeId !== CUBE) return;
        Object.assign(s, cubeState(now));
        acts[r.selection]();
        writeCube(now, s);
        inv.setItem(slot, now);
    }).catch(() => { });
}

// --- /mal (Commands, ForceSpawnCommand, LegendaryToggleCommand) ----------------------------------------------------------
function mayCheat(src) {
    if (src?.typeId !== "minecraft:player") return true;
    try { if (typeof CommandPermissionLevel.GameDirectors === "number" && (src.commandPermissionLevel ?? 0) >= CommandPermissionLevel.GameDirectors) return true; } catch (e) { }
    try { return (src.playerPermissionLevel ?? 0) >= 2; } catch (e) { return false; }
}
// PlayerData.getFormattedItemsWithCounts: the mod's items and the items its spawns ask for, that the player carries
const TRACKED = [...new Set([...MAL_KEY_ITEMS, CELL, CORE, ...MAL_SPAWNS.flatMap((e) => (e.items ?? []).map(([id]) => id))])];
function itemsLine(player) {
    return TRACKED.map((id) => [id, countOf(player, id)]).filter(([, n]) => n > 0).map(([id, n]) => `${itemLabel(id)} x${n}`).join(", ");
}
export function runCommand(src, action, args) {
    const player = src?.typeId === "minecraft:player" ? src : undefined;
    const target = (name, others) => {
        if (!name) return player;
        if (!mayCheat(src) && others) return null;
        return world.getAllPlayers().find((p) => p.name === name) ?? null;
    };
    const need = (p) => { if (!p) throw new Error(player ? t("commands.mythsandlegends.error.player_not_found") : t("commands.mythsandlegends.error.requires_player")); return p; };
    switch (action) {
        case "help": return t("commands.mythsandlegends.help.player") + (mayCheat(src) ? `\n${t("commands.mythsandlegends.help.admin")}` : "");
        case "items": { const p = need(target(args[0], true)), line = itemsLine(p); return line ? t("commands.mythsandlegends.items.success", p.name, line) : t("commands.mythsandlegends.items.none", p.name); }
        case "syncitems": { const p = need(target(args[0], true)); return t("commands.mythsandlegends.syncitems.success", p.name); }
        case "party": {
            const p = need(target(args[0], true)), slots = D.partyOf(p.id);
            if (!slots.length) return t("commands.mythsandlegends.party.none", p.name);
            return t("commands.mythsandlegends.party.success", p.name, slots.map((s) => `${s.rec.n || D.POKEMON[s.rec.t]?.name} (${D.POKEMON[s.rec.t]?.name})`).join(", "));
        }
        case "haspokemon": {
            const species = String(args[0] ?? "").toLowerCase();
            if (!Object.keys(D.POKEMON).some((id) => D.speciesName(id) === species)) throw new Error(t("commands.mythsandlegends.error.invalid_species"));
            const p = need(target(args[1], true)), has = D.partyOf(p.id).some((s) => D.speciesName(s.rec.t) === species);
            return t(has ? "commands.mythsandlegends.haspokemon.yes" : "commands.mythsandlegends.haspokemon.no", p.name, species);
        }
        case "placeifhas": {
            if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
            // placeifhas <species> <block> <x> <y> <z> [player]
            const [species, block, x, y, z, who] = args, p = need(target(who, false)), at = { x: Number(x), y: Number(y), z: Number(z) };
            if (!D.partyOf(p.id).some((s) => D.speciesName(s.rec.t) === String(species).toLowerCase())) return t("commands.mythsandlegends.placeifhas.failure_condition", p.name, species);
            try { p.dimension.getBlock(at).setType(block.includes(":") ? block : `minecraft:${block}`); }
            catch (e) { return t("commands.mythsandlegends.placeifhas.failure_setblock", block, x, y, z); }
            return t("commands.mythsandlegends.placeifhas.success", block, x, y, z, p.name, species);
        }
        case "legendary": {
            const p = need(player);
            const on = args[0] === undefined ? !legendsOn(p) : String(args[0]).toLowerCase() === "true";
            p.setDynamicProperty("mythsandlegends:legendary", on ? undefined : false);
            return t(on ? "commands.mythsandlegends.togglelegendary.enabled" : "commands.mythsandlegends.togglelegendary.disabled");
        }
        case "forcespawn": {
            if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
            // forcespawn [keyitem] [player] [consumeVoucher] [ignoreCooldown]; no key item: the one in hand
            const p = need(target(args[1], false));
            let item = args[0] ? (args[0].includes(":") ? args[0] : `mythsandlegends:${args[0]}`) : mainHand(p);
            if (!item || !isKeyItem(item)) throw new Error(t("commands.mythsandlegends.error.invalid_key_item"));
            let said = "";
            forceSpawn(p, item, { consumeVoucher: args[2] === undefined || args[2] === "true", ignoreCooldown: args[3] === "true", tell: (_, text) => { said = text; } });
            return said;
        }
        case "cooldown": {
            const [sub, rawItem, who] = args;
            const p = need(target(who, true)), item = rawItem && (rawItem.includes(":") ? rawItem : `mythsandlegends:${rawItem}`);
            if (sub === "clearall") {
                if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
                const l = ledger(); delete l[p.id]; saveLedger(l);
                return t("commands.mythsandlegends.cooldown.clearall.success", p.name);
            }
            if (item && !isKeyItem(item)) throw new Error(t("commands.mythsandlegends.error.invalid_cooldown_item", item));
            if (sub === "clear") {
                if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
                if (!item) throw new Error(t("commands.mythsandlegends.error.invalid_key_item"));
                const l = ledger(); if (l[p.id]) delete l[p.id][item]; saveLedger(l);
                return t("commands.mythsandlegends.cooldown.clear.success", p.name, item);
            }
            // check: the item given, or every key item used in the window
            const l = ledger(), now = Date.now();
            const items = item ? [item] : MAL_KEY_ITEMS.filter((id) => l[p.id]?.[id]);
            let out = items.map((id) => {
                const ms = remaining(p.id, id, now, l);
                return t("commands.mythsandlegends.cooldown.check.status", p.name, itemLabel(id), usesOf(p.id, id, now, l), limit(), ms > 0 ? formatTime(ms) : "0s",
                         t(ms === 0 ? "commands.mythsandlegends.cooldown.check.can_use" : "commands.mythsandlegends.cooldown.check.cannot_use"));
            }).join("");
            if (SETTINGS.global_item_vouchers) out += t("commands.mythsandlegends.cooldown.check.global_vouchers", usesOf(p.id, GLOBAL, now, l), limit());
            if (SETTINGS.global_item_cooldown || SETTINGS.global_item_vouchers) out += t("commands.mythsandlegends.cooldown.check.global_note");
            return out.trim() || t("commands.mythsandlegends.items.none", p.name);
        }
        case "settings": {
            if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
            return configure(args.join(" "));
        }
    }
    return t("commands.mythsandlegends.help.player");
}
export function registerCommands(registry, P, ok, bad) {
    registry.registerEnum("cobblemon:mal_action", ["help", "items", "syncitems", "party", "haspokemon", "placeifhas", "legendary", "forcespawn", "cooldown", "settings"]);
    registry.registerCommand({ name: "cobblemon:mal", description: "Myths and Legends: help, items, party, haspokemon, legendary, forcespawn, cooldown (check, clear, clearall), settings",
        permissionLevel: CommandPermissionLevel.Any, optionalParameters: [{ type: P.Enum, name: "cobblemon:mal_action" }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ type: P.String, name: `arg${n}` }))] },
    (origin, action, ...args) => {
        const src = origin.sourceEntity ?? origin.initiator;
        system.run(() => {
            let text;
            try { text = runCommand(src, action ?? "help", args.filter((a) => a !== undefined)); } catch (e) { text = `§c${e.message ?? e}`; }
            if (src?.sendMessage) src.sendMessage(text); else console.warn(`[myths and legends] ${text}`);
        });
        return ok();
    });
}
