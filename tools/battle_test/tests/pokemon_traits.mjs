// Cobblemon's own Pokemon.teraType, dmaxLevel and gmaxFactor, which the core keeps (Mega Showdown's Terastallization and
// Dynamax read them): the Tera Type's roll, its keeping, and pokemon.get and pokemon.edit for all three
import { M, mon, check } from "../harness.mjs";
import { world } from "@minecraft/server";

const core = globalThis[Symbol.for("cobblemon-api")];   // the core's host, as main.js started it
const TERA_TYPE = "cobblemon:tera_type", DMAX_LEVEL = "cobblemon:dmax_level", GMAX_FACTOR = "cobblemon:gmax_factor";
const seq = (...values) => { let n = 0; return () => values[n++ % values.length]; };

// PokemonProperties.roll
check("the roll: nineteen times in twenty one of its own types", ["fire", "flying"].includes(M.rollTeraType(["fire", "flying"], seq(0.5, 0.7))));
{
    const off = M.rollTeraType(["fire", "flying"], seq(0.01, 0.4));
    check("one time in twenty another type, never Stellar", off && !["fire", "flying", "stellar"].includes(off), off);
}
{
    const f = mon("Charizard", { level: 50 }), kept = f.entity.getDynamicProperty(TERA_TYPE);
    check("a Pokemon's Tera Type is rolled the first time it is seen, and kept", typeof kept === "string" && M.teraTypeOf(f.entity) === kept, kept);
}

// pokemon.get and pokemon.edit
{
    const pika = mon("Pikachu", { level: 20 }).entity;
    world.getEntity = (id) => (id === pika.id ? pika : undefined);
    const get = () => core.request("test_traits", "pokemon.get", { entity: pika.id });
    const edit = (set) => core.request("test_traits", "pokemon.edit", { entity: pika.id, set });
    const before = await get();
    check("pokemon.get answers its Tera Type, Dynamax Level 0 and no Gigantamax Factor", before.teraType === pika.getDynamicProperty(TERA_TYPE) && before.dmaxLevel === 0 && before.gmaxFactor === false,
        JSON.stringify([before.teraType, before.dmaxLevel, before.gmaxFactor]));
    const after = await edit({ teraType: "stellar", dmaxLevel: 7, gmaxFactor: true });
    check("pokemon.edit sets all three", after.teraType === "stellar" && after.dmaxLevel === 7 && after.gmaxFactor === true
        && pika.getDynamicProperty(DMAX_LEVEL) === 7 && pika.getDynamicProperty(GMAX_FACTOR) === true, JSON.stringify([after.teraType, after.dmaxLevel, after.gmaxFactor]));
    await edit({ gmaxFactor: false });
    check("a Gigantamax Factor taken away is cleared", pika.getDynamicProperty(GMAX_FACTOR) === undefined && (await get()).gmaxFactor === false);
    const refuse = async (set) => { try { await edit(set); } catch (e) { return e.code; } };
    check("pokemon.edit refuses a Tera Type that is none, a Dynamax Level past 10 and a Factor that is not true or false",
        await refuse({ teraType: "sound" }) === "bad_args" && await refuse({ dmaxLevel: 11 }) === "bad_args" && await refuse({ dmaxLevel: 2.5 }) === "bad_args"
        && await refuse({ gmaxFactor: 1 }) === "bad_args");
    world.getEntity = () => undefined;
}
