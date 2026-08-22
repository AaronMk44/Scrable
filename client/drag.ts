import { BLANK } from "../src/shared/constants.ts";
import type { ClientState } from "./state.ts";
import { askForBlankLetter } from "./render.ts";

export interface DragOptions {
  boardRoot: HTMLElement;
  rackRoot: HTMLElement;
  state: ClientState;
  onChange: () => void;
  /** True when the board was just panned, so the click should not place a tile. */
  panEndedRecently?: () => boolean;
}

function squareAt(x: number, y: number): HTMLElement | null {
  const element = document.elementFromPoint(x, y);
  return element?.closest<HTMLElement>("[data-row][data-col]") ?? null;
}

export function attachDragAndDrop(options: DragOptions): void {
  const { boardRoot, rackRoot, state, onChange, panEndedRecently } = options;
  let ghost: HTMLElement | null = null;
  let highlighted: HTMLElement | null = null;

  const clearHighlight = () => {
    highlighted?.classList.remove("ring-2", "ring-white/80");
    highlighted = null;
  };

  const highlight = (square: HTMLElement | null) => {
    if (square === highlighted) return;
    clearHighlight();
    if (square && square.dataset["filled"] === "false") {
      square.classList.add("ring-2", "ring-white/80");
      highlighted = square;
    }
  };

  /** Places `letter` on a square, asking which letter a blank represents first. */
  async function place(letter: string, row: number, col: number): Promise<void> {
    const isBlank = letter === BLANK;
    let played = letter;
    if (isBlank) {
      const chosen = await askForBlankLetter();
      if (!chosen) return;
      played = chosen;
    }
    state.addPending({ row, col, letter: played, isBlank });
    state.selectedRackIndex = null;
    onChange();
  }

  rackRoot.addEventListener("pointerdown", (event: PointerEvent) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-rack-index]");
    if (!tile || !state.isMyTurn) return;
    event.preventDefault();

    const letter = tile.dataset["letter"]!;
    const index = Number(tile.dataset["rackIndex"]);
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    tile.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      // A few pixels of slop keeps a tap from registering as a drag.
      if (!moved && Math.hypot(dx, dy) < 6) return;

      if (!moved) {
        moved = true;
        ghost = tile.cloneNode(true) as HTMLElement;
        ghost.className = `${tile.className} pointer-events-none fixed z-50 opacity-95`;
        ghost.dataset["lifted"] = "true";
        ghost.style.width = `${tile.offsetWidth}px`;
        ghost.style.height = `${tile.offsetHeight}px`;
        document.body.append(ghost);
        tile.style.opacity = "0.25";
      }

      if (ghost) {
        ghost.style.left = `${moveEvent.clientX - ghost.offsetWidth / 2}px`;
        ghost.style.top = `${moveEvent.clientY - ghost.offsetHeight - 8}px`;
      }
      // The ghost sits above the finger, so probe where the finger actually is.
      highlight(squareAt(moveEvent.clientX, moveEvent.clientY));
    };

    const onUp = (upEvent: PointerEvent) => {
      tile.removeEventListener("pointermove", onMove);
      tile.removeEventListener("pointerup", onUp);
      tile.removeEventListener("pointercancel", onUp);
      ghost?.remove();
      ghost = null;
      tile.style.opacity = "";

      const square = moved ? squareAt(upEvent.clientX, upEvent.clientY) : null;
      clearHighlight();

      if (!moved) {
        // A tap selects or deselects the tile for tap-to-place.
        state.selectedRackIndex = state.selectedRackIndex === index ? null : index;
        onChange();
        return;
      }
      if (!square || square.dataset["filled"] !== "false") return;
      void place(letter, Number(square.dataset["row"]), Number(square.dataset["col"]));
    };

    tile.addEventListener("pointermove", onMove);
    tile.addEventListener("pointerup", onUp);
    tile.addEventListener("pointercancel", onUp);
  });

  boardRoot.addEventListener("click", (event) => {
    // A drag that panned the zoomed board must not also drop a tile.
    if (panEndedRecently?.()) return;
    const square = (event.target as HTMLElement).closest<HTMLElement>("[data-row][data-col]");
    if (!square || !state.isMyTurn) return;
    const row = Number(square.dataset["row"]);
    const col = Number(square.dataset["col"]);

    // Clicking a tile you have not submitted yet takes it back.
    if (state.pendingAt(row, col)) {
      state.removePendingAt(row, col);
      onChange();
      return;
    }
    if (state.selectedRackIndex === null) return;
    if (square.dataset["filled"] !== "false") return;
    const letter = state.availableRack()[state.selectedRackIndex];
    if (!letter) return;
    void place(letter, row, col);
  });
}
