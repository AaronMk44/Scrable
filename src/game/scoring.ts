import { premiumAt } from "./board.ts";
import { letterValue } from "./tiles.ts";
import { BINGO_BONUS, RACK_SIZE } from "../shared/constants.ts";
import type { FormedWord } from "./words.ts";

export function scoreWord(word: FormedWord): number {
  let total = 0;
  let multiplier = 1;

  for (const tile of word.tiles) {
    // A blank always contributes zero, whatever letter it stands for.
    const base = tile.isBlank ? 0 : letterValue(tile.letter);
    // Premium squares only count on the turn a tile first covers them.
    const premium = tile.isNew ? premiumAt(tile.row, tile.col) : null;

    switch (premium) {
      case "DL":
        total += base * 2;
        break;
      case "TL":
        total += base * 3;
        break;
      case "DW":
        total += base;
        multiplier *= 2;
        break;
      case "TW":
        total += base;
        multiplier *= 3;
        break;
      default:
        total += base;
    }
  }

  return total * multiplier;
}

export function scoreMove(words: FormedWord[], tilesPlaced: number): number {
  const total = words.reduce((sum, word) => sum + scoreWord(word), 0);
  return tilesPlaced >= RACK_SIZE ? total + BINGO_BONUS : total;
}
