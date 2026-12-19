// Radical Gyms, an add-on in its own packs (development_*_packs/radical_gyms): its 14 gym and League trainers are
// Radical Cobblemon Trainers ones, a gym building's display cases follow the building however it was turned
// (scripts/gym_world.js and gyms.js), the cases are filled through Cobblemon's display_case.set and the gym sites told
// to RCT as trainer.sites, and the packs port.py writes
import { check, mod, addonMod, startAddon, textOf } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the gyms' under scripts/addons
const own = (name) => (EX ? mod(`addons/radical_gyms/${name}`) : addonMod("radical_gyms", name));
const G = await own("gym_world.js");
const { GYM_CASES, GYM_TRAINER_IDS, GYM_TRAINER_NAMES, GYM_LEAGUE, GYM_GEMS, GYM_PLATES } = await own("gyms.js");
const { RCT_TRAINERS } = await (EX ? mod("addons/rctmod/rct_trainers.js") : addonMod("rctmod", "rct_trainers.js"));
const core = globalThis[Symbol.for("cobblemon-api")];   // the core's host, as main.js started it
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const has = (path) => existsSync(new URL(path, root));

check("the 14 gym trainers are RCT trainers with teams", GYM_TRAINER_IDS.length === 14 && GYM_TRAINER_IDS.every((id) => RCT_TRAINERS[id]?.team.length > 0));
check("Lorelei is the gym trainer who fights a Double Battle", GYM_TRAINER_IDS.filter((id) => RCT_TRAINERS[id]?.doubles).length === 1 && RCT_TRAINERS.elite_four_lorelei_004e?.doubles === true);
check("each gym trainer has the name the rematch button says", GYM_TRAINER_NAMES.length === 14 && GYM_TRAINER_IDS.every((id, i) => GYM_TRAINER_NAMES[i] === RCT_TRAINERS[id]?.name),
    JSON.stringify(GYM_TRAINER_NAMES));
check("and the rematch gems are named by marker index", Object.keys(GYM_GEMS).length > 0 && Object.keys(GYM_GEMS).every((k) => GYM_TRAINER_IDS[k]), JSON.stringify(GYM_GEMS));
{
    // the gyms' display cases: the template's door-to-spot line turned onto the world's
    const n = GYM_TRAINER_IDS.indexOf("leader_brock_019e"), g = GYM_CASES[String(n)];
    check("Pewter's template knows its door, spot, size and the Metal Coat in its case", g && g.cases.length === 1 && g.cases[0][3] === "cobblemon:metal_coat" && g.size[0] === 25);
    const ex = 100, ez = 200, dt = [g.spot[0] - g.entrance[0], g.spot[2] - g.entrance[2]];
    const asIs = G.gymTransform(n, { x: ex + dt[0], y: 70, z: ez + dt[1] }, { x: ex, y: 70, z: ez });
    check("a building placed as its template was maps its case straight", asIs && asIs.cases[0][0].x === ex + (g.cases[0][0] - g.entrance[0]) && asIs.cases[0][0].z === ez + (g.cases[0][2] - g.entrance[2]));
    const turned = G.gymTransform(n, { x: ex - dt[1], y: 70, z: ez + dt[0] }, { x: ex, y: 70, z: ez });   // a quarter turn
    check("a building turned a quarter maps its case with it", turned && turned.cases[0][0].x === ex - (g.cases[0][2] - g.entrance[2]) && turned.cases[0][0].z === ez + (g.cases[0][0] - g.entrance[0]));
    check("and its box spans 25 by 26 blocks around", asIs.box[3] - asIs.box[0] === 24 && asIs.box[5] - asIs.box[2] === 25 && turned.box[3] - turned.box[0] === 25);
    check("a line that is no rotation of the template's is refused", G.gymTransform(n, { x: ex + 3, y: 70, z: ez + 3 }, { x: ex, y: 70, z: ez }) === undefined);
    // the Shopkeeper's CobbleDollars shop as Radical Gyms wrote it: three categories, 20 offers at their own prices
    const offers = GYM_LEAGUE.shop.flatMap((c) => c.offers);
    check("the League keeps its seven cases of medicine and its CobbleDollars shop of 20 offers", GYM_LEAGUE.cases.length === 7 && GYM_LEAGUE.shop.length === 3
        && GYM_LEAGUE.shop[0].name === "Poké Balls" && offers.length === 20 && offers.every((o) => o.item.startsWith("cobblemon:") && Number(o.price) >= 1)
        && offers.some((o) => o.item === "cobblemon:max_elixir" && o.price === "3000"), JSON.stringify(GYM_LEAGUE.shop).slice(0, 200));
}

// the add-on asks Cobblemon to fill a case (display_case.set) and tells RCT its sites (trainer.sites)
{
    const asked = [];
    let loaded = true;
    G.setAsk(async (op, args, to) => { asked.push({ op, args, to }); return op === "display_case.set" ? { loaded, set: loaded } : null; });
    const dim = { id: "minecraft:overworld" };
    const cases = [[{ x: 1, y: 2, z: 3 }, "cobblemon:metal_coat"], [{ x: 4, y: 5, z: 6 }, "cobblemon:full_heal"]];
    loaded = false;
    const first = await G.fillCases(dim, "test:a", cases);
    check("a case whose chunk is not loaded leaves the building to try again", first === false && asked.length === 2
        && asked[0].op === "display_case.set" && asked[0].to === undefined && asked[0].args.item === "cobblemon:metal_coat" && asked[0].args.dimension === "minecraft:overworld");
    loaded = true; asked.length = 0;
    const second = await G.fillCases(dim, "test:a", cases);
    check("loaded, every case is asked for and the building is done", second === true && asked.length === 2 && asked[1].args.location.x === 4);
    asked.length = 0;
    check("a building done is not filled again", (await G.fillCases(dim, "test:a", cases)) === true && asked.length === 0);
    world.setDynamicProperty(G.GYM_SITES, JSON.stringify({ leader_brock_019e: [["minecraft:overworld", 10, 64, 20]] }));
    const dimension = world.getDimension;
    world.getDimension = () => ({ getBlock: () => undefined });   // the gym's chunk not loaded: its site is kept
    try { G.tellSites(); } finally { world.getDimension = dimension; }
    const told = asked.find((a) => a.op === "trainer.sites");
    check("the gym sites go to RCT as trainer.sites", told?.to === "rctmod" && told.args.sites.leader_brock_019e?.[0]?.[1] === 10, JSON.stringify(told));
    asked.length = 0;
    world.getDimension = () => ({ getBlock: () => ({ typeId: "minecraft:air" }) });   // loaded, and the marker gone
    try { G.tellSites(); } finally { world.getDimension = dimension; }
    check("a site whose marker is gone is forgotten", asked[0]?.args.sites.leader_brock_019e?.length === 0 && JSON.parse(world.getDynamicProperty(G.GYM_SITES)).leader_brock_019e.length === 0);
    world.setDynamicProperty(G.GYM_SITES, undefined);
    world.setDynamicProperty("cobblemon:gym_cases_done", undefined);
}

// the doorway plate (issue #87): it stays, and calls the trainer for a player who has not beaten it unless it is out
// already; a player who has won is told about the rematch button; a plate an earlier version took comes back
{
    const brock = GYM_TRAINER_IDS.indexOf("leader_brock_019e");
    check("every doorway has its plate to put back: the gyms' bamboo, the League's own", Object.keys(GYM_PLATES).length === 13
        && GYM_PLATES[brock] === "minecraft:bamboo_pressure_plate" && Object.values(GYM_PLATES).every((b) => /^minecraft:\w+_pressure_plate$/.test(b)), JSON.stringify(GYM_PLATES));
    const marker = (role, trainer, at) => ({ typeId: "cobblemon:gym_marker", location: at, x: at.x, y: at.y, z: at.z,
        permutation: { getState: (k) => ({ "cobblemon:role": role, "cobblemon:trainer": trainer, "cobblemon:rise": 2 })[k] } });
    const door = { x: 100, y: 60, z: 100 }, spotAt = { x: 100, y: 60, z: 110 };
    const blocks = new Map();
    const dim = { id: "minecraft:overworld", getBlock: (at) => blocks.get(`${at.x},${at.y},${at.z}`) };
    blocks.set(`${spotAt.x},${spotAt.y},${spotAt.z}`, { ...marker("spot", brock, spotAt), dimension: dim });
    const entranceBlock = { ...marker("entrance", brock, door), dimension: dim };
    const entrance = G.gymMarker(entranceBlock);
    const asked = [], told = [];
    let beaten = {}, kept = false;
    G.setAsk(async (op, args, to) => {
        asked.push({ op, args, to });
        if (op === "defeats") return beaten;
        if (op === "trainer.spawn") return { entity: "t1", kept };
        return { loaded: false };
    });
    const player = { id: "p1", sendMessage: (m) => told.push(m) };
    const spawns = () => asked.filter((a) => a.op === "trainer.spawn");
    const first = await G.callFromDoor(entrance, player);
    check("the door calls the trainer for a player who has not beaten it, leaving one already out (keep), not replacing it", first === "called"
        && spawns().length === 1 && spawns()[0].to === "rctmod" && spawns()[0].args.trainer === "leader_brock_019e" && spawns()[0].args.keep === 48
        && spawns()[0].args.replace === undefined && spawns()[0].args.location.z === spotAt.z + 0.5, JSON.stringify(spawns()));
    kept = true;
    check("a trainer already out stays out", (await G.callFromDoor(entrance, player)) === "out");
    asked.length = 0;
    beaten = { leader_brock_019e: 1 };
    const won = await G.callFromDoor(entrance, player);
    check("a player who has beaten the trainer calls nobody, and is told the rematch button takes a Rock Gem", won === "beaten" && spawns().length === 0
        && told.length === 1 && textOf(told[0]).includes("Rock Gem") && textOf(told[0]).includes("Leader Brock"), JSON.stringify(told));
    await G.callFromDoor(entrance, player);
    check("and is not told again at once", told.length === 1);
    // the plate put back three blocks over the marker, on its floor
    const set = [];
    const air = { typeId: "minecraft:air", setType: (id) => set.push(id) };
    blocks.set(`${door.x},${door.y + 2},${door.z}`, { typeId: "minecraft:stone" });
    blocks.set(`${door.x},${door.y + 3},${door.z}`, air);
    check("a doorway whose plate was taken gets its plate back", G.restorePlate(entrance) === true && set[0] === "minecraft:bamboo_pressure_plate");
    blocks.set(`${door.x},${door.y + 3},${door.z}`, { typeId: "minecraft:bamboo_pressure_plate", setType: (id) => set.push(id) });
    check("a doorway that has its plate is left alone", G.restorePlate(entrance) === false && set.length === 1);
    blocks.set(`${door.x},${door.y + 2},${door.z}`, air); blocks.set(`${door.x},${door.y + 3},${door.z}`, air);
    check("and no plate goes in over air", G.restorePlate(entrance) === false && set.length === 1);
    const source = read(EX ? "build/ex/development_behavior_packs/cobblemon/scripts/addons/radical_gyms/gym_world.js" : "development_behavior_packs/radical_gyms/scripts/gym_world.js");
    check("nothing takes the door plate away any more", !source.includes('setType("minecraft:air")'));
    world.setDynamicProperty(G.GYM_SITES, undefined);
    world.setDynamicProperty("cobblemon:gym_cases_done", undefined);
    world.setDynamicProperty("cobblemon:gym_boxes", undefined);
}

// RCT's trainer.spawn: keep leaves the same trainer already out where it is, replace calls it fresh
if (core) {
    await startAddon("rctmod");
    const { RCT_TRAINER_IDS } = await (EX ? mod("addons/rctmod/rct_trainers.js") : addonMod("rctmod", "rct_trainers.js"));
    const n = RCT_TRAINER_IDS.indexOf("leader_brock_019e");
    const removed = [], spawned = [];
    const out = { id: "old", getProperty: (k) => (k === "cobblemon:trainer" ? n : undefined), remove: () => removed.push("old") };
    const dimension = world.getDimension;
    world.getDimension = () => ({ getEntities: () => [out], spawnEntity: () => { const e = { id: `new${spawned.length}`, setProperty() { }, setDynamicProperty() { }, triggerEvent() { } }; spawned.push(e); return e; } });
    try {
        const args = { dimension: "minecraft:overworld", location: { x: 0, y: 64, z: 0 }, trainer: "leader_brock_019e" };
        const keep = await core.request("radical_gyms", "trainer.spawn", { ...args, keep: 48 }, "rctmod");
        check("trainer.spawn with keep answers the trainer already out and spawns none", keep.entity === "old" && keep.kept === true && spawned.length === 0 && removed.length === 0, JSON.stringify(keep));
        const fresh = await core.request("radical_gyms", "trainer.spawn", { ...args, replace: 48 }, "rctmod");
        check("with replace the one out makes way for a new one", fresh.kept === false && removed.length === 1 && spawned.length === 1, JSON.stringify(fresh));
    } finally { world.getDimension = dimension; }
    // starting RCT cut its trainers' teams to this world's species (species.list); the later files expect the full teams
    for (let n = 0; n < 20; n++) await new Promise((r) => setImmediate(r));
    (await (EX ? mod("addons/rctmod/rct.js") : addonMod("rctmod", "rct.js"))).keepSpecies({ has: () => true });
}

// Cobblemon's display_case.set: a case not loaded says so, a block that is no case is left alone
if (core) {
    const dimension = world.getDimension;
    try {
        let block;
        world.getDimension = () => ({ getBlock: () => block });
        block = undefined;
        const away = await core.request("radical_gyms", "display_case.set", { dimension: "minecraft:overworld", location: { x: 0, y: 0, z: 0 }, item: "cobblemon:metal_coat" });
        block = { typeId: "minecraft:stone" };
        const stone = await core.request("radical_gyms", "display_case.set", { dimension: "minecraft:overworld", location: { x: 0, y: 0, z: 0 }, item: "cobblemon:metal_coat" });
        check("Cobblemon's display_case.set answers loaded false away from the player, and leaves a block that is no case", away.loaded === false && stone.loaded === true && stone.set === false,
            JSON.stringify([away, stone]));
    } finally { world.getDimension = dimension; }
}

// the packs: Vanilla's carry none of the gyms, the add-on's carry them all (Cobblemon EX's, composed, carry them too)
{
    const bp = EX ? "build/ex/development_behavior_packs/cobblemon/" : "development_behavior_packs/radical_gyms/";
    const features = existsSync(new URL(`${bp}features`, root)) ? readdirSync(new URL(`${bp}features`, root)).filter((f) => f.startsWith("rgs_")) : [];
    const structures = existsSync(new URL(`${bp}structures/cobblemon`, root)) ? readdirSync(new URL(`${bp}structures/cobblemon`, root)).filter((f) => f.startsWith("rgs_")) : [];
    check("the gyms' blocks, features, rules and structures are in the add-on's pack", has(`${bp}blocks/gym_marker.json`) && has(`${bp}blocks/league_anchor.json`)
        && features.length === 9 && structures.length === 13 && has(`${bp}feature_rules/rgs_pewter_gym_rule.json`), `${features.length} features, ${structures.length} structures`);
    // a step run alone once wrote every CobbleFurnies block as air (the furniture table is filled by create_cobblefurnies),
    // and a door plate standing on furniture flooring fell with it
    const pewter = readFileSync(new URL(`${bp}structures/cobblemon/rgs_pewter_gym.mcstructure`, root)).toString("latin1");
    check("the buildings carry CobbleFurnies' blocks", pewter.includes("cobblefurnies:vanilla_mosaic") && pewter.includes("minecraft:bamboo_pressure_plate"));
    check("the marker keeps its block id and the components its script registers", json(`${bp}blocks/gym_marker.json`)["minecraft:block"].components["cobblemon:gym_site"] !== undefined
        && json(`${bp}blocks/league_anchor.json`)["minecraft:block"].components["cobblemon:league_anchor"] !== undefined);
    if (!EX) {
        const manifest = json("development_behavior_packs/radical_gyms/manifest.json");
        const ids = json("tools/split/parts.json").parts.radical_gyms.uuids;
        check("the add-on's manifests carry its own uuids and run scripts/main.js", manifest.header.uuid === ids.behavior_header
            && manifest.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js") && json("development_resource_packs/radical_gyms/manifest.json").header.uuid === ids.resource_header);
        check("Cobblemon's own pack has no gyms left", !has("development_behavior_packs/cobblemon/blocks/gym_marker.json") && !has("development_behavior_packs/cobblemon/scripts/gyms.js")
            && !has("development_behavior_packs/cobblemon/features/rgs_pewter_gym.json") && !read("development_behavior_packs/cobblemon/scripts/main.js").includes("gymMarker"));
        check("the licence goes with the add-on", has("development_behavior_packs/radical_gyms/RADICAL_GYMS_LICENSE.txt"));
    }
}
