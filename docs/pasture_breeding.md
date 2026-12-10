# Pasture Breeding

Pokemon left together in a pasture lay eggs, and an egg carried in a player's inventory hatches into a level 1
Pokemon. It is an add-on of its own (`development_*_packs/pasture_breeding`, `cobblemon-pasture-breeding.mcaddon`) and
is in Cobblemon EX.

It is a clean-room implementation. Nothing in it comes from Cobbreeding's code, assets or the earlier port of it,
which this repository dropped on 9 December 2026: Cobbreeding is published under "MIT no AI no reupload". The rules
below were written from public documentation of how Cobbreeding plays, and from the main-series games' breeding
rules where that documentation says nothing. Each rule names its source.

## Sources

| Key | Source |
| --- | --- |
| G | Cobbreeding's player guide by Ludichat, the Google Doc its Modrinth page links ("Updated for 2.0.3 to 2.1.1", with an older 1.9.1 section and its settings tables) |
| M | Cobbreeding's Modrinth page, https://modrinth.com/mod/cobbreeding (feature list and settings) |
| P | Pocketcraft's breeding guide, https://pocketcraft.net/tutorials/breeding (Cobbreeding 2.4.1) |
| C | cobblemon.gg's breeding guide, https://cobblemon.gg/guides/breeding |
| S | The main-series games, as Bulbapedia's Breeding page and PokemonDB's breeding mechanics page describe them (G points to both) |

Where G and M give different numbers, the newer text wins, and the user's choice of 9 December 2026 was to follow
Cobbreeding's documented feel over the games where the two differ.

## Turning it on

- A pasture's free button slot is a breeding switch, off until a player turns it on (G, P). It is per pasture, and
  any player who can open the pasture can flip it.
- Pokemon of different owners in one pasture can breed together (M).

## Who can breed

- A male and a female that share an egg group (G, P).
- Ditto with any Pokemon outside the Undiscovered group, genderless ones included; genderless Pokemon breed only
  with Ditto (G, P).
- The Undiscovered group never breeds, not even with Ditto (G, P). Two Dittos do not breed (G and M: the Ditto and
  Ditto settings are all off by default).
- With more than two Pokemon in a pasture, a compatible pair is picked at random at each check.

## Eggs in the pasture

- A breeding pasture checks every 12,000 ticks (10 minutes), and a check lays an egg half the time (G: eggCheckTicks
  12000 and eggCheckChance 0.5; P and C: 50 percent every 10 minutes).
- It holds 5 eggs at most (M: pastureInventorySize 5); a full pasture lays no more.
- It only runs while its chunk is loaded. Coming back after time away, it catches up on the checks missed, up to the
  5-egg cap (G, P).
- The eggs sit in the nest in the pasture's bottom half (G, M, P). Using the bottom half takes one egg; with no eggs,
  it opens the pasture as before.
- A hopper under the pasture takes the eggs out (G, M: allowHoppersToPullFromPastureBlock, on by default).
- Breaking the pasture drops the eggs in it.

## The egg

- An egg is an item, one to a stack, coloured by the primary type of the Pokemon inside (G, M: customColors). What
  is inside is not shown until it hatches (M: eggEncryptionEnabled).
- It hatches after its species' egg cycles times 600 ticks spent in a player's inventory, so a 20-cycle egg takes 10
  minutes (G: Egg Cycle times 600 times eggHatchMultiplier, 1.0 by default; M: about 10 minutes for 20 cycles). The
  timer stands still anywhere else: a chest, the ground, a player who is offline (G, M, P).
- A party Pokemon with Flame Body, Magma Armor or Steam Engine halves the time (M: abilities that halve hatch time;
  P names the three).
- The new Pokemon goes to the party, or to the PC when the party is full, at level 1, with the hatching player as its
  original trainer (S).
- The egg's species and everything it inherits are fixed when it is laid, not when it hatches (G).

## What the baby gets

- Species: the lowest stage of the mother's evolution line, the mother being the female, or the parent that is not
  Ditto (S; C: the female sets the species). Main-series cases kept: a Nidoran female or Nidorina mother gives either
  Nidoran, half and half, and so does a Volbeat or Illumise mother, giving Volbeat or Illumise (S). Manaphy breeds
  into Phione (S).
- Form: the mother's, regional forms included (G, M: regional forms come from the parents, not the biome), except a
  Rotom, which hatches in its normal form (G).
- Gender: rolled from the baby species' gender ratio (S).
- Nature: random, unless a parent holds an Everstone, which passes that parent's nature; both holding one, either
  parent's at random (G, P).
- IVs: three stats, picked at random, each come from one parent or the other at random; a Destiny Knot on either
  parent makes it five (C, G's correction of PokemonDB). A Power item (Weight HP, Bracer Attack, Belt Defense, Lens
  Special Attack, Band Special Defense, Anklet Speed) makes its stat one of those passed down, from its holder (C).
  The rest are random, 0 to 31.
- Ability: the baby keeps the mother's ability slot 80 percent of the time, 60 percent when it is her Hidden Ability;
  otherwise it gets one of the species' other abilities, the Hidden Ability among them, at equal odds (G, 2.x text).
  With Ditto, the other parent counts as the mother (S).
- Egg moves: every egg move of the baby's species that either parent knows, in its moveset or benched, is passed
  down (M, G). The baby's moves are its level 1 moves with the egg moves after them, the last four kept (S).
- Poke Ball: the mother's; with Ditto, the other parent's. A Master Ball or Cherish Ball gives a Poke Ball (S; C:
  the female passes the ball).
- Shiny: Cobblemon's 1 in 8,192, four times that when the parents have different original trainers (G and M: the
  Masuda method, x4, on by default). The Crystal method (a shiny parent) defaults to no bonus (G) and is left out.

## Mirror Herb

At every check, failed ones too, a pastured Pokemon holding a Mirror Herb learns the egg moves of its species that a
Pokemon sharing its pasture knows, as benched moves, whatever their egg groups (G, M, P).

## Command

`/pasture_breeding:givepokemonegg <player> <properties>` (`/cobblemon:givepokemonegg` in Cobblemon EX, whose add-ons
share Cobblemon's command namespace) gives an egg of the Pokemon those properties describe, as `/givepokemon` takes
them (M and G: `/givepokemonegg`). It is for operators.

## Left out

- Settings: Bedrock has no settings file for an add-on, so the defaults above are fixed.
- A limit on breeding pastures per player (M: unlimited by default).
- Incense babies: the documentation does not mention them, so a Marill gives an Azurill like any other line.
