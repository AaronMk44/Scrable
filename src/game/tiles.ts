import { TILE_DISTRIBUTION, TILE_VALUES } from "../shared/constants.ts";

/** Fisher-Yates, in place. `random` is injectable so tests can be deterministic. */
function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = items[i]!;
    const b = items[j]!;
    items[i] = b;
    items[j] = a;
  }
  return items;
}

export function createBag(random: () => number = Math.random): string[] {
  const bag: string[] = [];
  for (const [letter, count] of Object.entries(TILE_DISTRIBUTION)) {
    for (let i = 0; i < count; i++) bag.push(letter);
  }
  return shuffle(bag, random);
}

/** Removes up to `count` tiles from the end of `bag` and returns them. Mutates `bag`. */
export function drawTiles(bag: string[], count: number): string[] {
  return bag.splice(Math.max(0, bag.length - count), Math.min(count, bag.length));
}

export function letterValue(letter: string): number {
  return TILE_VALUES[letter.toUpperCase()] ?? 0;
}
