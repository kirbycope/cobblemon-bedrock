// Counter's records of each player (counter.js keeps the rules, this file where they live): a player's records are their
// own dynamic property, in pieces as Cobblemon's PC boxes are (Bedrock's 32767 byte limit), cached while they are online.
// What is recorded comes from main.js (the cobblemon-api's events) or, in Cobblemon EX, from Cobblemon in place
// (record), so Unchained's boosters there read a record made just before them as they do in Java.
import { world, system, EntityComponentTypes } from "@minecraft/server";
import * as counter from "./counter.js";

const PIECE = 8000;
const cache = new Map();   // player id -> their records
const key = (i) => (i ? `${counter.DATA}_${i}` : counter.DATA);

export function data(player) {
    let d = cache.get(player.id);
    if (d) return d;
    let text = "";
    try {
        text = player.getDynamicProperty(key(0)) ?? "";
        for (let i = 1; ; i++) { const more = player.getDynamicProperty(key(i)); if (typeof more !== "string") break; text += more; }
    } catch (e) { }
    try { d = counter.normalize(JSON.parse(text || "{}")); } catch (e) { d = counter.emptyData(); }
    cache.set(player.id, d);
    return d;
}
function pieces(text) {
    const out = [];
    for (let at = 0; at < text.length;) {
        let end = Math.min(text.length, at + PIECE);
        if (end < text.length) { const c = text.charCodeAt(end - 1); if (c >= 0xd800 && c <= 0xdbff) end--; }
        out.push(text.slice(at, end)); at = end;
    }
    return out.length ? out : [""];
}
export function save(player) {
    const parts = pieces(JSON.stringify(data(player)));
    parts.forEach((piece, i) => player.setDynamicProperty(key(i), piece));
    for (let i = parts.length; player.getDynamicProperty(key(i)) !== undefined; i++) player.setDynamicProperty(key(i), undefined);
}
world.afterEvents.playerLeave.subscribe(({ playerId }) => cache.delete(playerId));

// species' names by Counter's identifier (pikachu): told by Cobblemon with a record, or asked of it (setLookup) the first
// time one is shown, the Counters' lore drawn again once it comes
const names = new Map();
let lookup = null;
const asked = new Set();
export function setLookup(fn) { lookup = fn; }
export function remember(species, name) { if (species && name) names.set(species, name); }
export function nameOf(species) {
    const known = names.get(species);
    if (known) return known;
    if (lookup && species && species !== counter.EMPTY && !asked.has(species)) {
        asked.add(species);
        Promise.resolve(lookup(species)).then((name) => {
            if (!name) return;
            names.set(species, name);
            for (const player of world.getPlayers()) lore(player);
        }).catch(() => asked.delete(species));   // asked again the next time, once Cobblemon answers
    }
    return species;
}
// a species' name, waiting for Cobblemon's answer when it is not known yet
export function nameFor(species) {
    if (names.has(species) || !lookup) return Promise.resolve(nameOf(species));
    return Promise.resolve(lookup(species)).then((name) => { remember(species, name); return nameOf(species); }).catch(() => species);
}

// told in chat, or over the hotbar (broadcastLocation)
export function tell(player, line) {
    if (!line) return;
    try { if (counter.SETTINGS.broadcastLocation === "ACTION_BAR") player.onScreenDisplay.setActionBar(line); else player.sendMessage(line); } catch (e) { }
}
// ServerPlayer.record: one more of this species (an entity type, cobblemon:p0025_pikachu, or Counter's pikachu) and form
// (FormData.name) for the player, saved, told and shown on their Counters. name is the species' name when the caller has it
export function record(player, species, form, type, name) {
    if (!player?.isValid || !species) return null;
    try {
        const id = counter.speciesOf(species);
        remember(id, name);
        const r = counter.record(data(player), type, id, form || "Normal");
        save(player);
        lore(player);
        const line = (n) => counter.broadcastLine(type, n, r.form, r.count, r.streak);
        if (names.has(r.species)) tell(player, line(names.get(r.species)));
        else nameFor(r.species).then((n) => tell(player, line(n)));
        return r;
    } catch (e) { console.warn(`[cobbled_counter] record: ${e}`); return null; }
}

// the Counter's tooltip as its lore: on every Counter the player carries, after a record, and on the one in hand once a
// second (main.js: a new one, or one switched between modes)
export function mode(player) { try { const m = JSON.parse(player.getDynamicProperty(counter.MODE) ?? "null"); return m?.species ? m : null; } catch (e) { return null; } }
export function setMode(player, m) { player.setDynamicProperty(counter.MODE, m ? JSON.stringify(m) : undefined); lore(player); }
export function lines(player) { return counter.tooltipLines(data(player), mode(player), nameOf); }
export function setLore(item, text) {
    try { item.setLore(text); } catch (e) { try { item.setLore(text.slice(0, 20).map((l) => l.slice(0, 50))); } catch (err) { } }
}
export function lore(player) {
    let inv;
    try { inv = player.getComponent(EntityComponentTypes.Inventory)?.container; } catch (e) { return; }
    if (!inv) return;
    const text = lines(player);
    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i);
        if (item?.typeId !== counter.ITEM) continue;
        setLore(item, text); inv.setItem(i, item);
    }
}
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        try {
            const inv = player.getComponent(EntityComponentTypes.Inventory)?.container, item = inv?.getItem(player.selectedSlotIndex);
            if (item?.typeId !== counter.ITEM) continue;
            const text = lines(player);
            if (JSON.stringify(item.getLore()) === JSON.stringify(text)) continue;
            setLore(item, text); inv.setItem(player.selectedSlotIndex, item);
        } catch (e) { }
    }
}, 20);
