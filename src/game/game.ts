import { randomUUID } from "node:crypto";
import { createGrid, withPlacements } from "./board.ts";
import { validatePlacement } from "./placement.ts";
import { extractWords } from "./words.ts";
import { scoreMove } from "./scoring.ts";
import { createBag, drawTiles, letterValue } from "./tiles.ts";
import type { Dictionary } from "./dictionary.ts";
import {
  BLANK,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RACK_SIZE,
  SCORELESS_TURN_LIMIT,
} from "../shared/constants.ts";
import type {
  FinalResult,
  GameStatus,
  GameView,
  Grid,
  MoveLogEntry,
  Placement,
} from "../shared/types.ts";

export interface Player {
  id: string;
  name: string;
  rack: string[];
  score: number;
  connected: boolean;
}

export type MoveResult =
  | { ok: true; score: number; words: string[] }
  | { ok: false; reason: string };

export interface GameSnapshot {
  code: string;
  status: GameStatus;
  grid: Grid;
  bag: string[];
  players: Player[];
  hostId: string | null;
  turnIndex: number;
  scorelessTurns: number;
  log: MoveLogEntry[];
  results: FinalResult[] | null;
  updatedAt: number;
  turnSeconds: number | null;
  turnEndsAt: number | null;
}

function fail(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}

export class Game {
  code: string;
  status: GameStatus = "lobby";
  grid: Grid = createGrid();
  bag: string[] = createBag();
  players: Player[] = [];
  hostId: string | null = null;
  turnIndex = 0;
  scorelessTurns = 0;
  log: MoveLogEntry[] = [];
  results: FinalResult[] | null = null;
  updatedAt = Date.now();
  /** Seconds allowed per turn. null means the host turned the clock off. */
  turnSeconds: number | null = null;
  /** When the current turn runs out, as epoch ms. Null when there is no clock. */
  turnEndsAt: number | null = null;

  private dictionary: Dictionary;

  constructor(code: string, dictionary: Dictionary) {
    this.code = code;
    this.dictionary = dictionary;
  }

  get currentPlayerId(): string | null {
    if (this.status !== "playing") return null;
    return this.players[this.turnIndex]?.id ?? null;
  }

  addPlayer(name: string): Player {
    if (this.status !== "lobby") throw new Error("That game has already started.");
    if (this.players.length >= MAX_PLAYERS) throw new Error("That game is full.");

    const player: Player = {
      id: randomUUID(),
      name: name.trim().slice(0, 16) || `Player ${this.players.length + 1}`,
      rack: [],
      score: 0,
      connected: true,
    };
    this.players.push(player);
    this.hostId ??= player.id;
    this.touch();
    return player;
  }

  start(turnSeconds: number | null = null): void {
    if (this.status !== "lobby") throw new Error("That game has already started.");
    if (this.players.length < MIN_PLAYERS) {
      throw new Error(`You need at least ${MIN_PLAYERS} players to start.`);
    }
    this.turnSeconds =
      turnSeconds && Number.isFinite(turnSeconds) && turnSeconds > 0
        ? Math.floor(turnSeconds)
        : null;
    for (const player of this.players) {
      player.rack = drawTiles(this.bag, RACK_SIZE);
    }
    this.status = "playing";
    this.turnIndex = 0;
    this.restartTurnClock();
    this.touch();
  }

  /** Seconds left on the current turn, or null when there is no clock. */
  secondsLeft(): number | null {
    if (this.status !== "playing" || this.turnEndsAt === null) return null;
    return Math.max(0, Math.ceil((this.turnEndsAt - Date.now()) / 1000));
  }

  /** True when the current player has run out of time. */
  isOutOfTime(): boolean {
    return this.turnEndsAt !== null && Date.now() >= this.turnEndsAt;
  }

  /** The clock ran out: the turn is forfeited as a pass. */
  timeOut(): MoveResult {
    const player = this.players[this.turnIndex];
    if (this.status !== "playing" || !player) return fail("No turn is running.");
    this.log.push({ playerName: player.name, kind: "timeout", words: [], score: 0 });
    this.scorelessTurns += 1;
    this.advanceTurn();
    return { ok: true, score: 0, words: [] };
  }

  private restartTurnClock(): void {
    this.turnEndsAt =
      this.status === "playing" && this.turnSeconds !== null
        ? Date.now() + this.turnSeconds * 1000
        : null;
  }

  setConnected(playerId: string, connected: boolean): void {
    const player = this.players.find((p) => p.id === playerId);
    if (player) {
      player.connected = connected;
      this.touch();
    }
  }

  applyMove(playerId: string, placements: Placement[]): MoveResult {
    const player = this.requireTurn(playerId);
    if (!player) return fail("It is not your turn.");
    if (!Array.isArray(placements) || placements.length === 0) {
      return fail("Place at least one tile.");
    }

    const normalised: Placement[] = placements.map((p) => ({
      row: Number(p.row),
      col: Number(p.col),
      letter: String(p.letter ?? "").toUpperCase(),
      isBlank: Boolean(p.isBlank),
    }));

    for (const p of normalised) {
      if (!/^[A-Z]$/.test(p.letter)) return fail("That is not a letter.");
    }

    const geometry = validatePlacement(this.grid, normalised);
    if (!geometry.ok) return fail(geometry.reason);

    const spend = this.tilesToSpend(player, normalised);
    if (!spend.ok) return fail(spend.reason);

    const formed = extractWords(this.grid, normalised, geometry.axis);
    if (formed.length === 0) {
      return fail("A move must form at least one word of two or more letters.");
    }

    for (const { word } of formed) {
      if (!this.dictionary.isValid(word)) {
        return fail(`${word} is not in the dictionary.`);
      }
    }

    // Everything has passed. Only now do we mutate.
    // scoreMove takes the count of NEWLY PLACED tiles, never tiles in formed words.
    const score = scoreMove(formed, normalised.length);
    this.grid = withPlacements(this.grid, normalised);
    for (const letter of spend.letters) {
      player.rack.splice(player.rack.indexOf(letter), 1);
    }
    player.score += score;
    player.rack.push(...drawTiles(this.bag, RACK_SIZE - player.rack.length));

    const words = formed.map((f) => f.word);
    this.log.push({ playerName: player.name, kind: "play", words, score });
    this.scorelessTurns = score > 0 ? 0 : this.scorelessTurns + 1;

    if (this.bag.length === 0 && player.rack.length === 0) {
      this.finish(player.id);
      return { ok: true, score, words };
    }

    this.advanceTurn();
    return { ok: true, score, words };
  }

  pass(playerId: string): MoveResult {
    const player = this.requireTurn(playerId);
    if (!player) return fail("It is not your turn.");

    this.log.push({ playerName: player.name, kind: "pass", words: [], score: 0 });
    this.scorelessTurns += 1;
    this.advanceTurn();
    return { ok: true, score: 0, words: [] };
  }

  exchange(playerId: string, letters: string[]): MoveResult {
    const player = this.requireTurn(playerId);
    if (!player) return fail("It is not your turn.");
    if (!Array.isArray(letters) || letters.length === 0) {
      return fail("Pick at least one tile to exchange.");
    }
    if (this.bag.length < RACK_SIZE) {
      return fail("You can only exchange while at least seven tiles remain in the bag.");
    }

    const rack = [...player.rack];
    const returned: string[] = [];
    for (const raw of letters) {
      const letter = String(raw).toUpperCase();
      const index = rack.indexOf(letter);
      if (index === -1) return fail("You do not hold those tiles.");
      rack.splice(index, 1);
      returned.push(letter);
    }

    player.rack = rack;
    player.rack.push(...drawTiles(this.bag, returned.length));
    this.bag.push(...returned);
    this.shuffleBag();

    this.log.push({ playerName: player.name, kind: "exchange", words: [], score: 0 });
    this.scorelessTurns += 1;
    this.advanceTurn();
    return { ok: true, score: 0, words: [] };
  }

  viewFor(playerId: string): GameView {
    const me = this.players.find((p) => p.id === playerId);
    return {
      code: this.code,
      status: this.status,
      grid: this.grid,
      players: this.players.map((player) => ({
        id: player.id,
        name: player.name,
        score: player.score,
        tileCount: player.rack.length,
        connected: player.connected,
        isHost: player.id === this.hostId,
      })),
      rack: me ? [...me.rack] : [],
      you: playerId,
      currentPlayerId: this.currentPlayerId,
      tilesInBag: this.bag.length,
      log: this.log,
      results: this.results,
      turnSeconds: this.turnSeconds,
      turnSecondsLeft: this.secondsLeft(),
    };
  }

  toJSON(): GameSnapshot {
    return {
      code: this.code,
      status: this.status,
      grid: this.grid,
      bag: this.bag,
      players: this.players,
      hostId: this.hostId,
      turnIndex: this.turnIndex,
      scorelessTurns: this.scorelessTurns,
      log: this.log,
      results: this.results,
      updatedAt: this.updatedAt,
      turnSeconds: this.turnSeconds,
      turnEndsAt: this.turnEndsAt,
    };
  }

  static fromJSON(snapshot: GameSnapshot, dictionary: Dictionary): Game {
    const game = new Game(snapshot.code, dictionary);
    game.status = snapshot.status;
    game.grid = snapshot.grid;
    game.bag = snapshot.bag;
    // Everyone is offline until their socket reconnects.
    game.players = snapshot.players.map((player) => ({ ...player, connected: false }));
    game.hostId = snapshot.hostId;
    game.turnIndex = snapshot.turnIndex;
    game.scorelessTurns = snapshot.scorelessTurns;
    game.log = snapshot.log;
    game.results = snapshot.results;
    game.updatedAt = snapshot.updatedAt;
    game.turnSeconds = snapshot.turnSeconds ?? null;
    // A game reloaded from disk gives whoever is up a fresh full turn rather
    // than a clock that expired while the server was down.
    game.turnEndsAt =
      game.status === "playing" && game.turnSeconds !== null
        ? Date.now() + game.turnSeconds * 1000
        : null;
    return game;
  }

  private requireTurn(playerId: string): Player | null {
    if (this.status !== "playing") return null;
    const player = this.players[this.turnIndex];
    return player && player.id === playerId ? player : null;
  }

  /**
   * Confirms the player holds tiles covering `placements`, returning the exact
   * rack letters to remove (`?` for any blank).
   */
  private tilesToSpend(
    player: Player,
    placements: Placement[],
  ): { ok: true; letters: string[] } | { ok: false; reason: string } {
    const rack = [...player.rack];
    const letters: string[] = [];

    for (const placement of placements) {
      const wanted = placement.isBlank ? BLANK : placement.letter;
      const index = rack.indexOf(wanted);
      if (index === -1) {
        return fail(
          placement.isBlank
            ? "You have no blank tile left."
            : `You do not have a ${placement.letter} on your rack.`,
        );
      }
      rack.splice(index, 1);
      letters.push(wanted);
    }

    return { ok: true, letters };
  }

  private advanceTurn(): void {
    if (this.scorelessTurns >= SCORELESS_TURN_LIMIT) {
      this.finish(null);
      return;
    }
    this.turnIndex = (this.turnIndex + 1) % this.players.length;
    this.restartTurnClock();
    this.touch();
  }

  private finish(wentOutPlayerId: string | null): void {
    this.status = "finished";
    this.turnEndsAt = null;

    const leftovers = new Map<string, number>();
    for (const player of this.players) {
      leftovers.set(
        player.id,
        player.rack.reduce((sum, letter) => sum + letterValue(letter), 0),
      );
    }
    const totalLeftover = [...leftovers.values()].reduce((a, b) => a + b, 0);

    this.results = this.players.map((player) => {
      const own = leftovers.get(player.id) ?? 0;
      // Whoever goes out gains everyone else's leftovers; the rest lose theirs.
      const adjustment = player.id === wentOutPlayerId ? totalLeftover - own : -own;
      return {
        playerId: player.id,
        name: player.name,
        score: player.score,
        adjustment,
        finalScore: player.score + adjustment,
      };
    });

    for (const player of this.players) {
      const result = this.results.find((r) => r.playerId === player.id)!;
      player.score = result.finalScore;
    }

    this.touch();
  }

  private shuffleBag(): void {
    for (let i = this.bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const a = this.bag[i]!;
      const b = this.bag[j]!;
      this.bag[i] = b;
      this.bag[j] = a;
    }
  }

  private touch(): void {
    this.updatedAt = Date.now();
  }
}
