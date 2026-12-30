// The Starter and Pokedex screens in the player's language: their names, categories, regions, filters and stat names go
// into fixed fields as bare lang keys padded with "`" (the screen takes them off), and a species' Pokedex text goes last
// as a translated message, so the body is a message: the fields as text, then that key
import { M, check, mod } from "../harness.mjs";
import { shown } from "../stub_ui.mjs";

const { STARTER_LAYOUT } = await mod("starters.js");
const { DEX_LAYOUT } = await mod("dex_layout.js");
// the fields as the screen reads them: each its width in bytes, the "`" padding off
const fieldsOf = (layout, body) => {
    const head = typeof body === "string" ? body : body?.rawtext?.[0]?.text ?? "", bytes = Buffer.from(head, "utf-8"), out = {};
    let at = 0;
    for (const [key, width] of layout) {
        if (!width) break;
        out[key] = bytes.subarray(at, at + width).toString("utf-8").replace(/`/g, "").trim();
        at += width;
    }
    return out;
};
const player = (id) => {
    const props = {};
    return { id, name: id, isValid: true, getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { props[k] = v; }, getDynamicPropertyIds: () => Object.keys(props),
             location: { x: 0, y: 0, z: 0 }, dimension: { getEntities: () => [] }, sendMessage() { }, playSound() { } };
};

// the Starter screen, with the first category's first starter chosen
M.openStarter(player("starter-text"));
const starter = shown.at(-1);
check("the Starter screen opens", starter?.title === "cbm:starter", JSON.stringify(starter?.title));
const sf = fieldsOf(STARTER_LAYOUT, starter?.body);
check("the starter's name goes as its species key", /^entity\.cobblemon:p\d{4}_\w+\.name$/.test(sf.name), sf.name);
check("the categories go as Java's keys", sf.c0name.startsWith("cobblemon.starterselection.category."), sf.c0name);
const sl = starter?.body?.rawtext?.at(-1);
check("the starter's Pokedex text goes last as Java's key", /^cobblemon\.species\.\w+\.desc$/.test(sl?.translate ?? ""), JSON.stringify(sl));
check("in English it reads as before", String(starter?.body).includes(" "), String(starter?.body).slice(-40));

// the Pokedex at rest: the region and filter as Java's keys, an empty search for the hint
M.openDex(player("dex-text"));
const dex = shown.at(-1), df = fieldsOf(DEX_LAYOUT, dex?.body);
check("the Pokedex opens", dex?.title === "cbm:pokedex", JSON.stringify(dex?.title));
check("its region is Java's key", df.region.startsWith("cobblemon.ui.pokedex.region."), df.region);
check("its filter is Java's key", df.filter === "cobblemon.ui.pokedex.filter.all", df.filter);
check("an empty search reads empty, for the hint", df.search === "", JSON.stringify(df.search));

// an entry met only as a female or a shiny keeps its species' translated name (a look of the same name, not a form)
const fan = player("dex-female");
M.register(fan, "cobblemon:p0001_bulbasaur", 2, 2);
M.openDex(fan, "red", { region: 0, page: 0, filter: 0, chosen: 0, tab: "i" });
const ef = fieldsOf(DEX_LAYOUT, shown.at(-1)?.body);
check("a female-only entry's name is its species key", ef.name === "entity.cobblemon:p0001_bulbasaur.name", ef.name);

// the Size tab: the weight and height as the bold text before and after the number, each a key, the number between
M.register(fan, "cobblemon:p0001_bulbasaur", 0, 2);
M.openDex(fan, "red", { region: 0, page: 0, filter: 0, chosen: 0, tab: "z" });
const zf = fieldsOf(DEX_LAYOUT, shown.at(-1)?.body);
check("the weight is its keys and the number", zf.ltitle === "cbm.dex.weight.pre" && zf.lpost === "cbm.dex.weight.post" && /6\.9$/.test(zf.lval), JSON.stringify([zf.ltitle, zf.lval, zf.lpost]));
check("the height is its keys and the number", zf.rtitle === "cbm.dex.height.pre" && zf.rpost === "cbm.dex.height.post" && /0\.7$/.test(zf.rval), JSON.stringify([zf.rtitle, zf.rval, zf.rpost]));
// the Drops tab: each line Java's drops_display with the item's own name key, its amount and its chance
const line = M.dropLine(["cobblemon:revive", "1-2", 2.5, "Revive"]);
check("a drop reads as Java's line in English", String(line) === "Revive 1-2\u00d7 2.5%", String(line));
check("its item is the item's own key", JSON.stringify(line).includes('"translate":"item.cobblemon:revive.name"'), JSON.stringify(line));
const bone = M.dropLine(["minecraft:bone", "1", null, "Bone"]);
check("a vanilla item goes by Bedrock's key, with no chance when Java shows none", JSON.stringify(bone).includes('"translate":"item.bone.name"') && String(bone) === "Bone 1\u00d7", String(bone));
check("an item Bedrock lacks keeps its English name", String(M.dropLine([null, "1", 50, "Eye of Ender"])) === "Eye of Ender 1\u00d7 50%");

// the screens' fixed words are keys, and each Pokedex stat is its name's key and its value in a row
import { readFileSync } from "node:fs";
const ui = JSON.parse(readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8"));
const named = (name) => { let hit; (function walk(n) { if (!n || typeof n !== "object" || hit) return; if (n[name]) hit = n[name]; Object.values(n).forEach(walk); })(ui); return hit; };
check("the Starter's title and button are Java's keys", named("title")?.text !== undefined && named("choose_l")?.text === "cobblemon.ui.starter.choosebutton", named("choose_l")?.text);
check("the Pokedex's search hint shows while the search is empty", named("search_hint")?.text === "cbm.dex.search" && JSON.stringify(named("search_hint").bindings).includes("= '')"));
check("a Pokedex stat is its name and value in a row", JSON.stringify(named("statatk")?.controls?.map((c) => Object.keys(c)[0])) === JSON.stringify(["statatk", "svalatk"]));
check("the move info's words are Java's keys", named("ml_power")?.text === "cobblemon.ui.power" && named("moves_title")?.text === "cbm.bold.moves");
check("the Pokedex's titles are rows of key, number, key", JSON.stringify(named("l_items")?.controls?.map((c) => Object.keys(c)[0])) === JSON.stringify(["ltitle", "lval", "lpost"]));
check("the ride behaviour line is its name and kind by Java's keys", JSON.stringify(named("sstyle")?.controls?.map((c) => Object.keys(c)[0])) === JSON.stringify(["sname", "sbar", "skind"]));

{
    const p = player("dex-reopen"), state = { region: 0, page: 0, filter: 0, chosen: null, tab: "i" };
    M.openDex(p, "red", state);
    const first = state.dexView;
    state.page++;
    M.openDex(p, "red", state);
    check("a page turn reuses the region search and counts", state.dexView === first && state.page === 1);
    p.setDynamicProperty("cobblemon:dex_n", "2");
    M.openDex(p, "red", state);
    check("a new catch refreshes the region", state.dexView !== first && state.dexView.s.includes("2"));
    const old = state.dexView;
    state.search = "missing";
    M.openDex(p, "red", state);
    check("changing the search discards old results", state.dexView !== old && !state.dexView.entries.length);
    check("field padding preserves multibyte characters", M.padBytes("abc", 2) === "ab" && M.padBytes("é中", 4) === "é  " && M.padBytes("⚡", 4, "`") === "⚡`");
}
