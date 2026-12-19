// Messages in the player's language (src/scripts/text.js): a RawMessage naming a lang key, its args filled in turn
import { mod, check, textOf } from "../harness.mjs";

const T = await mod("text.js");
const chose = T.join("§a", T.tr("cbm.starter.chose", "You chose %1$s!", T.speciesName("cobblemon:p0025_pikachu")));
check("tr names the key and fills its slots with the args", JSON.stringify(chose) ===
      '{"rawtext":[{"text":"§a"},{"translate":"cbm.starter.chose","with":{"rawtext":[{"translate":"entity.cobblemon:p0025_pikachu.name"}]}}]}',
      JSON.stringify(chose));
check("an English player reads it from en_US.lang", textOf(chose) === "§aYou chose Pikachu!", textOf(chose));
const two = T.tr("cobblemon.challenge.sent", "You challenged %1$s to a %2$s.", "Gary", T.tr("cobblemon.battle.types.doubles", "Double Battle"));
check("numbered slots take their own arg", textOf(two) === "You challenged Gary to a Double Battle.", textOf(two));
check("a number is its digits", textOf(T.tr("cobblemon.challenge.rule.level", "Level %1$s All", 50)) === "Level 50 All");
check("a key with no args has no with", !("with" in T.tr("cobblemon.pc.inbattle", "You cannot use a PC while in battle!")));
check("a message reads as its English text where a string is needed", String(chose) === "§aYou chose Pikachu!" && /Pikachu/.test(chose), String(chose));
check("and the English stays off what the client is sent", !Object.keys(chose).includes("toString") && !JSON.stringify(chose).includes("You chose"));
check("a move's name goes by Java's key", JSON.stringify(T.moveName("thunderbolt")) === '{"translate":"cobblemon.move.thunderbolt"}'
      && textOf(T.moveName("thunderbolt")) === "Thunderbolt", textOf(T.moveName("thunderbolt")));

// a routed screen's body (port.py's route_forms) rides in its last element after the padded title: a RawMessage body
// stays one there, so the client translates it before the layout slices it (a string concatenation made it
// "[object Object]", and every field of the battle screen came out blank on the phone, 18 Dec 2026)
import { M } from "../harness.mjs";
import { shown } from "../stub_ui.mjs";
const { ActionFormData } = await import("@minecraft/server-ui");
const line = T.join("§6", T.tr("cbm.battle.wild_appeared", "A wild %1$s appeared!", T.speciesName("cobblemon:p0019_rattata")));
new ActionFormData().title("cbm:battle_menu").body({ rawtext: [{ text: "~fields" }, line] }).button("Fight").show({ id: "p" });
const routed = shown.at(-1).elements.at(-1).text;
check("a routed form keeps a RawMessage body one", routed?.rawtext?.[0]?.text === "cbm:battle_menu".padEnd(32) && routed.rawtext[1].text === "~fields" && routed.rawtext[2] === line,
      JSON.stringify(routed));
new ActionFormData().title("cbm:battle_menu").body("~fields").button("Fight").show({ id: "p" });
check("and a string body a string", shown.at(-1).elements.at(-1).text === "cbm:battle_menu".padEnd(32) + "~fields");

// the battle screen's body: its fixed fields first, as a string while every log line is one, and as the first part of a
// RawMessage once a line is a message, so the fields keep their places
import { mon, battle } from "../harness.mjs";
{
    const b = battle(mon("Bulbasaur", 10), mon("Rattata", 5));
    Object.assign(b.player, { getDynamicProperty: () => undefined, setDynamicProperty() { }, getComponent: () => undefined });
    b.log = ["Plain line 50%"];
    const plainBody = M.battleBody(b);
    b.log = [line, "Plain line 50%"];
    const body = M.battleBody(b);
    check("a log of strings keeps a string body", typeof plainBody === "string" && plainBody.endsWith("Plain line 50%%"));
    check("a message line makes it a RawMessage after the same fields", body.rawtext?.[0]?.text === plainBody.slice(0, plainBody.length - "Plain line 50%%".length)
          && body.rawtext[1] === line && body.rawtext[2].text === "\n" && body.rawtext[3].text === "Plain line 50%%", JSON.stringify(body).slice(0, 300));
}

// a stat change and the weather go out under Java's keys, the stat's name a message of its own, so a client in
// another language reads both in its words
{
    const b = battle(mon("Bulbasaur", 10), mon("Rattata", 5));
    b.log = [];   // raw: the lines as they go to the client
    M.boost(b, b.ally, { atk: 2 }, b.ally);
    const rose = b.log.at(-1).rawtext?.[1];
    check("a sharp rise is Java's boost.sharp with the stat's own key", rose?.translate === "cobblemon.battle.boost.sharp"
          && rose.with.rawtext[1].translate === "cobblemon.stat.attack.name" && String(b.log.at(-1)) === "§7Bulbasaur's Attack rose sharply.", JSON.stringify(b.log.at(-1)));
    M.setWeather(b, "rain", b.ally);
    const rain = b.log.find((l) => JSON.stringify(l).includes("raindance"));
    check("rain starts under Java's weather key", rain?.rawtext?.[1]?.translate === "cobblemon.battle.weather.raindance.start" && String(rain) === "§bIt started to rain!", JSON.stringify(rain));
}
// chat outside battle: a spectator's line and a trade request go out as keys, a player's name inside
{
    const b = battle(mon("Pikachu"), mon("Eevee"));
    const said = [], player = { id: "watcher", name: "Watcher", sendMessage: (t) => said.push(t) };
    M.spectateBattle(player, { name: "Tester" }, b);
    const line = said.find((t) => JSON.stringify(t).includes("spectating"));
    check("the spectator's line is the port's own key, the name filled in", line?.rawtext?.[1]?.translate === "cbm.battle.spectating"
          && String(line) === "§7Spectating Tester's battle.", JSON.stringify(line));
}
// the forms' pieces: emeralds counted, a cure in Java's words, a stored Pokemon's line in a list
{
    const one = M.emeraldsText(1), three = M.emeraldsText(3);
    check("emeralds are counted under the port's own keys", one.translate === "cbm.mart.one_emerald" && three.translate === "cbm.mart.emeralds"
          && String(three) === "3 emeralds", JSON.stringify([one, three]));
    const thawed = M.cureText("frz", "Eevee"), other = M.cureText("xyz", "Eevee");
    check("a cure outside battle is Java's status cure, an unknown one the port's own", thawed.translate === "cobblemon.status.frozen.cure"
          && String(thawed) === "Eevee thawed out!" && other.translate === "cbm.status.recovered", JSON.stringify([thawed, other]));
    const line = M.describeText({ t: "cobblemon:p0025_pikachu", lv: 5, f: true });
    check("a stored Pokemon's line names it by its species key, with its level and fainting", String(line) === "Pikachu  Lv.5  §c(Fainted)"
          && JSON.stringify(line).includes("entity.cobblemon:p0025_pikachu.name"), JSON.stringify(line));
}

// a form body's fields (layoutBody): a key field takes a keyed() name as its bare key padded with "`", plain text as it is
{
    const { M } = await import("../harness.mjs");
    const T = await mod("text.js");
    const body = M.layoutBody([["name", 48], ["level", 6], ["nature", 32], ["item", 0]], ["name", "nature"],
                              { name: T.speciesName("cobblemon:p0025_pikachu"), level: "§r5", nature: "Bulby`", item: "x" });
    check("a key field carries the bare key padded with backticks, a plain one spaces, the last as it is",
          body === "entity.cobblemon:p0025_pikachu.name".padEnd(48, "`") + "§r5".padEnd(5) + "Bulby".padEnd(32, "`") + "x", JSON.stringify(body));
}
// a message in the last, unpadded field makes the body a message: the fields as text, then it
{
    const { M } = await import("../harness.mjs");
    const T = await mod("text.js");
    const body = M.layoutBody([["name", 48], ["desc", 0]], ["name"], { name: T.speciesName("cobblemon:p0025_pikachu"), desc: T.keyed("cobblemon.species.pikachu.desc", "It stores electricity.") });
    check("a last-field message joins the fields' text and it", JSON.stringify(body) === JSON.stringify({ rawtext: [{ text: "entity.cobblemon:p0025_pikachu.name".padEnd(48, "`") }, { translate: "cobblemon.species.pikachu.desc" }] })
          && String(body).endsWith("It stores electricity."), JSON.stringify(body));
}
