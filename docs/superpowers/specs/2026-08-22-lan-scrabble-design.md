# LAN Scrabble — Design

**Date:** 2026-08-22
**Status:** Approved

## Purpose

A multiplayer Scrabble game playable over a home or office LAN. One person runs the
Node server; everyone else opens the server's address in a browser, types a game code,
and plays. No internet connection is required at play time.

Success means: four people on four devices — including phones — can play a complete
game of Scrabble under official rules, with tiles dragged from rack to board, moves
validated against a real Scrabble dictionary, and scores computed correctly.

## Constraints

- Frontend is HTML, CSS (Tailwind) and TypeScript compiled to browser ES modules.
- Backend is Node.js and TypeScript.
- Exactly one runtime dependency: `ws`. Everything else is a dev dependency.
- Must work with no internet access on the LAN at play time.
- Must run on Windows, macOS and Linux.

## Decisions

| Decision | Choice | Reason |
|---|---|---|
| Rules | Full official rules, no challenge system | Every move is auto-validated, so an invalid word can never reach the board |
| Dictionary | SOWPODS / Collins, 267,751 words | Purpose-built for Scrabble; includes `QI`, `ZA`, `EUOUAE`; excludes proper nouns |
| Transport | Raw WebSocket (`ws`) | Instant turn updates; on a LAN the Socket.IO fallback machinery earns nothing |
| Authority | Server-authoritative | Only place scoring is implemented; a client cannot forge a rack or a score |
| TS execution | Native Node type stripping server-side, `tsc` emit client-side | No build step to run the server; browsers still get real JS |
| Drag and drop | Pointer Events | HTML5 drag-and-drop does not fire on touchscreens, and phones are a target |
| Persistence | JSON snapshot per game, written after each move | Survives a server restart with no database |
| Players | 2–4 per game | Matches the physical game and the 100-tile bag |

### Rejected

- **Socket.IO** — 40 transitive dependencies to solve a problem (flaky transports) that
  does not exist on a LAN.
- **REST polling** — turn latency and idle load, for no gain over a WebSocket.
- **Tailwind Play CDN** — requires internet on every player's device, defeating LAN play.
  Tailwind runs as a dev-time CLI producing a committed `public/styles.css`.
- **Trie / DAWG dictionary** — the only question ever asked is "is this exact word
  valid?" A `Set` answers that in O(1). A DAWG would only pay off for anagram search,
  which is an AI-opponent feature we are not building.
- **Challenge system** — auto-validation covers the same ground with far less state.
- **Per-turn timer** — explicitly declined; casual play.
- **Chat** — explicitly declined; players are on the same LAN and usually the same room.

## Architecture

```
┌────────────┐   WebSocket    ┌──────────────────────────────┐
│  Browser   │  intents  ───► │  src/net/socket.ts           │
│  (player)  │  ◄─── state    │    routes messages           │
└────────────┘                │            ▼                 │
                              │  src/game/rooms.ts           │
                              │    registry + persistence    │
                              │            ▼                 │
                              │  src/game/game.ts            │
                              │    turn/rack/bag state       │
                              │            ▼                 │
                              │  placement · words · scoring │
                              │    pure, I/O-free            │
                              └──────────────────────────────┘
```

The rules engine (`src/game/*`, excluding `rooms.ts`) performs no I/O and knows nothing
about sockets, players' identities or persistence. This is what makes Scrabble's fiddly
scoring rules testable without a running server.

### Layout

```
package.json
tsconfig.json              base: strict, ES2022
tsconfig.client.json       emits public/js from client/ + src/shared/
scripts/fetch-dictionary.ts
data/
  dictionary.json          generated once, committed for offline play
  games/<CODE>.json        runtime snapshots
src/
  server.ts                http + static + ws wiring, port/host binding
  net/
    static.ts              static file serving with correct MIME types
    socket.ts              connection lifecycle, message routing, per-player views
  game/
    tiles.ts               distribution, letter values, bag shuffle and draw
    board.ts               15x15 premium-square layout
    placement.ts           geometry validation
    words.ts               main + cross-word extraction
    scoring.ts             premiums, bingo bonus
    dictionary.ts          JSON -> Set, isValid()
    game.ts                Game aggregate: turns, racks, moves, end conditions
    rooms.ts               code generation, registry, snapshots
  shared/
    types.ts               message and state types shared with the client
    constants.ts           board size, rack size, distribution — shared with the client
client/
  lobby.ts                 create / join screen
  game.ts                  game screen controller
  net.ts                   WebSocket client with reconnect
  render.ts                board, rack, side panel rendering
  drag.ts                  Pointer Events drag and drop
  state.ts                 client-side view state (pending placement, selection)
public/
  index.html               lobby
  game.html                board
  styles.css               Tailwind output, committed
  js/                      tsc output from client/ + src/shared/
tests/                     node:test, .ts files run natively
```

## Components

### `tiles.ts`

The standard English 100-tile distribution and letter values. Exposes `createBag()`
(shuffled), `draw(bag, n)` and `letterValue(letter)`. Blanks are the letter `?` with
value 0.

Distribution: A×9 B×2 C×2 D×4 E×12 F×2 G×3 H×2 I×9 J×1 K×1 L×4 M×2 N×6 O×8 P×2 Q×1
R×6 S×4 T×6 U×4 V×2 W×2 X×1 Y×2 Z×1 blank×2.

Values: A1 B3 C3 D2 E1 F4 G2 H4 I1 J8 K5 L1 M3 N1 O1 P3 Q10 R1 S1 T1 U1 V4 W4 X8 Y4
Z10 blank 0.

### `board.ts`

The 15x15 premium-square map: triple word, double word, triple letter, double letter,
plain. The centre square (7,7) is a double word and is where the first move must be
anchored. The layout is symmetric under both diagonals, which the tests assert.

### `placement.ts`

Given a board and a proposed set of `{row, col, letter, isBlank}` placements, validates
geometry only:

1. At least one tile placed.
2. No placement lands on an occupied square.
3. All placements share a row or share a column.
4. The placed tiles plus any existing tiles between them form one contiguous run.
5. First move of the game covers the centre square; every later move is orthogonally
   adjacent to at least one existing tile.

Returns the axis of play (horizontal or vertical) or a rejection reason. A single tile
is treated as horizontal, then cross-word extraction picks up the vertical word.

### `words.ts`

Given the board plus a validated placement, returns every word formed: the main word
along the axis of play, and one cross-word for each placed tile that has a neighbour on
the perpendicular axis. Single letters are not words and are excluded.

### `scoring.ts`

Scores a list of formed words. For each word: sum letter values, applying a letter
premium only where that square is newly covered this turn; then multiply by every word
premium on a newly covered square. Premiums are consumed — a square scores its premium
only on the turn a tile lands on it. Blanks contribute 0 regardless of the letter they
represent, but still receive word premiums. Using all seven rack tiles in one move adds
50 after all word scores are totalled.

### `dictionary.ts`

Reads `data/dictionary.json` at boot into a `Set<string>`, exposing
`isValid(word: string): boolean` on the uppercased word. Roughly 25 MB of heap for
267,751 entries, which is acceptable for a game server. Throws a clear, actionable error
at startup if the file is missing, naming the `npm run fetch-dictionary` command.

### `game.ts`

The `Game` aggregate. Holds board, bag, players (id, name, rack, score, connected),
turn index, move log, consecutive scoreless turn count and status
(`lobby` | `playing` | `finished`).

`applyMove` is the single entry point for a play. It runs, in order: turn check →
placement geometry → tiles-came-from-rack check → word extraction → dictionary check on
every word → scoring. Any failure rejects the entire move and mutates nothing. On
success it removes the tiles from the rack, refills from the bag, appends to the move
log, resets or increments the scoreless counter, and advances the turn.

Also handles `pass` and `exchange` (requires at least 7 tiles in the bag, per official
rules).

**End conditions.** Either the bag is empty and a player empties their rack — that
player gains the sum of all opponents' remaining tile values and each opponent loses
theirs — or six consecutive scoreless turns occur, in which case every player simply
loses their leftover tile values. Highest score wins; ties are shared.

### `rooms.ts`

Generates a 4-character code from an unambiguous alphabet (no `O`/`0`, `I`/`1`), retrying
on collision. Holds the in-memory registry. After every completed move it writes
`data/games/<CODE>.json`, and on boot it reloads any unfinished games so a server restart
does not kill a game in progress. Finished games older than 24 hours are pruned at boot.

### `net/socket.ts`

Routes messages and — critically — builds a **per-player view** of the game before
sending. Each player receives their own rack in full and every opponent's rack as a
count only. Scores, the board, the move log and the bag count are public. A player
opening devtools learns nothing they could not see across a table.

## Protocol

Clients send intents, never results.

**Client → server**

| Message | Payload | Notes |
|---|---|---|
| `create` | `{ name }` | Returns a code; sender becomes host |
| `join` | `{ code, name }` | Rejected if the game is full or already started |
| `rejoin` | `{ code, playerId }` | Restores a seat after a refresh |
| `start` | `{}` | Host only; requires ≥2 players |
| `place` | `{ tiles: [{row, col, letter, isBlank}] }` | The whole move, atomically |
| `pass` | `{}` | |
| `exchange` | `{ letters: string[] }` | Requires ≥7 tiles in the bag |

**Server → client**

| Message | Payload |
|---|---|
| `joined` | `{ code, playerId, view }` — `playerId` is persisted to `localStorage` |
| `state` | `{ view }` — broadcast to every player after any change |
| `error` | `{ message }` — human-readable rejection reason |
| `gameOver` | `{ view, results }` — final scores including leftover-tile adjustments |

## Client

### Drag and drop

Pointer Events, giving one code path for mouse, touch and stylus. Pressing a rack tile
captures the pointer; the tile follows the finger with a lift-and-shadow transform; the
square under the pointer highlights; release drops it there, or returns it to the rack if
the target is occupied or off-board.

Because precise dragging is unpleasant on a phone, a **tap-to-select then tap-to-place**
path does the same job. Both routes feed the same pending-placement state.

Placed-but-not-yet-submitted tiles remain draggable back to the rack, and **Recall**
returns all of them at once. Nothing reaches the server until **Play**.

### Blank tiles

Dropping a blank on a square opens a small letter picker. The chosen letter is displayed
in a distinguishing style (lighter, with a subtle mark) so everyone can see it is a blank
scoring zero.

### Reconnect

`playerId` and the game code live in `localStorage`. On load, the client attempts
`rejoin` before showing the lobby, so a refresh or a brief Wi-Fi drop returns the player
to their seat with their rack intact. The socket retries with backoff if the connection
drops.

### Screen

Board centred; rack fixed below it with Play, Pass, Exchange, Shuffle and Recall; right
panel holding the scoreboard, whose-turn indicator, tiles-remaining count and move log.
Below 1024px the panel collapses beneath the board into a single column.

### Look

Warm wood-and-felt board with the traditional premium-square colours, tiles that lift and
cast a shadow under the pointer, a clean sans for UI chrome and a heavier face for tile
letters. The `frontend-design` skill informs implementation so the result does not read
as a default template.

## Error handling

Every server rejection carries a human-readable reason ("PLOOF is not a word",
"Your first word must cover the centre star", "Not your turn"). The client surfaces it as
a toast and returns the pending tiles to the rack — the board never enters a half-applied
state, because `applyMove` validates fully before mutating anything.

Malformed messages, unknown codes and moves from a non-current player are rejected
without disturbing the game. A disconnect marks a player offline but keeps their seat and
rack; the game pauses on their turn until they return.

Dictionary fetch failures name the URL and the retry command. A busy port fails with the
port number and a suggestion to set `PORT`.

## Testing

`node:test`, which runs `.ts` files natively — no test framework dependency.

Unit tests concentrate on the rules engine, where the real bugs live:

- **tiles** — distribution totals 100, values correct, bag draws deplete correctly
- **board** — premium layout is diagonally symmetric, centre is double-word
- **placement** — accepts in-line contiguous anchored moves; rejects diagonal, split,
  floating and off-centre-opening moves
- **words** — main word, cross-words, a move parallel to an existing word forming several
  cross-words at once, single letters excluded
- **scoring** — letter and word premiums, stacked premiums, premiums consumed after use,
  blanks scoring zero, the 50-point bingo
- **game** — turn rotation, rack refill, invalid word rejects atomically, exchange
  requires 7 in the bag, six scoreless turns ends the game, leftover-tile adjustment
- **dictionary** — known-good and known-bad words

Integration tests drive two WebSocket clients through create → join → start → a scoring
move → an invalid move → pass, asserting each client's view hides the other's rack.

## Commands

| Command | Effect |
|---|---|
| `npm run fetch-dictionary` | Downloads SOWPODS, writes `data/dictionary.json` |
| `npm run build:css` | Tailwind CLI → `public/styles.css` |
| `npm run build:client` | `tsc -p tsconfig.client.json` → `public/js` |
| `npm run build` | Both of the above |
| `npm run typecheck` | `tsc --noEmit` across server and client |
| `npm test` | `node --test` |
| `npm start` | `node src/server.ts`, binds `0.0.0.0`, prints the LAN URL |

`npm start` prints the actual LAN address (e.g. `http://192.168.1.14:3000`) rather than
`localhost`, since that is the address the host must read out to the other players.

## Out of scope

Computer opponents, tournament challenge rules, per-turn timers, chat, accounts,
persistent player statistics, internet play beyond a LAN, dictionary definitions and
alternative languages.
