// scripts/zmoves.js, Mega Showdown's Z-Moves: who may use one (a Z-Ring carried and a Z-Crystal held, once a side a
// battle), which move becomes which (a type's damaging moves its Z-Move at the move's Z power, its status moves their Z
// version with a Z effect first, a signature crystal's one move its species' own Z-Move), through Protect for a quarter,
// through Taunt, and a crystal no move can take; then the items, the Pedestal, the structures and the move screen
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle, move, check, flush, mod } from "../harness.mjs";

const Z = await mod("zmoves.js"), { Z_CRYSTALS, Z_RINGS, Z_MOVES, PEDESTAL_STOCK } = await mod("zmove_data.js");
const I = await mod("items.js");
const BP = new URL("../../../development_behavior_packs/cobblemon/", import.meta.url), RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
const json = (base, path) => JSON.parse(readFileSync(new URL(path, base), "utf-8"));

// a player carrying these items (the inventory hasZRing looks through)
function trainer(items) {
    const container = { size: 36, getItem: (i) => (items[i] ? { typeId: items[i] } : undefined) };
    return { id: "player", name: "Tester", isValid: true, sendMessage() { }, playSound() { },
             getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
}
const RING = "mega_showdown:z_ring", FIRIUM = "mega_showdown:firium_z";
const holding = (f, item) => { f.held = item; return f; };

// the data port.py made
check("the pack carries the type crystals and Z-Rings", ["fire", "water", "normal", "fairy"].every((t) => Object.values(Z_CRYSTALS).some((c) => c.type === t)) && Z_RINGS.includes(RING) && Z_RINGS.length === 15, Z_RINGS.length);
check("a signature crystal for a species the pack has: Pikanium Z, Volt Tackle into Catastropika, for Pikachu and (Mega Showdown's own list) the Alola-bias one",
    JSON.stringify(Z_CRYSTALS["mega_showdown:pikanium_z"]) === JSON.stringify({ from: "volttackle", move: "catastropika", users: { "cobblemon:p0025_pikachu": [null, "region-bias-alola"] } }), JSON.stringify(Z_CRYSTALS["mega_showdown:pikanium_z"]));
check("Aloraichium Z is Alolan Raichu's alone", JSON.stringify(Z_CRYSTALS["mega_showdown:aloraichium_z"]?.users) === JSON.stringify({ "cobblemon:p0026_raichu": ["alolan"] }), JSON.stringify(Z_CRYSTALS["mega_showdown:aloraichium_z"]));
check("Lycanium Z serves every Lycanroc form", JSON.stringify(Z_CRYSTALS["mega_showdown:lycanium_z"]?.users?.["cobblemon:p0745_lycanroc"]?.slice().sort()) === JSON.stringify(["dusk-form", "midnight-form", null].sort()));
check("no crystal for a species the pack lacks (Tapu Koko)", !Z_CRYSTALS["mega_showdown:tapunium_z"]);
check("Lunalium Z, with Lunala from Mega Showdown: Lunala's and Dawn Wings Necrozma's", JSON.stringify(Z_CRYSTALS["mega_showdown:lunalium_z"]?.users) === JSON.stringify({ "cobblemon:p0792_lunala": [null], "cobblemon:p0800_necrozma": ["dawn-fusion"] }),
    JSON.stringify(Z_CRYSTALS["mega_showdown:lunalium_z"]));
check("each type's Z-Move is in the move table, a Z-Move", Object.values(Z_MOVES).length === 18 && Object.values(Z_MOVES).every((id) => D.MOVES[id]?.isZ), Object.values(Z_MOVES).filter((id) => !D.MOVES[id]?.isZ).join());
check("Z power by the move's power (dex-moves.ts): Tackle 100, Flamethrower 175, Close Combat 190, Bullet Seed thrice over 140, Seismic Toss 100",
    D.MOVES.tackle.zPower === 100 && D.MOVES.flamethrower.zPower === 175 && D.MOVES.closecombat.zPower === 190 && D.MOVES.bulletseed.zPower === 140 && D.MOVES.seismictoss.zPower === 100,
    ["tackle", "flamethrower", "closecombat", "bulletseed", "seismictoss"].map((m) => D.MOVES[m].zPower).join());
check("a move's own zMove power wins (Weather Ball 160)", D.MOVES.weatherball.zPower === 160, D.MOVES.weatherball.zPower);
check("a status move carries its Z effect: Will-O-Wisp +1 Attack, Swords Dance clears drops, Recover too, Memento heals the next one in",
    JSON.stringify(D.MOVES.willowisp.zBoost) === '{"atk":1}' && D.MOVES.swordsdance.zEffect === "clearnegativeboost" && D.MOVES.memento.zEffect === "healreplacement",
    `${JSON.stringify(D.MOVES.willowisp.zBoost)} ${D.MOVES.swordsdance.zEffect} ${D.MOVES.memento.zEffect}`);
check("a Z-Move has no Z power of its own", D.MOVES.infernooverdrive.zPower === undefined && D.MOVES.catastropika.isZ === "pikaniumz");

{
    const f = holding(mon("Charizard", { level: 50, moves: ["flamethrower", "willowisp", "airslash", "dragonclaw"] }), FIRIUM), b = battle(f, mon("Snorlax", { level: 50 }), { player: trainer([]) });
    check("no Z-Ring, no Z-Move", !Z.canZMove(b, f));
    b.player = trainer([null, "minecraft:stick", RING]);
    check("a Z-Ring anywhere in the inventory and Firium Z held: Charizard may use a Z-Move", Z.canZMove(b, f));
    check("Air Slash and Dragon Claw have none with Firium Z", !Z.zMoveFor(f, f.moves[2]) && !Z.zMoveFor(f, f.moves[3]));
    const z = Z.zMoveFor(f, f.moves[0]);
    check("Flamethrower becomes Inferno Overdrive: Special, 175, its priority", z.id === "infernooverdrive" && z.category === "Special" && z.power === 175 && z.priority === 0 && z.zPowered, JSON.stringify({ id: z.id, c: z.category, p: z.power }));
    const left = f.moves[0].left;
    z.left -= 1;
    check("a Z-Move spends its base move's PP", f.moves[0].left === left - 1);
    const wisp = Z.zMoveFor(f, f.moves[1]);
    check("Will-O-Wisp stays itself as Z-Will-O-Wisp", wisp.id === "willowisp" && wisp.name === "Z-Will-O-Wisp" && wisp.zStatus);
    const foe = b.foe, hp = foe.hp;
    Z.zPower(b, f);
    M.useMove(b, f, foe, Z.zMoveFor(f, f.moves[0])); flush();
    check("Inferno Overdrive hits, with Cobblemon's Z-Power line first", foe.hp < hp && b.log.some((l) => l.includes("Charizard surrounded itself with its Z-Power!")), b.log.join(" / "));
    check("once a battle: no second Z-Move", !Z.canZMove(b, f));
}
{
    // Z-Will-O-Wisp: +1 Attack from the Z-Power, then the burn, and through Taunt
    const f = holding(mon("Charizard", { level: 50, moves: ["willowisp"] }), FIRIUM), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    f.taunt = 3;
    // a low roll: Will-O-Wisp's 85 accuracy would miss one run in seven
    const random = Math.random; Math.random = () => 0.01;
    try { M.useMove(b, f, foe, Z.zMoveFor(f, f.moves[0])); flush(); } finally { Math.random = random; }
    check("a Z status move goes through Taunt, its Z effect first: +1 Attack", f.stages.atk === 1 && b.log.some((l) => l.includes("Charizard boosted its Attack using its Z-Power!")), b.log.join(" / "));
    check("and the move itself still works", foe.status === "brn", foe.status);
}
{
    // Z-Swords Dance: the drops cleared, then +2
    const f = holding(mon("Lucario", { level: 50, moves: ["swordsdance"] }), "mega_showdown:normalium_z"), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    f.stages.def = -2; f.stages.spe = -1;
    M.useMove(b, f, foe, Z.zMoveFor(f, f.moves[0])); flush();
    check("Z-Swords Dance clears the drops and raises Attack", f.stages.def === 0 && f.stages.spe === 0 && f.stages.atk === 2 && b.log.some((l) => l.includes("returned its decreased stats to normal using its Z-Power")), b.log.join(" / "));
}
{
    // a Z-Move through Protect: a quarter of the damage, Cobblemon's zbroken line
    const random = Math.random; Math.random = () => 0.5;
    try {
        const hit = (protect) => {
            const f = holding(mon("Charizard", { level: 50, moves: ["flamethrower"] }), FIRIUM), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
            if (protect) foe.protected = { turn: b.turn, kind: "protect" };
            const hp = foe.hp;
            M.useMove(b, f, foe, Z.zMoveFor(f, f.moves[0])); flush();
            return [hp - foe.hp, b.log];
        };
        const [full] = hit(false), [quarter, log] = hit(true);
        check("through Protect for a quarter", quarter > 0 && Math.abs(quarter - full / 4) <= 2 && log.some((l) => l.includes("couldn't fully protect itself")), `${quarter} of ${full}`);
    } finally { Math.random = random; }
}
{
    // the signature crystals: the species and the form, the one move
    const pika = holding(mon("Pikachu", { level: 50, moves: ["volttackle", "thunderbolt"] }), "mega_showdown:pikanium_z"), b = battle(pika, mon("Snorlax"), { player: trainer([RING]) });
    const cat = Z.zMoveFor(pika, pika.moves[0]);
    check("Pikachu's Volt Tackle becomes Catastropika at its own 210", cat?.id === "catastropika" && cat.power === 210 && Z.canZMove(b, pika), JSON.stringify(cat && { id: cat.id, p: cat.power }));
    check("its Thunderbolt does not", !Z.zMoveFor(pika, pika.moves[1]));
    const raichu = holding(mon("Raichu", { level: 50, moves: ["thunderbolt"] }), "mega_showdown:aloraichium_z");
    check("a Kantonian Raichu cannot use Aloraichium Z", !Z.canZMove(battle(raichu, mon("Snorlax"), { player: trainer([RING]) }), raichu));
    raichu.form = "alolan";
    check("an Alolan one turns Thunderbolt into Stoked Sparksurfer", Z.zMoveFor(raichu, raichu.moves[0])?.id === "stokedsparksurfer");
    const other = holding(mon("Snorlax", { level: 50, moves: ["volttackle"] }), "mega_showdown:pikanium_z");
    check("nor does another species holding Pikanium Z", !Z.zMoveFor(other, other.moves[0]));
    // Genesis Supernova leaves Psychic Terrain
    const mew = holding(mon("Mew", { level: 50, moves: ["psychic"] }), "mega_showdown:mewnium_z"), foe = mon("Snorlax", { level: 50 }), mb = battle(mew, foe, { player: trainer([RING]) });
    M.useMove(mb, mew, foe, Z.zMoveFor(mew, mew.moves[0])); flush();
    check("Mew's Genesis Supernova sets Psychic Terrain", M.terrainOf(mb) === "psychic", M.terrainOf(mb));
}
{
    // Z-Memento: the one sent out next is healed in full
    const f = holding(mon("Gengar", { level: 50, moves: ["memento"] }), "mega_showdown:darkinium_z"), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    M.useMove(b, f, foe, Z.zMoveFor(f, f.moves[0])); flush();
    const next = mon("Pikachu", { level: 50, hp: 0.25 });
    next.sideKey = f.sideKey;
    b.ally = next; M.enter(b, next, foe); flush();
    check("Z-Memento: the Pokemon coming in is healed in full", next.hp === next.stats.hp && b.log.some((l) => l.includes("HP was restored by the Z-Power")), `${next.hp}/${next.stats.hp}`);
}
{
    // a Z-Crystal stays where it is: Knock Off, Trick and Thief cannot take it
    const f = holding(mon("Charizard", { level: 50 }), FIRIUM), thief = mon("Sneasel", { level: 50, held: "leftovers" }), b = battle(thief, f);
    M.useMove(b, thief, f, move("knockoff")); flush();
    M.useMove(b, thief, f, move("trick")); flush();
    thief.held = null;
    M.useMove(b, thief, f, move("thief")); flush();
    check("Knock Off, Trick and Thief leave a Z-Crystal held", f.held === FIRIUM && !thief.held, `${f.held} ${thief.held}`);
}
{
    // Dynamaxed, no Z-Move
    const f = holding(mon("Charizard", { level: 50, moves: ["flamethrower"] }), FIRIUM), b = battle(f, mon("Snorlax"), { player: trainer([RING]) });
    f.dmax = { turns: 0 };
    check("a Dynamaxed Pokemon cannot use a Z-Move", !Z.canZMove(b, f));
}

// the items, the Pedestal and where the Z items come from
check("the Z items are items, Mega Showdown's tooltip as their lore", ["firium_z", "pikanium_z", "z_ring", "blank_z", "sparkling_stone_light"].every((n) => existsSync(new URL(`items/mega_showdown/${n}.json`, BP)))
    && I.TOOLTIPS["mega_showdown:firium_z"]?.join(" ").includes("Fire-type moves to Z-Moves"), I.TOOLTIPS["mega_showdown:firium_z"]);
check("a Z-Crystal is given to a Pokemon to hold, as a Mega Stone is, and a Z-Ring is not", ["firium_z", "pikanium_z", "aloraichium_z"].every((n) => I.HELD_ITEMS.includes(`mega_showdown:${n}`)) && !I.HELD_ITEMS.includes("mega_showdown:z_ring"));
check("a Z-Ring stacks to one", json(BP, "items/mega_showdown/z_ring.json")["minecraft:item"].components["minecraft:max_stack_size"] === 1);
check("Firium Z is crafted from Blank Z and four Fire Gems", (() => { const r = json(BP, "recipes/mega_showdown_firium_z.json")["minecraft:recipe_shaped"]; return r.key.l.item === "mega_showdown:blank_z" && r.key.f.item === "cobblemon:fire_gem" && r.result.item === FIRIUM; })());
check("the Z-Ring from the light Sparkling Stone", json(BP, "recipes/mega_showdown_z_ring.json")["minecraft:recipe_shaped"].key.S.item === "mega_showdown:sparkling_stone_light");
check("the Pedestal is a block with its stock state, and craftable", (() => { const b = json(BP, "blocks/pedestal.json")["minecraft:block"]; return b.description.states["mega_showdown:stock"].length === PEDESTAL_STOCK.length + 1 && b.components["mega_showdown:pedestal"]; })()
    && existsSync(new URL("recipes/mega_showdown_pedestal.json", BP)));
check("the observatory's Pedestal holds Blank Z", PEDESTAL_STOCK.includes("mega_showdown:blank_z"));
check("the archaeological site's suspicious sand gives the Sparkling Stones", JSON.stringify(json(BP, "loot_tables/mega_showdown/archaeological_site/archaeological_site_rare.json")).includes("mega_showdown:sparkling_stone_dark"));
check("both sites are placed in their biomes", ["archaeological_site", "observatory"].every((n) => existsSync(new URL(`feature_rules/mega_showdown_${n}_rule.json`, BP)) && existsSync(new URL(`structures/cobblemon/mega_showdown_${n}_0.mcstructure`, BP))));
check("the move screen has the Z-Power button in each of three places", ["gimmick", "gimmick2", "gimmick3"].every((p) => existsSync(new URL(`textures/ui/cobblemon/battle/${p}_zmove.png`, RP)) && existsSync(new URL(`textures/ui/cobblemon/battle/${p}_mega_on.png`, RP))));
check("and the Z-Move's particle and sound", existsSync(new URL("particles/z_moves.particle.json", RP)) && existsSync(new URL("sounds/mega_showdown/z_move.ogg", RP)));
