import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PREMIUMS,
  createGrid,
  isInside,
  premiumAt,
  tileAt,
  withPlacements,
} from "../src/game/board.ts";
import { BOARD_SIZE, CENTRE } from "../src/shared/constants.ts";

test("board is 15x15", () => {
  assert.equal(PREMIUMS.length, BOARD_SIZE);
  for (const row of PREMIUMS) assert.equal(row.length, BOARD_SIZE);
});

test("corners are triple word", () => {
  for (const [row, col] of [[0, 0], [0, 14], [14, 0], [14, 14]] as const) {
    assert.equal(premiumAt(row, col), "TW");
  }
});

test("centre star is a double word", () => {
  assert.equal(premiumAt(CENTRE, CENTRE), "DW");
});

test("premium layout is symmetric under both diagonals", () => {
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const value = premiumAt(row, col);
      assert.equal(value, premiumAt(col, row), `transpose differs at ${row},${col}`);
      assert.equal(
        value,
        premiumAt(BOARD_SIZE - 1 - row, BOARD_SIZE - 1 - col),
        `rotation differs at ${row},${col}`,
      );
    }
  }
});

test("premium counts match the official board", () => {
  const counts = { TW: 0, DW: 0, TL: 0, DL: 0 };
  for (const row of PREMIUMS) {
    for (const value of row) if (value) counts[value]++;
  }
  assert.deepEqual(counts, { TW: 8, DW: 17, TL: 12, DL: 24 });
});

test("a new grid is empty", () => {
  const grid = createGrid();
  assert.equal(grid.length, BOARD_SIZE);
  assert.equal(tileAt(grid, 7, 7), null);
});

test("isInside rejects off-board coordinates", () => {
  assert.equal(isInside(0, 0), true);
  assert.equal(isInside(14, 14), true);
  assert.equal(isInside(-1, 0), false);
  assert.equal(isInside(0, 15), false);
});

test("withPlacements returns a new grid and leaves the original untouched", () => {
  const grid = createGrid();
  const next = withPlacements(grid, [
    { row: 7, col: 7, letter: "C", isBlank: false },
  ]);
  assert.deepEqual(tileAt(next, 7, 7), { letter: "C", isBlank: false });
  assert.equal(tileAt(grid, 7, 7), null, "original grid was mutated");
});
