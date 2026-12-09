// Tim Core's services to other add-ons, kept apart from the pack's wiring (main.js) so they can be tested: the matcher
// put to a Pokemon in the world or a party, reservations, and each spawn's bucket. ask(op, args) is a request to
// Cobblemon (the cobblemon-api's api.request).
import { matcherMatches, viewOf } from "./matcher.js";

// a reservation is a tag on the Pokemon, which Cobblemon reads: its balls and its players' attacks on a Pokemon reserved
// for another player are refused (api/REFERENCE.md, Tags and scores)
export const RESERVED = "cobblemon:reserved:";
// AttachBucket: the bucket a spawn was drawn from, kept on the Pokemon in this pack's own dynamic property
export const BUCKET = "tim_core:spawned_in_bucket";
// TimCoreConfig.bucketKeys and unknownBucketKey: each bucket's name in the resource pack's text
export const BUCKET_KEYS = { common: "tim_core.buckets.common", uncommon: "tim_core.buckets.uncommon", rare: "tim_core.buckets.rare",
    "ultra-rare": "tim_core.buckets.ultra_rare", boss: "tim_core.buckets.boss" };
export const bucketKey = (bucket) => BUCKET_KEYS[bucket] ?? "tim_core.buckets.unknown";

// the Pokemon a request names: an entity, or an owner and a party slot's pid
function pokemonRef(args) {
    if (args?.entity !== undefined) return { entity: String(args.entity) };
    if (args?.owner !== undefined && args?.pid !== undefined) return { owner: String(args.owner), pid: args.pid };
    if (args?.owner !== undefined && args?.box !== undefined && args?.slot !== undefined) return { owner: String(args.owner), box: args.box, slot: args.slot };
    const error = new Error("match needs a Pokemon: entity, owner and pid, or owner, box and slot");
    error.code = "bad_args";
    throw error;
}

// the request "match": { entity | owner, pid, matcher | matchers, bucket? } -> whether it matches (one matcher) or a list
// of answers in order (matchers). The property words of all of them go to Cobblemon once each matcher's own keys pass.
export async function match(ask, args, bucketOf = () => undefined) {
    const ref = pokemonRef(args), list = Array.isArray(args.matchers) ? args.matchers.map(String) : [String(args.matcher ?? "")];
    const pokemon = await ask("pokemon.get", ref);
    const species = await ask("species.get", { species: pokemon.species, ...(pokemon.form ? { form: pokemon.form } : {}) });
    const bucket = args.bucket ?? (pokemon.entity ? bucketOf(pokemon.entity) : undefined);
    const view = { ...viewOf(pokemon, species, bucket) };
    const answers = [];
    for (const matcher of list) {
        let words = null;
        view.matchesProps = (rest) => { words = rest; return true; };
        const own = matcherMatches(matcher, view);
        answers.push(own && (!words || !!(await ask("pokemon.matches", { ...ref, properties: words.join(" ") }))));
    }
    return Array.isArray(args.matchers) ? answers : answers[0];
}

// the request "reserve": { entity, player } reserves the Pokemon for that player's id, { entity } alone frees it
export function reserve(entity, player) {
    for (const tag of entity.getTags()) if (tag.startsWith(RESERVED)) entity.removeTag(tag);
    if (player) entity.addTag(`${RESERVED}${player}`);
    return true;
}
// the player id a Pokemon is reserved for, if any
export function holderOf(entity) {
    const tag = entity.getTags().find((t) => t.startsWith(RESERVED));
    return tag ? tag.slice(RESERVED.length) : undefined;
}

// the message for a player whose ball or attack Cobblemon refused (tim_core.feedback.reserved): the Pokemon's name and
// who it is reserved for, by name when they are online
export function refusedMessage(name, holderName) {
    return { rawtext: [{ translate: "tim_core.feedback.reserved", with: { rawtext: [{ text: String(name ?? "Pokemon") },
        holderName ? { text: String(holderName) } : { translate: "tim_core.bits.someone_else" }] } }] };
}
