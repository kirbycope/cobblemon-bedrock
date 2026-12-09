// CobbleFurnies by LunazStudios (credited in COBBLEFURNIES_CREDITS.txt): the furniture's seats, lamps, TV and curtains,
// registered as its blocks' custom components, and the Furni Crafter's screen (scripts/furniture.js). It needs nothing
// of Cobblemon's API; Radical Gyms' buildings place its blocks.
import { system } from "@minecraft/server";
import { registerFurnitureComponents } from "./furniture.js";

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => registerFurnitureComponents(blockComponentRegistry));
