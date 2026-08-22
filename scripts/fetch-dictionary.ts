import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const SOURCE_URL =
  "https://raw.githubusercontent.com/jesstess/Scrabble/master/scrabble/sowpods.txt";
const OUTPUT = resolve(import.meta.dirname, "..", "data", "dictionary.json");

// Scrabble words are 2-15 letters: shorter cannot be played, longer cannot fit.
const MIN_LENGTH = 2;
const MAX_LENGTH = 15;

async function main(): Promise<void> {
  console.log(`Fetching ${SOURCE_URL} ...`);
  const response = await fetch(SOURCE_URL);
  if (!response.ok) {
    throw new Error(
      `Download failed: ${response.status} ${response.statusText}. ` +
        `Check your connection and retry with: npm run fetch-dictionary`,
    );
  }

  const words = (await response.text())
    .split(/\r?\n/)
    .map((line) => line.trim().toUpperCase())
    .filter(
      (word) =>
        word.length >= MIN_LENGTH &&
        word.length <= MAX_LENGTH &&
        /^[A-Z]+$/.test(word),
    );

  if (words.length < 100_000) {
    throw new Error(
      `Only ${words.length} words parsed — the source format looks wrong. Aborting.`,
    );
  }

  words.sort();
  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, JSON.stringify(words), "utf8");
  console.log(`Wrote ${words.length} words to ${OUTPUT}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
