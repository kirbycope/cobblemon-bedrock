// RCT Badges, an add-on in its own packs (development_*_packs/rct_badges): hd42's datapack read into rct_badges_data.js
// (each Kanto, Sinnoh and Borrius leader's badge and the defeat count it is given at), and main.js giving it on a won RCT
// battle, asking the RCT add-on for the player's defeat counts ("defeats") through the cobblemon-api
import { check, mod, addonMod, startAddon, flush } from "../harness.mjs";
import { world } from "@minecraft/server";
import { readFileSync, existsSync } from "node:fs";

const EX = !!process.env.COBBLEMON_EX;   // run.mjs --ex: the scripts are build/ex's, the add-ons' under scripts/addons
const own = (id, name) => (EX ? mod(`addons/${id}/${name}`) : addonMod(id, name));
for (const id of ["rctmod", "rct_badges"]) await startAddon(id);
const RB = await own("rct_badges", "main.js");
const { RCT_BADGES } = await own("rct_badges", "rct_badges_data.js");
const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf-8");
const json = (path) => JSON.parse(read(path));
const has = (path) => existsSync(new URL(path, root));

// --- the datapack's data -----------------------------------------------------------------------------------------------
{
    const kanto = { leader_brock_019e: "boulder_badge", leader_misty_019f: "cascade_badge", leader_lt_surge_01a0: "thunder_badge", leader_erika_01a1: "rainbow_badge",
        leader_koga_01a2: "soul_badge", leader_sabrina_01a4: "marsh_badge", leader_blaine_01a3: "volcano_badge", leader_clair_004a: "rising_badge" };
    check("rct_badges: 24 leaders, each on the first win (defeat_count == 1)", Object.keys(RCT_BADGES).length === 24
        && Object.values(RCT_BADGES).every((b) => b.comparator === "==" && b.count === 1), String(Object.keys(RCT_BADGES).length));
    check("rct_badges: Kanto's eight leaders give their own badges, under the badges' own names", Object.entries(kanto).every(([t, b]) => RCT_BADGES[t]?.item === `cobblemonpokemonbadges:${b}` && RCT_BADGES[t].name === null));
    check("rct_badges: Sinnoh's leaders too (Roark's Coal Badge, Volkner's Beacon Badge)", RCT_BADGES.gym_leader_roark_0395?.item === "cobblemonpokemonbadges:coal_badge"
        && RCT_BADGES.gym_leader_volkner_03db?.item === "cobblemonpokemonbadges:beacon_badge");
    check("rct_badges: a Borrius badge is a badge item under the datapack's name (Mirskle's Leaf Badge, Alice's Wings Badge)",
        RCT_BADGES.leader_mirskle_05aa?.item === "cobblemonpokemonbadges:plant_badge" && RCT_BADGES.leader_mirskle_05aa.name === "Leaf Badge"
        && RCT_BADGES.leader_alice_05ac?.item === "cobblemonpokemonbadges:feather_badge" && RCT_BADGES.leader_alice_05ac.name === "Wings Badge");
    const items = EX ? "development_behavior_packs/cobblemon/items" : "development_behavior_packs/cobblemonpokemonbadges/items";
    const missing = Object.values(RCT_BADGES).map((b) => b.item.split(":")[1]).filter((b) => !has(`${items}/${b}.json`));
    check("rct_badges: every badge it gives is an item of the Cobblemon Pokemon Badges add-on", !missing.length, missing.join(", "));
    check("rct_badges: the name a badge goes by", RB.badgeName(RCT_BADGES.leader_brock_019e) === "Boulder Badge" && RB.badgeName(RCT_BADGES.leader_mirskle_05aa) === "Leaf Badge");
    check("rct_badges: the defeat count's comparators", RB.earns({ comparator: "==", count: 1 }, 1) && !RB.earns({ comparator: "==", count: 1 }, 2)
        && !RB.earns({ comparator: "==", count: 1 }, undefined) && RB.earns({ comparator: ">=", count: 2 }, 3) && !RB.earns(undefined, 1));
}

// --- a won battle, through the cobblemon-api --------------------------------------------------------------------------
{
    const getPlayers = world.getPlayers, players = [];
    world.getPlayers = () => players;
    const fakePlayer = (id, defeats) => {
        const props = new Map([["cobblemon:rct_defeats", JSON.stringify(defeats)]]), got = [], dropped = [], said = [];
        return { id, name: `Tester${id}`, isValid: true, got, dropped, said, location: { x: 0, y: 64, z: 0 },
            getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => (v === undefined ? props.delete(k) : props.set(k, v)),
            getComponent: (c) => (/inventory/i.test(c) ? { container: { addItem: (s) => { got.push(s); return undefined; } } } : undefined),
            dimension: { spawnItem: (s) => dropped.push(s) }, sendMessage: (m) => said.push(m) };
    };
    // the add-on waits a tick before asking (system.run), which the stand-in queues for flush to run
    const won = async (player, trainer, actor = "rctmod") => {
        const done = RB.battleEnded({ battle: "b1", kind: "npc", players: [player.id], winners: [player.id], trainer: { actor, data: { id: trainer } } });
        flush();
        await done;
    };
    const first = fakePlayer("p1", { leader_brock_019e: 1 });
    players.push(first);
    await won(first, "leader_brock_019e");
    check("rct_badges: Brock beaten once gives the Boulder Badge, kept on death, and says so", first.got.length === 1 && first.got[0].typeId === "cobblemonpokemonbadges:boulder_badge"
        && first.got[0].keepOnDeath === true && first.got[0].nameTag === undefined && /received the Boulder Badge/.test(first.said[0] ?? ""), JSON.stringify(first.said));
    // the badge mod's items hold their names as plain text, so no pack has a line for an item.<badge>.name key
    const sent = JSON.stringify(first.said[0] ?? null);
    check("rct_badges: the message sent to the client holds the badge's name, not an item key", sent.includes('"Boulder Badge"') && !sent.includes("item.cobblemonpokemonbadges"), sent);
    const again = fakePlayer("p2", { leader_brock_019e: 2 });
    players.push(again);
    await won(again, "leader_brock_019e");
    check("rct_badges: a second win gives none", again.got.length === 0);
    const borrius = fakePlayer("p3", { leader_alice_05ac: 1 });
    players.push(borrius);
    await won(borrius, "leader_alice_05ac");
    check("rct_badges: Alice's first defeat gives the Feather Badge named Wings Badge", borrius.got[0]?.typeId === "cobblemonpokemonbadges:feather_badge" && borrius.got[0].nameTag === "Wings Badge");
    const other = fakePlayer("p4", { leader_misty_019f: 1 });
    players.push(other);
    await won(other, "leader_misty_019f", "trainerbattle");
    await won(other, "youngster_joey_0001");
    check("rct_badges: none for a battle another add-on ran, or a trainer with no badge", other.got.length === 0);
    world.getPlayers = getPlayers;
}

// --- the packs -------------------------------------------------------------------------------------------------------
{
    const main = read(EX ? "development_behavior_packs/cobblemon/scripts/addons/rct_badges/main.js" : "development_behavior_packs/rct_badges/scripts/main.js");
    check("rct_badges: it hears of RCT's wins from battle.ended and asks RCT for the defeats", /api\.on\("battle\.ended"/.test(main) && /request\("defeats"/.test(main));
    check("rct_badges: the RCT add-on answers defeats", /api\.answer\("defeats"/.test(read(EX ? "development_behavior_packs/cobblemon/scripts/addons/rctmod/main.js" : "development_behavior_packs/rctmod/scripts/main.js")));
    check("rct_badges: the core's scripts hold none of it", !/rct_badges|GYM_BADGES|giveGymReward/.test(read("src/scripts/main.js")));
    if (!EX) {
        const parts = json("tools/split/parts.json").parts.rct_badges, bp = json("development_behavior_packs/rct_badges/manifest.json");
        check("rct_badges: its own packs, on parts.json's UUIDs, with a script module", parts.extracted && bp.header.uuid === parts.uuids.behavior_header
            && json("development_resource_packs/rct_badges/manifest.json").header.uuid === parts.uuids.resource_header && bp.modules.some((m) => m.type === "script"));
        const notice = read("development_behavior_packs/rct_badges/RCT_BADGES_LICENSE.txt");
        check("rct_badges: the licence notice names hd42 and carries the LGPL and the GPL", /hd42/.test(notice) && /GNU LESSER GENERAL PUBLIC LICENSE/.test(notice) && /GNU GENERAL PUBLIC LICENSE/.test(notice));
    }
}
