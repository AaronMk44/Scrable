import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { networkInterfaces } from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export function contentTypeFor(path: string): string {
  return TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
}

export function serveStatic(root: string) {
  const base = resolve(root);

  return async function handle(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    let pathname: string;
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      pathname = decodeURIComponent(url.pathname);
    } catch {
      // A malformed escape sequence (`/%`) makes decodeURIComponent throw a
      // URIError. That is a client error, not a missing file — and it must never
      // escape this handler, or it becomes an unhandled rejection that kills the
      // process for every player on the LAN.
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("Bad request");
      return;
    }
    if (pathname.endsWith("/")) pathname += "index.html";

    const target = resolve(join(base, normalize(pathname)));
    // Reject anything that resolves outside the served directory.
    if (target !== base && !target.startsWith(base + sep)) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    try {
      const body = await readFile(target);
      res.writeHead(200, {
        "content-type": contentTypeFor(target),
        "cache-control": "no-cache",
      });
      res.end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
  };
}

/** Non-internal IPv4 addresses — the ones other players can actually reach. */
export function lanAddresses(): string[] {
  const found: string[] = [];
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === "IPv4" && !address.internal) found.push(address.address);
    }
  }
  return found;
}
