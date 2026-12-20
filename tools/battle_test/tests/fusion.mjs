// Mega Showdown's fusions and Ultra Burst, in its own pack (development_*_packs/mega_showdown, its scripts/fusion.js): the
// items (DuFusion, SoloFusion) storing a partner, fusing it into Kyurem, Calyrex or Necrozma and splitting them again,
// each through the core's item.use, pokemon.edit, pokemon.data and party.take and party.give, with each effect's timing
// (Effect, MinecraftParticle, SnowStormParticle); Ultra Burst in battle (battle.gimmicks, battle.before_moves) and out of
// it (wheel.use, pokemon.held_item_changed); and what port.py built for them
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle, move, check, flush, mod, addonMod, startAddon, textOf } from "../harness.mjs";
import { world } from "@minecraft/server";
import { system } from "../stub_server.mjs";

await startAddon("mega_showdown");
const FU = await addonMod("mega_showdown", "fusion.js"), FD = await addonMod("mega_showdown", "fusion_data.js");
const { Z_RINGS } = await addonMod("mega_showdown", "zmove_data.js"), H = await mod("api_host.js");
const packs = (kind) => ["mega_showdown", "cobblemon"].map((p) => new URL(`../../../development_${kind}_packs/${p}/`, import.meta.url));
const BP = packs("behavior"), RP = packs("resource");
const where = (bases, path) => bases.map((b) => new URL(path, b)).find((u) => existsSync(u)) ?? new URL(path, bases[0]);
const json = (bases, path) => JSON.parse(readFileSync(where(bases, path), "utf-8"));
const has = (bases, path) => existsSync(where(bases, path));
const KYUREM = "cobblemon:p0646_kyurem", ZEKROM = "cobblemon:p0644_zekrom", RESHIRAM = "cobblemon:p0643_reshiram", NECROZMA = "cobblemon:p0800_necrozma", CALYREX = "cobblemon:p0898_calyrex";
const LOOKS = (await mod("variants.js")).VARIANT_LOOKS;
const look = (typeId, form) => LOOKS[typeId].findIndex((l) => (l[0] ?? null) === form && !l[1] && !l[2]);
const PLAYER = "player", FUSED = "cobblemon_api:mega_showdown:fusion_pokemon", STORED = "mega_showdown:pokemon";

// the Pokemon out in the world, found by id as the add-on and the core find them
const out = new Map();
world.getEntity = (id) => out.get(String(id));
// a Pokemon out in the world whose variant follows its set_variant events, owned by the player and in its party
function owned(species, form = null, extra = {}) {
    const e = mon(species, { level: 70 }).entity;
    e.isProxy = false;   // out in the world, not a Pokemon in its ball
    let v = Math.max(0, look(e.typeId, form));
    e.getComponent = (c) => (c === "minecraft:variant" ? { value: v } : undefined);
    e.triggerEvent = (ev) => { const m = /set_variant_(\d+)$/.exec(ev); if (m) v = Number(m[1]); };
    const pid = `pid-${Math.random()}`;
    e.setDynamicProperty("cobblemon:owner", PLAYER);
    e.setDynamicProperty("cobblemon:pid", pid);
    for (const [k, val] of Object.entries(extra)) e.setDynamicProperty(k, val);
    M.partyOf(PLAYER).push({ pid, rec: { t: e.typeId, v, k: {} }, out: e.id });
    out.set(e.id, e);
    return M.fighter(e);
}
// the player, holding an item (a stack with dynamic properties and a name) in slot 0, the rest of the inventory given
function trainer(hand, ...rest) {
    const props = new Map();
    const stack = hand && { typeId: hand, amount: 1, nameTag: undefined, getDynamicProperty: (k) => props.get(k),
                            setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getComponent: () => undefined };
    const stacks = [stack, ...rest.map((id) => ({ typeId: id, amount: 1, getComponent: () => undefined }))];
    const container = { size: 36, getItem: (i) => stacks[i], setItem: (i, s) => { stacks[i] = s; }, addItem: () => undefined };
    const bar = [], own = new Map();
    const p = { id: PLAYER, name: "Tester", isValid: true, selectedSlotIndex: 0, sendMessage() { }, playSound() { }, getGameMode: () => "Survival",
                getDynamicProperty: (k) => own.get(k), setDynamicProperty: (k, v) => (v === undefined ? own.delete(k) : own.set(k, v)),
                onScreenDisplay: { setActionBar: (t) => bar.push(textOf(t).replace(/§./g, "")) }, bar,
                getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined), stack: () => stacks[0] };
    world.getPlayers = () => [p]; world.getAllPlayers = () => [p];
    return p;
}
const party = () => M.partyOf(PLAYER);
const clearParty = () => { party().length = 0; };
const formOf = (e) => M.apiPokemonState(e).form;
const stored = (p) => JSON.parse(p.stack().getDynamicProperty(STORED) ?? "null");
const fusedIn = (e) => JSON.parse(e.getDynamicProperty(FUSED) ?? "null");
// the requests the add-on makes are answered in this process; the effects' delays are system.runTimeout's
const settle = async (timers = true) => { for (let n = 0; n < 10; n++) { await new Promise((r) => setImmediate(r)); if (timers) flush(); } };
const use = async (p, e, item) => { await H.apiRequest("mega_showdown", "item.use", { player: p.id, entity: e.id, item }); };

// the data port.py made
const items = FD.FUSION_ITEMS;
check("four fusion items: the DNA Splicers, Reins of Unity, N-Lunarizer and N-Solarizer",
      ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => items[`mega_showdown:${n}`]), Object.keys(items));
check("the DNA Splicers fuse Zekrom into Black Kyurem and Reshiram into White Kyurem",
      items["mega_showdown:dna_splicer"].main === KYUREM && items["mega_showdown:dna_splicer"].parts[ZEKROM]?.[0] === "black-fusion"
      && items["mega_showdown:dna_splicer"].parts[RESHIRAM]?.[0] === "white-fusion");
check("the N-Lunarizer may undo either Necrozma fusion (SoloFusion.checkEnabled)", items["mega_showdown:n_lunarizer"].fusions.join() === "dusk-fusion,dawn-fusion");
check("the item names: charged and inactive", items["mega_showdown:dna_splicer"].charged === "DNA Splicers (Charged)" && items["mega_showdown:dna_splicer"].inactive === "DNA Splicers (Inactive)");
const E = FD.FUSION_EFFECTS;
check("kyurem_black: the snowstorm at the target locator, its sound at once, the form at 4 s and the cry at 4.4 s",
      E.kyurem_black.apply.particle === "cobblemon:kyurem_b_effect" && E.kyurem_black.apply.locator === "target" && E.kyurem_black.apply.at === 4
      && E.kyurem_black.apply.cries.join() === "4.4" && E.kyurem_black.apply.sounds.some(([t, s]) => t === 0 && s === "mega_showdown.kyurem_fusion"), JSON.stringify(E.kyurem_black.apply));
check("its revert: the ash ring and the amethyst chime at once, the cry at 0.5 s, the form at once",
      E.kyurem_black.revert.ring === "cobblemon:msd_ash" && E.kyurem_black.revert.at === 0 && E.kyurem_black.revert.cries.join() === "0.5"
      && E.kyurem_black.revert.sounds.some(([, s]) => s === "chime.amethyst_block"), JSON.stringify(E.kyurem_black.revert));
check("n_lunar: the ash ring and chime, then the prism fusion's particle and its own sound, the form at 4.5 s",
      E.n_lunar.apply.ring === "cobblemon:msd_ash" && E.n_lunar.apply.particle === "cobblemon:prismfusion" && E.n_lunar.apply.at === 4.5
      && E.n_lunar.apply.sounds.some(([t, s]) => t === 0 && s === "mega_showdown.prismfusion"), JSON.stringify(E.n_lunar.apply));
check("calyrex_ice and calyrex_shadow: Java's end rod and smoke rings, the form at once",
      E.calyrex_ice.apply.ring === "minecraft:endrod" && E.calyrex_shadow.apply.ring === "minecraft:basic_smoke_particle" && E.calyrex_ice.apply.at === 0);
check("ultra_burst: its particle at the root, the form at 3.9 s, a 6.5 s pause, and no sound (Mega Showdown ships none)",
      E.ultra_burst.apply.particle === "cobblemon:ultraburst" && E.ultra_burst.apply.at === 3.9 && E.ultra_burst.pause === 6.5 && E.ultra_burst.apply.sounds.length === 0);
check("Ultra Burst's Cobblemon line", FD.FUSION_TEXT.ultra === "%1$s has regained its true power through Ultra Burst!", FD.FUSION_TEXT.ultra);

// the nine Pokemon, their forms and abilities, which content.register gave the core
for (const id of ["0643_reshiram", "0644_zekrom", "0646_kyurem", "0791_solgaleo", "0792_lunala", "0800_necrozma", "0896_glastrier", "0897_spectrier", "0898_calyrex"])
    check(`${id} is in the packs: species, behaviour and client entity`, D.POKEMON[`cobblemon:p${id}`] && has(BP, `entities/${id}.behavior.json`) && has(RP, `entity/${id}.entity.json`));
check("Kyurem's looks: base, White and Black", look(KYUREM, null) >= 0 && look(KYUREM, "white-fusion") > 0 && look(KYUREM, "black-fusion") > 0);
check("Necrozma's: Dusk Mane, Dawn Wings and Ultra", ["dusk-fusion", "dawn-fusion", "ultra-fusion"].every((f) => look(NECROZMA, f) > 0));
check("Calyrex's: Ice Rider and Shadow Rider", ["ice-rider", "shadow-rider"].every((f) => look(CALYREX, f) > 0));
check("Black Kyurem's ability is Teravolt, Ultra Necrozma's Neuroforce, Shadow Rider's As One",
      M.formInfo(KYUREM, look(KYUREM, "black-fusion")).abilities?.[0] === "teravolt" && M.formInfo(NECROZMA, look(NECROZMA, "ultra-fusion")).abilities?.[0] === "neuroforce"
      && M.formInfo(CALYREX, look(CALYREX, "shadow-rider")).abilities?.[0] === "asonespectrier");
{
    const info = M.formInfo(KYUREM, look(KYUREM, "black-fusion"));
    check("Black Kyurem's stats: 170 Attack", (info.stats ?? info.baseStats)?.atk === 170, JSON.stringify(info.stats ?? info.baseStats));
}

// storing, fusing and splitting with the DNA Splicers
{
    clearParty();
    const DNA = "mega_showdown:dna_splicer", p = trainer(DNA);
    const zekrom = owned("Zekrom"), kyurem = owned("Kyurem", null, { "cobblemon:ability": "pressure" });
    await use(p, zekrom.entity, DNA); await settle();
    check("used on your Zekrom: it leaves the party for the item (party.take), which is Charged", party().length === 1 && stored(p)?.rec?.t === ZEKROM && stored(p).owner === PLAYER
          && p.stack().nameTag === "DNA Splicers (Charged)", `${party().length} ${p.stack().nameTag}`);
    await use(p, kyurem.entity, DNA); await settle(false);
    check("used on Kyurem: it keeps Zekrom (pokemon.data), cannot be traded, and the item is Inactive and empty",
          fusedIn(kyurem.entity)?.t === ZEKROM && kyurem.entity.getDynamicProperty("cobblemon:tradeable") === false
          && p.stack().nameTag === "DNA Splicers (Inactive)" && !p.stack().getDynamicProperty(STORED), `${kyurem.entity.getDynamicProperty(FUSED)} ${p.stack().nameTag}`);
    check("its form waits for the effect", formOf(kyurem.entity) === null, formOf(kyurem.entity));
    await settle();
    check("then it is Black Kyurem, Pressure turned Teravolt, and its party record follows",
          formOf(kyurem.entity) === "black-fusion" && kyurem.entity.getDynamicProperty("cobblemon:ability") === "teravolt"
          && party()[0].rec.v === look(KYUREM, "black-fusion"), `${formOf(kyurem.entity)} ${kyurem.entity.getDynamicProperty("cobblemon:ability")} ${party()[0].rec.v}`);
    const reshiram = owned("Reshiram");
    p.stack().setDynamicProperty(STORED, JSON.stringify({ rec: { t: RESHIRAM, v: 0, k: {} }, owner: PLAYER }));
    await use(p, kyurem.entity, DNA); await settle();
    check("a fused Kyurem with a Pokemon in the item: Already fused!", p.bar.at(-1) === "Already fused!" && formOf(kyurem.entity) === "black-fusion", p.bar.at(-1));
    p.stack().setDynamicProperty(STORED, undefined);
    const before = party().length;
    await use(p, kyurem.entity, DNA); await settle();
    check("used on Black Kyurem with the item empty: Zekrom comes back (party.give) and Kyurem is itself again, with Pressure",
          party().length === before + 1 && party().at(-1).rec.t === ZEKROM && formOf(kyurem.entity) === null
          && kyurem.entity.getDynamicProperty("cobblemon:ability") === "pressure" && !kyurem.entity.getDynamicProperty(FUSED)
          && kyurem.entity.getDynamicProperty("cobblemon:tradeable") === undefined, `${formOf(kyurem.entity)} ${kyurem.entity.getDynamicProperty("cobblemon:ability")}`);
    await use(p, reshiram.entity, DNA); await settle();
    const n = party().length;
    await FU.useInAir(p, DNA); await settle();
    check("the air use Bedrock fires for the same press, once Reshiram has left the crosshair, leaves it in the item",
          party().length === n && !!p.stack().getDynamicProperty(STORED));
    system.currentTick += 11;
    await FU.useInAir(p, DNA); await settle();
    check("used in the air with Reshiram in it: Reshiram comes back", party().length === n + 1 && party().at(-1).rec.t === RESHIRAM && !p.stack().getDynamicProperty(STORED));
    p.stack().setDynamicProperty(STORED, JSON.stringify({ rec: { t: ZEKROM, v: 0, k: { "cobblemon:tradeable": false } }, owner: "someone else" }));
    await FU.useInAir(p, DNA); await settle();
    check("but someone else's fused Pokemon stays in the item", !!p.stack().getDynamicProperty(STORED) && p.bar.at(-1)?.startsWith("Pokémon cannot be traded"), p.bar.at(-1));
    const wild = mon("Zekrom", { level: 50 }).entity, q = trainer(DNA);
    out.set(wild.id, wild);
    await use(q, wild, DNA); await settle();
    check("a Pokemon that is not yours is left alone", !q.stack().getDynamicProperty(STORED));
}

// the Reins of Unity: Calyrex changes at once (a vanilla effect has no wait)
{
    clearParty();
    const REINS = "mega_showdown:reins_of_unity", p = trainer(REINS), spectrier = owned("Spectrier"), calyrex = owned("Calyrex", null, { "cobblemon:ability": "unnerve" });
    await use(p, spectrier.entity, REINS); await settle();
    await use(p, calyrex.entity, REINS); await settle(false);
    check("Spectrier into Calyrex: Shadow Rider at once, with As One", formOf(calyrex.entity) === "shadow-rider" && calyrex.entity.getDynamicProperty("cobblemon:ability") === "asonespectrier",
          `${formOf(calyrex.entity)} ${calyrex.entity.getDynamicProperty("cobblemon:ability")}`);
}

// Ultra Burst
{
    clearParty();
    const RING = [...Z_RINGS][0], ULTRA_Z = "mega_showdown:ultranecrozium_z";
    const p = trainer(null, RING), necrozma = owned("Necrozma", "dusk-fusion", { "cobblemon:held": ULTRA_Z, "cobblemon:ability": "prismarmor" });
    const wheel = async (e) => { await H.apiRequest("mega_showdown", "wheel.use", { player: p.id, entity: e.id, option: FU.WHEEL_OPTION.id }); await settle(); };
    check("the wheel's option is offered for a Necrozma holding its Ultranecrozium Z (rule.wheel)",
          FU.WHEEL_OPTION.species.join() === NECROZMA && FU.WHEEL_OPTION.held.join() === ULTRA_Z && FU.WHEEL_OPTION.place === "southeast");
    await wheel(necrozma.entity);
    check("the wheel's Ultra Burst: Ultra Necrozma, with Neuroforce, untradeable", formOf(necrozma.entity) === "ultra-fusion" && necrozma.entity.getDynamicProperty("cobblemon:ability") === "neuroforce"
          && necrozma.entity.getDynamicProperty("cobblemon:tradeable") === false, formOf(necrozma.entity));
    H.apiEmit("pokemon.held_item_changed", { player: p.id, entity: necrozma.entity.id, old: ULTRA_Z, new: null }); await settle();
    check("taking its Ultranecrozium Z (pokemon.held_item_changed) turns it back to Dusk Mane", formOf(necrozma.entity) === "dusk-fusion" && necrozma.entity.getDynamicProperty("cobblemon:ability") === "prismarmor"
          && necrozma.entity.getDynamicProperty("cobblemon:tradeable") === undefined, formOf(necrozma.entity));
    trainer(null);
    await wheel(necrozma.entity);
    check("not without the Z-Ring", formOf(necrozma.entity) === "dusk-fusion");

    let ids = 0;
    const fight = (f, player) => battle(f, mon("Snorlax", { level: 50 }), { player, apiId: `ultra@${++ids}`, log: [] });
    const f = owned("Necrozma", "dusk-fusion"), b = fight(f, trainer(null, RING));
    f.held = ULTRA_Z; f.moves = [move("photongeyser")];
    const offer = await M.apiGimmicks(b, f);
    check("in battle: Ultra Burst may be chosen", offer.ultra === true, JSON.stringify(offer));
    check("before it, the Ultranecrozium Z gives Photon Geyser no Z-Move (Light That Burns the Sky is Ultra Necrozma's)", !M.offeredZ(offer, f.moves[0]), JSON.stringify(offer.zmove));
    await M.apiBeforeMoves(b, [{ f, gimmick: "ultra", move: f.moves[0] }]); flush();
    check("Ultra Burst: the form for the battle, Neuroforce, and Cobblemon's line", f.form === "ultra-fusion" && f.ability === "neuroforce"
          && b.log.some((l) => l.replace(/§./g, "") === `${f.info.name.replace(/ \(.*\)$/, "")} has regained its true power through Ultra Burst!`), `${f.form} ${f.ability} ${b.log.join(" | ")}`);
    b.turn++;
    const after = await M.apiGimmicks(b, f);
    check("then Photon Geyser becomes Light That Burns the Sky", M.offeredZ(after, f.moves[0])?.id === "lightthatburnsthesky", JSON.stringify(after.zmove));
    check("once a battle", !after.ultra);
    const g = owned("Necrozma", "dusk-fusion"), c = fight(g, trainer(null));
    g.held = ULTRA_Z;
    check("not without a Z-Ring", !(await M.apiGimmicks(c, g)).ultra);
    const plain = owned("Necrozma"), d = fight(plain, trainer(null, RING));
    plain.held = ULTRA_Z;
    check("not unfused", !(await M.apiGimmicks(d, plain)).ultra);
}

// the packs
check("the four items in the behaviour pack, one to a stack, used in the air", ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => {
    const c = json(BP, `items/mega_showdown/${n}.json`)["minecraft:item"].components;
    return c["minecraft:max_stack_size"] === 1 && c["minecraft:use_modifiers"];
}));
check("their recipes", ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => has(BP, `recipes/mega_showdown_${n}.json`) || has(BP, `recipes/${n}.json`)));
check("the effects' particles and the ash", ["kyurem_b_effect", "kyurem_w_effect", "kyurem_buildup", "prismfusion", "prismfusion_ring", "ultraburst", "ultraburst_icon", "msd_ash"]
      .every((n) => has(RP, `particles/${n}.particle.json`)));
const sounds = Object.assign({}, ...RP.map((b) => new URL("sounds/sound_definitions.json", b)).filter((u) => existsSync(u)).map((u) => JSON.parse(readFileSync(u, "utf-8")).sound_definitions).reverse());
check("the fusion sounds", sounds["mega_showdown.kyurem_fusion"] && sounds["mega_showdown.prismfusion"]);
check("the Ultra Burst gimmick button in each place, and the wheel's Ultra Burst icon",
      ["gimmick", "gimmick2", "gimmick3"].every((p) => has(RP, `textures/ui/cobblemon/battle/${p}_ultra.png`) && has(RP, `textures/ui/cobblemon/battle/${p}_ultra_on.png`))
      && has(RP, "textures/ui/cobblemon/interact/southeast_ultra.png") && has(RP, "textures/ui/cobblemon/interact/southeast_ultra_off.png"));

// leave the shared party and the world as found, for the files run after this one
clearParty();
world.getEntity = () => undefined;
