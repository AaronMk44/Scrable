import { BOARD_SIZE } from "../shared/constants.ts";
import type { Grid, Placement, Premium, Tile } from "../shared/types.ts";

// T = triple word, D = double word, t = triple letter, d = double letter, . = plain
const LAYOUT = [
  "T..d...T...d..T",
  ".D...t...t...D.",
  "..D...d.d...D..",
  "d..D...d...D..d",
  "....D.....D....",
  ".t...t...t...t.",
  "..d...d.d...d..",
  "T..d...D...d..T",
  "..d...d.d...d..",
  ".t...t...t...t.",
  "....D.....D....",
  "d..D...d...D..d",
  "..D...d.d...D..",
  ".D...t...t...D.",
  "T..d...T...d..T",
];

const SYMBOLS: Record<string, Premium> = {
  T: "TW",
  D: "DW",
  t: "TL",
  d: "DL",
  ".": null,
};

export const PREMIUMS: readonly (readonly Premium[])[] = LAYOUT.map((row) =>
  [...row].map((symbol) => SYMBOLS[symbol] ?? null),
);

/**
 * True only for a real square: both coordinates must be integers on the board.
 * Placements arrive from network clients, so fractional and NaN coordinates are
 * reachable input and must be rejected here rather than indexing off the grid.
 */
export function isInside(row: number, col: number): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    row < BOARD_SIZE &&
    col >= 0 &&
    col < BOARD_SIZE
  );
}

export function premiumAt(row: number, col: number): Premium {
  if (!isInside(row, col)) return null;
  return PREMIUMS[row]?.[col] ?? null;
}

export function createGrid(): Grid {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null as Tile | null),
  );
}

export function tileAt(grid: Grid, row: number, col: number): Tile | null {
  if (!isInside(row, col)) return null;
  return grid[row]![col] ?? null;
}

/**
 * Returns a copy of `grid` with `placements` applied. Never mutates the input.
 *
 * Throws on an off-board or already-occupied square rather than silently
 * dropping or overwriting: either would corrupt the board while still scoring.
 * Callers validate first (see `validatePlacement`), so a throw here is a bug,
 * not a rejected move.
 */
export function withPlacements(grid: Grid, placements: Placement[]): Grid {
  const next: Grid = grid.map((row) => [...row]);
  for (const placement of placements) {
    if (!isInside(placement.row, placement.col)) {
      throw new Error(
        `Placement at (${placement.row}, ${placement.col}) is off the board.`,
      );
    }
    if (next[placement.row]![placement.col] != null) {
      throw new Error(
        `Square (${placement.row}, ${placement.col}) is already occupied.`,
      );
    }
    next[placement.row]![placement.col] = {
      letter: placement.letter.toUpperCase(),
      isBlank: placement.isBlank,
    };
  }
  return next;
}
