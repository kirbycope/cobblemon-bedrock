// Size Variations for Cobblemon for Bedrock (MIT, see SIZE_VARIATIONS_LICENSE.txt): Pokemon come in sizes from tiny to
// huge, with essences that change one's size (size_variations.js works out the sizes, the limits and the categories).
// Cobblemon runs in another pack, or in the same one in Cobblemon EX, and this pack works through the cobblemon-api
// (api/REFERENCE.md):
// - pokemon.spawned, pokemon.starter_chosen and pokemon.hatched say a Pokemon came about, and pokemon.edit's size resizes
//   it (ModEvents.resizer: POKEMON_ENTITY_SPAWN, the Poke Snack's, STARTER_CHOSEN, FOSSIL_REVIVED, HATCH_EGG_POST);
// - rule.size_limits has Cobblemon refuse a shoulder or a ride to a Pokemon too big or too small, and rule.size_labels
//   shows the size category on the Summary;
// - rule.item_use hands the essences' use on a Pokemon to this pack as item.use (SizeItemInteractions).
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { createAddon } from "./cobblemon-api.js";
import { CONTENT } from "./content.js";
import * as SV from "./size_variations.js";

export const api = createAddon({ id: "cobblemonsizevariation", name: "Size Variations", version: "2.0.0" });
// the icons of its items (content.js), which the screens drawing the player's inventory show (the pot, the Mixer)
api.onReady(() => api.request("content.register", CONTENT).catch((e) => console.warn(`[cobblemonsizevariation] content.register: ${e?.message ?? e}`)));
const ns = api.commandNamespace;
const warn = (what) => (e) => console.warn(`[cobblemonsizevariation] ${what}: ${e?.message ?? e}`);

// the rules, again whenever the settings change
export function register() {
    api.request("rule.size_limits", SV.sizeLimits()).catch(warn("rule.size_limits"));
    api.request("rule.size_labels", SV.sizeLabels()).catch(warn("rule.size_labels"));
    api.request("rule.item_use", { items: SV.ESSENCES, sneaking: [] }).catch(warn("rule.item_use"));
}
api.onReady(register);

// ModEvents.resizer: a new size half the time; a Poke Snack's spawn rolls twice, as the mod hears the spawn and the snack
export function spawned({ entity, species, cause }) {
    if (cause === "command") return;
    let size = SV.rollSize(SV.speciesKey(species));
    if (cause === "snack") size = SV.rollSize(SV.speciesKey(species)) ?? size;
    if (size !== undefined) return api.request("pokemon.edit", { entity, set: { size } }).catch(warn("pokemon.edit"));
}
api.on("pokemon.spawned", spawned);
export function starterChosen({ entity, species }) {
    const size = SV.rollSize(SV.speciesKey(species));
    if (size !== undefined) return api.request("pokemon.edit", { entity, set: { size } }).catch(warn("pokemon.edit"));
}
api.on("pokemon.starter_chosen", starterChosen);
export function hatched({ player, pid, box, slot, species }) {
    const size = SV.rollSize(SV.speciesKey(species));
    if (size === undefined) return;
    const ref = pid != null ? { owner: player, pid } : { owner: player, box, slot };
    return api.request("pokemon.edit", { ...ref, set: { size } }).catch(warn("pokemon.edit"));
}
api.on("pokemon.hatched", hatched);

// SizeItemInteractions.handleEntityInteract: an essence used on your own Pokemon sets its size or moves it a tenth, with
// the size told over the hotbar and the mod's sound, and is spent (Cobblemon spends it, unless the player is in
// creative); one already at the end it pushes toward is kept, with a message. On anyone else's Pokemon it does nothing
api.answer("item.use", async ({ player, entity, item }) => {
    const state = await api.request("pokemon.get", { entity });
    if (state?.owner !== player) return null;
    const species = await api.request("species.get", { species: state.species }).catch(() => null);
    const used = SV.essenceUse(item, state.size ?? 1, species?.name ?? "It");
    if (!used) return null;
    if (used.size === undefined) return { message: used.message };
    await api.request("pokemon.edit", { entity, set: { size: used.size } });
    system.run(() => {
        try { const e = world.getEntity(String(entity)); e?.dimension.playSound("cobblemonsizevariation.size_changed", e.location, { volume: 2, pitch: 1 }); } catch (e) { }
    });
    return { message: used.message, consume: true };
});

// ChangeSizeCommand: the party resized at the sizer's random (getSize, no chance and no custom size), one member resized
// at random or to the size given, or its size told. A member is a slot (Slot1 to Slot6) or a species name, the last of
// that species in the party. The mod's failure text "You have a have a" is put as it means, "You don't have a"
export async function pokesizer(caller, who, member, size) {
    const self = String(who).toLowerCase() === "self";
    const player = self ? caller : world.getPlayers({ name: who })[0];
    if (!player) return self ? "§cYou must be a player to run this command" : `§cNo player named ${who}`;
    const party = (await api.request("party.get", { player: player.id })) ?? [], name = player.name;
    const random = () => SV.sizeBetween(SV.SETTINGS.minSizeModifier, SV.SETTINGS.maxSizeModifier);
    const resize = (m, to) => api.request("pokemon.edit", { owner: player.id, pid: m.pid, set: { size: to } });
    if (member === undefined) {
        if (!party.length) return self ? "§cYou don't have any Pokemon!" : `§c${name} doesn't have any Pokemon!`;
        for (const m of party) await resize(m, random());
        return self ? "The size of your team has been randomized" : `The size of ${name}'s team has been randomized`;
    }
    let arg = { size: undefined };
    if (size !== undefined) { arg = SV.parseSizeArgument(size); if (arg.error) return `§c${arg.error}`; }
    const names = await Promise.all(party.map((m) => api.request("species.get", { species: m.species }).then((s) => s?.name ?? "", () => "")));
    const slot = SV.partySlot(member);
    const at = slot >= 0 ? slot : names.map((n, i) => (n.toLowerCase() === String(member).toLowerCase() ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1;
    const m = party[at], what = slot >= 0 ? `pokemon in Slot ${slot + 1}` : m ? names[at] : member;
    if (!m) return self ? `§cYou don't have a ${what}` : `§c${name} doesn't have a ${what}`;
    if (arg.check) {
        const state = await api.request("pokemon.get", { owner: player.id, pid: m.pid });
        const shown = Number(state?.size ?? 1).toFixed(2);
        return self ? `The size of your ${what} is ${shown}` : `The size of ${name}'s ${what} is ${shown}${slot >= 0 ? "!" : ""}`;
    }
    await resize(m, arg.size ?? random());
    return self ? `The size of your ${what} was changed!` : `The size of ${name}'s ${what} was changed!`;
}
// /pokesizer <player|self> [member] [size] and /pokesizercheck <player|self> <member>, for game directors (the mod's
// permissions default to level 2). A Bedrock parameter is a number or a word, never either, so the size is a number and
// its "check" is a command of its own
const ok = (message) => ({ status: CustomCommandStatus.Success, message });
system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
    const P = CustomCommandParamType, admin = CommandPermissionLevel.GameDirectors;
    const run = (origin, ...args) => {
        const s = origin.sourceEntity ?? origin.initiator, caller = s?.typeId === "minecraft:player" ? s : undefined;
        system.run(() => pokesizer(caller, ...args).then((said) => (caller ?? world).sendMessage(said), (e) => (caller ?? world).sendMessage(`§c${e?.message ?? e}`)));
        return ok("");
    };
    try {
        registry.registerCommand({ name: `${ns}:pokesizer`, description: "Size Variations: randomizes a party's sizes, or one member's, or sets one to a size", permissionLevel: admin,
            mandatoryParameters: [{ type: P.String, name: "player" }], optionalParameters: [{ type: P.String, name: "member" }, { type: P.Float, name: "size" }] },
        (origin, who, member, size) => run(origin, who, member, size === undefined ? undefined : String(size)));
        registry.registerCommand({ name: `${ns}:pokesizercheck`, description: "Size Variations: tells a party member's size", permissionLevel: admin,
            mandatoryParameters: [{ type: P.String, name: "player" }, { type: P.String, name: "member" }] },
        (origin, who, member) => run(origin, who, member, "check"));
    } catch (e) { console.warn(`[cobblemonsizevariation] commands: ${e}`); }
});

system.run(() => { try { SV.loadSettings(); } catch (e) { } });   // the saved settings
// the settings: "/scriptevent <namespace>:size_variations_config [setting [value] | reset [setting]]"
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id !== `${ns}:size_variations_config`) return;
    const said = SV.configure(message);
    try { sourceEntity?.sendMessage?.(said); } catch (e) { }
    console.warn(`[cobblemonsizevariation] ${said}`);
    if (api.connected) register();
}, { namespaces: [ns] });
