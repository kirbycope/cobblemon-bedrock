// Every action form the game opens builds all of Cobblemon's screens (server_form.json's cobblemon_forms: the battle, the
// PC, the Pokedex and the rest, each hidden by its title), so every control on any of them is paid for on every form.
// 1.0.562 and 1.0.563 doubled the count with the PC's hover preview, and each form then opened about half a second later
// on a phone (November 2026). The ceiling sits a little above today's count, so growth is a choice made on purpose.
import { readFileSync } from "node:fs";
import { check } from "../harness.mjs";

const CEILING = 5500;   // counted as below: 7,715 in 1.0.561, 18,283 in 1.0.563, 10,147 in 1.0.564, 11,056 in EX at the
// 2.0 split; then 8,665 in Vanilla and 9,186 in EX once a button whose pressed face is its hover face names that one;
// then the largest routed form (below)
const ui = JSON.parse(readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8"));
const count = (node) => {
    if (Array.isArray(node)) return node.reduce((n, v) => n + count(v), 0);
    if (!node || typeof node !== "object") return 0;
    return Object.entries(node).reduce((n, [k, v]) => n + (k === "controls" && Array.isArray(v) ? v.length : 0) + count(v), 0);
};
// Since route_forms (port.py, December 2026) a form builds cobblemon_forms' own screens and one route group's: the
// screens of the label or header it ends with, so the largest form is the base with the larger group, 4,928 when it came in
const name = (c) => Object.keys(c)[0].split("@server_form.")[1];
const base = (ui.cobblemon_forms.controls ?? []).map(name).filter(Boolean);
const groups = Object.keys(ui).filter((k) => k.startsWith("cobblemon_route_") && k !== "cobblemon_route_none").map((k) => ui[k].controls.map(name));
const sum = (screens) => screens.reduce((n, s) => n + count(ui[s]), 0);
const total = sum(base) + Math.max(0, ...groups.map(sum));
const screens = base.length + groups.reduce((n, g) => n + g.length, 0);
check(`the screens one form builds hold at most ${CEILING} controls`, screens >= 12 && total <= CEILING, `${total} controls, ${screens} screens in all`);
