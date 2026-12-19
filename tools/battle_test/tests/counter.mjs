// Cobblemon Counter, an add-on in its own packs (development_*_packs/cobbled_counter): the records, streaks and scores
// (counter.js), the chat line, the Counter's lines and commands, where a player's records live (store.js), what
// Cobblemon tells it (the form name on pokemon.captured, pokemon.fainted and pokemon.spawned), Cobblemon EX recording in
// place, and what port.py writes for it
import { M, check, mod, addonMod, flush, textOf } from "../harness.mjs";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, Counter's under scripts/addons
// in EX the copy of the scripts main.js runs from, so the store is the one Cobblemon records into
const own = (name) => (EX ? mod(`addons/cobbled_counter/${name}`) : addonMod("cobbled_counter", name));
const C = await own("counter.js");
const S = await own("store.js");
const core = globalThis[Symbol.for("cobblemon-api")];   // the core's host, as main.js started it
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const name = (s) => ({ pikachu: "Pikachu", vulpix: "Vulpix", unown: "Unown", aegislash: "Aegislash" })[s] ?? s;
const SET = (over = {}) => ({ ...C.SETTINGS, ...over });
const PIKACHU = "cobblemon:p0025_pikachu", VULPIX = "cobblemon:p0037_vulpix", UNOWN = "cobblemon:p0201_unown";

// --- the data ----------------------------------------------------------------------------------------------------------
check("counter: a species is its identifier's path, the dex number left off", C.speciesOf("cobblemon:p0025_pikachu") === "pikachu" && C.speciesOf("cobblemon:p0122_mrmime") === "mrmime");
check("counter: a look's form is Cobblemon's name for it (FormData.name), Normal for the species itself, as the events carry it",
    M.apiLook(VULPIX, 0).formName === "Normal" && M.apiLook(VULPIX, 2).formName === "Alola" && M.apiLook(VULPIX, 2).form === "alolan" && M.apiLook(UNOWN, 6).formName === "B",
    JSON.stringify([M.apiLook(VULPIX, 2), M.apiLook(UNOWN, 6)]));
check("counter: the mod's 33 species form overrides", (await own("counter_data.js")).COUNTER_OVERRIDES.length === 33);
check("counter: an override counts Blade Aegislash as the Normal one, and an Unown letter as Normal",
    C.overrideFor("aegislash", "Blade")?.form === "Normal" && C.overrideFor("unown", "B")?.form === "Normal" && C.overrideFor("pikachu", "Normal") === null);

// --- records and streaks ---------------------------------------------------------------------------------------------------
{
    const d = C.emptyData();
    C.record(d, "ko", "pikachu", "Normal"); const r = C.record(d, "ko", "pikachu", "Normal");
    check("counter: a record adds to the count and the streak goes on", r.count === 2 && r.streak === 2 && d.ko.streak.species === "pikachu");
    const v = C.record(d, "ko", "vulpix", "Normal");
    check("counter: another species starts the streak again at 1, the counts kept", v.streak === 1 && C.countScore(d, "ko", "pikachu") === 2 && C.streakScore(d, "ko", "pikachu") === 0);
    const a = C.record(d, "ko", "vulpix", "Alola");
    check("counter: another form of the same species breaks the streak too", a.streak === 1 && d.ko.streak.form === "Alola");
    check("counter: each counter type keeps its own", C.countScore(d, "capture") === 0 && C.countScore(d, "ko") === 4);
    const u = C.emptyData(); C.record(u, "capture", "unown", "B"); const u2 = C.record(u, "capture", "unown", "C");
    check("counter: overridden forms share a streak (every Unown letter is Normal)", u2.streak === 2 && u2.form === "Normal" && C.countScore(u, "capture", "unown", "Z") === 2);
    const g = C.emptyData(), s = SET({ ignoreFormFor: ["hatch"] });
    C.record(g, "hatch", "vulpix", "Normal", s); const g2 = C.record(g, "hatch", "vulpix", "Alola", s);
    check("counter: a counter type in ignoreFormFor counts every form as one (untracked)", g2.form === "untracked" && g2.streak === 2 && C.streakScore(g, "hatch", "vulpix", "Normal", s) === 2);
    check("counter: a species' count is every form's, a form's its own", C.countScore(d, "ko", "vulpix") === 2 && C.countScore(d, "ko", "vulpix", "Alola") === 1);
    check("counter: a streak score with no species is the streak's count", C.streakScore(d, "ko") === 1);
    C.breakStreak(d, "ko");
    check("counter: breakStreak with no cause leaves no streak at all", d.ko.streak.species === C.EMPTY && d.ko.streak.count === 0);
    C.setScore(d, "capture", "streak", "pikachu", "Normal", 30);
    check("counter: a streak set is that species and form's", C.streakScore(d, "capture", "pikachu", "Normal") === 30 && C.streakScore(d, "capture", "vulpix", "Normal") === 0);
    C.adjustScore(d, "capture", "count", "pikachu", "Normal", -5);
    check("counter: a score is never taken under 0", C.countScore(d, "capture", "pikachu", "Normal") === 0);
    const old = C.normalize({ ko: { count: { pikachu: { Normal: 3 } }, streak: { species: "pikachu", form: "Normal", count: 3 } } });
    check("counter: saved records missing a counter type get an empty one", old.capture.streak.species === C.EMPTY && old.ko.count.pikachu.Normal === 3);
}

// --- what is told and shown ---------------------------------------------------------------------------------------------------
check("counter: a record is told with its count and streak", C.broadcastLine("ko", "Pikachu", "Normal", 12, 5) === "Knocked out a Pikachu (Count 12/Streak 5)");
check("counter: a form other than Normal is named after the species", C.broadcastLine("capture", "Vulpix", "Alola", 1, 1) === "Captured a Vulpix Alola (Count 1/Streak 1)");
check("counter: a set count is told without a streak", C.broadcastLine("fish", "Magikarp", "Normal", 30, null) === "Fished a Magikarp (Count 30)");
check("counter: noBroadcastFor and minimumStreakForBroadcast keep it quiet",
    C.broadcastLine("ko", "Pikachu", "Normal", 1, 1, SET({ noBroadcastFor: ["ko"] })) === null && C.broadcastLine("ko", "Pikachu", "Normal", 1, 4, SET({ minimumStreakForBroadcast: 5 })) === null
    && C.broadcastLine("ko", "Pikachu", "Normal", 1, 5, SET({ minimumStreakForBroadcast: 5 })) !== null);
{
    const d = C.emptyData();
    C.record(d, "capture", "pikachu", "Normal"); C.record(d, "capture", "pikachu", "Normal"); C.record(d, "ko", "vulpix", "Alola");
    const streak = C.tooltipLines(d, null, name);
    check("counter: the Counter in Streak Mode: each counter type's streak, or none", streak[0] === "§3Streak Mode" && streak[1] === "Captured 2 Pikachu in a row"
        && streak[2] === "Knocked out 1 Alola Vulpix in a row" && streak[3] === "No active resurrection streak" && streak.at(-1) === "§2Use on a Pokemon to switch to Count Mode", streak.join(" | "));
    const count = C.tooltipLines(d, { species: "pikachu", form: "Normal" }, name);
    check("counter: used on a Pokemon, its species and form's counts (Count Mode)", count[0] === "§2Count Mode" && count[1] === "Captured 2 Pikachu" && count[2] === "Knocked out 0 Pikachu"
        && count.at(-1) === "§3Use to switch to Streak Mode", count.join(" | "));
}
{
    const d = C.emptyData();
    C.record(d, "capture", "pikachu", "Normal"); C.record(d, "capture", "vulpix", "Normal");
    const get = C.runCommand(d, { action: "get", player: "Ash", type: "capture", scoreType: "count" }, name);
    check("counter: /cobbled_counter get: the player's total", get.score === 2 && get.text === "Ash Capture Count: 2", get.text);
    const sp = C.runCommand(d, { action: "get_species", player: "Ash", type: "capture", scoreType: "streak", species: "vulpix" }, name);
    check("counter: get_species: a species' score", sp.score === 1 && sp.text === "Ash Vulpix Capture Streak: 1", sp.text);
    const fm = C.runCommand(d, { action: "get_form", player: "Ash", type: "capture", scoreType: "count", species: "pikachu", form: "Normal" }, name);
    check("counter: get_form: a form's score", fm.text === "Ash Pikachu Normal Capture Count: 1", fm.text);
    const set = C.runCommand(d, { action: "set", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 30 }, name);
    check("counter: set, add and reduce change a score and say so in the mod's words", set.text === "Set Ash Knock Out Streak to 30" && C.streakScore(d, "ko", "pikachu", "Normal") === 30
        && C.runCommand(d, { action: "add", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 5 }, name).text === "Added 5 to Ash Knock Out Streak"
        && C.runCommand(d, { action: "reduce", player: "Ash", type: "ko", scoreType: "streak", species: "pikachu", form: "Normal", score: 10 }, name).text === "Reduced 10 by Ash Knock Out Streak"
        && C.streakScore(d, "ko", "pikachu", "Normal") === 25);
    check("counter: a change needs a species, a form and a score", !!C.runCommand(d, { action: "set", player: "Ash", type: "ko", scoreType: "count" }, name).error);
}

// --- the store: a player's records ------------------------------------------------------------------------------------------
const fakePlayer = (id = "p1") => {
    const props = new Map(), said = [];
    return { id, name: "Ash", isValid: true, said, props, getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)),
        sendMessage: (t) => said.push(textOf(t)), getComponent: () => undefined, onScreenDisplay: { setActionBar: (t) => said.push(`bar:${t}`) } };
};
const fakeMon = (typeId, variant = 0) => {
    const props = new Map();
    return { typeId, id: `m-${Math.random()}`, isValid: true, props, getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)),
        getDynamicPropertyIds: () => [...props.keys()], getTags: () => [], hasTag: () => false, getComponent: (c) => (c === "minecraft:variant" ? { value: variant } : undefined) };
};
{
    const player = fakePlayer("rec1");
    S.record(player, PIKACHU, "Normal", "ko", "Pikachu"); S.record(player, "pikachu", "Normal", "ko");
    check("counter: a record (by entity type or by Counter's id) is saved on the player and told in chat",
        player.said.at(-1) === "Knocked out a Pikachu (Count 2/Streak 2)" && JSON.parse(player.props.get(C.DATA)).ko.count.pikachu.Normal === 2, player.said.join(" | "));
    S.record(player, VULPIX, "Alola", "capture", "Vulpix");
    check("counter: a regional look is recorded as its form", player.said.at(-1) === "Captured a Vulpix Alola (Count 1/Streak 1)");
    const big = fakePlayer("rec2"), data = S.data(big);
    for (let n = 0; n < 1200; n++) (data.ko.count[`species_with_a_long_name_${n}`] = { Normal: n });
    S.save(big);
    check("counter: records too long for one property are kept in pieces, and read back whole", big.props.has(`${C.DATA}_1`) && [...big.props.values()].every((v) => typeof v !== "string" || v.length <= 8000));
    const fresh = fakePlayer("rec3"); for (const [k, v] of big.props) fresh.props.set(k, v);
    check("counter: the pieces read back as the records", S.data(fresh).ko.count.species_with_a_long_name_1199.Normal === 1199);
    // a species whose name is not known yet is asked of Cobblemon, and the line told once it answers
    S.setLookup(async (species) => (species === "mew" ? "Mew" : null));
    const asker = fakePlayer("rec4");
    S.record(asker, "cobblemon:p0151_mew", "Normal", "capture");
    await null; await null; await null;
    check("counter: a species' name it does not know is asked of Cobblemon (species.get)", asker.said.at(-1) === "Captured a Mew (Count 1/Streak 1)" && S.nameOf("mew") === "Mew", asker.said.join(" | "));
    S.setMode(asker, { species: "mew", form: "Normal" });
    check("counter: Count Mode is kept on the player", S.mode(asker)?.species === "mew" && S.lines(asker)[1] === "Captured 1 Mew");
    S.setMode(asker, null);
    check("counter: and Streak Mode is no mode", S.mode(asker) === null && S.lines(asker)[0] === "§3Streak Mode");
}

// --- what Cobblemon tells it --------------------------------------------------------------------------------------------------
{
    const got = [];
    const hello = core.hello({ v: 1, from: "counter_watch", instance: "c1", name: "watch", version: "1.0.0", api: "^1.0.0", events: ["pokemon.fainted", "pokemon.spawned", "pokemon.captured"], answers: [] },
        { deliver: (event, data) => got.push([event, data]), serve: async () => ({}) });
    const player = fakePlayer("ko1"), wild = { entity: fakeMon(VULPIX, 2) };
    M.recordBattleFaint({ player, foe: wild, trainer: null }, wild, "foe", null);
    const owned = { entity: fakeMon(PIKACHU) }; owned.entity.props.set("cobblemon:owner", "someone");
    M.recordBattleFaint({ player, foe: owned, trainer: null }, owned, "foe", null);
    await null; await null;
    const [a, b] = got.filter(([e]) => e === "pokemon.fainted").map(([, d]) => d);
    check("counter: Cobblemon tells pokemon.fainted with the species, its form's name, its side, whether it was wild and the battle's players",
        hello.ok && a?.species === VULPIX && a.form === "alolan" && a.formName === "Alola" && a.side === "foe" && a.wild === true && a.players.join() === "ko1" && b?.wild === false, JSON.stringify(got));
    const vanilla = read("development_behavior_packs/cobblemon/scripts/main.js");
    check("counter: and pokemon.spawned for a fossil revived, a Pokemon fished up and one drawn by a snack, and pokemon.captured, each with the look",
        ['cause: "fossil"', 'cause: "fished"', 'cause: "snack"', 'cause: "natural"'].every((c) => vanilla.includes(`...apiLook(`) && vanilla.includes(c))
        && /apiEmit\("pokemon\.captured", \{[^}]*\.\.\.look/.test(vanilla));
    if (EX) {
        const ex = fakePlayer("ko2");
        M.recordBattleFaint({ player: ex, foe: wild, trainer: null }, wild, "foe", null);
        M.recordBattleFaint({ player: ex, foe: owned, trainer: null }, owned, "foe", null);
        check("counter: in Cobblemon EX, Cobblemon records a wild KO in place, and not another's Pokemon", S.data(ex).ko.count.vulpix?.Alola === 1 && !S.data(ex).ko.count.pikachu
            && ex.said.at(-1) === "Knocked out a Vulpix Alola (Count 1/Streak 1)", ex.said.join(" | "));
        M.ctrRecord(ex, PIKACHU, 0, "hatch");
        check("counter: and a hatch, which only Cobblemon EX has", S.data(ex).hatch.count.pikachu?.Normal === 1);
    } else {
        check("counter: Cobblemon alone records nothing itself", !vanilla.includes("ctrRecord") && !vanilla.includes("cobbled_counter"));
    }
}
flush();

// --- main.js, the commands and the packs ------------------------------------------------------------------------------------
{
    const main = read("development_behavior_packs/cobbled_counter/scripts/main.js");
    check("counter: main.js records from the events in its own pack only, and maps the spawn causes",
        /if \(!inPack\) \{[\s\S]*"pokemon\.captured"[\s\S]*"pokemon\.fainted"[\s\S]*"pokemon\.spawned"/.test(main) && main.includes('fossil: "resurrection", fished: "fish", snack: "snack"'));
    check("counter: the command and the settings event in the namespace it is given", main.includes("`${ns}:cobbled_counter`") && main.includes("`${ns}:counter_config`")
        && main.includes("counter.loadSettings()") && main.includes("playerPermissionLevel < 2"));
    check("counter: a use of the Counter looks where the player does, since a usable item's press on a Pokemon arrives as a use",
        /itemUse\.subscribe\(\(\{ source: player, itemStack \}\) => \{\s+if \(itemStack\?\.typeId !== counter\.ITEM[\s\S]{0,200}getEntitiesFromViewDirection/.test(main) && main.includes('"pokemon.get"'));
    const parts = json("tools/split/parts.json").parts.cobbled_counter;
    const bp = json("development_behavior_packs/cobbled_counter/manifest.json"), rp = json("development_resource_packs/cobbled_counter/manifest.json");
    const cobblemon = json("development_resource_packs/cobblemon/manifest.json");
    check("counter: its own packs, on parts.json's UUIDs and Cobblemon's version", parts.extracted && bp.header.uuid === parts.uuids.behavior_header && rp.header.uuid === parts.uuids.resource_header
        && (EX || bp.header.version.join() === cobblemon.header.version.join()) && bp.modules.some((m) => m.type === "script" && m.entry === "scripts/main.js"));
    check("counter: its cobblemon-api library is the one in api/", read("development_behavior_packs/cobbled_counter/scripts/cobblemon-api.js") === read("api/cobblemon-api.js"));
    const item = json("development_behavior_packs/cobbled_counter/items/counter.json");
    check("counter: the Counter item stacks to one and shows its icon", item["minecraft:item"].description.identifier === "cobblemon:counter" && item["minecraft:item"].components["minecraft:max_stack_size"] === 1
        && existsSync(new URL("development_resource_packs/cobbled_counter/textures/items/cobbled_counter_counter.png", root))
        && json("development_resource_packs/cobbled_counter/textures/item_texture.json").texture_data.cobbled_counter_counter.textures[0] === "textures/items/cobbled_counter_counter");
    const recipe = json("development_behavior_packs/cobbled_counter/recipes/cobbled_counter_counter.json")["minecraft:recipe_shaped"];
    check("counter: its recipe is the mod's: a stone button over stone round a redstone", recipe.pattern.join("|") === "AB |BCB| B " && recipe.key.A.item === "minecraft:stone_button" && recipe.key.C.item === "minecraft:redstone");
    check("counter: its name", read("development_resource_packs/cobbled_counter/texts/en_US.lang").includes("item.cobblemon:counter.name=Counter"));
    check("counter: its licence notice", /MIT License/.test(read("development_behavior_packs/cobbled_counter/COUNTER_LICENSE.txt")) && read("development_behavior_packs/cobbled_counter/COUNTER_LICENSE.txt").includes("Timothy Metcalfe"));
    if (EX) {
        const scripts = "development_behavior_packs/cobblemon/scripts";
        check("counter: EX holds all of it: its scripts, its item, its name and its licence", existsSync(new URL(`${scripts}/addons/cobbled_counter/store.js`, root)) && read(`${scripts}/ex.js`).includes("./addons/cobbled_counter/main.js")
            && existsSync(new URL("development_behavior_packs/cobblemon/items/counter.json", root)) && read("development_resource_packs/cobblemon/texts/en_US.lang").includes("item.cobblemon:counter.name=Counter")
            && /MIT License/.test(read("development_behavior_packs/cobblemon/COUNTER_LICENSE.txt")));
    } else {
        check("counter: Cobblemon's packs hold none of Counter: no item, no recipe, no name, no licence", !existsSync(new URL("development_behavior_packs/cobblemon/items/counter/counter.json", root))
            && !existsSync(new URL("development_behavior_packs/cobblemon/recipes/cobbled_counter_counter.json", root)) && !read("development_resource_packs/cobblemon/texts/en_US.lang").includes("item.cobblemon:counter")
            && !existsSync(new URL("development_behavior_packs/cobblemon/COUNTER_LICENSE.txt", root)));
    }
}
