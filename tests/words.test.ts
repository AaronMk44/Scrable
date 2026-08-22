import { test } from "node:test";
import assert from "node:assert/strict";
import { createGrid, withPlacements } from "../src/game/board.ts";
import { extractWords } from "../src/game/words.ts";
import type { Placement } from "../src/shared/types.ts";

const at = (row: number, col: number, letter: string, isBlank = false): Placement => ({
  row, col, letter, isBlank,
});

const CAT = [at(7, 7, "C"), at(7, 8, "A"), at(7, 9, "T")];
const words = (formed: { word: string }[]) => formed.map((f) => f.word).sort();

test("finds the main word on an empty board", () => {
  const formed = extractWords(createGrid(), CAT, "horizontal");
  assert.deepEqual(words(formed), ["CAT"]);
});

test("extends an existing word", () => {
  const grid = withPlacements(createGrid(), CAT);
  const formed = extractWords(grid, [at(7, 10, "S")], "horizontal");
  assert.deepEqual(words(formed), ["CATS"]);
});

test("finds a cross-word formed perpendicular to the play", () => {
  const grid = withPlacements(createGrid(), CAT);
  // H above the A at (7,8) makes HA vertically, and nothing horizontally.
  const formed = extractWords(grid, [at(6, 8, "H")], "horizontal");
  assert.deepEqual(words(formed), ["HA"]);
});

test("finds the main word and every cross-word at once", () => {
  const grid = withPlacements(createGrid(), CAT);
  // Play IS below CA: I under C (7,7) and S under A (7,8).
  // Main word IS at row 8; cross-words CI and AS.
  const formed = extractWords(grid, [at(8, 7, "I"), at(8, 8, "S")], "horizontal");
  assert.deepEqual(words(formed), ["AS", "CI", "IS"]);
});

test("ignores single letters", () => {
  const grid = withPlacements(createGrid(), CAT);
  // A lone tile below T forms only the vertical word TO — no horizontal word.
  const formed = extractWords(grid, [at(8, 9, "O")], "horizontal");
  assert.deepEqual(words(formed), ["TO"]);
});

test("marks which tiles are newly placed", () => {
  const grid = withPlacements(createGrid(), CAT);
  const formed = extractWords(grid, [at(7, 10, "S")], "horizontal");
  const cats = formed.find((f) => f.word === "CATS");
  assert.ok(cats);
  assert.deepEqual(
    cats.tiles.map((tile) => tile.isNew),
    [false, false, false, true],
  );
});

test("carries the blank flag through", () => {
  const formed = extractWords(
    createGrid(),
    [at(7, 7, "C"), at(7, 8, "A"), at(7, 9, "T", true)],
    "horizontal",
  );
  assert.equal(formed[0]!.word, "CAT");
  assert.equal(formed[0]!.tiles[2]!.isBlank, true);
});

test("returns tiles in reading order", () => {
  const formed = extractWords(createGrid(), CAT, "horizontal");
  assert.deepEqual(
    formed[0]!.tiles.map((tile) => tile.col),
    [7, 8, 9],
  );
});

// The horizontal cases above would all still pass if the vertical entries of the
// direction tables were swapped, because they never execute. This one plays down
// column 10: S at (7,10) extends CAT into CATS across row 7, and O at (8,10) makes
// SO down the column. Main must be the vertical SO, cross the horizontal CATS —
// swapping the tables reverses that and reverses every isNew flag with it.
test("splits main and cross the right way round on the vertical axis", () => {
  const grid = withPlacements(createGrid(), CAT);
  const formed = extractWords(grid, [at(7, 10, "S"), at(8, 10, "O")], "vertical");

  assert.deepEqual(words(formed), ["CATS", "SO"]);

  const main = formed[0]!;
  assert.equal(main.word, "SO");
  assert.deepEqual(main.tiles.map((tile) => tile.row), [7, 8]);
  assert.deepEqual(main.tiles.map((tile) => tile.col), [10, 10]);
  assert.deepEqual(main.tiles.map((tile) => tile.isNew), [true, true]);

  const cross = formed[1]!;
  assert.equal(cross.word, "CATS");
  assert.deepEqual(cross.tiles.map((tile) => tile.col), [7, 8, 9, 10]);
  assert.deepEqual(cross.tiles.map((tile) => tile.row), [7, 7, 7, 7]);
});

test("one move can form a main word and three cross-words", () => {
  // CAT across row 7, IS across row 8 under the C and the A:
  //     col: 7 8 9
  //   row 7: C A T
  //   row 8: I S
  // Now play SOB across row 6, above all three of CAT's letters.
  const grid = withPlacements(withPlacements(createGrid(), CAT), [
    at(8, 7, "I"),
    at(8, 8, "S"),
  ]);
  const formed = extractWords(
    grid,
    [at(6, 7, "S"), at(6, 8, "O"), at(6, 9, "B")],
    "horizontal",
  );

  // Main word SOB, plus one cross-word down each column: SCI, OAS and BT.
  assert.deepEqual(words(formed), ["BT", "OAS", "SCI", "SOB"]);
  assert.equal(formed[0]!.word, "SOB");
});

test("returns no words for an empty placement list", () => {
  assert.deepEqual(extractWords(createGrid(), [], "horizontal"), []);
});
