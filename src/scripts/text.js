// Text each player's client shows in its own language: a RawMessage naming a key in the resource packs'
// texts/<language>.lang, which sendMessage, setActionBar and the plain forms (ActionFormData, MessageFormData,
// ModalFormData) all take in place of a string.
//
// tr(key, english, ...args) names the key and its English text together. port.py reads the pair from the call
// (tools/translate_texts.py, script_text) and writes it into the pack's en_US.lang, then every other language's file:
// a key of Java Cobblemon's (cobblemon.challenge.accept.sender) takes Java's translations, the port's own (cbm.*) the
// ones in src/lang/port_text.json. So the English here must be a plain "..." string, written once per key. %1$s, %2$s
// (or %s) in it take the args in order: a string or number as it is, a RawMessage (another tr(), a join(),
// speciesName()) translated in turn.
//
// Every message also reads as its English text where the script needs a string of it (String(message), a regular
// expression's test, a template literal): what a move said, to tell whether it failed, and the server's own logs. That
// English is kept off the message's own enumerable properties, so the client is sent only the RawMessage.
export function tr(key, english, ...args) {
    const message = { translate: key };
    if (args.length) message.with = { rawtext: args.map(raw) };
    return readsAs(message, () => fill(english, args));
}

// a string, number or RawMessage as one RawMessage part
export function raw(part) { return part !== null && typeof part === "object" ? part : { text: String(part ?? "") }; }

// parts shown one after another: § colour codes, strings, RawMessages
export function join(...parts) { return readsAs({ rawtext: parts.map(raw) }, () => parts.map((p) => String(p ?? "")).join("")); }

// a species' name in the player's language, from its entity's key (entity.cobblemon:p0025_pikachu.name)
export function speciesName(typeId) { return named(`entity.${typeId}.name`, "species", typeId); }
// a move's, ability's, nature's or type's, by Java Cobblemon's key for it (cobblemon.move.thunderbolt), which
// translate_texts.py writes for every one of them in the battle data (data_names)
export function moveName(id) { return named(`cobblemon.move.${id}`, "move", id); }
export function abilityName(id) { return named(`cobblemon.ability.${id}`, "ability", id); }
export function natureName(id) { return named(`cobblemon.nature.${id}`, "nature", id); }
export function typeName(id) { return named(`cobblemon.type.${id}`, "type", id); }
// each reads in English as the name englishNames({ species, move, ability, nature, type }) gives it (functions of the id)
let english = {};
export function englishNames(lookups) { english = lookups; }
function named(key, kind, id) { return readsAs({ translate: key }, () => english[kind]?.(id) ?? id); }

// a key the packs already have a line for (an item's name, item.cobblemon:potion.name), reading as the English given
export function keyed(key, english) { return readsAs({ translate: key }, () => english); }
// a Pokemon as the cobblemon-api hands it to an add-on ({ species, name }): its species' name in the player's language
export function pokemonText(p) { return p?.species ? keyed(`entity.${p.species}.name`, p.name ?? p.species) : p?.name ?? ""; }

// a RawMessage as English-free plain text for logs and tests: keys stay keys, args fill their slots
export function plain(message) {
    if (message === null || typeof message !== "object") return String(message ?? "");
    if (message.rawtext) return message.rawtext.map(plain).join("");
    if (message.translate) {
        const args = (message.with?.rawtext ?? message.with ?? []).map(plain);
        return message.translate + (args.length ? `(${args.join(", ")})` : "");
    }
    return message.text ?? "";
}

function fill(template, args) {
    let n = 0;
    return template.replace(/%%|%(?:(\d+)\$)?s/g, (m, i) => (m === "%%" ? "%" : String(args[i ? Number(i) - 1 : n++] ?? "")));
}
function readsAs(message, english) {
    Object.defineProperty(message, "toString", { value: english, enumerable: false });
    return message;
}
