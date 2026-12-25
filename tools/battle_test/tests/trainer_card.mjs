// The Trainer Card (rctmod's rct.js, RCT's TrainerCardScreen): its list as PlayerInfoWidget and TrainerListWidget fill it
// (the types its button goes through, the box that leaves out trainers not beaten, the totals), a trainer's own pages, the
// buttons in the order port.py's create_trainer_card_ui draws them, and the card worked through its form
import { readFileSync, existsSync } from "node:fs";
import { check, addonMod, textOf } from "../harness.mjs";
import { shown, answers } from "@minecraft/server-ui";

const R = await addonMod("rctmod", "rct.js");
const { RCT_TRAINERS, RCT_TYPES } = await addonMod("rctmod", "rct_trainers.js");
const { TC_BUTTONS, TC_ROWS, TC_RIGHT, ROUTE_TITLE_WIDTH } = await addonMod("rctmod", "card_layout.js");
const root = new URL("../../../", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf-8"));

let ids = 0;
function player(series, defeats = {}) {
    const store = new Map([["cobblemon:rct_series", series], ["cobblemon:rct_defeats", JSON.stringify(defeats)]]);
    return { id: `card${ids++}`, name: "Tester", isValid: true, getDynamicProperty: (k) => store.get(k), setDynamicProperty: (k, v) => (v === undefined ? store.delete(k) : store.set(k, v)), sendMessage() { }, playSound() { } };
}
const BROCK = "leader_brock_019e", MISTY = "leader_misty_019f";
const all = { filter: "all", page: 0, undefeated: true };
// a row as the screen reads it: the first TC_RIGHT bytes without their padding, then the rest
const row = (text) => { const b = Buffer.from(textOf(text), "utf-8"); return [b.subarray(TC_RIGHT).toString("utf-8"), b.subarray(0, TC_RIGHT).toString("utf-8").replaceAll("`", "")]; };

{
    const p = player("radicalred", { [BROCK]: 3 }), l = R.cardList(p, all);
    check("the list holds the series' trainers, weakest first, numbered from 1", l.entries.length > 1000 && l.entries.every((e, i) => e.number === i + 1
        && (!i || RCT_TRAINERS[l.entries[i - 1].id].level <= RCT_TRAINERS[e.id].level)), String(l.entries.length));
    check("its button goes through all, then the types the series has", l.filters[0] === "all" && l.filters.includes("leader") && l.filters.every((f) => f === "all" || f in RCT_TYPES), l.filters.join());
    const leaders = R.cardList(p, { ...all, filter: "leader" });
    check("a type's list holds that type alone, each trainer keeping its number", leaders.entries.length > 5 && leaders.entries.every((e) => RCT_TRAINERS[e.id].type === "leader" && l.entries[e.number - 1].id === e.id));
    const known = R.cardList(p, { ...all, undefeated: false });
    check("with the box off only the beaten and the next trainers are left", known.entries.length === 1 + R.rctNext(p).length && known.entries.every((e) => e.wins > 0 || e.next), String(known.entries.length));
    check("the total is every win, or each trainer once with the box off", l.total === 3 && known.total === 1 && leaders.total === 3 && R.cardList(p, { ...all, filter: "rival" }).total === 0);
    check("a type the series lacks falls back to all", R.cardList(p, { ...all, filter: "nothing" }).filter === "all");
}
{
    const p = player("radicalred", { [BROCK]: 1 });
    const beaten = await R.cardInfo(p, BROCK, false), next = R.rctNext(p)[0], up = await R.cardInfo(p, next, true), locked = await R.cardInfo(p, MISTY, false);
    check("a beaten trainer has Overview, Spawning and Team; one up next no Team; a locked one Overview alone",
        beaten.map((x) => x[0]).join() === "overview,spawning,team" && up.map((x) => x[0]).join() === "overview,spawning" && locked.map((x) => x[0]).join() === "overview");
    check("the Overview gives the type and the cap it needs and gives", row(beaten[0][1][0]).join("|") === "§a  Type:|§aLeader" && /^§a15 -> \d+$/.test(row(beaten[0][1][1])[1]), beaten[0][1].slice(0, 2).map((x) => row(x).join("|")).join(" "));
    check("a locked trainer names who has to be beaten first", locked[0][1].length > 3 && row(locked[0][1][2])[0] === "§a  Required Trainers" && locked[0][1].slice(3).some((x) => row(x)[0].includes("Terry")), locked[0][1].slice(3).map((x) => row(x)[0]).join());
    check("the Team page has a row a Pokemon with its level", beaten[2][1].length === RCT_TRAINERS[BROCK].team.length && beaten[2][1].every((x) => /^§aLv\. \d+$/.test(row(x)[1])), beaten[2][1].map((x) => row(x).join("|")).join(" "));
    check("Brock is found in his gym only", beaten[1][1].some((x) => row(x)[0].includes("Found in its gym only")));
}
{
    check("a name too long for its row is cut", R.fitText("Rocket Admins Archer & Ariana", 90).endsWith("..") && R.fitText("Leader Brock", 90) === "Leader Brock");
    const b = R.cardButtons({ type: "Radical Red", typeOn: true, box: "box_tick", prev: false, next: true, name: "Tester", cap: 15, total: 3, rows: ["x", "y"] });
    const at = (name) => b[TC_BUTTONS.indexOf(name)];
    check("the buttons come in the order port.py draws them, then a slot for each of its rows", b.length === TC_BUTTONS.length + TC_ROWS && at("type")[0] === "Radical Red" && at("cap")[0] === "§f15"
        && at("prev")[1].endsWith("/prev_none") && at("next")[1].endsWith("/next") && b[TC_BUTTONS.length + 1][1].endsWith("/row") && b[TC_BUTTONS.length + 2][1].endsWith("/none"));
    const rp = "development_resource_packs/rctmod";
    check("every face they name is in the pack, with its hover", [...new Set([...b.map((x) => x[1]), ...["type_none", "box", "box_none", "next_none", "prev", "card"].map((n) => `textures/ui/cobblemon/trainer_card/${n}`)])]
        .every((t) => existsSync(new URL(`${rp}/${t}.png`, root)) && (/\/(card|row)$/.test(t) || existsSync(new URL(`${rp}/${t}_hover.png`, root)))));
    const ui = json(`${rp}/ui/cobblemon_addon_screens_card.json`), text = JSON.stringify(ui);
    check("the screen sits in the third add-on slot, gated on its title as a routed screen is, with a row for each", ui.namespace === "cobblemon_addon_screens_card" && text.includes("cbm:trainer_card")
        && !text.includes('"#title_text"') && ui.cobblemon_trainer_card_rows.controls.length === TC_ROWS);
    check("Cobblemon lists the slot and ships it empty, and Cobblemon EX with the card in it", json("development_resource_packs/cobblemon/ui/_ui_defs.json").ui_defs.includes("ui/cobblemon_addon_screens_card.json")
        && !!json("development_resource_packs/cobblemon/ui/cobblemon_addon_screens_card.json").header.controls === !!process.env.COBBLEMON_EX);
    const ids = [...text.matchAll(/"focus_identifier":"([^"]+)"/g)].map((m) => m[1]), to = [...text.matchAll(/"focus_change_\w+":"([^"]+)"/g)].map((m) => m[1]);
    check("every D-pad move names a button the screen has", ids.length === 5 + TC_ROWS && to.every((t) => ids.includes(t)), to.filter((t) => !ids.includes(t)).slice(0, 3).join());
}
{
    // the card worked: each answer is a button's name, a row's index, or nothing (closed)
    const p = player("radicalred", { [BROCK]: 1 });
    const run = async (...list) => {
        shown.length = 0;
        answers.push(...list.map((a) => ({ canceled: false, selection: typeof a === "string" ? TC_BUTTONS.indexOf(a) : TC_BUTTONS.length + a })), { canceled: true });
        await R.showTrainerCard(p);
        answers.length = 0;   // what a closed card left unanswered
        return [...shown];
    };
    const at = (f, name) => f.buttons[TC_BUTTONS.indexOf(name)], rows = (f) => f.buttons.slice(TC_BUTTONS.length).filter((x) => x.icon.endsWith("/row"));
    let f = await run("next", "prev", "prev", "close");
    check("the page buttons turn the list's pages and stop at the first", f.length === 4 && row(rows(f[0])[0].text)[0].startsWith("§a0001: ") && row(rows(f[1])[0].text)[0].startsWith("§a0061: ")
        && row(rows(f[3])[0].text)[0].startsWith("§a0001: ") && at(f[0], "prev").icon.endsWith("prev_none") && at(f[1], "prev").icon.endsWith("/prev"), f.map((x) => row(rows(x)[0].text)[0]).join());
    f = await run("box");
    const known = rows(f[1]).map((x) => row(x.text));
    check("the box leaves the beaten and the next, the next in gold with its type", at(f[1], "box").icon.endsWith("/box") && known.some(([l, r]) => l.endsWith("Leader Brock") && r === "§a1")
        && known.some(([l, r]) => /^§6\d{4}: Next: \w+/.test(l) && r === "§60"), known.map((x) => x.join("|")).join(" "));
    f = await run();
    check("the card remembers the box", at(f[0], "box").icon.endsWith("/box"));
    const brock = known.findIndex(([l]) => l.endsWith("Leader Brock"));
    f = await run(brock, "next", "next", "next", 0);
    check("a trainer tapped shows its pages, and its first row goes back to the list", f.length === 6 && [1, 2, 3, 4].map((i) => textOf(at(f[i], "type").text)).join() === "§7Overview,§7Spawning,§7Team,§7Team"
        && row(f[1].buttons[TC_BUTTONS.length].text)[1] === "§a§c[X]" && at(f[5], "type").text === "Radical Red", f.map((x) => textOf(at(x, "type").text)).join());
    f = await run(brock, "close");
    check("the close button closes the card from a trainer's page too", f.length === 2);
    f = await run("type");
    check("the type button goes to the next type", textOf(at(f[1], "type").text) !== "Radical Red" && Object.values(RCT_TYPES).some((t) => t.name === at(f[1], "type").text), String(at(f[1], "type").text));
    check("the route title fits its width", "cbm:trainer_card".length < ROUTE_TITLE_WIDTH);
}
