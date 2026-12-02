// scripts/pasture_loot.js, the port of Cobblemon Pasture Loot at its defaults: the drop rate and its friendship bonus,
// the item limit, the place's own table (a Nether Gastly's ghast tears) and the form's (an Alolan Diglett's), the filter
import { M, D, F, check, mod } from "../harness.mjs";

const P = await mod("pasture_loot.js");

// FriendshipBonus.multiplier: 1 at 0, 2 at 255 (max_bonus 1), clamped either side
check("the friendship bonus is 1 at friendship 0 and 2 at 255", P.friendshipMultiplier(0) === 1 && P.friendshipMultiplier(255) === 2 && P.friendshipMultiplier(127.5) === 1.5);
check("and clamps friendship outside 0 to 255", P.friendshipMultiplier(-5) === 1 && P.friendshipMultiplier(999) === 2);
// DropRate.chancePerTick 3 / 72000, rolled once a second for the second's 20 ticks: about 3 drops an hour
const perHour = (f) => 3600 * P.chancePerPass(f);
check("a Pokemon at friendship 0 drops about 3 times an hour", Math.abs(perHour(0) - 3) < 0.01, perHour(0));
check("and about 6 at full friendship", Math.abs(perHour(255) - 6) < 0.02, perHour(255));
// DropLimit.allowsDrop: stops at 32 items around the pasture
check("a pasture drops with 31 items around it and stops at 32", P.allowsDrop(31) && !P.allowsDrop(32) && P.allowsDrop(1000, 0));

// SpawnDrops.at (Bedrock names the Nether Wastes minecraft:hell): the Nether spawn's own table in a Nether pasture, none in the Overworld
const tags = (biome) => F.BIOME_TAGS[biome] ?? [];
const nether = P.placeTable("cobblemon:p0092_gastly", tags("minecraft:hell"), M.filterPasses);
check("a Gastly in a Nether pasture rolls its Nether table, with ghast tears", !!nether && nether[2].some((e) => e[0] === "minecraft:ghast_tear"), JSON.stringify(nether));
check("the same Gastly in an Overworld pasture has no place table", P.placeTable("cobblemon:p0092_gastly", tags("minecraft:plains"), M.filterPasses) === null);

// FormData.drops: the form's own table, which wild drops use too (main.js wildDrops)
const diglett = "cobblemon:p0050_diglett", alolan = M.formInfo(diglett, 2)?.drops, plain = M.formInfo(diglett, 0)?.drops;
check("an Alolan Diglett has its own drop table, not the species'", !!alolan && JSON.stringify(alolan) !== JSON.stringify(plain), JSON.stringify(alolan));
const forms = Object.values(D.POKEMON).flatMap((p) => Object.values(p.variants ?? {})).filter((v) => "drops" in v);
check("the forms with their own tables carry them (Cobblemon has 77; shiny looks repeat them)", forms.length >= 77, forms.length);

// Settings.DEFAULT_FILTER_ITEMS in Bedrock ids, Cobblemon's Tasty Tail among the raw meats
check("the filter keeps out meat, fish, bones, leather, honey and wool", ["minecraft:beef", "cobblemon:tasty_tail", "minecraft:cooked_salmon", "minecraft:bone_meal", "minecraft:leather", "minecraft:honey_bottle", "minecraft:white_wool", "cobblemon:sharp_beak"].every((i) => P.FILTERED.has(i)));
check("but lets berries and Cobblemon's items through", !P.FILTERED.has("minecraft:sweet_berries") && !P.FILTERED.has("cobblemon:spell_tag"));
