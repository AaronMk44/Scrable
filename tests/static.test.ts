import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contentTypeFor, serveStatic } from "../src/net/static.ts";

test("maps extensions to content types", () => {
  assert.match(contentTypeFor("a.html"), /text\/html/);
  assert.match(contentTypeFor("a.js"), /javascript/);
  assert.match(contentTypeFor("a.css"), /text\/css/);
  assert.match(contentTypeFor("a.json"), /application\/json/);
  assert.equal(contentTypeFor("a.bin"), "application/octet-stream");
});

async function withServer(
  run: (base: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "static-"));
  await writeFile(join(root, "index.html"), "<h1>hello</h1>", "utf8");
  await mkdir(join(root, "js"), { recursive: true });
  await writeFile(join(root, "js", "app.js"), "export const x = 1;", "utf8");

  const handler = serveStatic(root);
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test("serves index.html at the root", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await response.text(), /hello/);
  });
});

test("serves nested files with the right type", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/js/app.js`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /javascript/);
  });
});

test("returns 404 for a missing file", async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/nope.txt`)).status, 404);
  });
});

test("returns 400 for a malformed URL and stays alive", async () => {
  await withServer(async (base) => {
    // `%` is not a valid escape sequence: decodeURIComponent throws URIError.
    const bad = await fetch(`${base}/%`);
    assert.equal(bad.status, 400);

    // The handler must not have rejected — an unhandled rejection would take
    // the whole process down. Prove the server is still serving.
    const good = await fetch(`${base}/`);
    assert.equal(good.status, 200);
    assert.match(await good.text(), /hello/);
  });
});

test("refuses to escape the root directory", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/../../package.json`);
    assert.ok(response.status === 403 || response.status === 404);
  });
});
