# LAN Scrabble

Multiplayer Scrabble for your local network. One machine runs the server, everyone
else opens it in a browser and types the game code. No internet needed once set up.

## Start a game

```bash
npm start
```

The server prints the address to share:

```
  On this machine:  http://localhost:3000
  Other players:    http://192.168.1.101:3000
```

Read out the `192.168.x.x` one — that is the address your friends type into their
phone or laptop browser. Everyone must be on the same Wi-Fi.

1. One person enters their name and clicks **Create a new game**.
2. They read out the four-letter code.
3. Everyone else enters their name, types the code, and clicks **Join**.
4. The person who created the game clicks **Start game** once 2–4 players have joined.

### Turn timer (optional)

Before starting, the host can tick **Turn timer** and pick 30 seconds, 1, 2, 3 or
5 minutes. Leave it unticked and turns are untimed, exactly as before.

With the clock on, everyone sees the same countdown, and it turns red for the
last ten seconds. If it reaches zero the turn is forfeited like a pass — any
tiles you had laid out come back to your rack and play moves on. The move list
records it as "ran out of time".

The server owns the clock, so nobody can stall it by closing a laptop, and a
refresh shows the real time remaining rather than restarting it. Only the host
sees the setting, and it is fixed once the game starts.

### Watch on a big screen

Anyone can watch a game without taking a seat — useful for a TV or a spare
laptop so everyone can see the board.

Open the same address, type the game code, and click **Watch without playing**.
That screen shows the board, scores, tile counts and the move list, at a larger
size since it needs no rack. It never sees anyone's letters, and it cannot play,
pass or swap — the server refuses any move from a watcher.

Watchers do not count towards the 2-4 player limit, and you can have as many as
you like.

Different port: `PORT=4000 npm start`.

## Playing

Drag tiles from your rack onto the board, or tap a tile then tap a square. Tiles stay
recallable until you press **Play**.

**Zooming the board.** The board magnifies inside its own frame, so the rack and
buttons never move. Pinch with two fingers, use the `+` / `-` buttons in the
board corner, or double-tap a spot. Drag with one finger to move around while
zoomed, and press **Fit** to see the whole board again.

- Every word you make — across and down — must be in the dictionary, or the move is
  rejected and your tiles come back. You do not lose your turn.
- **Blank tiles** ask which letter they stand for and always score zero.
- **Swap** trades tiles while at least 7 remain in the bag, and costs a turn.
- Using all seven tiles in one move scores an extra **50**.
- The game ends when the bag is empty and someone plays their last tile, or after six
  turns in a row where nobody scores.

Refresh the page and you go back to your seat with your tiles. Games survive a server
restart too.

## First-time setup

Already done in this repo, but if you clone it fresh:

```bash
npm install
npm run fetch-dictionary   # downloads the 267,751-word Scrabble list, once
npm run build              # builds the CSS and browser JavaScript
```

## Development

```bash
npm test          # 69 tests
npm run typecheck # type check, no output means clean
npm run build     # rebuild after editing client/ or styles
node scripts/playtest.mjs   # drives two real browsers through a game (server must be running)
```

The rules engine in `src/game/` is pure — no file, network or socket access — which is
where the tests concentrate. `src/net/` is the HTTP and WebSocket layer. `client/` is
browser TypeScript that `tsc` compiles into `public/js/`.

The server is authoritative: browsers send intents like "place these tiles" and never
scores. Each player's view hides everyone else's rack, so opening devtools shows you
nothing you could not see across a table.
