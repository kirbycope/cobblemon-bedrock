// SafePastures: a modified version of Cobblemon: SafePastures by chadlymasterson, MIT
// (https://github.com/chudders1231/SafePastures; licence in SAFE_PASTURES_LICENSE.txt). A pastured Pokemon takes no
// damage at all.
//
// PokemonEntityMixin.onDamage cancels every hit on a tethered Pokemon. Bedrock cannot cancel a hit from a script, so
// port.py's add_safe_pastures puts a damage_sensor trigger first on every species: a Pokemon with minecraft:home (which
// only the cobblemon:pastured group gives it) takes no damage, and the blocked hit fires cobblemon:pasture_safe. Here
// that event does what handleDamageEffects does after a blocked hit: puts out the Pokemon's fire and clears its status
// effects. Its air and frozen ticks, which the mixin also resets, are not open to scripts; the drowning and freezing
// they lead to are blocked like any other hit.
//
// Not carried: the config. Its damage type blacklist (off by default) would have to change the damage sensor at run
// time, and with preventPokemonDamageInPasture off the mixin still cancels the hit (it sets a return value either way),
// only without clearing the effects.
import { world } from "@minecraft/server";

export const SAFE_EVENT = "cobblemon:pasture_safe";

// handleDamageEffects: extinguish, clearStatusEffects
export function clearHarm(entity) {
    if (!entity?.isValid) return;
    try { entity.extinguishFire(false); } catch (e) { }
    let effects = [];
    try { effects = entity.getEffects(); } catch (e) { }
    for (const effect of effects) { try { entity.removeEffect(effect.typeId); } catch (e) { } }
}

export function startSafePastures() {
    world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
        if (eventId === SAFE_EVENT) clearHarm(entity);
    }, { eventTypes: [SAFE_EVENT] });
}
