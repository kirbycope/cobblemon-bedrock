// Mega Showdown's Ogerpon and Terapagos (scripts/fusion.js, tera.js, main.js): Ogerpon's masks (FormChangeHeldItem) and
// what they do in battle (the 1.2 power, Ivy Cudgel's type, staying put), its Embody Aspect on Terastallizing; Terapagos's
// Tera Shift, Tera Shell, Stellar Form, Teraform Zero and Tera Starstorm; their fixed Tera Types (fixTera, TeraShard),
// the Tera Orb a Terapagos keeps charged, Liko's Pendant; and what port.py built for them
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle, move, check, flush, mod } from "../harness.mjs";
import { queue } from "../stub_server.mjs";

const FU = await mod("fusion.js"), FD = await mod("fusion_data.js"), T = await mod("tera.js");
const BP = new URL("../../../development_behavior_packs/cobblemon/", import.meta.url), RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
const json = (base, path) => JSON.parse(readFileSync(new URL(path, base), "utf-8"));
const has = (base, path) => existsSync(new URL(path, base));
const OGERPON = "cobblemon:p1017_ogerpon", TERAPAGOS = "cobblemon:p1024_terapagos";
const HEARTH = "mega_showdown:hearthflame_mask", WELL = "mega_showdown:wellspring_mask", CORNER = "mega_showdown:cornerstone_mask";
const ORB = "mega_showdown:tera_orb";
const LOOKS = (await mod("variants.js")).VARIANT_LOOKS;
const look = (typeId, form) => LOOKS[typeId]?.findIndex((l) => (l[0] ?? null) === form && !l[1] && !l[2]) ?? -1;
const plain = (b) => b.log.map((l) => l.replace(/§./g, ""));

// a Pokemon out in the world whose variant follows its set_variant events, owned by "player" and in its party
function owned(species, form = null, extra = {}) {
    const f = mon(species, { level: 70 });
    let v = Math.max(0, look(f.entity.typeId, form));
    f.entity.getComponent = (c) => (c === "minecraft:variant" ? { value: v } : undefined);
    f.entity.triggerEvent = (ev) => { const m = /set_variant_(\d+)$/.exec(ev); if (m) v = Number(m[1]); };
    const pid = `pid-${Math.random()}`;
    f.entity.setDynamicProperty("cobblemon:owner", "player");
    f.entity.setDynamicProperty("cobblemon:pid", pid);
    for (const [k, val] of Object.entries(extra)) f.entity.setDynamicProperty(k, val);
    M.partyOf("player").push({ pid, rec: { t: f.entity.typeId, v, k: {} }, out: f.entity.id });
    // as in the game: the look is the variant, and no battle form is on until something changes it
    f.form = null; f.info = M.formInfo(f.entity.typeId, v) ?? f.info; f.ability = f.info.ability ?? f.ability;
    return f;
}
// a player carrying these items; an orb is { id, damage }
function trainer(items) {
    const stacks = items.map((it) => {
        if (!it) return undefined;
        const id = typeof it === "string" ? it : it.id, dur = { damage: it.damage ?? 0, maxDurability: 100 };
        return { typeId: id, amount: 1, getComponent: (c) => (c === "minecraft:durability" && id === ORB ? dur : undefined) };
    });
    const container = { size: 36, getItem: (i) => stacks[i], setItem: (i, v) => { stacks[i] = v; }, addItem: () => undefined };
    return { id: "player", name: "Tester", isValid: true, selectedSlotIndex: 0, sendMessage() { }, playSound() { }, getGameMode: () => "Survival",
             getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined), stacks };
}
const clearParty = () => { M.partyOf("player").length = 0; };

// the data port.py made
check("three masks, each Ogerpon's look and Tera Type, given and given back",
      FD.HELD_FORMS[HEARTH]?.apply === "hearthflame-mask" && FD.HELD_FORMS[HEARTH].tera.join() === "fire,grass"
      && FD.HELD_FORMS[WELL]?.tera[0] === "water" && FD.HELD_FORMS[CORNER]?.tera[0] === "rock" && FD.HELD_FORMS[CORNER].revert === null, JSON.stringify(FD.HELD_FORMS));
check("Liko's Pendant: an hour (72,000 ticks), then a Terapagos with its sound", FD.PENDANT?.ticks === 72000 && FD.PENDANT.species === TERAPAGOS && FD.PENDANT.sound === "mega_showdown.terapagos_spawn");
for (const id of ["1017_ogerpon", "1024_terapagos"])
    check(`${id} is in the pack: species, behaviour and client entity`, D.POKEMON[`cobblemon:p${id}`] && has(BP, `entities/${id}.behavior.json`) && has(RP, `entity/${id}.entity.json`));
check("Ogerpon's looks: Teal, the three masks, and each with its Embody Aspect",
      [null, "wellspring-mask", "hearthflame-mask", "cornerstone-mask", "embody-aspect", "embody-aspect_wellspring-mask", "embody-aspect_hearthflame-mask", "cornerstone-mask_embody-aspect"]
          .every((f) => look(OGERPON, f) >= 0), JSON.stringify(LOOKS[OGERPON]));
check("Terapagos's: Normal, Terastal and Stellar", [null, "terastal-form", "stellar-form"].every((f) => look(TERAPAGOS, f) >= 0), JSON.stringify(LOOKS[TERAPAGOS]));
const info = (id, form) => M.formInfo(id, look(id, form));
check("the masks' forms: Hearthflame Grass and Fire with Mold Breaker, Wellspring Water Absorb, Cornerstone Sturdy",
      info(OGERPON, "hearthflame-mask").types.join() === "grass,fire" && info(OGERPON, "hearthflame-mask").ability === "moldbreaker"
      && info(OGERPON, "wellspring-mask").ability === "waterabsorb" && info(OGERPON, "cornerstone-mask").ability === "sturdy" && info(OGERPON, null).ability === "defiant",
      `${info(OGERPON, "hearthflame-mask").types} ${info(OGERPON, "hearthflame-mask").ability}`);
check("the Tera forms' Embody Aspects: Teal's with no mask, Hearthflame's with its mask",
      info(OGERPON, "embody-aspect").ability === "embodyaspectteal" && info(OGERPON, "embody-aspect_hearthflame-mask").ability === "embodyaspecthearthflame",
      `${info(OGERPON, "embody-aspect").ability} ${info(OGERPON, "embody-aspect_hearthflame-mask").ability}`);
check("Terapagos-Terastal has Tera Shell, Stellar Teraform Zero and 160 HP",
      info(TERAPAGOS, "terastal-form").ability === "terashell" && info(TERAPAGOS, "stellar-form").ability === "teraformzero" && info(TERAPAGOS, "stellar-form").stats.hp === 160,
      `${info(TERAPAGOS, "terastal-form").ability} ${info(TERAPAGOS, "stellar-form").ability}`);
check("Tera Starstorm is in the move data", !!D.MOVES.terastarstorm);
const E = FD.FUSION_EFFECTS;
check("terapagos_effect: its particle at the target, the form at 3 s, a 2 s pause", E.terapagos_effect?.apply.particle === "cobblemon:terapagos_effect" && E.terapagos_effect.apply.at === 3 && E.terapagos_effect.pause === 2,
      JSON.stringify(E.terapagos_effect));
check("pendant_effect: its particle and the cry", E.pendant_effect?.apply.particle === "cobblemon:pendant_effect" && E.pendant_effect.apply.cries.length === 1, JSON.stringify(E.pendant_effect));
check("end_rod (Embody Aspect, Stellar): the end rod ring and amethyst chime", E.end_rod?.apply.ring === "minecraft:endrod" && E.end_rod.apply.sounds.some(([, s]) => s === "chime.amethyst_block"));
check("Tera Shell's line, Mega Showdown's", FD.FUSION_TEXT.terashell === "%1$s made its shell gleam! It's distorting type matchups!", FD.FUSION_TEXT.terashell);

// the masks out of battle
{
    clearParty();
    const p = trainer([]), og = owned("Ogerpon", null, { "cobblemon:ability": "defiant" });
    check("a Teal Ogerpon's Tera Type is Grass, whatever it rolled", T.teraTypeOf(og.entity) === "grass");
    FU.heldChanged(p, og.entity, undefined, HEARTH); flush();
    check("given the Hearthflame Mask: its look, Mold Breaker, a Fire Tera Type", FU.formOf(og.entity) === "hearthflame-mask"
          && og.entity.getDynamicProperty("cobblemon:ability") === "moldbreaker" && T.teraTypeOf(og.entity) === "fire", FU.formOf(og.entity));
    FU.heldChanged(p, og.entity, HEARTH, WELL); flush();
    check("swapped for the Wellspring Mask: that look, Water Absorb, Water", FU.formOf(og.entity) === "wellspring-mask"
          && og.entity.getDynamicProperty("cobblemon:ability") === "waterabsorb" && T.teraTypeOf(og.entity) === "water", FU.formOf(og.entity));
    check("and its party record keeps the look", M.partyOf("player")[0].rec.v === look(OGERPON, "wellspring-mask"));
    FU.heldChanged(p, og.entity, WELL, undefined); flush();
    check("taken: Teal again, Defiant, Grass", FU.formOf(og.entity) === null && og.entity.getDynamicProperty("cobblemon:ability") === "defiant" && T.teraTypeOf(og.entity) === "grass");
    const other = owned("Charizard");
    FU.heldChanged(p, other.entity, undefined, HEARTH); flush();
    check("a mask does nothing to another Pokemon", FU.formOf(other.entity) === null);
    const shard = T.useTeraShard(p, og.entity, "mega_showdown:water_tera_shard", { amount: 50 });
    check("Tera Shards do nothing to Ogerpon (TeraShard.canUseOnPokemon)", !shard.used && T.teraTypeOf(og.entity) === "grass");
    const pag = owned("Terapagos");
    check("Terapagos is always Stellar, and shards do nothing to it", T.teraTypeOf(pag.entity) === "stellar" && !T.useTeraShard(p, pag.entity, "mega_showdown:fire_tera_shard", { amount: 50 }).used);
}

// Ogerpon in battle
{
    clearParty();
    const f = owned("Ogerpon", "hearthflame-mask"), foe = mon("Snorlax", { level: 50 });
    f.held = HEARTH; f.entity.setDynamicProperty("cobblemon:held", HEARTH);
    const b = battle(f, foe, { player: trainer([{ id: ORB }]) });
    check("its mask stays put: no Knock Off, no Trick (onTakeItem)", FU.heldFixed(f) && !FU.heldFixed(foe));
    check("and its own mask makes it hit 1.2 times as hard (onBasePower)", FU.maskBoost(f));
    check("Ivy Cudgel is Fire-type from the Hearthflame Mask", M.abilityMove(f, move("ivycudgel")).type === "fire", M.abilityMove(f, move("ivycudgel")).type);
    T.terastallize(b, f); flush();
    check("Terastallized: Fire, the Hearthflame Embody Aspect form, and its Attack up a stage", f.tera === "fire" && f.form === "embody-aspect_hearthflame-mask"
          && f.ability === "embodyaspecthearthflame" && f.stages.atk === 1, `${f.tera} ${f.form} ${f.ability} ${f.stages.atk}`);
    check("still Ivy Cudgel is Fire", M.abilityMove(f, move("ivycudgel")).type === "fire");
    M.entryAbility(b, f, foe);
    check("coming back in Terastallized, Embody Aspect raises it again", f.stages.atk === 2, f.stages.atk);
    const teal = owned("Ogerpon"), c = battle(teal, mon("Snorlax"), { player: trainer([{ id: ORB }]) });
    T.terastallize(c, teal); flush();
    check("a Teal Ogerpon: Grass, Teal's Embody Aspect, Speed up", teal.tera === "grass" && teal.form === "embody-aspect" && teal.stages.spe === 1, `${teal.form} ${teal.stages.spe}`);
}

// a battle form put back as its holder leaves (freeze) is what its recall stores, though the game shows the variant a
// tick later (switching out a Terastallized Ogerpon once saved its Embody Aspect form to the party)
{
    clearParty();
    const f = owned("Ogerpon", "hearthflame-mask"), base = look(OGERPON, "hearthflame-mask"), tera = look(OGERPON, "embody-aspect_hearthflame-mask");
    let v = tera;
    f.entity.getComponent = (c) => (c === "minecraft:variant" ? { value: v } : undefined);
    f.entity.triggerEvent = (ev) => { const m = /set_variant_(\d+)$/.exec(ev); if (m) queue.push(() => { v = Number(m[1]); }); };   // as the game: next tick
    f.entity.setDynamicProperty("cobblemon:battle_form", base);
    M.freeze(f.entity, false);
    check("a Terastallized Ogerpon switched out is stored in its mask's form, not its Embody Aspect", M.partySnapshot(f.entity).v === base, `${M.partySnapshot(f.entity).v} ${base}`);
    flush();
    check("and shows it a tick later", v === base);
}

// Terapagos in battle
{
    clearParty();
    const f = owned("Terapagos"), foe = mon("Machamp", { level: 50 });
    const player = trainer([{ id: ORB, damage: 100 }]), b = battle(f, foe, { player });
    M.entryAbility(b, f, foe);
    check("entering: Tera Shift turns it Terastal, with Tera Shell", f.form === "terastal-form" && f.ability === "terashell"
          && plain(b).some((l) => l === "Terapagos's Tera Shift activated!"), plain(b).join(" | "));
    check("at full HP Tera Shell makes Close Combat not very effective", FU.teraShell(b, f, move("closecombat"), f.ability, 2) === 0.5);
    f.gleam = null; b.log.length = 0;
    M.useMove(b, foe, f, move("closecombat")); flush();
    const used = plain(b).findIndex((l) => l.startsWith("Machamp used Close Combat!")), gleam = plain(b).findIndex((l) => l.includes("made its shell gleam"));
    check("its line comes after the move's own, as Showdown's -activate does", used >= 0 && gleam === used + 1 && plain(b)[used].includes("not very effective"), plain(b).join(" | "));
    f.hp = f.stats.hp;
    check("not a status move, not through Mold Breaker, not below full HP", FU.teraShell(b, f, move("bulkup"), "terashell", 1) === 1
          && FU.teraShell(b, f, move("closecombat"), null, 2) === 2 && (f.hp -= 1, FU.teraShell(b, f, move("closecombat"), "terashell", 2) === 2));
    check("nothing gets through what it is immune to", FU.teraShell(b, f, move("shadowball"), "terashell", 0) === 0);
    M.partyOf("player").push({ pid: "pag", rec: { t: TERAPAGOS, v: 0, k: {} } });
    check("a spent Tera Orb still works with a Terapagos in the party, and is charged again", T.canTera(b, f) && player.stacks[0].getComponent("minecraft:durability").damage === 0);
    b.weather = { kind: "rain", turns: 3 };
    T.terastallize(b, f); flush();
    check("Terastallized: Stellar, its Stellar Form with Teraform Zero, and the rain gone", f.tera === "stellar" && f.form === "stellar-form" && f.ability === "teraformzero"
          && !b.weather && plain(b).some((l) => l === "Terapagos's Teraform Zero activated!"), `${f.form} ${f.ability} ${JSON.stringify(b.weather)}`);
    check("the orb spends nothing with a Terapagos in the party", player.stacks[0].getComponent("minecraft:durability").damage === 0);
    const star = M.abilityMove(f, move("terastarstorm"));
    check("Tera Starstorm from Terapagos-Stellar: Stellar, striking every foe", star.type === "stellar" && star.target === "allAdjacentFoes", `${star.type} ${star.target}`);
    f.stats.atk = f.stats.spa + 50;
    check("and Physical when its Attack is higher", M.abilityMove(f, move("terastarstorm")).category === "Physical");
    check("Terapagos-Stellar never spends its Stellar boost", T.stabOf(f, "normal", true) === 2 && T.stabOf(f, "normal", true) === 2);
    check("Tera Starstorm from any other Pokemon is Normal", M.abilityMove(mon("Snorlax"), move("terastarstorm")).type === "normal");
}

// Liko's Pendant
{
    const props = new Map(), lore = [];
    const stack = { typeId: "mega_showdown:likos_pendant", amount: 1, getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v), setLore: (l) => lore.splice(0, lore.length, ...l) };
    const spawned = [];
    const dimension = { spawnEntity: (id, at) => { const e = { typeId: id, location: at, isValid: true, dimension, addTag() { }, addEffect() { }, getDynamicProperty() { }, setDynamicProperty() { }, setProperty() { } }; spawned.push(e); return e; },
                        spawnParticle() { }, playSound() { } };
    const player = { location: { x: 0, y: 64, z: 0 }, getRotation: () => ({ x: 0, y: 0 }), dimension };
    check("a second carried: 59:59 left as its lore", FU.pendantTick(player, 0, stack) === stack && lore[0]?.replace(/§./g, "") === "59:59", lore.join());
    props.set("mega_showdown:pendant_ticks", 20);
    check("at nought it is used up and a Terapagos appears two blocks ahead", FU.pendantTick(player, 0, stack) === undefined && spawned[0]?.typeId === TERAPAGOS && spawned[0].location.z === 2,
          JSON.stringify(spawned.map((e) => [e.typeId, e.location])));
}

// the pack
check("the masks and Liko's Pendant in the behaviour pack, the pendant one to a stack", ["cornerstone_mask", "wellspring_mask", "hearthflame_mask"].every((n) => has(BP, `items/mega_showdown/${n}.json`))
      && json(BP, "items/mega_showdown/likos_pendant.json")["minecraft:item"].components["minecraft:max_stack_size"] === 1);
check("the Dormant Crystal: a lit block set on any face, and the pendant's recipe from it",
      json(BP, "blocks/dormant_crystal.json")["minecraft:block"].components["minecraft:light_emission"] === 15 && has(BP, "recipes/mega_showdown_likos_pendant.json"));
check("the particles and the pendant's sound", ["terapagos_effect", "pendant_effect"].every((n) => has(RP, `particles/${n}.particle.json`))
      && json(RP, "sounds/sound_definitions.json").sound_definitions["mega_showdown.terapagos_spawn"]);
const HELD_INDEX = (await mod("held_display.js")).HELD_INDEX;
check("each mask shows when held", ["cornerstone_mask", "wellspring_mask", "hearthflame_mask"].every((n) => HELD_INDEX[`mega_showdown:${n}`] > 0));

// leave the shared party as found, for the files run after this one (tera.mjs reads the same "player")
clearParty();
