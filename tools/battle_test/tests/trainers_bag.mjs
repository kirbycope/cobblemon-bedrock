// Trainer's Bag, an add-on in its own packs (development_*_packs/trainersbag): the pockets port.py resolved from the mod's
// tags, what the bag stores and refuses, a stack out of the bag and back (BagLogic), the auto-pickup, the sort orders and
// the form's buttons in the places the screen reads them, with the core's item.info behind it
import { check, flush, addonMod, startAddon, mod, textOf } from "../harness.mjs";
import { ItemStack } from "@minecraft/server";
import { shown, answers } from "../stub_ui.mjs";
import { readFileSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (name) => (EX ? mod(`addons/trainersbag/${name}`) : addonMod("trainersbag", name));
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");

// what the stand-in ItemStack lacks here: how many stack, its wear and its enchantments
const proto = ItemStack.prototype, saved = Object.getOwnPropertyDescriptors(proto);
Object.defineProperty(proto, "maxAmount", { configurable: true, get() { return /trainers_bag$|dna_splicer|_rod$/.test(this.typeId) ? 1 : 64; } });
proto.getComponent = function (name) {
    if (name === "minecraft:durability" && /_rod$/.test(this.typeId)) return this.wear ??= { damage: 0 };
    if (name === "minecraft:enchantable" && this.enchanted) return { getEnchantments: () => [{}] };
    return undefined;
};
const api = await startAddon("trainersbag");
const B = await own("trainers_bag.js"), D = await own("bag_data.js");
const pocket = (id) => D.POCKETS[B.pocketFor(id)]?.id;

function player(items = [], slot = 0) {
    const store = new Map(), slots = Array.from({ length: 36 }, (_, i) => items[i]);
    const p = { id: `bag${Math.random()}`, isValid: true, slots, store, said: [], dropped: [], selectedSlotIndex: slot, isSneaking: false, location: { x: 0, y: 0, z: 0 },
        getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)),
        onScreenDisplay: { setActionBar: (m) => p.said.push(textOf(m)) }, playSound() { }, sendMessage() { }, dimension: { spawnItem: (it) => p.dropped.push(it) } };
    const container = { size: 36, getItem: (i) => slots[i]?.clone(), setItem: (i, it) => { slots[i] = it?.clone(); },
        addItem: (it) => { const i = slots.findIndex((s) => !s); if (i < 0) return it; slots[i] = it.clone(); return undefined; } };
    p.getComponent = (c) => (String(c).toLowerCase() === "inventory" ? { container } : c === "minecraft:health" ? { currentValue: p.health ?? 20 } : undefined);
    return p;
}
const stack = (id, n = 1, more = {}) => Object.assign(new ItemStack(id, n), more);
const count = (p, key) => B.bagOf(p).items.get(key) ?? 0;

// --- the pockets
check("the twelve pockets, in the mod's order", D.POCKETS.map((p) => p.id).join() === "medicine,poke_balls,battle_items,held_items,berries,tms,mega,evolution,ingredients,treasures,other,key_items");
check("items go in the pocket their tag names", pocket("cobblemon:potion") === "medicine" && pocket("cobblemon:ultra_ball") === "poke_balls" && pocket("cobblemon:oran_berry") === "berries"
    && pocket("cobblemon:rare_candy") === "other" && pocket("cobblemon:relic_coin") === "treasures" && pocket("cobblemon:pokedex_red") === "key_items");
check("the move items of all three mods go with the TMs", ["cobblemon:tm_thunderbolt", "simpletms:tr_absorb", "simpletms:tm_blank", "tmcraft:egg_absorb"].every((id) => pocket(id) === "tms"));
check("an item the port keeps under another add-on's name is found by its name", pocket("cobblemon:counter") === "key_items" && pocket("mythsandlegends:red_orb") === "mega", [pocket("cobblemon:counter"), pocket("mythsandlegends:red_orb")].join());
check("the bag, a filled ball and a block of stone go nowhere", B.pocketFor(B.BAG) < 0 && B.pocketFor("cobblemon:poke_ball_0001_bulbasaur") < 0 && B.pocketFor("minecraft:stone") < 0);
check("no item is in two pockets", new Set(D.POCKETS.flatMap((p) => p.items)).size === D.POCKETS.flatMap((p) => p.items).length);

// --- storing everything (depositAll)
const p = player([stack(B.BAG), stack("cobblemon:pokedex_red"), stack("cobblemon:poke_ball", 40), stack("minecraft:stone", 5), , , , , , stack("cobblemon:poke_ball", 30), stack("cobblemon:pokedex_blue"), stack("cobblemon:potion", 3)]);
check("Sneak and use stores what has a pocket", await B.storeAll(p) === 74 && count(p, "cobblemon:poke_ball") === 70 && count(p, "cobblemon:potion") === 3, JSON.stringify([...B.bagOf(p).items]));
check("Key Items on the hotbar stay, one in the rest of the inventory goes in", p.slots[1]?.typeId === "cobblemon:pokedex_red" && !p.slots[10] && count(p, "cobblemon:pokedex_blue") === 1);
check("what has no pocket stays, the bag too", p.slots[3]?.amount === 5 && p.slots[0]?.typeId === B.BAG);
check("and says how many", p.said.at(-1) === "Stored 74 items", p.said.at(-1));
check("the bag's tooltip counts them", textOf(p.slots[0].getRawLore()[0]).includes("74"), JSON.stringify(p.slots[0].getRawLore()[0]));
await B.storeAll(p);
check("with nothing to store it says so", p.said.at(-1) === "Nothing in your inventory for the bag", p.said.at(-1));

// --- what must not go in, since the bag could not give it back as it was
check("a rod with bait on it stays out, a plain one goes in with its wear", (() => {
    const rod = stack("cobblemon:poke_rod"); rod.wear = { damage: 7 };
    const key = B.keyOf(rod), back = B.stackOf(key, 1);
    const baited = stack("cobblemon:poke_rod"); baited.setLore(["§7Bait: §fOran Berry §7x3"]);
    return back.getComponent("minecraft:durability").damage === 7 && B.keyOf(baited) === null;
})());
check("a fusion item holding a Pokemon stays out", B.keyOf(stack("mega_showdown:dna_splicer", 1, { nameTag: "DNA Splicers (Charged)" })) === null && B.keyOf(stack("mega_showdown:dna_splicer")) !== null);
check("so do an enchanted, a locked and a kept item", [{ enchanted: true }, { lockMode: "slot" }, { keepOnDeath: true }].every((more) => B.keyOf(stack("cobblemon:poke_rod", 1, more)) === null));
check("and the Azure Flute, whose number nothing shows", B.keyOf(stack("legendarymonuments:azure_flute")) === null);
{
    const drink = stack("cobblemon:aprijuice_red", 2, { nameTag: "§rFruity Red Aprijuice" }); drink.setLore(["§7Quality: Fine"]);
    const key = B.keyOf(drink), back = B.stackOf(key, 2);
    check("a named drink keeps its name and lines, apart from a plain one", key !== "cobblemon:aprijuice_red" && back.nameTag === drink.nameTag && textOf(back.getRawLore()[0]) === "§7Quality: Fine" && back.amount === 2, key);
}
{   // Cobblemon's own tooltip is not part of what a stack is
    await B.learn(["cobblemon:potion"]);
    const plain = stack("cobblemon:potion", 2), told = B.stackOf("cobblemon:potion", 2);
    check("a stack with Cobblemon's tooltip and one without are the same item", told.getRawLore().length > 0 && B.keyOf(told) === "cobblemon:potion" && B.keyOf(plain) === "cobblemon:potion", JSON.stringify(told.getRawLore()));
}

// --- a stack into the hand and back (withdraw, returnHeld, tick)
check("a tapped item takes the bag's place in the hand, marked as the bag's", B.withdraw(p, "cobblemon:poke_ball", false) && p.slots[0].typeId === "cobblemon:poke_ball" && p.slots[0].amount === 64
    && B.isFromBag(p.slots[0]) && count(p, "cobblemon:poke_ball") === 6 && B.bagOf(p).out === 1);
check("no second one without the bag in hand", !B.withdraw(p, "cobblemon:potion", false) && p.said.at(-1) === "Hold the bag in your main hand", p.said.at(-1));
check("the bag does not come back while its stack is carried", B.giveBack(p) === 0);
p.slots[0].amount = 60;   // four thrown
check("put back, the rest returns and the bag with it", B.putBack(p) && count(p, "cobblemon:poke_ball") === 66 && p.slots[0].typeId === B.BAG && B.bagOf(p).out === 0, JSON.stringify([...B.bagOf(p).items]));
B.withdraw(p, "cobblemon:potion", false); p.slots[0] = undefined; p.health = 0;
check("a dead player gets no bag", B.giveBack(p) === 0);
p.health = 20;
check("used up, the bag comes back to the empty hand", B.giveBack(p) === 1 && p.slots[0]?.typeId === B.BAG && B.bagOf(p).out === 0);
check("the arrow moves a plain stack to the inventory, the bag still in hand", B.withdraw(p, "cobblemon:poke_ball", true) && p.slots[0].typeId === B.BAG && p.slots.some((s, i) => i && s?.typeId === "cobblemon:poke_ball" && !B.isFromBag(s))
    && count(p, "cobblemon:poke_ball") === 2);
{
    const full = player([stack(B.BAG), ...Array.from({ length: 35 }, () => stack("minecraft:stone", 64))]);
    B.bagOf(full).items.set("cobblemon:potion", 5);
    check("a full inventory leaves it in the bag", !B.withdraw(full, "cobblemon:potion", true) && count(full, "cobblemon:potion") === 5 && full.said.at(-1) === "Your inventory is full");
}

// --- kept on the player, in pieces
{
    const rich = player([stack(B.BAG)]), bag = B.bagOf(rich);
    for (let i = 0; i < 1200; i++) bag.items.set(`simpletms:tm_move_number_${i}`, i + 1);
    bag.favourites.add("simpletms:tm_move_number_7");
    B.pickUp(rich, "cobblemon:potion", 2); B.withdraw(rich, "cobblemon:potion", false);
    const pieces = [...rich.store].filter(([k]) => k.startsWith("trainersbag:items"));
    B.forget(rich.id);
    const again = B.bagOf(rich);
    check("a large bag is saved in pieces a property can hold", pieces.length > 1 && pieces.every(([, v]) => Buffer.byteLength(v) < 32767), String(pieces.length));
    check("and reads back whole", again.items.size === 1200 && again.items.get("simpletms:tm_move_number_1199") === 1200 && again.out === 1 && again.favourites.has("simpletms:tm_move_number_7"), `${again.items.size} ${again.out}`);
    const view = B.bagView(Object.assign(again, { pocket: B.pocketFor("simpletms:tm_x"), sort: "count" }));
    check("a pocket past the screen's rows turns pages on its last row", view.many && view.rows.length === D.BAG_ROWS - 1 && view.buttons.length === D.BAG_FIRST.rows + 3 * D.BAG_ROWS && view.rows[0].favourite && view.rows[1].count === 1200,
        `${view.rows.length} ${view.buttons.length}`);
    check("and the last page holds what is left", B.bagView(again, { page: 30 }).rows.length === 1200 - 30 * (D.BAG_ROWS - 1), String(B.bagView(again, { page: 30 }).rows.length));
}

// --- the auto-pickup: off until its pocket is switched on, and only with a bag carried
{
    const q = player([stack(B.BAG)]), ball = stack("cobblemon:poke_ball", 3), first = B.picksUp(q, ball);
    B.bagOf(q).auto.add("poke_balls");
    check("an item is picked up into the bag once its pocket is on", !first && B.picksUp(q, ball) && !B.picksUp(q, stack("cobblemon:potion")));
    const settle = async () => { for (let n = 0; n < 30; n++) { flush(); await new Promise((r) => setImmediate(r)); } };
    // an item on the ground whose stack, as in the game, refuses getCanDestroy while the event runs
    let restricted = false;
    const ground = (id, it) => { const e = { id, isValid: true, getComponent: () => ({ itemStack: it }), remove() { this.isValid = false; } }; it.getCanDestroy = () => { if (restricted) throw new ReferenceError("restricted execution"); return []; }; return e; };
    const pick = (item) => { const event = { entity: Object.assign(q, { typeId: "minecraft:player" }), item, cancel: false }; restricted = true; B.onPickup(event); restricted = false; return event.cancel; };
    const down = ground("a", stack("cobblemon:poke_ball", 3)), held = pick(down), twice = pick(down);
    await settle();
    check("an item on the ground goes into the bag, once", held && twice && !down.isValid && B.bagOf(q).items.get("cobblemon:poke_ball") === 3, `${held} ${down.isValid} ${B.bagOf(q).items.get("cobblemon:poke_ball")}`);
    const locked = ground("b", Object.assign(stack("cobblemon:poke_ball", 1), { keepOnDeath: true })), first2 = pick(locked);
    flush(); await new Promise((r) => setImmediate(r));   // not settle: the stand-in's timers do not wait, and one ends the refusal
    check("one the bag cannot keep is left to the game's own pickup", first2 && locked.isValid && !pick(locked) && B.bagOf(q).items.get("cobblemon:poke_ball") === 3);
    q.slots[0] = undefined;
    check("not without a bag", !B.picksUp(q, ball));
}

// --- the order and the form
{
    const q = player([stack(B.BAG)]), bag = B.bagOf(q);
    for (const [id, n] of [["ultra_ball", 5], ["poke_ball", 9], ["great_ball", 7]]) bag.items.set(`cobblemon:${id}`, n);
    await B.learn([...bag.items.keys()]);
    const order = () => B.entries(bag, bag.pocket).map((e) => e.id.slice(10)).join();
    check("sorted as the bag has them, by name and by count", order() === "poke_ball,great_ball,ultra_ball" && (bag.sort = "name", order()) === "great_ball,poke_ball,ultra_ball" && (bag.sort = "count", order()) === "poke_ball,great_ball,ultra_ball", order());
    bag.favourites.add("cobblemon:ultra_ball");
    check("a favourite stands on top", order() === "ultra_ball,poke_ball,great_ball", order());
    check("the search finds by name", B.entries(bag, bag.pocket, "GREAT").length === 1);
check("a TM's row names its move", String(B.displayName("cobblemon:tm_thunderbolt")) === "TM: Thunderbolt" && textOf(B.displayName("cobblemon:tm_thunderbolt")).includes("Thunderbolt"), JSON.stringify(B.displayName("cobblemon:tm_thunderbolt")));
{
    const tms = B.pocketFor("cobblemon:tm_aerialace"), one = { items: new Map([["cobblemon:tm_aerialace", 1], ["cobblemon:tm_thunderbolt", 1]]), favourites: new Set(), sort: "default" };
    check("the search finds a move of two words", B.entries(one, tms, "Aerial Ace").length === 1);
}
    bag.items.set("cobblemon:relic_coin_pouch", 2); bag.items.set("cobblemon:relic_coin", 3);
    check("pouches count nine Relic Coins each", B.relicCoins(bag) === 21);
    q.isValid = true;
    const before = shown.length;
    answers.push({ canceled: false, selection: D.BAG_FIRST.rows + 1 }, { canceled: true });   // the first row's star, then closed
    B.openBag(q);
    for (let n = 0; n < 30; n++) { flush(); await new Promise((r) => setImmediate(r)); }   // the wait for CobbleDollars, which is not here
    const [form, next] = shown.slice(before);
    check("the form ends with a divider, its own route, and no text", form?.title === "cbm:bag" && form.elements.length === 1 && form.elements[0].kind === "divider" && !form.body);
    check("its first button opens the screen's gate", form?.buttons[0].text === "cbm:bag");
    check("the pocket's tab is the chosen one", form?.buttons.slice(D.BAG_FIRST.tabs, D.BAG_FIRST.foot).map((b) => b.text).join("") === "nsnnnnnnnnnn");
    const row = textOf(form?.buttons[D.BAG_FIRST.rows].text);
    check("a row is the count in twelve bytes, then the name", row.startsWith("x5          ") && row.length > 12, JSON.stringify(row));
    check("its star was lit, and a tap puts it out", form?.buttons[D.BAG_FIRST.rows + 1].icon.endsWith("star_on") && next?.buttons[D.BAG_FIRST.rows + 1].icon.endsWith("star_off"));
    check("every button has a picture or the empty one", next?.buttons.every((b) => /^textures\//.test(b.icon ?? "")), JSON.stringify(next?.buttons.filter((b) => !b.icon)));
}

// --- the packs
{
    const EXBP = EX ? "development_behavior_packs/cobblemon" : "development_behavior_packs/trainersbag";
    if (!EX) {
        const part = JSON.parse(read("tools/split/parts.json")).parts.trainersbag, bp = JSON.parse(read(`${EXBP}/manifest.json`));
        check("its manifest is parts.json's", bp.header.uuid === part.uuids.behavior_header && bp.modules.some((m) => m.type === "script"));
        check("the mod's licence ships with the pack", read(`${EXBP}/TRAINERS_BAG_LICENSE.txt`).includes("HammaLlama"));
        const form = JSON.parse(read("development_resource_packs/cobblemon/ui/server_form.json"));
        const routes = form.cobblemon_forms.controls.find((c) => c.routes).routes;
        check("Cobblemon's forms have a divider route of their own for it", routes.factory.control_ids.divider === "@server_form.cobblemon_route_divider"
            && JSON.stringify(form.cobblemon_route_divider).includes("cobblemon_addon_screens_bag.header") && !JSON.stringify(form.cobblemon_route_header).includes("screens_bag"));
        const ui = JSON.parse(read("development_resource_packs/trainersbag/ui/cobblemon_addon_screens_bag.json"));
        const controls = (node) => (Array.isArray(node) ? node.reduce((n, v) => n + controls(v), 0) : node && typeof node === "object" ? (Array.isArray(node.controls) ? node.controls.length : 0) + Object.values(node).reduce((n, v) => n + controls(v), 0) : 0);
        check("the screen stays small enough to open another pocket quickly", controls(ui) < 900, String(controls(ui)));
    }
    check("the core answers item.info with an icon, a name and the tooltip", await api.request("item.info", { items: ["cobblemon:potion"] }).then(({ items }) => { const it = items["cobblemon:potion"]; return it.name === "Potion" && /^textures\//.test(it.icon) && it.lore.length > 0; }));
}
for (const k of Object.keys(Object.getOwnPropertyDescriptors(proto))) if (!(k in saved)) delete proto[k];
