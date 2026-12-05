// A ported mod's config file as a world setting: the defaults, with the changes kept as one world dynamic property.
// "/scriptevent <event>" lists what was changed, "<setting>" shows one, "<setting> <value>" sets it (true or false, a
// number, or a word for a setting whose default is one), "reset [setting]" puts one or all back. A setting whose default
// is an object or a list (a whole config file of the mod's, such as one of Unchained's boosters) takes JSON, and
// "<setting>.<field> <value>" sets one field of an object, by that field's own kind. Used by capture_xp.js,
// player_xp.js, size_variations.js, alpha_project.js, counter.js and unchained.js.
import { world } from "@minecraft/server";

export function makeSettings(label, property, defaults) {
    const values = { ...defaults };
    const has = (k) => Object.prototype.hasOwnProperty.call(defaults, k);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const show = (v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v);
    // a value by the kind of def: true or false, a word, JSON for an object or a list, or a number
    function parseAs(key, def, text) {
        const t = String(text ?? "").trim();
        if (def !== null && typeof def === "object") {
            let v;
            try { v = JSON.parse(t); } catch (err) { throw new Error(`${key} takes JSON`); }
            if (Array.isArray(def) !== Array.isArray(v) || v === null || typeof v !== "object") throw new Error(`${key} takes ${Array.isArray(def) ? "a JSON list" : "a JSON object"}`);
            return v;
        }
        if (typeof def === "boolean") { if (!/^(true|false)$/i.test(t)) throw new Error(`${key} takes true or false`); return /^true$/i.test(t); }
        if (typeof def === "string") { if (!t) throw new Error(`${key} takes a word`); return t; }
        const n = Number(t);
        if (t === "" || !Number.isFinite(n)) throw new Error(`${key} takes a number`);
        return n;
    }
    function parse(key, text) {
        if (!has(key)) throw new Error(`there is no setting "${key}"`);
        return parseAs(key, defaults[key], text);
    }
    function apply(changes) {
        Object.assign(values, defaults);
        // an object setting saved before a field was added keeps that field's default
        for (const [k, v] of Object.entries(changes ?? {})) if (has(k)) values[k] = defaults[k] !== null && typeof defaults[k] === "object" && !Array.isArray(defaults[k]) && v && typeof v === "object" && !Array.isArray(v) ? { ...defaults[k], ...v } : v;
    }
    function saved() { try { return JSON.parse(world.getDynamicProperty(property) ?? "{}"); } catch (err) { return {}; } }
    function load() { apply(saved()); }
    function configure(message, changes = saved(), save = (c) => world.setDynamicProperty(property, JSON.stringify(c))) {
        const [key, ...rest] = String(message ?? "").trim().split(/\s+/).filter(Boolean);
        if (!key || key === "list") {
            const keys = Object.keys(changes);
            return keys.length ? `${label} settings changed: ${keys.map((k) => `${k}=${show(changes[k])}`).join(", ")}` : `${label}: every setting is at its default.`;
        }
        if (key === "reset") {
            if (rest[0]) { if (!has(rest[0])) return `${label}: there is no setting "${rest[0]}".`; delete changes[rest[0]]; }
            else for (const k of Object.keys(changes)) delete changes[k];
            save(changes); apply(changes);
            return rest[0] ? `${label}: ${rest[0]} is back to ${show(defaults[rest[0]])}.` : `${label}: every setting is back to its default.`;
        }
        // "<setting>.<field>": one field of an object setting
        const dot = key.indexOf("."), base = dot > 0 ? key.slice(0, dot) : key, field = dot > 0 ? key.slice(dot + 1) : null;
        if (!has(base)) return `${label}: there is no setting "${base}".`;
        const def = defaults[base];
        if (field !== null && (def === null || typeof def !== "object" || Array.isArray(def) || !Object.prototype.hasOwnProperty.call(def, field)))
            return `${label}: ${base} has no field "${field}".`;
        if (!rest.length) return field !== null ? `${label}: ${key} is ${show(values[base][field])} (default ${show(def[field])}).` : `${label}: ${key} is ${show(values[key])} (default ${show(def)}).`;
        let value;
        try { value = field !== null ? { ...values[base], [field]: parseAs(key, def[field], rest.join(" ")) } : parse(key, rest.join(" ")); }
        catch (err) { return `${label}: ${err.message}.`; }
        if (same(value, def)) delete changes[base]; else changes[base] = value;
        save(changes); apply(changes);
        return `${label}: ${key} is now ${show(field !== null ? value[field] : value)}.`;
    }
    return { values, parse, apply, load, configure };
}
