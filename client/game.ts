import { GameSocket, clearSession, loadSession } from "./net.ts";
import { ClientState } from "./state.ts";
import { attachDragAndDrop } from "./drag.ts";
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

attachDragAndDrop({ boardRoot, rackRoot, state, onChange: renderAll });

try {
  await socket.connect();
} catch {
  showToast("Can't reach the server — retrying.");
}
