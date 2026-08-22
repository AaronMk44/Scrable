import { isInside, tileAt } from "./board.ts";
import { CENTRE } from "../shared/constants.ts";
import type { Axis, Grid, Placement } from "../shared/types.ts";

export type PlacementResult =
  | { ok: true; axis: Axis }
  | { ok: false; reason: string };

/**
 * Narrower than `PlacementResult` on purpose: writing `ok: true` in a rejection
 * path should be a compile error, not a silent accept.
 */
function fail(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}

function gridIsEmpty(grid: Grid): boolean {
  return grid.every((row) => row.every((cell) => cell === null));
}

function hasNeighbour(grid: Grid, row: number, col: number): boolean {
  return (
    tileAt(grid, row - 1, col) !== null ||
    tileAt(grid, row + 1, col) !== null ||
    tileAt(grid, row, col - 1) !== null ||
    tileAt(grid, row, col + 1) !== null
  );
}

export function validatePlacement(
  grid: Grid,
  placements: Placement[],
): PlacementResult {
  if (placements.length === 0) return fail("Place at least one tile.");

  const seen = new Set<string>();
  for (const { row, col } of placements) {
    if (!isInside(row, col)) return fail("That tile is off the board.");
    const key = `${row},${col}`;
    if (seen.has(key)) return fail("Two tiles cannot share a square.");
    seen.add(key);
    if (tileAt(grid, row, col) !== null) {
      return fail("That square is already occupied.");
    }
  }

  const rows = new Set(placements.map((p) => p.row));
  const cols = new Set(placements.map((p) => p.col));
  if (rows.size > 1 && cols.size > 1) {
    return fail("All tiles must sit in a single row or column.");
  }

  // A lone tile is nominally horizontal; cross-word extraction finds any
  // vertical word it also forms.
  const axis: Axis = cols.size === 1 && rows.size > 1 ? "vertical" : "horizontal";

  // Every square between the first and last placed tile must be filled, either
  // by this move or by a tile already on the board.
  const line = axis === "horizontal" ? placements[0]!.row : placements[0]!.col;
  const positions = placements.map((p) => (axis === "horizontal" ? p.col : p.row));
  const start = Math.min(...positions);
  const end = Math.max(...positions);
  const placedAt = new Set(positions);

  for (let position = start; position <= end; position++) {
    if (placedAt.has(position)) continue;
    const row = axis === "horizontal" ? line : position;
    const col = axis === "horizontal" ? position : line;
    if (tileAt(grid, row, col) === null) {
      return fail("Your tiles must form an unbroken line — there is a gap.");
    }
  }

  if (gridIsEmpty(grid)) {
    const coversCentre = placements.some(
      (p) => p.row === CENTRE && p.col === CENTRE,
    );
    if (!coversCentre) {
      return fail("The first word must cover the centre star.");
    }
    return { ok: true, axis };
  }

  const touches = placements.some((p) => hasNeighbour(grid, p.row, p.col));
  if (!touches) {
    return fail("Your word must connect to a tile already on the board.");
  }

  return { ok: true, axis };
}
