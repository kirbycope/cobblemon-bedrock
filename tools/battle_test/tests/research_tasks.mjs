// scripts/research_tasks.js (Cobblemon Research Tasks): the packed master config, what counts for each kind of task, when a
// task and a species are done, the milestones and species rewards, the command, the editor's tasks and presets, the
// labels, main.js's hooks and what port.py writes for it
import { M, D, check, mod } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const R = await mod("research_tasks.js");
const data = await mod("research_tasks_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const fresh = () => R.emptyData();
R.setChanges(R.emptyChanges());

// --- the master config ----------------------------------------------------------------------------------------------------
const masterPath = new URL("java_researchtasks/res/data/cobblemonresearchtasks/default_config/master_config.json", root);
if (existsSync(masterPath)) {
    const master = JSON.parse(readFileSync(masterPath, "utf-8"));
    let same = 0, total = 0, first;
    for (const [key, spec] of Object.entries(master.tasks)) {
        const ours = R.tasksOf(key) ?? [];
        for (const [i, t] of spec.tasks.entries()) {
            total++;
            const o = ours[i] ?? {}, want = { title: null, ...t };
            const ok = Object.keys({ ...want, ...o }).every((k) => (o[k] ?? null) === (want[k] ?? null));
            if (ok) same++; else first ??= `${key} #${i}: ${JSON.stringify(o)} vs ${JSON.stringify(want)}`;
        }
    }
    check("every one of the mod's 6041 tasks unpacks to what master_config.json has", total === 6041 && same === total, first);
    const rewardsSame = Object.entries(master.rewards.species).every(([k, v]) => JSON.stringify(R.speciesRewards(k)) === JSON.stringify(v.map((s) => ({ id: s.id, count: s.count }))));
    check("every species reward and every tier is the mod's", rewardsSame
        && Object.entries(master.rewards.global.tiers).every(([n, v]) => JSON.stringify(R.tierRewards(Number(n))) === JSON.stringify(v.map((s) => ({ id: s.id, count: s.count })))));
}
check("1025 species, each with its tasks", R.allSpecies().length === 1025 && R.allSpecies().every((k) => R.tasksOf(k)?.length));
const bedrock = Object.keys(D.POKEMON);
check("every species in the add-on has tasks, matched by its identifier", bedrock.every((t) => R.tasksOf(t)?.length), bedrock.find((t) => !R.tasksOf(t)?.length));
check("a key is the identifier's path in letters and digits, so the mod's spaced keys meet Cobblemon's",
    R.keyOf("cobblemon:p0122_mrmime") === "mrmime" && R.keyOf("cobblemon:mr mime") === "mrmime" && R.keyOf("Tapu Koko") === "tapukoko" && R.keyOf("cobblemon:p0785_tapukoko") === "tapukoko");
check("Mr. Mime and Tapu Koko have their tasks (the mod's spaced keys matched nothing)", R.tasksOf("cobblemon:p0122_mrmime")?.length > 0 && R.tasksOf("cobblemon:p0785_tapukoko")?.length > 0);
{
    const klang = R.tasksOf("cobblemon:p0600_klang");
    check("a title keeps its species' name (packed as @)", klang[0].title === "Evolve Klink into Klang" && klang[1].title === "Defeat Pokémon with Klang" && klang[1].amount === 20);
    check("a knock-out task keeps its target species or type", klang.find((t) => t.type === "DEFEAT_SPECIES").targetSpecies === "lairon" && klang.find((t) => t.type === "DEFEAT_TYPE_COUNT").targetType === "fighting");
    check("a friendship task keeps its threshold", klang.find((t) => t.type === "FRIENDSHIP_AT_LEAST").friendship === 80);
    check("a spaced species' title names it as the mod wrote it", R.tasksOf("tapukoko").some((t) => t.title?.includes("Tapu Koko")));
}
check("the tables are small: the title table holds the shared titles once", data.RT_TITLES.length < 800 && data.RT_IDS.length === 163 && data.RT_ITEMS.length === 78);

// --- what counts ---------------------------------------------------------------------------------------------------------
const klangTask = (type) => R.tasksOf("klang").find((t) => t.type === type);
{
    const d = fresh();
    let r = R.onDefeat(d, "cobblemon:p0600_klang", "cobblemon:p0304_aron", ["steel", "rock"]);
    check("a knock-out counts for any-Pokemon tasks of the attacker's species", R.progress(d, "klang", klangTask("DEFEAT_ANY_COUNT")) === 1 && r.changed);
    check("but not for a species task of another target, nor a type task of another type",
        R.progress(d, "klang", klangTask("DEFEAT_SPECIES")) === 0 && R.progress(d, "klang", klangTask("DEFEAT_TYPE_COUNT")) === 0);
    R.onDefeat(d, "cobblemon:p0600_klang", "cobblemon:p0305_lairon", ["steel", "rock"]);
    check("a knock-out of the target species counts for its task, and finishes one of 1", R.isDone(d, "klang", klangTask("DEFEAT_SPECIES")));
    r = R.onDefeat(d, "klang", "machop", ["Fighting"]);
    check("a knock-out of the target type counts, the type in any case", R.progress(d, "klang", klangTask("DEFEAT_TYPE_COUNT")) === 1);
    r = R.onDefeat(d, "cobblemon:p0025_pikachu_none", "x", []);
    check("a species without tasks counts nothing", !r.changed);
    const spaced = R.tasksOf("mrmime").find((t) => t.type === "DEFEAT_SPECIES");
    if (spaced) {
        R.onDefeat(d, "mrmime", spaced.targetSpecies, []);
        check("a species task's target written with spaces still matches", R.progress(d, "mrmime", spaced) === 1);
    }
}
{
    const d = fresh(), t = klangTask("DEFEAT_ANY_COUNT");
    let told = [];
    for (let i = 0; i < 20; i++) told.push(...R.onDefeat(d, "klang", "rattata", ["normal"]).done);
    check("the knock-out that reaches the amount tells it once", told.length === 1 && told[0] === "Defeat Pokémon with Klang" && R.isDone(d, "klang", t));
    told = R.onDefeat(d, "klang", "rattata", ["normal"]).done;
    check("more after that tell nothing more", told.length === 0 && R.progress(d, "klang", t) === 21);
}
{
    const d = fresh(), cap = R.tasksOf("duraludon").find((t) => t.type === "CAPTURE_THIS");
    const r = R.onCapture(d, "cobblemon:p0884_duraludon");
    check("a capture finishes a capture task of 1 and marks it completed", R.isDone(d, "duraludon", cap) && d.s.duraludon.c.includes(cap.id) && r.done[0] === "Catch Duraludon");
}
{
    const d = fresh(), evo = klangTask("EVOLVE_THIS");
    d.s.klang = { p: { [evo.id]: 5 }, c: [] };
    check("an evolution task counts only once marked, whatever its progress", !R.isDone(d, "klang", evo));
    const r = R.onEvolve(d, "cobblemon:p0600_klang");
    check("evolving into the species marks it, and tells it", R.isDone(d, "klang", evo) && r.done[0] === "Evolve Klink into Klang");
    check("evolving into it again tells nothing", R.onEvolve(d, "klang").done.length === 0);
}
{
    const d = fresh(), lv = klangTask("LEVEL_UP_COUNT");
    R.onLevelUp(d, "klang", 3); R.onLevelUp(d, "klang", 0);
    check("levels gained add up, a level-up of none counting as one", R.progress(d, "klang", lv) === 4);
}
{
    const d = fresh(), fish = R.tasksOf("magikarp").find((t) => t.type === "FISH_THIS");
    R.onFish(d, "cobblemon:p0129_magikarp", "cobblemon:empty_bait");
    check("a Pokemon fished up counts for its fishing task, bait or none", R.progress(d, "magikarp", fish) === 1);
    R.setChanges({ tasks: { magikarp: [{ id: "f", type: "FISH_THIS", amount: 2, baitId: "oran_berry" }] } });
    const t = R.tasksOf("magikarp")[0];
    R.onFish(d, "magikarp", "cobblemon:sitrus_berry");
    check("a task with a bait counts only that bait", R.progress(d, "magikarp", t) === 0);
    R.onFish(d, "magikarp", "cobblemon:oran_berry"); R.onFish(d, "magikarp", "any");
    check("its bait, in any namespace form, or any", R.progress(d, "magikarp", t) === 2);
    check("its label names the bait", R.taskLabel("magikarp", t) === "Fish up 2× Magikarp using oran berry");
    R.setChanges(R.emptyChanges());
}
{
    let { track, blocks } = R.rideStep(undefined, { x: 0, y: 64, z: 0 });
    check("a ride starts measuring where it is", blocks === 0 && track.x === 0);
    ({ track, blocks } = R.rideStep(track, { x: 2.5, y: 80, z: 0 }));
    check("whole blocks ridden sideways count, the climb and the rest left over", blocks === 2 && Math.abs(track.rest - 0.5) < 1e-9);
    ({ blocks } = R.rideStep(track, { x: 3, y: 80, z: 0 }));
    check("the rest carries into the next second", blocks === 1);
    const d = fresh(), ride = R.tasksOf("tauros").find((t) => t.type === "RIDE_DISTANCE_BLOCKS") ?? R.allSpecies().map((k) => R.tasksOf(k).find((t) => t.type === "RIDE_DISTANCE_BLOCKS") && k).find(Boolean);
    const key = typeof ride === "string" ? ride : "tauros", task = R.tasksOf(key).find((t) => t.type === "RIDE_DISTANCE_BLOCKS");
    R.onRide(d, key, 2999);
    const told = R.onRide(d, key, 5).done;
    check("riding adds the blocks, and the one passing the distance tells it", R.progress(d, key, task) === 3004 && told.length === 1 && R.isDone(d, key, task));
}
{
    const d = fresh(), fr = klangTask("FRIENDSHIP_AT_LEAST");
    R.onFriendship(d, "klang", 50); R.onFriendship(d, "klang", 30);
    check("a friendship task keeps the highest friendship seen", R.progress(d, "klang", fr) === 50 && !R.isDone(d, "klang", fr));
    const r = R.onFriendship(d, "klang", 80);
    check("reaching the threshold marks it completed and tells it once", R.isDone(d, "klang", fr) && d.s.klang.c.includes(fr.id) && r.done.length === 1);
    check("seeing it again says nothing", R.onFriendship(d, "klang", 90).done.length === 0);
    check("a book line shows a friendship task's threshold, not 1", R.targetOf(fr) === 80);
}

// --- done, the milestones and the rewards -----------------------------------------------------------------------------------
{
    const d = fresh(), o = R.overall(d);
    check("no tasks done of 6041", o.total === 6041 && o.done === 0 && o.pct === 0);
    check("a milestone out of reach is refused", R.claimTier(d, 1).message === "Not enough completion for tier 1" && !d.g.length);
    R.completeSpecies(d, "klang");
    check("a species finished by the command is complete", R.isSpeciesComplete(d, "klang") && R.overall(d).done === R.tasksOf("klang").length);
    let r = R.claimSpecies(d, "cobblemon:p0600_klang");
    check("its reward is the mod's, once", r.message === "Claimed species reward" && r.items[0].id === "cobblemon:relic_coin" && r.items[0].count === 16 && d.r.includes("klang"));
    check("claimed, it is not given again", R.claimSpecies(d, "klang").message === null);
    check("an unfinished species' reward waits", R.claimSpecies(d, "duraludon").message === "Complete all tasks first");
    R.completeAll(d);
    check("every task done is 100%", R.overall(d).pct === 100);
    r = R.claimTier(d, 3);
    check("a reached milestone gives its tier's rewards and is claimed", r.message === "Completed Tier 3 of the Research Tasks" && r.items.length > 0 && d.g.includes(3));
    check("once", R.claimTier(d, 3).message === null && R.claimTier(d, 11).message === null);
    R.setChanges({ tiers: { 4: [] }, rewards: { duraludon: [] } });
    check("a tier or species with no rewards says so", R.claimTier(d, 4).message === "No rewards configured for tier 4" && R.claimSpecies(d, "duraludon").message === "No rewards configured for this Pokémon");
    R.setChanges(R.emptyChanges());
    R.resetRewards(d);
    check("reset rewards clears the claims", !d.g.length && !d.r.length && R.overall(d).pct === 100);
    R.resetTasks(d);
    check("reset tasks clears the progress", R.overall(d).done === 0);
}
{
    const d = fresh();
    check("complete counts each task it changed (completeOneTask)", R.completeSpecies(d, "klang") === R.tasksOf("klang").length);
    check("again, only the tasks it always marks count (friendship, capture, evolution)",
        R.completeSpecies(d, "klang") === R.tasksOf("klang").filter((t) => ["FRIENDSHIP_AT_LEAST", "CAPTURE_THIS", "EVOLVE_THIS"].includes(t.type)).length);
    check("a species with no tasks completes nothing", R.completeSpecies(d, "missingno") === 0);
}

// --- the labels ----------------------------------------------------------------------------------------------------------
check("the server's label is the title, or the mod's wording", R.taskLabel("klang", { type: "LEVEL_UP_COUNT", amount: 5 }) === "Level up Klang 5×"
    && R.taskLabel("klang", { type: "CAPTURE_THIS", amount: 1 }) === "Capture this Pokémon" && R.taskLabel("klang", { type: "DEFEAT_TYPE_COUNT", amount: 3, targetType: "fire" }) === "Defeat 3 fire-type Pokémon using Klang");
check("the book's label is its own wording", R.bookLabel("Klang", { type: "EVOLVE_THIS" }) === "Evolve a Pokemon into Klang" && R.bookLabel("Klang", { type: "FISH_THIS", amount: 2 }) === "Fish up this Pokémon 2×");
check("an editor card lists the task's fields", R.taskDetails({ amount: 5, targetType: "fire" }) === "Amount: 5 Type: fire" && R.taskDetails({ amount: 1 }) === "No additional parameters");

// --- the editor -------------------------------------------------------------------------------------------------------------
{
    const t = R.newTask("DEFEAT_SPECIES", { title: " ", amount: "x", targetSpecies: "pikachu", targetType: "fire", move: "tackle" }, "id1");
    check("a new task: no blank title, an amount that does not parse is 1, only its kind's fields", t.title === undefined && t.amount === 1 && t.targetSpecies === "pikachu" && t.targetType === undefined && t.move === "tackle");
    const f = R.newTask("FRIENDSHIP_AT_LEAST", { friendship: "120", amount: "9" }, "id2");
    check("a friendship task's threshold is its amount too", f.friendship === 120 && f.amount === 120);
    check("an evolution task's amount is 1", R.newTask("EVOLVE_THIS", { amount: "7" }, "id3").amount === 1);
    R.saveTasks("cobblemon:p0600_klang", [t]);
    check("saved tasks are the species' now", R.tasksOf("klang").length === 1 && R.tasksOf("klang")[0].id === "id1" && R.getChanges().tasks.klang);
    check("and the total follows them", R.overall(fresh()).total === 6041 - 6 + 1);
    R.setChanges(R.emptyChanges());
    check("the default preset is the mod's own config", R.tasksOf("klang").length === 6);
    check("a preset's name keeps letters, digits, _ and - only", R.presetName("My Preset!_v-2") === "MyPreset_v-2");
}
R.setChanges(R.emptyChanges());

// --- main.js --------------------------------------------------------------------------------------------------------------
const main = read("development_behavior_packs/cobblemon/scripts/main.js");
check("main.js imports the module", /import \* as research from "\.\/research_tasks\.js";/.test(main));
check("a knock-out, a capture, a fish, both evolutions and a level-up are counted",
    /rtDefeat\(foe\);/.test(main) && /research\.onCapture\(d, pokemon\.typeId\)/.test(main) && /research\.onFish\(d, pokemon\.typeId, cast\.bait\?\.id/.test(main)
    && (main.match(/research\.onEvolve\(d, /g) ?? []).length === 2 && /rtLevelUp\(f\.entity, level - startLevel\)/.test(main));
check("friendship is looked at every 10 ticks and rides every 20", /research\.FRIENDSHIP_TICKS\)/.test(main) && /research\.RIDE_TICKS\)/.test(main) && R.FRIENDSHIP_TICKS === 10 && R.RIDE_TICKS === 20);
check("the book opens on use and is given once on joining", /itemStack\?\.typeId === research\.BOOK/.test(main) && /data\.b = true; rtSave\(player\)/.test(main));
check("the command is registered with reset and complete", /add\("cobblemonresearchtasks"/.test(main) && /\["reset", "complete"\]/.test(main));
check("the editor is for operators in creative", /playerPermissionLevel >= 2 && player\.getGameMode\(\) === "Creative"/.test(main));
{
    const owner = { id: "p1", isValid: true };
    check("rtOwner finds no player for a wild Pokemon", M.rtOwner({ getDynamicProperty: () => undefined }) === undefined && M.rtOwner(undefined) === undefined);
    const uuid = M.rtUuid();
    check("a new task's id is a random UUID", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid) && uuid !== M.rtUuid(), uuid);
    void owner;
}

// --- port.py ---------------------------------------------------------------------------------------------------------------
const bp = "development_behavior_packs/cobblemon", rp = "development_resource_packs/cobblemon";
const book = JSON.parse(read(`${bp}/items/research_tasks/research_book.json`))["minecraft:item"];
check("the Research Book is an item of one to a stack, used like the mod's", book.description.identifier === R.BOOK && book.components["minecraft:max_stack_size"] === 1
    && book.components["minecraft:use_modifiers"] && book.components["minecraft:icon"] === "cobblemonresearchtasks_research_book");
const recipe = JSON.parse(read(`${bp}/recipes/cobblemonresearchtasks_research_book.json`))["minecraft:recipe_shapeless"];
check("its recipe is three paper and a Blue Apricorn, shapeless", recipe.ingredients.filter((i) => i.item === "minecraft:paper").length === 3
    && recipe.ingredients.some((i) => i.item === "cobblemon:blue_apricorn") && recipe.result.item === R.BOOK);
check("its name and icon", /item\.cobblemonresearchtasks:research_book\.name=Research Book/.test(read(`${rp}/texts/en_US.lang`))
    && existsSync(new URL(`${rp}/textures/items/cobblemonresearchtasks_research_book.png`, root)) && /cobblemonresearchtasks_research_book/.test(read(`${rp}/textures/item_texture.json`)));
check("the book's checkmark and gift icons", existsSync(new URL(`${rp}/${R.ICON_DONE}.png`, root)) && existsSync(new URL(`${rp}/${R.ICON_GIFT}.png`, root)));
check("the licence notice follows Modrinth's MIT and records the jar's MPL-2.0", /MIT/.test(read(`${bp}/RESEARCH_TASKS_LICENSE.txt`)) && /MPL-2\.0/.test(read(`${bp}/RESEARCH_TASKS_LICENSE.txt`)));
check("the mod's source stays out of git", /^\/java_researchtasks$/m.test(read(".gitignore")));
