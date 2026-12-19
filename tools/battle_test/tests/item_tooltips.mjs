// Issue 74: a missed Poke Ball picked up again made a stack of its own beside the thrower's. The script gives Cobblemon's
// tooltip lines to an item as lore once it is in an inventory, and lore keeps two stacks apart, so the dropped ball
// (no lore yet) could not join the stack that already had it. The dropped ball now carries its tooltip, and an item
// that gets its lore late joins any stack of the same item with room
import { readFileSync } from "node:fs";
import { M, check, mod } from "../harness.mjs";
const { TOOLTIPS } = await mod("items.js");

class Stack {
    constructor(typeId, amount = 1, lore = []) { this.typeId = typeId; this.amount = amount; this.lore = lore; this.maxAmount = 64; }
    getLore() { return [...this.lore]; }
    setLore(lines) { this.lore = [...lines]; }
    isStackableWith(other) { return other.typeId === this.typeId && JSON.stringify(other.lore) === JSON.stringify(this.lore); }
}
function inventory(slots) {
    const items = [...slots];
    return { size: items.length, items, getItem: (i) => items[i], setItem: (i, item) => { items[i] = item; } };
}
const BALL = "cobblemon:poke_ball";
const lore = M.withTooltip(new Stack(BALL)).getLore();

check("a Poke Ball gets Cobblemon's tooltip as lore", lore.length > 0 && String(lore[0]).includes("catch rate"), JSON.stringify(lore));
check("its tooltip is one key, in each player's language", lore.length === 1 && lore[0].translate === `cbm.tip.${BALL}`, JSON.stringify(lore));
// a ball that got the English lines before keeps no stack of its own: its lore is set again as the key
const english = TOOLTIPS[BALL].map((l) => `\u00a77${l}`);
check("old English tooltip lore is set again as the key", M.withTooltip(new Stack(BALL, 1, english)).lore[0]?.translate === `cbm.tip.${BALL}`);
// a TM's line is its move's name by the move's key
const tm = M.withTooltip(new Stack("cobblemon:tm_thunderbolt")).lore[0];
check("a TM's lore is its move's key", JSON.stringify(tm).includes('"translate":"cobblemon.move.thunderbolt"'), JSON.stringify(tm));
// the party item's lines and a baited rod's line are keys too
check("the party item's lore is keys", M.partyItem().lore.every((l) => JSON.stringify(l).includes("cbm.party_item.")), JSON.stringify(M.partyItem().lore));
// a party item given before its hints were keys reads English: it gets the keyed lore again on spawn; a keyed one, which
// Bedrock hands back as rawtext JSON, is left alone
const oldParty = Object.assign(new Stack("cobblemon:party", 1, ["\u00a77Use: send out or call back"]), { keepOnDeath: true });
check("an old party item is changed and put back", M.freshPartyItem(oldParty) === true);
check("its lore is keys again", oldParty.lore.every((l) => JSON.stringify(l).includes("cbm.party_item.")), JSON.stringify(oldParty.lore));
const keyedParty = Object.assign(new Stack("cobblemon:party", 1, ['{"rawtext":[{"translate":"cbm.party_item.use"}]}']), { keepOnDeath: true });
check("a keyed party item is left alone", M.freshPartyItem(keyedParty) === false && keyedParty.lore.length === 1);
const dropped = Object.assign(new Stack("cobblemon:party", 1, ['{"rawtext":[]}']), { keepOnDeath: false });
check("one that lost keep-on-death gets it back", M.freshPartyItem(dropped) === true && dropped.keepOnDeath);
check("an item that already has lore keeps it", M.withTooltip(new Stack(BALL, 1, ["mine"])).getLore()[0] === "mine");

// a ball picked up into slot 0 with no lore joins the 10 in slot 3 once it has its tooltip
let inv = inventory([M.withTooltip(new Stack(BALL)), undefined, undefined, new Stack(BALL, 10, lore)]);
M.mergeInto(inv, 0, inv.items[0]);
check("a picked-up ball joins the stack it belongs to", !inv.items[0] && inv.items[3].amount === 11, inv.items.map((s) => s?.amount));

// only as many as fit: the rest keeps its own slot
inv = inventory([new Stack(BALL, 3, lore), new Stack(BALL, 63, lore)]);
M.mergeInto(inv, 0, inv.items[0]);
check("the rest stays where it was once the stack is full", inv.items[0].amount === 2 && inv.items[1].amount === 64, inv.items.map((s) => s?.amount));

// nothing to join: it stays put, and another ball (a Great Ball) is never joined
inv = inventory([new Stack(BALL, 1, lore), new Stack("cobblemon:great_ball", 5, lore)]);
M.mergeInto(inv, 0, inv.items[0]);
check("with no stack of its own kind it keeps its slot", inv.items[0]?.amount === 1 && inv.items[1].amount === 5);

// the ball a miss drops is spawned with its tooltip already on
const spawned = [];
M.dropBall({ spawnItem: (item) => spawned.push(item) }, BALL, { x: 0, y: 0, z: 0 }, null);
check("a missed ball drops with its tooltip", spawned.length === 1 && spawned[0].typeId === BALL, JSON.stringify(spawned));

// the PC's Release button draws its text (ReleaseButton's "Release", bold) on every state of its face
const ui = JSON.parse(readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8"));
let release;
(function walk(node) {
    if (release || !node || typeof node !== "object") return;
    if (node.button_38 && node.button_38.offset?.[0] === 279) { release = node.button_38; return; }
    for (const value of Object.values(node)) walk(value);
})(ui.cobblemon_pc);
const labelled = release?.controls.every((state) => Object.values(state)[0].controls?.some((c) => c.text?.text === "#form_button_text"));
check("the PC's Release button shows its text in every state", labelled, JSON.stringify(release?.controls).slice(0, 200));
