// scripts/tera.js, Mega Showdown's Terastallization: who may Terastallize (a Tera Orb with charge, or an Omni Ring, once
// a side a battle, not with a Z-Crystal or a Mega Evolution to come), what it does (the Tera Type as its one type, STAB
// by battle-actions.ts' modifySTAB, the 60 power floor, Tera Blast, Stellar), what it stops (type changes), the Tera
// Type itself (rolled once, kept, changed by fifty shards), the drops, the pouch, and what port.py built for it
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle, move, check, flush, mod, damage } from "../harness.mjs";

const T = await mod("tera.js"), TD = await mod("tera_data.js"), Z = await mod("zmoves.js");
const BP = new URL("../../../development_behavior_packs/cobblemon/", import.meta.url), RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
const TERA_TYPE = "cobblemon:tera_type";   // Pokemon.teraType, the core's own
const json = (base, path) => JSON.parse(readFileSync(new URL(path, base), "utf-8"));
const ORB = "mega_showdown:tera_orb", RING = "mega_showdown:omni_ring";

// a player carrying these items; an orb is { id, damage }
function trainer(items) {
    const stacks = items.map((it) => {
        if (!it) return undefined;
        const id = typeof it === "string" ? it : it.id, dur = { damage: it.damage ?? 0, maxDurability: 100 };
        return { typeId: id, amount: it.amount ?? 1, getComponent: (c) => (c === "minecraft:durability" && id === ORB ? dur : undefined) };
    });
    const container = { size: 36, getItem: (i) => stacks[i], setItem: (i, v) => { stacks[i] = v; }, addItem: () => undefined };
    return { id: "player", name: "Tester", isValid: true, selectedSlotIndex: 0, sendMessage() { }, playSound() { }, getGameMode: () => "Survival",
             getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined), stacks };
}

// the data port.py made
check("nineteen Tera Types, Stellar last, and a shard for each", TD.TERA_TYPES.length === 19 && TD.TERA_TYPES[18] === "stellar" && Object.keys(TD.TERA_SHARDS).length === 19);
check("the Tera Orb, the Omni Ring and sixteen pouches", TD.TERA_ORB === ORB && TD.OMNI_RINGS.includes(RING) && TD.TERA_POUCHES.length === 16, TD.TERA_POUCHES.length);
check("each type's colour from its shader's TeraTint: Fire 1.0, 0.30, 0.20", TD.TERA_TINT.fire === 0xff4c33, TD.TERA_TINT.fire?.toString(16));
check("Mega Showdown's settings: 50 shards, 10% and 1% drops; Cobblemon's one in twenty", TD.SHARDS_REQUIRED === 50 && TD.SHARD_DROP_RATE === 10 && TD.STELLAR_DROP_RATE === 1 && TD.TERA_TYPE_RATE === 20);
check("Cobblemon's battle line", TD.TERA_TEXT.terastallize === "%1$s has Terastallized into the %2$s-type!", TD.TERA_TEXT.terastallize);

// the Tera Type
{
    let n = 0; const seq = (...v) => () => v[n++ % v.length];
    check("PokemonProperties.roll: nineteen times in twenty one of its own types", ["fire", "flying"].includes(M.rollTeraType(["fire", "flying"], seq(0.5, 0.9))));
    n = 0;
    const off = M.rollTeraType(["fire", "flying"], seq(0.01, 0.4));
    check("and one time in twenty another type, never Stellar", !["fire", "flying", "stellar"].includes(off) && TD.TERA_TYPES.includes(off), off);
    const f = mon("Charizard", { level: 50 }), kept = f.entity.getDynamicProperty(TERA_TYPE);
    check("a Pokemon's Tera Type is set the first time it is seen, and kept", TD.TERA_TYPES.includes(kept) && M.teraTypeOf(f.entity) === kept, kept);
    check("the Summary's field names the type's icon", T.teraCode("fire") === "x01" && T.teraCode("stellar") === "x18" && T.teraCode(undefined) === "x--");
}

// who may Terastallize
{
    const f = mon("Charizard", { level: 50, moves: ["flamethrower"] }), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer([]) });
    check("no Tera Orb, no Terastallization", !T.canTera(b, f));
    b.player = trainer([null, "minecraft:stick", { id: ORB, damage: 90 }]);
    check("a Tera Orb anywhere in the inventory with charge left: Charizard may", T.canTera(b, f));
    b.player = trainer([{ id: ORB, damage: 100 }]);
    check("a spent orb (damage 100) may not", !T.canTera(b, f));
    b.player = trainer([RING]);
    check("an Omni Ring may, and counts as a Z-Ring too", T.canTera(b, f) && Z.hasZRing(b.player));
    f.held = "mega_showdown:firium_z";
    check("not while it holds a Z-Crystal", !T.canTera(b, f));
    f.held = null; f.dmax = { turns: 0 };
    check("not while Dynamaxed", !T.canTera(b, f));
}

// Terastallizing
{
    const f = mon("Charizard", { level: 50, moves: ["flamethrower", "airslash"] }), foe = mon("Snorlax", { level: 50 });
    f.entity.setDynamicProperty(TERA_TYPE, "water");
    const player = trainer([{ id: ORB, damage: 0 }]), b = battle(f, foe, { player });
    T.terastallize(b, f); flush();
    check("Terastallized: the Tera Type its one type, the line, the side's use spent", f.tera === "water" && f.info.types.join() === "water" && b.teraUsed
        && b.log.some((l) => l.includes("Charizard has Terastallized into the Water-type!")), `${f.info.types} ${b.log.join(" / ")}`);
    check("the Tera Orb spends 10 of its 100", player.stacks[0].getComponent("minecraft:durability").damage === 10);
    check("once a battle", !T.canTera(b, f));
    check("Rock Slide is no longer four times as strong at it", M.effectiveness("rock", f.info.types) === 1);
    T.rechargeTeraOrb(player);
    check("a full heal charges the orb again", player.stacks[0].getComponent("minecraft:durability").damage === 0);
}

// STAB (modifySTAB)
{
    const tera = (species, type, ability) => {
        const f = mon(species, { level: 50 }); if (ability) f.ability = ability;
        f.entity.setDynamicProperty(TERA_TYPE, type);
        T.terastallize(battle(f, mon("Snorlax"), { player: trainer([RING]) }), f);
        return f;
    };
    const plain = mon("Charizard", { level: 50 });
    check("before: 1.5 for its own types, 1 for another", T.stabOf(plain, "fire") === 1.5 && T.stabOf(plain, "water") === 1);
    const fire = tera("Charizard", "fire");
    check("Terastallized into one of its own types: 2 for it, 1.5 still for its other type", T.stabOf(fire, "fire") === 2 && T.stabOf(fire, "flying") === 1.5);
    const water = tera("Charizard", "water");
    check("into a new type: 1.5 for it and for its old types alike", T.stabOf(water, "water") === 1.5 && T.stabOf(water, "fire") === 1.5 && T.stabOf(water, "grass") === 1);
    const adapt = tera("Charizard", "fire", "adaptability"), adaptNew = tera("Charizard", "water", "adaptability");
    check("Adaptability: 2.25 for a Tera Type of its own, 2 for a new one, 1.5 for an old type it no longer has",
        T.stabOf(adapt, "fire") === 2.25 && T.stabOf(adaptNew, "water") === 2 && T.stabOf(adaptNew, "fire") === 1.5, `${T.stabOf(adapt, "fire")} ${T.stabOf(adaptNew, "water")} ${T.stabOf(adaptNew, "fire")}`);
    const stellar = tera("Charizard", "stellar");
    check("Stellar keeps its own types", stellar.info.types.join() === "fire,flying");
    check("Stellar: a type of its own twice as strong the first time, then 1.5", T.stabOf(stellar, "fire", true) === 2 && T.stabOf(stellar, "fire", true) === 1.5);
    check("and another type 4915/4096 the first time, then 1", T.stabOf(stellar, "water", true) === 4915 / 4096 && T.stabOf(stellar, "water", true) === 1);
    const a = damage({ species: "Charizard", level: 100, moves: ["flamethrower"] }, { species: "Snorlax", level: 100 }, "flamethrower").dealt;
    const t = damage({ species: "Charizard", level: 100, moves: ["flamethrower"] }, { species: "Snorlax", level: 100 }, "flamethrower", (b, at) => {
        at.entity.setDynamicProperty(TERA_TYPE, "fire"); b.player = trainer([RING]); T.terastallize(b, at);
    }).dealt;
    check("in the damage itself: a Fire Tera Charizard's Flamethrower a third stronger", Math.abs(t / a - 4 / 3) < 0.03, `${a} -> ${t}`);
}

// the 60 power floor and Tera Blast
{
    const f = mon("Charizard", { level: 50 });
    f.entity.setDynamicProperty(TERA_TYPE, "fire");
    check("not Terastallized: Ember stays 40", T.teraPower(f, move("ember"), 40) === 40);
    T.terastallize(battle(f, mon("Snorlax"), { player: trainer([RING]) }), f);
    check("Terastallized: Ember of its Tera Type is 60", T.teraPower(f, move("ember"), 40) === 60);
    check("but not a priority move, a multi-hit one, another type or one whose power is worked out",
        T.teraPower(f, { ...move("quickattack"), type: "fire" }, 40) === 40 && T.teraPower(f, { ...move("doublekick"), type: "fire" }, 30) === 30
        && T.teraPower(f, move("vinewhip"), 45) === 45 && T.teraPower(f, { ...move("gyroball"), type: "fire" }, 20) === 20);
    f.stats.atk = 200; f.stats.spa = 100;
    const blast = T.teraBlast(f, move("terablast"));
    check("Tera Blast takes the Tera Type, Physical where Attack is higher", blast.type === "fire" && blast.category === "Physical");
    f.stats.atk = 50;
    check("and Special where Sp. Atk is", T.teraBlast(f, move("terablast")).category === "Special");
    check("not Terastallized it stays Normal", T.teraBlast(mon("Snorlax"), move("terablast")).type === "normal");
    const s = mon("Snorlax", { level: 50 });
    s.entity.setDynamicProperty(TERA_TYPE, "stellar");
    T.terastallize(battle(s, mon("Snorlax"), { player: trainer([RING]) }), s);
    const sb = T.teraBlast(s, move("terablast"));
    check("Stellar Tera Blast: 100 power, Stellar type", sb.power === 100 && sb.type === "stellar" && sb.stellarBlast);
    check("super effective at a Terastallized Pokemon only", T.teraEffectiveness(sb, f, 1) === 2 && T.teraEffectiveness(sb, mon("Pikachu"), 1) === 1);
    const foe = mon("Snorlax", { level: 50 }), b = battle(s, foe, { player: trainer([RING]) }), hp = foe.hp;
    M.useMove(b, s, foe, { ...move("terablast"), left: 10 }); flush();
    check("and lowers its user's Attack and Sp. Atk", foe.hp < hp && s.stages.atk === -1 && s.stages.spa === -1, `${foe.hp}/${hp} ${s.stages.atk} ${s.stages.spa}`);
}

// nothing changes a Terastallized Pokemon's types
{
    const f = mon("Charizard", { level: 50 }), foe = mon("Blastoise", { level: 50, moves: ["soak"] });
    f.entity.setDynamicProperty(TERA_TYPE, "dragon");
    const b = battle(f, foe, { player: trainer([RING]) });
    T.terastallize(b, f);
    M.useMove(b, foe, f, move("soak")); flush();
    check("Soak fails on it", f.info.types.join() === "dragon" && b.log.some((l) => /failed/i.test(l)), `${f.info.types} ${b.log.slice(-2).join(" / ")}`);
    const p = mon("Greninja", { level: 50, moves: ["icebeam"] }); p.ability = "protean";
    p.entity.setDynamicProperty(TERA_TYPE, "water");
    const b2 = battle(p, mon("Snorlax", { level: 50 }), { player: trainer([RING]) });
    T.terastallize(b2, p);
    M.useMove(b2, p, b2.foe, move("icebeam")); flush();
    check("Protean does nothing", p.info.types.join() === "water", p.info.types.join());
    T.keepTera(p); p.info = { ...p.info, types: ["grass", "steel"] }; T.keepTera(p);
    check("a form change or Transform builds its types afresh, and it keeps the Tera Type", p.info.types.join() === "water");
    const back = mon("Greninja", { level: 50 }); back.entity = p.entity;
    T.restoreTera(b2, back);
    check("switched out and in again it is still Terastallized", back.tera === "water" && back.info.types.join() === "water");
}

// Tera Shards
{
    const target = mon("Charizard", { level: 50 }).entity;
    target.setDynamicProperty(TERA_TYPE, "fire");
    const player = trainer([{ id: "mega_showdown:water_tera_shard", amount: 49 }]);
    const r = T.useTeraShard(player, target, "mega_showdown:water_tera_shard", player.stacks[0]);
    check("49 shards: Mega Showdown's message, nothing spent", r.text?.includes("You need 50 of these to be used") && target.getDynamicProperty(TERA_TYPE) === "fire" && player.stacks[0].amount === 49, r.text);
    player.stacks[0].amount = 60;
    T.useTeraShard(player, target, "mega_showdown:water_tera_shard", player.stacks[0]);
    check("50 change its Tera Type, and are spent", target.getDynamicProperty(TERA_TYPE) === "water" && player.stacks[0].amount === 10, player.stacks[0]?.amount);
    check("the type it has already does nothing", !T.useTeraShard(player, target, "mega_showdown:water_tera_shard", player.stacks[0]).used && player.stacks[0].amount === 10);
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
const built = (base, path) => existsSync(new URL(path, base));
check("the Tera Orb has durability 100", json(BP, "items/mega_showdown/tera_orb.json")["minecraft:item"].components["minecraft:durability"]?.max_durability === 100);
check("a hat for each Tera Type, the crystals, their render controllers", TD.TERA_TYPES.every((t) => built(RP, `models/entity/tera_hat_${t}.geo.json`) && built(RP, `textures/entity/tera/${t}_tera_hat.png`))
    && built(RP, "models/entity/terastal_transformation.geo.json") && !!json(RP, "render_controllers/tera.render_controllers.json").render_controllers["controller.render.cobblemon_tera_hat"]);
check("each Tera Type's Summary icon", TD.TERA_TYPES.every((_, i) => built(RP, `textures/ui/cobblemon/summary/tera_x${String(i).padStart(2, "0")}.png`)));
check("the tera_init particles", TD.TERA_TYPES.every((t) => built(RP, `particles/tera_event_${t}.particle.json`)));
if (built(RP, "entity/0006_charizard.entity.json")) {
    const ce = json(RP, "entity/0006_charizard.entity.json")["minecraft:client_entity"].description;
    check("every Pokemon draws the hat and the crystals", ce.render_controllers.some((r) => r["controller.render.cobblemon_tera_hat"]) && ce.geometry.tera_hat_fire && ce.animations.tera_crystal);
}
if (built(RP, "entity/0001_bulbasaur.entity.json")) {
    // TeraHatsLayer stands the hat on the head locator, Cobblemon's locator_head bone (Bulbasaur's crown), not the head's pivot
    const init = json(RP, "entity/0001_bulbasaur.entity.json")["minecraft:client_entity"].description.scripts.initialize.join(" ");
    check("the hat stands on locator_head", init.includes("v.tera_hat_x = 0; v.tera_hat_y = 10.5; v.tera_hat_z = -6.75;"));
}
{
    // a hat's or the crystals' bone named body would make Bedrock build a clashing armor_offset.default_neck, and one named
    // head would turn with the Pokemon's own head animations
    const bones = [...TD.TERA_TYPES.map((t) => `models/entity/tera_hat_${t}.geo.json`), "models/entity/terastal_transformation.geo.json"]
        .flatMap((p) => json(RP, p)["minecraft:geometry"][0].bones);
    check("every hat and crystal bone is tera_ prefixed", bones.every((b) => b.name.startsWith("tera_")));
    check("the crystals are drawn translucent", json(RP, "render_controllers/tera.render_controllers.json").render_controllers["controller.render.cobblemon_tera_crystal"].materials[0]["*"] === "Material.translucent");
}
if (built(BP, "entities/0006_charizard.behavior.json")) {
    const props = json(BP, "entities/0006_charizard.behavior.json")["minecraft:entity"].description.properties;
    check("and has the Tera properties", props["cobblemon:tera"]?.range?.[1] === 19 && props["cobblemon:tera_play"] && props["cobblemon:tera_rgb"]);
}
if (built(BP, "recipes/mega_showdown_tera_orb.json")) {
    check("the Tera Orb, Omni Ring, pouch and shard recipes", ["tera_orb", "omni_ring", "tera_pouch_red", "fire_gem_to_fire_tera_shard"].every((r) => built(BP, `recipes/mega_showdown_${r}.json`)));
}
