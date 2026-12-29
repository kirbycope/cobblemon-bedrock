"""Guided EX playthrough. Keep observations and screenshots separate from the test plan."""
import argparse
import json
import re
import zipfile
from pathlib import Path


PARTS = Path(__file__).parent / "split" / "parts.json"

# Group by what a player is doing. A single fight can cover several mechanics, but
# each has its own observable outcome. A supplied item alone proves nothing.
ROUTE = {
    "First outing": {
        "trainersbag": ("Sneak and use the Trainer's Bag with a Great Ball. Reopen the Poke Balls pocket.",
                        "The ball leaves the hotbar and the reopened pocket shows its stack."),
        "cobblehats": ("Equip an Applin Hat and switch to front view.", "The apple renders on the player's head."),
        "pokeclothing": ("Swap the hat for a Kanto Ash Cap.", "The cap replaces the hat and the hat returns to inventory."),
        "cobblefurnies": ("Use a placed red lamp twice.", "The same lamp switches on and off."),
        "cobblenav": ("Use the PokeNav and inspect Location.", "The screen names the current biome and its spawns."),
        "cobblemonrepel": ("Place a Repel. Use a second one in the air nearby, then break the first and retry.",
                            "Only the first check reports a nearby Repel."),
        "cobbleloots": ("Open a Loot Ball and try it again.", "The first use awards loot and the second cannot duplicate it."),
    },
    "Wild Pokemon": {
        "fightorflight": ("Provoke a wild Pokemon outside turn-based battle.", "It retaliates or runs away from the player."),
        "catchrate_display": ("Select Catch in a wild battle and inspect a Great Ball.", "A catch probability appears for that target."),
        "capture_xp": ("Compare party experience before and after catching it.", "A party member below the cap gains experience."),
        "playerxp": ("Catch a wild Pokemon in battle and compare the vanilla XP bar.", "The player's own XP increases."),
        "cobbled_counter": ("Read the species capture count after a first catch.", "The Counter records one catch for the right species."),
        "cobblemonresearchtasks": ("Open the Research Book after the first catch.", "The task total, species search and milestone rewards are visible."),
        "cobblemonsizevariation": ("Use a Huge Essence on your sent-out Pokemon.", "Its size changes for the same individual."),
        "unchained": ("Build a species streak and encounter another eligible wild spawn.", "Observe a successful boost and its streak cost or reservation."),
        "pokerus": ("Battle with an infected teammate beside a susceptible one.", "The new infection appears on the adjacent member."),
        "cobblemonalphas": ("Approach an Alpha and inspect it in battle.", "The Alpha marker identifies the opponent."),
        "missingmons": ("Send out a MissingMons species such as Klefki.", "Its model and matching species name appear together."),
    },
    "Supplies and training": {
        "cobbledollars": ("Buy one item at a Cobble Merchant.", "The item arrives and the balance falls by its price."),
        "cobblecuisine": ("Use a placed Mixer.", "The Mixer opens with ingredient slots and an output slot."),
        "simpletms": ("Use a SimpleTMs TM on a compatible teammate.", "The move appears in its moveset or relearn list."),
        "tmcraft": ("Use a TM Move Recorder in the air and select a party member and move.", "The recorder becomes a TM for that move."),
        "mega_showdown": ("Mega Evolve an eligible Pokemon in battle.", "The form changes and reverts after the fight."),
        "safepastures": ("Try to damage a pastured Pokemon, then recall it.", "Its HP stays unchanged after the hit."),
        "pastureloot": ("Keep the pasture loaded and collect a drop.", "A pastured species produces its own loot."),
        "pasture_breeding": ("Enable breeding for a compatible pair and check the nest.", "A new egg appears."),
    },
    "First badge": {
        "rctmod": ("Take a Trainer Card to the Association and join Radical Red.", "The card names the series and the offer shows its cap."),
        "radical_gyms": ("Enter Pewter Gym on its floor plate.", "Brock appears inside the gym."),
        "rct_badges": ("Beat Brock in the first gym battle.", "Victory awards one Boulder Badge."),
        "cobblemonpokemonbadges": ("Inspect the earned item in inventory.", "The badge has the Boulder Badge name and icon."),
        "cobblemontrainerbattle": ("Carry a Blue VS Seeker and locate the responding trainer.", "A Trainer Battle trainer appears independently of RCT."),
        "cobblemonraiddens": ("Use a raid crystal and enter the arena.", "The boss and its HP appear inside the arena."),
    },
    "Legendary hunt": {
        "mythsandlegends": ("Use a Red Orb in a desert and challenge the resulting Legendary.", "Groudon appears and the wild battle starts."),
        "legendarymonuments": ("Use a Magma Stone on the pedestal in Heatran Cave in the Nether.", "Heatran appears."),
        "legendary_encounters": ("Scout an eligible habitat for a natural ultra-rare encounter.", "Verify a wild spawn from this pool independently of relics and monuments."),
        "spawn_notification": ("Catch a qualifying rare Pokemon.", "The capture notification identifies the right species."),
        "tim_core": ("Compare a Legendary's classification in the capture alert with the species caught.",
                     "The Tim Core matcher identifies the catch as Legendary."),
    },
}


def plan(parts=PARTS):
    catalog = json.loads(parts.read_text(encoding="utf-8"))["parts"]
    expected = {key for key, part in catalog.items() if part.get("extracted")}
    rows = {}
    for stage, checks in ROUTE.items():
        for key, (action, expect) in checks.items():
            if key in rows or key not in expected:
                raise ValueError(f"Unexpected or duplicate EX check for {key}")
            rows[key] = dict(stage=stage, name=catalog[key]["name"], action=action, expect=expect,
                             status="untested", observed="", evidence=[])
    if expected - rows.keys():
        raise ValueError(f"Missing EX checks for {sorted(expected - rows.keys())}")
    return rows


def check_archive(path):
    """Catch a base build, stale release or newly bundled add-on before installing."""
    with zipfile.ZipFile(path) as archive:
        entries = [p for p in archive.namelist() if p.endswith("/scripts/ex.js")]
        if len(entries) != 1:
            raise ValueError("Expected one EX script entry point")
        src = archive.read(entries[0]).decode("utf-8-sig")
        imports = re.findall(r"""^\s*import\s+["']\./addons/([^/]+)/main\.js["']""", src, re.M)
        bundled = set(imports)
        if len(bundled) != len(imports):
            raise ValueError("Duplicate EX add-on import")
        wanted = set(plan())
        if bundled != wanted:
            raise ValueError(f"EX route and archive differ: {sorted(bundled ^ wanted)}")
        prefix = entries[0][:-len("ex.js")]
        for key in bundled:
            if prefix + f"addons/{key}/main.js" not in archive.NameToInfo:
                raise ValueError(f"EX entry missing for {key}")


def report(folder, observations):
    """Rebuild from the current catalog, retaining only recorded observations."""
    rows = plan()
    for key, record in observations.items():
        if key not in rows:
            raise ValueError(f"Unknown EX check {key}")
        status = record["status"]
        seen = record["observed"].strip()
        files = record.get("evidence", [])
        if status not in ("pass", "fail", "blocked") or not seen:
            raise ValueError(f"Give a status and observation for {key}")
        if status != "blocked" and not files:
            raise ValueError(f"Missing evidence for {key}")
        for name in files:
            path = folder / name
            if (Path(name).is_absolute() or not path.resolve().is_relative_to(folder.resolve())
                    or not path.is_file() or not path.stat().st_size):
                raise ValueError(f"Missing or invalid evidence for {key}: {name}")
        rows[key].update(status=status, observed=seen, evidence=files)
    return rows


def recorded(folder):
    path = folder / "ex-results.json"
    if not path.exists():
        return {}
    rows = json.loads(path.read_text(encoding="utf-8"))
    return {k: v for k, v in rows.items() if v["status"] != "untested"}


def write(folder, observations):
    rows = report(folder, observations)
    counts = {s: sum(r["status"] == s for r in rows.values()) for s in ("pass", "fail", "blocked", "untested")}
    lines = ["# Cobblemon EX playthrough", "", " · ".join(f"{n} {s}" for s, n in counts.items()), ""]
    previous = None
    for key, row in rows.items():
        if previous != row["stage"]:
            previous = row["stage"]
            lines.extend([f"## {previous}", ""])
        lines.extend([f"### {row['name']} ({row['status']})", "", f"`{key}`", "", row["action"], row["expect"], ""])
        if row["observed"]:
            links = " ".join(f"[{i}]({name})" for i, name in enumerate(row["evidence"], 1))
            lines.extend([f"{row['observed']} {links}".rstrip(), ""])
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "ex-report.md").write_text("\n".join(lines), encoding="utf-8")
    # A guided run can be reading the results while the tester logs a check.
    temp = folder / "ex-results.json.tmp"
    temp.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    temp.replace(folder / "ex-results.json")
    return counts


def record(folder, key, status, observed, evidence):
    results = recorded(folder)
    results[key] = dict(status=status, observed=observed, evidence=evidence)
    return write(folder, results)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="FTUE capture folder")
    parser.add_argument("--record", metavar="ADDON", help="record one result after inspecting the outcome")
    parser.add_argument("--status", choices=["pass", "fail", "blocked"])
    parser.add_argument("--observed", default="")
    parser.add_argument("--evidence", nargs="+", default=[], help="screenshot or log names in the capture folder")
    args = parser.parse_args()
    if not args.record and (args.status or args.observed or args.evidence):
        parser.error("supply --record ADDON with the observation")
    try:
        if args.record:
            print(record(args.folder, args.record, args.status, args.observed, args.evidence))
        else:
            print(write(args.folder, recorded(args.folder)))
    except ValueError as e:
        parser.error(str(e))
    results = recorded(args.folder)
    for key, row in plan().items():
        if key not in results:
            print(f"{key}  {row['action']} {row['expect']}")
            if args.record:
                break


if __name__ == "__main__":
    main()
