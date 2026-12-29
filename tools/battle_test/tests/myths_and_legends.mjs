// Myths and Legends (D0ctorLeon), an add-on in its own packs (development_*_packs/mythsandlegends): the data port.py
// writes, the spawns the core draws about a player who carries their items (content.register's PLAYER_SPAWNS), the item
// consumption modes, the legendary switch (cobblemon:no_legendary_spawns), spawn.force and the force spawn's refusals,
// the cooldown ledger, the /mal commands, the Zygarde Cube's charge (and a Cube from before the split read from its
// lore), the wheel options, Ogerpon's masks shared with Mega Showdown, a fusion kept by the core before the split,
// the chest loot, the licence, and what the cut wrote for its packs
import { check, mod, addonMod, startAddon, M, D } from "../harness.mjs";
import { ItemStack, world } from "../stub_server.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (name) => (EX ? mod(`addons/mythsandlegends/${name}`) : addonMod("mythsandlegends", name));
await startAddon("mythsandlegends");
const XM = await own("main.js");
await XM.welcome.done;
const L = await own("myths_and_legends.js");
const { MAL_SPAWNS, MAL_RULES, MAL_KEY_ITEMS, MAL_TEXT } = await own("myths_and_legends_data.js");
const core = globalThis[Symbol.for("cobblemon-api")];
const ask = (op, args) => core.request("mythsandlegends", op, args);
const root = new URL("../../../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf-8");
const strip = (s) => String(s ?? "").replace(/§./g, "");
const BP = "development_behavior_packs/mythsandlegends", RP = "development_resource_packs/mythsandlegends";

// a stand-in player: an inventory of stacks, an off hand, tags, dynamic properties
let n = 0;
function player(stacks = [], { off, name = "Steve", op = true } = {}) {
    const slots = stacks.map(([id, amount]) => new ItemStack(id, amount)), props = {}, tags = new Set();
    let offhand = off ? new ItemStack(off[0], off[1]) : undefined;
    const inv = { size: 36, getItem: (i) => slots[i], setItem: (i, s) => { slots[i] = s; }, addItem: (s) => { slots.push(s); return undefined; } };
    const p = {
        typeId: "minecraft:player", id: `mal-${name}-${n++}`, name, isValid: true, isSneaking: false, selectedSlotIndex: 0, playerPermissionLevel: op ? 2 : 0,
        location: { x: 0, y: 64, z: 0 }, slots, off: () => offhand, messages: [],
        getComponent: (type) => (type === "Inventory" ? { container: inv } : type === "Equippable" ? { getEquipment: () => offhand, setEquipment: (_, s) => { offhand = s; } } : undefined),
        getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { if (v === undefined) delete props[k]; else props[k] = v; },
        hasTag: (t) => tags.has(t), addTag: (t) => { tags.add(t); return true; }, removeTag: (t) => tags.delete(t), getTags: () => [...tags],
        sendMessage(text) { this.messages.push(text); }, onScreenDisplay: { setActionBar() { } }, startItemCooldown() { },
    };
    p.dimension = { id: "minecraft:overworld", getPlayers: () => [p], getWeather: () => "Clear" };
    return p;
}
const ARTICUNO = "cobblemon:p0144_articuno", REGIGIGAS = "cobblemon:p0486_regigigas";
const forPlayer = (p) => M.playerSpawnsFor(p);

// --- the data -----------------------------------------------------------------------------------------------------------
check("mal: 85 key items (the 84 and the Cube)", MAL_KEY_ITEMS.length === 85 && MAL_KEY_ITEMS.includes("mythsandlegends:gs_ball") && MAL_KEY_ITEMS.includes("mythsandlegends:zygarde_cube"), MAL_KEY_ITEMS.length);
// MissingMons' Pokemon among them come only with MissingMons, which gives the core their species
const lacking = MAL_SPAWNS.filter((e) => !D.POKEMON[e.entity]);
check("mal: 149 spawns (with Mega Showdown's and MissingMons' Pokemon)", MAL_SPAWNS.length === 149 && (EX ? lacking.length === 0 : lacking.length < 149), `${MAL_SPAWNS.length}, ${lacking.length} of species the core lacks here`);
check("mal: the core never draws one for a species it lacks", !lacking.length || !forPlayer(player((lacking[0].items ?? []).map(([id, c]) => [id, c]))).some((e) => !D.POKEMON[e.entity]));
const art = MAL_SPAWNS.find((e) => e.id === "mythsandlegends-articuno-1");
check("mal: Articuno needs a Tidal Bell and 3 Ice Stones, which it consumes", JSON.stringify(art.items) === JSON.stringify([["mythsandlegends:tidal_bell", 1, null, "c"], ["cobblemon:ice_stone", 3, true, "c"]])
    && art.bucket === "ultra-rare" && art.legend === true && art.mal === true, JSON.stringify(art.items));
const gigas = MAL_SPAWNS.find((e) => e.id === "mythsandlegends-regigigas-3");
check("mal: one of Regigigas's spawns needs the five Regis in the party", gigas.party?.length === 5 && gigas.party.every(([, c]) => c === 1), JSON.stringify(gigas?.party));
const necro = MAL_SPAWNS.find((e) => e.entity === "cobblemon:p0800_necrozma");
check("mal: Necrozma's old shiny_stone_requirement is 3 Shiny Stones, a key item's cost", necro.items.some(([id, c, , s]) => id === "cobblemon:shiny_stone" && c === 3 && s === "k"));
check("mal: water spawns keep their position", MAL_SPAWNS.some((e) => e.pos === "submerged") && MAL_SPAWNS.some((e) => e.pos === "surface"));
// with Mega Showdown's Pokemon: the three orbs' Origin Formes, Zacian's and Zamazenta's Crowned forms, Primal Groudon and
// Kyogre; Unbound Hoopa and the four Therian Formes by interaction
check("mal: six fusions, eleven held items and six interactions, Shaymin's Gracidea among them", MAL_RULES.fusion.length === 6 && MAL_RULES.held.length === 11 && MAL_RULES.interaction.length === 6
    && MAL_RULES.interaction.some((r) => r.species === "cobblemon:p0492_shaymin" && r.form === "sky-forme")
    && MAL_RULES.held.some((r) => r.species === "cobblemon:p0383_groudon" && r.form === "primal" && r.item === "mythsandlegends:red_orb"));
const white = MAL_RULES.fusion.find((r) => r.form === "white-fusion");
check("mal: Kyurem and Reshiram make White Kyurem, untradeable", white?.species === "cobblemon:p0646_kyurem" && white.partner === "cobblemon:p0643_reshiram" && white.tradable === false && white.item === "mythsandlegends:dna_splicer");
check("mal: the Teal Mask gives Ogerpon its own form", MAL_RULES.held.find((r) => r.item === "mythsandlegends:teal_mask")?.form === null);
// Mega Showdown's own pack treats the other three as its masks
const msd = EX ? (n) => mod(`addons/mega_showdown/${n}`) : (n) => addonMod("mega_showdown", n);
await msd("fusion.js");
const { HELD_FORMS } = await msd("fusion_data.js");
check("mal: Ogerpon's other masks are Mega Showdown's, in its pack", ["cornerstone", "hearthflame", "wellspring"].every((m) => HELD_FORMS[`mythsandlegends:${m}_mask`] === HELD_FORMS[`mega_showdown:${m}_mask`])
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

// --- the core draws them about a player who meets them (PLAYER_SPAWNS) -------------------------------------------------------
check("mal: its spawns are the core's PLAYER_SPAWNS, by id", M.spawnById("mythsandlegends-articuno-1")?.entity === ARTICUNO && M.spawnById("mythsandlegends-regigigas-3") === M.spawnById("mythsandlegends-regigigas-3"));
check("mal: spawn.ids knows them", (await ask("spawn.ids", { species: "articuno" })).includes("mythsandlegends-articuno-1"));
const ready = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 2]], { off: ["cobblemon:ice_stone", 1] });
check("mal: the off hand counts", L.countOf(ready, "cobblemon:ice_stone") === 3 && M.carriedItems(ready).get("cobblemon:ice_stone") === 3);
check("mal: the Tidal Bell and three Ice Stones meet Articuno's", forPlayer(ready).some((e) => e.entity === ARTICUNO));
check("mal: two Ice Stones do not", !forPlayer(player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 2]])).some((e) => e.entity === ARTICUNO));
check("mal: nothing without items", forPlayer(player()).length === 0);
const party = player([["mythsandlegends:ancient_tablet", 1]]);
check("mal: that one needs its party, the others the Ancient Tablet alone", !forPlayer(party).some((e) => e.id === gigas.id) && forPlayer(party).some((e) => e.entity === REGIGIGAS));
const regis = ["regice", "regidrago", "regieleki", "regirock", "registeel"].map((s) => Object.keys(D.POKEMON).find((id) => id.endsWith(`_${s}`)));
for (const t of regis) M.partyOf(party.id).push({ pid: `mal-${t}`, rec: { t, v: 0, lv: 50, k: {} }, out: null });
check("mal: with the five Regis it comes", forPlayer(party).some((e) => e.id === gigas.id));
// the costs once it came: the add-on takes them on pokemon.spawned
world.getEntity = (id) => [ready, kept, flagged].find((p) => p.id === id);
const kept = player([["mythsandlegends:tidal_bell", 2], ["cobblemon:ice_stone", 5]]), flagged = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 3]]);
const spawnedFor = (p, cause = "natural") => L.onSpawned({ entity: "nobody", species: ARTICUNO, cause, player: p.id, spawn: art.id });
spawnedFor(ready);
// mode 1 consumes every current-style item that does not say consume false: the Tidal Bell as well as the stones
check("mal: a spawn of its own about the player takes the Ice Stones and the Tidal Bell", L.countOf(ready, "cobblemon:ice_stone") === 0 && L.countOf(ready, "mythsandlegends:tidal_bell") === 0);
spawnedFor(kept);
check("mal: only what it needs", L.countOf(kept, "cobblemon:ice_stone") === 2 && L.countOf(kept, "mythsandlegends:tidal_bell") === 1);
L.configure("item_consumption_mode 4");
spawnedFor(flagged);
check("mal: mode 4 takes only the consume true stones", L.countOf(flagged, "cobblemon:ice_stone") === 0 && L.countOf(flagged, "mythsandlegends:tidal_bell") === 1);
L.configure("reset item_consumption_mode");
const forced = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 3]]);
world.getEntity = (id) => (id === forced.id ? forced : undefined);
spawnedFor(forced, "forced");
check("mal: a forced spawn's pokemon.spawned takes nothing (the force paid it)", L.countOf(forced, "cobblemon:ice_stone") === 3);
world.getEntity = () => undefined;

// --- the legendary switch: the core's tag ----------------------------------------------------------------------------------
const shy = player([["mythsandlegends:tidal_bell", 1], ["cobblemon:ice_stone", 3]]);
await L.runCommand(shy, "legendary", ["false"]);
check("mal: legendary spawning off is the core's tag, and no legendary entries come", shy.hasTag("cobblemon:no_legendary_spawns") && !L.legendsOn(shy) && forPlayer(shy).length === 0);
const wild = { typeId: ARTICUNO, id: "wild-articuno", location: { x: 0, y: 64, z: 0 }, dimension: shy.dimension, getComponent: () => undefined };
check("mal: and a natural legendary about them is taken back, not a Pikachu", M.refusesWildLegend(wild) && !M.refusesWildLegend({ ...wild, typeId: "cobblemon:p0025_pikachu" }));
check("mal: /mal legendary toggles it back", strip(await L.runCommand(shy, "legendary", [])) === "Legendary and mythical Pokemon spawning is enabled for you." && L.legendsOn(shy)
    && !M.refusesWildLegend(wild) && forPlayer(shy).some((e) => e.entity === ARTICUNO));

// --- force spawning: the add-on's refusals, the core's spawn.force ----------------------------------------------------------
const said = async (p, item, opts = {}) => { let out; await L.forceSpawn(p, item, { ...opts, tell: (_, t) => { out = t; } }); return out; };
check("mal: no key item, no force spawn", await said(player(), "mythsandlegends:clear_bell") === "You do not possess the required key item: Clear Bell.", await said(player(), "mythsandlegends:clear_bell"));
check("mal: a key item for a Pokemon the port lacks (Zeraora) finds no match", await said(player([["mythsandlegends:zeraoras_thunderclaw", 1]]), "mythsandlegends:zeraoras_thunderclaw") === "No Pokémon matching 'zeraoras_thunderclaw' conditions could be found for spawning.");
check("mal: the Cube does not summon (no Zygarde)", (await said(player([["mythsandlegends:zygarde_cube", 1]]), "mythsandlegends:zygarde_cube")).startsWith("Cube is off"));
L.configure("enable_force_spawning false");
check("mal: force spawning off", await said(player([["mythsandlegends:clear_bell", 1]]), "mythsandlegends:clear_bell") === "Force spawning is currently disabled in the server configuration.");
L.configure("reset enable_force_spawning");
{
    const bare = player([["mythsandlegends:tidal_bell", 1]]), saved = world.getPlayers;
    world.getPlayers = () => [bare];
    try {
        const r = await ask("spawn.force", { player: bare.id, spawns: [art.id] });
        check("spawn.force: none of the spawns holds for the player (one Ice Stone short of three): no_match", r.entity === null && r.reason === "no_match", JSON.stringify(r));
        check("spawn.force: refused without spawn ids", await ask("spawn.force", { player: bare.id, spawns: [] }).then(() => false, (e) => e.code === "bad_args"));
        // the Tidal Bell alone meets another of its spawns, for which no place here fits: no_context
        check("spawn.force: no place took one, the add-on's message for it", await said(bare, "mythsandlegends:tidal_bell") === "Potential spawn points found, but none are suitable under current conditions.", await said(bare, "mythsandlegends:tidal_bell"));
    } finally { world.getPlayers = saved; }
}

// --- the cooldown ledger -------------------------------------------------------------------------------------------------------
const user = player([["mythsandlegends:clear_bell", 1]]);
const cooled = async (p) => strip(await L.runCommand(p, "cooldown", ["check", "clear_bell"]));
check("mal: no cooldown before a use", (await cooled(user)).includes("Can Use: Yes"), await cooled(user));
const LEDGER = "mythsandlegends:cooldowns", now = Date.now();
world.setDynamicProperty(LEDGER, JSON.stringify({ [user.id]: { "mythsandlegends:clear_bell": [now, 1, 0], "mythsandlegends:global_cooldown_tracker": [now, 1, 0] } }));
check("mal: after a use, 20 seconds' cooldown", (await cooled(user)).includes("Can Use: No") && /Cooldown Remaining: (19|20)s/.test(await cooled(user)), await cooled(user));
check("mal: a use on cooldown is refused", /^This item is on cooldown for (19|20)s\.$/.test(await said(user, "mythsandlegends:clear_bell")), await said(user, "mythsandlegends:clear_bell"));
check("mal: other items are free", !(await said(player([["mythsandlegends:tidal_bell", 1]]), "mythsandlegends:tidal_bell"))?.includes("cooldown"));
L.configure("global_item_cooldown true");
world.setDynamicProperty(LEDGER, JSON.stringify({ [user.id]: { "mythsandlegends:clear_bell": [now, 1, 0], "mythsandlegends:global_cooldown_tracker": [now, 1, now + 20000] } }));
user.slots.push(new ItemStack("mythsandlegends:tidal_bell", 1));
check("mal: a global cooldown holds every key item", (await said(user, "mythsandlegends:tidal_bell"))?.startsWith("This item is on cooldown"), await said(user, "mythsandlegends:tidal_bell"));
L.configure("reset global_item_cooldown");
check("mal: clear", strip(await L.runCommand(user, "cooldown", ["clear", "clear_bell"])) === `Successfully cleared cooldown and usage count for item 'mythsandlegends:clear_bell' for player Steve.` && (await cooled(user)).includes("Can Use: Yes"));
check("mal: clearing is for operators", await L.runCommand(player([], { op: false }), "cooldown", ["clearall"]).then(() => false, (e) => e.message.startsWith("Only a server administrator")));

// --- /mal ------------------------------------------------------------------------------------------------------------------------
check("mal: help", strip(await L.runCommand(player([], { op: false }), "help", [])).startsWith("Myths and Legends: /mal items shows your items"));
check("mal: items lists the tracked ones", strip(await L.runCommand(player([["mythsandlegends:gs_ball", 2], ["minecraft:dirt", 5]]), "items", [])) === "Steve's tracked items: GS Ball x2");
check("mal: none", strip(await L.runCommand(player(), "items", [])) === "Steve has no tracked Myths and Legends items.");
check("mal: party, through party.get", strip(await L.runCommand(party, "party", [])).startsWith("Steve's party: Regice (Regice)"), strip(await L.runCommand(party, "party", [])));
check("mal: haspokemon", strip(await L.runCommand(party, "haspokemon", ["regirock"])) === "Steve has a regirock in their party." && strip(await L.runCommand(party, "haspokemon", ["pikachu"])) === "Steve does not have a pikachu in their party.");
check("mal: settings by command", (await L.runCommand(player(), "settings", ["isBroadcastEnabled"])).includes("isBroadcastEnabled is false"));

// --- the Zygarde Cube -------------------------------------------------------------------------------------------------------------
check("mal: 95 cells and 5 cores are a full charge, each half", L.fill({ cells: 95, cores: 5 }) === 100 && L.fill({ cells: 95, cores: 0 }) === 50 && L.fill({ cells: 19, cores: 1 }) === 20);
const box = new ItemStack("mythsandlegends:zygarde_cube", 1);
L.writeCube(box, { cells: 10, cores: 1, mode: "collect" });
check("mal: the Cube keeps its charge and mode, and shows them", JSON.stringify(L.cubeState(box)) === JSON.stringify({ cells: 10, cores: 1, mode: "collect" })
    && strip(box.getLore()[1]) === "Cells: 10/95 | Cores: 1/5" && strip(box.getLore()[2]) === "Mode: Collect", JSON.stringify(box.getLore()));
const before = new ItemStack("mythsandlegends:zygarde_cube", 1);
before.setLore(box.getLore());   // a Cube from before the split: its properties were the core pack's, its lore everyone's
check("mal: a Cube filled before the split is read from its lore", JSON.stringify(L.cubeState(before)) === JSON.stringify({ cells: 10, cores: 1, mode: "collect" }), JSON.stringify(L.cubeState(before)));
check("mal: an empty Cube is empty", JSON.stringify(L.cubeState(new ItemStack("mythsandlegends:zygarde_cube", 1))) === JSON.stringify({ cells: 0, cores: 0, mode: "off" }));

// --- the wheel: one option per rule, by the item in hand ---------------------------------------------------------------------
const opts = L.wheelOptions();
check("mal: twelve wheel options, six Fuse and six Change Form, each on its species with its item in hand", opts.length === 12 && opts.every((o) => o.place === "southwest" && o.species.length === 1 && o.hand.length === 1)
    && opts.some((o) => o.icon === "mal_form" && o.hand[0] === "cobblemon:gracidea") && opts.filter((o) => o.icon === "mal_fuse").length === 6
    && opts.some((o) => o.icon === "mal_form" && o.species[0] === "cobblemon:p0720_hoopa" && o.hand[0] === "mythsandlegends:prison_bottle"));

// --- a fusion the core kept before the split: pokemon.data reads it ---------------------------------------------------------------
{
    const props = new Map([["mythsandlegends:fusion", JSON.stringify({ rec: { t: "cobblemon:p0643_reshiram", n: "" }, item: "mythsandlegends:dna_splicer", form: "white-fusion", wasTradable: true })]]);
    const kyurem = { typeId: "cobblemon:p0025_pikachu", id: "mal-fused", isValid: true, location: { x: 0, y: 64, z: 0 }, getComponent: () => undefined, getProperty: () => undefined, hasTag: () => false, getTags: () => [],
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getDynamicPropertyIds: () => [...props.keys()] };
    const saved = world.getEntity;
    world.getEntity = (id) => (id === kyurem.id ? kyurem : undefined);
    try {
        const got = await ask("pokemon.data.get", { entity: kyurem.id, key: "fusion" });
        check("pokemon.data: Myths and Legends' fusion from before the split is its fusion key", got?.rec?.t === "cobblemon:p0643_reshiram" && got.item === "mythsandlegends:dna_splicer", JSON.stringify(got));
        await ask("pokemon.data.set", { entity: kyurem.id, key: "fusion" });
        check("pokemon.data: written again (unfused), the old property goes too", props.get("mythsandlegends:fusion") === undefined && (await ask("pokemon.data.get", { entity: kyurem.id, key: "fusion" })) === null);
    } finally { world.getEntity = saved; }
}

// --- the core: none of it left, the hooks in its place -----------------------------------------------------------------------------
const main = read("development_behavior_packs/cobblemon/scripts/main.js");
check("mal: the core names none of its module, and offers PLAYER_SPAWNS, spawn.force and the tag", !/myths_and_legends|\bmal\./.test(main) && /PLAYER_SPAWNS/.test(main) && /"spawn\.force"/.test(main) && /cobblemon:no_legendary_spawns/.test(main)
    && /o\.hand/.test(main));
if (!EX) check("mal: the core's packs carry none of it", !existsSync(new URL("development_behavior_packs/cobblemon/items/myths_and_legends/zygarde_cube.json", root))
    && !read("development_resource_packs/cobblemon/texts/en_US.lang").includes("item.mythsandlegends:") && !existsSync(new URL("development_behavior_packs/cobblemon/MYTHS_AND_LEGENDS_LICENSE.txt", root)));
if (!EX) check("mal: the core's item list names none of its icons", !read("development_resource_packs/cobblemon/textures/item_texture.json").includes("mythsandlegends_"));

// --- chest loot: each table the mod names carries a slot, held empty by the core and filled by the add-on -------------------------
const SLOTS = "loot_tables/slots/mythsandlegends", CORE_BP = "development_behavior_packs/cobblemon";
const slotFiles = (base) => readdirSync(new URL(`${base}/${SLOTS}/`, root), { recursive: true }).map((f) => String(f).replace(/\\/g, "/")).filter((f) => f.endsWith(".json")).sort();
const filled = slotFiles(BP), empty = slotFiles(CORE_BP);
const slot = (base, f) => JSON.parse(read(`${base}/${SLOTS}/${f}`));
if (!EX) check("mal: 44 slots, the core holding each one empty and the add-on filling it", filled.length === 44 && filled.join() === empty.join()
    && empty.every((f) => slot(CORE_BP, f).pools.length === 0), `${filled.length} filled, ${empty.length} empty`);
const naming = (f) => JSON.parse(read(`${CORE_BP}/loot_tables/${f}`)).pools.filter((p) => p.entries?.some((e) => e.name === `${SLOTS}/${f}`)).length;
check("mal: each of the core's tables names its slot once", empty.every((f) => naming(f) === 1), empty.filter((f) => naming(f) !== 1).join(", "));
const pool = (f) => slot(BP, f).pools[0], chance = (f) => pool(f).conditions[0].chance;
check("mal: one roll at the table's own chance: a dungeon 8 percent, an ancient city 25, a village house 4",
    filled.every((f) => slot(BP, f).pools.length === 1 && pool(f).rolls === 1 && chance(f) > 0 && chance(f) < 1)
    && chance("chests/simple_dungeon.json") === 0.08 && chance("chests/ancient_city.json") === 0.25 && chance("chests/village/village_plains_house.json") === 0.04);
const drawn = pool("chests/simple_dungeon.json").entries;
check("mal: a slot draws every key item and the Zygarde Cell, Core and Cube, by weight",
    MAL_KEY_ITEMS.every((id) => drawn.some((e) => e.name === id)) && ["zygarde_cell", "zygarde_core"].every((n) => drawn.some((e) => e.name === `mythsandlegends:${n}`))
    && drawn.every((e) => e.type === "item" && e.weight >= 1) && filled.every((f) => JSON.stringify(pool(f).entries) === JSON.stringify(drawn)));
const cuisine = (f) => `development_behavior_packs/cobblecuisine/loot_tables/${f}`;
const replaced = empty.filter((f) => existsSync(new URL(cuisine(f), root)));
check("mal: CobbleCuisine's village houses, which replace the core's, keep the slot", replaced.length === 5
    && replaced.every((f) => JSON.parse(read(cuisine(f))).pools.filter((p) => p.entries?.some((e) => e.name === `${SLOTS}/${f}`)).length === 1));

// --- its packs ----------------------------------------------------------------------------------------------------------------------
const lang = read(`${RP}/texts/en_US.lang`);
check("mal: every item has its English name", MAL_KEY_ITEMS.every((id) => lang.includes(`item.${id}.name=`)) && lang.includes("item.mythsandlegends:zygarde_cell.name=Zygarde Cell")
    && lang.includes("item.mythsandlegends:clear_bell.name=Clear Bell"));
check("mal: every item has its icon", ["gs_ball", "zygarde_cube", "zygarde_core", "teal_mask"].every((n) => existsSync(new URL(`${RP}/textures/items/mythsandlegends_${n}.png`, root)))
    && /mythsandlegends_gs_ball/.test(read(`${RP}/textures/item_texture.json`)));
const cube = JSON.parse(read(`${BP}/items/myths_and_legends/zygarde_cube.json`))["minecraft:item"].components;
const bell = JSON.parse(read(`${BP}/items/myths_and_legends/clear_bell.json`))["minecraft:item"].components;
const cell = JSON.parse(read(`${BP}/items/myths_and_legends/zygarde_cell.json`))["minecraft:item"].components;
check("mal: the Cube stacks to 1, a key item to 64, both used in the air", cube["minecraft:max_stack_size"] === 1 && bell["minecraft:max_stack_size"] === 64 && !!cube["minecraft:use_modifiers"] && !!bell["minecraft:use_modifiers"] && !cell["minecraft:use_modifiers"]);
check("mal: a key item's cooldown category is its own", bell["minecraft:cooldown"]?.category === "mythsandlegends_clear_bell" && !cube["minecraft:cooldown"]);
check("mal: epic key items, a rare cell", bell["minecraft:rarity"] === "epic" && cell["minecraft:rarity"] === "rare");
check("mal: the wheel's Fuse and Change Form icons", existsSync(new URL(`${RP}/textures/ui/cobblemon/interact/southwest_mal_fuse.png`, root))
    && existsSync(new URL(`${RP}/textures/ui/cobblemon/interact/southwest_mal_form_hover.png`, root)));
const licence = read(`${BP}/MYTHS_AND_LEGENDS_LICENSE.txt`);
check("mal: the licence names the author and keeps the mod's terms", licence.includes("D0ctorLeon") && licence.includes("Copyright © 2025 Leon Rudolph") && licence.includes("absolutely no form of monetization"));
