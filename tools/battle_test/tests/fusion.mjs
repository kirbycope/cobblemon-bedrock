// scripts/fusion.js, Mega Showdown's fusions and Ultra Burst: the items (DuFusion, SoloFusion) storing a partner, fusing it
// into Kyurem, Calyrex or Necrozma and splitting them again, with each effect's timing (Effect, MinecraftParticle,
// SnowStormParticle); Ultra Burst in battle and out of it (UltraGimmick); and what port.py built for them, the nine
// Pokemon Mega Showdown models among it
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle, move, check, flush, mod } from "../harness.mjs";
import { system } from "../stub_server.mjs";

const FU = await mod("fusion.js"), FD = await mod("fusion_data.js"), Z = await mod("zmoves.js");
const BP = new URL("../../../development_behavior_packs/cobblemon/", import.meta.url), RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
const json = (base, path) => JSON.parse(readFileSync(new URL(path, base), "utf-8"));
const has = (base, path) => existsSync(new URL(path, base));
const KYUREM = "cobblemon:p0646_kyurem", ZEKROM = "cobblemon:p0644_zekrom", NECROZMA = "cobblemon:p0800_necrozma", CALYREX = "cobblemon:p0898_calyrex";
const LOOKS = (await mod("variants.js")).VARIANT_LOOKS;
const look = (typeId, form) => LOOKS[typeId].findIndex((l) => (l[0] ?? null) === form && !l[1] && !l[2]);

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
    return f;
}
// a player holding an item (a stack with dynamic properties and a name) in slot 0, the rest of the inventory given
function trainer(hand, ...rest) {
    const props = new Map();
    const stack = hand && { typeId: hand, amount: 1, nameTag: undefined, getDynamicProperty: (k) => props.get(k),
                            setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)), getComponent: () => undefined };
    const stacks = [stack, ...rest.map((id) => ({ typeId: id, amount: 1, getComponent: () => undefined }))];
    const container = { size: 36, getItem: (i) => stacks[i], setItem: (i, s) => { stacks[i] = s; }, addItem: () => undefined };
    const bar = [], own = new Map();
    return { id: "player", name: "Tester", isValid: true, selectedSlotIndex: 0, sendMessage() { }, playSound() { }, getGameMode: () => "Survival",
             getDynamicProperty: (k) => own.get(k), setDynamicProperty: (k, v) => (v === undefined ? own.delete(k) : own.set(k, v)),
             onScreenDisplay: { setActionBar: (t) => bar.push(String(t).replace(/§./g, "")) }, bar,
             getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined), stack: () => stacks[0] };
}
const party = () => M.partyOf("player");
const clearParty = () => { party().length = 0; };

// the data port.py made
const items = FD.FUSION_ITEMS;
check("four fusion items: the DNA Splicers, Reins of Unity, N-Lunarizer and N-Solarizer",
      ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => items[`mega_showdown:${n}`]), Object.keys(items));
check("the DNA Splicers fuse Zekrom into Black Kyurem and Reshiram into White Kyurem",
      items["mega_showdown:dna_splicer"].main === KYUREM && items["mega_showdown:dna_splicer"].parts[ZEKROM]?.[0] === "black-fusion"
      && items["mega_showdown:dna_splicer"].parts["cobblemon:p0643_reshiram"]?.[0] === "white-fusion");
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

// the nine Pokemon, their forms and abilities
for (const id of ["0643_reshiram", "0644_zekrom", "0646_kyurem", "0791_solgaleo", "0792_lunala", "0800_necrozma", "0896_glastrier", "0897_spectrier", "0898_calyrex"])
    check(`${id} is in the pack: species, behaviour and client entity`, D.POKEMON[`cobblemon:p${id}`] && has(BP, `entities/${id}.behavior.json`) && has(RP, `entity/${id}.entity.json`));
check("Kyurem's looks: base, White and Black", look(KYUREM, null) >= 0 && look(KYUREM, "white-fusion") > 0 && look(KYUREM, "black-fusion") > 0);
check("Necrozma's: Dusk Mane, Dawn Wings and Ultra", ["dusk-fusion", "dawn-fusion", "ultra-fusion"].every((f) => look(NECROZMA, f) > 0));
check("Calyrex's: Ice Rider and Shadow Rider", ["ice-rider", "shadow-rider"].every((f) => look(CALYREX, f) > 0));
check("Black Kyurem's ability is Teravolt, Ultra Necrozma's Neuroforce, Shadow Rider's As One",
      M.formInfo(KYUREM, look(KYUREM, "black-fusion")).abilities?.[0] === "teravolt" && M.formInfo(NECROZMA, look(NECROZMA, "ultra-fusion")).abilities?.[0] === "neuroforce"
      && M.formInfo(CALYREX, look(CALYREX, "shadow-rider")).abilities?.[0] === "asonespectrier");
check("Black Kyurem's stats: 170 Attack", M.formInfo(KYUREM, look(KYUREM, "black-fusion")).stats?.atk === 170 || M.formInfo(KYUREM, look(KYUREM, "black-fusion")).baseStats?.atk === 170,
      JSON.stringify(M.formInfo(KYUREM, look(KYUREM, "black-fusion")).stats ?? M.formInfo(KYUREM, look(KYUREM, "black-fusion")).baseStats));

// storing, fusing and splitting with the DNA Splicers
{
    clearParty();
    const DNA = "mega_showdown:dna_splicer", p = trainer(DNA);
    const zekrom = owned("Zekrom"), kyurem = owned("Kyurem", null, { "cobblemon:ability": "pressure" });
    FU.useOn(p, zekrom.entity, DNA);
    const stored = JSON.parse(p.stack().getDynamicProperty("mega_showdown:pokemon") ?? "null");
    check("used on your Zekrom: it leaves the party for the item, which is Charged", party().length === 1 && stored?.rec?.t === ZEKROM && stored.owner === "player"
          && p.stack().nameTag === "DNA Splicers (Charged)", `${party().length} ${p.stack().nameTag}`);
    FU.useOn(p, kyurem.entity, DNA);
    check("used on Kyurem: it holds Zekrom, cannot be traded, and the item is Inactive and empty",
          JSON.parse(kyurem.entity.getDynamicProperty("mega_showdown:fusion_pokemon")).t === ZEKROM && kyurem.entity.getDynamicProperty("cobblemon:tradeable") === false
          && p.stack().nameTag === "DNA Splicers (Inactive)" && !p.stack().getDynamicProperty("mega_showdown:pokemon"));
    check("its form waits for the effect", FU.formOf(kyurem.entity) === null && kyurem.entity.getDynamicProperty("mega_showdown:form_changing") === true);
    flush();
    check("then it is Black Kyurem, Pressure turned Teravolt, and its party record follows",
          FU.formOf(kyurem.entity) === "black-fusion" && kyurem.entity.getDynamicProperty("cobblemon:ability") === "teravolt"
          && party()[0].rec.v === look(KYUREM, "black-fusion") && !kyurem.entity.getDynamicProperty("mega_showdown:form_changing"), FU.formOf(kyurem.entity));
    const reshiram = owned("Reshiram");
    p.stack().setDynamicProperty("mega_showdown:pokemon", JSON.stringify({ rec: { t: "cobblemon:p0643_reshiram", v: 0, k: {} }, owner: "player" }));
    FU.useOn(p, kyurem.entity, DNA);
    check("a fused Kyurem with a Pokemon in the item: Already fused!", p.bar.at(-1) === "Already fused!" && FU.formOf(kyurem.entity) === "black-fusion", p.bar.at(-1));
    p.stack().setDynamicProperty("mega_showdown:pokemon", undefined);
    const before = party().length;
    FU.useOn(p, kyurem.entity, DNA);
    flush();
    check("used on Black Kyurem with the item empty: Zekrom comes back and Kyurem is itself again, with Pressure",
          party().length === before + 1 && party().at(-1).rec.t === ZEKROM && FU.formOf(kyurem.entity) === null
          && kyurem.entity.getDynamicProperty("cobblemon:ability") === "pressure" && !kyurem.entity.getDynamicProperty("mega_showdown:fusion_pokemon")
          && kyurem.entity.getDynamicProperty("cobblemon:tradeable") === undefined, `${FU.formOf(kyurem.entity)} ${kyurem.entity.getDynamicProperty("cobblemon:ability")}`);
    FU.noteEntityUse(p);
    FU.useOn(p, reshiram.entity, DNA);
    const n = party().length;
    FU.useInAir(p, DNA);
    check("the air use Bedrock fires for the same press, once Reshiram has left the crosshair, leaves it in the item",
          party().length === n && !!p.stack().getDynamicProperty("mega_showdown:pokemon"));
    system.currentTick += 11;
    FU.useInAir(p, DNA);
    check("used in the air with Reshiram in it: Reshiram comes back", party().length === n + 1 && party().at(-1).rec.t === "cobblemon:p0643_reshiram" && !p.stack().getDynamicProperty("mega_showdown:pokemon"));
    p.stack().setDynamicProperty("mega_showdown:pokemon", JSON.stringify({ rec: { t: ZEKROM, v: 0, k: { "cobblemon:tradeable": false } }, owner: "someone else" }));
    FU.useInAir(p, DNA);
    check("but someone else's fused Pokemon stays in the item", !!p.stack().getDynamicProperty("mega_showdown:pokemon") && p.bar.at(-1)?.startsWith("Pokémon cannot be traded"), p.bar.at(-1));
    const wild = mon("Zekrom", { level: 50 }), q = trainer(DNA);
    FU.useOn(q, wild.entity, DNA);
    check("a Pokemon that is not yours is left alone", !q.stack().getDynamicProperty("mega_showdown:pokemon"));
}

// the Reins of Unity: Calyrex changes at once (a vanilla effect has no wait)
{
    clearParty();
    const REINS = "mega_showdown:reins_of_unity", p = trainer(REINS), spectrier = owned("Spectrier"), calyrex = owned("Calyrex", null, { "cobblemon:ability": "unnerve" });
    FU.useOn(p, spectrier.entity, REINS); FU.useOn(p, calyrex.entity, REINS);
    check("Spectrier into Calyrex: Shadow Rider at once, with As One", FU.formOf(calyrex.entity) === "shadow-rider" && calyrex.entity.getDynamicProperty("cobblemon:ability") === "asonespectrier",
          `${FU.formOf(calyrex.entity)} ${calyrex.entity.getDynamicProperty("cobblemon:ability")}`);
}

// Ultra Burst
{
    clearParty();
    const RING = [...(await mod("zmove_data.js")).Z_RINGS][0];
    const p = trainer(null, RING), necrozma = owned("Necrozma", "dusk-fusion", { "cobblemon:held": "mega_showdown:ultranecrozium_z", "cobblemon:ability": "prismarmor" });
    check("out of battle: a Dusk Mane Necrozma holding the Ultranecrozium Z, its trainer with a Z-Ring, may Ultra Burst", FU.canUltraBurst(necrozma.entity, p) && FU.wheelOption(p, necrozma.entity)?.on);
    check("not without the Z-Ring", !FU.canUltraBurst(necrozma.entity, trainer(null)));
    check("the wheel shows the option on any Necrozma and on no other Pokemon", !!FU.wheelOption(p, owned("Necrozma").entity) && !FU.wheelOption(p, owned("Kyurem").entity));
    FU.ultraToggle(p, necrozma.entity); flush();
    check("the wheel's Ultra Burst: Ultra Necrozma, with Neuroforce, untradeable", FU.formOf(necrozma.entity) === "ultra-fusion" && necrozma.entity.getDynamicProperty("cobblemon:ability") === "neuroforce"
          && necrozma.entity.getDynamicProperty("cobblemon:tradeable") === false, FU.formOf(necrozma.entity));
    FU.heldTaken(p, necrozma.entity, "mega_showdown:ultranecrozium_z"); flush();
    check("taking its Ultranecrozium Z turns it back to Dusk Mane", FU.formOf(necrozma.entity) === "dusk-fusion" && necrozma.entity.getDynamicProperty("cobblemon:ability") === "prismarmor",
          FU.formOf(necrozma.entity));

    const f = owned("Necrozma", "dusk-fusion"), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer(null, RING) });
    f.held = "mega_showdown:ultranecrozium_z"; f.moves = [move("photongeyser")];
    check("in battle: Ultra Burst may be chosen", FU.canUltra(b, f));
    check("before it, the Ultranecrozium Z gives Photon Geyser no Z-Move (Light That Burns the Sky is Ultra Necrozma's)", !Z.zMoveFor(f, f.moves[0]));
    FU.ultraBurst(b, f, b.foe);
    check("Ultra Burst: the form for the battle, Neuroforce, and Cobblemon's line", f.form === "ultra-fusion" && f.ability === "neuroforce"
          && b.log.some((l) => l.replace(/§./g, "") === "Necrozma has regained its true power through Ultra Burst!"), b.log.join(" | "));
    check("then Photon Geyser becomes Light That Burns the Sky", Z.zMoveFor(f, f.moves[0])?.id === "lightthatburnsthesky", Z.zMoveFor(f, f.moves[0])?.id);
    check("once a battle", !FU.canUltra(b, f));
    const g = owned("Necrozma", "dusk-fusion"), c = battle(g, mon("Snorlax", { level: 50 }), { player: trainer(null) });
    g.held = "mega_showdown:ultranecrozium_z";
    check("not without a Z-Ring", !FU.canUltra(c, g));
    const plain = owned("Necrozma"), d = battle(plain, mon("Snorlax", { level: 50 }), { player: trainer(null, RING) });
    plain.held = "mega_showdown:ultranecrozium_z";
    check("not unfused", !FU.canUltra(d, plain));
}

// the pack
check("the four items in the behaviour pack, one to a stack, used in the air", ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => {
    const c = json(BP, `items/mega_showdown/${n}.json`)["minecraft:item"].components;
    return c["minecraft:max_stack_size"] === 1 && c["minecraft:use_modifiers"];
}));
check("their recipes", ["dna_splicer", "reins_of_unity", "n_lunarizer", "n_solarizer"].every((n) => has(BP, `recipes/mega_showdown_${n}.json`) || has(BP, `recipes/${n}.json`)));
check("the effects' particles and the ash", ["kyurem_b_effect", "kyurem_w_effect", "kyurem_buildup", "prismfusion", "prismfusion_ring", "ultraburst", "ultraburst_icon", "msd_ash"]
      .every((n) => has(RP, `particles/${n}.particle.json`)));
const sounds = json(RP, "sounds/sound_definitions.json").sound_definitions;
check("the fusion sounds", sounds["mega_showdown.kyurem_fusion"] && sounds["mega_showdown.prismfusion"]);
check("the Ultra Burst gimmick button in each place, and the wheel's Ultra Burst icon",
      ["gimmick", "gimmick2", "gimmick3"].every((p) => has(RP, `textures/ui/cobblemon/battle/${p}_ultra.png`) && has(RP, `textures/ui/cobblemon/battle/${p}_ultra_on.png`))
      && has(RP, "textures/ui/cobblemon/interact/southeast_ultra.png") && has(RP, "textures/ui/cobblemon/interact/southeast_ultra_off.png"));
