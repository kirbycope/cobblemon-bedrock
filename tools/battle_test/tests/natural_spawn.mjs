// A natural spawn's spawn: Bedrock's spawn rules put the entity in the world, and Cobblemon gives it the spawn its
// species has whose conditions hold where it stands, so pokemon.spawned names a bucket and a spawn (main.js,
// naturalSpawnOf)
import { readFileSync } from "node:fs";
import { M, F, check } from "../harness.mjs";

// a stand-in Pokemon in the open at noon, in the biome given
function wild(typeId, biome, y = 70) {
    const store = new Map();
    return { typeId, isValid: true, location: { x: 0.5, y, z: 0.5 }, getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => store.set(k, v),
        getProperty: () => 0, hasTag: () => false, getTags: () => [],
        dimension: { id: "minecraft:overworld", getBiome: () => ({ id: biome }), getSkyLightLevel: () => 15, getLightLevel: () => 15,
            getTopmostBlock: () => ({ location: { y: y - 1 } }), containsBlock: () => false, getWeather: () => "Clear" } };
}
const bulba = F.WORLD_SPAWNS.find((sp) => sp.entity === "cobblemon:p0001_bulbasaur" && sp.biome?.value === "jungle");
const jungle = Object.keys(F.BIOME_TAGS).find((b) => F.BIOME_TAGS[b].includes("jungle"));
const desert = Object.keys(F.BIOME_TAGS).find((b) => F.BIOME_TAGS[b].includes("desert") && !F.BIOME_TAGS[b].includes("jungle"));
check("the spawn tables have Bulbasaur's jungle spawn, and the biome tags a jungle", !!bulba && !!jungle && !!desert, `${bulba?.id} ${jungle} ${desert}`);
{
    const drawn = M.naturalSpawnOf(wild("cobblemon:p0001_bulbasaur", jungle));
    check("a Bulbasaur in a jungle came by one of its spawns there, with its bucket", drawn?.entity === "cobblemon:p0001_bulbasaur" && !!drawn.bucket && !!drawn.id, JSON.stringify(drawn)?.slice(0, 160));
    check("one in a desert by none", M.naturalSpawnOf(wild("cobblemon:p0001_bulbasaur", desert)) === undefined);
    // the draw is by weight among the spawns that fit: with two that fit, both come up over many draws
    const many = F.WORLD_SPAWNS.reduce((m, sp) => m.set(sp.entity, (m.get(sp.entity) ?? 0) + 1), new Map());
    const species = [...many].find(([e, n]) => n >= 2 && F.WORLD_SPAWNS.filter((sp) => sp.entity === e && !sp.event && !sp.minY && !sp.maxY && sp.biome?.value && sp.biome.value === F.WORLD_SPAWNS.find((s) => s.entity === e).biome?.value).length >= 2)?.[0];
    if (species) {
        const tag = F.WORLD_SPAWNS.find((s) => s.entity === species).biome.value, biome = Object.keys(F.BIOME_TAGS).find((b) => F.BIOME_TAGS[b].includes(tag));
        const ids = new Set();
        for (let n = 0; n < 200; n++) ids.add(M.naturalSpawnOf(wild(species, biome))?.id);
        check("the draw is by weight among the spawns that fit", ids.size >= 2, `${species} in ${biome}: ${[...ids].join(", ")}`);
    }
}
{
    const main = readFileSync(new URL("../../../development_behavior_packs/cobblemon/scripts/main.js", import.meta.url), "utf-8");
    check("pokemon.spawned for a natural spawn names its bucket and spawn, and the spawn is kept on it",
        main.includes('apiEmit("pokemon.spawned", { entity: entity.id, species: entity.typeId, ...apiLook(entity.typeId, variantOf(entity)), cause: "natural", player: null, bucket: drawn?.bucket ?? null, spawn: drawn?.id ?? null })')
        && main.includes("if (drawn) setProp(entity, NATURAL_SPAWN, drawn.id);"));
}
