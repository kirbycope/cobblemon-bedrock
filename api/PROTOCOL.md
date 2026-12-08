# cobblemon-api protocol

Cobblemon for Bedrock (the core) and its add-ons are separate behavior packs. Bedrock runs each pack's scripts in a
context of its own: packs share no variables, and a dynamic property (on the world, an entity or an item) can be read
only by the pack that wrote it. The packs talk through script events, which every pack can send and receive.
`cobblemon-api.js` wraps this protocol; an add-on that uses the library never builds a message by hand.

The timings and limits below were measured on BDS 1.26.66 ([split_spike.md](../docs/split_spike.md)).

## Packs and ids

The core's id is `cobblemon`. Every add-on has an id of its own: lowercase letters, digits and underscores, starting
with a letter, at most 32 characters. The id is also the add-on's script event namespace, so it must be unique and
must not be `cobblemon`, `cobblemon_api`, `cobblemon_event` or `minecraft`. The add-ons ported from Java mods use the
mod's own id (`cobblemonrepel`, `rctmod`).

## Channels

Each pack subscribes to `system.afterEvents.scriptEventReceive` with a `namespaces` filter, so it hears only what is
addressed to it. Every pack receives every event of a namespace it subscribes to, its own sends included.

| Script event id | Sent by | Heard by | Carries |
| --- | --- | --- | --- |
| `cobblemon_api:hello` | an add-on | the core | the add-on announcing itself |
| `cobblemon_api:request` | an add-on | the core | a request to the core |
| `cobblemon_api:reply` | an add-on | the core | the reply to a request the core sent |
| `cobblemon_event:ready` | the core | every add-on | the core announcing itself |
| `cobblemon_event:event` | the core | every add-on | an event |
| `<id>:welcome` | the core | that add-on | the answer to its hello |
| `<id>:request` | the core or another add-on | that add-on | a request to the add-on |
| `<id>:reply` | the core or another add-on | that add-on | the reply to a request the add-on sent |

## Messages

The message of every script event is one JSON object. `v` is the protocol's major version, 1.

A request names an operation and carries its arguments. `id` is a counter of the sender's own; the reply carries it
back as `re`:

```json
{ "v": 1, "from": "cobblemonrepel", "id": 7, "op": "pokemon.get", "args": { "entity": "-4294967291" } }
```

A reply either succeeds:

```json
{ "v": 1, "from": "cobblemon", "re": 7, "ok": true, "value": { "species": "cobblemon:pikachu", "level": 12 } }
```

or fails with a code from the list under [Errors](#errors) and a message for people:

```json
{ "v": 1, "from": "cobblemon", "re": 7, "ok": false, "error": { "code": "not_found", "message": "no Pokemon with that id" } }
```

An event names what happened and carries its data, with the tick it happened in:

```json
{ "v": 1, "from": "cobblemon", "event": "pokemon.captured", "tick": 48213, "data": { "player": "-4294967295", "entity": "-4294967291" } }
```

Entities and players are given by their `id`, as a string; `world.getEntity(id)` finds them in any pack. A Pokemon in
its ball in a party slot has no entity and is given by its owner and its `pid`, the slot's id, which stays the same
while it is in that party, sent out, recalled or pastured. Pokemon in the PC are reached through their owner's boxes.

## Handshake

Script events cannot be sent before `worldLoad`. Every pack's top-level code runs before any pack's `worldLoad`, in
the order of the world's pack list, so both sides subscribe at the top level and send from `worldLoad`:

1. The core broadcasts `cobblemon_event:ready` with its versions and the add-ons it knows so far.
2. Each add-on sends `cobblemon_api:hello` with its id, name, version, the API versions it accepts (a semver range),
   the events it wants and the requests it answers.
3. The core answers each hello on `<id>:welcome`, accepting the add-on or saying why not (an API version it does not
   have, an id already taken).
4. An add-on that hears `ready` before its welcome sends its hello again, so the handshake completes in either order.

```json
{ "v": 1, "from": "cobblemonrepel", "name": "Repel for Cobblemon", "version": "2.0.0", "api": "^1.0.0",
  "events": ["pokemon.spawned"], "answers": [] }
```

A manifest dependency on the core's pack enforces nothing on BDS: a missing core is skipped without a message. So an
add-on with no welcome 100 ticks after `worldLoad` takes the core to be missing, logs it once and tells the players
on the server that it needs Cobblemon for Bedrock. Its requests fail with `no_core` from then on.

## Requests and replies

A request and its reply complete in the tick the request is sent, but never inside the sending call, so the library
returns a promise. A request with no reply after 20 ticks fails with `timeout`. Replies to requests nobody is waiting
for are dropped.

The core answers requests about Cobblemon: its Pokemon, parties, battles and data. An add-on answers the requests it
listed in its hello, from the core (a battle asking an AI for its move) or from another add-on (Unchained asking Tim
Core's matcher).

## Events

An event goes to every add-on at once, on `cobblemon_event:event`; the library hands an add-on only the events it
subscribed to. Events are notices: nothing waits for an add-on to act on one. What the core has to know before it goes
on (whether a spawn may happen, whether a ball may catch) is either a rule (below) or a request the core sends and
awaits.

## Rules and shared state

Some answers cannot wait for a reply, because the core needs them in the middle of its own code: a spawn about to
happen, a ball hitting a Pokemon, experience being added. For those, an add-on publishes data the core checks in place,
synchronously, in one of three ways:

- A rule registered with the core (a request): the spawn exclusion zones of Repel, the experience multipliers of a
  meal. The core keeps the rule and applies it until the add-on changes or removes it.
- A tag on the entity: tags are shared by every pack and change at once. The core reserves tags starting with
  `cobblemon:` for meanings the reference lists (`cobblemon:no_catch`, for one).
- A score: scoreboard objectives and scores are shared by every pack and change at once. The core reads the
  objectives the reference lists (`cobblemon_api.level_cap`, for one).

Entity properties are shared too, but an entity can have at most 32, only the pack that defines an entity can declare
them, and a write lands at the end of the tick. The core publishes some of its state as properties (size, form, battle
state) for add-ons to read; add-ons do not write them.

## Per-Pokemon data

An add-on cannot keep its own dynamic properties on a Pokemon the core stores: the core moves Pokemon between entities
and records (send-out, recall, the PC), and could not copy what it cannot read. An add-on keeps data on a Pokemon by
asking the core (`pokemon.data.set`), which stores it with the Pokemon, under the add-on's id, through the party, the
PC, the pasture and trades, as Java's `Pokemon.persistentData` does.

## One pack (Cobblemon EX)

Cobblemon EX carries the core and every add-on in one pack, so they share one script context. There the library finds
the core's host on `globalThis[Symbol.for("cobblemon-api")]` and calls it directly instead of sending script events.
Everything behaves as across packs (requests still return promises, events arrive in the same order), so an add-on's
code is the same in both. An add-on whose id the host already has (it is part of EX) and that is installed again as a
pack of its own switches itself off and says so in chat.

Bedrock refuses a custom command or enum whose namespace differs from the one its pack registered first ("Custom
Command Enum namespaces must match"), and in EX that is the core's. So an add-on registers its commands under
`api.commandNamespace`, which is `cobblemon` there and the add-on's id in its own pack: Repel's `/cobblemonrepel:repelrange`
is `/cobblemon:repelrange` in EX.

## Versioning

The API is versioned with semver, `1.0.0` for the first release. A new operation, event or field is a minor version;
a removed or changed one is a major version, which also changes `v`. A hello asks for a range (`^1.2.0`), and the core
refuses an add-on whose range it cannot meet. A field a reader does not know is ignored; a request for an operation the
receiver does not answer fails with `unknown_op`.

## Errors

| Code | Meaning |
| --- | --- |
| `unknown_op` | the receiver does not answer that operation |
| `bad_args` | the arguments are missing or of the wrong kind |
| `not_found` | the entity, player, Pokemon or battle named is not there |
| `denied` | the operation is not allowed now (a Pokemon in battle, a player who is not the owner) |
| `version` | the API versions do not meet |
| `timeout` | no reply within 20 ticks |
| `no_core` | Cobblemon for Bedrock is not installed |
| `internal` | the receiver failed; the message says how |

## Limits

- A script event's message can be millions of characters long through the script API (4,194,304 were measured), so
  the library sends each message whole. The `/scriptevent` command takes at most 2,048.
- Two thousand 1 KB events in one tick, heard by three packs, did not slow the tick. High-frequency traffic should
  still be batched; each event costs about 22 microseconds per listening pack.
- Each pack with scripts costs about 9.4 MB of server memory even when idle, and BDS stops a world whose packs' script
  memory passes `script-watchdog-memory-limit` (250 MB by default). Large tables (species, moves) exist once, in the
  core; an add-on asks the core for what it needs rather than shipping a copy.
