// scripts/tmcraft.js (TMCraft): the move items and who may learn them, teaching, the party list, the recorders, the
// two professions' job sites, main.js's hooks and what port.py writes for it
import { D, check, mod } from "../harness.mjs";
import { world, system } from "@minecraft/server";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const T = await mod("tmcraft.js");
const { TC_MOVES, TC_SPECIES } = await mod("tmcraft_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const BP = "development_behavior_packs/cobblemon", RP = "development_resource_packs/cobblemon";

const PIKA = "cobblemon:p0025_pikachu";
function pokemon(typeId, moves, extra = {}) {
    return { typeId, isValid: true, moves: [...moves], benched: [], variant: 0, level: 50, owner: "p", accessible: [], ...extra };
}
const rules = { consumeMoveItemOnUse: true };
const deps = {
    MOVES: D.MOVES, party: (player) => player.party ?? [], movesOf: (e) => e.moves, benchedOf: (e) => e.benched,
    setMoves: (e, ids) => { e.moves = ids; }, setBenched: (e, ids) => { e.benched = ids; },
    speciesName: (e) => D.POKEMON[e.typeId]?.name ?? "Pokemon", variantOf: (e) => e.variant, nicknameOf: (e) => e.nickname ?? "",
    levelOf: (e) => e.level, accessibleMoves: (typeId, level, moves, benched) => new Set([...benched, ...(pokemonOf.get(typeId)?.accessible ?? [])]),
    ruleOn: (k) => rules[k], inBattle: (player) => !!player.battling, isMine: (e, player) => e.owner === player.id,
};
const pokemonOf = new Map();   // the accessible moves a test gives a species, read back by accessibleMoves
T.init(deps);
function stack(typeId, amount = 1) { return { typeId, amount }; }
function player(id = "p", items = []) {
    const slots = [...items], messages = [], sounds = [];
    while (slots.length < 36) slots.push(undefined);
    const container = {
        size: 36, getItem: (i) => slots[i], setItem: (i, v) => { slots[i] = v; },
        addItem(s) { const i = slots.findIndex((x) => !x); if (i < 0) return s; slots[i] = s; return undefined; },
    };
    return {
        id, isValid: true, slots, messages, sounds, selectedSlotIndex: 0, mode: "Survival", party: [],
        location: { x: 0, y: 64, z: 0 }, dimension: { id: "minecraft:overworld", spawnItem() { } },
        getGameMode() { return this.mode; }, getComponent: (k) => (/inventory/i.test(k) ? { container } : undefined),
        sendMessage: (m) => messages.push(typeof m === "string" ? m : JSON.stringify(m)), playSound: (s) => sounds.push(s),
    };
}

// --- the items ---------------------------------------------------------------------------------------------------------
check("929 moves, each with a type, a category and its TMCraft number", TC_MOVES.length === 929
    && TC_MOVES.every(([m, t, c, p, n]) => m && t && ["physical", "special", "status"].includes(c) && Number.isInteger(p) && Number.isInteger(n)));
check("the move with a quoted Showdown key has its data (10,000,000 Volt Thunderbolt)",
    JSON.stringify(TC_MOVES.find((m) => m[0] === "10000000voltthunderbolt")) === JSON.stringify(["10000000voltthunderbolt", "electric", "special", 195, 719]));
check("an item id names its family and move", JSON.stringify(T.moveItem("tmcraft:egg_absorb")) === JSON.stringify({ family: "egg", move: "absorb" })
    && T.moveItem("tmcraft:star_thunderbolt")?.family === "star" && T.moveItem("tmcraft:tm_notamove") === undefined
    && T.moveItem("tmcraft:tm_move_recorder") === undefined && T.moveItem("simpletms:tm_thunderbolt") === undefined);
check("the recorders name their family", T.recorderOf("tmcraft:tutor_move_recorder") === "tutor" && T.recorderOf("tmcraft:legacy_move_recorder") === undefined);
{
    const tb = T.loreOf("tmcraft:tm_thunderbolt"), sd = T.loreOf("tmcraft:tutor_swordsdance");
    check("the lore: the type in its colour, the category in its colour, a damaging move's power in yellow",
        JSON.stringify(tb) === JSON.stringify(["§gElectric", "§9Special", "§e90"]), tb.join("|"));
    check("a status move shows no power", JSON.stringify(sd) === JSON.stringify(["§hNormal", "§7Status"]), sd?.join("|"));
    check("the template's lines, and nothing for other items", T.loreOf("tmcraft:move_upgrade_smithing_template")[0] === "Move Upgrade" && T.loreOf("minecraft:stick") === undefined);
}

// --- who may learn (isPokemonAbleToLearnMove) ------------------------------------------------------------------------------
{
    const n = (m) => TC_MOVES.findIndex((x) => x[0] === m);
    const ls = { l: [n("thundershock")], t: [n("thunderbolt")], e: [n("fakeout")], u: [n("knockoff")], g: [n("curse")] };
    const allows = (f, m) => T.familyAllows(f, ls, n(m));
    check("a TM: level-up or TM moves", allows("tm", "thundershock") && allows("tm", "thunderbolt") && !allows("tm", "fakeout") && !allows("tm", "knockoff"));
    check("an Egg: level-up or egg moves", allows("egg", "thundershock") && allows("egg", "fakeout") && !allows("egg", "thunderbolt"));
    check("a Tutor: level-up or tutor moves", allows("tutor", "knockoff") && !allows("tutor", "curse"));
    check("a Legacy: legacy moves only", allows("legacy", "curse") && !allows("legacy", "thundershock"));
    check("a Star: any move", allows("star", "surf") && T.familyAllows("star", {}, n("surf")));
}
{
    const P = TC_SPECIES[PIKA], nm = (n) => TC_MOVES[n][0];
    check("Pikachu's learnset by category (level, TM, tutor, egg, legacy)", ["l", "t", "u", "e", "g"].every((k) => P.f[0][k]?.length > 0)
        && P.f[0].t.map(nm).includes("thunderbolt") && P.f[0].e.map(nm).includes("fakeout"));
    // every species the pack has, the add-ons' among them in EX (MissingMons, Myths and Legends)
    const species = Object.keys(D.POKEMON);
    check("a learnset entry for every species, and none other", species.length > 900 && Object.keys(TC_SPECIES).length === species.length && species.every((id) => TC_SPECIES[id]), `${Object.keys(TC_SPECIES).length} of ${species.length}`);
}

// --- status and the party list (useOnBlock) --------------------------------------------------------------------------------
{
    const p = player();
    pokemonOf.set(PIKA, { accessible: ["quickattack"] });
    const known = pokemon(PIKA, ["thunderbolt"]), able = pokemon(PIKA, ["tackle"]), squirtle = pokemon("cobblemon:p0007_squirtle", []);
    check("status: in the moveset or accessible is LEARNED", T.status(known, "tm", "thunderbolt") === "learned" && T.status(able, "egg", "quickattack") === "learned");
    check("status: able, unable, empty", T.status(able, "tm", "thunderbolt") === "able" && T.status(squirtle, "tm", "thunderbolt") === "unable" && T.status(undefined, "tm", "thunderbolt") === "empty");
    p.party = [known, able, squirtle];
    check("the party list: the item's name, then six slots", T.listParty(p, "tmcraft:tm_thunderbolt") && p.messages.length === 7
        && p.messages[0].includes("item.tmcraft:tm_thunderbolt.name"), p.messages.join(" / "));
    check("each slot as TMCraft words it", p.messages[1] === "[1] Pikachu, §eLEARNED" && p.messages[2] === "[2] Pikachu, §aABLE"
        && p.messages[3] === "[3] Squirtle, §cUNABLE" && p.messages[6] === "[6] §7EMPTY", p.messages.slice(1).join(" / "));
    check("not for other items", T.listParty(p, "minecraft:stick") === false);
    pokemonOf.delete(PIKA);
}

// --- teaching (useOnEntity) ------------------------------------------------------------------------------------------------
{
    const p = player("p", [stack("tmcraft:tm_thunderbolt", 2)]), e = pokemon(PIKA, ["tackle"]);
    check("a move the form learns goes into a moveset with room", T.teach(p, e, "tmcraft:tm_thunderbolt") && e.moves.join() === "tackle,thunderbolt");
    check("the item is used up and the success message shown", p.slots[0].amount === 1 && p.messages.at(-1) === "Pikachu successfully learned Thunderbolt" && p.sounds.at(-1) === "cobblemon.pc.click");
    check("taught again: already learned, and the shield's block sound", !T.teach(p, e, "tmcraft:tm_thunderbolt") && p.messages.at(-1) === "§cPikachu has already learned Thunderbolt"
        && p.sounds.at(-1) === "item.shield.block" && p.slots[0].amount === 1);
    const full = pokemon(PIKA, ["tackle", "growl", "tailwhip", "quickattack"]);
    p.slots[0] = stack("tmcraft:egg_fakeout", 1);
    check("a full moveset: the move goes among the moves to relearn, the last item is gone", T.teach(p, full, "tmcraft:egg_fakeout")
        && full.moves.length === 4 && full.benched.join() === "fakeout" && p.slots[0] === undefined);
    p.slots[0] = stack("tmcraft:tm_fakeout", 1);
    check("a TM of an egg-only move: cannot learn", !T.teach(p, pokemon(PIKA, []), "tmcraft:tm_fakeout") && p.messages.at(-1) === "§cPikachu cannot learn Fake Out" && p.slots[0].amount === 1);
    check("not another player's Pokemon", !T.teach(p, pokemon(PIKA, [], { owner: "q" }), "tmcraft:star_surf") && p.sounds.at(-1) === "item.shield.block");
    p.slots[0] = stack("tmcraft:star_surf", 1);
    p.mode = "Creative";
    check("in creative the item is kept", T.teach(p, pokemon(PIKA, []), "tmcraft:star_surf") && p.slots[0]?.amount === 1);
    p.mode = "Survival"; rules.consumeMoveItemOnUse = false;
    check("with consumeMoveItemOnUse off the item is kept", T.teach(p, pokemon(PIKA, []), "tmcraft:star_surf") && p.slots[0]?.amount === 1);
    rules.consumeMoveItemOnUse = true;
    const nick = pokemon(PIKA, [], { nickname: "Sparky" });
    T.teach(p, nick, "tmcraft:star_surf");
    check("the message names a nickname", p.messages.at(-1) === "Sparky successfully learned Surf");
    p.battling = true; p.slots[0] = stack("tmcraft:star_surf", 1);
    const inBattle = pokemon(PIKA, []);
    check("in battle the item is the mod's but teaches nothing", T.useOnPokemon(p, inBattle, "tmcraft:star_surf") === true && inBattle.moves.length === 0);
    p.battling = false;
    check("an item that is not TMCraft's is left to the game", T.useOnPokemon(p, inBattle, "minecraft:stick") === false);
}

// --- the recorders (applyToPokemon) -------------------------------------------------------------------------------------------
{
    const p = player("p", [stack("tmcraft:egg_move_recorder", 2)]);
    check("recording gives the move's item of the recorder's family and spends the recorder", T.record(p, "tmcraft:egg_move_recorder", "fakeout")
        && p.slots[0].amount === 1 && p.slots[1]?.typeId === "tmcraft:egg_fakeout" && p.messages.at(-1) === "Successfully recorded Fake Out");
    check("only while the recorder is held", !T.record(p, "tmcraft:tm_move_recorder", "fakeout"));
    p.mode = "Creative";
    check("in creative the recorder is kept", T.record(p, "tmcraft:egg_move_recorder", "tackle") && p.slots[0].amount === 1 && p.slots[2]?.typeId === "tmcraft:egg_tackle");
}

// --- the job sites (AcquirePoi) ---------------------------------------------------------------------------------------------
{
    const table = "tmcraft:move_tutor_table", at = { x: 10, y: 64, z: 10 };
    const blocks = new Map([["10|64|10", table]]), triggered = [];
    const villager = (id, x, variant = 0, extra = {}) => {
        const props = {};
        return { id, isValid: true, location: { x, y: 64, z: 10 }, props, variant, ...extra,
            getComponent(k) { if (k === "minecraft:is_baby") return this.baby ? {} : undefined; if (k === "minecraft:variant") return { value: this.variant }; },
            getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { if (v === undefined) delete props[k]; else props[k] = v; },
            triggerEvent(ev) { triggered.push([this.id, ev]); if (ev === "tmcraft:become_movetutor") this.variant = 15; } };
    };
    let villagers = [];
    const dim = { id: "minecraft:overworld", getBlock: (b) => { return { typeId: blocks.get(`${b.x}|${b.y}|${b.z}`) ?? "minecraft:air" }; },
        getEntities: () => villagers.filter((v) => v.isValid), spawnParticle() { } };
    world.getDimension = () => dim;
    world.getEntity = (id) => villagers.find((v) => v.id === id && v.isValid);
    check("a table's profession", T.professionOf(table) === "movetutor" && T.professionOf("tmcraft:pokemon_breeder_table") === "pokemonbreeder" && T.professionOf("minecraft:lectern") === undefined);
    T.onPlaced({ typeId: table, dimension: dim, location: at });
    const far = villager("far", 40), near = villager("near", 14), nitwit = villager("nitwit", 11, 14), baby = villager("baby", 10, 0, { baby: true });
    villagers = [far, near, nitwit, baby];
    T.tickSites();
    check("the nearest unemployed adult takes the profession (not a nitwit, not a baby)", JSON.stringify(triggered) === JSON.stringify([["near", "tmcraft:become_movetutor"]])
        && near.props["tmcraft:job_site"] === "minecraft:overworld|10|64|10");
    T.tickSites();
    check("a held table is not given again", triggered.length === 1);
    T.onVillagerDied("near"); near.isValid = false;
    T.tickSites();
    check("its holder dead, the table goes to the next", triggered.at(-1)?.[0] === "far");
    far.isValid = false;
    T.tickSites();
    check("a holder out of sight keeps it a while", triggered.length === 2);
    system.currentTick = 7000;
    const late = villager("late", 12); villagers.push(late);
    T.tickSites();
    check("gone five minutes, the table is free again", triggered.at(-1)?.[0] === "late");
    late.variant = 3;   // took another job site
    const spare = villager("spare", 13); villagers.push(spare);
    T.tickSites();
    check("a holder that changed profession frees it", triggered.at(-1)?.[0] === "spare" && late.props["tmcraft:job_site"] === undefined);
    blocks.delete("10|64|10");
    T.tickSites();
    check("a table no longer there is forgotten", !JSON.parse(world.getDynamicProperty("tmcraft:job_sites"))["minecraft:overworld|10|64|10"]);
    system.currentTick = 0;
}

// --- what port.py writes ---------------------------------------------------------------------------------------------------
{
    const items = readdirSync(new URL(`${BP}/items/tmcraft/`, root));
    check("an item for each family and move, plus blanks, template and recorders", items.length === 4674 && items.includes("legacy_thunderbolt.json") && items.includes("star_move_recorder.json"), items.length);
    const lang = read(`${RP}/texts/en_US.lang`);
    check("the names carry the move number", lang.includes("item.tmcraft:tm_thunderbolt.name=TM-85: Thunderbolt") && lang.includes("entity.villager.tmcraft.movetutor=Move Tutor"));
    const v = json(`${BP}/entities/villager_v2.json`)["minecraft:entity"];
    check("the professions are variants 15 and 16 with their trade tables", v.component_groups["tmcraft:movetutor"]["minecraft:variant"].value === 15
        && v.component_groups["tmcraft:pokemonbreeder"]["minecraft:variant"].value === 16
        && v.component_groups["tmcraft:movetutor"]["minecraft:economy_trade_table"].table === "trading/economy_trades/tmcraft_movetutor_trades.json");
    const become = v.events["tmcraft:become_movetutor"];
    check("becoming one leaves unskilled and keeps its own group", become.add.component_groups.includes("tmcraft:movetutor") && become.remove.component_groups.includes("unskilled")
        && !become.remove.component_groups.includes("tmcraft:movetutor"));
    check("every vanilla profession drops ours", Object.entries(v.events).filter(([k]) => /^minecraft:become_(?!unskilled|nitwit)/.test(k) && v.events[k].add)
        .every(([, ev]) => ev.remove?.component_groups?.includes("tmcraft:movetutor") && ev.remove.component_groups.includes("tmcraft:pokemonbreeder")));
    for (const p of ["movetutor", "pokemonbreeder"]) {
        const tiers = json(`${BP}/trading/economy_trades/tmcraft_${p}_trades.json`).tiers;
        check(`the ${p}'s five tiers`, tiers.map((t) => t.total_exp_required).join() === "0,10,70,150,250"
            && tiers.every((t) => t.groups.some((g) => g.trades.some((x) => x.gives[0].item.startsWith(`tmcraft:${p === "movetutor" ? "tutor" : "egg"}_`)))));
    }
    const ce = json(`${RP}/entity/villager_v2.entity.json`)["minecraft:client_entity"].description;
    check("the client entity knows 17 professions and their textures", JSON.stringify(ce).includes("num_professions = 17") || JSON.stringify(ce.scripts).includes("17"));
    check("the profession textures", ["movetutor", "pokemonbreeder"].every((p) => existsSync(new URL(`${RP}/textures/entity/villager2/professions/tmcraft/${p}.png`, root))));
    check("the tables are blocks that drop themselves", ["move_tutor_table", "pokemon_breeder_table"].every((t) => existsSync(new URL(`${BP}/blocks/tmcraft_${t}.json`, root))));
    check("the TM recipes make Cobblemon's own TMs into TMCraft's", existsSync(new URL(`${BP}/recipes/tmcraft_cobblemon_to_cobblemon_tm_thunderbolt.json`, root))
        || readdirSync(new URL(`${BP}/recipes/`, root)).some((f) => f.startsWith("tmcraft_") && read(`${BP}/recipes/${f}`).includes("cobblemon:tm_thunderbolt")));
    check("the licence notice", read(`${BP}/TMCRAFT_LICENSE.txt`).includes("GNU GENERAL PUBLIC LICENSE") && read(`${BP}/TMCRAFT_LICENSE.txt`).includes("NonCommercial-ShareAlike"));
}

// --- main.js's hooks ---------------------------------------------------------------------------------------------------------
{
    const main = read(`${BP}/scripts/main.js`);
    check("main.js hands TMCraft what it reads and routes its items", main.includes("tmcraft.init(") && main.includes("tmcraft.useOnPokemon(") && main.includes("tmcraft.listParty(")
        && main.includes("tmcraft.tickSites"));
    check("the rule is registered", read(`${BP}/scripts/rules.js`).includes("consumeMoveItemOnUse"));
}
