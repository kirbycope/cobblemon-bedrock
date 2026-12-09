// Myths and Legends by D0ctorLeon (ported with the author's permission; MYTHS_AND_LEGENDS_LICENSE.txt), from
// scripts/myths_and_legends_data.js. Cobblemon runs in another pack (or the same one, in Cobblemon EX), and this
// module works through the cobblemon-api (api/REFERENCE.md), the requests main.js's api makes.
//
// Spawning: the mod's spawns are the core's PLAYER_SPAWNS (content.register), which its spawner draws about each player
// who carries their items (ItemRequirementsCondition) and has their party (PartyRequirementsCondition); a spawn that
// comes (pokemon.spawned, with its spawn id and player) takes the items it consumes under the item consumption mode
// (RequirementJson.Item.consumes, SpawnItemCosts). A key item used without sneaking forces a spawn (KeyItem.use,
// ForceSpawningUtils, the core's spawn.force): one of the mod's spawns that names that item, in the force spawn bucket,
// then the item's cooldown (CooldownLedger). Each player can turn legendary and mythical spawning off for themselves
// (/mal legendary, LegendaryPreferenceCondition): the tag cobblemon:no_legendary_spawns, which the core's spawner
// honours. A legendary, mythical, Ultra Beast or shiny spawn can be broadcast (off by default).
//
// Form changes (mal_transformations): a held item gives its form while held (HeldItemTransformation, on
// pokemon.held_item_changed; Ogerpon's masks are Mega Showdown's too when it is there, which then gives their forms),
// an interaction item toggles a form from the interaction wheel (rule.wheel, by the item in hand), and a fusion item
// fuses a Pokemon with a partner from the party (party.take), which it keeps (pokemon.data) until unfused (party.give).
//
// The Zygarde Cube holds up to 95 Zygarde Cells and 5 Zygarde Cores, each half of its charge, and has a mode (Off,
// Collect, Catch). Zygarde itself is not in the port, so the Cube keeps its cells and cores and nothing summons.
//
// Not ported: counting items inside bundles and shulker boxes (a script cannot read them), the item tooltips, the
// spawn debug command, Xaero's waypoints and the settings screen (/scriptevent mythsandlegends:config instead).
import { world, system, ItemStack, EntityComponentTypes, EquipmentSlot, CommandPermissionLevel } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { MAL_KEY_ITEMS, MAL_SPAWNS, MAL_RULES, MAL_TEXT } from "./myths_and_legends_data.js";
import { makeSettings } from "./settings.js";

// the add-on's handle on the core (main.js): request(op, args), and what it has learnt of the species
let api, SPECIES = {};
export function init(addon) { api = addon; }
export function useSpecies(list) { SPECIES = Object.fromEntries((list ?? []).map((s) => [s.species, s])); }
const nameOf = (typeId) => SPECIES[typeId]?.name ?? typeId;
// cobblemon:p0144_articuno -> articuno, as the mod's spawns and commands name a species
export const speciesName = (id) => String(id ?? "").slice(String(id ?? "").indexOf("_") + 1).replace(/_/g, "");

// ConfigVariables, its defaults; inventory_check_shulker_boxes and _bundles have nothing to switch here. Kept under the
// property the core kept them under, so Cobblemon EX, where this runs in the core's own pack, keeps a world's settings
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
const plainName = (id) => id.slice(id.indexOf(":") + 1).split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const itemLabel = (id) => MAL_TEXT[`item.${id.slice(id.indexOf(":") + 1)}`] ?? plainName(id);
const say = (player, text) => { try { player.sendMessage(text); } catch (e) { } };
const bar = (player, text) => { try { player.onScreenDisplay.setActionBar(text); } catch (e) { } };
const warn = (what) => (e) => console.warn(`[myths and legends] ${what}: ${e?.message ?? e}`);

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
// RequirementJson.Item.consumes: c current, k a key item's old style, x the old custom style
export function consumes([, , consume, style], mode, forced) {
    if (style === "x") return mode === 3 || (mode === 2 && forced) || ((mode === 1 || mode === 4) && consume === true);
    if (style === "k" && mode === 1) return true;
    return mode === 3 || ((mode === 1 || (mode === 2 && forced)) && consume !== false) || (mode === 4 && consume === true);
}
// SpawnItemCosts.reserve and commit: the items a spawn consumes, taken once it has come
export function charge(player, entry, forced) {
    const mode = SETTINGS.item_consumption_mode;
    if (mode === 0) return;
    for (const item of entry.items ?? []) if (consumes(item, mode, forced)) take(player, item[0], item[1]);
}
// PlayerData.legendarySpawningEnabled, on by default: the core's spawner reads the tag
export const NO_LEGENDS = "cobblemon:no_legendary_spawns";
export const legendsOn = (player) => !player.hasTag(NO_LEGENDS);
const SPAWNS_BY_ID = new Map(MAL_SPAWNS.map((e) => [e.id, e]));
export const spawnOf = (id) => SPAWNS_BY_ID.get(id);
// the mod's spawns, keyed by id as content.register's PLAYER_SPAWNS takes them
export const playerSpawns = () => Object.fromEntries(MAL_SPAWNS.map((e) => [e.id, e]));

// --- the core tells of a spawn (pokemon.spawned): its costs and its broadcast -------------------------------------------
export function onSpawned(r) {
    const entry = spawnOf(r.spawn), player = r.player ? world.getEntity(r.player) : undefined;
    // one of the mod's own spawns drawn for a player pays its items; a forced one is paid where it was forced
    if (entry && player?.isValid && r.cause !== "forced") charge(player, entry, false);
    if (!SETTINGS.isBroadcastEnabled) return;
    // a few ticks on, once its wild level is set; about the player it came for, or the nearest (PlayerSpawner's cause)
    system.runTimeout(() => {
        const e = world.getEntity(r.entity);
        if (!e?.isValid) return;
        let near = player;
        if (!near?.isValid) { try { near = e.dimension.getPlayers({ location: e.location, maxDistance: 128, closest: 1 })[0]; } catch (err) { } }
        broadcast(e, near).catch(warn("broadcast"));
    }, 8);
}
// SpawnEventListener's broadcast
export async function broadcast(entity, player) {
    if (!SETTINGS.isBroadcastEnabled || !entity?.isValid) return;
    const p = await api.request("pokemon.get", { entity: entity.id });
    if (!p || p.owner) return;
    const l = SPECIES[entity.typeId]?.labels ?? [], b = SETTINGS.broadcast;
    const legendary = l.includes("legendary"), mythical = l.includes("mythical"), ultra = l.includes("ultra_beast"), shiny = !!p.shiny;
    if (!(legendary || mythical || ultra || (b.Shiny && shiny))) return;
    const { x, y, z } = entity.location;
    let text = t("chat.mythsandlegends.broadcast.spawn", nameOf(entity.typeId));
    if (b.Location) text += "§a" + t("chat.mythsandlegends.broadcast.location", Math.floor(x), Math.floor(y), Math.floor(z));
    if (legendary && b.Legendarys) text += "§6" + t("chat.mythsandlegends.broadcast.legendary");
    if (mythical && b.Mythicals) text += "§5" + t("chat.mythsandlegends.broadcast.mythical");
    if (ultra && b.UltraBeasts) text += "§3" + t("chat.mythsandlegends.broadcast.ultrabeast");
    if (shiny && b.Shiny) text += "§d" + t("chat.mythsandlegends.broadcast.shiny");
    if (b.Level) text += "§e" + t("chat.mythsandlegends.broadcast.level", p.level ?? "?");
    if (b.BroadcastToAll) for (const pl of world.getAllPlayers()) say(pl, text);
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
// tell(ok, text): to the command's sender, else the player's action bar. The core's spawn.force checks the items, party
// and preference of each spawn and finds the place
export async function forceSpawn(player, item, { consumeVoucher = true, ignoreCooldown = false, tell } = {}) {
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
    let r;
    try { r = await api.request("spawn.force", { player: player.id, spawns: valid.map((e) => e.id), width: SETTINGS.force_spawn_check_width, height: SETTINGS.force_spawn_check_height }); }
    catch (e) { return fail(t("commands.mythsandlegends.forcespawn.error.internal", e?.message ?? e)); }
    if (!r?.entity) return fail(t(r?.reason === "no_context" ? "commands.mythsandlegends.forcespawn.error.no_context" : "commands.mythsandlegends.forcespawn.error.no_match", name));
    const drawn = spawnOf(r.spawn);
    if (player.isValid && drawn) charge(player, drawn, true);
    if (!SETTINGS.enable_vouchers || consumeVoucher) record(player.id, item);
    if (SETTINGS.force_spawn_item_cooldown > 0) showCooldown(player, item);
    return okay(t("commands.mythsandlegends.forcespawn.success_spawned", nameOf(drawn?.entity) ?? name));
}
// KeyItem.use: in the air, not sneaking, it forces a spawn
export function useInAir(player, item) {
    if (item === "mythsandlegends:zygarde_cube") { openCube(player); return true; }
    if (!isKeyItem(item) || player.isSneaking) return false;
    forceSpawn(player, item).catch(warn("force spawn"));
    return true;
}

// --- form changes (TransformationHelper) --------------------------------------------------------------------------------
const FUSED = "fusion";   // pokemon.data on a fused Pokemon: { rec, item, partner, form, wasTradable } (MythsStoredFusionPokemon...)
// Ogerpon's three masks of Mega Showdown's own: while it is there it gives their forms, Tera Types and power
const MSD_MASKS = new Set(["mythsandlegends:cornerstone_mask", "mythsandlegends:wellspring_mask", "mythsandlegends:hearthflame_mask"]);
let megaShowdown = false;
export function useAddons(list) { megaShowdown = (list ?? []).some((a) => (a?.id ?? a) === "mega_showdown"); }
const heldRules = () => MAL_RULES.held.filter((r) => !(megaShowdown && MSD_MASKS.has(r.item)));
const edit = (ref, set) => api.request("pokemon.edit", { ...ref, set });
// HeldItemTransformation: the form while the item is held, and back to the standard form when it is taken (when the
// Pokemon is in that form)
export async function heldChanged({ entity, owner, pid, old: from, new: to }) {
    if (!SETTINGS.form_changes || from === to) return;
    const ref = entity ? { entity } : { owner, pid };
    const p = await api.request("pokemon.get", ref);
    const rules = heldRules(), off = rules.find((r) => r.item === from && r.species === p.species), on = rules.find((r) => r.item === to && r.species === p.species);
    if (off && (p.form ?? null) === off.form) await edit(ref, { form: null });
    if (on) { if (!on.tradable) await edit(ref, { tradeable: false }); await edit(ref, { form: on.form }); }
}
function mainHand(player) { return player.getComponent(EntityComponentTypes.Inventory)?.container?.getItem(player.selectedSlotIndex)?.typeId; }
// FusionHandler.handleFusion: the partner from the party into the Pokemon, which takes the fused form
async function fuse(player, ref, p, rule) {
    const party = await api.request("party.get", { player: player.id });
    const partner = party.find((s) => s.pid !== p.pid && s.species === rule.partner);
    if (!partner) return false;
    const partnerInfo = await api.request("pokemon.get", { owner: player.id, pid: partner.pid });
    if (partnerInfo.inBattle || await api.request("pokemon.data.get", { owner: player.id, pid: partner.pid, key: FUSED })) return false;
    let taken;
    try { taken = await api.request("party.take", { player: player.id, owner: player.id, pid: partner.pid }); } catch (e) { return false; }
    const rec = taken.record, wasTradable = p.tradeable !== false;
    const partnerName = partnerInfo.nickname || nameOf(partner.species), name = p.nickname || nameOf(p.species);
    // the record and the trade lock first, then the form; a form that does not take gives the partner back
    await api.request("pokemon.data.set", { ...ref, key: FUSED, value: { rec, item: rule.item, partner: rule.partnerName, form: rule.form, wasTradable } });
    try {
        if (!rule.tradable) await edit(ref, { tradeable: false });
        await edit(ref, { form: rule.form });
    } catch (e) {
        await api.request("pokemon.data.set", { ...ref, key: FUSED });
        await edit(ref, { tradeable: wasTradable }).catch(() => { });
        await api.request("party.give", { player: player.id, record: rec });
        return false;
    }
    say(player, t("mythsandlegends.fusion.success", name, partnerName));
    return true;
}
// FusionHandler.handleUnfusion: the partner back to the party, which needs a free place
async function unfuse(player, ref, p, data) {
    if (!data?.rec) return false;
    const party = await api.request("party.get", { player: player.id });
    if (party.length >= 6) { say(player, t("mythsandlegends.unfusion.party_full")); return false; }
    try { await edit(ref, { form: null }); } catch (e) { return false; }
    await api.request("pokemon.data.set", { ...ref, key: FUSED });
    await edit(ref, { tradeable: data.wasTradable !== false }).catch(() => { });
    await api.request("party.give", { player: player.id, record: data.rec });
    say(player, t("mythsandlegends.unfusion.success", p.nickname || nameOf(p.species), data.rec.n || nameOf(data.rec.t)));
    return true;
}
// InteractionTransformation: the form, or back to the standard form from it
async function interact(ref, p, rule) {
    const back = (p.form ?? null) === rule.form;
    try {
        if (!back && !rule.tradable) await edit(ref, { tradeable: false });
        await edit(ref, { form: back ? null : rule.form });
        return true;
    } catch (e) {
        if (!back && !rule.tradable) await edit(ref, { tradeable: p.tradeable !== false }).catch(() => { });
        return false;
    }
}
// MythsAndLegendsNetworking's interaction: a fused Pokemon with its item in hand unfuses; else the fusion rules, then
// the interaction rules, in order of priority, the first that applies
export async function transform(player, entity) {
    if (!SETTINGS.form_changes || !player?.isValid) return;
    const ref = { entity }, p = await api.request("pokemon.get", ref);
    if (p.owner !== player.id || p.inBattle) return;
    const hand = mainHand(player), fused = await api.request("pokemon.data.get", { ...ref, key: FUSED });
    if (fused && hand === fused.item) { if (await unfuse(player, ref, p, fused)) return; }
    else if (!fused) {
        const standard = (p.form ?? null) === null;
        for (const rule of MAL_RULES.fusion) if (rule.item === hand && rule.species === p.species && standard && await fuse(player, ref, p, rule)) return;
        for (const rule of MAL_RULES.interaction) if (rule.item === hand && rule.species === p.species && await interact(ref, p, rule)) return;
    }
    say(player, t("mythsandlegends.transformation.unavailable"));
}
// the wheel's option (CobblemonGuiEventHandler), one per rule: on its species, while its item is in the hand
// (rule.wheel's hand); a fused Pokemon unfuses with the item it fused with, which is its rule's
export function wheelOptions() {
    const out = [];
    for (const [kind, rules] of [["fuse", MAL_RULES.fusion], ["form", MAL_RULES.interaction]]) {
        rules.forEach((r, i) => out.push({ id: `${kind}_${i}`, place: "southwest", icon: `mal_${kind}`, species: [r.species], hand: [r.item],
            tip: t(kind === "fuse" ? "mythsandlegends.ui.interact.fuse.tooltip" : "mythsandlegends.ui.interact.change_form.tooltip") }));
    }
    return out;
}

// --- the Zygarde Cube (ZygardeCubeBundleItem, ZygardeState) ---------------------------------------------------------------
const CELL = "mythsandlegends:zygarde_cell", CORE = "mythsandlegends:zygarde_core", CUBE = "mythsandlegends:zygarde_cube";
const MAX_CELLS = 95, MAX_CORES = 5, MODES = ["off", "collect", "catch"];
export function cubeState(stack) {
    try {
        const cells = stack.getDynamicProperty("mythsandlegends:cells"), cores = stack.getDynamicProperty("mythsandlegends:cores"), mode = stack.getDynamicProperty("mythsandlegends:mode");
        if (cells !== undefined || cores !== undefined || mode !== undefined) return { cells: cells ?? 0, cores: cores ?? 0, mode: mode ?? "off" };
    } catch (e) { return { cells: 0, cores: 0, mode: "off" }; }
    return fromLore(stack);
}
// a Cube filled while the mod was part of Cobblemon kept its count in the core's pack, which this one cannot read; its
// lore says it (writeCube), so that is read instead until the Cube is next written
function fromLore(stack) {
    const s = { cells: 0, cores: 0, mode: "off" };
    let lore = [];
    try { lore = stack.getLore() ?? []; } catch (e) { return s; }
    const plain = lore.map((l) => String(l).replace(/§./g, ""));
    const nums = (plain[1] ?? "").match(/\d+/g)?.map(Number) ?? [];
    if (nums.length >= 4) { s.cells = Math.min(MAX_CELLS, nums[0]); s.cores = Math.min(MAX_CORES, nums[2]); }
    for (const m of MODES) if (plain[2] && plain[2].includes(t(`mythsandlegends.cube.mode.${m}`))) s.mode = m;
    return s;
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
// a player's party: each slot's species and nickname
async function partyOf(player) {
    const slots = await api.request("party.get", { player: player.id });
    return Promise.all(slots.map(async (s) => {
        let nick = null;
        try { nick = (await api.request("pokemon.get", { owner: player.id, pid: s.pid }))?.nickname ?? null; } catch (e) { }
        return { ...s, nickname: nick };
    }));
}
export async function runCommand(src, action, args) {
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
            const p = need(target(args[0], true)), slots = await partyOf(p);
            if (!slots.length) return t("commands.mythsandlegends.party.none", p.name);
            return t("commands.mythsandlegends.party.success", p.name, slots.map((s) => `${s.nickname || nameOf(s.species)} (${nameOf(s.species)})`).join(", "));
        }
        case "haspokemon": {
            const species = String(args[0] ?? "").toLowerCase();
            if (!Object.keys(SPECIES).some((id) => speciesName(id) === species)) throw new Error(t("commands.mythsandlegends.error.invalid_species"));
            const p = need(target(args[1], true)), has = (await api.request("party.get", { player: p.id })).some((s) => speciesName(s.species) === species);
            return t(has ? "commands.mythsandlegends.haspokemon.yes" : "commands.mythsandlegends.haspokemon.no", p.name, species);
        }
        case "placeifhas": {
            if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
            // placeifhas <species> <block> <x> <y> <z> [player]
            const [species, block, x, y, z, who] = args, p = need(target(who, false)), at = { x: Number(x), y: Number(y), z: Number(z) };
            if (!(await api.request("party.get", { player: p.id })).some((s) => speciesName(s.species) === String(species).toLowerCase())) return t("commands.mythsandlegends.placeifhas.failure_condition", p.name, species);
            try { p.dimension.getBlock(at).setType(block.includes(":") ? block : `minecraft:${block}`); }
            catch (e) { return t("commands.mythsandlegends.placeifhas.failure_setblock", block, x, y, z); }
            return t("commands.mythsandlegends.placeifhas.success", block, x, y, z, p.name, species);
        }
        case "legendary": {
            const p = need(player);
            const on = args[0] === undefined ? !legendsOn(p) : String(args[0]).toLowerCase() === "true";
            if (on) p.removeTag(NO_LEGENDS); else p.addTag(NO_LEGENDS);
            return t(on ? "commands.mythsandlegends.togglelegendary.enabled" : "commands.mythsandlegends.togglelegendary.disabled");
        }
        case "forcespawn": {
            if (!mayCheat(src)) throw new Error(t("commands.mythsandlegends.error.settings_permission"));
            // forcespawn [keyitem] [player] [consumeVoucher] [ignoreCooldown]; no key item: the one in hand
            const p = need(target(args[1], false));
            const item = args[0] ? (args[0].includes(":") ? args[0] : `mythsandlegends:${args[0]}`) : mainHand(p);
            if (!item || !isKeyItem(item)) throw new Error(t("commands.mythsandlegends.error.invalid_key_item"));
            let said = "";
            await forceSpawn(p, item, { consumeVoucher: args[2] === undefined || args[2] === "true", ignoreCooldown: args[3] === "true", tell: (_, text) => { said = text; } });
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
// /<namespace>:mal: /cobblemon:mal in Cobblemon EX, /mythsandlegends:mal on its own
export function registerCommands(registry, P, ok, ns) {
    registry.registerEnum(`${ns}:mal_action`, ["help", "items", "syncitems", "party", "haspokemon", "placeifhas", "legendary", "forcespawn", "cooldown", "settings"]);
    registry.registerCommand({ name: `${ns}:mal`, description: "Myths and Legends: help, items, party, haspokemon, legendary, forcespawn, cooldown (check, clear, clearall), settings",
        permissionLevel: CommandPermissionLevel.Any, optionalParameters: [{ type: P.Enum, name: `${ns}:mal_action` }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ type: P.String, name: `arg${n}` }))] },
    (origin, action, ...args) => {
        const src = origin.sourceEntity ?? origin.initiator;
        system.run(async () => {
            let text;
            try { text = await runCommand(src, action ?? "help", args.filter((a) => a !== undefined)); } catch (e) { text = `§c${e.message ?? e}`; }
            if (src?.sendMessage) src.sendMessage(text); else console.warn(`[myths and legends] ${text}`);
        });
        return ok();
    });
}
