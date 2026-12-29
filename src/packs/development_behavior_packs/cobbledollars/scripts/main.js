// CobbleDollars for Cobblemon for Bedrock (All Rights Reserved, used with credit; see COBBLEDOLLARS_CREDITS.txt): the
// money, the Cobble Merchant with its shop and bank, and the /cobbledollars and /cobblemerchant commands
// (cobbledollars.js). Cobblemon runs in another pack, or in this one in Cobblemon EX, and this pack hears of it through
// the cobblemon-api (api/REFERENCE.md):
// - battle.ended: the player who won a battle that was not between players is paid for the losing side's levels, or a
//   wild Pokemon's caught in it (CobbleDollarsEvents.battleVictory);
// - rule.shop and shop.open: a click on Cobblemon's Poke Mart clerk opens this add-on's shop (Shift, the bank) instead of
//   Cobblemon's own emerald Poke Mart;
// - earn: another add-on pays a player (Raid Dens' rewards); balance: another add-on shows what a player has (the
//   Trainer's Bag).
// The money box on the HUD is Cobblemon's (its hud_screen.json shows a title starting cbm:money, which this pack sends).
import { world, system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as cd from "./cobbledollars.js";

export const api = createAddon({ id: "cobbledollars", name: "CobbleDollars", version: "2.0.0" });
cd.useApi(api);   // the shop screen draws Cobblemon's item icons and names (item.icons, item.name)
const ns = api.commandNamespace;
const playerOf = (id) => (id ? world.getPlayers().find((p) => p.id === String(id)) : undefined);

// the Poke Mart clerk's clicks come here as shop.open
api.onReady(() => {
    api.request("rule.shop", { entities: [cd.CLERK] }).catch((e) => console.warn(`[cobbledollars] rule.shop: ${e?.message ?? e}`));
});
api.answer("shop.open", ({ player, entity, sneaking }) => {
    const p = playerOf(player);
    if (!p) return null;
    let holder;
    try { holder = world.getEntity(String(entity)); } catch (e) { }
    system.run(() => cd.interactMerchant(p, holder, !!sneaking));
    return null;
});
// another add-on's payment: { player, amount } (a whole number of CobbleDollars), the new balance as a string
api.answer("earn", ({ player, amount }) => {
    const p = playerOf(player);
    if (!p) throw Object.assign(new Error(`${player} is not online`), { code: "not_found" });
    if (!cd.earn(p, BigInt(Math.max(0, Math.floor(Number(amount) || 0))))) throw Object.assign(new Error("a negative amount"), { code: "bad_args" });
    return { balance: String(cd.balanceOf(p)) };
});
// what a player has, for another add-on's screen (the Trainer's Bag): { player }, the balance as a string and as it is shown
api.answer("balance", ({ player }) => {
    const p = playerOf(player);
    if (!p) throw Object.assign(new Error(`${player} is not online`), { code: "not_found" });
    const balance = cd.balanceOf(p), full = cd.formatFull(balance);
    return { balance: String(balance), text: full.length <= 12 ? full : cd.formatMoney(balance) };
});

// CobbleDollarsEvents.battleVictory: the winner of a battle against the wild or an NPC trainer is paid (cobbledollars.js)
api.on("battle.ended", (result) => cd.battleEnded(result, playerOf));

// CobbleMerchant.mobInteract: Right Click the merchant's shop, Shift + Right Click its bank; a Name Tag names it
world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    if (event.target?.typeId !== cd.MERCHANT || event.itemStack?.typeId === "minecraft:name_tag") return;
    event.cancel = true;
    const { player, target } = event, sneaking = player.isSneaking;
    system.run(() => cd.interactMerchant(player, target, sneaking));
});

// CobbleDollarsCommand and CobbleMerchantCommand, in the namespace this pack is given
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    try { cd.registerCommands(customCommandRegistry, ns); } catch (e) { console.warn(`[cobbledollars] commands: ${e}`); }
});
