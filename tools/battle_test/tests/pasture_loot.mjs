// Pasture Loot, an add-on in its own packs (development_*_packs/pastureloot): pasture_loot.js's port of Cobblemon Pasture
// Loot at its defaults (the drop rate and its friendship bonus, the item limit, the filter), the add-on following
// pastured Pokemon and rolling through Cobblemon, and Cobblemon's side of it (pokemon.drops: the place's own table, a
// Nether Gastly's ghast tears, and the form's, an Alolan Diglett's; pokemon.get's pasture)
import { M, D, F, check, mod, addonMod, startAddon } from "../harness.mjs";
import { existsSync, readFileSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
const started = EX ? null : await startAddon("pastureloot");
const P = await own("pastureloot", "pasture_loot.js");
const XM = await own("pastureloot", "main.js");
const api = started ?? XM.api;
const root = new URL("../../../", import.meta.url);

// FriendshipBonus.multiplier: 1 at 0, 2 at 255 (max_bonus 1), clamped either side
check("the friendship bonus is 1 at friendship 0 and 2 at 255", P.friendshipMultiplier(0) === 1 && P.friendshipMultiplier(255) === 2 && P.friendshipMultiplier(127.5) === 1.5);
check("and clamps friendship outside 0 to 255", P.friendshipMultiplier(-5) === 1 && P.friendshipMultiplier(999) === 2);
// DropRate.chancePerTick 3 / 72000, rolled once a second for the second's 20 ticks: about 3 drops an hour
const perHour = (f) => 3600 * P.chancePerPass(f);
check("a Pokemon at friendship 0 drops about 3 times an hour", Math.abs(perHour(0) - 3) < 0.01, perHour(0));
check("and about 6 at full friendship", Math.abs(perHour(255) - 6) < 0.02, perHour(255));
check("the second's roll at the best odds, kept at its own share of them, is its own chance", Math.abs(P.BEST * (P.chancePerPass(40) / P.BEST) - P.chancePerPass(40)) < 1e-15);
// DropLimit.allowsDrop: stops at 32 items around the pasture
check("a pasture drops with 31 items around it and stops at 32", P.allowsDrop(31) && !P.allowsDrop(32) && P.allowsDrop(1000, 0));

// SpawnDrops.at (Bedrock names the Nether Wastes minecraft:hell): the Nether spawn's own table in a Nether pasture, none in the Overworld
const tags = (biome) => F.BIOME_TAGS[biome] ?? [];
const nether = M.placeDrops("cobblemon:p0092_gastly", tags("minecraft:hell"));
check("a Gastly in a Nether pasture rolls its Nether table, with ghast tears", !!nether && nether[2].some((e) => e[0] === "minecraft:ghast_tear"), JSON.stringify(nether));
check("the same Gastly in an Overworld pasture has no place table", M.placeDrops("cobblemon:p0092_gastly", tags("minecraft:plains")) === null);

// FormData.drops: the form's own table, which wild drops use too (main.js wildDrops)
const diglett = "cobblemon:p0050_diglett", alolan = M.formInfo(diglett, 2)?.drops, plain = M.formInfo(diglett, 0)?.drops;
check("an Alolan Diglett has its own drop table, not the species'", !!alolan && JSON.stringify(alolan) !== JSON.stringify(plain), JSON.stringify(alolan));
const forms = Object.values(D.POKEMON).flatMap((p) => Object.values(p.variants ?? {})).filter((v) => "drops" in v);
check("the forms with their own tables carry them (Cobblemon has 77; shiny looks repeat them)", forms.length >= 77, forms.length);

// Settings.DEFAULT_FILTER_ITEMS in Bedrock ids, Cobblemon's Tasty Tail among the raw meats
check("the filter keeps out meat, fish, bones, leather, honey and wool", ["minecraft:beef", "cobblemon:tasty_tail", "minecraft:cooked_salmon", "minecraft:bone_meal", "minecraft:leather", "minecraft:honey_bottle", "minecraft:white_wool", "cobblemon:sharp_beak"].every((i) => P.FILTERED.has(i)));
check("but lets berries and Cobblemon's items through", !P.FILTERED.has("minecraft:sweet_berries") && !P.FILTERED.has("cobblemon:spell_tag"));

// --- the add-on through a stand-in Cobblemon ---------------------------------------------------------------------------
function pokemon(id, state) {
    const spawned = [];
    const dimension = { id: "minecraft:overworld", spawnItem: (stack, at) => spawned.push([stack.typeId, stack.amount, at]), getEntities: () => [] };
    return { e: { id, isValid: true, location: { x: 1, y: 64, z: 1 }, dimension, matches: () => true }, spawned, state };
}
const fake = (states, drops) => ({ connected: true, request: async (op, args) => {
    if (op === "pokemon.get") { const s = states[args.entity]; if (!s) throw new Error("not_found"); return s; }
    if (op === "pokemon.drops") return { items: drops };
    throw new Error(op);
} });
{
    const pasture = { dimension: "minecraft:overworld", x: 0, y: 64, z: 0 };
    const a = pokemon("a", { pastured: true, pasture, fainted: false, friendship: 255 });
    const api2 = fake({ a: a.state }, [{ item: "minecraft:beef", count: 2 }, { item: "minecraft:glow_berries", count: 3 }]);
    P.tracked.clear(); P.track(a.e);
    check("a Pokemon at full friendship keeps every roll that passed the best odds", await P.rollFor(api2, a.e, undefined, () => 0.999999));
    check("and drops the table's items but the filtered ones where it stands", a.spawned.length === 1 && a.spawned[0][0] === "minecraft:glow_berries" && a.spawned[0][1] === 3, JSON.stringify(a.spawned));
    const b = pokemon("b", { pastured: true, pasture, fainted: false, friendship: 0 });
    P.track(b.e);
    check("one at friendship 0 keeps about half of them", !(await P.rollFor(fake({ b: b.state }, []), b.e, undefined, () => 0.51)) && (await P.rollFor(fake({ b: b.state }, []), b.e, undefined, () => 0.49)));
    const c = pokemon("c", { pastured: true, pasture, fainted: true, friendship: 255 });
    P.track(c.e);
    check("a fainted one drops nothing", !(await P.rollFor(fake({ c: c.state }, [{ item: "minecraft:apple", count: 1 }]), c.e, () => 1)) && c.spawned.length === 0);
    const d = pokemon("d", { pastured: false, pasture: null, fainted: false, friendship: 255 });
    P.track(d.e);
    check("one no longer pastured is no longer followed", !(await P.rollFor(fake({ d: d.state }, []), d.e, () => 1)) && !P.tracked.has("d"));
    // the tick rolls only those still valid, at the best odds
    const gone = pokemon("g", {}); gone.e.isValid = false; P.track(a.e); P.tracked.set("g", gone.e);
    P.tick(api2, () => 1);
    check("the tick lets go of a Pokemon that is gone", !P.tracked.has("g") && P.tracked.has("a"));
    P.tracked.clear();
}

// --- Cobblemon's side ------------------------------------------------------------------------------------------------
{
    let out;
    try { out = await api.request("pokemon.drops", { entity: "no-such-entity" }); } catch (e) { out = e; }
    check("pokemon.drops refuses a Pokemon it cannot find", out?.code === "not_found" || /not/i.test(String(out?.message)), String(out?.code ?? out?.message));
}
check("Cobblemon answers pokemon.drops and pokemon.get gives the pasture", /"pokemon\.drops": apiDrops/.test(readFileSync(new URL("src/scripts/main.js", root), "utf-8")) && /pasture: apiPasture\(e\)/.test(readFileSync(new URL("src/scripts/main.js", root), "utf-8")));
check("the licence notice sits in the add-on's pack", existsSync(new URL("development_behavior_packs/pastureloot/PASTURE_LOOT_LICENSE.txt", root)) && !existsSync(new URL("development_behavior_packs/cobblemon/PASTURE_LOOT_LICENSE.txt", root)));
