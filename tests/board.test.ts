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
import { validatePlacement } from "../src/game/placement.ts";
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
      assert.equal(
        value,
        premiumAt(row, BOARD_SIZE - 1 - col),
        `horizontal mirror differs at ${row},${col}`,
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

// Symmetry plus counts are satisfied by any D4-symmetric layout with those
// totals — a whole 8-cell orbit could be moved and still pass. These 13 orbit
// representatives pin every one of the 225 cells to the official board.
test("premium orbit representatives match the official board", () => {
  const expected: ReadonlyArray<readonly [number, number, string]> = [
    [0, 0, "TW"],
    [0, 7, "TW"],
    [1, 1, "DW"],
    [2, 2, "DW"],
    [3, 3, "DW"],
    [4, 4, "DW"],
    [7, 7, "DW"],
    [1, 5, "TL"],
    [5, 5, "TL"],
    [0, 3, "DL"],
    [2, 6, "DL"],
    [3, 7, "DL"],
    [6, 6, "DL"],
  ];
  for (const [row, col, premium] of expected) {
    assert.equal(premiumAt(row, col), premium, `wrong premium at ${row},${col}`);
  }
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

test("isInside rejects non-integer coordinates", () => {
  assert.equal(isInside(7.5, 7), false);
  assert.equal(isInside(7, 7.5), false);
  assert.equal(isInside(NaN, 7), false);
  assert.equal(isInside(7, NaN), false);
  assert.equal(isInside(Infinity, 7), false);
  // A fractional coordinate must not index off the grid.
  assert.equal(tileAt(createGrid(), 7.5, 7), null);
  assert.equal(premiumAt(7.5, 7), null);
});

test("validatePlacement rejects a fractional row rather than throwing", () => {
  const result = validatePlacement(createGrid(), [
    { row: 7.5, col: 7, letter: "C", isBlank: false },
  ]);
  assert.equal(result.ok, false);
});

test("withPlacements returns a new grid and leaves the original untouched", () => {
  const grid = createGrid();
  const next = withPlacements(grid, [
    { row: 7, col: 7, letter: "C", isBlank: false },
  ]);
  assert.deepEqual(tileAt(next, 7, 7), { letter: "C", isBlank: false });
  assert.equal(tileAt(grid, 7, 7), null, "original grid was mutated");
});

test("withPlacements throws on an off-board square", () => {
  const grid = createGrid();
  assert.throws(
    () =>
      withPlacements(grid, [{ row: 15, col: 7, letter: "C", isBlank: false }]),
    { message: "Placement at (15, 7) is off the board." },
  );
  assert.throws(
    () =>
      withPlacements(grid, [{ row: 7.5, col: 7, letter: "C", isBlank: false }]),
    { message: "Placement at (7.5, 7) is off the board." },
  );
});

test("withPlacements throws on an occupied square", () => {
  const grid = withPlacements(createGrid(), [
    { row: 7, col: 7, letter: "C", isBlank: false },
  ]);
  assert.throws(
    () => withPlacements(grid, [{ row: 7, col: 7, letter: "A", isBlank: false }]),
    { message: "Square (7, 7) is already occupied." },
  );
  // Two placements in the same batch landing on one square is the same fault.
  assert.throws(
    () =>
      withPlacements(createGrid(), [
        { row: 3, col: 4, letter: "C", isBlank: false },
        { row: 3, col: 4, letter: "A", isBlank: false },
      ]),
    { message: "Square (3, 4) is already occupied." },
  );
});
