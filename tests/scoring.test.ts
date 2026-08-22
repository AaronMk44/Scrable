import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreMove, scoreWord } from "../src/game/scoring.ts";
import type { FormedWord, WordTile } from "../src/game/words.ts";

function word(
  text: string,
  row: number,
  col: number,
  options: { isNew?: boolean; blanks?: number[] } = {},
): FormedWord {
  const { isNew = true, blanks = [] } = options;
  const tiles: WordTile[] = [...text].map((letter, index) => ({
    row,
    col: col + index,
    letter,
    isBlank: blanks.includes(index),
    isNew,
  }));
  return { word: text, tiles };
}

test("scores a word on plain squares", () => {
  // Row 6 is "..d...d.d...d..", so cols 3, 4 and 5 are plain. C=3 A=1 T=1.
  assert.equal(scoreWord(word("CAT", 6, 3)), 5);
});

test("applies a double letter premium to a new tile", () => {
  // C at (6,5) plain = 3, A at (6,6) DL = 1*2 = 2, T at (6,7) plain = 1.
  assert.equal(scoreWord(word("CAT", 6, 5)), 6);
});

test("centre star doubles the first word", () => {
  // Row 7, cols 7-9: (7,7) is DW, (7,8) and (7,9) are plain. (3+1+1)*2 = 10.
  assert.equal(scoreWord(word("CAT", 7, 7)), 10);
});

test("stacks two word premiums multiplicatively", () => {
  // Row 0, cols 0-2: (0,0) is TW, rest plain. (3+1+1)*3 = 15.
  assert.equal(scoreWord(word("CAT", 0, 0)), 15);
});

test("ignores premiums under tiles already on the board", () => {
  // Same squares as the centre-star test but nothing is new: 3+1+1 = 5.
  assert.equal(scoreWord(word("CAT", 7, 7, { isNew: false })), 5);
});

test("blanks score zero but still take word premiums", () => {
  // (7,7) DW, C is a blank: (0 + 1 + 1) * 2 = 4.
  assert.equal(scoreWord(word("CAT", 7, 7, { blanks: [0] })), 4);
});

test("scoreMove totals every word formed", () => {
  const first = word("CAT", 6, 3);
  const second = word("DOG", 8, 3);
  assert.equal(scoreMove([first, second], 3), scoreWord(first) + scoreWord(second));
});

test("adds the 50 point bingo for seven tiles placed", () => {
  const played = word("CAT", 6, 3);
  assert.equal(scoreMove([played], 7), scoreWord(played) + 50);
});

test("no bingo for six tiles", () => {
  const played = word("CAT", 6, 3);
  assert.equal(scoreMove([played], 6), scoreWord(played));
});

test("scores an empty move as zero", () => {
  assert.equal(scoreMove([], 0), 0);
});
