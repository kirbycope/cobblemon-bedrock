// A ported mod's config file as a world setting: the defaults, with the changes kept as one world dynamic property.
// "/scriptevent <event>" lists what was changed, "<setting>" shows one, "<setting> <value>" sets it (true or false, a
// number, or a word for a setting whose default is one), "reset [setting]" puts one or all back. Used by capture_xp.js,
// player_xp.js and size_variations.js.
import { world } from "@minecraft/server";

export function makeSettings(label, property, defaults) {
    const values = { ...defaults };
    const has = (k) => Object.prototype.hasOwnProperty.call(defaults, k);
    function parse(key, text) {
        if (!has(key)) throw new Error(`there is no setting "${key}"`);
        const def = defaults[key], t = String(text ?? "").trim();
        if (typeof def === "boolean") { if (!/^(true|false)$/i.test(t)) throw new Error(`${key} takes true or false`); return /^true$/i.test(t); }
        if (typeof def === "string") { if (!t) throw new Error(`${key} takes a word`); return t; }
        const n = Number(t);
        if (t === "" || !Number.isFinite(n)) throw new Error(`${key} takes a number`);
        return n;
    }
    function apply(changes) {
        Object.assign(values, defaults);
        for (const [k, v] of Object.entries(changes ?? {})) if (has(k)) values[k] = v;
    }
    function saved() { try { return JSON.parse(world.getDynamicProperty(property) ?? "{}"); } catch (err) { return {}; } }
    function load() { apply(saved()); }
    function configure(message, changes = saved(), save = (c) => world.setDynamicProperty(property, JSON.stringify(c))) {
        const [key, ...rest] = String(message ?? "").trim().split(/\s+/).filter(Boolean);
        if (!key || key === "list") {
            const keys = Object.keys(changes);
            return keys.length ? `${label} settings changed: ${keys.map((k) => `${k}=${changes[k]}`).join(", ")}` : `${label}: every setting is at its default.`;
        }
        if (key === "reset") {
            if (rest[0]) { if (!has(rest[0])) return `${label}: there is no setting "${rest[0]}".`; delete changes[rest[0]]; }
            else for (const k of Object.keys(changes)) delete changes[k];
            save(changes); apply(changes);
            return rest[0] ? `${label}: ${rest[0]} is back to ${defaults[rest[0]]}.` : `${label}: every setting is back to its default.`;
        }
        if (!has(key)) return `${label}: there is no setting "${key}".`;
        if (!rest.length) return `${label}: ${key} is ${values[key]} (default ${defaults[key]}).`;
        let value;
        try { value = parse(key, rest.join(" ")); } catch (err) { return `${label}: ${err.message}.`; }
        if (value === defaults[key]) delete changes[key]; else changes[key] = value;
        save(changes); apply(changes);
        return `${label}: ${key} is now ${value}.`;
    }
    return { values, parse, apply, load, configure };
}
