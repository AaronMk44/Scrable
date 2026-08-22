import type { GameView, Placement } from "./types.ts";

export type ClientMessage =
  | { type: "create"; name: string }
  | { type: "join"; code: string; name: string }
  | { type: "rejoin"; code: string; playerId: string }
  | { type: "watch"; code: string }
  | { type: "start"; turnSeconds?: number | null }
  | { type: "place"; tiles: Placement[] }
  | { type: "pass" }
  | { type: "exchange"; letters: string[] };

export type ServerMessage =
  | { type: "joined"; code: string; playerId: string; view: GameView }
  | { type: "watching"; code: string; view: GameView }
  | { type: "state"; view: GameView }
  | { type: "error"; message: string }
  | { type: "gameOver"; view: GameView };
