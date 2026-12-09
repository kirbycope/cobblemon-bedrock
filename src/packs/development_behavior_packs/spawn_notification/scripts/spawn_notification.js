// Cobblemon Spawn Notification 1.8.4-2.3.0 by Timothy Metcalfe (https://github.com/timinc-cobble/cobblemon-spawn-notification,
// MIT; SPAWN_NOTIFICATION_LICENSE.txt), ported. A trigger (a Pokemon spawned, was fished up, found a snack, was caught,
// knocked out in battle, slain, despawned, revived or hatched) finds the situations it is part of whose conditions the
// Pokemon meets (shiny, legendary, an alpha, from the ultra-rare bucket...), and each situation's broadcasts go out: a
// chat message built from segments (the mod's data, spawn_notification_data.js), or a sound at the Pokemon. main.js
// calls notify() at each trigger with a context: the Pokemon (Tim Core's answers to the matchers it needs), where, and who.
import { world } from "@minecraft/server";
import { SN_SITUATIONS, SN_SEGMENTS, SN_ADDITIONS, SN_BROADCASTS, SN_TEXT } from "./spawn_notification_data.js";
import { makeSettings } from "./settings.js";

export const TRIGGERS = ["spawned", "fished", "snacked", "captured", "fainted", "died", "despawned", "resurrected", "hatched"];
// CUSTOM_POKEMON_PROPERTIES: a Pokemon's spawn or its leaving is told once
export const SPAWN_BROADCASTED = "spawn_notification:spawn_broadcasted";
export const DESPAWN_BROADCASTED = "spawn_notification:despawn_broadcasted";
// TimCoreConfig.bucketKeys: each bucket's name, in Tim Core's text (SN_TEXT carries it)
const BUCKET_KEYS = { common: "tim_core.buckets.common", uncommon: "tim_core.buckets.uncommon", rare: "tim_core.buckets.rare",
    "ultra-rare": "tim_core.buckets.ultra_rare", boss: "tim_core.buckets.boss" };
export const bucketKey = (bucket) => BUCKET_KEYS[bucket] ?? "tim_core.buckets.unknown";

// SpawnNotificationConfig's defaults
export const DEFAULTS = {
    broadcastRange: -1, playerLimit: -1, broadcastAcrossDimensions: false, dimensionBlacklist: [], dimensionWhitelist: [], matcherBlacklist: [],
    actionBar: false, baseColor: "GRAY",
    partColors: {
        "spawn_notification:pokemon_species": "WHITE", "spawn_notification:pokemon_form": "WHITE", "spawn_notification:player_name": "WHITE",
        "spawn_notification:biome": "WHITE", "spawn_notification:dimension": "WHITE", "spawn_notification:bucket": "WHITE",
        "spawn_notification:coord_x": "WHITE", "spawn_notification:coord_y": "WHITE", "spawn_notification:coord_z": "WHITE",
    },
    disabledSituations: [], disabledSegments: [],
    disabledSegmentsBySituation: [
        { situations: ["spawn_notification:*/captured", "spawn_notification:*/fished", "spawn_notification:*/resurrected", "spawn_notification:*/hatched"],
            segments: ["spawn_notification:coordinates", "spawn_notification:biome", "spawn_notification:dimension"] },
        { situations: ["spawn_notification:*/despawned", "spawn_notification:*/snacked", "spawn_notification:*/spawned"], segments: ["spawn_notification:player"] },
    ],
    ignoreSpectators: true,
};
const config = makeSettings("Spawn Notification", "spawn_notification:config", DEFAULTS);
export const SETTINGS = config.values;
export const { load: loadSettings, configure } = config;

// every matcher a situation, a segment or the settings' blacklist names: what Tim Core is asked of a Pokemon, in one
// request, before a trigger is planned (its matches() reads the answers)
export function matchersNamed(settings = SETTINGS, data = [SN_SITUATIONS, SN_SEGMENTS, SN_ADDITIONS]) {
    const out = new Set(settings.matcherBlacklist ?? []);
    const walk = (o) => {
        if (Array.isArray(o)) { for (const v of o) walk(v); return; }
        if (!o || typeof o !== "object") return;
        if (o.type === "spawn_notification:matcher") for (const m of [...(o.matcher ?? []), ...(o.antiMatcher ?? [])]) out.add(String(m));
        for (const v of Object.values(o)) walk(v);
    };
    walk(data);
    return [...out];
}
// the Pokemon of a context, from Tim Core's answers to those matchers
export function pokemonOf(matchers, answers, displayName, formName, bucket) {
    const yes = new Set(matchers.filter((m, i) => answers?.[i] === true));
    return { matches: (m) => yes.has(String(m)), displayName, formName: formName ?? "Normal", bucket: bucket ?? undefined };
}

// the mod's "*" patterns: a regex with each * as .*, which must match the whole id
export function wildcard(pattern, id) {
    try { return new RegExp(`^(?:${String(pattern).replaceAll("*", ".*")})$`).test(String(id)); } catch (e) { return false; }
}
// Java's dimension ids, which the mod's text and lists use
const JAVA_DIMS = { "minecraft:nether": "minecraft:the_nether" };
export const javaDimension = (id) => JAVA_DIMS[id] ?? id;
// LimitedList.Generic.matchesList, on Java's dimension id or Bedrock's
function dimensionListed(dim, settings) {
    const ids = [dim, javaDimension(dim)], inList = (list) => list.some((d) => ids.includes(d));
    const white = settings.dimensionWhitelist ?? [], black = settings.dimensionBlacklist ?? [];
    return white.length && black.length ? inList(white) && !inList(black) : white.length ? inList(white) : black.length ? !inList(black) : true;
}

// --- situations (SituationDataManager.findMatches) -------------------------------------------------------------------
// MatcherCondition: any of its matchers, and none of its anti-matchers
function conditionHolds(cond, ctx) {
    if (cond?.type !== "spawn_notification:matcher") return false;
    return (cond.matcher ?? []).some((m) => ctx.pokemon.matches(m)) && !(cond.antiMatcher ?? []).some((m) => ctx.pokemon.matches(m));
}
const conditionsHold = (conds, ctx) => (conds ?? []).every((c) => conditionHolds(c, ctx));
const situationDisabled = (id, settings) => (settings.disabledSituations ?? []).some((d) => wildcard(d, id));
// the situations a trigger is in whose conditions hold, and the other situations each names, in order
export function findMatches(ctx, trigger, settings = SETTINGS, situations = SN_SITUATIONS) {
    const out = new Set(), key = `spawn_notification:${trigger}`;
    for (const [id, s] of Object.entries(situations)) {
        if (!(s.triggers ?? []).includes(key) || !conditionsHold(s.conditions, ctx) || situationDisabled(id, settings)) continue;
        out.add(id);
        for (const other of s.otherSituations ?? []) out.add(other);
    }
    return [...out];
}

// --- the message (Message, SegmentList, Segment) ---------------------------------------------------------------------
// A component is { text } or { tr: key, args: [components] }, with a style (a ChatFormatting name) on it or not
const EMPTY = () => ({ text: "" });
const fallbackOf = (seg) => (seg.fallback ? { tr: seg.fallback, args: [] } : null);
// a segment of a list: an id is a reference to a segment of the data (SegmentList.fromEither)
const asSegment = (s) => (typeof s === "string" ? { type: "spawn_notification:reference", ref: s } : s);
// SegmentList.compose: with additions for a list that has an id, after its highest index; the index's order, gaps
// closed; one that comes to nothing is left out, or (preserve, for a message of its own) left empty
function composeList(segments, listId, ctx, preserve, data) {
    const used = new Map(Object.entries(segments ?? {}).map(([k, v]) => [Number.parseInt(k, 10), v]));
    if (listId) {
        const keys = [...used.keys()].filter((k) => k > 0);
        if (keys.length) {
            let i = Math.max(...keys);
            for (const add of Object.values(data.additions)) if (add.target === listId) for (const v of Object.values(add.segments ?? {})) used.set(++i, v);
        }
    }
    const valid = [...used.entries()].filter(([k]) => k > 0).sort((a, b) => a[0] - b[0]);
    if (!valid.length) return [];
    const composed = new Array(valid[valid.length - 1][0]).fill(null);
    for (const [k, seg] of valid) composed[k - 1] = validateAndCompose(asSegment(seg), ctx, data) ?? (preserve ? EMPTY() : null);
    return composed.filter((c) => c !== null);
}
// Message.compose: its own text, or one made of the segments with the delimiter between, before and after them
function composeMessage(message, segments, listId, ctx, data, delimiter = "", before = "", after = "") {
    const args = composeList(segments, listId, ctx, message != null, data);
    if (!args.length && message == null) return null;
    const used = message ?? `${before}${args.map((_, i) => `%${i + 1}$s`).join(delimiter)}${after}`;
    if (used === "") return EMPTY();
    return { tr: used, args };
}
// Segment.validateAndCompose: a segment of the data is left out when the settings disable it, for every situation or for
// one of these
function validateAndCompose(seg, ctx, data) {
    if (seg.id) {
        if ((data.settings.disabledSegments ?? []).some((d) => wildcard(d, seg.id))) return null;
        if ((data.settings.disabledSegmentsBySituation ?? []).some((rule) => ctx.situations.some((s) => (rule.situations ?? []).some((d) => wildcard(d, s)))
            && (rule.segments ?? []).some((d) => wildcard(d, seg.id)))) return null;
    }
    return composeSegment(seg, ctx, data);
}
function composeSegment(seg, ctx, data) {
    switch (seg.type) {
        case "spawn_notification:reference": {
            const found = data.segments[seg.ref];
            return (found ? validateAndCompose({ ...found, id: seg.ref }, ctx, data) : null) ?? fallbackOf(seg);
        }
        case "spawn_notification:part": {
            const c = composePart(seg.part, ctx) ?? fallbackOf(seg);
            return c ? { ...c, style: data.settings.partColors?.[seg.part] ?? data.settings.baseColor } : null;
        }
        case "spawn_notification:full":
            if (!conditionsHold(seg.conditions, ctx)) return fallbackOf(seg);
            return composeMessage(seg.message, seg.segments, seg.id, ctx, data, seg.delimiter, seg.before, seg.after);
        default: return null;
    }
}
// the parts: what each says of the context
function composePart(part, ctx) {
    const at = ctx.position;
    switch (part) {
        case "spawn_notification:pokemon_species": return { text: ctx.pokemon.displayName };
        case "spawn_notification:pokemon_form": return { text: ctx.pokemon.formName ?? "Normal" };
        case "spawn_notification:player_name": {
            const name = ctx.player?.name ?? ctx.nearestPlayerName?.() ?? null;   // the player, or the nearest within 10 blocks
            return name ? { text: name } : null;
        }
        case "spawn_notification:biome": return { text: ctx.biomeName ?? "?" };
        case "spawn_notification:dimension": return { tr: `dimension.${javaDimension(ctx.dimension).replace(":", ".")}`, args: [] };
        case "spawn_notification:bucket": return { tr: bucketKey(ctx.pokemon.bucket), args: [] };
        case "spawn_notification:coord_x": return { text: String(Math.floor(at.x)) };
        case "spawn_notification:coord_y": return { text: String(Math.floor(at.y)) };
        case "spawn_notification:coord_z": return { text: String(Math.floor(at.z)) };
        // DimRawNamespace gives the path too, as the mod's does
        case "spawn_notification:dim_raw_path": case "spawn_notification:dim_raw_namespace": return { text: javaDimension(ctx.dimension).split(":").pop() };
        default: return null;
    }
}

// --- to text --------------------------------------------------------------------------------------------------------
// ChatFormatting.getByName: its name with case and anything not a letter ignored
const FORMATS = { black: "0", darkblue: "1", darkgreen: "2", darkaqua: "3", darkred: "4", darkpurple: "5", gold: "6", gray: "7", darkgray: "8", blue: "9",
    green: "a", aqua: "b", red: "c", lightpurple: "d", yellow: "e", white: "f", obfuscated: "k", bold: "l", strikethrough: "m", underline: "n", italic: "o", reset: "r" };
export const formatCode = (name) => (name == null ? null : FORMATS[String(name).toLowerCase().replace(/[^a-z]/g, "")] ?? null);
const isColour = (c) => /[0-9a-f]/.test(c);
// a style within its parent's: a colour takes the colour's place, a format adds to it, a reset is the default
function within(codes, name) {
    const c = formatCode(name);
    if (!c) return codes;
    if (c === "r") return "";
    return isColour(c) ? codes.replace(/[0-9a-f]/g, "") + c : codes.includes(c) ? codes : codes + c;
}
// TranslatableContents.decomposeTemplate: %s in turn, %n$s by number, %% a percent sign
function format(template, args, codes) {
    let out = "", next = 0, last = 0;
    const re = /%(?:(\d+)\$)?([A-Za-z%]|$)/g;
    for (let m; (m = re.exec(template));) {
        out += legacy(template.slice(last, m.index), codes);
        last = re.lastIndex;
        if (m[2] === "%" && !m[1]) { out += "%"; continue; }
        if (m[2] !== "s") { out += legacy(m[0], codes); continue; }
        const i = m[1] ? Number.parseInt(m[1], 10) - 1 : next++;
        if (args[i]) out += render(args[i], codes) + paint(codes);
        if (m[0] === "") re.lastIndex++;
    }
    return out + legacy(template.slice(last), codes);
}
const paint = (codes) => `§r${[...codes].map((c) => `§${c}`).join("")}`;
// text with Java's legacy codes: a reset there goes back to the component's own style, not Bedrock's default
const legacy = (text, codes) => String(text).replaceAll("§r", paint(codes));
// a component as Bedrock chat text, every run of it painted with its whole style
export function render(comp, codes = "", text = SN_TEXT) {
    if (!comp) return "";
    const mine = within(codes, comp.style);
    if (comp.tr !== undefined) return paint(mine) + format(text[comp.tr] ?? comp.tr, comp.args ?? [], mine);
    return paint(mine) + legacy(comp.text ?? "", mine);
}

// --- broadcasts (Broadcaster.broadcast, ChatBroadcast, SoundBroadcast) ---------------------------------------------------
// the broadcasts each situation has
function broadcastsFor(situation, broadcasts = SN_BROADCASTS) {
    return Object.values(broadcasts).filter((b) => (b.situations ?? []).includes(situation)).map((b) => b.broadcast);
}
// a chat broadcast's message for a context with its situations, as chat text; null when it comes to nothing
export function chatText(broadcast, ctx, settings = SETTINGS, data = { segments: SN_SEGMENTS, additions: SN_ADDITIONS }) {
    const comp = composeMessage(broadcast.message ?? null, broadcast.segments, null, ctx, { ...data, settings }, broadcast.delimiter ?? "", broadcast.before ?? "", broadcast.after ?? "");
    return comp ? render({ ...comp, style: settings.baseColor }) : null;
}
// Java's sound ids as Bedrock's: cobblemon:particle.wild_shiny_chime is cobblemon.particle.wild_shiny_chime
export const soundId = (id) => (String(id).startsWith("cobblemon:") ? `cobblemon.${String(id).slice(10)}` : String(id).replace(/^minecraft:/, ""));
// PlayerSpecific.getRelevantPlayers: every player when across dimensions, else those in the dimension (within the range,
// the nearest so many)
export function relevantPlayers(players, ctx, range, limit, across) {
    if (across) return players;
    const d2 = (p) => (p.location.x - ctx.position.x) ** 2 + (p.location.y - ctx.position.y) ** 2 + (p.location.z - ctx.position.z) ** 2;
    let near = players.filter((p) => p.dimension === ctx.dimension && (range <= 0 || d2(p) <= range * range));
    if (limit > 0) near = near.sort((a, b) => d2(a) - d2(b)).slice(0, limit);
    return near;
}
// what a trigger sends: [{ kind: "chat", text, to: [players], actionBar } | { kind: "sound", id, volume, pitch }]. ctx:
// { pokemon: { matches(matcher), displayName, formName, bucket }, dimension, position, player ({ name, spectator }) or
// null, nearestPlayerName(), biomeName }; players: [{ name, dimension, location }]
export function plan(ctx, trigger, players, settings = SETTINGS) {
    if (!dimensionListed(ctx.dimension, settings)) return [];
    if ((settings.matcherBlacklist ?? []).some((m) => ctx.pokemon.matches(m))) return [];
    if (ctx.player?.spectator && settings.ignoreSpectators) return [];
    const situations = findMatches(ctx, trigger, settings);
    const full = { ...ctx, situations }, out = [];
    for (const s of situations) {
        for (const b of broadcastsFor(s)) {
            if (b.destination === "spawn_notification:chat") {
                const text = chatText(b, full, settings);
                if (text === null) continue;
                const to = relevantPlayers(players, ctx, b.broadcastRange ?? settings.broadcastRange, b.playerLimit ?? settings.playerLimit, b.broadcastAcrossDimensions ?? settings.broadcastAcrossDimensions);
                out.push({ kind: "chat", situation: s, text, to, actionBar: b.actionBar ?? settings.actionBar });
            } else if (b.destination === "spawn_notification:sound") {
                out.push({ kind: "sound", situation: s, id: soundId(b.sound), volume: b.volume ?? 1, pitch: b.pitch ?? 1 });
            }
        }
    }
    return out;
}
// a trigger, sent: the chat to each player it goes to, the sound at the Pokemon
export function notify(ctx, trigger) {
    const players = world.getPlayers(), byName = new Map(players.map((p) => [p.name, p]));
    const sent = plan(ctx, trigger, players.map((p) => ({ name: p.name, dimension: p.dimension.id, location: p.location })));
    for (const a of sent) {
        if (a.kind === "chat") {
            for (const p of a.to) {
                const player = byName.get(p.name);
                try { if (a.actionBar) player.onScreenDisplay.setActionBar(a.text); else player.sendMessage(a.text); } catch (e) { }
            }
        } else {
            try { world.getDimension(ctx.dimension).playSound(a.id, ctx.position, { volume: a.volume, pitch: a.pitch }); } catch (e) { }
        }
    }
    return sent;
}
