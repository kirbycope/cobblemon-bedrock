// The Dojo of Legendary Monuments' Traditional Village: the three students of each tower and Grandmaster Mustard, who battle
// with parties raised to the player's own level (monuments_data.js's LM_TRAINERS, from the mod's molang), talk on Cobblemon's
// dialogue screen and give what they give. A student rests a day after a loss; Mustard asks for a scroll in the hand, is
// beaten once, and gives a Kubfu.
import { system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { LM_TRAINERS } from "./monuments_data.js";
import { give, known, absent } from "./monuments.js";
import { tr, join } from "./text.js";

const NS = "legendarymonuments";
let ask = () => Promise.reject(new Error("not connected"));
export function setAsk(fn) { ask = fn; }
const warn = (what) => (e) => console.warn(`[legendary monuments] ${what}: ${e?.message ?? e}`);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const NAMES = { water: "Waters Dojo Shihandai", darkness: "Darkness Dojo Shihandai", mustard: "Dojo Grandmaster Mustard" };
const LINES = {
    water: {
        greet: [tr("cbm.lm.dojo.w_greet1", "This is the training ground where Kubfu will learn the true essence of water..."), tr("cbm.lm.dojo.w_greet2", "Water is adaptable, changing form to match the opponent. Prepare to drown in its power!"),
            tr("cbm.lm.dojo.w_greet3", "Water changes its form and even its name on a whim. Can you contain it?")],
        chat: [tr("cbm.lm.dojo.w_chat1", "Rain falls to become a river, and the river will eventually flow into the ocean..."), tr("cbm.lm.dojo.w_chat2", "Flow is the great cycle of water... It will swallow you whole!"),
            tr("cbm.lm.dojo.w_chat3", "In a round cup, water becomes round. In a square teapot, it becomes square..."), tr("cbm.lm.dojo.w_chat4", "Raindrops may be small and weak on their own, but a torrent of rain can grind rocks to dust..."),
            tr("cbm.lm.dojo.w_chat5", "Do you have the willpower to withstand the relentless torrent of my raindrops?"), tr("cbm.lm.dojo.w_chat6", "Water will freeze and harden when cold or evaporate and fly through the sky when hot...")],
        beaten: [tr("cbm.lm.dojo.w_beaten1", "I have been defeated whole by your great strength!"), tr("cbm.lm.dojo.w_beaten2", "I did not get the chance to adapt!"),
            tr("cbm.lm.dojo.w_beaten3", "Each one of your raindrops hit like a Hydro Pump!"), tr("cbm.lm.dojo.w_beaten4", "Your strength does not yield to cold or heat!")],
    },
    darkness: {
        greet: [tr("cbm.lm.dojo.d_greet1", "This is the training ground where Kubfu will learn the true essence of darkness..."), tr("cbm.lm.dojo.d_greet2", "You must learn to use both the light and the dark. Let me show you how!"),
            tr("cbm.lm.dojo.d_greet3", "I have traveled the path of darkness and perfected my strength in the light! Behold!")],
        chat: [tr("cbm.lm.dojo.d_chat1", "Walking only a path of light will not help broaden your perspective..."), tr("cbm.lm.dojo.d_chat2", "Those strong in the darkness are also strong in the light..."),
            tr("cbm.lm.dojo.d_chat3", "We are all but lost travelers, feeling our way through the darkness around us..."), tr("cbm.lm.dojo.d_chat4", "The results are hidden in darkness until the battles are completed. That is the beauty of battling!"),
            tr("cbm.lm.dojo.d_chat5", "What shines light on one path can also be what keeps another in darkness. Let us see if you can find your path onward!")],
        beaten: [tr("cbm.lm.dojo.d_beaten1", "Light and dark aside, you have certainly broadened my perspective!"), tr("cbm.lm.dojo.d_beaten2", "Even my strength in light can be overshadowed at times!"),
            tr("cbm.lm.dojo.d_beaten3", "Now the darkness surrounds me... I am about to blackout!"), tr("cbm.lm.dojo.d_beaten4", "It seems you have found your path and traveled right on course!")],
    },
    mustard: {
        greet: [tr("cbm.lm.dojo.m_greet1", "Why, hello there! My name is Mustard! I'm rather good at Pokémon battles, you know!"), tr("cbm.lm.dojo.m_greet2", "Yaaahooo! Are you ready for a battle?"),
            tr("cbm.lm.dojo.m_greet3", "Hello there! Care to have a battle with little old me?")],
        chat: [tr("cbm.lm.dojo.m_chat1", "Wow, you're eager to get the battle started!"), tr("cbm.lm.dojo.m_chat2", "The first step is the most important one! Let's make it a huge step!"),
            tr("cbm.lm.dojo.m_chat3", "Your final opponent is little old me!"), tr("cbm.lm.dojo.m_chat4", "It's been a while since the last time I battled like this...but I think you can handle it!"),
            tr("cbm.lm.dojo.m_chat5", "I just can't resist a battle against a worthy opponent no matter how old I get! Now then... Let's get things going!")],
        beaten: [tr("cbm.lm.dojo.m_beaten1", "Bah ha ha! I lost! You're pretty strong, aren't you?"), tr("cbm.lm.dojo.m_beaten2", "What a team!"), tr("cbm.lm.dojo.m_beaten3", "Impressive... Most impressive!"),
            tr("cbm.lm.dojo.m_beaten4", "Fine moves, fine Pokémon... A fine battle from a fine team!"), tr("cbm.lm.dojo.m_beaten5", "It seems I will have to redo my own training from scratch!"),
            tr("cbm.lm.dojo.m_beaten6", "You young folk grow so fast! It never ceases to amaze me.")],
    },
};
const SCROLLS = ["cobblemon:scroll_of_darkness", "cobblemon:scroll_of_waters", `${NS}:scroll_of_darkness`, `${NS}:scroll_of_water`], REST = 24 * 3600e3;
const MUSTARD = `${NS}:mustard`, STUDENT = `${NS}:student`;
export const isTrainer = (entity) => entity?.typeId === MUSTARD || entity?.typeId === STUDENT;
const roleOf = (npc) => { try { return String(npc.getDynamicProperty("lm:who") ?? ""); } catch (e) { return ""; } };
const kindOf = (who) => who.split("_")[0];

// one of them at its place, as the building has it; one that stands there already goes
export function place(dim, at, who, yaw) {
    const type = who === "mustard" ? MUSTARD : STUDENT;
    for (const old of dim.getEntities({ type, location: at, maxDistance: 2 })) old.remove();
    const npc = dim.spawnEntity(type, at);
    npc.setDynamicProperty("lm:who", who);
    npc.nameTag = NAMES[kindOf(who)];
    npc.setRotation({ x: 0, y: yaw });
}

// --- talking, on the dialogue screen every trainer of the port uses ------------------------------------------------------------
function say(player, who, text, options = []) {
    const layout = !options.length ? "n" : options.length <= 2 ? "h" : "v", face = `lm_${who === "mustard" ? "mustard" : "student"}`;
    const form = new ActionFormData().title(`cbm:dialogue${NAMES[kindOf(who)]}`).body(join(face.padEnd(16) + layout, text));
    if (layout === "n") form.button("", "textures/ui/cobblemon/hit");
    for (const [label] of options) form.button(label, `textures/ui/cobblemon/dialogue/${layout === "h" ? "button" : "button_full"}`);
    form.show(player).then((r) => { if (!r.canceled) options[r.selection]?.[1]?.(); }).catch(warn("talking"));
}
const restKey = (npc) => `lm:rest:${npc.id}`;
const spoke = new Map();   // a player's id -> the tick a trainer took their click
export const spokeNow = (player) => system.currentTick - (spoke.get(player.id) ?? -Infinity) < 5;
export function takeClick(event) {
    if (!isTrainer(event.target)) return false;
    event.cancel = true;
    const { player, target } = event;
    spoke.set(player.id, system.currentTick);
    system.run(() => { try { talk(player, target); } catch (e) { warn("talking")(e); } });
    return true;
}
export function talk(player, npc) {
    const who = roleOf(npc), lines = LINES[kindOf(who)];
    if (!lines) return;
    const until = Number(player.getDynamicProperty(restKey(npc)) ?? 0), left = until - Date.now();
    if (left > 0) {
        const minutes = Math.ceil(left / 60e3);
        return say(player, who, who === "mustard" ? pick(lines.beaten) : join(pick(lines.beaten), "\n§8§o", tr("cbm.lm.dojo.rest", "I need to rest. Come back in %1$sh %2$sm.", Math.floor(minutes / 60), minutes % 60)));
    }
    const leave = [tr("cbm.lm.dojo.leave", "Leave"), null];
    say(player, who, pick(lines.greet), [
        [tr("cbm.lm.dojo.battle", "Battle"), () => {
            const hand = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
            if (who === "mustard" && !SCROLLS.includes(hand)) return say(player, who, tr("cbm.lm.dojo.unready", "You're not ready to face me yet! Come back holding a scroll from one of the towers to show me your mettle."));
            battle(player, npc, who).catch(warn(`the battle with ${who}`));
        }],
        [tr("cbm.lm.dojo.chat", "Chat"), () => say(player, who, pick(lines.chat), [[tr("cbm.lm.dojo.return", "Return"), () => talk(player, npc)], leave])],
        leave]);
}

// --- the battle ---------------------------------------------------------------------------------------------------------------
// a trainer's party for a player whose strongest has this level: one of each place's Pokemon that this world has
export function partyFor(who, strongest, has = known, rand = Math.random) {
    const { least, most, team } = LM_TRAINERS[who], level = strongest > most ? most : Math.max(strongest, least), out = [];
    for (const place of team) {
        const own = place.filter((m) => has(m.s));
        if (!own.length) continue;
        const m = own[Math.floor(rand() * own.length)], ivs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
        for (const k of Object.keys(ivs)) ivs[k] = m.ivs?.[k] ?? Math.floor(rand() * 32);
        for (const free = Object.keys(ivs).filter((k) => m.ivs?.[k] === undefined && ivs[k] !== 31); free.length && Object.values(ivs).filter((v) => v === 31).length < (m.perfect ?? 0);) ivs[free.splice(Math.floor(rand() * free.length), 1)[0]] = 31;
        out.push({ species: has(m.s), level: Math.min(100, level + m.up), moves: m.moves, nature: m.nature, ability: m.ability, ivs, evs: m.evs, heldItem: m.held, form: m.form });
    }
    return out;
}
const starting = new Set();
export async function battle(player, npc, who = roleOf(npc)) {
    if (starting.has(player.id)) return undefined;
    starting.add(player.id);
    try {
        const party = await ask("party.get", { player: player.id }), strongest = Math.max(0, ...party.map((p) => p.level ?? 0));
        return await ask("battle.start", { player: player.id, team: partyFor(who, strongest),
            trainer: { entity: npc.id, name: NAMES[kindOf(who)], data: { lm: who, npc: npc.id }, format: who === "mustard" ? "doubles" : "singles", skill: LM_TRAINERS[who].skill } });
    } finally { starting.delete(player.id); }
}
export async function battleEnded({ winners, trainer }) {
    const who = trainer?.data?.lm;
    if (!who) return;
    for (const player of world.getAllPlayers()) if (winners?.includes(player.id)) {
        // the students a day of the clock, Mustard for good
        player.setDynamicProperty(`lm:rest:${trainer.data.npc}`, who === "mustard" ? Number.MAX_SAFE_INTEGER : Date.now() + REST);
        const manager = world.getLootTableManager(), table = manager.getLootTable(`${NS}/${who === "mustard" ? "mustard_rewards" : `npc_rewards/${who}_rewards`}`);
        for (const stack of (table && manager.generateLootFromTable(table)) ?? []) give(player, stack);
        if (who !== "mustard") continue;
        if (!known("kubfu")) { player.sendMessage(join("§c", absent("kubfu"))); continue; }
        await ask("party.give", { player: player.id, properties: `kubfu level=15${Math.random() < 1 / 50 ? " shiny=true" : ""}` });
        player.sendMessage(join("§a", tr("cbm.lm.dojo.kubfu", "Mustard entrusts you with a Kubfu!")));
    }
}
