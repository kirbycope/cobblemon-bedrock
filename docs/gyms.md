# The gyms and their trainers in the port

## Radical Gyms & Structures

The gyms come from [Radical Gyms & Structures](https://modrinth.com/datapack/radical-gyms-cobblemon) (RGS) by JayOnline,
version 0.7 of 6 September 2026, under the MIT licence its Modrinth page declares (the jar carries no licence file, so its
text is `src/licenses/RADICAL_GYMS_LICENSE.txt`). `port.py` downloads the jar from Modrinth, checks its SHA-1 and
extracts its `data/` into the git-ignored `java_radical_gyms/` (`get_rgs()`): `rgs/structure/*.nbt` (the nine
buildings), `rgs/worldgen/` and `rgs/tags/` (where and how often they generate), and `rctmod/mobs/trainers/single/` (its
changes to RCT's gym leaders: no natural spawning, and the biomes they belong to). `create_gyms()` converts the
buildings and places them. They are furnished with CobbleFurnies blocks, converted from a git-ignored clone of
CobbleFurnies at `java_cobblefurnies/`.

## Radical Cobblemon Trainers

The `rctmod` add-on is converted from [Radical Cobblemon Trainers](https://gitlab.com/srcmc/rct/mod) (RCT) by HDainester,
version 0.19.2-beta (`1.21.1` branch, commit `80260c6`), under the Mod Community License (MCOML). `port.py` clones RCT
into the git-ignored `java_rct/` (`get_rct()`) and reads everything from there; nothing of RCT is committed here. The
licence ships in the behavior pack as `RCT_LICENSE.txt`.

The Radical Gyms & Structures buildings summon 14 of RCT's trainers, listed in `RCT_GYM_TRAINERS` in `port.py`: the eight
gym leaders (Brock, Misty, Lt. Surge, Erika, Koga, Sabrina, Blaine and Clair), the Elite Four (Lorelei, Bruno, Agatha and
Lance) and Champion Terry. Agatha is there twice because the League summons `elite_four_agatha_0053` and its rematch
button `elite_four_agatha_0054`, two teams RCT counts as one member.

### Changes made in the port (MCOML 2.2)

- The teams are read as RCT defines them (`data/rctmod/trainers/`), and the trainers wear RCT's skins
  (`assets/rctmod/textures/trainers/single/`) on the player model.
- RCT's progression is cut down to the ported trainers, so a trainer's required defeats that name a trainer not ported
  (a rival, Giovanni) are replaced by the ported trainers those require in turn.
- RCT's battle AI, level cap and rewards are re-implemented in the add-on's script rather than carried over.
- The Trainer Association (`TrainerAssociation.java`) is re-implemented in the script, offering the series whose trainers
  are ported, and is drawn with RCT's villager texture (`trainer_association.png`).
- Battle loot comes from RCT's loot tables (`data/rctmod/loot_table/`), converted to Bedrock's format.
