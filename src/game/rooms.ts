import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Game } from "./game.ts";
import type { GameSnapshot } from "./game.ts";
import type { Dictionary } from "./dictionary.ts";

// No O/0 or I/1 — codes get read aloud across a room.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;
const DEFAULT_DIR = resolve(import.meta.dirname, "..", "..", "data", "games");
const DAY_MS = 24 * 60 * 60 * 1000;

export function generateCode(taken: Set<string>): string {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
    if (!taken.has(code)) return code;
  }
  throw new Error("Could not generate a free game code.");
}

export class RoomRegistry {
  private games = new Map<string, Game>();
  private dictionary: Dictionary;
  private dir: string;

  constructor(dictionary: Dictionary, dir: string = DEFAULT_DIR) {
    this.dictionary = dictionary;
    this.dir = dir;
  }

  create(): Game {
    const code = generateCode(new Set(this.games.keys()));
    const game = new Game(code, this.dictionary);
    this.games.set(code, game);
    return game;
  }

  get(code: string): Game | undefined {
    return this.games.get(String(code ?? "").toUpperCase().trim());
  }

  codes(): string[] {
    return [...this.games.keys()];
  }

  async save(game: Game): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const path = join(this.dir, `${game.code}.json`);
    // Write to a temp file first so a crash mid-write cannot corrupt the save.
    const temporary = `${path}.tmp`;
    await writeFile(temporary, JSON.stringify(game.toJSON()), "utf8");
    await rm(path, { force: true });
    await rename(temporary, path);
  }

  /** Loads every snapshot on disk. Returns how many games were restored. */
  async restore(): Promise<number> {
    let restored = 0;
    let entries: string[];
    try {
      entries = await readdir(this.dir);
    } catch {
      return 0;
    }

    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      try {
        const raw = await readFile(join(this.dir, entry), "utf8");
        const snapshot = JSON.parse(raw) as GameSnapshot;
        if (!snapshot.code || !Array.isArray(snapshot.players)) continue;
        this.games.set(snapshot.code, Game.fromJSON(snapshot, this.dictionary));
        restored += 1;
      } catch {
        // A corrupt snapshot must never stop the server from starting.
        console.warn(`Skipping unreadable game snapshot: ${entry}`);
      }
    }
    return restored;
  }

  /** Drops finished games older than `maxAgeMs`. Returns how many were removed. */
  async prune(maxAgeMs: number = DAY_MS): Promise<number> {
    const cutoff = Date.now() - maxAgeMs;
    let removed = 0;
    for (const [code, game] of this.games) {
      if (game.status === "finished" && game.updatedAt < cutoff) {
        this.games.delete(code);
        await rm(join(this.dir, `${code}.json`), { force: true });
        removed += 1;
      }
    }
    return removed;
  }
}
