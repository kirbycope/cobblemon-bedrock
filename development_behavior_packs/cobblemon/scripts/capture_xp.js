// Capture XP: a modified version of Cobblemon Capture XP by timinc (Timothy Metcalfe), MIT
// (https://github.com/timinc-cobble/cobblemon-capture-xp, v1.8.4/main; licence in CAPTURE_XP_LICENSE.txt). Catching a
// Pokemon pays the party experience as defeating it would.
//
// - In battle (CaptureInBattleHandler): the Pokemon of the catcher's side that faced the caught one, and any holding an
//   Exp. Share, get Cobblemon's own battle experience for it (StandardExperienceCalculator), an Exp. Share holder that
//   did not face it the experienceShareMultiplier's half. The multiplier goes into the calculator's participation term.
// - Out of battle (CaptureOutOfBattleHandler): the first party Pokemon able to battle (the lead), and any holding an
//   Exp. Share, get the same formula written out, again at half for a holder that is not the lead. The multiplier
//   scales the result.
// - Fainted Pokemon get nothing, EVs are not granted, and Exp. All is off unless the settings say otherwise. Exp. All
//   needs Tim Core's hasExpAllFor as well: an item in the tim_core:exp_all tag (empty, and no such item here) or Tim
//   Core's forceExpAll setting.
//
// The settings are the mod's config (and Tim Core's forceExpAll), kept as a world property of the changes:
// "/scriptevent cobblemon:capture_xp_config" lists what was changed, "<setting>" shows one, "<setting> <value>" sets it,
// "reset [setting]" puts one or all back.
import { world } from "@minecraft/server";

export const EXPERIENCE_SHARE_MULTIPLIER = 0.5;   // Cobblemon's config.experienceShareMultiplier

export const SETTINGS = {
    inBattleExpAll: false,
    inBattleExpMultiplier: 1.0,
    inBattleGrantEvs: false,
    inBattleAwardExperienceToFaintedPokemon: false,
    outOfBattleExpAll: false,
    outOfBattleExpMultiplier: 1.0,
    outOfBattleGrantEvs: false,
    outOfBattleAwardExperienceToFaintedPokemon: false,
    forceExpAll: false,   // Tim Core's
};
const DEFAULTS = { ...SETTINGS };
const CONFIG = "cobblemon:capture_xp_config";

// Who is paid for a catch, and at what share. `members` is the catcher's party in order (the caught Pokemon left out),
// each { key, alive, faced, expShare }; `faced` only matters in battle. Returns [{ key, share, scale, evs }]: `share` is
// the calculator's participation term, `scale` multiplies the result
export function recipients(members, inBattle, s = SETTINGS) {
    const fainted = inBattle ? s.inBattleAwardExperienceToFaintedPokemon : s.outOfBattleAwardExperienceToFaintedPokemon;
    const expAll = (inBattle ? s.inBattleExpAll : s.outOfBattleExpAll) && s.forceExpAll;
    const evs = inBattle ? s.inBattleGrantEvs : s.outOfBattleGrantEvs;
    const able = members.filter((m) => m.alive || fainted);
    if (inBattle) {
        const mult = s.inBattleExpMultiplier;
        return able.filter((m) => expAll || m.faced || m.expShare)
            .map((m) => ({ key: m.key, share: mult * (m.faced ? 1 : EXPERIENCE_SHARE_MULTIPLIER), scale: 1, evs }));
    }
    const first = able[0];
    if (!first) return [];
    return able.filter((m) => expAll || m === first || m.expShare)
        .map((m) => ({ key: m.key, share: m === first ? 1 : EXPERIENCE_SHARE_MULTIPLIER, scale: s.outOfBattleExpMultiplier, evs }));
}

export function parseSetting(key, text) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) throw new Error(`there is no setting "${key}"`);
    const def = DEFAULTS[key], t = String(text ?? "").trim();
    if (typeof def === "boolean") { if (!/^(true|false)$/i.test(t)) throw new Error(`${key} takes true or false`); return /^true$/i.test(t); }
    const n = Number(t);
    if (t === "" || !Number.isFinite(n)) throw new Error(`${key} takes a number`);
    return n;
}
export function applySettings(changes) {
    Object.assign(SETTINGS, DEFAULTS);
    for (const [k, v] of Object.entries(changes ?? {})) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) SETTINGS[k] = v;
}
function savedChanges() { try { return JSON.parse(world.getDynamicProperty(CONFIG) ?? "{}"); } catch (err) { return {}; } }
export function loadSettings() { applySettings(savedChanges()); }
export function configure(message, changes = savedChanges(), save = (c) => world.setDynamicProperty(CONFIG, JSON.stringify(c))) {
    const [key, ...rest] = String(message ?? "").trim().split(/\s+/).filter(Boolean);
    const has = (k) => Object.prototype.hasOwnProperty.call(DEFAULTS, k);
    if (!key || key === "list") {
        const keys = Object.keys(changes);
        return keys.length ? `Capture XP settings changed: ${keys.map((k) => `${k}=${changes[k]}`).join(", ")}` : "Capture XP: every setting is at its default.";
    }
    if (key === "reset") {
        if (rest[0]) { if (!has(rest[0])) return `Capture XP: there is no setting "${rest[0]}".`; delete changes[rest[0]]; }
        else for (const k of Object.keys(changes)) delete changes[k];
        save(changes); applySettings(changes);
        return rest[0] ? `Capture XP: ${rest[0]} is back to ${DEFAULTS[rest[0]]}.` : "Capture XP: every setting is back to its default.";
    }
    if (!has(key)) return `Capture XP: there is no setting "${key}".`;
    if (!rest.length) return `Capture XP: ${key} is ${SETTINGS[key]} (default ${DEFAULTS[key]}).`;
    let value;
    try { value = parseSetting(key, rest.join(" ")); } catch (err) { return `Capture XP: ${err.message}.`; }
    if (value === DEFAULTS[key]) delete changes[key]; else changes[key] = value;
    save(changes); applySettings(changes);
    return `Capture XP: ${key} is now ${value}.`;
}
