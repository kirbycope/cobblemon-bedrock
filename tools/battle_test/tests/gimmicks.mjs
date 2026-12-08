// scripts/gimmicks.js, the core's Terastallization, Dynamax and Z-Moves in battle, keyed by a fighter's state, so they work
// whoever sets that state (Mega Showdown in Cobblemon EX, or another add-on): STAB and the 60 power floor for a Tera Type,
// Dynamax HP and Max Moves and their three turns, and a Z-Move built from a move
import { D, mon, battle, move, damage, check, flush, mod } from "../harness.mjs";

const G = await mod("gimmicks.js");

// Terastallization
{
    const f = mon("Charizard", { level: 50 });
    G.applyTera(f, "water");
    check("a Tera Type replaces the types, and the old ones keep their STAB", f.info.types.join() === "water" && G.typeLocked(f)
        && G.stabOf(f, "water") === 1.5 && G.stabOf(f, "fire") === 1.5 && G.stabOf(f, "grass") === 1, f.info.types.join());
    const own = mon("Charizard", { level: 50 });
    G.applyTera(own, "fire");
    check("a Tera Type of its own type: 2 for it", G.stabOf(own, "fire") === 2);
    check("the 60 power floor for a weak move of its Tera Type", G.teraPower(own, move("ember"), 40) === 60 && G.teraPower(own, move("vinewhip"), 45) === 45);
    own.info = { ...own.info, types: ["fire", "flying"] };
    G.keepTera(own);
    check("a form change keeps the Tera Type", own.info.types.join() === "fire");
}
{
    // through a real move: Water Gun from a water-Terastallized Charizard hits harder than from a plain one
    const plain = damage({ species: "Charizard", level: 50 }, { species: "Snorlax", level: 50 }, "watergun").dealt;
    const tera = damage({ species: "Charizard", level: 50 }, { species: "Snorlax", level: 50 }, "watergun", (b, a) => G.applyTera(a, "water")).dealt;
    check("a Tera Type's STAB in the core's damage", tera > plain, `${plain} -> ${tera}`);
}

// Dynamax
{
    const f = mon("Charizard", { level: 50 }), b = battle(f, mon("Snorlax", { level: 50 }));
    const max = f.stats.hp;
    G.startDynamax(b, f, { level: 10 });
    check("Dynamax Level 10: twice the HP", f.stats.hp === Math.floor(max * 2) && f.hp === f.stats.hp, `${max} -> ${f.stats.hp}`);
    check("its moves become Max Moves", G.maxMoveFor(f, move("flamethrower"))?.id === "maxflare" && G.maxMoveFor(f, move("protect"))?.id === "maxguard");
    for (let i = 0; i < 3; i++) G.dynamaxEndOfTurn(b, [f]);
    flush();
    check("three turns, then back to its own HP", !f.dmax && f.stats.hp === max && f.hp === max, `${f.hp}/${f.stats.hp}`);
    const g = mon("Charizard", { level: 50 }), b2 = battle(g, mon("Snorlax", { level: 50 }));
    G.startDynamax(b2, g, { gmax: true, gmaxMove: "gmaxwildfire" });
    check("Gigantamaxed: its type's moves become the G-Max Move it was given", G.maxMoveFor(g, move("flamethrower"))?.id === "gmaxwildfire");
    G.endDynamax(b2, g, true);
    check("ended quietly: no Dynamax left", !g.dmax);
}

// Z-Moves
{
    const z = G.zMoveFrom(move("thunderbolt"), "gigavolthavoc");
    check("a damaging move becomes its type's Z-Move at its Z power", z?.id === "gigavolthavoc" && z.power === D.MOVES.thunderbolt.zPower, `${z?.id} ${z?.power}`);
    const base = move("swordsdance"), zs = G.zMoveFrom(base, "swordsdance");
    check("a status move stays itself, Z- first, its Z effect to come", zs.name.startsWith("Z-") && zs.zStatus);
    zs.left = 3;
    check("the PP a Z-Move spends is the base move's", base.left === 3);
}
