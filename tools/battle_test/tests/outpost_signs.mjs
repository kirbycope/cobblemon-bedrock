// A pillager outpost is told by its blocks (port.py's VANILLA_STRUCTURE_SIGNS): birch planks and dark oak logs
// together, never one alone, since a player's own build of either would otherwise bring Java's outpost spawns
// (Poochyena 540, Maschiff 900, and the Mightyena and Mabosstiff alphas) to their door (main.js, placeTest)
import { M, F, check } from "../harness.mjs";

// a spot outside the overworld (no village or Cobblemon structure to look up) with the blocks given around it
function spot(blocks) {
    const dim = { id: "minecraft:nether", getBlock: () => ({ typeId: "minecraft:grass_block" }),
        containsBlock: (_, filter) => filter.includeTypes.some((b) => blocks.includes(b)) };
    return M.placeTest(dim, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 69, z: 0 }, ["plains"]);
}
const outpost = { vanilla: ["minecraft:pillager_outpost"] };
check("the outpost's sign needs every one of its blocks", JSON.stringify(F.VANILLA_STRUCTURE_SIGNS["minecraft:pillager_outpost"]) === '[null,["minecraft:birch_planks","minecraft:dark_oak_log"],true]',
    JSON.stringify(F.VANILLA_STRUCTURE_SIGNS["minecraft:pillager_outpost"]));
check("birch planks alone are no outpost", !spot(["minecraft:birch_planks"]).fits(outpost));
check("dark oak logs alone are no outpost", !spot(["minecraft:dark_oak_log"]).fits(outpost));
check("both together are", spot(["minecraft:birch_planks", "minecraft:dark_oak_log"]).fits(outpost));
// a sign without the third entry still takes any one of its blocks
check("a swamp hut still comes from any one of its blocks", M.placeTest({ id: "minecraft:nether", getBlock: () => ({ typeId: "minecraft:grass_block" }),
    containsBlock: (_, f) => f.includeTypes.includes("minecraft:spruce_planks") }, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 69, z: 0 }, ["swamp"]).fits({ vanilla: ["minecraft:swamp_hut"] }));
// the four species Fossil822 named are the ones whose spawns come at outposts
const at = new Set(F.SPECIAL_SPAWNS.filter((sp) => sp.vanilla?.includes("minecraft:pillager_outpost")).map((sp) => sp.entity.replace(/^cobblemon:p\d+_/, "")));
check("the outpost spawns are Poochyena, Mightyena, Maschiff and Mabosstiff", ["poochyena", "mightyena", "maschiff", "mabosstiff"].every((s) => at.has(s)), [...at].join(", "));
