import { test } from "node:test";
import assert from "node:assert/strict";
import { createGrid, withPlacements } from "../src/game/board.ts";
import { validatePlacement } from "../src/game/placement.ts";
import type { Placement } from "../src/shared/types.ts";

const at = (row: number, col: number, letter: string): Placement => ({
  row,
  col,
  letter,
  isBlank: false,
});

/** A grid with CAT laid horizontally across the centre at row 7, cols 7-9. */
function gridWithCat() {
  return withPlacements(createGrid(), [at(7, 7, "C"), at(7, 8, "A"), at(7, 9, "T")]);
}

test("rejects an empty placement", () => {
  const result = validatePlacement(createGrid(), []);
  assert.equal(result.ok, false);
});

test("accepts a first move covering the centre", () => {
  const result = validatePlacement(createGrid(), [
    at(7, 7, "C"), at(7, 8, "A"), at(7, 9, "T"),
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.axis, "horizontal");
});

test("rejects a first move that misses the centre", () => {
  const result = validatePlacement(createGrid(), [at(0, 0, "C"), at(0, 1, "A")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /centre/i);
});

test("a single first tile on the centre is treated as horizontal", () => {
  const result = validatePlacement(createGrid(), [at(7, 7, "A")]);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.axis, "horizontal");
});

test("rejects placement on an occupied square", () => {
  const result = validatePlacement(gridWithCat(), [at(7, 7, "S")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /occupied/i);
});

test("rejects a diagonal placement", () => {
  const result = validatePlacement(gridWithCat(), [at(6, 6, "A"), at(5, 5, "B")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /row or column/i);
});

test("rejects a placement with a gap not filled by existing tiles", () => {
  const result = validatePlacement(gridWithCat(), [at(9, 7, "A"), at(9, 9, "B")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /gap/i);
});

test("accepts a gap bridged by an existing tile", () => {
  // Row 7 holds C A T at cols 7,8,9. Placing at cols 6 and 10 leaves no real gap.
  const result = validatePlacement(gridWithCat(), [at(7, 6, "S"), at(7, 10, "S")]);
  assert.equal(result.ok, true);
});

test("rejects a vertical placement with a gap not filled by existing tiles", () => {
  // Column 11 is empty, so the square at (6,11) between the two tiles is a real gap.
  const result = validatePlacement(gridWithCat(), [at(5, 11, "A"), at(7, 11, "B")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /gap/i);
});

test("accepts a vertical gap bridged by an existing tile", () => {
  // The A already at (7,8) fills the square between the two placed tiles.
  const result = validatePlacement(gridWithCat(), [at(6, 8, "S"), at(8, 8, "S")]);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.axis, "vertical");
});

test("rejects a tile touching an existing tile only diagonally", () => {
  const result = validatePlacement(gridWithCat(), [at(6, 6, "S")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /connect/i);
});

test("rejects a floating placement that touches nothing", () => {
  const result = validatePlacement(gridWithCat(), [at(0, 0, "A"), at(0, 1, "B")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /connect/i);
});

test("accepts a perpendicular placement anchored to an existing tile", () => {
  const result = validatePlacement(gridWithCat(), [at(8, 7, "A"), at(9, 7, "B")]);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.axis, "vertical");
});

test("a single tile adjacent to existing tiles is accepted", () => {
  const result = validatePlacement(gridWithCat(), [at(6, 7, "S")]);
  assert.equal(result.ok, true);
});

test("rejects off-board coordinates", () => {
  const result = validatePlacement(gridWithCat(), [at(7, 15, "A")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /off the board/i);
});

test("rejects negative coordinates", () => {
  const result = validatePlacement(gridWithCat(), [at(-1, 7, "A")]);
  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.reason, /off the board/i);
});

test("rejects duplicate coordinates", () => {
  const result = validatePlacement(gridWithCat(), [at(6, 7, "A"), at(6, 7, "B")]);
  assert.equal(result.ok, false);
});
