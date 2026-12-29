// Trainer's Bag by HammaLlama (https://www.curseforge.com/minecraft/mc-mods/cobblemon-trainer-bag, MIT; see
// TRAINERS_BAG_LICENSE.txt), read from the mod's own code (0.4.0, decompiled into the git-ignored java_trainersbag/): one
// bag with twelve pockets and no limit, kept on the player (BagData, an attachment copied on death), so every bag a player
// holds opens the same one. The pockets' items are the mod's own tags, resolved to this port's ids by port.py
// (bag_data.js), and the screen is the form cbm:bag, laid out there too (create_bag_ui). main.js wires it to Cobblemon.
//
// Where Bedrock differs from Java:
// - a stack from the bag is marked by the last line of its tooltip (Bedrock takes no hidden data on an item that stacks);
// - another pack's hidden data on an item cannot be read from here, so an item that is carrying some (a baited rod, a
//   fusion item with a Pokemon in it) stays out of the bag rather than lose it (keyOf);
// - there is no scroll to switch the item in hand, no shift-click and no right-click in a form: every row has a star and an
//   arrow button instead.
import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import { POCKETS, PATTERNS, KEEPS_DATA, NEVER, BAG_ROWS, BAG_FIRST, UI } from "./bag_data.js";
import { tr, keyed, join, raw } from "./text.js";

export const BAG = "trainersbag:trainers_bag";
const FROM_BAG = "tooltip.trainersbag.from_bag";
const ITEMS = "trainersbag:items", STATE = "trainersbag:state";
const PIECE = 10000;   // characters in one dynamic property, which holds 32,767 bytes
const NONE = `${UI}/none`;
const HOTBAR = 9;
export const SORTS = ["default", "name", "count"];

// --- the pockets (Pocket) ----------------------------------------------------------------------------------------------

const pocketOf = new Map(), orderOf = new Map();
POCKETS.forEach((pocket, p) => pocket.items.forEach((id) => { if (!pocketOf.has(id)) { orderOf.set(id, pocketOf.size); pocketOf.set(id, p); } }));
const patterns = PATTERNS.map(([p, source]) => [p, new RegExp(source)]);
const KEY_ITEMS = POCKETS.findIndex((p) => p.id === "key_items");
export const DEFAULT_POCKET = POCKETS.findIndex((p) => p.id === "poke_balls");
// the pocket an item goes in, by its id; -1 for one the bag does not take
export function pocketFor(id) {
    if (!id || id === BAG) return -1;
    const known = pocketOf.get(id);
    if (known !== undefined) return known;
    return patterns.find(([, source]) => source.test(id))?.[0] ?? -1;
}
const orderFor = (id) => orderOf.get(id) ?? 100000;

// --- what Cobblemon says of an item: its icon, its name in English (to sort and search by) and its tooltip ----------------

const info = new Map();   // id -> { icon, name, tip (its tooltip as flat text), lore (its tooltip's lines), key }
let api;
export function useApi(a) { api = a; }
export function flat(line) {
    if (line === null || typeof line !== "object") return String(line ?? "");
    if (line.rawtext) return line.rawtext.map(flat).join("");
    if (line.translate) return `{${line.translate}|${(line.with?.rawtext ?? line.with ?? []).map(flat).join("|")}}`;
    return line.text ?? "";
}
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
const plainName = (id) => id.slice(id.indexOf(":") + 1).split("_").map(cap).join(" ");
export async function learn(ids) {
    const want = [...new Set(ids)].filter((id) => id && !info.has(id)), asked = [];
    for (let i = 0; i < want.length; i += 60) asked.push(api.request("item.info", { items: want.slice(i, i + 60) }).then(({ items }) => {
        for (const [id, it] of Object.entries(items)) setInfo(id, it);
    }, (e) => console.warn(`[trainersbag] item.info: ${e?.message ?? e}`)));
    await Promise.all(asked);
}
export function setInfo(id, { icon, name, lore }) {
    let key; try { key = new ItemStack(id, 1).localizationKey; } catch (e) { }
    info.set(id, { icon, name: String(name ?? plainName(id)).replace(/§./g, ""), lore: lore ?? [], tip: (lore ?? []).map(flat).join("\n"), key });
}
const nameOf = (id) => info.get(id)?.name ?? plainName(id);

// --- a stored item: its id alone, or [id, damage, name, lore] where the stack has more to it (ItemStack's components) --------

const rawLore = (stack) => { try { return stack.getRawLore() ?? []; } catch (e) { return []; } };
export function isFromBag(stack) { return !!stack && rawLore(stack).some((line) => flat(line).includes(FROM_BAG)); }
// what tells a stack from another of its item, as a string; null for one the bag must not take, since something on it could
// not be put back: data another pack keeps on it, an enchantment, a lock
export function keyOf(stack) {
    const id = stack.typeId;
    if (pocketFor(id) < 0 || NEVER.includes(id)) return null;
    try {
        if ((stack.lockMode ?? "none") !== "none" || stack.keepOnDeath || stack.getCanDestroy?.().length || stack.getCanPlaceOn?.().length) return null;
        if (stack.getComponent("minecraft:enchantable")?.getEnchantments().length) return null;
    } catch (e) { return null; }
    let lore = rawLore(stack).filter((line) => !flat(line).includes(FROM_BAG));
    if (lore.map(flat).join("\n") === (info.get(id)?.tip ?? "")) lore = [];   // only Cobblemon's own tooltip
    const damage = stack.getComponent("minecraft:durability")?.damage ?? 0, name = stack.nameTag ?? "";
    if (KEEPS_DATA.includes(id) && (lore.length || name)) return null;
    return damage || name || lore.length ? JSON.stringify([id, damage, name, lore]) : id;
}
export function partsOf(key) {
    if (!key.startsWith("[")) return { id: key, damage: 0, name: "", lore: [] };
    const [id, damage, name, lore] = JSON.parse(key);
    return { id, damage, name, lore };
}
// the stack back, as it went in; marked as the bag's when it is the one in the hand
export function stackOf(key, amount, marked) {
    const { id, damage, name, lore } = partsOf(key), stack = new ItemStack(id, 1);
    stack.amount = Math.min(amount, stack.maxAmount);
    if (damage) stack.getComponent("minecraft:durability").damage = damage;
    if (name) stack.nameTag = name;
    const lines = lore.length ? lore : info.get(id)?.lore ?? [];
    if (lines.length || marked) stack.setLore(marked ? [...lines, join("§6", tr("tooltip.trainersbag.from_bag", "From your Trainer's Bag"), "\n§8", tr("cbm.bag.put_back", "Sneak and use to put it back"))] : lines);
    return stack;
}
// Cobblemon's TMs all have one name, Technical Machine, with the move in the tooltip: a row shows no tooltip, so it names the move
const MOVE_TM = /^cobblemon:tm_(?!machine$)(.+)$/;
export function displayName(key) {
    const { id, name } = partsOf(key), it = info.get(id);
    if (name) return name;
    const move = MOVE_TM.exec(id)?.[1];
    if (move) return tr("cbm.bag.tm", "TM: %s", keyed(`cobblemon.move.${move}`, cap(move)));
    return it?.key ? keyed(it.key, nameOf(id)) : nameOf(id);
}

// --- a player's bag (BagData) ------------------------------------------------------------------------------------------

const bags = new Map();   // player id -> the bag as last read
export function bagOf(player) {
    let bag = bags.get(player.id);
    if (bag) return bag;
    let text = "", state = {};
    for (let n = 0, piece; (piece = player.getDynamicProperty(`${ITEMS}${n}`)) !== undefined; n++) text += piece;
    try { state = JSON.parse(player.getDynamicProperty(STATE) ?? "{}"); } catch (e) { }
    const items = new Map(text ? JSON.parse(text) : []);   // a bag that cannot be read is never written over: this throws
    bag = { items, pieces: 0, favourites: new Set(state.favourites ?? []), auto: new Set(state.auto ?? []), out: state.out ?? 0,
            pocket: POCKETS[state.pocket] ? state.pocket : DEFAULT_POCKET, sort: SORTS.includes(state.sort) ? state.sort : "default" };
    while (player.getDynamicProperty(`${ITEMS}${bag.pieces}`) !== undefined) bag.pieces++;
    bags.set(player.id, bag);
    return bag;
}
export function forget(playerId) { bags.delete(playerId); }
function saveItems(player, bag) {
    const text = JSON.stringify([...bag.items]), pieces = Math.ceil(text.length / PIECE);
    for (let n = 0; n < pieces; n++) player.setDynamicProperty(`${ITEMS}${n}`, text.slice(n * PIECE, (n + 1) * PIECE));
    for (let n = pieces; n < bag.pieces; n++) player.setDynamicProperty(`${ITEMS}${n}`, undefined);
    bag.pieces = pieces;
}
function saveState(player, bag) {
    player.setDynamicProperty(STATE, JSON.stringify({ favourites: [...bag.favourites], auto: [...bag.auto], out: bag.out, pocket: bag.pocket, sort: bag.sort }));
}
const put = (bag, key, n) => bag.items.set(key, (bag.items.get(key) ?? 0) + n);
function take(bag, key, most) {
    const had = bag.items.get(key) ?? 0, n = Math.min(had, most);
    if (had > n) bag.items.set(key, had - n); else bag.items.delete(key);
    return n;
}
export const total = (bag) => [...bag.items.values()].reduce((a, b) => a + b, 0);
// a pocket's rows: favourites first, then in the bag's order, by name or by how many
export function entries(bag, pocket, search = "") {
    const letters = (text) => text.toLowerCase().replace(/[\s'’.-]/g, ""), wanted = letters(search);   // a TM's id has its move in one word
    const rows = [...bag.items].map(([key, count]) => { const { id, name } = partsOf(key); return { key, id, count, name: name.replace(/§./g, "") || nameOf(id), favourite: bag.favourites.has(key) }; })
        .filter((e) => pocketFor(e.id) === pocket && (!wanted || letters(e.name).includes(wanted)));
    const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const canonical = (a, b) => orderFor(a.id) - orderFor(b.id) || text(a.id, b.id) || text(a.name, b.name) || text(a.key, b.key);
    const by = { default: canonical, name: (a, b) => text(a.name.toLowerCase(), b.name.toLowerCase()) || canonical(a, b), count: (a, b) => b.count - a.count || canonical(a, b) }[bag.sort];
    return rows.sort((a, b) => b.favourite - a.favourite || by(a, b));
}

// --- the bag in the player's hands (BagLogic) ------------------------------------------------------------------------------

const inventoryOf = (player) => player.getComponent(EntityComponentTypes.Inventory)?.container;
const held = (player) => inventoryOf(player)?.getItem(player.selectedSlotIndex);
function tell(player, message) { try { player.onScreenDisplay.setActionBar(message); } catch (e) { } }
function sound(player, id) { try { player.playSound(id, { volume: 0.3 }); } catch (e) { } }
// the bag's own tooltip: how many it holds, and its two uses
function bagLore(count) {
    return [join("§7", tr("tooltip.trainersbag.stored", "Items stored: %s", count)), join("§8", tr("cbm.bag.open", "Use: open the bag")),
            join("§8", tr("cbm.bag.store_all", "Sneak and use: store everything the bag takes"))];
}
function newBag(player) {
    const stack = new ItemStack(BAG, 1);
    stack.setLore(bagLore(total(bagOf(player))));
    return stack;
}
export function refreshBags(player) {
    const inv = inventoryOf(player), lore = bagLore(total(bagOf(player))), said = lore.map(flat).join("\n");
    for (let i = 0; i < (inv?.size ?? 0); i++) {
        const stack = inv.getItem(i);
        if (stack?.typeId !== BAG || rawLore(stack).map(flat).join("\n") === said) continue;
        stack.setLore(lore); inv.setItem(i, stack);
    }
}
// depositAll: everything in the inventory with a pocket, but Key Items on the hotbar
export async function storeAll(player) {
    const inv = inventoryOf(player);
    if (!inv) return 0;
    await learn([...Array(inv.size).keys()].map((i) => inv.getItem(i)?.typeId).filter((id) => pocketFor(id) >= 0));
    if (!player.isValid) return 0;
    const bag = bagOf(player);
    let stored = 0, kept = 0;
    for (let i = 0; i < inv.size; i++) {
        const stack = inv.getItem(i), pocket = pocketFor(stack?.typeId);
        if (pocket < 0 || (pocket === KEY_ITEMS && i < HOTBAR)) continue;
        const key = keyOf(stack);
        if (key === null) { kept++; continue; }
        put(bag, key, stack.amount); stored += stack.amount;
        inv.setItem(i, undefined);
    }
    if (stored) { saveItems(player, bag); refreshBags(player); sound(player, "armor.equip_leather"); }
    tell(player, stored ? tr("message.trainersbag.stored", "Stored %s items", stored)
        : kept ? tr("cbm.bag.kept", "Those items are in use and stay with you") : tr("message.trainersbag.nothing_to_store", "Nothing in your inventory for the bag"));
    return stored;
}
// withdraw: a stack into the hand in place of the bag, or as a plain stack into the inventory
export function withdraw(player, key, plain) {
    const inv = inventoryOf(player), bag = bagOf(player);
    if (held(player)?.typeId !== BAG) { tell(player, tr("message.trainersbag.hold_bag", "Hold the bag in your main hand")); return false; }
    if (!bag.items.has(key)) return false;
    const stack = stackOf(key, bag.items.get(key), !plain), amount = stack.amount;
    if (plain) {
        const left = inv.addItem(stack)?.amount ?? 0;
        if (left === amount) { tell(player, tr("message.trainersbag.inventory_full", "Your inventory is full")); return false; }
        take(bag, key, amount - left);
    } else {
        take(bag, key, amount);
        bag.out++;
        inv.setItem(player.selectedSlotIndex, stack);
        saveState(player, bag);
    }
    saveItems(player, bag); refreshBags(player); sound(player, "random.pop");
    return true;
}
// returnHeld: the bag's stack in the hand back in, and the bag back in the hand
export function putBack(player) {
    const inv = inventoryOf(player), stack = held(player), bag = bagOf(player);
    if (!isFromBag(stack)) return false;
    const key = keyOf(stack);
    if (key === null) { tell(player, tr("cbm.bag.kept", "Those items are in use and stay with you")); return false; }
    const name = displayName(key);
    put(bag, key, stack.amount);
    if (bag.out > 0) { bag.out--; inv.setItem(player.selectedSlotIndex, newBag(player)); } else inv.setItem(player.selectedSlotIndex, undefined);
    saveItems(player, bag); saveState(player, bag); refreshBags(player); sound(player, "armor.equip_leather");
    tell(player, tr("message.trainersbag.returned", "Put %s %s back in the bag", stack.amount, name));
    return true;
}
function carried(player) {
    const inv = inventoryOf(player), found = [];
    for (let i = 0; i < (inv?.size ?? 0); i++) found.push(inv.getItem(i));
    try { found.push(player.getComponent("minecraft:equippable")?.getEquipment("Offhand")); } catch (e) { }
    try { found.push(player.getComponent("minecraft:cursor_inventory")?.item); } catch (e) { }
    return found.filter(Boolean);
}
// tick: once the last of the bag's stacks is used up or gone, the bags they stood for come back
export function giveBack(player) {
    const bag = bagOf(player);
    if (bag.out <= 0 || (player.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 || carried(player).some(isFromBag)) return 0;
    const inv = inventoryOf(player), n = bag.out;
    bag.out = 0; saveState(player, bag);
    for (let i = 0; i < n; i++) {
        if (!held(player)) { inv.setItem(player.selectedSlotIndex, newBag(player)); continue; }
        const left = inv.addItem(newBag(player));
        if (left) player.dimension.spawnItem(left, player.location);
    }
    return n;
}

// tryAutoPickup: an item whose pocket picks up goes straight in while a bag, or a stack from it, is carried
export function picksUp(player, stack) {
    const pocket = pocketFor(stack?.typeId);
    if (pocket < 0 || NEVER.includes(stack.typeId) || !bagOf(player).auto.has(POCKETS[pocket].id)) return false;
    return bagOf(player).out > 0 || carried(player).some((it) => it.typeId === BAG);
}
// the pickup (entityItemPickup, before it): held back, then taken a tick later, since the event may not read all that keyOf
// does (getCanDestroy throws in it). An item the bag turns out not to take is left to the game's own pickup the next time
const taking = new Set(), refused = new Set();   // item entities' ids
export function onPickup(event) {
    const { entity: player, item } = event, id = item.id;
    if (player?.typeId !== "minecraft:player" || refused.has(id)) return;
    if (taking.has(id)) { event.cancel = true; return; }
    if (!picksUp(player, item.getComponent("minecraft:item")?.itemStack)) return;
    event.cancel = true;
    taking.add(id);
    system.run(() => takeUp(player, item).catch((e) => console.warn(`[trainersbag] ${e?.message ?? e}`)).finally(() => taking.delete(id)));
}
async function takeUp(player, item) {
    const id = item.id;
    if (item.isValid) await learn([item.getComponent("minecraft:item")?.itemStack?.typeId]);
    if (!item.isValid || !player.isValid) return;
    const stack = item.getComponent("minecraft:item")?.itemStack, key = stack && picksUp(player, stack) && keyOf(stack);
    if (!key) { refused.add(id); system.runTimeout(() => refused.delete(id), 200); return; }
    item.remove();
    pickUp(player, key, stack.amount);
}
export function pickUp(player, key, amount) {
    const bag = bagOf(player);
    put(bag, key, amount);
    saveItems(player, bag); refreshBags(player); sound(player, "random.pop");
}

// --- the screen (BagScreen) as the form cbm:bag --------------------------------------------------------------------------

// the wallet: Relic Coins in the bag (a pouch is 9, a sack 81), and the CobbleDollars balance where that add-on is in
const COINS = { "cobblemon:relic_coin": 1, "cobblemon:relic_coin_pouch": 9, "cobblemon:relic_coin_sack": 81 };
export const relicCoins = (bag) => [...bag.items].reduce((sum, [key, n]) => sum + (COINS[partsOf(key).id] ?? 0) * n, 0);
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pocketName = (p) => keyed(`pocket.trainersbag.${POCKETS[p].id}`, POCKETS[p].name);
function utf8Length(ch) { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
function padBytes(value, width) {
    let out = "", used = 0;
    for (const ch of String(value)) { const n = utf8Length(ch); if (used + n > width) break; out += ch; used += n; }
    return out + " ".repeat(width - used);
}
const COUNT_WIDTH = 12;
export const countText = (n) => padBytes(`x${n < 1000000 ? n : `${Math.floor(n / 100000) / 10}M`}`, COUNT_WIDTH);
// the buttons in the order the layout reads them (BAG_FIRST): the title and the wallet, the tabs, the footer, the line an
// empty pocket shows, then three to a row (the item, its star, its arrow). page counts pages of BAG_ROWS rows, the last row of
// a full page turning to the next
export function bagView(bag, { search = "", page = 0, balance = "" } = {}) {
    const found = entries(bag, bag.pocket, search), many = found.length > BAG_ROWS, size = many ? BAG_ROWS - 1 : BAG_ROWS;
    const pages = Math.max(1, Math.ceil(found.length / size)), at = page % pages, rows = found.slice(at * size, (at + 1) * size);
    const coins = relicCoins(bag), name = pocketName(bag.pocket);
    const buttons = [["cbm:bag", NONE], [balance && coins ? name : tr("cbm.bag.title", "Trainer's Bag - %s", name), NONE],
                     [coins ? `§r${grouped(coins)}` : "", coins ? iconOf("cobblemon:relic_coin") : NONE], [balance ? `§r${balance}` : "", NONE]];
    POCKETS.forEach((p, i) => buttons.push([i === bag.pocket ? "s" : "n", tabIcon(p.icon)]));
    buttons.push([tr("cbm.bag.store", "Store all"), `${UI}/foot`], [search ? join("§6", tr("cbm.bag.search", "Search")) : tr("cbm.bag.search", "Search"), `${UI}/foot`],
                 [{ default: () => tr("screen.trainersbag.sort.default", "Sort: Bag"), name: () => tr("screen.trainersbag.sort.name", "Sort: Name"), count: () => tr("screen.trainersbag.sort.count", "Sort: Count") }[bag.sort](), `${UI}/foot`],
                 [tr("screen.trainersbag.settings", "Settings"), `${UI}/foot`]);
    buttons.push([rows.length ? "" : search ? tr("screen.trainersbag.no_matches", "No matches.") : bag.items.size ? tr("screen.trainersbag.empty_pocket", "Nothing in this pocket yet.")
        : tr("cbm.bag.empty", "Your bag is empty. Store all puts in everything it takes from your inventory."), NONE]);
    for (const row of rows) buttons.push([join(countText(row.count), displayName(row.key)), iconOf(row.id)], ["", `${UI}/${row.favourite ? "star_on" : "star_off"}`], ["", `${UI}/arrow`]);
    if (many) buttons.push([join(padBytes(`${at + 1}/${pages}`, COUNT_WIDTH), tr("cbm.bag.more", "More items")), `${UI}/more`], ["", NONE], ["", NONE]);
    return { buttons, rows, many };
}
const UNKNOWN = "textures/ui/cobblemon/pot/unknown";
const iconOf = (id) => info.get(id)?.icon ?? UNKNOWN;
// a tab whose item is an add-on's this world does not have (the Key Stone without Mega Showdown) shows a gem
const tabIcon = (id) => (iconOf(id) === UNKNOWN ? iconOf("cobblemon:normal_gem") : iconOf(id));

const open = new Set();   // the players with a screen of the bag's open: forms shown over one another stack up
export async function alone(player, screen) {
    if (open.has(player.id)) return;
    open.add(player.id);
    try { await screen(); } catch (e) { console.warn(`[trainersbag] ${e?.message ?? e}`); } finally { open.delete(player.id); }
}
async function ask(form, player) {
    for (let tries = 0; ; tries++) {
        const r = await form.show(player);
        if (!r.canceled || r.cancelationReason !== FormCancelationReason.UserBusy || tries >= 40 || !player.isValid) return r;
        await new Promise((next) => system.runTimeout(next, 5));
    }
}
const wallets = new Map();   // player id -> the balance as CobbleDollars last said it
function readBalance(player) {
    return api.request("balance", { player: player.id }, "cobbledollars").then(({ text }) => { wallets.set(player.id, text); }, () => { wallets.set(player.id, ""); });
}
const wait = (ticks) => new Promise((next) => system.runTimeout(next, ticks));
export function openBag(player) { return alone(player, () => runBag(player)); }
async function runBag(player) {
    const bag = bagOf(player), st = { search: "", page: 0 };
    let first = true;
    while (player.isValid) {
        // CobbleDollars answers within a tick or two; without it the request runs out after a second, which must not hold the bag
        const asked = first || !wallets.has(player.id) ? readBalance(player) : null;
        const stored = [...bag.items.keys()].map((key) => partsOf(key).id);
        await learn([...POCKETS.map((p) => p.icon), "cobblemon:relic_coin", "cobblemon:normal_gem", ...stored.filter((id) => pocketFor(id) === bag.pocket)]);
        if (asked) await Promise.race([asked, wait(3)]);
        first = false;
        const view = bagView(bag, { ...st, balance: wallets.get(player.id) ?? "" });
        const form = new ActionFormData().title("cbm:bag");
        for (const [text, texture] of view.buttons) form.button(text, texture);
        form.divider();   // the form's route: Cobblemon's screens on the divider route are the bag's alone, so nothing else is built
        const r = await ask(form, player);
        if (r.canceled || r.selection === undefined || !player.isValid) break;
        const pick = r.selection;
        if (pick >= BAG_FIRST.tabs && pick < BAG_FIRST.tabs + POCKETS.length) Object.assign(bag, { pocket: pick - BAG_FIRST.tabs }), Object.assign(st, { search: "", page: 0 });
        else if (pick === BAG_FIRST.foot) await storeAll(player);
        else if (pick === BAG_FIRST.foot + 1) await searchFor(player, st);
        else if (pick === BAG_FIRST.foot + 2) bag.sort = SORTS[(SORTS.indexOf(bag.sort) + 1) % SORTS.length];
        else if (pick === BAG_FIRST.foot + 3) await settings(player, bag);
        else if (pick >= BAG_FIRST.rows) {
            const n = Math.floor((pick - BAG_FIRST.rows) / 3), what = (pick - BAG_FIRST.rows) % 3, row = view.rows[n];
            if (!row) { if (view.many && n === view.rows.length) st.page++; }
            else if (what === 0) { if (withdraw(player, row.key, false)) break; }
            else if (what === 1) { if (!bag.favourites.delete(row.key)) bag.favourites.add(row.key); }
            else withdraw(player, row.key, true);
        }
        saveState(player, bag);
    }
    if (player.isValid) saveState(player, bag);
}
async function searchFor(player, st) {
    const r = await ask(new ModalFormData().title(tr("cbm.bag.search", "Search")).textField(pocketName(bagOf(player).pocket), tr("screen.trainersbag.search", "Search..."), { defaultValue: st.search }), player);
    if (!r.canceled && r.formValues) Object.assign(st, { search: String(r.formValues[0] ?? "").trim(), page: 0 });
}
// BagSettingsScreen: each pocket's auto-pickup, and its All On and All Off
export async function settings(player, bag) {
    const form = new ModalFormData().title(tr("cbm.bag.auto", "Auto-pickup"))
        .dropdown(tr("screen.trainersbag.settings.help", "While you carry a bag, picked-up items go straight in:"),
                  [tr("cbm.bag.auto.each", "The pockets switched on below"), tr("screen.trainersbag.settings.all_on", "All On"), tr("screen.trainersbag.settings.all_off", "All Off")]);
    POCKETS.forEach((p, i) => form.toggle(pocketName(i), { defaultValue: bag.auto.has(p.id) }));
    const r = await ask(form, player);
    if (r.canceled || !r.formValues) return;
    const [all, ...each] = r.formValues;
    bag.auto = new Set(POCKETS.filter((p, i) => (all === 1 ? true : all === 2 ? false : each[i])).map((p) => p.id));
}
