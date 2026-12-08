"""Cobblemon alone (2.0's "Vanilla"), first session, for the ftue skill:

    python tools/split/build_vanilla.py packs --from C:\\GitHub\\cobblemon-trace
    python tools/build_addon.py --from build/vanilla --output build/cobblemon-vanilla.mcaddon
    python ../.claude/skills/ftue/ftue.py tools/ftue_vanilla.py

The single pack's playbook (tools/ftue_playbook.py) up to the first battle: download, a clean install, a new world,
the starter, then the same on the local server with the Party item and a wild battle. Its later steps follow the
Trainer Card to the gyms, which are Radical Cobblemon Trainers' and Radical Gyms', not Cobblemon's, and the TM message
check is SimpleTMs'. Until 2.0 is released the add-on is the local build in FTUE_ADDON, by default the one above.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("FTUE_ADDON", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build", "cobblemon-vanilla.mcaddon"))

import ftue_playbook as single  # noqa: E402

STEPS = [single.download, single.install, single.create_world, single.starter_screen, single.pick_starter,
         single.server_world, single.join_server, single.server_starter, single.send_out, single.first_battle]
cleanup = single.cleanup
