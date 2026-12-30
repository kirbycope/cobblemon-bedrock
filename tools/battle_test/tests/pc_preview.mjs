// Issue 70: StorageWidget's preview. While nothing is grabbed, Cobblemon's PC shows the Pokemon under the cursor in the
// info panel (PCGUI.setPreviewPokemon on hover); here each slot button's text carries its Pokemon (PC_SLOT_LAYOUT) and
// the slot's hover state, which a controller's focus also shows, draws it over the info panel
import { readFileSync } from "node:fs";
import { M, D, check, mod } from "../harness.mjs";

const { PC_SLOT_LAYOUT } = await mod("pc_layout.js");
const player = { id: "preview-tester" };
const ivs = { hp: 31, atk: 20, def: 10, spa: 5, spd: 1, spe: 0 };
const rec = { t: "cobblemon:p0001_bulbasaur", v: 0, lv: 17, xp: 0, mv: JSON.stringify(["tackle", "vinewhip"]), f: false, hp: 1, n: "Bulby",
              k: { "cobblemon:ivs": JSON.stringify(ivs), "cobblemon:evs": JSON.stringify({ hp: 4, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }), "cobblemon:nature": "modest", "cobblemon:gender": "male" } };

// the text read back field by field as the screen reads it: each field its width in bytes, the item what is left
function decode(text) {
    const bytes = Buffer.from(text, "utf-8"), out = {};
    let at = 0;
    for (const [key, width] of PC_SLOT_LAYOUT) {
        out[key] = (width ? bytes.subarray(at, at + width) : bytes.subarray(at)).toString("utf-8").trim().replace(/`/g, "");   // the screen takes the key fields' "`" off
        at += width;
    }
    return out;
}
const info = decode(M.pcSlotText(player, rec, null, "i"));
check("a slot's text carries its Pokemon's name, level and portrait", info.name === "Bulby" && info.level.includes("17") && info.portrait === "i0100", JSON.stringify(info));
check("its nature, ability and moves go as lang keys, which the screen shows in the player's language",
      info.nature === "cobblemon.nature.modest" && info.ability === "cobblemon.ability.overgrow" && info.move0 === "cobblemon.move.tackle", JSON.stringify(info));
check("and the page shown, with its nature and moves on the info page", info.page === "i" && info.nature.length > 0 && info.move0.length > 0, JSON.stringify(info));
const stats = decode(M.pcSlotText(player, rec, null, "v"));
check("on the IV page its IVs, HP to Speed", ["31", "20", "10", "5", "1", "0"].every((n, i) => stats[`sv${i}`].replace(/§./g, "") === n), JSON.stringify(stats));
check("the held item's texture comes last, unpadded", info.item.startsWith("textures/"), info.item);

// a Pokemon stored before it rolled its IVs and nature (caught and never battled with) rolls them as the box is shown
const old = [{ t: "cobblemon:p0004_charmander", v: 0, lv: 5, k: {} }, null, rec];
const rolled = M.rollMissing(old), first = JSON.stringify(old);
check("a stored Pokemon without IVs, a nature or a gender rolls them once and keeps them", rolled && JSON.parse(old[0].k["cobblemon:ivs"]).hp >= 0
      && ["male", "female"].includes(old[0].k["cobblemon:gender"]) && D.NATURES[old[0].k["cobblemon:nature"]] && !M.rollMissing(old) && JSON.stringify(old) === first, first);
check("and shows that nature", decode(M.pcSlotText(player, old[0], null, "i")).nature === `cobblemon.nature.${old[0].k["cobblemon:nature"]}`);
check("one with IVs and no nature rolls only the nature, and a nature it has stays", (() => {
    const half = { ...rec, k: { ...rec.k } }; delete half.k["cobblemon:nature"];
    return M.rollMissing([half]) && D.NATURES[half.k["cobblemon:nature"]] && half.k["cobblemon:ivs"] === rec.k["cobblemon:ivs"] && rec.k["cobblemon:nature"] === "modest";
})());
const stored = (t, k) => { const r = { t, v: 0, lv: 5, k }; M.rollMissing([r]); return r.k; };
check("one a command stored as cobblemon:jolly is Jolly", stored("cobblemon:p0004_charmander", { "cobblemon:nature": "cobblemon:jolly" })["cobblemon:nature"] === "jolly");
check("one of no gender is genderless, and a gender it has stays", stored("cobblemon:p0081_magnemite", {})["cobblemon:gender"] === "genderless"
      && stored("cobblemon:p0004_charmander", { "cobblemon:gender": "female" })["cobblemon:gender"] === "female");
const out = { t: "cobblemon:p0004_charmander", v: 0, lv: 5, p: "pasture", k: { "cobblemon:ivs": JSON.stringify(ivs) } };
check("one out in a pasture is left the nature it has itself", !M.rollMissing([out]) && out.k["cobblemon:nature"] === undefined);

// the screen: every slot button, the box's 30 and the party's 6, draws the preview while hovered or pressed and not at rest,
// at the screen's corner, and only while its text is not empty. Pressed shows the hover child (pressed_control) rather
// than a copy of it, and the box's 30 shown with the options draw none: every control here is built for every form the
// game opens
const ui = JSON.parse(readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8"));
const found = {};
(function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
        const m = key.match(/^button_(\d+)(_opts)?$/);
        if (m && value?.controls && +m[1] < 36 && Object.keys(node).length === 1) (found[key] ??= []).push(value);
        walk(value);
    }
})(ui.cobblemon_pc);
const slots = Object.entries(found).filter(([k]) => +k.match(/\d+/)[0] < 36);
const ok = (b) => {
    const states = Object.fromEntries(b.controls.map((s) => Object.entries(s)[0]));
    const preview = (s) => s?.controls?.find((c) => c.preview)?.preview;
    const p = preview(states.hover);
    return p && b.pressed_control === "hover" && !states.pressed && !preview(states.default) && p.offset[0] <= 0 && p.offset[1] <= 0
        && JSON.stringify(p.bindings).includes("(not (#form_button_text = ''))");
};
const plain = (b) => !b.controls.some((s) => Object.values(s)[0]?.controls?.some((c) => c.preview));
check("all 36 slots preview their Pokemon on hover", slots.filter(([k]) => !k.endsWith("_opts")).length === 36
      && slots.filter(([k]) => !k.endsWith("_opts")).every(([, list]) => list.every(ok)));
check("the 30 shown with the options draw no preview", slots.filter(([k]) => k.endsWith("_opts")).length === 30
      && slots.filter(([k]) => k.endsWith("_opts")).every(([, list]) => list.every(plain)));

// the box title and the filter are key fields: a default box name goes as its key, and while the filter is empty a grey
// "Filter" (Java's own key) shows in its place, in the player's language
const { PC_KEYS } = await mod("pc_layout.js");
const named = (name) => { let hit; (function walk(n) { if (!n || typeof n !== "object" || hit) return; if (n[name]) hit = n[name]; Object.values(n).forEach(walk); })(ui); return hit; };
const hint = named("filter_hint");
check("the box title and the filter are key fields", PC_KEYS.includes("box") && PC_KEYS.includes("filter"), JSON.stringify(PC_KEYS));
check("an empty filter shows the grey Filter key", hint?.text === "cobblemon.ui.pc.filter" && JSON.stringify(hint.bindings).includes("= '')") && hint.color?.[0] < 1, JSON.stringify(hint));
const slash = named("slash");
check("the Summary's type slash is field tsep, not a hidden fixed label", slash?.text === "#value" && !JSON.stringify(slash.bindings).includes("#visible"), JSON.stringify(slash));

// the Summary's bold words are keys whose text starts "§l" (port.py bold_text), not "§l" and English: the Stats tabs,
// grey off and white on by the label's colour, the Ride labels and the Other page's bar names
const labels = [];
(function walk(n) { if (!n || typeof n !== "object") return; if (n.type === "label" && typeof n.text === "string") labels.push(n.text); Object.values(n).forEach(walk); })(ui);
const offTab = named("stabn0off"), onTab = named("stabn0on");
check("the Stats tabs are bold keys, grey under white", offTab?.text === "cbm.bold.stat" && onTab?.text === "cbm.bold.stat" && offTab.color?.[0] < 1, JSON.stringify([offTab, onTab]));
check("the Ride labels and bar names are bold keys", named("rl0")?.text === "cbm.bold.accel" && labels.includes("cbm.bold.bar.friendship"), named("rl0")?.text);
check("no Summary label is bold English any more", !labels.some((t) => /^§l(Stat|IVs|EVs|Ride|Other|Friendship|Fullness|Accel\.|Skill|Stamina|Jump)$/.test(t)));
// the PC's Release button, while a Pokemon is chosen: its text Java's key in bold, which the button's label shows translated
const { shown } = await import("../stub_ui.mjs");
const props = {};
const owner = { id: "pc-release", name: "T", getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { props[k] = v; }, getDynamicPropertyIds: () => Object.keys(props),
                location: { x: 0, y: 0, z: 0 }, dimension: { getEntities: () => [] }, playSound() { } };
M.openPc(null, owner, { box: 0, sel: { kind: "box", box: 0, slot: 0 } });
const release = shown.at(-1)?.buttons[38]?.text;
check("the Release button's text goes as Java's key, bold", JSON.stringify(release) === JSON.stringify({ rawtext: [{ text: "§l" }, { translate: "cobblemon.ui.pc.release" }] }) && String(release) === "§lRelease", JSON.stringify(release));

// the Summary's mark title: the text before the name, the name and the text after it, each a key, in a centred row
const titleRow = named("ktitle_row");
check("the mark title is three key labels in a row", JSON.stringify(titleRow?.controls?.map((c) => Object.keys(c)[0])) === JSON.stringify(["kpre", "ktitle", "kpost"]),
      JSON.stringify(titleRow));
// a hovered pasture row: the owner's name for another player's Pokemon, its own name (the last field) for the player's own
const hoverOwner = named("owner");
check("a hovered row shows the owner only on another player's row", JSON.stringify(hoverOwner?.bindings ?? []).includes("= 'n')"), JSON.stringify(hoverOwner));
// each mark carries Java's key for its description, which the marks page sends in its place
const { MARKS } = await mod("marks.js");
// (an add-on's marks, laid in at run time, by their own mod's keys: Pokerus's pokerus.mark.<id>.desc)
const unkeyed = Object.entries(MARKS).filter(([, m]) => m[4] && !/^[a-z]+\.mark\..+\.desc$/.test(m[8])).map(([id]) => id);
check("every mark with a description carries its key", unkeyed.length === 0, JSON.stringify(unkeyed));

{
    const data = new Map();
    const viewer = { id: "cache-owner", getDynamicProperty: (k) => data.get(k), setDynamicProperty: (k, v) => data.set(k, v) };
    const state = { box: 0 };
    M.saveBox(viewer, 0, [rec]);
    const first = M.boxPreviews(viewer, [rec], state, "i");
    check("reopening the unchanged PC box reuses the preview text", M.boxPreviews(viewer, [rec], state, "i") === first);
    const changed = { ...rec, n: "New name" };
    M.saveBox(viewer, 0, [changed]);
    const next = M.boxPreviews(viewer, [changed], state, "i");
    check("a saved nickname invalidates cached previews", next !== first && decode(next[0]).name === "New name");
    check("a page change recomputes previews", M.boxPreviews(viewer, [changed], state, "v") !== next);
    for (state.box = 1; state.box < 8; state.box++) M.boxPreviews(viewer, [], state, "i");
    check("the session retains at most two boxes", state.previews.size === 2);
}
