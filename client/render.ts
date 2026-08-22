import { PREMIUMS } from "../src/game/board.ts";
import {
  BOARD_SIZE,
  CENTRE,
  DEFAULT_TURN_SECONDS,
  TILE_VALUES,
  TURN_SECONDS_OPTIONS,
} from "../src/shared/constants.ts";
import type { Premium } from "../src/shared/types.ts";
import type { ClientState } from "./state.ts";

const PREMIUM_STYLE: Record<NonNullable<Premium>, string> = {
  TW: "bg-tw text-white",
  DW: "bg-dw text-felt-900",
  TL: "bg-tl text-white",
  DL: "bg-dl text-felt-900",
};

const PREMIUM_LABEL: Record<NonNullable<Premium>, string> = {
  TW: "TRIPLE<br>WORD",
  DW: "DOUBLE<br>WORD",
  TL: "TRIPLE<br>LETTER",
  DL: "DOUBLE<br>LETTER",
};

export function letterScore(letter: string): number {
  return TILE_VALUES[letter.toUpperCase()] ?? 0;
}

export function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function tileHtml(letter: string, isBlank: boolean, extra = ""): string {
  const pip = isBlank ? "" : `<span class="tile-pip">${letterScore(letter) || ""}</span>`;
  return `<span class="tile-face h-full w-full text-[clamp(9px,2.6vw,22px)] ${extra}"
    ${isBlank ? 'data-blank="true"' : ""}>${escapeHtml(letter)}${pip}</span>`;
}

export function renderBoard(root: HTMLElement, state: ClientState): void {
  const view = state.view;
  if (!view) return;

  const cells: string[] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const premium = PREMIUMS[row]![col]!;
      const placed = view.grid[row]?.[col] ?? null;
      const pending = state.pendingAt(row, col);

      const base =
        "relative flex items-center justify-center rounded-[2px] " +
        "text-[clamp(4px,0.85vw,7px)] font-bold leading-[1.05] text-center";
      const bg = placed || pending
        ? ""
        : premium
          ? PREMIUM_STYLE[premium]
          : "bg-board/85 text-felt-900";

      let inner = "";
      if (placed) {
        inner = tileHtml(placed.letter, placed.isBlank);
      } else if (pending) {
        inner = tileHtml(pending.letter, pending.isBlank, "ring-2 ring-white/70");
      } else if (row === CENTRE && col === CENTRE) {
        inner = `<span class="text-[1.9em] leading-none">&#9733;</span>`;
      } else if (premium) {
        inner = `<span class="px-[1px] opacity-95">${PREMIUM_LABEL[premium]}</span>`;
      }

      cells.push(
        `<div class="${base} ${bg}" data-row="${row}" data-col="${col}" ` +
          `data-filled="${placed || pending ? "true" : "false"}">${inner}</div>`,
      );
    }
  }
  root.innerHTML = cells.join("");
}

export function renderRack(root: HTMLElement, state: ClientState): void {
  const rack = state.availableRack();
  if (rack.length === 0) {
    // In the lobby an empty rack is normal, so say why rather than "No tiles".
    const waiting = state.view?.status === "lobby";
    root.innerHTML = `<span class="py-3 text-sm text-board/45">${
      waiting ? "Tiles are dealt when the game starts" : "No tiles left"
    }</span>`;
    return;
  }
  root.innerHTML = rack
    .map((letter, index) => {
      const selected = state.selectedRackIndex === index ? "ring-2 ring-white" : "";
      const pip = letter === "?" ? "" : `<span class="tile-pip">${letterScore(letter) || ""}</span>`;
      const face = letter === "?" ? "&nbsp;" : escapeHtml(letter);
      return `<button type="button" data-rack-index="${index}" data-letter="${escapeHtml(letter)}"
        class="tile-face h-11 w-11 text-xl sm:h-14 sm:w-14 sm:text-2xl touch-none ${selected}"
        >${face}${pip}</button>`;
    })
    .join("");
}

export function renderPanel(
  root: HTMLElement,
  state: ClientState,
  spectating = false,
): void {
  const view = state.view;
  if (!view) return;

  const players = view.players
    .map((p) => {
      const current = p.id === view.currentPlayerId;
      const you = p.id === view.you;
      return `<li class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2
        ${current ? "bg-board/15 ring-1 ring-board/30" : ""}">
        <span class="flex min-w-0 items-center gap-1.5">
          <span class="w-3 shrink-0">${current ? "&#9656;" : ""}</span>
          <span class="truncate ${p.connected ? "" : "opacity-40 line-through"}">${escapeHtml(p.name)}</span>
          ${you ? '<span class="shrink-0 text-[10px] uppercase tracking-wider opacity-60">you</span>' : ""}
          ${p.isHost ? '<span class="shrink-0 text-[10px] uppercase tracking-wider opacity-45">host</span>' : ""}
        </span>
        <span class="flex shrink-0 items-baseline gap-2">
          ${
            // A watcher cannot see anyone's letters, so show how many they hold.
            spectating && view.status === "playing"
              ? `<span class="text-[11px] opacity-45">${p.tileCount} tiles</span>`
              : ""
          }
          <span class="font-tile text-lg font-bold tabular-nums">${p.score}</span>
        </span>
      </li>`;
    })
    .join("");

  const log = view.log
    .slice()
    .reverse()
    .slice(0, 25)
    .map((e) => {
      const detail =
        e.kind === "play"
          ? `${escapeHtml(e.words.join(", "))} <span class="opacity-60">+${e.score}</span>`
          : e.kind === "pass"
            ? '<span class="opacity-55">passed</span>'
            : e.kind === "timeout"
              ? '<span class="opacity-55">ran out of time</span>'
              : '<span class="opacity-55">swapped tiles</span>';
      return `<li class="flex justify-between gap-2 py-1 text-sm">
        <span class="shrink-0 truncate opacity-65">${escapeHtml(e.playerName)}</span>
        <span class="text-right">${detail}</span>
      </li>`;
    })
    .join("");

  const turnLine =
    view.status === "lobby"
      ? "Waiting to start"
      : view.status === "finished"
        ? "Game over"
        : !spectating && state.isMyTurn
          ? "Your turn"
          : `${escapeHtml(view.players.find((p) => p.id === view.currentPlayerId)?.name ?? "")} to play`;

  const watchingBadge = spectating
    ? '<p class="mb-3 text-center text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-board/45">Watching</p>'
    : "";

  root.innerHTML = `
    <div class="panel p-4">
      ${watchingBadge}
      <div class="mb-3 flex items-baseline justify-between gap-2">
        <span class="text-[0.7rem] font-semibold uppercase tracking-[0.2em] opacity-55">Game code</span>
        <span class="font-tile text-2xl font-bold tracking-[0.25em]">${escapeHtml(view.code)}</span>
      </div>
      <div class="mb-3 flex items-baseline justify-between gap-2">
        <p class="text-sm ${!spectating && state.isMyTurn ? "text-board" : "opacity-65"}">${turnLine}</p>
        <span id="turn-clock" class="font-tile text-lg font-bold tabular-nums"></span>
      </div>
      <ul class="space-y-1">${players}</ul>
      <p class="mt-3 border-t border-white/10 pt-3 text-sm opacity-60">
        ${view.tilesInBag} tiles left in the bag
      </p>
    </div>
    <div class="panel p-4">
      <h2 class="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.2em] opacity-55">Moves</h2>
      <ul class="divide-y divide-white/5">
        ${log || '<li class="py-2 text-sm opacity-40">No moves yet.</li>'}
      </ul>
    </div>`;
}

export function renderResults(root: HTMLElement, state: ClientState): void {
  const results = state.view?.results;
  if (!results) return;
  const ranked = [...results].sort((a, b) => b.finalScore - a.finalScore);
  const best = ranked[0]!.finalScore;

  root.insertAdjacentHTML(
    "afterbegin",
    `<div class="panel bg-board p-4 text-felt-900">
      <h2 class="mb-3 font-tile text-2xl font-bold">Final scores</h2>
      <ul class="space-y-1.5">
        ${ranked
          .map(
            (r) => `<li class="flex items-baseline justify-between gap-2 ${r.finalScore === best ? "font-bold" : ""}">
              <span class="truncate">${escapeHtml(r.name)}${r.finalScore === best ? " &#127942;" : ""}</span>
              <span class="tabular-nums">${r.score}
                <span class="text-xs opacity-60">${r.adjustment >= 0 ? "+" : ""}${r.adjustment}</span>
                = <span class="font-tile text-lg">${r.finalScore}</span>
              </span>
            </li>`,
          )
          .join("")}
      </ul>
    </div>`,
  );
}

export interface ControlActions {
  /** `turnSeconds` is null when the host left the timer off. */
  start(turnSeconds: number | null): void;
  play(): void;
  pass(): void;
  exchange(): void;
  shuffle(): void;
  recall(): void;
}

const PRIMARY = "btn-primary !w-auto";
const SECONDARY = "btn-secondary !w-auto";

export function renderControls(
  root: HTMLElement,
  state: ClientState,
  actions: ControlActions,
): void {
  const view = state.view;
  if (!view) return;

  if (view.status === "lobby") {
    const isHost = view.players.find((p) => p.id === view.you)?.isHost;
    const enough = view.players.length >= 2;
    const options = TURN_SECONDS_OPTIONS.map(
      (secs) =>
        `<option value="${secs}" ${secs === DEFAULT_TURN_SECONDS ? "selected" : ""}>${
          secs < 60 ? `${secs} sec` : `${secs / 60} min`
        }</option>`,
    ).join("");

    root.innerHTML = isHost
      ? `<div class="flex w-full flex-col items-center gap-3">
           <label class="flex items-center gap-2 text-sm">
             <input type="checkbox" id="timer-on" class="h-4 w-4 accent-[var(--color-board)]" />
             <span>Turn timer</span>
           </label>
           <select id="timer-secs" class="field !w-auto px-3 py-1.5 text-sm" disabled>${options}</select>
           <button type="button" id="start" class="${PRIMARY}" ${enough ? "" : "disabled"}>
             ${enough ? "Start game" : "Waiting for players…"}</button>
           <p class="text-center text-sm opacity-60">
             Tell everyone the code <strong class="font-tile tracking-[0.2em]">${escapeHtml(view.code)}</strong></p>
         </div>`
      : `<p class="text-sm opacity-65">Waiting for the host to start…</p>
         <p class="w-full text-center text-sm opacity-45">Code
           <strong class="font-tile tracking-[0.2em]">${escapeHtml(view.code)}</strong></p>`;

    const toggle = root.querySelector<HTMLInputElement>("#timer-on");
    const secs = root.querySelector<HTMLSelectElement>("#timer-secs");
    toggle?.addEventListener("change", () => {
      if (secs) secs.disabled = !toggle.checked;
    });
    root.querySelector("#start")?.addEventListener("click", () => {
      actions.start(toggle?.checked ? Number(secs?.value ?? DEFAULT_TURN_SECONDS) : null);
    });
    return;
  }

  if (view.status === "finished") {
    root.innerHTML = `<a href="/" class="${SECONDARY} inline-block text-center">Back to the lobby</a>`;
    return;
  }

  const mine = state.isMyTurn;
  const hasPending = state.pending.length > 0;
  root.innerHTML = `
    <button type="button" id="play" class="${PRIMARY}" ${mine && hasPending ? "" : "disabled"}>Play</button>
    <button type="button" id="recall" class="${SECONDARY}" ${hasPending ? "" : "disabled"}>Recall</button>
    <button type="button" id="shuffle" class="${SECONDARY}">Shuffle</button>
    <button type="button" id="exchange" class="${SECONDARY}" ${mine && !hasPending ? "" : "disabled"}>Swap</button>
    <button type="button" id="pass" class="${SECONDARY}" ${mine ? "" : "disabled"}>Pass</button>`;

  root.querySelector("#play")?.addEventListener("click", actions.play);
  root.querySelector("#recall")?.addEventListener("click", actions.recall);
  root.querySelector("#shuffle")?.addEventListener("click", actions.shuffle);
  root.querySelector("#exchange")?.addEventListener("click", actions.exchange);
  root.querySelector("#pass")?.addEventListener("click", actions.pass);
}

export function renderConnectionBanner(status: "connecting" | "open" | "closed"): void {
  document.querySelector("#connection")?.remove();
  if (status === "open") return;
  const banner = document.createElement("div");
  banner.id = "connection";
  banner.className =
    "fixed inset-x-0 bottom-0 z-40 bg-tw px-4 py-2 text-center text-sm text-white";
  banner.textContent =
    status === "connecting" ? "Connecting…" : "Connection lost — reconnecting…";
  document.body.append(banner);
}

let toastTimer: number | undefined;

export function showToast(message: string, tone: "error" | "info" = "error"): void {
  const root = document.querySelector<HTMLElement>("#toast");
  if (!root) return;
  const colour = tone === "error" ? "bg-tw text-white" : "bg-board text-felt-900";
  root.innerHTML = `<div class="max-w-md rounded-lg ${colour} px-4 py-2 text-center text-sm font-medium shadow-lg">${escapeHtml(message)}</div>`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    root.innerHTML = "";
  }, 3800);
}

/** Blank-tile letter picker. Resolves to a letter, or null if cancelled. */
export function askForBlankLetter(): Promise<string | null> {
  const modal = document.querySelector<HTMLElement>("#modal")!;
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  modal.innerHTML = `
    <div class="panel w-full max-w-sm p-5">
      <h2 class="mb-3 text-center text-[0.7rem] font-semibold uppercase tracking-[0.2em] opacity-60">
        What letter is your blank?</h2>
      <div class="grid grid-cols-6 gap-1.5">
        ${[...letters]
          .map((l) => `<button type="button" data-letter="${l}" class="tile-face h-10 text-lg">${l}</button>`)
          .join("")}
      </div>
      <button type="button" data-cancel class="mt-4 w-full py-2 text-sm underline opacity-60">Cancel</button>
    </div>`;
  modal.classList.remove("hidden");
  modal.classList.add("flex");

  return new Promise((resolve) => {
    const finish = (value: string | null) => {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      modal.innerHTML = "";
      modal.removeEventListener("click", onClick);
      resolve(value);
    };
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (target === modal || target.hasAttribute("data-cancel")) return finish(null);
      const letter = target.closest<HTMLElement>("[data-letter]")?.dataset["letter"];
      if (letter) finish(letter);
    }
    modal.addEventListener("click", onClick);
  });
}

/** Lets the player pick which rack tiles to swap. Resolves to [] if cancelled. */
export function askForExchange(rack: string[]): Promise<string[]> {
  const modal = document.querySelector<HTMLElement>("#modal")!;
  const chosen = new Set<number>();

  const draw = () => {
    modal.innerHTML = `
      <div class="panel w-full max-w-sm p-5">
        <h2 class="mb-3 text-center text-[0.7rem] font-semibold uppercase tracking-[0.2em] opacity-60">
          Pick tiles to swap</h2>
        <div class="flex flex-wrap justify-center gap-2">
          ${rack
            .map(
              (l, i) =>
                `<button type="button" data-index="${i}" class="tile-face h-12 w-12 text-xl ${
                  chosen.has(i) ? "ring-2 ring-white opacity-60" : ""
                }">${l === "?" ? "&nbsp;" : escapeHtml(l)}</button>`,
            )
            .join("")}
        </div>
        <div class="mt-4 flex gap-2">
          <button type="button" data-confirm class="btn-primary flex-1" ${chosen.size ? "" : "disabled"}>
            Swap ${chosen.size || ""}</button>
          <button type="button" data-cancel class="btn-secondary !w-auto">Cancel</button>
        </div>
      </div>`;
  };

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  draw();

  return new Promise((resolve) => {
    const finish = (letters: string[]) => {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      modal.innerHTML = "";
      modal.removeEventListener("click", onClick);
      resolve(letters);
    };
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (target === modal || target.hasAttribute("data-cancel")) return finish([]);
      if (target.closest("[data-confirm]")) {
        return finish([...chosen].map((i) => rack[i]!));
      }
      const raw = target.closest<HTMLElement>("[data-index]")?.dataset["index"];
      if (raw !== undefined) {
        const i = Number(raw);
        if (chosen.has(i)) chosen.delete(i);
        else chosen.add(i);
        draw();
      }
    }
    modal.addEventListener("click", onClick);
  });
}
