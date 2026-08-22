export type Premium = "TW" | "DW" | "TL" | "DL" | null;

export interface Tile {
  letter: string;
  isBlank: boolean;
}

export type Grid = (Tile | null)[][];

export interface Placement {
  row: number;
  col: number;
  /** The letter played. For a blank this is the letter the player chose. */
  letter: string;
  isBlank: boolean;
}

export type Axis = "horizontal" | "vertical";

export type GameStatus = "lobby" | "playing" | "finished";

export interface PlayerView {
  id: string;
  name: string;
  score: number;
  tileCount: number;
  connected: boolean;
  isHost: boolean;
}

export interface MoveLogEntry {
  playerName: string;
  kind: "play" | "pass" | "exchange" | "timeout";
  words: string[];
  score: number;
}

export interface FinalResult {
  playerId: string;
  name: string;
  score: number;
  adjustment: number;
  finalScore: number;
}

export interface GameView {
  code: string;
  status: GameStatus;
  grid: Grid;
  players: PlayerView[];
  /** The viewing player's own rack, in full. */
  rack: string[];
  you: string;
  currentPlayerId: string | null;
  tilesInBag: number;
  log: MoveLogEntry[];
  results: FinalResult[] | null;
  /** Seconds allowed per turn, or null when the host turned the clock off. */
  turnSeconds: number | null;
  /** Seconds left on the current turn, or null when there is no clock. */
  turnSecondsLeft: number | null;
}
