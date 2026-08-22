import { test } from "node:test";
import assert from "node:assert/strict";
import { createBag, drawTiles, letterValue } from "../src/game/tiles.ts";
import { BLANK, TILE_DISTRIBUTION } from "../src/shared/constants.ts";

test("bag holds exactly 100 tiles", () => {
  assert.equal(createBag().length, 100);
});

test("bag matches the official distribution", () => {
  const counts = new Map<string, number>();
  for (const tile of createBag()) counts.set(tile, (counts.get(tile) ?? 0) + 1);
  for (const [letter, expected] of Object.entries(TILE_DISTRIBUTION)) {
    assert.equal(counts.get(letter), expected, `wrong count for ${letter}`);
  }
});

test("bag is shuffled", () => {
  // Two independently shuffled 100-tile bags matching exactly is astronomically
  // unlikely, so an identical pair means shuffling did not happen.
  assert.notDeepEqual(createBag(), createBag());
});

test("drawTiles removes tiles from the bag", () => {
  const bag = createBag();
  const drawn = drawTiles(bag, 7);
  assert.equal(drawn.length, 7);
  assert.equal(bag.length, 93);
});

test("drawTiles returns only what remains", () => {
  const bag = ["A", "B", "C"];
  const drawn = drawTiles(bag, 7);
  assert.equal(drawn.length, 3);
  assert.equal(bag.length, 0);
});

test("letter values follow the official table", () => {
  assert.equal(letterValue("A"), 1);
  assert.equal(letterValue("Q"), 10);
  assert.equal(letterValue("Z"), 10);
  assert.equal(letterValue(BLANK), 0);
});

test("letterValue is case insensitive", () => {
  assert.equal(letterValue("q"), 10);
});
