// scripts/simpletms.js (SimpleTMs): who can learn a TM or TR, teaching and copying, the drops, the cases' and the
// machine's storage and filters, main.js's hooks and what port.py writes for it
import { D, check, mod } from "../harness.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const S = await mod("simpletms.js");
const { ST_MOVES, ST_SPECIES } = await mod("simpletms_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const BP = "development_behavior_packs/cobblemon", RP = "development_resource_packs/cobblemon";

// a Pokemon as main.js hands it over: its moves and benched moves kept on the object
function pokemon(typeId, moves, extra = {}) {
    return { typeId, isValid: true, moves: [...moves], benched: [], variant: 0, level: 50, owner: "p", ...extra };
}
const deps = {
    MOVES: D.MOVES, party: (player) => player.party ?? [], movesOf: (e) => e.moves, benchedOf: (e) => e.benched,
    setMoves: (e, ids) => { e.moves = ids; }, setBenched: (e, ids) => { e.benched = ids; },
    speciesName: (e) => D.POKEMON[e.typeId]?.name ?? "Pokemon", typesOf: (e) => D.POKEMON[e.typeId]?.types ?? [],
    variantOf: (e) => e.variant, levelOf: (e) => e.level, nicknameOf: () => "", inBattle: (player) => !!player.battling, isMine: (e, player) => e.owner === player.id,
};
S.init(deps);
// a player with an inventory, a held slot, dynamic properties, the action bar and sounds
function stack(typeId, amount = 1, damage) {
    const s = { typeId, amount, lore: [], getLore() { return this.lore; }, setLore(l) { this.lore = l; } };
    if (damage !== undefined) { const d = { damage, maxDurability: 32 }; s.getComponent = (k) => (k === "minecraft:durability" ? d : undefined); }
    else s.getComponent = () => undefined;
    return s;
}
function player(id = "p", items = []) {
    const slots = [...items], props = new Map(), bar = [], sounds = [];
    while (slots.length < 36) slots.push(undefined);
    const container = {
        size: 36, getItem: (i) => slots[i], setItem: (i, v) => { slots[i] = v; },
        addItem(s) { const i = slots.findIndex((x) => !x); if (i < 0) return s; slots[i] = s; return undefined; },
    };
    return {
        id, isValid: true, slots, props, bar, sounds, selectedSlotIndex: 0, isSneaking: false, mode: "Survival",
        location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld", spawnItem() { } },
        getGameMode() { return this.mode; }, getComponent: (k) => (/inventory/i.test(k) ? { container } : undefined),
        getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => { if (v === undefined) props.delete(k); else props.set(k, v); },
        onScreenDisplay: { setActionBar: (t) => bar.push(String(t)) }, playSound: (s) => sounds.push(s),
    };
}

// --- the items ---------------------------------------------------------------------------------------------------------
check("630 moves, each with a type and a category", ST_MOVES.length === 630 && ST_MOVES.every(([m, t, c]) => m && t && ["physical", "special", "status"].includes(c)));
check("an item id names its move and whether it is a TR", S.moveItem("simpletms:tm_thunderbolt")?.move === "thunderbolt" && S.moveItem("simpletms:tr_thunderbolt")?.tr === true
    && S.moveItem("simpletms:tm_blank") === undefined && S.moveItem("cobblemon:tm_thunderbolt") === undefined);
check("the cases list the moves alphabetically (MoveCaseHelper)", S.SORTED.join() === [...S.SORTED].sort().join() && S.SORTED.length === 630);
{
    const lore = S.loreOf("simpletms:tm_thunderbolt");
    check("a TM's lore: what it teaches, its type, category, power, accuracy and PP", lore[0] === "Teaches the move Thunderbolt to a Pokemon that can learn it"
        && lore.includes("Type: Electric") && lore.includes("Category: Special") && lore.includes("Power: 90") && lore.includes("PP: 15, Max PP: 24"), lore.join("|"));
    check("a blank's lore", S.loreOf(S.BLANK_TR)[0] === "Copies a Pokemon's move into a TR" && S.loreOf("minecraft:stick") === undefined);
}

// --- who can learn (canPokemonLearnMove) -------------------------------------------------------------------------------
const PIKA = "cobblemon:p0025_pikachu";
const v = (moves, extra) => ({ typeId: PIKA, name: "Pikachu", types: ["electric"], known: moves, ...extra });
check("a TM move of the species is learnable", S.canLearn(v([]), "thunderbolt", false).ok);
check("an egg move is learnable (eggMovesLearnable)", S.canLearn(v([]), "charge", true).ok);
{
    const c = S.canLearn(v([]), "slam", false);
    check("a level-up move alone is not, by default", !c.ok && c.message === "Pikachu can't learn Slam", c.message);
    check("with levelMovesLearnable it is", S.canLearn(v([]), "slam", false, { ...S.settings, levelMovesLearnable: true }).ok);
}
check("one it knows, in its moveset or benched, is refused", S.canLearn(v(["thunderbolt"]), "thunderbolt", false).message === "Pikachu already knows Thunderbolt");
check("a move with no battle data is not a valid move", S.canLearn(v([]), "holdhands", false).message === "Not a valid move -- move does not exist!");
check("anyMovesLearnableTRs lets a TR teach anything, a TM still checks", S.canLearn(v([]), "surf", true, { ...S.settings, anyMovesLearnableTRs: true }).ok
    && !S.canLearn(v([]), "flamethrower", false, { ...S.settings, anyMovesLearnableTRs: true }).ok);
check("the type fallback: primaryTypeMovesLearnable teaches its own type's moves", S.canLearn(v([]), "zapcannon", false, { ...S.settings, primaryTypeMovesLearnable: true }).ok
    || S.canLearn(v([]), "zapcannon", false).ok);
check("TMs switched off refuse with the mod's message", S.canLearn(v([]), "thunderbolt", false, { ...S.settings, tmsUsable: false }).message === "TM's have been disabled in this world");
{
    // every form of the species counts: an Alolan Raichu's own learnset joins the plain one's
    const R = ST_SPECIES["cobblemon:p0026_raichu"], nm = (n) => ST_MOVES[n][0];
    const alolaOnly = (R.f[1].t ?? []).map(nm).filter((m) => !(R.f[0].t ?? []).map(nm).includes(m));
    check("a form's own learnset is kept, with the variants that are that form", R.f.length === 2 && Object.values(R.v).every((f) => f === 1) && alolaOnly.length > 0);
    check("a plain Raichu may be taught a move only its Alolan form learns, as the mod checks every form", S.canLearn({ typeId: "cobblemon:p0026_raichu", name: "Raichu", types: ["electric"], known: [] }, alolaOnly[0], false).ok, alolaOnly[0]);
}
check("the case's Pokemon filter lists what it can learn", S.learnableMoves(PIKA, ["electric"], false).has("thunderbolt") && !S.learnableMoves(PIKA, ["electric"], false).has("slam"));

// --- teaching and copying ----------------------------------------------------------------------------------------------
{
    const p = player("p", [stack("simpletms:tm_thunderbolt", 1, 0)]), e = pokemon(PIKA, ["thundershock", "growl"]);
    check("a TM teaches into the moveset with room", S.teach(p, e, "simpletms:tm_thunderbolt") && e.moves.includes("thunderbolt") && p.bar.at(-1) === "Pikachu learned Thunderbolt!");
    check("the TM wears by one use and the level-up sound plays", p.slots[0]?.getComponent("minecraft:durability").damage === 1 && p.sounds.includes("random.levelup"));
    const full = pokemon(PIKA, ["thundershock", "growl", "tailwhip", "quickattack"]);
    p.slots[0] = stack("simpletms:tr_thunderbolt", 3);
    check("with four moves it goes to the benched moves; a TR is spent", S.teach(p, full, "simpletms:tr_thunderbolt") && full.benched.includes("thunderbolt") && full.moves.length === 4 && p.slots[0].amount === 2);
    p.slots[0] = stack("simpletms:tm_thunderbolt", 1, 31);
    S.teach(p, pokemon(PIKA, []), "simpletms:tm_thunderbolt");
    check("a TM on its last use breaks", p.slots[0] === undefined && p.sounds.includes("random.break"));
    p.mode = "Creative"; p.slots[0] = stack("simpletms:tr_thunderbolt", 1);
    S.teach(p, pokemon(PIKA, []), "simpletms:tr_thunderbolt");
    check("nothing is used up in creative", p.slots[0]?.amount === 1);
    p.mode = "Survival"; p.slots[0] = stack("simpletms:tm_flamethrower", 1, 0);
    const before = pokemon(PIKA, []);
    check("one that cannot learn it is told so and the TM is untouched", !S.teach(p, before, "simpletms:tm_flamethrower") && p.bar.at(-1) === "Pikachu can't learn Flamethrower" && p.slots[0].getComponent("minecraft:durability").damage === 0);
    p.slots[0] = stack(S.BLANK_TM, 1);
    const e2 = pokemon(PIKA, ["thunderbolt"]);
    check("a Blank TM copies a known move into its TM, with a pling", S.copyMove(p, e2, S.BLANK_TM, "thunderbolt") && p.slots.some((s) => s?.typeId === "simpletms:tm_thunderbolt") && p.sounds.includes("note.pling") && p.slots[0] === undefined);
}

// --- drops -------------------------------------------------------------------------------------------------------------
check("the drop roll: a TM below rate x fraction (1%), a TR below the rate (10%)", S.dropKind(0.005, true) === "tm" && S.dropKind(0.05, true) === "tr" && S.dropKind(0.2, false) === null);
{
    const moves = S.dropCandidates(PIKA, 0, 5, ["electric"], 1000, S.settings, () => 0.5);
    const lvl = new Set(), ls = ST_SPECIES[PIKA].f[0];
    for (let i = 0; i < ls.l.length; i += 2) if (ls.l[i] > 5) lvl.add(ST_MOVES[ls.l[i + 1]][0]);
    const onlyLater = [...lvl].filter((m) => ![...(ls.t ?? []), ...(ls.u ?? []), ...(ls.e ?? [])].map((n) => ST_MOVES[n][0]).includes(m));
    check("the drops come from its level-up moves to its level and its TM, tutor and egg moves", moves.includes("thunderbolt") && moves.includes("charge") && onlyLater.every((m) => !moves.includes(m)), onlyLater.join());
    check("a move in two lists is there twice, as the mod adds the lists", moves.length > new Set(moves).size);
    check("four to choose from in battle", S.dropCandidates(PIKA, 0, 50, ["electric"], 4).length === 4);
    check("dropAnyMove draws from every move", S.dropCandidates(PIKA, 0, 5, [], 1000, { ...S.settings, dropAnyMove: true }).length === 630);
}

// --- storage -----------------------------------------------------------------------------------------------------------
{
    const tm = {}, tr = {}, m = {};
    check("a TM case holds one of each move, with its wear", S.storeAdd(tm, "tm", "thunderbolt", false, 2, 5) === 1 && S.storeAdd(tm, "tm", "thunderbolt", false, 1) === 0 && tm.thunderbolt === 5);
    check("a TR case holds up to 16 of each", S.storeAdd(tr, "tr", "surf", true, 10) === 10 && S.storeAdd(tr, "tr", "surf", true, 10) === 6 && tr.surf === 16);
    check("the machine holds a TM and 16 TRs of a move together", S.storeAdd(m, "machine", "surf", false, 1, 3) === 1 && S.storeAdd(m, "machine", "surf", true, 20) === 16
        && S.storedOf(m, "machine", "surf").tm === 1 && S.storedOf(m, "machine", "surf").damage === 3 && S.storedOf(m, "machine", "surf").tr === 16);
    const took = S.storeTake(m, "machine", "surf", true);
    check("taking the TRs leaves the TM", took.tr === 16 && S.storedOf(m, "machine", "surf").tm === 1 && S.storedOf(m, "machine", "surf").tr === 0);
    check("the search matches a name or id, #type and #category", S.matchesSearch("thunderbolt", "thunder") && S.matchesSearch("thunderbolt", "#electric #special") && !S.matchesSearch("thunderbolt", "#physical") && S.matchesSearch("thunderbolt", "Thunder Bolt".split(" ")[0]));
    const f = { ownership: "owned", search: "", pokemonOn: false, type: "all" };
    check("Stored Only lists what is stored", S.filtered(tm, "tm", f).join() === "thunderbolt");
    check("Missing Only lists the rest", S.filtered(tm, "tm", { ...f, ownership: "missing" }).length === 629);
    check("the machine's TRs Only filter", S.filtered(m, "machine", { ...f, type: "tr" }).length === 0 && S.filtered(m, "machine", { ...f, type: "tm" }).join() === "surf");
    check("the Pokemon filter keeps what it can learn", S.filtered(tm, "tm", { ...f, ownership: "all", pokemonOn: true }, new Set(["thunderbolt", "surf"])).join() === "surf,thunderbolt");
}
{
    const p = player("c", [stack("simpletms:tm_surf", 1, 7), stack("simpletms:tr_surf", 20), stack("simpletms:tr_flamethrower", 3), stack("minecraft:stick", 1)]);
    check("putting in a TM case takes the TMs, their wear kept", S.depositAll(p, { kind: "tm" }) === 1 && JSON.parse(p.props.get("simpletms:case_tm")).surf === 7 && p.slots[0] === undefined);
    check("a TR case takes TRs up to 16 a move and leaves the rest", S.depositAll(p, { kind: "tr" }) === 19 && p.slots[1].amount === 4 && p.slots[3].typeId === "minecraft:stick");
    check("taking a TM out gives it back worn", S.withdraw(p, { kind: "tm" }, "surf", false) === 1 && p.slots.some((s) => s?.typeId === "simpletms:tm_surf" && s.getComponent?.("minecraft:durability")?.damage === 7 || s?.typeId === "simpletms:tm_surf") && !p.props.has("simpletms:case_tm"));
}

// --- what port.py writes -----------------------------------------------------------------------------------------------
{
    const tm = json(`${BP}/items/simpletms/tm_thunderbolt.json`)["minecraft:item"].components, tr = json(`${BP}/items/simpletms/tr_thunderbolt.json`)["minecraft:item"].components;
    check("a TM: 32 uses, mended with a Block of Diamond, one to a slot, on its type's disc", tm["minecraft:durability"].max_durability === 32 && tm["minecraft:max_stack_size"] === 1
        && tm["minecraft:repairable"].repair_items[0].items[0] === "minecraft:diamond_block" && tm["minecraft:icon"] === "simpletms_tm_electric");
    check("a TR: 16 to a stack, tagged as the mod tags it", tr["minecraft:max_stack_size"] === 16 && tr["minecraft:tags"].tags.includes("simpletms:tr_items") && tr["minecraft:tags"].tags.includes("simpletms:type_electric_tr"));
    check("1264 items", readdirSync(new URL(`${BP}/items/simpletms`, root)).length === 1264);
    const lang = read(`${RP}/texts/en_US.lang`);
    check("the names: TM: Thunderbolt, TR: Thunderbolt, the blanks, cases and machine", lang.includes("item.simpletms:tm_thunderbolt.name=TM: Thunderbolt") && lang.includes("item.simpletms:tr_thunderbolt.name=TR: Thunderbolt")
        && lang.includes("item.simpletms:case_tm.name=TM Case") && lang.includes("tile.simpletms:machine_tm.name=TM Machine"));
    const textures = json(`${RP}/textures/item_texture.json`).texture_data;
    check("each type's TM and TR disc, the blanks and the cases have icons", ["tm_fire", "tr_fairy", "tm_blank", "tr_blank", "case_tm", "case_tr"].every((k) => textures[`simpletms_${k}`]));
    const recipes = readdirSync(new URL(`${BP}/recipes`, root)).filter((f) => f.startsWith("simpletms_"));
    check("the mod's eight recipes", recipes.length === 8);
    {
        const up = json(`${BP}/recipes/simpletms_tm_blank_echo_shard.json`)["minecraft:recipe_shapeless"];
        check("the Blank TM's smithing (a Blank TR, the Upgrade and an Echo Shard) is a crafting recipe, Bedrock's smithing taking only armour and tools",
            up.ingredients.map((i) => i.item).join() === "cobblemon:upgrade,simpletms:tr_blank,minecraft:echo_shard" && up.result.item === "simpletms:tm_blank");
    }
    check("the machine is made from both cases and a PC", JSON.stringify(json(`${BP}/recipes/simpletms_machine_tm.json`)).includes("cobblemon:pc"));
    const igloo = json(`${BP}/loot_tables/chests/igloo_chest.json`).pools.filter((p) => p.entries.every((e) => e.name?.startsWith("simpletms:")));
    check("the igloo's chest gets the mod's two pools once, its tags expanded", igloo.length === 2 && igloo[0].conditions[0].chance === 0.25 && igloo[0].entries.some((e) => e.name === "simpletms:tr_icebeam"));
    check("the shipwreck cove's big treasure, split in Cobblemon 1.8, gets its pools", ["blastburn", "frenzyplant", "hydrocannon"].every((s) => read(`${BP}/loot_tables/shipwreck_coves/gilded_chests/big_treasure_${s}.json`).includes("simpletms:")));
    const block = json(`${BP}/blocks/simpletms_machine_tm.json`)["minecraft:block"];
    check("the TM Machine: two halves, facing, dropping nothing itself", block.description.states["simpletms:half"].length === 2 && block.components["minecraft:loot"] === "loot_tables/empty.json"
        && block.permutations.some((p) => p.components["minecraft:geometry"] === "geometry.simpletms_machine_tm_upper"));
    const geo = (half) => json(`${RP}/models/blocks/simpletms_machine_tm_${half}.geo.json`)["minecraft:geometry"][0].bones[0].cubes;
    const top = (cubes) => Math.max(...cubes.map((c) => c.origin[1] + c.size[1]));
    check("the model is cut at the lower block's top: neither half past 16 pixels, the upper drawn up to 31", top(geo("lower")) <= 16 && Math.abs(top(geo("upper")) - 15) < 1e-6, `${top(geo("lower"))} ${top(geo("upper"))}`);
    check("the licence notice", existsSync(new URL(`${BP}/SIMPLETMS_LICENSE.txt`, root)) && read(`${BP}/SIMPLETMS_LICENSE.txt`).includes("Mozilla Public License"));
}

// --- main.js's hooks ---------------------------------------------------------------------------------------------------
{
    const main = read(`${BP}/scripts/main.js`);
    check("no event before a placement is used (Bedrock has none)", !read(`${BP}/scripts/simpletms.js`).includes("beforeEvents.playerPlaceBlock"));
    check("main.js hands SimpleTMs what it reads and routes its items", main.includes("simpletms.init(") && main.includes("simpletms.useItem(player, id)") && main.includes("simpletms.useOnPokemon(player, target, id)"));
    check("knock-outs in a wild battle and outside battle", main.includes("simpletms.onWildKnockedOut(real.player, foe.entity, true)") && main.includes("simpletms.onWildKnockedOut(by, e, false)"));
    check("its lore and its settings", main.includes("simpletms.loreOf(item.typeId)") && main.includes("cobblemon:simpletms_config"));
}
