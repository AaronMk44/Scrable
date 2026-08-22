import { tileAt, withPlacements } from "./board.ts";
import type { Axis, Grid, Placement } from "../shared/types.ts";

export interface WordTile {
  row: number;
  col: number;
  letter: string;
  isBlank: boolean;
  /** True when this tile was placed on the current turn — premiums apply only then. */
  isNew: boolean;
}

export interface FormedWord {
  word: string;
  tiles: WordTile[];
}

type Step = { rowStep: number; colStep: number };

const ALONG: Record<Axis, Step> = {
  horizontal: { rowStep: 0, colStep: 1 },
  vertical: { rowStep: 1, colStep: 0 },
};

const ACROSS: Record<Axis, Step> = {
  horizontal: { rowStep: 1, colStep: 0 },
  vertical: { rowStep: 0, colStep: 1 },
};

/**
 * Walks outward from (row, col) in both directions along `step`, collecting the
 * unbroken run of tiles it belongs to.
 */
function readWord(
  grid: Grid,
  row: number,
  col: number,
  step: Step,
  isNew: (row: number, col: number) => boolean,
): FormedWord | null {
  let startRow = row;
  let startCol = col;
  while (tileAt(grid, startRow - step.rowStep, startCol - step.colStep) !== null) {
    startRow -= step.rowStep;
    startCol -= step.colStep;
  }

  const tiles: WordTile[] = [];
  let currentRow = startRow;
  let currentCol = startCol;
  for (;;) {
    const tile = tileAt(grid, currentRow, currentCol);
    if (tile === null) break;
    tiles.push({
      row: currentRow,
      col: currentCol,
      letter: tile.letter,
      isBlank: tile.isBlank,
      isNew: isNew(currentRow, currentCol),
    });
    currentRow += step.rowStep;
    currentCol += step.colStep;
  }

  if (tiles.length < 2) return null;
  return { word: tiles.map((tile) => tile.letter).join(""), tiles };
}

export function extractWords(
  grid: Grid,
  placements: Placement[],
  axis: Axis,
): FormedWord[] {
  const merged = withPlacements(grid, placements);
  const placedKeys = new Set(placements.map((p) => `${p.row},${p.col}`));
  const isNew = (row: number, col: number) => placedKeys.has(`${row},${col}`);

  const found: FormedWord[] = [];
  const seen = new Set<string>();

  const push = (word: FormedWord | null) => {
    if (!word) return;
    const first = word.tiles[0]!;
    const last = word.tiles[word.tiles.length - 1]!;
    const key = `${first.row},${first.col}-${last.row},${last.col}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push(word);
  };

  const anchor = placements[0]!;
  push(readWord(merged, anchor.row, anchor.col, ALONG[axis], isNew));

  for (const placement of placements) {
    push(readWord(merged, placement.row, placement.col, ACROSS[axis], isNew));
  }

  return found;
}
