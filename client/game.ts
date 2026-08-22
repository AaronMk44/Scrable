import { GameSocket, clearSession, loadSession } from "./net.ts";
import { ClientState } from "./state.ts";
import { attachDragAndDrop } from "./drag.ts";
import { attachBoardZoom } from "./zoom.ts";
import {
  askForExchange,
  renderBoard,
  renderConnectionBanner,
  renderControls,
  renderPanel,
  renderRack,
  renderResults,
  showToast,
  type ControlActions,
} from "./render.ts";

const session = loadSession();
if (!session) location.replace("/");
const spectating = !!session?.spectator;

const boardRoot = document.querySelector<HTMLElement>("#board")!;
const rackRoot = document.querySelector<HTMLElement>("#rack")!;
const panelRoot = document.querySelector<HTMLElement>("#panel")!;
const controlsRoot = document.querySelector<HTMLElement>("#controls")!;
const viewportRoot = document.querySelector<HTMLElement>("#board-viewport")!;
const paneRoot = document.querySelector<HTMLElement>("#board-pane")!;
const zoomHint = document.querySelector<HTMLElement>("#zoom-hint")!;

if (spectating) {
  // A big-screen watcher has no tiles and no buttons, so give the board the room.
  document.body.dataset["spectating"] = "true";
  rackRoot.remove();
  controlsRoot.remove();
  viewportRoot.classList.remove("max-w-[min(94vw,min(74vh,640px))]");
  viewportRoot.classList.add("max-w-[min(96vw,min(93vh,1400px))]");
  // The page wrapper caps at 1280px, which would hold the board to ~844px on a
  // 1080p screen. A watch-only screen has no rack to fit, so let it fill.
  viewportRoot.closest(".max-w-7xl")?.classList.remove("max-w-7xl");
}

const state = new ClientState();
const socket = new GameSocket();

// Declared before renderAll so the closure never sees it uninitialised.
const actions: ControlActions = {
  start(turnSeconds: number | null): void {
    socket.send({ type: "start", turnSeconds });
  },
  play(): void {
    if (state.pending.length === 0) return;
    socket.send({ type: "place", tiles: state.pending });
  },
  pass(): void {
    socket.send({ type: "pass" });
  },
  exchange(): void {
    void askForExchange(state.availableRack()).then((letters) => {
      if (letters.length > 0) socket.send({ type: "exchange", letters });
    });
  },
  shuffle(): void {
    state.shuffleRack();
    renderAll();
  },
  recall(): void {
    state.clearPending();
    renderAll();
  },
};

// The clock ticks locally between server updates. It rewrites one text node,
// never the board, so a countdown can never disturb a tile you are dragging.
let clockDeadline: number | null = null;

function paintClock(): void {
  const el = document.querySelector<HTMLElement>("#turn-clock");
  if (!el) return;
  if (clockDeadline === null || state.view?.status !== "playing") {
    el.textContent = "";
    return;
  }
  const left = Math.max(0, Math.ceil((clockDeadline - Date.now()) / 1000));
  const minutes = Math.floor(left / 60);
  const seconds = left % 60;
  el.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
  const urgent = left <= 10;
  el.classList.toggle("text-tw", urgent);
  el.classList.toggle("animate-pulse", urgent);
}

function syncClock(): void {
  const left = state.view?.turnSecondsLeft ?? null;
  clockDeadline = left === null ? null : Date.now() + left * 1000;
  paintClock();
}

window.setInterval(paintClock, 250);

function renderAll(): void {
  renderBoard(boardRoot, state);
  renderPanel(panelRoot, state, spectating);
  paintClock();
  if (state.view?.status === "finished") renderResults(panelRoot, state);
  if (spectating) return;
  renderRack(rackRoot, state);
  renderControls(controlsRoot, state, actions);
}

socket.on("watching", (message) => {
  if (message.type !== "watching") return;
  state.setView(message.view);
  syncClock();
  renderAll();
});

socket.on("joined", (message) => {
  if (message.type !== "joined") return;
  state.setView(message.view);
  syncClock();
  renderAll();
});

socket.on("state", (message) => {
  if (message.type !== "state") return;
  const previousLogLength = state.view?.log.length ?? 0;
  const wasMyTurn = state.isMyTurn;
  state.setView(message.view);

  syncClock();
  const latest = message.view.log[message.view.log.length - 1];
  if (latest && message.view.log.length > previousLogLength && !wasMyTurn) {
    if (latest.kind === "play") {
      showToast(`${latest.playerName} played ${latest.words.join(", ")} for ${latest.score}`, "info");
    } else if (latest.kind === "pass") {
      showToast(`${latest.playerName} passed`, "info");
    } else if (latest.kind === "timeout") {
      showToast(`${latest.playerName} ran out of time`, "info");
    }
  }
  renderAll();
});

socket.on("gameOver", (message) => {
  if (message.type !== "gameOver") return;
  state.setView(message.view);
  syncClock();
  renderAll();
  showToast("Game over", "info");
});

socket.on("error", (message) => {
  if (message.type !== "error") return;
  if (/no longer|no game|no longer in this game/i.test(message.message)) {
    clearSession();
    location.replace("/");
    return;
  }
  // A rejected move never touched the board, so put the tiles back.
  state.clearPending();
  renderAll();
  showToast(message.message);
});

socket.onStatusChange(renderConnectionBanner);

// Replay `rejoin` after every connection, including automatic retries.
socket.setReopenHandler(() => {
  if (!session) return;
  if (spectating) socket.send({ type: "watch", code: session.code });
  else socket.send({ type: "rejoin", code: session.code, playerId: session.playerId });
});

let hintTimer: number | undefined;
const zoom = attachBoardZoom(viewportRoot, paneRoot, (scale) => {
  const zoomed = scale > 1.01;
  // Show the pan hint briefly on zoom, then get out of the way.
  zoomHint.classList.toggle("hidden", !zoomed);
  window.clearTimeout(hintTimer);
  if (zoomed) hintTimer = window.setTimeout(() => zoomHint.classList.add("hidden"), 2200);
  document.querySelector<HTMLButtonElement>("#zoom-out")!.disabled = !zoomed;
  document.querySelector<HTMLButtonElement>("#zoom-reset")!.disabled = !zoomed;
  document.querySelector<HTMLButtonElement>("#zoom-in")!.disabled = scale >= 3.99;
});

document.querySelector("#zoom-in")!.addEventListener("click", () => zoom.zoomBy(1.5));
document.querySelector("#zoom-out")!.addEventListener("click", () => zoom.zoomBy(1 / 1.5));
document.querySelector("#zoom-reset")!.addEventListener("click", () => zoom.reset());

if (!spectating) {
  attachDragAndDrop({
    boardRoot,
    rackRoot,
    state,
    onChange: renderAll,
    panEndedRecently: zoom.panEndedRecently,
  });
}

try {
  await socket.connect();
} catch {
  showToast("Can't reach the server — retrying.");
}
