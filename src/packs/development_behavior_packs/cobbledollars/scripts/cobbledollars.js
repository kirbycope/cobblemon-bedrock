// CobbleDollars by Harmex (https://modrinth.com/mod/cobbledollars, All Rights Reserved, used with credit; see
// COBBLEDOLLARS_CREDITS.txt): money, the Cobble Merchant who sells for it and buys items for it, and the commands
// around it, read from the mod's own code (2.0.0 Beta-6.1, decompiled into the git-ignored java_cobbledollars/).
// The balance is a player's (PlayerMixin's CobbleDollars tag, kept through death by ServerPlayerMixin.restoreFrom), here
// a dynamic property on the player, which a death leaves alone too. main.js wires it to Cobblemon through the
// cobblemon-api; the items' icons and the League Shopkeeper's stock are port.py's (cobbledollars_data.js).
import { world, system, BlockVolume, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, EntityComponentTypes, ItemStack } from "@minecraft/server";
import { ActionFormData, FormCancelationReason, ModalFormData } from "@minecraft/server-ui";
import { DEFAULT_SHOP, DEFAULT_BANK, POKE_MART_SHOP, LEAGUE_SHOP, ITEM_ICONS } from "./cobbledollars_data.js";
import { SHOP_LAYOUT, SHOP_ROWS, ROUTE_TITLE_WIDTH } from "./shop_layout.js";
import { tr, keyed, join } from "./text.js";

// CommonConfig's defaults: money from beating NPC trainers and wild Pokemon, and the multiplier on both
export const EARN_FROM_NPC = true, EARN_FROM_WILD = true, INCOME_MULTIPLIER = "1.0";
export const MERCHANT = "cobbledollars:cobble_merchant";
const BALANCE = "cobbledollars:balance", ACCOUNTS = "cobbledollars:accounts";
const SHOP_PROP = "cobbledollars:shop", BANK_PROP = "cobbledollars:bank", JOB_PROP = "cobbledollars:job";
// an item's name in the player's language: Bedrock's own key for a vanilla item, the pack's for the rest
function itemText(id, english = api.itemName(id)) {
    if (!id) return english;
    if (!id.startsWith("minecraft:")) return keyed(`item.${id}.name`, english);
    try { const key = new ItemStack(id, 1).localizationKey; if (key) return keyed(key, english); } catch (e) { }
    return english;
}
const MAX_AMOUNT = 9999;   // ShopScreen: the amount box's ceiling, and getMaxAmountPurchasable's
// CobbleDollarsStructures: the merchant joins each village's villagers pool at weight 1, beside the nitwit (1), the baby
// (1) and the unemployed villager (10), so one villager spot in 13 holds a merchant
export const VILLAGE_MERCHANT_CHANCE = 1 / 13;

// an item's name from its identifier (Cobblemon's itemName), and its icon (Cobblemon's screens' item icons, for the
// items the shops and the bank name)
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
export const itemName = (id) => String(id).slice(String(id).indexOf(":") + 1).split("_").map(cap).join(" ");
export const itemIcon = (id) => (id && ITEM_ICONS[id] ? `textures/${ITEM_ICONS[id]}` : undefined);
const api = { itemName, itemIcon };
// the Poke Mart clerk, Cobblemon's, whose shop this add-on takes over (rule.shop), and the League's Shopkeeper among
// them: marked with this tag (or, in a world Cobblemon EX built it in, Cobblemon's cobblemon:shop property)
export const CLERK = "cobblemon:poke_mart_clerk", LEAGUE_TAG = "cobblemon:league_shop";

// --- money -------------------------------------------------------------------------------------------------------

// MiscUtils.calculateAndAwardCobbleDollars: the levels of the losers' Pokemon summed (s), s * 5 * (s / 50) rounded, at
// least 1, plus RandomSource.nextInt(amount / 2, amount * 2) (the upper bound left out)
export function battlePayout(levels, random = Math.random) {
    const sum = levels.reduce((a, b) => a + b, 0);
    const amount = Math.max(Math.round(sum * 5 * (sum / 50)), 1);
    const low = Math.trunc(amount / 2), high = amount * 2;
    return amount + low + Math.floor(random() * (high - low));
}

// BigInteger.format: the amount in at most three digits, with K, M, B and the rest after it, rounded down
const SUFFIXES = ["", "K", "M", "B", "T", "Q", "Qi", "Sx", "Sp", "O", "N", "D", "UD", "DD", "TD", "QD", "QiD", "SxD", "SpD", "OcD", "ND", "Vg"];
export function formatMoney(value, dollarSign = true) {
    value = BigInt(value);
    const abs = value < 0n ? -value : value;
    let magnitude = 0, unit = 1n;
    while (abs / unit >= 1000n && magnitude < SUFFIXES.length - 1) { magnitude++; unit *= 1000n; }
    const whole = value / unit;   // BigDecimal.toBigInteger, toward zero
    const scale = 3 - String(whole).length - (SUFFIXES[magnitude].length - 1);
    let text;
    if (scale >= 0) {
        const scaled = (value * 10n ** BigInt(scale)) / unit, sign = scaled < 0n ? "-" : "", digits = String(scaled < 0n ? -scaled : scaled).padStart(scale + 1, "0");
        text = scale ? `${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, "") : `${sign}${digits}`;
    } else {
        const step = unit * 10n ** BigInt(-scale);
        text = String((value / step) * 10n ** BigInt(-scale));
    }
    return `${dollarSign ? "$ " : ""}${text}${SUFFIXES[magnitude]}`;
}
// BigInteger.formatFull: every digit, in groups of three
export function formatFull(value, dollarSign = true) {
    return `${dollarSign ? "$ " : ""}${String(BigInt(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}
// String.parseBigIntegerOrNull: a number, whole or not, and one of the suffixes after it (any case); null if not
export function parseMoney(text) {
    const s = String(text ?? "").trim();
    const cut = s.search(/[^0-9.]/), number = cut < 0 ? s : s.slice(0, cut), suffix = (cut < 0 ? "" : s.slice(cut)).toUpperCase();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(number)) return null;
    const power = suffix === "" ? 0 : SUFFIXES.slice(1).map((x) => x.toUpperCase()).indexOf(suffix) + 1;
    if (suffix && power === 0) return null;
    const [whole, fraction = ""] = number.split("."), digits = 3 * power;
    return BigInt(whole || "0") * 10n ** BigInt(digits) + BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
}
// a decimal times a whole amount, rounded down (earnCobbleDollars' BigDecimal multiply, then toBigInteger)
function times(amount, factor) {
    const [w, f = ""] = String(factor).split(".");
    return (amount * BigInt(w + f)) / 10n ** BigInt(f.length);
}

export function balanceOf(player) {
    try { return BigInt(player.getDynamicProperty(BALANCE) ?? "0"); } catch (e) { return 0n; }
}
export function setBalance(player, value) {
    value = BigInt(value);
    if (value < 0n) value = 0n;
    const before = balanceOf(player);
    try { player.setDynamicProperty(BALANCE, value ? String(value) : undefined); } catch (e) { return; }
    noteAccount(player, value);
    if (value !== before) moneyChanged(player, value - before);
}
// earnCobbleDollars: a negative amount is refused, and the multiplier applies to battle money only
export function earn(player, amount, applyMultiplier = false) {
    amount = BigInt(amount);
    if (amount < 0n) return false;
    setBalance(player, balanceOf(player) + (applyMultiplier ? times(amount, INCOME_MULTIPLIER) : amount));
    return true;
}
// the money for a battle won, from the levels of the losing side's Pokemon (CobbleDollarsEvents.battleVictory)
export function payForBattle(player, levels, npc) {
    if (!player?.isValid || !levels.length || !(npc ? EARN_FROM_NPC : EARN_FROM_WILD)) return 0;
    const amount = battlePayout(levels);
    earn(player, amount, true);
    return amount;
}
// CobbleDollarsEvents.battleVictory, from Cobblemon's battle.ended: a battle won against a wild Pokemon or an NPC trainer
// pays its winner for the levels of the Pokemon knocked out on the losing side, or for the wild Pokemon caught in it (Java
// posts BattleVictoryEvent for a capture too, wasWildCapture); a battle between players, fled, forfeited or lost pays
// nothing, and each battle pays once. playerOf finds a player by id. The amount paid, or 0
const paidBattles = new Set();
export function battleEnded({ battle, kind, winners, wiped, defeated, captured, capturedLevel }, playerOf) {
    if (kind === "pvp" || !winners?.length) return 0;
    if (battle != null) {
        if (paidBattles.has(battle)) return 0;
        paidBattles.add(battle);
        if (paidBattles.size > 256) paidBattles.delete(paidBattles.values().next().value);
    }
    const levels = wiped?.includes("foe") ? defeated ?? [] : captured && capturedLevel != null ? [capturedLevel] : [];
    return levels.length ? payForBattle(playerOf(winners[0]), levels, kind === "npc") : 0;
}

// every player's last balance by id, for the leaderboard (the cobbledollarsplayerdata folder's name and cobbledollars)
function accounts() { try { return JSON.parse(world.getDynamicProperty(ACCOUNTS) ?? "{}"); } catch (e) { return {}; } }
function noteAccount(player, value) {
    const all = accounts();
    all[player.id] = [player.name, String(value)];
    try { world.setDynamicProperty(ACCOUNTS, JSON.stringify(all)); } catch (e) { }
}
export function leaderboard() {
    return Object.values(accounts()).map(([name, value]) => [name, BigInt(value)]).sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
}

// --- the money overlay -------------------------------------------------------------------------------------------

// CobbleDollarsOverlay at its default bottom_right: the 54 by 14 box with the balance, and for 30 ticks after it changes
// the difference above it, green with a "+" for a gain and red for a loss (renderAnimation). ui/hud_screen.json reads a
// title starting MONEY_MARKER: two fields of 13 bytes, the balance and the difference, each spaces then "§r" (so the
// layout never reads it as a number) then the text, which the right-aligned label shows flush right; then "y" while the
// difference shows and "g" or "r" for its colour
export const MONEY_MARKER = "cbm:money";
const shownDelta = new Map();
export function moneyTitle(balance, delta) {
    const field = (text) => `§r${text.slice(-10)}`.padStart(12, " ");
    const d = delta ? `${delta > 0n ? "+" : ""}${formatMoney(delta, false)}` : "";
    return `${MONEY_MARKER}${field(formatMoney(balance, false))}${field(d)}${delta ? "y" : "n"}${delta < 0n ? "r" : "g"}`;
}
export function sendMoney(player) {
    if (!player?.isValid) return;
    const delta = shownDelta.get(player.id);
    const live = delta && system.currentTick < delta.until ? delta.amount : 0n;
    try { player.onScreenDisplay.setTitle(moneyTitle(balanceOf(player), live), { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 }); } catch (e) { }
}
function moneyChanged(player, difference) {
    const before = shownDelta.get(player.id);
    const amount = (before && system.currentTick < before.until ? before.amount : 0n) + difference;
    shownDelta.set(player.id, { amount, until: system.currentTick + 30 });
    sendMoney(player);
    system.runTimeout(() => sendMoney(player), 31);
}
// every five seconds too, for a HUD that has just come back (a rejoin, a dimension change)
system.runInterval(() => { for (const p of world.getAllPlayers()) sendMoney(p); }, 100);

// --- the shop ----------------------------------------------------------------------------------------------------

function storedJson(entity, key) { try { const v = entity?.getDynamicProperty(key); return v ? JSON.parse(v) : undefined; } catch (e) { return undefined; } }
// a holder's shop: its own when it has one, else the default shop (BuyHandler: a shop with no categories is the default
// one). The Poke Mart clerks have theirs: the League's Shopkeeper (marked when the League was built) sells Radical Gyms'
// merchant's stock, the hub's clerk its own list at those prices
export function shopOf(holder) {
    const own = storedJson(holder, SHOP_PROP);
    if (own?.length) return own;
    if (holder?.typeId === CLERK) {
        let league = false;
        try { league = !!holder.hasTag?.(LEAGUE_TAG) || !!holder.getDynamicProperty("cobblemon:shop"); } catch (e) { }
        return league && LEAGUE_SHOP.length ? LEAGUE_SHOP : POKE_MART_SHOP;
    }
    return DEFAULT_SHOP;
}
export function bankOf(holder) {
    const own = storedJson(holder, BANK_PROP);
    return own?.length ? own : DEFAULT_BANK;
}
export function setShop(holder, shop) { try { holder.setDynamicProperty(SHOP_PROP, shop ? JSON.stringify(shop) : undefined); } catch (e) { } }

function inventoryOf(player) { return player.getComponent(EntityComponentTypes.Inventory)?.container; }
function maxStack(id) { try { return new ItemStack(id, 1).maxAmount || 64; } catch (e) { return 64; } }
// getMaxAmountObtainable: room for the item in the inventory, empty slots and the stacks of it not yet full
export function roomFor(player, id) {
    const inv = inventoryOf(player), max = maxStack(id);
    let room = 0;
    for (let i = 0; i < (inv?.size ?? 0); i++) {
        const it = inv.getItem(i);
        if (!it) room += max;
        else if (it.typeId === id) room += Math.max(0, max - it.amount);
    }
    return room;
}
// getMaxAmountPurchasable: as many as the balance pays for, at most 9999 (all 9999 for a free offer)
export function affordable(balance, price) {
    price = BigInt(price);
    if (price === 0n) return MAX_AMOUNT;
    const n = BigInt(balance) / price;
    return Number(n > BigInt(MAX_AMOUNT) ? BigInt(MAX_AMOUNT) : n);
}

// ShopScreen as the form cbm:shop (port.py's create_shop_ui draws it from the mod's own GUI): the categories, the chosen
// category's offers with their prices (red where the balance cannot pay), the chosen offer's item, the amount with its
// arrows, the total and Buy, the Bank button and the balance, over the player's inventory. Every click shows it again.
// A category or offer past the screen's rows is left out.
const UI = "textures/ui/cobblemon", NONE = `${UI}/shop/none`;
const INV = [...Array(27).keys()].map((i) => i + 9).concat([...Array(9).keys()]);   // the inventory's rows, then the hotbar
// One shop or bank at a time for each player. A right press held a moment clicks the merchant again and again, and forms
// shown over one another stack up: a click then falls on one of them, the one under it looks as if nothing happened, and
// the page asked for never comes since a form is still up
const open = new Map();   // player id -> the screen open to them
async function alone(player, name, screen) {
    if (open.has(player.id)) return;
    const mine = {};
    open.set(player.id, mine);
    try { await screen(); } catch (e) { console.warn(`[cobbledollars] ${name}: ${e?.message ?? e}`); }
    if (open.get(player.id) === mine) open.delete(player.id);
}
world.afterEvents.playerLeave.subscribe(({ playerId }) => open.delete(playerId));
// a form's answer; where another screen is in the way (the last form still closing, the chat a command was typed in), it
// is shown again until that is gone
async function ask(form, player) {
    for (let tries = 0; ; tries++) {
        const r = await form.show(player);
        if (!r.canceled || r.cancelationReason !== FormCancelationReason.UserBusy || tries >= 40 || !player.isValid) return r;
        await new Promise((next) => system.runTimeout(next, 5));
    }
}
let addonApi;   // the cobblemon-api, for Cobblemon's item icons and names (main.js hands it over)
export function useApi(a) { addonApi = a; }
const icons = new Map(), names = new Map();
async function learn(ids) {
    const want = [...new Set(ids.filter((id) => id && !icons.has(id)))];
    if (want.length && addonApi) {
        try { Object.entries((await addonApi.request("item.icons", { items: want })).icons ?? {}).forEach(([id, path]) => icons.set(id, path)); } catch (e) { }
    }
    // all asked for at once: one after another kept the first shop of a session waiting, and a player clicking again
    await Promise.all([...new Set(ids.filter((id) => id && !names.has(id)))].map(async (id) => {
        let name = api.itemName(id);
        if (addonApi) try { name = String(await addonApi.request("item.name", { item: id })); } catch (e) { }
        names.set(id, name.replace(/§./g, ""));
    }));
}
const iconOf = (id) => (id ? icons.get(id) ?? api.itemIcon(id) ?? `${UI}/pot/unknown` : NONE);
function utf8Length(ch) { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
export function padBytes(value, width) {
    let out = "", used = 0;
    for (const ch of String(value ?? "")) { const n = utf8Length(ch); if (used + n > width) break; out += ch; used += n; }
    return out + " ".repeat(width - used);
}
// GuiUtils.renderCobbleDollarsElement's amount: white, or red (0xAA2020) where it cannot be paid; "§r" first so the
// layout never reads the field as a number
const shopMoney = (amount, ok = true) => `${ok ? "§r" : "§c"}${formatMoney(amount, false)}`;
// what the shop form shows, in its fields and its buttons' order: categories, offers, the arrows, the amount box, Buy,
// Bank, the chosen item, the inventory
export function shopView(shop, st, balance, inventory, hasBank = true) {
    const cats = shop.slice(0, SHOP_ROWS.cats), cat = cats[st.cat] ?? cats[0];
    const offers = (cat?.offers ?? []).slice(0, SHOP_ROWS.offers), offer = offers[st.offer];
    const total = offer ? BigInt(offer.price) * BigInt(st.amount) : 0n;
    // "§r" first in each: a field read as a number ("2K") draws nothing
    const v = { each: offer ? `§r${formatMoney(offer.price, false)}` : "",
                amount: offer ? `§r${st.amount}` : "", total: offer ? shopMoney(total, total <= balance) : "", balance: shopMoney(balance) };
    const body = SHOP_LAYOUT.map(([key, width]) => padBytes(v[key], width)).join("");
    const buttons = [];
    for (let i = 0; i < SHOP_ROWS.cats; i++) buttons.push(cats[i] ? [cats[i].name, `${UI}/shop/${i === st.cat ? "cat_s" : "cat"}`] : ["", NONE]);
    for (let i = 0; i < SHOP_ROWS.offers; i++) {
        const o = offers[i];
        buttons.push(o ? [(i === st.offer ? "s" : "n") + padBytes(shopMoney(o.price, BigInt(o.price) <= balance), 12), iconOf(o.item)] : ["x", NONE]);
    }
    buttons.push(["", `${UI}/shop/up`], ["", `${UI}/shop/down`], ["", `${UI}/hit`],
                 [keyed("gui.cobbledollars.buy", "Buy"), offer && total <= balance ? `${UI}/shop/buy` : `${UI}/shop/buy_off`], hasBank ? [keyed("gui.cobbledollars.bank", "Bank"), `${UI}/shop/bank`] : ["", NONE],
                 [offer ? names.get(offer.item) ?? api.itemName(offer.item) : "", offer ? iconOf(offer.item) : NONE]);
    for (const it of inventory) buttons.push(it ? [padBytes(it.amount > 1 ? `§r${it.amount}` : "", 5), iconOf(it.typeId)] : ["", NONE]);
    return { body, buttons, offers, offer };
}
const SHOP_FIRST = SHOP_ROWS.cats + SHOP_ROWS.offers;   // the up arrow; then down, the amount box, Buy, Bank
// the merchant's shop (CobbleMerchant.mobInteract's ShopMenu), or a Poke Mart clerk's
export function openShop(player, holder) { return alone(player, "shop", () => runShop(player, holder)); }
async function runShop(player, holder) {
    const st = { cat: 0, offer: 0, amount: 1 };
    while (player.isValid) {
        const shop = shopOf(holder), inv = inventoryOf(player), balance = balanceOf(player);
        const items = INV.map((slot) => inv?.getItem(slot));
        const cat = shop[st.cat] ?? shop[0];
        await learn([...(cat?.offers ?? []).slice(0, SHOP_ROWS.offers).map((o) => o.item), ...items.map((it) => it?.typeId)]);
        const view = shopView(shop, st, balance, items, holder?.typeId === MERCHANT);
        const form = new ActionFormData().title("cbm:shop").body(view.body);
        for (const [text, texture] of view.buttons) form.button(text, texture);
        // the routed form's last element (Cobblemon's route_forms): the title padded, then the body, so the client builds
        // the header route's screens alone
        form.header(padBytes("cbm:shop", ROUTE_TITLE_WIDTH) + view.body);
        const r = await ask(form, player);
        if (r.canceled || r.selection === undefined) return;
        const pick = r.selection, max = view.offer ? Math.max(1, Math.min(affordable(balance, view.offer.price), MAX_AMOUNT)) : 1;
        if (pick < SHOP_ROWS.cats) { if (shop[pick]) Object.assign(st, { cat: pick, offer: 0, amount: 1 }); }
        else if (pick < SHOP_FIRST) { if (view.offers[pick - SHOP_ROWS.cats]) Object.assign(st, { offer: pick - SHOP_ROWS.cats, amount: 1 }); }
        else if (pick === SHOP_FIRST) st.amount = Math.min(st.amount + 1, max);   // AmountButton: up to what can be bought
        else if (pick === SHOP_FIRST + 1) st.amount = Math.max(1, st.amount - 1);
        else if (pick === SHOP_FIRST + 2 && view.offer) {   // the amount box, typed into
            const name = names.get(view.offer.item) ?? api.itemName(view.offer.item);
            const m = await ask(new ModalFormData().title(name).textField(join(tr("cbm.cd.each", "%1$s, %2$s each.", itemText(view.offer.item, name), formatMoney(view.offer.price)), "\n", tr("cbm.cd.how_many", "How many? (1 to %1$s)", max)), String(st.amount), { defaultValue: String(st.amount) }), player);
            if (!m.canceled && m.formValues) st.amount = Math.min(Math.max(1, Math.floor(Number(m.formValues[0]) || 0)), max);
        } else if (pick === SHOP_FIRST + 3 && view.offer) buy(player, view.offer, st.amount);
        else if (pick === SHOP_FIRST + 4) return runBank(player, holder);
        await new Promise((next) => system.run(next));
    }
}
// BuyHandler: the amount cut to the room in the inventory, the price times it taken if the balance covers it, the items
// given, and the pickup sound
export function buy(player, offer, amount) {
    amount = Math.min(amount, roomFor(player, offer.item));
    if (amount <= 0) { player.sendMessage(join("§c", keyed("cbm.cd.no_room", "There is no room in your inventory."))); return false; }
    const total = BigInt(offer.price) * BigInt(amount);
    if (balanceOf(player) < total) { player.sendMessage(join("§c", keyed("command.cobbledollars.pay.fail", "Not enough CobbleDollars"))); return false; }
    setBalance(player, balanceOf(player) - total);
    const inv = inventoryOf(player), max = maxStack(offer.item);
    for (let left = amount; left > 0; left -= max) {
        const rest = inv?.addItem(new ItemStack(offer.item, Math.min(max, left)));
        if (rest) player.dimension.spawnItem(rest, player.location);
    }
    try { player.playSound("random.pop", { volume: 0.2, pitch: ((Math.random() - Math.random()) * 0.7 + 1) * 2 }); } catch (e) { }
    return true;
}

// --- the bank ----------------------------------------------------------------------------------------------------

// Bank.getPrice: the price of the first offer an item matches, an offer naming one item or several (a tag's items)
export function bankPrice(bank, id) {
    const offer = bank.find((o) => o.item === id || o.items?.includes(id));
    return offer ? BigInt(offer.price) : null;
}
// what the inventory holds that the bank buys: each item, how many, and what they fetch (calculateBankValue)
export function bankable(player, bank) {
    const inv = inventoryOf(player), found = new Map();
    for (let i = 0; i < (inv?.size ?? 0); i++) {
        const it = inv.getItem(i);
        if (!it || bankPrice(bank, it.typeId) === null) continue;
        found.set(it.typeId, (found.get(it.typeId) ?? 0) + it.amount);
    }
    return [...found].map(([id, count]) => ({ id, count, value: bankPrice(bank, id) * BigInt(count) }));
}
function takeItems(player, id, count) {
    const inv = inventoryOf(player);
    for (let i = 0; i < (inv?.size ?? 0) && count > 0; i++) {
        const it = inv.getItem(i);
        if (it?.typeId !== id) continue;
        const take = Math.min(count, it.amount); count -= take;
        if (take === it.amount) inv.setItem(i, undefined); else { it.amount -= take; inv.setItem(i, it); }
    }
}
// SellHandler: the items given to the bank are taken and their price paid
export function sell(player, bank, id, count) {
    const price = bankPrice(bank, id), have = bankable(player, bank).find((b) => b.id === id)?.count ?? 0;
    count = Math.min(count, have);
    if (price === null || count <= 0) return 0n;
    takeItems(player, id, count);
    const paid = price * BigInt(count);
    setBalance(player, balanceOf(player) + paid);
    return paid;
}
// the merchant's bank: Shift + Right Click opens it. Java's is a container the player moves items into, its value shown
// on the Sell button; here each item the bank takes is listed with how many the player has and what they fetch, and
// Sell All sells every one
export function openBank(player, holder) { return alone(player, "bank", () => runBank(player, holder)); }
async function runBank(player, holder) {
    while (player.isValid) {
        const bank = bankOf(holder), items = bankable(player, bank);
        const wants = bank.flatMap((o) => ["\n§7", o.item ? itemText(o.item) : o.name ?? keyed("cbm.cd.items", "Items"), `: §2${formatMoney(o.price)}`]);
        const total = items.reduce((a, b) => a + b.value, 0n);
        const form = new ActionFormData().title(keyed("gui.cobbledollars.bank", "Bank"))
            .body(join("§7", tr("cbm.cd.you_have", "You have %1$s.", `§a${formatMoney(balanceOf(player))}§7`), "\n\n§7", keyed("cbm.cd.merchant_buys", "The merchant buys:"), ...wants));
        for (const b of items) form.button(join(itemText(b.id), ` x${b.count}\n§2+${formatMoney(b.value)}`), api.itemIcon(b.id));
        if (items.length > 1) form.button(join(keyed("cbm.cd.sell_all", "Sell All"), `\n§2+${formatMoney(total)}`));
        const r = await ask(form, player);
        if (r.canceled || r.selection === undefined) return;
        const b = items[r.selection];
        if (!b) { for (const each of items) sell(player, bank, each.id, each.count); }
        else if (b.count === 1) sell(player, bank, b.id, 1);
        else {
            const s = await ask(new ModalFormData().title(itemText(b.id)).slider(tr("cbm.cd.sell_how_many", "Sell how many? (%1$s each)", formatMoney(bankPrice(bank, b.id))), 1, b.count, { defaultValue: b.count, valueStep: 1 }), player);
            if (!s.canceled && s.formValues) sell(player, bank, b.id, Math.round(Number(s.formValues[0])));
        }
        await new Promise((next) => system.run(next));
    }
}

// --- the Cobble Merchant -----------------------------------------------------------------------------------------

// CobbleMerchant.mobInteract and VillagerMixin.cobbleMerchantInteract: Right Click the shop, Shift + Right Click the bank
export function interactMerchant(player, holder, sneaking = player.isSneaking) {
    if (sneaking) openBank(player, holder); else openShop(player, holder);
}

// a villager's look as the merchant's (Bedrock's minecraft:mark_variant, the biome type), set through the entity's events
function markOf(entity) { try { return entity.getComponent("minecraft:mark_variant")?.value ?? 0; } catch (e) { return 0; } }
function becomeMerchant(villager, job) {
    if (!villager?.isValid) return undefined;
    const { dimension, location } = villager, mark = markOf(villager), name = villager.nameTag;
    let merchant;
    try { merchant = dimension.spawnEntity(MERCHANT, location); } catch (e) { return undefined; }
    try { merchant.triggerEvent(`cobbledollars:type_${mark}`); } catch (e) { }
    try { merchant.setRotation(villager.getRotation()); } catch (e) { }
    if (name) merchant.nameTag = name;
    if (job) merchant.setDynamicProperty(JOB_PROP, job);
    villager.remove();
    return merchant;
}
// a merchant with a job site that lost it goes back to being a villager without a profession (a level 1 villager with
// no experience loses its profession with its job site), in its biome's look
function becomeVillager(merchant) {
    const { dimension, location } = merchant, name = merchant.nameTag;
    try {
        const villager = dimension.spawnEntity("minecraft:villager_v2", location);
        villager.triggerEvent("minecraft:become_unskilled");
        if (name) villager.nameTag = name;
    } catch (e) { return; }
    merchant.remove();
}

// CobbleDollarsStructures: a village's villager spots hold a merchant one time in 13. Bedrock fires
// minecraft:spawn_from_village on the villagers a village generates with, so each of those is the spot's roll
world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity }) => {
    if (Math.random() >= VILLAGE_MERCHANT_CHANCE) return;
    system.run(() => { if (entity?.isValid) becomeMerchant(entity); });
}, { entityTypes: ["minecraft:villager_v2"], eventTypes: ["minecraft:spawn_from_village"] });

// CobbleDollarsPoiTypes: the Display Case is the merchant's job site, so a villager without a profession takes the
// profession at a Display Case no merchant has claimed. Bedrock's villagers take only their own job sites, so every
// five seconds each adult villager without a profession near a player looks for an unclaimed case within 16 blocks
const JOB_RANGE = 16;
const jobKey = (dim, b) => `${dim.id}|${b.x},${b.y},${b.z}`;
function claimed(dim) {
    const out = new Set();
    for (const m of dim.getEntities({ type: MERCHANT })) { const j = m.getDynamicProperty(JOB_PROP); if (j) out.add(j); }
    return out;
}
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const dim = player.dimension;
        let taken;
        for (const v of dim.getEntities({ type: "minecraft:villager_v2", location: player.location, maxDistance: 64 })) {
            try {
                if (v.getComponent("minecraft:is_baby") || v.getComponent("minecraft:variant")?.value !== 0) continue;
                taken ??= claimed(dim);
                const at = v.location, near = [];
                const volume = new BlockVolume({ x: Math.floor(at.x) - JOB_RANGE, y: Math.floor(at.y) - 4, z: Math.floor(at.z) - JOB_RANGE },
                    { x: Math.floor(at.x) + JOB_RANGE, y: Math.floor(at.y) + 4, z: Math.floor(at.z) + JOB_RANGE });
                for (const b of dim.getBlocks(volume, { includeTypes: ["cobblemon:display_case"] }, true).getBlockLocationIterator()) {
                    if ((b.x - at.x) ** 2 + (b.z - at.z) ** 2 <= JOB_RANGE * JOB_RANGE && !taken.has(jobKey(dim, b))) near.push(b);
                }
                if (!near.length) continue;
                near.sort((a, b) => (a.x - at.x) ** 2 + (a.z - at.z) ** 2 - (b.x - at.x) ** 2 - (b.z - at.z) ** 2);
                const key = jobKey(dim, near[0]);
                if (becomeMerchant(v, key)) taken.add(key);
            } catch (e) { }
        }
        // and a merchant whose case is gone loses the profession
        for (const m of dim.getEntities({ type: MERCHANT, location: player.location, maxDistance: 64 })) {
            const job = m.getDynamicProperty(JOB_PROP);
            if (!job) continue;
            const [, pos] = job.split("|"), [x, y, z] = pos.split(",").map(Number);
            try {
                const b = dim.getBlock({ x, y, z });
                if (b && b.typeId !== "cobblemon:display_case") becomeVillager(m);
            } catch (e) { }
        }
    }
}, 100);

// --- commands ----------------------------------------------------------------------------------------------------

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const bad = (message) => ({ status: CustomCommandStatus.Failure, message });
const later = (fn) => system.run(() => { try { fn(); } catch (e) { console.warn(`[cobbledollars] command: ${e}`); } });
function sourcePlayer(origin) { const s = origin.sourceEntity ?? origin.initiator; return s?.typeId === "minecraft:player" ? s : undefined; }
// CobbleDollarsPermissions: pay, query and the leaderboard for everyone, the rest at the cheat level (operators,
// command blocks and the server)
function mayCheat(origin) {
    const s = origin.sourceEntity ?? origin.initiator;
    if (s?.typeId !== "minecraft:player") return true;
    try { if ((s.commandPermissionLevel ?? 0) >= CommandPermissionLevel.GameDirectors) return true; } catch (e) { }
    try { return (s.playerPermissionLevel ?? 0) >= 2; } catch (e) { return false; }
}
// CobbleDollarsCommand's leaderboard: ten a page, highest first
export function leaderboardLines(page = 1) {
    const all = leaderboard(), pages = Math.max(1, Math.ceil(all.length / 10));
    page = Math.min(Math.max(1, page), pages);
    const lines = [`CobbleDollars Leaderboard${pages > 1 ? ` §a(${page}/${pages})` : ""}§a:`];
    all.slice((page - 1) * 10, page * 10).forEach(([name, value], i) => lines.push(`${(page - 1) * 10 + i + 1}. ${name} §a${formatMoney(value)}`));
    return lines;
}

// ns: the command namespace, cobblemon in Cobblemon EX as before, cobbledollars in its own pack
export function registerCommands(registry, ns = "cobblemon") {
    const P = CustomCommandParamType, any = CommandPermissionLevel.Any;
    registry.registerEnum(`${ns}:cdaction`, ["pay", "query", "give", "remove", "set", "leaderboard", "reload"]);
    registry.registerEnum(`${ns}:cdmenu`, ["shop", "bank"]);
    // CobbleDollarsCommand (alias cd): pay, query, give, remove, set, leaderboard and reload. The amount is a whole
    // number: Bedrock's parser takes no bare number as a string, so the mod's suffixes (1.5K) cannot be typed. For the
    // leaderboard the number is the page (/cd leaderboard @s 2)
    const money = (origin, action, targets, amount) => {
        const self = sourcePlayer(origin), cheat = ["give", "remove", "set", "reload"].includes(action);
        if (cheat && !mayCheat(origin)) return bad("You don't have the permission to use: /cobbledollars " + action);
        if (action === "reload") return ok("Reloaded CobbleDollars config!");
        if (action === "leaderboard") { later(() => (self ?? world).sendMessage(leaderboardLines(amount ?? 1).join("\n"))); return ok(); }
        const list = targets ?? [];
        if (!list.length) return bad("Name a player.");
        if (action === "query") return ok(`${list[0].name} has ${formatMoney(balanceOf(list[0]))}`);
        if (amount === undefined || amount < (action === "set" ? 0 : 1)) return bad(`Name an amount of ${action === "set" ? 0 : 1} or more.`);
        const value = BigInt(amount);
        if (action === "pay") {
            if (!self) return bad("Run this as a player.");
            if (value > balanceOf(self)) return bad("Not enough CobbleDollars");
            const to = list[0];
            later(() => {
                setBalance(self, balanceOf(self) - value); setBalance(to, balanceOf(to) + value);
                to.sendMessage(tr("command.cobbledollars.pay.receive", "%1$s sent you %2$s", self.name, formatMoney(value)));
            });
            return ok(`Sent ${formatMoney(value)} to ${to.name}`);
        }
        later(() => {
            for (const p of list) {
                if (action === "give") earn(p, value);
                else if (action === "remove") setBalance(p, balanceOf(p) - (value < balanceOf(p) ? value : balanceOf(p)));
                else setBalance(p, value);
            }
        });
        const verb = { give: "Gave %s to %s", remove: "Removed %s from %s", set: "Set %s for %s" }[action];
        return ok(verb.replace("%s", formatMoney(value)).replace("%s", list.length === 1 ? list[0].name : `${list.length} players`));
    };
    for (const name of ["cobbledollars", "cd"]) {
        registry.registerCommand({ name: `${ns}:${name}`, description: "CobbleDollars: pay, query, give, remove, set, leaderboard", permissionLevel: any,
            mandatoryParameters: [{ type: P.Enum, name: `${ns}:cdaction` }],
            optionalParameters: [{ type: P.PlayerSelector, name: "target" }, { type: P.Integer, name: "amount" }] },
        (origin, action, targets, amount) => money(origin, action, targets, amount));
    }
    // CobbleMerchantCommand (alias cm): open the default shop or bank for a player, at the cheat level
    for (const name of ["cobblemerchant", "cm"]) {
        registry.registerCommand({ name: `${ns}:${name}`, description: "Opens the CobbleDollars shop or bank", permissionLevel: CommandPermissionLevel.GameDirectors,
            mandatoryParameters: [{ type: P.Enum, name: `${ns}:cdmenu` }], optionalParameters: [{ type: P.PlayerSelector, name: "target" }] },
        (origin, menu, targets) => {
            const player = targets?.[0] ?? sourcePlayer(origin);
            if (!player) return bad("Name a player.");
            later(() => (menu === "bank" ? openBank(player, undefined) : openShop(player, undefined)));
            return ok();
        });
    }
}
