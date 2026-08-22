import type { GameView, Placement } from "../src/shared/types.ts";
import { BLANK } from "../src/shared/constants.ts";

export class ClientState {
  view: GameView | null = null;
  pending: Placement[] = [];
  selectedRackIndex: number | null = null;
  /** Local-only rack order, so Shuffle survives a re-render. */
  private rackOrder: string[] | null = null;

  setView(view: GameView): void {
    const previous = this.view;
    this.view = view;

    // Only a real change to the game invalidates a half-built move. Plenty of
    // updates arrive that do not: someone joining, a player dropping or
    // reconnecting, a score refresh. Wiping tiles the player has already
    // arranged on those would be maddening mid-turn.
    const boardMoved = !previous || previous.log.length !== view.log.length;
    const turnChanged = !previous || previous.currentPlayerId !== view.currentPlayerId;
    const rackChanged =
      !previous || [...previous.rack].sort().join("") !== [...view.rack].sort().join("");

    if (boardMoved || turnChanged || rackChanged) {
      this.pending = [];
      this.selectedRackIndex = null;
      this.rackOrder = null;
    }
  }

  get isMyTurn(): boolean {
    return (
      !!this.view &&
      this.view.status === "playing" &&
      this.view.currentPlayerId === this.view.you
    );
  }

  /** The player's rack, honouring any local shuffle. */
  fullRack(): string[] {
    const serverRack = this.view?.rack ?? [];
    if (!this.rackOrder) return [...serverRack];
    // Only trust the local order while it still holds exactly the same tiles.
    const a = [...this.rackOrder].sort().join("");
    const b = [...serverRack].sort().join("");
    return a === b ? [...this.rackOrder] : [...serverRack];
  }

  shuffleRack(): void {
    const rack = this.fullRack();
    for (let i = rack.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const x = rack[i]!;
      const y = rack[j]!;
      rack[i] = y;
      rack[j] = x;
    }
    this.rackOrder = rack;
  }

  pendingAt(row: number, col: number): Placement | undefined {
    return this.pending.find((t) => t.row === row && t.col === col);
  }

  addPending(placement: Placement): void {
    this.pending.push(placement);
  }

  removePendingAt(row: number, col: number): Placement | undefined {
    const i = this.pending.findIndex((t) => t.row === row && t.col === col);
    if (i === -1) return undefined;
    return this.pending.splice(i, 1)[0];
  }

  clearPending(): void {
    this.pending = [];
    this.selectedRackIndex = null;
  }

  /** The rack minus tiles currently sitting unconfirmed on the board. */
  availableRack(): string[] {
    const rack = this.fullRack();
    for (const p of this.pending) {
      const wanted = p.isBlank ? BLANK : p.letter;
      const i = rack.indexOf(wanted);
      if (i !== -1) rack.splice(i, 1);
    }
    return rack;
  }
}
