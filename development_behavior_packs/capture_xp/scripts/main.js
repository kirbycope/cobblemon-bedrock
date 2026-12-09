// Cobblemon Capture XP for Cobblemon for Bedrock (MIT, see CAPTURE_XP_LICENSE.txt): catching a Pokemon pays the party
// experience as defeating it would (capture_xp.js decides who, at what share). Cobblemon runs in another pack, or in the
// same one in Cobblemon EX, and this pack talks to it through the cobblemon-api (api/REFERENCE.md):
// - pokemon.captured says what was caught, at what level, and, for a battle's foe, which party members faced it (by);
// - battle.started and battle.ended say who is in a battle, since one caught during a battle that was not its foe pays
//   nothing (CaptureInBattleHandler finds no such Pokemon in the battle);
// - party.get and pokemon.get give the party in order, who has fainted and who holds an Exp. Share;
// - pokemon.experience pays each one Cobblemon's battle experience for the caught Pokemon (StandardExperienceCalculator),
//   with its EV yield when the settings grant EVs; Cobblemon says what was gained and offers the evolutions.
import { system } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import * as X from "./capture_xp.js";

export const api = createAddon({ id: "capture_xp", name: "Cobblemon Capture XP", version: "2.0.0" });
const ns = api.commandNamespace;

const battling = new Set();   // player ids in a battle
api.on("battle.started", ({ players }) => { for (const id of players ?? []) battling.add(String(id)); });
api.on("battle.ended", ({ players }) => { for (const id of players ?? []) battling.delete(String(id)); });

// a catch: in battle (its foe, by naming who faced it) CaptureInBattleHandler, else CaptureOutOfBattleHandler
export async function captured({ player, pid, species, form, level, battle, by }) {
    const inBattle = battle !== null && battle !== undefined;
    if (inBattle ? !Array.isArray(by) : battling.has(String(player))) return;
    const faced = new Set(by ?? []), members = [];
    for (const m of await api.request("party.get", { player })) {
        if (m.pid === pid) continue;   // the caught Pokemon itself
        const { heldItem } = await api.request("pokemon.get", { owner: player, pid: m.pid });
        members.push({ key: m.pid, alive: !m.fainted, faced: faced.has(m.pid), expShare: heldItem === "cobblemon:exp_share" });
    }
    for (const r of X.recipients(members, inBattle)) {
        try {
            await api.request("pokemon.experience", { owner: player, pid: r.key, defeated: { species, form, level }, share: r.share, scale: r.scale, evs: r.evs });
        } catch (e) { console.warn(`[capture_xp] capture experience not paid: ${e.message}`); }
    }
}
api.on("pokemon.captured", captured);

system.run(() => { try { X.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:capture_xp_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:capture_xp_config`) return;
    const said = X.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[capture_xp] ${said}`);
}, { namespaces: [ns] });
