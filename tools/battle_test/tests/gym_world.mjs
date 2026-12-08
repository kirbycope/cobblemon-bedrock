// Cobblemon EX's Radical Gyms: its 14 gym and League trainers are Radical Cobblemon Trainers ones, and a gym building's
// display cases follow the building however it was turned (scripts/gym_world.js and gyms.js, with the rctmod add-on's
// trainer table)
import { mod, addonMod, check } from "../harness.mjs";

const G = await mod("gym_world.js");
const { GYM_CASES, GYM_TRAINER_IDS, GYM_LEAGUE } = await mod("gyms.js");
const { RCT_TRAINERS } = await addonMod("rctmod", "rct_trainers.js");

check("the 14 gym trainers are RCT trainers with teams", GYM_TRAINER_IDS.length === 14 && GYM_TRAINER_IDS.every((id) => RCT_TRAINERS[id]?.team.length > 0));
check("Lorelei is the gym trainer who fights a Double Battle", GYM_TRAINER_IDS.filter((id) => RCT_TRAINERS[id]?.doubles).length === 1 && RCT_TRAINERS.elite_four_lorelei_004e?.doubles === true);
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
