import { createServer } from "node:http";
import { resolve } from "node:path";
import { loadDictionary } from "./game/dictionary.ts";
import { RoomRegistry } from "./game/rooms.ts";
import { lanAddresses, serveStatic } from "./net/static.ts";
import { attachSocketServer } from "./net/socket.ts";

// Number("abc") is NaN and Number("") is 0; listen() on either silently binds a
// random port, which looks like a working server on an address nobody was told
// about. An empty PORT means "unset"; port 0 is never what a LAN host wants.
const rawPort = process.env.PORT?.trim();
const requestedPort = rawPort ? Number(rawPort) : 3000;
const PORT =
  Number.isInteger(requestedPort) && requestedPort >= 1 && requestedPort <= 65535
    ? requestedPort
    : 3000;
if (PORT !== requestedPort) {
  console.warn(`Ignoring invalid PORT "${process.env.PORT}" — using ${PORT}.`);
}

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
    // Defence in depth: no throw inside the static handler may ever surface as
    // an unhandled rejection, which Node 24 treats as fatal.
    handler(req, res).catch((error: unknown) => {
      console.error("Request failed:", error);
      if (res.writableEnded) return;
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      }
      res.end("Internal server error");
    });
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
