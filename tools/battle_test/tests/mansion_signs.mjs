// A Woodland Mansion is told by its blocks (port.py's VANILLA_STRUCTURE_SIGNS): birch and dark oak planks together in a
// dark forest. Java's mansion spawns under the open sky (Maschiff 900, Furfrou 200, Mabosstiff 80, Greavard, Houndstone)
// name no floor or wall, so the biome alone once brought them to every dark forest (main.js, placeTest)
import { M, F, check } from "../harness.mjs";

const id = "minecraft:mansion", both = ["minecraft:birch_planks", "minecraft:dark_oak_planks"];
function spot(blocks, tags = ["roofed"]) {
    const dim = { id: "minecraft:nether", getBlock: () => ({ typeId: "minecraft:grass_block" }),
        containsBlock: (_, filter) => filter.includeTypes.some((b) => blocks.includes(b)) };
    return M.placeTest(dim, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 69, z: 0 }, tags);
}
const maschiff = F.SPECIAL_SPAWNS.find((sp) => sp.id === "maschiff-4");
check("Maschiff's mansion spawn carries the mansion's sign", JSON.stringify(maschiff?.vanilla) === JSON.stringify([id]), JSON.stringify(maschiff?.vanilla));
check("it does not come to a bare dark forest", !spot(["minecraft:dark_oak_log"]).fits(maschiff));
check("nor to a dark oak house there", !spot(["minecraft:dark_oak_log", "minecraft:dark_oak_planks"]).fits(maschiff));
check("it comes by a mansion's birch and dark oak planks", spot(both).fits(maschiff));
check("but not in another biome", !spot(both, ["forest"]).fits(maschiff));
// no spawn that needs a mansion is left with the biome as its only test
const open = [...F.SPECIAL_SPAWNS, ...F.SNACK_SPAWNS].filter((sp) => sp.mansion);
check("no spawn takes a dark forest for a mansion", open.length === 0, open.map((sp) => sp.id).join(", "));
// a spawn naming several structures comes in any of them, as Java's list does: Alolan Meowth at a swamp hut
const meowth = F.SPECIAL_SPAWNS.find((sp) => sp.id === "meowth-alolan-5");
check("Alolan Meowth names the mansion and the swamp hut", [id, "minecraft:swamp_hut"].every((s) => meowth?.vanilla?.includes(s)), JSON.stringify(meowth?.vanilla));
check("and comes at the hut, outside any dark forest", spot(["minecraft:spruce_planks"], ["swamp"]).fits(meowth));
check("and at a mansion", spot(both).fits(meowth));
check("and nowhere else", !spot([], ["swamp"]).fits(meowth) && !spot([]).fits(meowth));
