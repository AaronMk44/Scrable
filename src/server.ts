import { createServer } from "node:http";
import { resolve } from "node:path";
import { loadDictionary } from "./game/dictionary.ts";
import { RoomRegistry } from "./game/rooms.ts";
import { lanAddresses, serveStatic } from "./net/static.ts";
import { attachSocketServer } from "./net/socket.ts";

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = resolve(import.meta.dirname, "..", "public");

async function main(): Promise<void> {
  const dictionary = await loadDictionary();
  console.log(`Dictionary loaded: ${dictionary.size.toLocaleString()} words`);

  const registry = new RoomRegistry(dictionary);
  const restored = await registry.restore();
  if (restored > 0) console.log(`Restored ${restored} saved game(s)`);
  await registry.prune();

  const handler = serveStatic(PUBLIC_DIR);
  const server = createServer((req, res) => {
    void handler(req, res);
  });

  attachSocketServer(server, registry);

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(
        `Port ${PORT} is already in use. Try: PORT=3001 npm start`,
      );
      process.exit(1);
    }
    throw error;
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log("\n  LAN Scrabble is running.\n");
    console.log(`  On this machine:  http://localhost:${PORT}`);
    for (const address of lanAddresses()) {
      console.log(`  Other players:    http://${address}:${PORT}`);
    }
    console.log("");
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
