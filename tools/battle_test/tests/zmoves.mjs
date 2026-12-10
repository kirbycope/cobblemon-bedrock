// Mega Showdown's Z-Moves, in its own pack (its scripts/zmoves.js, offered through battle.gimmicks and named through
// battle.before_moves; what a Z-Move does is Cobblemon's, scripts/gimmicks.js): who may use one (a Z-Ring carried and a Z-Crystal held, once a side a
// battle), which move becomes which (a type's damaging moves its Z-Move at the move's Z power, its status moves their Z
// version with a Z effect first, a signature crystal's one move its species' own Z-Move), through Protect for a quarter,
// through Taunt, and a crystal no move can take; then the items, the Pedestal, the structures and the move screen
import { readFileSync, existsSync } from "node:fs";
import { M, D, mon, battle as plainBattle, move, check, flush, mod, addonMod, startAddon } from "../harness.mjs";
import { world } from "@minecraft/server";

await startAddon("mega_showdown");
const { Z_CRYSTALS, Z_RINGS, Z_MOVES, PEDESTAL_STOCK } = await addonMod("mega_showdown", "zmove_data.js");
const I = await mod("items.js");
// a file of the add-on's packs, or of Cobblemon's when the add-on's has none there (Cobblemon EX composes them into one)
const packs = (kind) => ["mega_showdown", "cobblemon"].map((p) => new URL(`../../../development_${kind}_packs/${p}/`, import.meta.url));
const BP = packs("behavior"), RP = packs("resource");
const where = (bases, path) => bases.map((b) => new URL(path, b)).find((u) => existsSync(u)) ?? new URL(path, bases[0]);
const json = (bases, path) => JSON.parse(readFileSync(where(bases, path), "utf-8"));
const has = (bases, path) => existsSync(where(bases, path));

// a player carrying these items (the inventory hasZRing looks through), the one the add-on finds by id
function trainer(items) {
    const container = { size: 36, getItem: (i) => (items[i] ? { typeId: items[i] } : undefined) };
    const p = { id: `player-${Math.random()}`, name: "Tester", isValid: true, sendMessage() { }, playSound() { },
                getComponent: (c) => (c === "minecraft:inventory" ? { container } : undefined) };
    world.getPlayers = () => [p]; world.getAllPlayers = () => [p];
    return p;
}
let ids = 0;
const battle = (f, foe, extra = {}) => plainBattle(f, foe, { apiId: `z@${++ids}`, ...extra });
// the Z-Power button's offer for the Pokemon, and the Z-Move it makes of a move (null for none)
const offer = (b, f) => M.apiGimmicks(b, f);
const zFor = async (b, f, m) => M.offeredZ(await offer(b, f), m);
// picking the Z-Power with a move: the add-on's line, and the move the core will use in its place
const pickZ = async (b, f, m) => { await M.apiBeforeMoves(b, [{ f, gimmick: "zmove", move: m }]); flush(); return b.zNext?.get(f)?.move; };
const RING = "mega_showdown:z_ring", FIRIUM = "mega_showdown:firium_z";
const holding = (f, item) => { f.held = item; return f; };

// the data port.py made
check("the pack carries the type crystals and Z-Rings", ["fire", "water", "normal", "fairy"].every((t) => Object.values(Z_CRYSTALS).some((c) => c.type === t)) && Z_RINGS.includes(RING) && Z_RINGS.length === 15, Z_RINGS.length);
check("a signature crystal for a species the pack has: Pikanium Z, Volt Tackle into Catastropika, for Pikachu and (Mega Showdown's own list) the Alola-bias one",
    JSON.stringify(Z_CRYSTALS["mega_showdown:pikanium_z"]) === JSON.stringify({ from: "volttackle", move: "catastropika", users: { "cobblemon:p0025_pikachu": [null, "region-bias-alola"] } }), JSON.stringify(Z_CRYSTALS["mega_showdown:pikanium_z"]));
check("Aloraichium Z is Alolan Raichu's alone", JSON.stringify(Z_CRYSTALS["mega_showdown:aloraichium_z"]?.users) === JSON.stringify({ "cobblemon:p0026_raichu": ["alolan"] }), JSON.stringify(Z_CRYSTALS["mega_showdown:aloraichium_z"]));
check("Lycanium Z serves every Lycanroc form", JSON.stringify(Z_CRYSTALS["mega_showdown:lycanium_z"]?.users?.["cobblemon:p0745_lycanroc"]?.slice().sort()) === JSON.stringify(["dusk-form", "midnight-form", null].sort()));
// the Tapus are Mega Showdown's own Pokemon since 9 Dec 2026; Marshadow is MissingMons', which Mega Showdown's run lacks
check("Tapunium Z, with the Tapus from Mega Showdown: all four may use it", ["tapukoko", "tapulele", "tapubulu", "tapufini"].every((t) => Object.keys(Z_CRYSTALS["mega_showdown:tapunium_z"]?.users ?? {}).some((id) => id.endsWith(`_${t}`))),
    JSON.stringify(Z_CRYSTALS["mega_showdown:tapunium_z"]));
check("no crystal for a species the pack lacks (Marshadow)", !Z_CRYSTALS["mega_showdown:marshadium_z"]);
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
    check("no Z-Ring, no Z-Move", !(await offer(b, f)).zmove);
    b.player = trainer([null, "minecraft:stick", RING]); b.turn++;
    check("a Z-Ring anywhere in the inventory and Firium Z held: Charizard is offered the Z-Power", !!(await offer(b, f)).zmove);
    check("Air Slash and Dragon Claw have none with Firium Z", !(await zFor(b, f, f.moves[2])) && !(await zFor(b, f, f.moves[3])));
    const z = await zFor(b, f, f.moves[0]);
    check("Flamethrower becomes Inferno Overdrive: Special, 175, its priority", z.id === "infernooverdrive" && z.category === "Special" && z.power === 175 && z.priority === 0 && z.zPowered, JSON.stringify({ id: z.id, c: z.category, p: z.power }));
    const left = f.moves[0].left;
    z.left -= 1;
    check("a Z-Move spends its base move's PP", f.moves[0].left === left - 1);
    const wisp = await zFor(b, f, f.moves[1]);
    check("Will-O-Wisp stays itself as Z-Will-O-Wisp", wisp.id === "willowisp" && wisp.name === "Z-Will-O-Wisp" && wisp.zStatus);
    const foe = b.foe, hp = foe.hp;
    check("the Z-Move picked is named for the move step", await pickZ(b, f, f.moves[0]) === "infernooverdrive");
    M.useMove(b, f, foe, await zFor(b, f, f.moves[0])); flush();
    check("Inferno Overdrive hits, with Cobblemon's Z-Power line first", foe.hp < hp && b.log.some((l) => l.includes("Charizard surrounded itself with its Z-Power!")), b.log.join(" / "));
    b.turn++;
    check("once a battle: no second Z-Move", !(await offer(b, f)).zmove);
}
{
    // Z-Will-O-Wisp: +1 Attack from the Z-Power, then the burn, and through Taunt
    const f = holding(mon("Charizard", { level: 50, moves: ["willowisp"] }), FIRIUM), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    f.taunt = 3;
    // a low roll: Will-O-Wisp's 85 accuracy would miss one run in seven
    const random = Math.random; Math.random = () => 0.01;
    const z = await zFor(b, f, f.moves[0]);
    try { M.useMove(b, f, foe, z); flush(); } finally { Math.random = random; }
    check("a Z status move goes through Taunt, its Z effect first: +1 Attack", f.stages.atk === 1 && b.log.some((l) => l.includes("Charizard boosted its Attack using its Z-Power!")), b.log.join(" / "));
    check("and the move itself still works", foe.status === "brn", foe.status);
}
{
    // Z-Swords Dance: the drops cleared, then +2
    const f = holding(mon("Lucario", { level: 50, moves: ["swordsdance"] }), "mega_showdown:normalium_z"), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    f.stages.def = -2; f.stages.spe = -1;
    M.useMove(b, f, foe, await zFor(b, f, f.moves[0])); flush();
    check("Z-Swords Dance clears the drops and raises Attack", f.stages.def === 0 && f.stages.spe === 0 && f.stages.atk === 2 && b.log.some((l) => l.includes("returned its decreased stats to normal using its Z-Power")), b.log.join(" / "));
}
{
    // a Z-Move through Protect: a quarter of the damage, Cobblemon's zbroken line
    const random = Math.random; Math.random = () => 0.5;
    try {
        const hit = async (protect) => {
            const f = holding(mon("Charizard", { level: 50, moves: ["flamethrower"] }), FIRIUM), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
            if (protect) foe.protected = { turn: b.turn, kind: "protect" };
            const hp = foe.hp, z = await zFor(b, f, f.moves[0]);
            M.useMove(b, f, foe, z); flush();
            return [hp - foe.hp, b.log];
        };
        const [full] = await hit(false), [quarter, log] = await hit(true);
        check("through Protect for a quarter", quarter > 0 && Math.abs(quarter - full / 4) <= 2 && log.some((l) => l.includes("couldn't fully protect itself")), `${quarter} of ${full}`);
    } finally { Math.random = random; }
}
{
    // the signature crystals: the species and the form, the one move
    const pika = holding(mon("Pikachu", { level: 50, moves: ["volttackle", "thunderbolt"] }), "mega_showdown:pikanium_z"), b = battle(pika, mon("Snorlax"), { player: trainer([RING]) });
    const cat = await zFor(b, pika, pika.moves[0]);
    check("Pikachu's Volt Tackle becomes Catastropika at its own 210", cat?.id === "catastropika" && cat.power === 210, JSON.stringify(cat && { id: cat.id, p: cat.power }));
    check("its Thunderbolt does not", !(await zFor(b, pika, pika.moves[1])));
    const raichu = holding(mon("Raichu", { level: 50, moves: ["thunderbolt"] }), "mega_showdown:aloraichium_z"), rb = battle(raichu, mon("Snorlax"), { player: trainer([RING]) });
    check("a Kantonian Raichu cannot use Aloraichium Z", !(await offer(rb, raichu)).zmove);
    // an Alolan Raichu: its look is Alolan (the view's form is the look's), as is its battle form
    const alola = (await mod("variants.js")).VARIANT_LOOKS[raichu.entity.typeId].findIndex((l) => l[0] === "alolan" && !l[1] && !l[2]);
    raichu.entity.getComponent = (c) => (c === "minecraft:variant" ? { value: alola } : undefined);
    raichu.form = "alolan"; rb.turn++;
    check("an Alolan one turns Thunderbolt into Stoked Sparksurfer", (await zFor(rb, raichu, raichu.moves[0]))?.id === "stokedsparksurfer");
    const other = holding(mon("Snorlax", { level: 50, moves: ["volttackle"] }), "mega_showdown:pikanium_z");
    check("nor does another species holding Pikanium Z", !(await zFor(battle(other, mon("Snorlax"), { player: trainer([RING]) }), other, other.moves[0])));
    // Genesis Supernova leaves Psychic Terrain
    const mew = holding(mon("Mew", { level: 50, moves: ["psychic"] }), "mega_showdown:mewnium_z"), foe = mon("Snorlax", { level: 50 }), mb = battle(mew, foe, { player: trainer([RING]) });
    M.useMove(mb, mew, foe, await zFor(mb, mew, mew.moves[0])); flush();
    check("Mew's Genesis Supernova sets Psychic Terrain", M.terrainOf(mb) === "psychic", M.terrainOf(mb));
}
{
    // Z-Memento: the one sent out next is healed in full
    const f = holding(mon("Gengar", { level: 50, moves: ["memento"] }), "mega_showdown:darkinium_z"), foe = mon("Snorlax", { level: 50 }), b = battle(f, foe, { player: trainer([RING]) });
    M.useMove(b, f, foe, await zFor(b, f, f.moves[0])); flush();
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
    check("a Dynamaxed Pokemon is not offered a Z-Move", !(await offer(b, f)).zmove);
}

// the items, the Pedestal and where the Z items come from
check("the Z items are items, Mega Showdown's tooltip as their lore", ["firium_z", "pikanium_z", "z_ring", "blank_z", "sparkling_stone_light"].every((n) => has(BP, `items/mega_showdown/${n}.json`))
    && I.TOOLTIPS["mega_showdown:firium_z"]?.join(" ").includes("Fire-type moves to Z-Moves"), I.TOOLTIPS["mega_showdown:firium_z"]);
check("a Z-Crystal is given to a Pokemon to hold, as a Mega Stone is, and a Z-Ring is not", ["firium_z", "pikanium_z", "aloraichium_z"].every((n) => I.HELD_ITEMS.includes(`mega_showdown:${n}`)) && !I.HELD_ITEMS.includes("mega_showdown:z_ring"));
check("a Z-Ring stacks to one", json(BP, "items/mega_showdown/z_ring.json")["minecraft:item"].components["minecraft:max_stack_size"] === 1);
check("Firium Z is crafted from Blank Z and four Fire Gems", (() => { const r = json(BP, "recipes/mega_showdown_firium_z.json")["minecraft:recipe_shaped"]; return r.key.l.item === "mega_showdown:blank_z" && r.key.f.item === "cobblemon:fire_gem" && r.result.item === FIRIUM; })());
check("the Z-Ring from the light Sparkling Stone", json(BP, "recipes/mega_showdown_z_ring.json")["minecraft:recipe_shaped"].key.S.item === "mega_showdown:sparkling_stone_light");
check("the Pedestal is a block with its stock state, and craftable", (() => { const b = json(BP, "blocks/pedestal.json")["minecraft:block"]; return b.description.states["mega_showdown:stock"].length === PEDESTAL_STOCK.length + 1 && b.components["mega_showdown:pedestal"]; })()
    && has(BP, "recipes/mega_showdown_pedestal.json"));
check("the observatory's Pedestal holds Blank Z", PEDESTAL_STOCK.includes("mega_showdown:blank_z"));
check("the archaeological site's suspicious sand gives the Sparkling Stones", JSON.stringify(json(BP, "loot_tables/mega_showdown/archaeological_site/archaeological_site_rare.json")).includes("mega_showdown:sparkling_stone_dark"));
check("both sites are placed in their biomes", ["archaeological_site", "observatory"].every((n) => has(BP, `feature_rules/mega_showdown_${n}_rule.json`) && has(BP, `structures/cobblemon/mega_showdown_${n}_0.mcstructure`)));
check("the move screen has the Z-Power button in each of three places", ["gimmick", "gimmick2", "gimmick3"].every((p) => has(RP, `textures/ui/cobblemon/battle/${p}_zmove.png`) && has(RP, `textures/ui/cobblemon/battle/${p}_mega_on.png`)));
check("and the Z-Move's particle and sound", has(RP, "particles/z_moves.particle.json") && has(RP, "sounds/mega_showdown/z_move.ogg"));
