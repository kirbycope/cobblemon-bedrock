// SafePastures: a modified version of Cobblemon: SafePastures by chadlymasterson, MIT
// (https://github.com/chudders1231/SafePastures; licence in SAFE_PASTURES_LICENSE.txt). A pastured Pokemon takes no
// damage at all.
//
// PokemonEntityMixin.onDamage cancels every hit on a tethered Pokemon. Bedrock cannot cancel a hit from a script, so
// Cobblemon's own entities carry a damage_sensor trigger first on every species: a pastured Pokemon (minecraft:home,
// which only the cobblemon:pastured group gives it) that carries the cobblemon:pasture_safe tag takes no damage, and the
// blocked hit fires cobblemon:pasture_safe. This add-on gives that tag as a Pokemon is pastured (Cobblemon's
// cobblemon:pasture event, and an owned Pokemon that loads without it when the cobblemon-api's pokemon.get says it is
// pastured: the script API cannot see minecraft:home, nor read the core's dynamic properties), and on the blocked hit does what
// handleDamageEffects does after one: puts out the Pokemon's fire and clears its status effects. Its air and frozen
// ticks, which the mixin also resets, are not open to scripts; the drowning and freezing they lead to are blocked like
// any other hit. The tag goes with the entity when the Pokemon is recalled.
//
// Not carried: the config. Its damage type blacklist (off by default) would have to change the damage sensor at run
// time, and with preventPokemonDamageInPasture off the mixin still cancels the hit (it sets a return value either way),
// only without clearing the effects.
import { DimensionTypes, world } from "@minecraft/server";

export const SAFE_EVENT = "cobblemon:pasture_safe", SAFE_TAG = "cobblemon:pasture_safe", PASTURE_EVENT = "cobblemon:pasture";

// handleDamageEffects: extinguish, clearStatusEffects
export function clearHarm(entity) {
    if (!entity?.isValid) return;
    try { entity.extinguishFire(false); } catch (e) { }
    let effects = [];
    try { effects = entity.getEffects(); } catch (e) { }
    for (const effect of effects) { try { entity.removeEffect(effect.typeId); } catch (e) { } }
}

// a pastured Pokemon gets the tag the damage sensor looks for
export function protect(entity) {
    try { if (entity?.isValid && !entity.hasTag(SAFE_TAG)) entity.addTag(SAFE_TAG); } catch (e) { }
}

// one pastured before the add-on came, as its chunk loads: only an owned Pokemon can be in a pasture, and the core says
export function protectLoaded(api, entity) {
    try { if (!entity?.isValid || entity.hasTag(SAFE_TAG) || !entity.matches({ families: ["pokemon", "owned"] })) return; } catch (e) { return; }
    const id = entity.id;
    api.request("pokemon.get", { entity: id }).then((state) => { if (state?.pastured) protect(entity); }).catch(() => { });
}

export function startSafePastures(api) {
    world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
        if (eventId === SAFE_EVENT) clearHarm(entity);
        else if (eventId === PASTURE_EVENT) protect(entity);
    }, { eventTypes: [SAFE_EVENT, PASTURE_EVENT] });
    world.afterEvents.entityLoad.subscribe(({ entity }) => { if (api.connected) protectLoaded(api, entity); });
    // and those already loaded when it connects
    api.onReady(() => {
        for (const { typeId: id } of DimensionTypes.getAll()) {
            try { for (const e of world.getDimension(id).getEntities({ families: ["pokemon", "owned"] })) protectLoaded(api, e); } catch (e) { }
        }
    });
}
