// Drives two real browsers through a game so we can see it actually works.
// Run the server first (npm start), then: node scripts/playtest.mjs
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BASE ?? "http://localhost:3000";
const SHOTS = "playtest-shots";
await mkdir(SHOTS, { recursive: true });

const errors = [];
function watch(page, who) {
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`[${who}] console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`[${who}] pageerror: ${e.message}`));
}

const browser = await chromium.launch({ channel: "chrome", headless: true });

const ctxA = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const A = await ctxA.newPage();
const B = await ctxB.newPage();
watch(A, "host");
watch(B, "guest");

const step = async (n, label) => console.log(`${n}. ${label}`);

// --- lobby ---------------------------------------------------------------
await A.goto(BASE);
await A.fill("#name", "Aaron");
await A.click("#create");
await A.waitForURL("**/game.html");
await A.waitForSelector("#board [data-row='7'][data-col='7']");
const code = await A.evaluate(() => JSON.parse(localStorage.getItem("scrabble.session")).code);
await step(1, `host created game, code = ${code}`);
await A.screenshot({ path: `${SHOTS}/1-host-lobby.png` });

await B.goto(BASE);
await B.waitForTimeout(900);              // let the socket finish connecting
await B.fill("#name", "Tino");
await B.fill("#code", code);
await B.click("#join");
try {
  await B.waitForURL("**/game.html", { timeout: 8000 });
} catch {
  console.log("   guest #error text:", JSON.stringify((await B.textContent("#error"))?.trim()));
  console.log("   guest url:", B.url());
  await B.screenshot({ path: `${SHOTS}/guest-stuck.png` });
  throw new Error("guest could not join");
}
await B.waitForSelector("#board [data-row='7'][data-col='7']");
await step(2, "guest joined");

// --- start ---------------------------------------------------------------
await A.click("#start");
await A.waitForSelector("#rack [data-rack-index='0']");
await B.waitForSelector("#rack [data-rack-index='0']");
const rackA = await A.$$eval("#rack [data-letter]", (els) => els.map((e) => e.dataset.letter));
const rackB = await B.$$eval("#rack [data-letter]", (els) => els.map((e) => e.dataset.letter));
await step(3, `game started — host rack ${rackA.join("")}, guest rack ${rackB.join("")}`);
await A.screenshot({ path: `${SHOTS}/2-host-board.png`, fullPage: true });

// leak check: can the host see the guest's letters anywhere in the DOM?
const leak = await A.evaluate((letters) => {
  const html = document.body.innerHTML;
  return letters.every((l) => html.includes(`data-letter="${l}"`));
}, rackB);
await step(4, `guest rack visible to host? ${leak ? "LEAK!" : "no"}`);

// --- drag a tile from the rack to the centre star -------------------------
const tile = await A.$("#rack [data-rack-index='0']");
const centre = await A.$("#board [data-row='7'][data-col='7']");
const t = await tile.boundingBox();
const c = await centre.boundingBox();
await A.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
await A.mouse.down();
await A.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 25 });
await A.mouse.up();
await A.waitForTimeout(400);
const dropped = await A.$eval("#board [data-row='7'][data-col='7']", (e) => e.dataset.filled);
await step(5, `dragged a tile onto the centre star — square filled: ${dropped}`);
await A.screenshot({ path: `${SHOTS}/3-tile-dragged.png`, fullPage: true });

// recall it
await A.click("#recall");
await A.waitForTimeout(200);
const afterRecall = await A.$eval("#board [data-row='7'][data-col='7']", (e) => e.dataset.filled);
await step(6, `recall put it back — square filled: ${afterRecall}`);

// --- play a real word by forcing a known rack server-side is not possible
// from the browser, so instead: tap-to-place three tiles and try Play.
await step(7, "tap-to-place check");
await A.click("#rack [data-rack-index='0']");
await A.click("#board [data-row='7'][data-col='7']");
await A.waitForTimeout(300);
const tapped = await A.$eval("#board [data-row='7'][data-col='7']", (e) => e.dataset.filled);
await step(8, `tap-to-place worked: ${tapped}`);

// lay a few more tiles so the screenshots show a populated board
for (const [i, col] of [[0, 8], [1, 9], [2, 10]]) {
  await A.click(`#rack [data-rack-index='0']`);
  await A.click(`#board [data-row='7'][data-col='${col}']`);
  await A.waitForTimeout(120);
}
await A.screenshot({ path: `${SHOTS}/3b-word-laid-out.png`, fullPage: true });

const playDisabled = await A.$eval("#play", (e) => e.disabled);
await step(9, `Play button enabled with a pending tile: ${!playDisabled}`);
await A.click("#play");
await A.waitForTimeout(700);
const toast = (await A.textContent("#toast"))?.trim();
await step(10, `Play result toast: ${toast || "(none — move accepted)"}`);
await A.screenshot({ path: `${SHOTS}/4-after-play.png`, fullPage: true });

// guest sees the turn indicator
const guestPanel = await B.textContent("#panel");
await step(11, `guest panel mentions a turn: ${/turn|to play/i.test(guestPanel)}`);
await B.screenshot({ path: `${SHOTS}/5-guest-view.png`, fullPage: true });

// --- mobile layout --------------------------------------------------------
const ctxM = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
});
const M = await ctxM.newPage();
watch(M, "mobile");
await M.goto(BASE);
await M.waitForTimeout(900);
await M.fill("#name", "Phone");
await M.click("#create");                  // its own game: a started game correctly refuses joins
await M.waitForURL("**/game.html");
await M.waitForSelector("#board [data-row='7'][data-col='7']");
const mCode = await M.evaluate(() => JSON.parse(localStorage.getItem("scrabble.session")).code);

const ctxH = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const H = await ctxH.newPage();
watch(H, "helper");
await H.goto(BASE);
await H.waitForTimeout(900);
await H.fill("#name", "Mate");
await H.fill("#code", mCode);
await H.click("#join");
await H.waitForURL("**/game.html");
await M.click("#start");
await M.waitForSelector("#rack [data-rack-index='0']");
await M.screenshot({ path: `${SHOTS}/6-mobile.png`, fullPage: true });
const boardBox = await (await M.$("#board")).boundingBox();
await step(12, `mobile board fits: ${Math.round(boardBox.width)}px wide in a 390px viewport`);

console.log("\nJS errors:", errors.length ? errors : "none");
console.log(`Screenshots in ${SHOTS}/`);
await browser.close();
