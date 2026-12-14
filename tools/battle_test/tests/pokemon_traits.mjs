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

// every species carries the Tera and Dynamax properties and draws by them: the hat, the crystals and the clouds, whose
// geometries the core gives as placeholders (an add-on's resource pack gives the looks under the same names)
{
    const { readFileSync, readdirSync, existsSync } = await import("node:fs");
    const BP = new URL("../../../development_behavior_packs/cobblemon/", import.meta.url), RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
    const read = (base, path) => JSON.parse(readFileSync(new URL(path, base), "utf-8"));
    const species = readdirSync(new URL("entities/", BP)).filter((n) => /^\d{4}_.*\.behavior\.json$/.test(n));
    const lacking = species.filter((n) => {
        const props = read(BP, `entities/${n}`)["minecraft:entity"].description.properties ?? {};
        return !(props["cobblemon:dynamax"]?.range?.[1] === 2 && props["cobblemon:tera"]?.range?.[1] === 19 && props["cobblemon:tera_rgb"] && props["cobblemon:tera_play"]);
    });
    check("every species has the four Tera and Dynamax properties", species.length > 900 && lacking.length === 0, `${lacking.length} of ${species.length}: ${lacking.slice(0, 5).join(", ")}`);
    const drawless = species.map((n) => n.replace(".behavior.json", ".entity.json")).filter((n) => existsSync(new URL(`entity/${n}`, RP))).filter((n) => {
        const d = read(RP, `entity/${n}`)["minecraft:client_entity"].description;
        return !(d.scripts.scale.includes("v.dmax_t") && !d.geometry.dmax_clouds && !d.geometry.tera_hat_stellar);
    });
    check("and every client entity grows while Dynamaxed and leaves the looks to cobblemon:gimmick_look", drawless.length === 0, drawless.slice(0, 5).join(", "));
    const look = read(RP, "entity/gimmick_look.entity.json")["minecraft:client_entity"].description;
    check("the look entity draws the clouds, the hat and the crystals, and grows while Dynamaxed",
        ["cobblemon_dmax_clouds", "cobblemon_tera_hat", "cobblemon_tera_crystal"].every((c) => look.render_controllers.some((r) => r[`controller.render.${c}`]))
        && look.geometry.dmax_clouds && look.geometry.tera_hat_stellar && look.animations.tera_crystal && look.scripts.scale.includes("v.dmax_t"));
    const geometries = ["dmax_clouds", "terastal_transformation", "tera_hat_fire"].map((n) => read(RP, `models/entity/${n}.geo.json`)["minecraft:geometry"][0]);
    check("their geometries are there, with the root bones the place animations move",
        geometries[0].bones.some((b) => b.name === "dmax_clouds") && geometries[1].bones.some((b) => b.name === "tera_crystal") && geometries[2].bones.some((b) => b.name === "tera_hat"));
    check("and their animations and controllers", !!read(RP, "animations/tera.animation.json").animations["animation.cobblemon.terastal_transformation.transform"]
        && !!read(RP, "animations/dmax_clouds.animation.json").animations["animation.cobblemon.dmax_clouds.idle"]
        && !!read(RP, "animation_controllers/tera.animation_controllers.json").animation_controllers["controller.animation.cobblemon.tera_crystal"]
        && !!read(RP, "render_controllers/dmax_clouds.render_controllers.json").render_controllers["controller.render.cobblemon_dmax_clouds"]);
}
