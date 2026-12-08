// Tim Core's PokemonMatcher (timinc-cobble/cobblemon-tim-core 1.36.1 by Timothy Metcalfe, MIT, TIM_CORE_LICENSE.txt):
// a matcher is words of key=value (a list comma separated), each a condition, all of which must hold; the words no key
// claims are Cobblemon's Pokemon properties (the species, shiny, level=, form=, gender=, nature=, ability=, ...), which
// Cobblemon itself matches. Unchained's boosters and Spawn Notification's situations are limited by them.
//
// A view is what the matcher reads of a Pokemon: { level, ivs, friendship, labels, types, primaryType, secondaryType,
// eggGroups, ability, bucket (the one it spawned from, AttachBucket), form (FormData.name), aspects, moves }. viewOf
// builds one from what Cobblemon answers to pokemon.get and species.get.

const RANGES = [
    [["max_ivs", "max_ivs_min"], ["max_ivs_max"], (v) => Object.values(v.ivs ?? {}).filter((n) => n === 31).length],
    [["level_min", "lvl_min"], ["level_max", "lvl_max"], (v) => v.level],
    [["total_ivs_min"], ["total_ivs_max"], (v) => Object.values(v.ivs ?? {}).reduce((a, b) => a + b, 0)],
    [["friendship_min", "happiness_min"], ["friendship_max", "happiness_max"], (v) => v.friendship],
];
// [whitelist keys, blacklist keys, keys that make the whitelist any-of, whether it is any-of without one, the values]
const SETS = [
    [["labels"], ["not_labels"], ["any_label"], false, (v) => v.labels],
    [["types", "elemental_types"], ["not_types"], ["any_type"], false, (v) => v.types],
    [["primary_types"], ["not_primary_types"], null, true, (v) => [v.primaryType]],
    [["secondary_types"], ["not_secondary_types"], null, true, (v) => (v.secondaryType ? [v.secondaryType] : [])],
    [["egg_groups"], ["not_egg_groups"], null, true, (v) => v.eggGroups],
    [["abilities"], ["not_abilities"], null, true, (v) => [v.ability]],
    [["buckets"], ["not_buckets"], null, true, (v) => (v.bucket ? [v.bucket] : [])],
    [["forms"], ["not_forms"], null, true, (v) => [v.form]],
    [["aspects"], ["not_aspects"], ["any_aspects"], false, (v) => v.aspects],
    [["active_moves"], ["not_active_moves"], ["any_active_moves"], false, (v) => v.moves],
];
const MATCHER_KEYS = new Set([...RANGES.flatMap(([a, b]) => [...a, ...b]), ...SETS.flatMap(([w, b, any]) => [...w, ...b, ...(any ?? [])])]);

// a matcher's words as [key, value] pairs (value null for a bare word), and the words that are Cobblemon's properties
export function parseMatcher(matcher) {
    const pairs = String(matcher).split(" ").filter(Boolean).map((w) => { const i = w.indexOf("="); return i < 0 ? [w.toLowerCase(), null] : [w.slice(0, i).toLowerCase(), w.slice(i + 1)]; });
    const rest = pairs.filter(([k]) => !MATCHER_KEYS.has(k)).map(([k, v]) => (v === null ? k : `${k}=${v}`));
    return { pairs, rest };
}

// whether the view meets every condition of Tim Core's own keys (the last word of a key counts)
export function matchOwn(pairs, view) {
    const get = (keys) => { const p = pairs.findLast(([k]) => keys.includes(k)); return p ? p[1] : undefined; };
    for (const [minKeys, maxKeys, getter] of RANGES) {
        const min = get(minKeys), max = get(maxKeys);
        if (!min && !max) continue;
        const n = getter(view) ?? 0, lo = min ? Number.parseInt(min, 10) : -Infinity, hi = max ? Number.parseInt(max, 10) : Infinity;
        if (!(n >= (Number.isNaN(lo) ? -1 : lo) && n <= (Number.isNaN(hi) ? -1 : hi))) return false;
    }
    for (const [whiteKeys, blackKeys, anyKeys, anyBackup, getter] of SETS) {
        const white = get(whiteKeys), black = get(blackKeys);
        if (!white && !black) continue;
        const have = new Set((getter(view) ?? []).map(String)), w = white ? white.split(",") : [], b = black ? black.split(",") : [];
        const anyWord = anyKeys ? pairs.findLast(([k]) => anyKeys.includes(k)) : undefined;
        const any = anyWord ? anyWord[1] === null || /^(true|yes)$/i.test(anyWord[1]) : anyBackup;
        const passedWhite = !w.length || (any ? w.some((x) => have.has(x)) : w.every((x) => have.has(x)));
        if (!passedWhite || b.some((x) => have.has(x))) return false;
    }
    return true;
}

// the whole matcher against a view whose matchesProps(words) answers the property words (Cobblemon's in one pack,
// a pokemon.matches request across packs)
export function matcherMatches(matcher, view) {
    const { pairs, rest } = parseMatcher(matcher);
    return matchOwn(pairs, view) && (!rest.length || view.matchesProps(rest));
}

// a view from Cobblemon's answers: pokemon is pokemon.get's value, species species.get's for its species and form
export function viewOf(pokemon, species, bucket) {
    const types = species?.types ?? [];
    return {
        level: pokemon.level ?? 1, ivs: pokemon.ivs ?? {}, friendship: pokemon.friendship ?? 50, labels: species?.labels ?? [], types,
        primaryType: types[0], secondaryType: types[1], eggGroups: species?.eggGroups ?? [], ability: pokemon.ability ?? species?.abilities?.[0],
        bucket: bucket || undefined, form: species?.formName ?? "Normal",
        aspects: [pokemon.form, pokemon.shiny ? "shiny" : null, pokemon.gender].filter(Boolean), moves: Array.isArray(pokemon.moves) ? pokemon.moves : [],
    };
}
