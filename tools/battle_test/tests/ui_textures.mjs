// A form's picture whose texture is a path the pack does not have shows Bedrock's magenta and black square. The 2.0
// split left Mega Showdown's Tera Type icon on Vanilla's PC, Summary and Pasture screens (December 2026) while its
// textures went with Mega Showdown, so every one of Cobblemon's own textures a form names, written out or as the start
// of a path its bindings finish, must be in the resource pack.
import { readFileSync, readdirSync } from "node:fs";
import { check } from "../harness.mjs";

const RP = new URL("../../../development_resource_packs/cobblemon/", import.meta.url);
const ui = JSON.parse(readFileSync(new URL("ui/server_form.json", RP), "utf-8"));
const files = [];
const walkDir = (url, rel) => {
    for (const entry of readdirSync(url, { withFileTypes: true })) {
        if (entry.isDirectory()) walkDir(new URL(`${entry.name}/`, url), `${rel}${entry.name}/`);
        else files.push(`${rel}${entry.name}`.replace(/\.(png|tga|jpg|json)$/, ""));
    }
};
walkDir(new URL("textures/ui/cobblemon/", RP), "textures/ui/cobblemon/");
const have = new Set(files);

const named = new Set(), prefixes = new Set();
const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== "object") return;
    if (typeof node.texture === "string" && node.texture.startsWith("textures/ui/cobblemon/")) named.add(node.texture);
    if (typeof node.source_property_name === "string")
        for (const [, prefix] of node.source_property_name.matchAll(/'(textures\/ui\/cobblemon\/[^']*)'\s*\+/g)) prefixes.add(prefix);
    Object.values(node).forEach(walk);
};
walk(ui);

const missing = [...named].filter((t) => !have.has(t));
check("every texture a form names is in the pack", named.size > 50 && !missing.length, missing.slice(0, 5).join(", ") || `${named.size} textures`);
const unmatched = [...prefixes].filter((p) => !files.some((f) => f.startsWith(p)));
check("every texture path a form's bindings finish starts some texture in the pack", prefixes.size > 20 && !unmatched.length,
    unmatched.slice(0, 5).join(", ") || `${prefixes.size} paths`);
