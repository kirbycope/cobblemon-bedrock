// scripts/myths_and_legends.js (Myths and Legends, D0ctorLeon): the data port.py writes, the spawn requirements a
// player's inventory and party meet, the item consumption modes, the legendary switch, the force spawn's refusals, the
// cooldown ledger, the /mal commands, the Zygarde Cube's charge, Ogerpon's masks shared with Mega Showdown, the chest
// loot and the licence
import { check, mod, M, D } from "../harness.mjs";
import { ItemStack } from "../stub_server.mjs";
import { readFileSync, existsSync } from "node:fs";

const L = await mod("myths_and_legends.js");
const { MAL_SPAWNS, MAL_RULES, MAL_KEY_ITEMS, MAL_TEXT } = await mod("myths_and_legends_data.js");
const { HELD_FORMS } = await mod("fusion_data.js");
const root = new URL("../../../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf-8");
const strip = (s) => String(s ?? "").replace(/§./g, "");

// a stand-in player: an inventory of stacks, an off hand, dynamic properties
let n = 0;
function player(stacks = [], { off, name = "Steve", op = true } = {}) {
    const slots = stacks.map(([id, amount]) => new ItemStack(id, amount)), props = {};
    let offhand = off ? new ItemStack(off[0], off[1]) : undefined;
    const inv = { size: 36, getItem: (i) => slots[i], setItem: (i, s) => { slots[i] = s; }, addItem: (s) => { slots.push(s); return undefined; } };
    return {
        typeId: "minecraft:player", id: `mal-${name}-${n++}`, name, isValid: true, isSneaking: false, selectedSlotIndex: 0, playerPermissionLevel: op ? 2 : 0,
        location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld", getPlayers: () => [] }, slots, off: () => offhand, messages: [],
        getComponent: (type) => (type === "Inventory" ? { container: inv } : type === "Equippable" ? { getEquipment: () => offhand, setEquipment: (_, s) => { offhand = s; } } : undefined),
        getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { if (v === undefined) delete props[k]; else props[k] = v; },
        sendMessage(text) { this.messages.push(text); }, onScreenDisplay: { setActionBar() { } }, startItemCooldown() { },
    };
}
const ARTICUNO = "cobblemon:p0144_articuno", REGIGIGAS = "cobblemon:p0486_regigigas";

// --- the data -----------------------------------------------------------------------------------------------------------
check("mal: 85 key items (the 84 and the Cube)", MAL_KEY_ITEMS.length === 85 && MAL_KEY_ITEMS.includes("mythsandlegends:gs_ball") && MAL_KEY_ITEMS.includes("mythsandlegends:zygarde_cube"), MAL_KEY_ITEMS.length);
const lang = read("development_resource_packs/cobblemon/texts/en_US.lang");
check("mal: every item has its English name", MAL_KEY_ITEMS.every((id) => lang.includes(`item.${id}.name=`)) && lang.includes("item.mythsandlegends:zygarde_cell.name=Zygarde Cell")
    && lang.includes("item.mythsandlegends:clear_bell.name=Clear Bell"));
check("mal: every item has its icon", ["gs_ball", "zygarde_cube", "zygarde_core", "teal_mask"].every((n) => existsSync(new URL(`development_resource_packs/cobblemon/textures/items/mythsandlegends_${n}.png`, root))));
const cube = JSON.parse(read("development_behavior_packs/cobblemon/items/myths_and_legends/zygarde_cube.json"))["minecraft:item"].components;
const bell = JSON.parse(read("development_behavior_packs/cobblemon/items/myths_and_legends/clear_bell.json"))["minecraft:item"].components;
const cell = JSON.parse(read("development_behavior_packs/cobblemon/items/myths_and_legends/zygarde_cell.json"))["minecraft:item"].components;
check("mal: the Cube stacks to 1, a key item to 64, both used in the air", cube["minecraft:max_stack_size"] === 1 && bell["minecraft:max_stack_size"] === 64 && !!cube["minecraft:use_modifiers"] && !!bell["minecraft:use_modifiers"] && !cell["minecraft:use_modifiers"]);
check("mal: a key item's cooldown category is its own", bell["minecraft:cooldown"]?.category === "mythsandlegends_clear_bell" && !cube["minecraft:cooldown"]);
check("mal: epic key items, a rare cell", bell["minecraft:rarity"] === "epic" && cell["minecraft:rarity"] === "rare");
check("mal: 83 spawns (with MissingMons' Pokemon), all of Pokemon the port has", MAL_SPAWNS.length === 83 && MAL_SPAWNS.every((e) => !!D.POKEMON[e.entity]), MAL_SPAWNS.length);
const art = MAL_SPAWNS.find((e) => e.id === "mythsandlegends-articuno-1");
check("mal: Articuno needs a Tidal Bell and 3 Ice Stones, which it consumes", JSON.stringify(art.items) === JSON.stringify([["mythsandlegends:tidal_bell", 1, null, "c"], ["cobblemon:ice_stone", 3, true, "c"]])
    && art.bucket === "ultra-rare" && art.legend === true && art.mal === true, JSON.stringify(art.items));
const gigas = MAL_SPAWNS.find((e) => e.id === "mythsandlegends-regigigas-3");
check("mal: one of Regigigas's spawns needs the five Regis in the party", gigas.party?.length === 5 && gigas.party.every(([, c]) => c === 1), JSON.stringify(gigas?.party));
const necro = MAL_SPAWNS.find((e) => e.entity === "cobblemon:p0800_necrozma");
check("mal: Necrozma's old shiny_stone_requirement is 3 Shiny Stones, a key item's cost", necro.items.some(([id, c, , s]) => id === "cobblemon:shiny_stone" && c === 3 && s === "k"));
check("mal: water spawns keep their position", MAL_SPAWNS.some((e) => e.pos === "submerged") && MAL_SPAWNS.some((e) => e.pos === "surface"));
check("mal: six fusions, four masks and Shaymin's Gracidea", MAL_RULES.fusion.length === 6 && MAL_RULES.held.length === 4 && MAL_RULES.interaction.length === 1
    && MAL_RULES.interaction[0].species === "cobblemon:p0492_shaymin" && MAL_RULES.interaction[0].form === "sky-forme");
const white = MAL_RULES.fusion.find((r) => r.form === "white-fusion");
check("mal: Kyurem and Reshiram make White Kyurem, untradeable", white?.species === "cobblemon:p0646_kyurem" && white.partner === "cobblemon:p0643_reshiram" && white.tradable === false && white.item === "mythsandlegends:dna_splicer");
check("mal: the Teal Mask gives Ogerpon its own form", MAL_RULES.held.find((r) => r.item === "mythsandlegends:teal_mask")?.form === null);
check("mal: Ogerpon's other masks are Mega Showdown's", ["cornerstone", "hearthflame", "wellspring"].every((m) => HELD_FORMS[`mythsandlegends:${m}_mask`] === HELD_FORMS[`mega_showdown:${m}_mask`])
    && !HELD_FORMS["mythsandlegends:teal_mask"]);

// --- the text --------------------------------------------------------------------------------------------------------------
check("mal: %1$s and %2$s", L.t("mythsandlegends.fusion.success", "Kyurem", "Reshiram") === "Kyurem and Reshiram fused!");
check("mal: %% is a percent sign", L.t("mythsandlegends.cube.fill", 50) === "Charge: 50% (each chamber contributes 50%)", L.t("mythsandlegends.cube.fill", 50));
check("mal: the English text is the mod's", MAL_TEXT["commands.mythsandlegends.togglelegendary.disabled"] === "Legendary and mythical Pokemon spawning is disabled for you.");

// --- item consumption (RequirementJson.Item.consumes) ------------------------------------------------------------------------
const cur = (c) => ["x:y", 1, c, "c"], key = ["x:y", 1, null, "k"], old = (c) => ["x:y", 1, c, "x"];
check("mal: mode 1 consumes a current item unless it says consume false", L.consumes(cur(null), 1, false) && L.consumes(cur(true), 1, false) && !L.consumes(cur(false), 1, false));
check("mal: mode 0 consumes nothing, mode 3 everything", !L.consumes(cur(true), 0, true) && L.consumes(cur(false), 3, false) && L.consumes(old(false), 3, false));
check("mal: mode 2 only on a force spawn", !L.consumes(cur(null), 2, false) && L.consumes(cur(null), 2, true) && !L.consumes(cur(false), 2, true));
check("mal: mode 4 only consume true", L.consumes(cur(true), 4, false) && !L.consumes(cur(null), 4, false));
check("mal: an old key item is always consumed under mode 1", L.consumes(key, 1, false));
check("mal: an old custom item only when it says so under mode 1", !L.consumes(old(false), 1, false) && L.consumes(old(true), 1, false));

// --- requirements --------------------------------------------------------------------------------------------------------------
const ready = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 2]], { off: ["cobblemon:ice_stone", 1] });
check("mal: the off hand counts", L.countOf(ready, "cobblemon:ice_stone") === 3);
check("mal: the Tidal Bell and three Ice Stones meet Articuno's", L.entriesFor(ready).some((e) => e.entity === ARTICUNO));
check("mal: two Ice Stones do not", !L.entriesFor(player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 2]])).some((e) => e.entity === ARTICUNO));
check("mal: nothing without items", L.entriesFor(player()).length === 0);
const party = player([["mythsandlegends:ancient_tablet", 1]]);
check("mal: that one needs its party, the others the Ancient Tablet alone", !L.entriesFor(party).some((e) => e === gigas) && L.entriesFor(party).some((e) => e.entity === REGIGIGAS));
const regis = ["regice", "regidrago", "regieleki", "regirock", "registeel"].map((s) => Object.keys(D.POKEMON).find((id) => id.endsWith(`_${s}`)));
for (const t of regis) M.partyOf(party.id).push({ pid: `mal-${t}`, rec: { t, v: 0, lv: 50, k: {} }, out: null });
check("mal: with the five Regis it comes", L.entriesFor(party).includes(gigas));
// the costs once it came
L.spawned(ready, art);
// mode 1 consumes every current-style item that does not say consume false: the Tidal Bell as well as the stones
check("mal: a natural spawn takes the Ice Stones and the Tidal Bell", L.countOf(ready, "cobblemon:ice_stone") === 0 && L.countOf(ready, "mythsandlegends:tidal_bell") === 0);
const kept = player([["mythsandlegends:tidal_bell", 2], ["cobblemon:ice_stone", 5]]);
L.spawned(kept, art);
check("mal: only what it needs", L.countOf(kept, "cobblemon:ice_stone") === 2 && L.countOf(kept, "mythsandlegends:tidal_bell") === 1);
L.configure("item_consumption_mode 4");
const flagged = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 3]]);
L.spawned(flagged, art);
check("mal: mode 4 takes only the consume true stones", L.countOf(flagged, "cobblemon:ice_stone") === 0 && L.countOf(flagged, "mythsandlegends:tidal_bell") === 1);
L.configure("reset item_consumption_mode");
// the legendary switch
const shy = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 3]]);
L.runCommand(shy, "legendary", ["false"]);
check("mal: legendary spawning off, no legendary entries", !L.legendsOn(shy) && L.entriesFor(shy).length === 0);
check("mal: and a legendary the pool drew is refused", L.refuses(shy, { entity: ARTICUNO }) && !L.refuses(shy, { entity: "cobblemon:p0025_pikachu" }) && !L.refuses(ready, { entity: ARTICUNO }));
check("mal: /mal legendary toggles it back", strip(L.runCommand(shy, "legendary", [])) === "Legendary and mythical Pokemon spawning is enabled for you." && L.legendsOn(shy));

// --- force spawning ----------------------------------------------------------------------------------------------------------
const said = (p, item, opts = {}) => { let out; L.forceSpawn(p, item, { ...opts, tell: (_, t) => { out = t; } }); return out; };
check("mal: no key item, no force spawn", said(player(), "mythsandlegends:clear_bell") === "You do not possess the required key item: Clear Bell.", said(player(), "mythsandlegends:clear_bell"));
check("mal: a key item for a Pokemon the port lacks finds no match", said(player([["mythsandlegends:blue_orb", 1]]), "mythsandlegends:blue_orb") === "No Pokémon matching 'blue_orb' conditions could be found for spawning.");
check("mal: the Cube does not summon (no Zygarde)", said(player([["mythsandlegends:zygarde_cube", 1]]), "mythsandlegends:zygarde_cube").startsWith("Cube is off"));
L.configure("enable_force_spawning false");
check("mal: force spawning off", said(player([["mythsandlegends:clear_bell", 1]]), "mythsandlegends:clear_bell") === "Force spawning is currently disabled in the server configuration.");
L.configure("reset enable_force_spawning");

// --- the cooldown ledger -------------------------------------------------------------------------------------------------------
const user = player([["mythsandlegends:clear_bell", 1]]);
const cooled = (p) => strip(L.runCommand(p, "cooldown", ["check", "clear_bell"]));
check("mal: no cooldown before a use", cooled(user).includes("Can Use: Yes"), cooled(user));
// a use recorded as a successful force spawn records it
const LEDGER = "mythsandlegends:cooldowns";
const now = Date.now();
const { world } = await import("@minecraft/server");
world.setDynamicProperty(LEDGER, JSON.stringify({ [user.id]: { "mythsandlegends:clear_bell": [now, 1, 0], "mythsandlegends:global_cooldown_tracker": [now, 1, 0] } }));
check("mal: after a use, 20 seconds' cooldown", cooled(user).includes("Can Use: No") && /Cooldown Remaining: (19|20)s/.test(cooled(user)), cooled(user));
check("mal: a use on cooldown is refused", /^This item is on cooldown for (19|20)s\.$/.test(said(user, "mythsandlegends:clear_bell")), said(user, "mythsandlegends:clear_bell"));
check("mal: other items are free", !said(player([["mythsandlegends:tidal_bell", 1]]), "mythsandlegends:tidal_bell")?.includes("cooldown"));
L.configure("global_item_cooldown true");
world.setDynamicProperty(LEDGER, JSON.stringify({ [user.id]: { "mythsandlegends:clear_bell": [now, 1, 0], "mythsandlegends:global_cooldown_tracker": [now, 1, now + 20000] } }));
user.slots.push(new ItemStack("mythsandlegends:tidal_bell", 1));
check("mal: a global cooldown holds every key item", said(user, "mythsandlegends:tidal_bell")?.startsWith("This item is on cooldown"), said(user, "mythsandlegends:tidal_bell"));
L.configure("reset global_item_cooldown");
check("mal: clear", strip(L.runCommand(user, "cooldown", ["clear", "clear_bell"])) === `Successfully cleared cooldown and usage count for item 'mythsandlegends:clear_bell' for player Steve.` && cooled(user).includes("Can Use: Yes"));
check("mal: clearing is for operators", (() => { try { L.runCommand(player([], { op: false }), "cooldown", ["clearall"]); return false; } catch (e) { return e.message.startsWith("Only a server administrator"); } })());

// --- /mal ------------------------------------------------------------------------------------------------------------------------
check("mal: help", strip(L.runCommand(player([], { op: false }), "help", [])).startsWith("Myths and Legends: /mal items shows your items"));
check("mal: items lists the tracked ones", strip(L.runCommand(player([["mythsandlegends:gs_ball", 2], ["minecraft:dirt", 5]]), "items", [])) === "Steve's tracked items: GS Ball x2",
    strip(L.runCommand(player([["mythsandlegends:gs_ball", 2], ["minecraft:dirt", 5]]), "items", [])));
check("mal: none", strip(L.runCommand(player(), "items", [])) === "Steve has no tracked Myths and Legends items.");
check("mal: party", strip(L.runCommand(party, "party", [])).startsWith("Steve's party: Regice (Regice)"), strip(L.runCommand(party, "party", [])));
check("mal: haspokemon", strip(L.runCommand(party, "haspokemon", ["regirock"])) === "Steve has a regirock in their party." && strip(L.runCommand(party, "haspokemon", ["pikachu"])) === "Steve does not have a pikachu in their party.");
check("mal: settings by command", L.runCommand(player(), "settings", ["isBroadcastEnabled"]).includes("isBroadcastEnabled is false"));

// --- the Zygarde Cube -------------------------------------------------------------------------------------------------------------
check("mal: 95 cells and 5 cores are a full charge, each half", L.fill({ cells: 95, cores: 5 }) === 100 && L.fill({ cells: 95, cores: 0 }) === 50 && L.fill({ cells: 19, cores: 1 }) === 20);
const box = new ItemStack("mythsandlegends:zygarde_cube", 1);
L.writeCube(box, { cells: 10, cores: 1, mode: "collect" });
check("mal: the Cube keeps its charge and mode, and shows them", JSON.stringify(L.cubeState(box)) === JSON.stringify({ cells: 10, cores: 1, mode: "collect" })
    && strip(box.getLore()[1]) === "Cells: 10/95 | Cores: 1/5" && strip(box.getLore()[2]) === "Mode: Collect", JSON.stringify(box.getLore()));

// --- the chests --------------------------------------------------------------------------------------------------------------------
const pool = (table) => JSON.parse(read(`development_behavior_packs/cobblemon/loot_tables/${table}.json`)).pools.find((p) => p.entries?.length && p.entries.every((e) => String(e.name ?? "").startsWith("mythsandlegends:")));
const dungeon = pool("chests/simple_dungeon"), city = pool("chests/ancient_city");
check("mal: a dungeon chest 8%, the ancient city 25%", dungeon?.conditions[0].chance === 0.08 && city?.conditions[0].chance === 0.25);
check("mal: weights by rarity", dungeon.entries.find((e) => e.name === "mythsandlegends:gs_ball").weight === 1 && dungeon.entries.find((e) => e.name === "mythsandlegends:red_orb").weight === 5
    && dungeon.entries.find((e) => e.name === "mythsandlegends:teal_mask").weight === 30 && dungeon.entries.find((e) => e.name === "mythsandlegends:bonus_disk").weight === 10);
check("mal: cells 1 to 16, cores 1 to 3", JSON.stringify(dungeon.entries.find((e) => e.name === "mythsandlegends:zygarde_cell").functions[0].count) === JSON.stringify({ min: 1, max: 16 })
    && JSON.stringify(dungeon.entries.find((e) => e.name === "mythsandlegends:zygarde_core").functions[0].count) === JSON.stringify({ min: 1, max: 3 }));
check("mal: Bedrock's own names for the buried treasure and the trial chambers", !!pool("chests/buriedtreasure") && !!pool("chests/trial_chambers/reward_rare") && !!pool("entities/cat_gift"));
check("mal: once a table", JSON.parse(read("development_behavior_packs/cobblemon/loot_tables/chests/simple_dungeon.json")).pools.filter((p) => p.entries?.some((e) => e.name?.startsWith("mythsandlegends:"))).length === 1);

// --- the wheel and the licence ----------------------------------------------------------------------------------------------------
check("mal: the wheel's Fuse and Change Form icons", existsSync(new URL("development_resource_packs/cobblemon/textures/ui/cobblemon/interact/southwest_mal_fuse.png", root))
    && existsSync(new URL("development_resource_packs/cobblemon/textures/ui/cobblemon/interact/southwest_mal_form_hover.png", root)));
const licence = read("development_behavior_packs/cobblemon/MYTHS_AND_LEGENDS_LICENSE.txt");
check("mal: the licence names the author and keeps the mod's terms", licence.includes("D0ctorLeon") && licence.includes("Copyright © 2025 Leon Rudolph") && licence.includes("absolutely no form of monetization"));
