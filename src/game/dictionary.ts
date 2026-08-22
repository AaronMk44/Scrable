import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const DEFAULT_PATH = resolve(
  import.meta.dirname,
  "..",
  "..",
  "data",
  "dictionary.json",
);

export interface Dictionary {
  isValid(word: string): boolean;
  readonly size: number;
}

let cached: Dictionary | null = null;

export async function loadDictionary(path: string = DEFAULT_PATH): Promise<Dictionary> {
  if (cached && path === DEFAULT_PATH) return cached;

  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new Error(
      `Dictionary not found at ${path}.\nRun: npm run fetch-dictionary`,
    );
  }

  const words = JSON.parse(raw) as string[];
  const set = new Set(words);

  const dictionary: Dictionary = {
    isValid(word: string): boolean {
      return set.has(word.toUpperCase());
    },
    size: set.size,
  };

  if (path === DEFAULT_PATH) cached = dictionary;
  return dictionary;
}
