// The Habitat Block's spawn choice: the day's phase, the time of day, a bucket and a spawn by weight
import { M, check } from "../harness.mjs";
import { readFileSync } from "node:fs";
const text = readFileSync(new URL("../../../development_behavior_packs/cobblemon/scripts/habitats.js", import.meta.url), "utf-8");
const HABITAT_POOLS = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));

const day = M.habitatPick("abandoned_village_house", 0, false), night = M.habitatPick("abandoned_village_house", 0, true);
check("a habitat pool gives a spawn by day and by night", !!day && !!night, JSON.stringify([day, night]));
let ok = true;
for (let d = 0; d < 7; d++) { const sp = M.habitatPick("abandoned_fortress", d, false); if (sp && !sp[5].includes((d % Math.max(1, ...HABITAT_POOLS.abandoned_fortress.spawns.flatMap((x) => x[5]))) + 1)) ok = false; }
check("a spawn is always one of the day's phase", ok);

{
    const geode = HABITAT_POOLS.exposed_geode;
    const [code, radius] = geode.natural[0];
    const at = { x: 4, y: 50, z: 18 };
    let block;
    const dim = { id: "overworld", getBlock: () => block };
    block = { typeId: "cobblemon:habitat_block", ...at, location: at, dimension: dim,
        permutation: { getState: (k) => k.endsWith("low") ? code % 16 : Math.floor(code / 16) } };
    M.rememberHabitat(block);
    check("a natural geode registers and includes the boundary", M.habitatAt(dim, { ...at, z: at.z + radius })?.pool === "exposed_geode");
    check("a natural geode stays in its dimension and radius", !M.habitatAt({ ...dim, id: "nether" }, at) && !M.habitatAt(dim, { ...at, x: at.x + radius + 1 }));
    check("the habitat does not substitute fish on dry land", M.habitatPick("exposed_geode", 0, false, () => false) === null);
    block = { typeId: "minecraft:stone" };
    check("breaking a natural habitat invalidates it immediately", !M.habitatAt(dim, at));
}
