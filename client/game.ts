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

const boardRoot = document.querySelector<HTMLElement>("#board")!;
const rackRoot = document.querySelector<HTMLElement>("#rack")!;
const panelRoot = document.querySelector<HTMLElement>("#panel")!;
const controlsRoot = document.querySelector<HTMLElement>("#controls")!;
const viewportRoot = document.querySelector<HTMLElement>("#board-viewport")!;
const paneRoot = document.querySelector<HTMLElement>("#board-pane")!;
const zoomHint = document.querySelector<HTMLElement>("#zoom-hint")!;

const state = new ClientState();
const socket = new GameSocket();

// Declared before renderAll so the closure never sees it uninitialised.
const actions: ControlActions = {
  start(): void {
    socket.send({ type: "start" });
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

function renderAll(): void {
  renderBoard(boardRoot, state);
  renderRack(rackRoot, state);
  renderPanel(panelRoot, state);
  if (state.view?.status === "finished") renderResults(panelRoot, state);
  renderControls(controlsRoot, state, actions);
}

socket.on("joined", (message) => {
  if (message.type !== "joined") return;
  state.setView(message.view);
  renderAll();
});

socket.on("state", (message) => {
  if (message.type !== "state") return;
  const previousLogLength = state.view?.log.length ?? 0;
  const wasMyTurn = state.isMyTurn;
  state.setView(message.view);

  const latest = message.view.log[message.view.log.length - 1];
  if (latest && message.view.log.length > previousLogLength && !wasMyTurn) {
    if (latest.kind === "play") {
      showToast(`${latest.playerName} played ${latest.words.join(", ")} for ${latest.score}`, "info");
    } else if (latest.kind === "pass") {
      showToast(`${latest.playerName} passed`, "info");
    }
  }
  renderAll();
});

socket.on("gameOver", (message) => {
  if (message.type !== "gameOver") return;
  state.setView(message.view);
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
  if (session) socket.send({ type: "rejoin", code: session.code, playerId: session.playerId });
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

attachDragAndDrop({
  boardRoot,
  rackRoot,
  state,
  onChange: renderAll,
  panEndedRecently: zoom.panEndedRecently,
});

try {
  await socket.connect();
} catch {
  showToast("Can't reach the server — retrying.");
}
