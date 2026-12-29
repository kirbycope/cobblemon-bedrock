// Terastallization. Mega Showdown's part, in its own pack (its scripts/tera.js): who may Terastallize (a Tera Orb with
// charge, or an Omni Ring, once a side a battle, not with a Z-Crystal or a Mega Evolution to come), offered through
// battle.gimmicks and done through battle.before_moves, the orb's charge, the shards, the drops and what port.py built.
// Cobblemon's part (scripts/gimmicks.js and main.js): the Tera Type itself (rolled once, kept), what it does (the one
// type, STAB by battle-actions.ts' modifySTAB, the 60 power floor, Tera Blast, Stellar) and what it stops (type changes)
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { M, mon, battle as plainBattle, move, check, flush, mod, addonMod, startAddon, damage } from "../harness.mjs";
import { world } from "@minecraft/server";

const api = await startAddon("mega_showdown");
const T = await addonMod("mega_showdown", "tera.js"), TD = await addonMod("mega_showdown", "tera_data.js"), Z = await addonMod("mega_showdown", "zmoves.js");
const G = await mod("gimmicks.js"), H = await mod("api_host.js");
const packs = (kind) => ["mega_showdown", "cobblemon"].map((p) => new URL(`../../../development_${kind}_packs/${p}/`, import.meta.url));
const BP = packs("behavior"), RP = packs("resource");
const where = (bases, path) => bases.map((b) => new URL(path, b)).find((u) => existsSync(u)) ?? new URL(path, bases[0]);
const json = (bases, path) => JSON.parse(readFileSync(where(bases, path), "utf-8"));
const built = (bases, path) => existsSync(where(bases, path));
function teraController(kind) {
    const id = "controller.render.cobblemon_tera_" + kind;
    const path = "render_controllers/tera.render_controllers.json";
    if (!process.env.COBBLEMON_EX) return json(RP, path).render_controllers[id];
    // Packaged EX groups controllers by version. Look up the ID in the
    // composed pack even when the loose add-on is available locally.
    if (built([RP[1]], path)) {
        const controller = json([RP[1]], path).render_controllers[id];
        if (controller) return controller;
    }
    const dir = new URL("render_controllers/", RP[1]);
    for (const file of readdirSync(dir, { recursive: true })) {
        if (!file.endsWith(".json")) continue;
        const source = readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8");
        if (!source.includes(id)) continue;
        const controller = JSON.parse(source).render_controllers?.[id];
        if (controller) return controller;
    }
}
const TERA_TYPE = "cobblemon:tera_type";   // Pokemon.teraType, the core's own
const ORB = "mega_showdown:tera_orb", RING = "mega_showdown:omni_ring";

// a player carrying these items, the one the add-on finds by id; an orb is { id, damage }
function trainer(items) {
    const stacks = items.map((it) => {
        if (!it) return undefined;
        const id = typeof it === "string" ? it : it.id, dur = { damage: it.damage ?? 0, maxDurability: 100 };
        return { typeId: id, amount: it.amount ?? 1, getComponent: (c) => (c === "minecraft:durability" && id === ORB ? dur : undefined) };
    });
    const container = { size: 36, getItem: (i) => stacks[i], setItem: (i, v) => { stacks[i] = v; }, addItem: () => undefined };
    const p = { id: `player-${Math.random()}`, name: "Tester", isValid: true, selectedSlotIndex: 0, sendMessage() { }, playSound() { }, getGameMode: () => "Survival",
                getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined), stacks };
    world.getPlayers = () => [p]; world.getAllPlayers = () => [p];
    return p;
}
let ids = 0;
const battle = (f, foe, extra = {}) => plainBattle(f, foe, { apiId: `tera@${++ids}`, ...extra });
const offered = async (b, f) => { b.turn++; return !!(await M.apiGimmicks(b, f)).terastal; };
const terastallize = async (b, f) => { await M.apiBeforeMoves(b, [{ f, gimmick: "terastal", move: f.moves[0] }]); flush(); };
// a Pokemon Terastallized for a test of what it does, straight through the core's own state
const teraAs = (species, type, ability) => { const f = mon(species, { level: 50 }); if (ability) f.ability = ability; G.applyTera(f, type); return f; };

// the data port.py made
check("nineteen Tera Types, Stellar last, and a shard for each", TD.TERA_TYPES.length === 19 && TD.TERA_TYPES[18] === "stellar" && Object.keys(TD.TERA_SHARDS).length === 19);
check("the Tera Orb, the Omni Ring and sixteen pouches", TD.TERA_ORB === ORB && TD.OMNI_RINGS.includes(RING) && TD.TERA_POUCHES.length === 16, TD.TERA_POUCHES.length);
check("each type's colour from its shader's TeraTint: Fire 1.0, 0.30, 0.20", TD.TERA_TINT.fire === 0xff4c33, TD.TERA_TINT.fire?.toString(16));
check("Mega Showdown's settings: 50 shards, 10% and 1% drops", TD.SHARDS_REQUIRED === 50 && TD.SHARD_DROP_RATE === 10 && TD.STELLAR_DROP_RATE === 1);
check("Cobblemon's battle line", TD.TERA_TEXT.terastallize === "%1$s has Terastallized into the %2$s-type!", TD.TERA_TEXT.terastallize);

// the Tera Type, Cobblemon's own
{
    let n = 0; const seq = (...v) => () => v[n++ % v.length];
    check("PokemonProperties.roll: nineteen times in twenty one of its own types", ["fire", "flying"].includes(M.rollTeraType(["fire", "flying"], seq(0.5, 0.9))));
    n = 0;
    const off = M.rollTeraType(["fire", "flying"], seq(0.01, 0.4));
    check("and one time in twenty another type, never Stellar", !["fire", "flying", "stellar"].includes(off) && TD.TERA_TYPES.includes(off), off);
    const f = mon("Charizard", { level: 50 }), kept = f.entity.getDynamicProperty(TERA_TYPE);
    check("a Pokemon's Tera Type is set the first time it is seen, and kept", TD.TERA_TYPES.includes(kept) && M.teraTypeOf(f.entity) === kept, kept);
    check("the Summary's field names the type's icon", M.teraCode("fire") === "x01" && M.teraCode("stellar") === "x18" && M.teraCode(undefined) === "x--");
}

// who may Terastallize
{
    const f = mon("Charizard", { level: 50, moves: ["flamethrower"] }), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer([]) });
    check("no Tera Orb, no Terastallization", !(await offered(b, f)));
    b.player = trainer([null, "minecraft:stick", { id: ORB, damage: 90 }]);
    check("a Tera Orb anywhere in the inventory with charge left: Charizard is offered it", await offered(b, f));
    b.player = trainer([{ id: ORB, damage: 100 }]);
    check("a spent orb (damage 100) is not", !(await offered(b, f)));
    b.player = trainer([RING]);
    check("an Omni Ring is, and counts as a Z-Ring too", (await offered(b, f)) && Z.hasZRing(b.player));
    f.held = "mega_showdown:firium_z";
    check("not while it holds a Z-Crystal", !(await offered(b, f)));
    f.held = null; f.dmax = { turns: 0 };
    check("not while Dynamaxed", !(await offered(b, f)));
}

// Terastallizing
{
    const f = mon("Charizard", { level: 50, moves: ["flamethrower", "airslash"] }), foe = mon("Snorlax", { level: 50 });
    f.entity.setDynamicProperty(TERA_TYPE, "water");
    const player = trainer([{ id: ORB, damage: 0 }]), b = battle(f, foe, { player });
    await terastallize(b, f);
    check("Terastallized: the Tera Type its one type, the line, the side's use spent", f.tera === "water" && f.info.types.join() === "water" && M.hookView(b, f).used.includes("terastal")
        && b.log.some((l) => l.includes("Charizard has Terastallized into the Water-type!")), `${f.info.types} ${b.log.join(" / ")}`);
    check("the Tera Orb spends 10 of its 100", player.stacks[0].getComponent("minecraft:durability").damage === 10);
    check("once a battle", !(await offered(b, f)));
    check("Rock Slide is no longer four times as strong at it", M.effectiveness("rock", f.info.types) === 1);
    H.apiEmit("party.healed", { player: player.id });
    for (let n = 0; n < 5; n++) await new Promise((r) => setImmediate(r));
    check("a full heal (party.healed) charges the orb again", player.stacks[0].getComponent("minecraft:durability").damage === 0);
}

// STAB (modifySTAB)
{
    const plain = mon("Charizard", { level: 50 });
    check("before: 1.5 for its own types, 1 for another", G.stabOf(plain, "fire") === 1.5 && G.stabOf(plain, "water") === 1);
    const fire = teraAs("Charizard", "fire");
    check("Terastallized into one of its own types: 2 for it, 1.5 still for its other type", G.stabOf(fire, "fire") === 2 && G.stabOf(fire, "flying") === 1.5);
    const water = teraAs("Charizard", "water");
    check("into a new type: 1.5 for it and for its old types alike", G.stabOf(water, "water") === 1.5 && G.stabOf(water, "fire") === 1.5 && G.stabOf(water, "grass") === 1);
    const adapt = teraAs("Charizard", "fire", "adaptability"), adaptNew = teraAs("Charizard", "water", "adaptability");
    check("Adaptability: 2.25 for a Tera Type of its own, 2 for a new one, 1.5 for an old type it no longer has",
        G.stabOf(adapt, "fire") === 2.25 && G.stabOf(adaptNew, "water") === 2 && G.stabOf(adaptNew, "fire") === 1.5, `${G.stabOf(adapt, "fire")} ${G.stabOf(adaptNew, "water")} ${G.stabOf(adaptNew, "fire")}`);
    const stellar = teraAs("Charizard", "stellar");
    check("Stellar keeps its own types", stellar.info.types.join() === "fire,flying");
    check("Stellar: a type of its own twice as strong the first time, then 1.5", G.stabOf(stellar, "fire", true) === 2 && G.stabOf(stellar, "fire", true) === 1.5);
    check("and another type 4915/4096 the first time, then 1", G.stabOf(stellar, "water", true) === 4915 / 4096 && G.stabOf(stellar, "water", true) === 1);
    const a = damage({ species: "Charizard", level: 100, moves: ["flamethrower"] }, { species: "Snorlax", level: 100 }, "flamethrower").dealt;
    const t = damage({ species: "Charizard", level: 100, moves: ["flamethrower"] }, { species: "Snorlax", level: 100 }, "flamethrower", (b, at) => G.applyTera(at, "fire")).dealt;
    check("in the damage itself: a Fire Tera Charizard's Flamethrower a third stronger", Math.abs(t / a - 4 / 3) < 0.03, `${a} -> ${t}`);
}

// the 60 power floor and Tera Blast
{
    const f = mon("Charizard", { level: 50 });
    check("not Terastallized: Ember stays 40", G.teraPower(f, move("ember"), 40) === 40);
    G.applyTera(f, "fire");
    check("Terastallized: Ember of its Tera Type is 60", G.teraPower(f, move("ember"), 40) === 60);
    check("but not a priority move, a multi-hit one, another type or one whose power is worked out",
        G.teraPower(f, { ...move("quickattack"), type: "fire" }, 40) === 40 && G.teraPower(f, { ...move("doublekick"), type: "fire" }, 30) === 30
        && G.teraPower(f, move("vinewhip"), 45) === 45 && G.teraPower(f, { ...move("gyroball"), type: "fire" }, 20) === 20);
    f.stats.atk = 200; f.stats.spa = 100;
    const blast = G.teraBlast(f, move("terablast"));
    check("Tera Blast takes the Tera Type, Physical where Attack is higher", blast.type === "fire" && blast.category === "Physical");
    f.stats.atk = 50;
    check("and Special where Sp. Atk is", G.teraBlast(f, move("terablast")).category === "Special");
    check("not Terastallized it stays Normal", G.teraBlast(mon("Snorlax"), move("terablast")).type === "normal");
    const s = teraAs("Snorlax", "stellar");
    const sb = G.teraBlast(s, move("terablast"));
    check("Stellar Tera Blast: 100 power, Stellar type", sb.power === 100 && sb.type === "stellar" && sb.stellarBlast);
    check("super effective at a Terastallized Pokemon only", G.teraEffectiveness(sb, f, 1) === 2 && G.teraEffectiveness(sb, mon("Pikachu"), 1) === 1);
    const foe = mon("Snorlax", { level: 50 }), b = battle(s, foe), hp = foe.hp;
    M.useMove(b, s, foe, { ...move("terablast"), left: 10 }); flush();
    check("and lowers its user's Attack and Sp. Atk", foe.hp < hp && s.stages.atk === -1 && s.stages.spa === -1, `${foe.hp}/${hp} ${s.stages.atk} ${s.stages.spa}`);
}

// nothing changes a Terastallized Pokemon's types
{
    const f = teraAs("Charizard", "dragon"), foe = mon("Blastoise", { level: 50, moves: ["soak"] }), b = battle(f, foe);
    M.useMove(b, foe, f, move("soak")); flush();
    check("Soak fails on it", f.info.types.join() === "dragon" && b.log.some((l) => /failed/i.test(l)), `${f.info.types} ${b.log.slice(-2).join(" / ")}`);
    const p = mon("Greninja", { level: 50, moves: ["icebeam"] }); p.ability = "protean";
    p.entity.setDynamicProperty(TERA_TYPE, "water");
    const b2 = battle(p, mon("Snorlax", { level: 50 }), { player: trainer([RING]) });
    await terastallize(b2, p);
    M.useMove(b2, p, b2.foe, move("icebeam")); flush();
    check("Protean does nothing", p.info.types.join() === "water", p.info.types.join());
    G.keepTera(p); p.info = { ...p.info, types: ["grass", "steel"] }; G.keepTera(p);
    check("a form change or Transform builds its types afresh, and it keeps the Tera Type", p.info.types.join() === "water");
    const back = mon("Greninja", { level: 50 }); back.entity = p.entity;
    M.restoreKept(b2, back);
    check("switched out and in again it is still Terastallized", back.tera === "water" && back.info.types.join() === "water");
}

// Tera Shards, used on a Pokemon: the core hands the click to the add-on (item.use), which edits the Tera Type
{
    const target = mon("Charizard", { level: 50 }).entity;
    target.setDynamicProperty(TERA_TYPE, "fire");
    const player = trainer([{ id: "mega_showdown:water_tera_shard", amount: 49 }]);
    target.setDynamicProperty("cobblemon:owner", player.id);
    world.getEntity = (id) => (id === target.id ? target : undefined);
    const use = () => H.apiRequest("mega_showdown", "item.use", { player: player.id, entity: target.id, item: "mega_showdown:water_tera_shard" });
    const r = await use();
    check("49 shards: Mega Showdown's message, nothing spent", JSON.stringify(r?.message ?? "").includes("message.mega_showdown.tera_requirements") && JSON.stringify(r.message).includes("50") && target.getDynamicProperty(TERA_TYPE) === "fire" && player.stacks[0].amount === 49, JSON.stringify(r));
    player.stacks[0].amount = 60;
    await use();
    check("50 change its Tera Type, and are spent", target.getDynamicProperty(TERA_TYPE) === "water" && player.stacks[0].amount === 10, `${target.getDynamicProperty(TERA_TYPE)} ${player.stacks[0]?.amount}`);
    await use();
    check("the type it has already does nothing", target.getDynamicProperty(TERA_TYPE) === "water" && player.stacks[0].amount === 10);
    world.getEntity = () => undefined;
}

// drops
{
    let n = 0; const seq = (...v) => () => v[n++ % v.length];
    check("one time in ten a shard of its primary type", T.teraShardDrops("fire", seq(0.05)) === "mega_showdown:fire_tera_shard");
    n = 0;
    check("else one time in a hundred a Stellar one", T.teraShardDrops("fire", seq(0.5, 0.005)) === "mega_showdown:stellar_tera_shard");
    n = 0;
    check("else nothing", T.teraShardDrops("fire", seq(0.5, 0.5)) === null);
}

// what port.py built
check("the Tera Orb has durability 100", json(BP, "items/mega_showdown/tera_orb.json")["minecraft:item"].components["minecraft:durability"]?.max_durability === 100);
check("a hat for each Tera Type, the crystals, their render controllers", TD.TERA_TYPES.every((t) => built(RP, `models/entity/tera_hat_${t}.geo.json`) && built(RP, `textures/entity/tera/${t}_tera_hat.png`))
    && built(RP, "models/entity/terastal_transformation.geo.json") && !!teraController("hat"));
check("each Tera Type's Summary icon", TD.TERA_TYPES.every((_, i) => built(RP, `textures/ui/cobblemon/summary/tera_x${String(i).padStart(2, "0")}.png`)));
check("the tera_init particles", TD.TERA_TYPES.every((t) => built(RP, `particles/tera_event_${t}.particle.json`)));
{
    const look = json(RP, "entity/gimmick_look.entity.json")["minecraft:client_entity"].description;
    check("the look entity draws the hat and the crystals", look.render_controllers.some((r) => r["controller.render.cobblemon_tera_hat"]) && look.geometry.tera_hat_fire && look.animations.tera_crystal);
    // TeraHatsLayer stands the hat on the head locator, Cobblemon's locator_head bone (Bulbasaur's crown), not the head's pivot
    const place = json(BP, "entities/0001_bulbasaur.behavior.json")["minecraft:entity"].description.properties;
    check("the hat stands on locator_head", [place["cobblemon:hat_x"]?.default, place["cobblemon:hat_y"]?.default, place["cobblemon:hat_z"]?.default].join() === "0,10.5,-6.75");
}
{
    // a hat's or the crystals' bone named body would make Bedrock build a clashing armor_offset.default_neck, and one named
    // head would turn with the Pokemon's own head animations
    const bones = [...TD.TERA_TYPES.map((t) => `models/entity/tera_hat_${t}.geo.json`), "models/entity/terastal_transformation.geo.json"]
        .flatMap((p) => json(RP, p)["minecraft:geometry"][0].bones);
    check("every hat and crystal bone is tera_ prefixed", bones.every((b) => b.name.startsWith("tera_")));
    check("the crystals are drawn translucent", teraController("crystal")?.materials[0]["*"] === "Material.translucent");
}
{
    const props = json(BP, "entities/0006_charizard.behavior.json")["minecraft:entity"].description.properties;
    check("and has the Tera properties", props["cobblemon:tera"]?.range?.[1] === 19 && props["cobblemon:tera_play"] && props["cobblemon:tera_rgb"]);
}
check("the Tera Orb, Omni Ring, pouch and shard recipes", ["tera_orb", "omni_ring", "tera_pouch_red", "fire_gem_to_fire_tera_shard"].every((r) => built(BP, `recipes/mega_showdown_${r}.json`)));
void api;
