// Size Variations: a modified version of Cobblemon Size Variations by Cudzer, MIT (https://github.com/Cudzer/cobblemonsizevariation;
// licence in SIZE_VARIATIONS_LICENSE.txt). Pokemon come in sizes from tiny to huge.
//
// - A Pokemon is resized (Pokemon.scaleModifier, Cobblemon's size) half the time (sizeModificationChance) when it spawns,
//   when a Poke Snack draws it (a second roll, as the mod hears both events), when it is chosen as a starter, when the
//   fossil machine revives it and when it hatches. The size is the sizer's: "basic" (the default) a random value between
//   minSizeModifier and maxSizeModifier, 0.2 and 2.0; "gen9" a whole number from 0 to 254 put on that range as the
//   Scarlet and Violet games do. A species named in a custom size file (the mod's datapack, which ships Bulbasaur) uses
//   that file's range instead.
// - biasSizeTowardAverage (off) adds three thirds instead of one roll, as BasicSizer and GenIXSizer write it.
// - A Pokemon bigger than preventShoulderMountSize (1.5) will not sit on a shoulder, and one bigger than
//   preventRidingMaxSize (1.8) or smaller than preventRidingMinSize (0.3) cannot be ridden, each with the mod's message
//   (sizeLimits, which Cobblemon enforces as rule.size_limits).
// - The Tiny, Normal and Huge Essences set one of your own Pokemon's size to the sizer's minimum, 1 and the maximum; the
//   Shrink and Growth Essences take 0.1 off it or add 0.1, within 0.1 and 10. The mod blocks its recipes unless
//   enableEssenceRecipes is on, which it is not by default, so they come from /give or the creative inventory here.
// - /<namespace>:pokesizer <player|self> [Pokemon or Slot1 to Slot6] [size] resizes a party, one member, and
//   /<namespace>:pokesizercheck tells a member's size (main.js). The size category (Tiny to Huge, or XXXS to XXXL) shows
//   on the Summary's size icon (sizeLabels, which Cobblemon shows as rule.size_labels).
//
// The settings are the mod's config.json and its sizer files, as a world property of the changes:
// "/scriptevent <namespace>:size_variations_config" lists them, "<setting> <value>" sets one, "reset" puts them back.
import { makeSettings } from "./settings.js";
import { tr } from "./text.js";

const config = makeSettings("Size Variations", "cobblemon:size_variations_config", {
    sizeModificationChance: 0.5,
    preventShoulderMountSize: 1.5,
    preventRidingMinSize: 0.3,
    preventRidingMaxSize: 1.8,
    sizingAlgorithm: "basic",
    biasSizeTowardAverage: false,
    minSizeModifier: 0.2,   // the active sizer file's (basic.json and gen9.json both default to these)
    maxSizeModifier: 2.0,
});
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// the size categories each sizer file defines: [name, min, max, colour], basic on the size, gen9 on its 0 to 255 value
export const CATEGORIES = {
    basic: [["Tiny", 0.2, 0.5, "#1b88cc"], ["Small", 0.51, 0.9, "#1bcc9a"], ["Average", 0.91, 1.2, "#ffffff"], ["Big", 1.21, 1.6, "#e6ff2b"],
        ["Large", 1.61, 1.9, "#f07426"], ["Huge", 1.91, 2.0, "#f21800"]],
    gen9: [["XXXS", 0, 0, "#1b88cc"], ["XXS", 1, 24, "#1b88cc"], ["XS", 25, 59, "#1b88cc"], ["S", 60, 99, "#1bcc9a"], ["M", 100, 155, "#ffffff"],
        ["L", 156, 195, "#e6ff2b"], ["XL", 196, 230, "#f21800"], ["XXL", 231, 254, "#f21800"], ["XXXL", 255, 255, "#f21800"]],
};
// data/cobblemonsizevariation/custom_sizes: the species a file names spawn between its minSize and maxSize, whichever sizer
export const CUSTOM_SIZES = { bulbasaur: [0.2, 2.0] };   // example.json, which the mod ships

const f32 = Math.fround;
// CobblemonSizeVariation.getSizer: "gen9", or basic for anything else (SizeDataManager falls back to it)
export const sizerName = (s = SETTINGS) => (String(s.sizingAlgorithm).toLowerCase() === "gen9" ? "gen9" : "basic");

// BasicSizer.getSize(min, max): one float roll across the range; the bias sums three rolls of a third of
// ((max - min) + min), the mod's own sum, which is max over three
export function basicSize(min, max, bias, rand = Math.random) {
    if (!bias) return f32(f32(rand()) * f32(max - min) + min);
    let result = 0;
    for (let i = 0; i < 3; i++) result = f32(result + f32(rand()) * f32((f32(max - min) + min) / 3));
    return result;
}
// GenIXSizer.getSize(min, max): Random.nextInt(0, 255), so 0 to 254, put on the range; the bias averages three
export function gen9Size(min, max, bias, rand = Math.random) {
    const value = () => Math.floor(rand() * 255);
    if (!bias) return f32(min + f32(value() / 255) * f32(max - min));
    let result = 0;
    for (let i = 0; i < 3; i++) result = f32(result + f32(min + f32(value() / 255) * f32(max - min)) / 3);
    return result;
}
export function sizeBetween(min, max, s = SETTINGS, rand = Math.random) {
    return (sizerName(s) === "gen9" ? gen9Size : basicSize)(min, max, !!s.biasSizeTowardAverage, rand);
}
// ModEvents.resizer: the new size, or undefined when the chance passes it by. `species` is Cobblemon's lower-case name
export function rollSize(species, s = SETTINGS, rand = Math.random) {
    if (!(f32(rand()) < s.sizeModificationChance)) return undefined;
    const custom = CUSTOM_SIZES[String(species ?? "").toLowerCase()];
    return custom ? sizeBetween(custom[0], custom[1], s, rand) : sizeBetween(s.minSizeModifier, s.maxSizeModifier, s, rand);
}

// getSizeInformation: the category a size falls in, past either end the end one, or none in a gap between two (the mod
// then draws nothing)
export function category(size, s = SETTINGS) {
    const name = sizerName(s), list = CATEGORIES[name], min = s.minSizeModifier, max = s.maxSizeModifier;
    if (size > max) return list.at(-1);
    if (size < min) return list[0];
    // GenIXSizer.convertSizeToInt
    const at = name === "gen9" ? Math.trunc(f32(f32(size - min) / f32((max - min) / 255))) : size;
    return list.find(([, lo, hi]) => at >= lo && at <= hi);
}
// the category's colour as a text colour, for a form's text: the six the sizer files use, each to the closest of
// Minecraft's that keeps them apart (Tiny blue and Small teal, Large orange and Huge red)
const TEXT_COLOURS = { "#1b88cc": "§9", "#1bcc9a": "§3", "#ffffff": "§f", "#e6ff2b": "§e", "#f07426": "§6", "#f21800": "§c" };
export function colourCode(hex) { return TEXT_COLOURS[String(hex).toLowerCase()] ?? "§f"; }
export function categoryText(size, s = SETTINGS) {
    const c = category(size, s);
    return c ? `${colourCode(c[3])}${c[0]}§r` : "";
}

// ModEvents.onShoulderMount and onAttemptRide: the message a refusal gives, or null (what sizeLimits has Cobblemon do)
export function shoulderRefusal(size, s = SETTINGS) {
    return size > s.preventShoulderMountSize ? "This Cobblemon is too chonky to sit on your shoulder!" : null;
}
export function rideRefusal(size, s = SETTINGS) {
    if (size > s.preventRidingMaxSize) return "This Cobblemon is too big to ride!";
    if (size < s.preventRidingMinSize) return "This Cobblemon is too small to ride!";
    return null;
}

// ModItems: what each essence does, and SizeItemInteractions.handleEntityInteract's result for a Pokemon of this size:
// { size, message } to apply (and spend the essence), or { message } alone when it is at the end it pushes toward
export const ESSENCES = ["tiny_essence", "normal_essence", "huge_essence", "shrink_essence", "growth_essence"].map((n) => `cobblemonsizevariation:${n}`);
export function essenceUse(typeId, current, name, s = SETTINGS) {
    const kind = typeId?.replace("cobblemonsizevariation:", "");
    if (!ESSENCES.includes(typeId)) return undefined;
    if (kind === "growth_essence" && current >= s.maxSizeModifier) return { message: tr("cbm.size.at_max", "%1$s is at maximum size!", name) };
    if (kind === "shrink_essence" && current <= s.minSizeModifier) return { message: tr("cbm.size.at_min", "%1$s is at minimum size!", name) };
    const set = { tiny_essence: s.minSizeModifier, normal_essence: 1.0, huge_essence: s.maxSizeModifier }[kind];
    const size = set !== undefined ? f32(set) : Math.max(f32(0.1), Math.min(10, f32(current + (kind === "growth_essence" ? f32(0.1) : f32(-0.1)))));
    return { size, message: tr("cbm.size.now", "%1$s is now size %2$s", name, size.toFixed(2)) };
}

// rule.size_limits: the shoulder and ride limits, with the mod's messages
export function sizeLimits(s = SETTINGS) {
    return { shoulder: { max: s.preventShoulderMountSize, message: "This Cobblemon is too chonky to sit on your shoulder!" },
        ride: { min: s.preventRidingMinSize, max: s.preventRidingMaxSize, tooBig: "This Cobblemon is too big to ride!", tooSmall: "This Cobblemon is too small to ride!" } };
}
// rule.size_labels: each category as the sizes it covers, coloured, for the Summary. gen9's whole-number bands become
// sizes along the range (GenIXSizer.convertSizeToInt run backwards), each ending just short of the next band's start
export function sizeLabels(s = SETTINGS) {
    const name = sizerName(s), min = s.minSizeModifier, max = s.maxSizeModifier, step = (max - min) / 255;
    const labels = CATEGORIES[name].map(([text, lo, hi, colour]) => ({ text: `${colourCode(colour)}${text}§r`,
        from: name === "gen9" ? min + lo * step : lo, to: name === "gen9" ? min + (hi + 1) * step - 1e-6 : hi }));
    return { labels, min, max };
}
// the mod's species key for a Cobblemon entity type (cobblemon:p0001_bulbasaur is bulbasaur)
export function speciesKey(typeId) { return String(typeId ?? "").replace(/^.*:/, "").replace(/^p\d+_/, "").replace(/[^a-z0-9]/g, ""); }

// ChangeSizeCommand's size argument: a number within the sizer's range, or "check"
export function parseSizeArgument(text, s = SETTINGS) {
    if (String(text).toLowerCase() === "check") return { check: true };
    const n = Number(text);
    if (String(text).trim() === "" || !Number.isFinite(n)) return { error: `Expected a number or check, got ${text}` };
    if (n < s.minSizeModifier || n > s.maxSizeModifier) return { error: `The size must be between ${s.minSizeModifier} and ${s.maxSizeModifier}, got ${n}` };
    return { size: f32(n) };
}
// PartySlot: Slot1 to Slot6, case as the mod writes them, or -1
export function partySlot(text) { const m = /^Slot([1-6])$/.exec(String(text)); return m ? Number(m[1]) - 1 : -1; }
