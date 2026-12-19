// The battle screens in the player's language: a species' or move's name goes into its tile's fixed field as a bare
// lang key padded with "`" (the screen takes them off and the client shows it translated), the menu's tiles go as Java's
// keys, and a nickname or a name of its own (a regional form's) goes as it is
import { readFileSync } from "node:fs";
import { M, mon, move, battle, check } from "../harness.mjs";
import { shown } from "../stub_ui.mjs";

const port = readFileSync(new URL("../../../port.py", import.meta.url), "utf-8");
const fields = (name) => JSON.parse(port.match(new RegExp(`^${name} = (\\{.*\\})`, "m"))[1].replace(/\(/g, "[").replace(/\)/g, "]"));
const number = (name) => Number(port.match(new RegExp(`^${name} = (\\d+)`, "m"))[1]);
const BF = fields("BATTLE_FIELDS"), SIDE = number("BATTLE_SIDE"), SF = fields("SWITCH_FIELDS"), TF = fields("TARGET_FIELDS");
const cut = (text, [a, b]) => Buffer.from(text, "utf-8").subarray(a, b).toString("utf-8").replace(/`/g, "").trim();

const pikachu = mon("Pikachu", { level: 20 }), rattata = mon("Rattata", { level: 18 });
const props = {}, player = { id: "battle-text", name: "Tester", isValid: true, getDynamicProperty: (k) => props[k], setDynamicProperty: (k, v) => { props[k] = v; },
                                getDynamicPropertyIds: () => Object.keys(props), sendMessage() { }, playSound() { } };
const b = battle(pikachu, rattata, { player });
const body = M.battleBody(b);
check("the ally's name is its species key", cut(body, BF.name) === "entity.cobblemon:p0025_pikachu.name", cut(body, BF.name));
check("the foe's name is its species key", cut(body, BF.name.map((x) => x + SIDE)) === "entity.cobblemon:p0019_rattata.name", cut(body, BF.name.map((x) => x + SIDE)));
check("the fields after the name keep their places", cut(body, BF.level) === "Lv.20", cut(body, BF.level));
check("a side is as wide as the layout reads it", Buffer.from(M.battleBody(battle(pikachu, rattata, { player, foe: null })), "utf-8").length === Buffer.from(body, "utf-8").length);
check("the name field fits the longest species key", BF.name[1] - BF.name[0] >= "entity.cobblemon:p0740_crabominable.name".length);

// the move tiles: the move's key, then the category's code where the layout reads it
const tile = M.moveField(move("thunderbolt"));
check("a move tile's name is the move's key", tile.replace(/`/g, "") === "cobblemon.move.thunderbolt" && tile.length === number("BATTLE_NAME"), tile);
check("a move with a name of its own goes as it is", M.moveField({ id: "made-up", name: "Odd Move" }).trim() === "Odd Move");

// the switch tiles: the species' key, a nickname as it is
const sw = M.switchTile(b, pikachu.entity);
check("a switch tile's name is its species key", cut(sw, SF.name) === "entity.cobblemon:p0025_pikachu.name" && cut(sw, SF.level) === "Lv.20", cut(sw, SF.name));
pikachu.entity.setDynamicProperty("cobblemon:nickname", "Sparky");
check("a nicknamed one's tile shows the nickname", cut(M.switchTile(b, pikachu.entity), SF.name) === "Sparky", cut(M.switchTile(b, pikachu.entity), SF.name));
check("the target tiles read the same width", TF.name[1] - TF.name[0] === number("BATTLE_NAME"));

// the menu's tiles are Java's keys
M.pickAction(b, [{ kind: "move" }, { kind: "switch" }, { kind: "run" }]);
const menu = shown.at(-1);
check("the battle menu's tiles are Java's keys", JSON.stringify(menu?.buttons.slice(0, 4).map((x) => x.text)) === JSON.stringify(["cobblemon.battle.ui.fight", "cobblemon.battle.ui.switch", "cobblemon.battle.ui.capture", "cobblemon.battle.ui.run"]), JSON.stringify(menu?.buttons.map((x) => x.text)));

// the screen takes the padding off each name field, and the switch screen's title is Java's key
const ui = readFileSync(new URL("../../../development_resource_packs/cobblemon/ui/server_form.json", import.meta.url), "utf-8");
check("the battle screens take the padding off the names", (ui.match(/- '`'\)/g) ?? []).length >= 4);
check("the switch screen's title is Java's key", ui.includes('"text": "cobblemon.ui.party"'));
const ko = readFileSync(new URL("../../../development_resource_packs/cobblemon/texts/ko_KR.lang", import.meta.url), "utf-8");
check("the menu's words are in each language", /^cobblemon\.battle\.ui\.fight=\S/m.test(ko) && /^cobblemon\.ui\.party=\S/m.test(ko));

// a marked Pokemon's title in a battle line is that language's split title, the line's colour after each side
const marked = mon("Eevee", { level: 5 });
marked.entity.setDynamicProperty("cobblemon:active_mark", "cobblemon:mark_alpha");
const line = M.titled(marked.entity, M.battlerName(marked), "§6");
const keys = JSON.stringify(line);
check("a title in a battle line is the language's split keys", keys.includes("cbm.mark.mark_alpha.pre") && keys.includes("cbm.mark.mark_alpha.post") && keys.includes("entity.cobblemon:p0133_eevee.name"), keys);
check("and in English it reads as before", String(line).replace(/§./g, "") === "Eevee the Alpha", String(line));
check("a name tag keeps the plain title", M.titled(marked.entity, "Eevee") === "Eevee the Alpha");
