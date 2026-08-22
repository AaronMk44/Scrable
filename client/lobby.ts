import { GameSocket, clearSession, loadSession, saveSession, saveSpectatorSession } from "./net.ts";

const nameInput = document.querySelector<HTMLInputElement>("#name")!;
const codeInput = document.querySelector<HTMLInputElement>("#code")!;
const createButton = document.querySelector<HTMLButtonElement>("#create")!;
const joinButton = document.querySelector<HTMLButtonElement>("#join")!;
const errorText = document.querySelector<HTMLParagraphElement>("#error")!;

const NAME_KEY = "scrabble.name";
nameInput.value = localStorage.getItem(NAME_KEY) ?? "";

const socket = new GameSocket();

function showError(message: string): void {
  errorText.textContent = message;
}

function requireName(): string | null {
  const name = nameInput.value.trim();
  if (!name) {
    showError("Enter your name first.");
    nameInput.focus();
    return null;
  }
  localStorage.setItem(NAME_KEY, name);
  return name;
}

// Registered before connect() so a recovered connection always clears a stale
// "can't reach the server" notice.
socket.onStatusChange((status) => {
  if (status === "open") showError("");
});

socket.on("joined", (message) => {
  if (message.type !== "joined") return;
  saveSession(message.code, message.playerId);
  location.href = "/game.html";
});

socket.on("error", (message) => {
  if (message.type === "error") showError(message.message);
});

createButton.addEventListener("click", () => {
  const name = requireName();
  if (!name) return;
  showError("");
  if (!socket.send({ type: "create", name })) {
    showError("Not connected — retrying.");
  }
});

joinButton.addEventListener("click", () => {
  const name = requireName();
  if (!name) return;
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    showError("A game code is four characters.");
    return;
  }
  showError("");
  if (!socket.send({ type: "join", code, name })) {
    showError("Not connected — retrying.");
  }
});

const watchButton = document.querySelector<HTMLButtonElement>("#watch")!;
watchButton.addEventListener("click", () => {
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    showError("Enter the game code you want to watch.");
    codeInput.focus();
    return;
  }
  showError("");
  // A spectator needs no name and takes no seat.
  saveSpectatorSession(code);
  location.href = "/game.html";
});

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase();
});

codeInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") joinButton.click();
});

// Top-level await is fine here because the script is an ES module. A failed
// first connection must not abort the module — GameSocket retries on its own,
// and the resume controls below still need to render.
try {
  await socket.connect();
} catch {
  showError("Can't reach the server — retrying.");
}

// If a previous game is still running, offer to walk straight back into it.
const session = loadSession();
if (session) {
  const resume = document.createElement("button");
  resume.textContent = `Rejoin game ${session.code}`;
  resume.className = "btn-secondary w-full py-3";
  resume.addEventListener("click", () => {
    location.href = "/game.html";
  });

  const forget = document.createElement("button");
  forget.textContent = "Forget it";
  forget.className = "w-full text-xs text-board/70 underline";
  forget.addEventListener("click", () => {
    clearSession();
    resume.remove();
    forget.remove();
  });

  // Prepend in reverse so the primary action ends up above the secondary one.
  createButton.parentElement?.prepend(forget);
  createButton.parentElement?.prepend(resume);
}
