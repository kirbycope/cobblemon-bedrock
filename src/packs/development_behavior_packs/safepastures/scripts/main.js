// Cobblemon: SafePastures for Cobblemon for Bedrock (MIT, see SAFE_PASTURES_LICENSE.txt): a pastured Pokemon takes no
// damage (safe_pastures.js), through the damage sensor every Cobblemon species carries for a pastured Pokemon tagged
// cobblemon:pasture_safe (api/REFERENCE.md); it asks the cobblemon-api's pokemon.get whether an owned Pokemon that loads
// untagged is pastured.
import { createAddon } from "./cobblemon-api.js";
import { startSafePastures } from "./safe_pastures.js";

export const api = createAddon({ id: "safepastures", name: "Cobblemon: SafePastures", version: "2.0.0" });
startSafePastures(api);
