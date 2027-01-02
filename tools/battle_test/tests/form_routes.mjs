// One screen per form (port.py's route_forms): a form whose screen is routed ends, after its last button, with the label
// or header form_routes.js names, its text the title padded to ROUTE_TITLE_WIDTH bytes and then the body, since the
// screen built for that element reads both from its text; any other form gets nothing added
import { readFileSync } from "node:fs";
import { check, mod } from "../harness.mjs";
import { ActionFormData, shown } from "@minecraft/server-ui";

const { FORM_ROUTES, ROUTE_TITLE_WIDTH } = await mod("form_routes.js");
const open = (title, body) => { const form = new ActionFormData().title(title).body(body).button("one").button("two"); form.show({}); return [form, shown.at(-1)]; };
const pad = (title) => title + " ".repeat(ROUTE_TITLE_WIDTH - title.length);

const [pc, pcShown] = open("cbm:pc", "Box 1     n00");
check("the PC ends with a label carrying its title and body", JSON.stringify(pcShown.elements) === JSON.stringify([{ kind: "label", text: pad("cbm:pc") + "Box 1     n00" }]), JSON.stringify(pcShown.elements));
check("the buttons keep their indexes", pcShown.buttons.length === 2);
pc.show({});
check("a form shown again gets no second label", shown.at(-1).elements.length === 1);
const [, moves] = open("cbm:battle_moves|d1|t", "log");
check("a battle form ends with a header", moves.elements[0]?.kind === "header" && moves.elements[0].text === pad("cbm:battle_moves|d1|t") + "log");
check("the summary, left in cobblemon_forms, gets nothing", open("cbm:summary", "x")[1].elements.length === 0);
check("another add-on's form gets nothing", open("Shop", "x")[1].elements.length === 0);
check("each routed screen has one kind", Object.values(FORM_ROUTES).flat().length === new Set(Object.values(FORM_ROUTES).flat()).size);

// the resource pack: each kind's screens in its own group, gone from the screens every form builds
const ui = JSON.parse(readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8"));
const base = ui.cobblemon_forms.controls.map((c) => Object.keys(c)[0]);
for (const [kind, screens] of Object.entries(FORM_ROUTES)) {
    // the header group also holds the add-on screen slots' panels (port.py ADDON_SCREEN_SLOTS), last
    const keys = ui[`cobblemon_route_${kind}`].controls.map((c) => Object.keys(c)[0]);
    const addons = kind === "header" ? keys.splice(-3).join() : undefined;
    const group = keys.map((k) => k.split("@server_form.cobblemon_")[1]);
    check(`the ${kind} group builds ${screens.join(", ")}`, JSON.stringify(group) === JSON.stringify(screens), group.join(", "));
    if (kind === "header") check("the header group ends with every add-on screen slot", addons === "addons@cobblemon_addon_screens.header,addons1@cobblemon_addon_screens_nav.header,addons2@cobblemon_addon_screens_card.header", addons);
    check(`none of the ${kind} group's screens is left in cobblemon_forms`, !screens.some((s) => base.includes(`${s}@server_form.cobblemon_${s}`)));
}
// Every screen of a group is built with the form and hidden by its title. v2.0.34 built each one through a factory of
// its own, and the game drew it before its bindings were filled: on a PC the moves opened with every hidden panel showing,
// pink and black squares and a second copy of each move for as long as the mouse moved, and the PC box opened half drawn
const late = Object.entries(ui).filter(([name, v]) => /^cobblemon_(route_|forms$)/.test(name)).flatMap(([name, v]) => (v.controls ?? [])
    .filter((c) => { const [key, w] = Object.entries(c)[0]; return w.factory && key !== "routes"; }).map((c) => `${name}: ${Object.keys(c)[0]}`));
check("no screen is built through a factory of its own", !late.length, late.join(", "));
const routes = ui.cobblemon_forms.controls.find((c) => c.routes)?.routes;
check("the routes factory covers the form's elements", routes?.collection_name === "form_buttons" && routes.factory.control_ids.button === "@server_form.cobblemon_route_none");
// in a routed screen #form_text is the element's text, never the form's body, and the title is read from it
const routed = JSON.stringify(Object.values(FORM_ROUTES).flat().map((s) => ui[`cobblemon_${s}`]));
const plain = (routed.match(/\{"binding_name":"#form_text"\}/g) ?? []).length;
check("a routed screen reads the element's text, not the form's", !routed.includes("#title_text") && plain === 0 && routed.includes('"binding_name_override":"#form_text"'), `${plain} plain reads`);
// the route element is one more entry in form_buttons: every button slot of a routed screen hides for it, and a slot
// keeps its template's own gate (the battle menu's fifth tile drew the element's text on the phone)
const slots = [];
const collect = (node) => {
    if (Array.isArray(node)) return node.forEach(collect);
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node)) {
        if (child && typeof child === "object" && "collection_index" in child && !key.startsWith("$")) slots.push([key, child]);
        if (!key.startsWith("$")) collect(child);
    }
};
for (const s of Object.values(FORM_ROUTES).flat()) collect(ui[`cobblemon_${s}`]);
const shownBy = (c) => (c.bindings ?? []).filter((b) => b.target_property_name === "#visible").map((b) => b.source_property_name).join(" ");
const open_ = slots.filter(([, c]) => !shownBy(c).includes("= 'cbm:')"));
check("every button slot of a routed screen hides for the route element", slots.length > 0 && open_.length === 0, `${open_.length} of ${slots.length}: ${open_.slice(0, 3).map(([k]) => k).join(", ")}`);
const tile = slots.find(([k]) => k.startsWith("tile_4@server_form.cobblemon_menu_item"))?.[1];
check("a battle menu tile keeps its template's gate", shownBy(tile ?? {}).includes("(not (#form_button_text = ''))"), shownBy(tile ?? {}));
check("no routed title read is gated (not (not ...))", !routed.includes("(not (not ((('%.32s'"));
// each binding is routed once: 2.0.5 routed the PC's and the pasture's shared controls twice or four times, so every
// field read one or three titles too far on and the PC drew icon codes for its box name and missing textures
const twice = [];
const countRoutes = (node, path) => {
    if (Array.isArray(node)) return node.forEach((v) => countRoutes(v, path));
    if (!node || typeof node !== "object") return;
    const n = Array.isArray(node.bindings) ? node.bindings.filter((b) => b.binding_name_override === "#form_text" && b.binding_collection_name === "form_buttons").length : 0;
    if (n > 1) twice.push(`${path} (${n})`);
    for (const [k, v] of Object.entries(node)) countRoutes(v, `${path}/${k.split("@")[0]}`);
};
for (const s of Object.values(FORM_ROUTES).flat()) countRoutes(ui[`cobblemon_${s}`], s);
check("no binding of a routed screen reads the element's text twice", twice.length === 0, `${twice.length}: ${twice.slice(0, 3).join(", ")}`);
// the PC's body starts with the level (pc_layout.js), so its first field is the bytes right after the title
const pcReads = [...new Set([...JSON.stringify(ui.cobblemon_pc).matchAll(/'%\.(\d+)s' \* #form_text/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
check("the PC reads its level right after the title", pcReads[0] === ROUTE_TITLE_WIDTH && pcReads[1] === ROUTE_TITLE_WIDTH + 6, pcReads.slice(0, 6).join(", "));
check("script forms open and close without the slide and fade", JSON.stringify(ui.third_party_server_screen) === JSON.stringify({ $screen_animations: [], $background_animations: [] }));
