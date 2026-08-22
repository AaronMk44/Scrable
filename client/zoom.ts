/**
 * Zooming and panning INSIDE the board frame only. The board magnifies within
 * its own fixed-size window; the rack, scoreboard and buttons never move.
 *
 * Gestures: pinch with two fingers, drag with one finger to pan while zoomed,
 * double-tap to zoom in on a spot, or use the +/- buttons.
 */
const MIN_SCALE = 1;
const MAX_SCALE = 4;
const PAN_SLOP = 6;

export interface BoardZoom {
  zoomBy(factor: number, originX?: number, originY?: number): void;
  reset(): void;
  /** True if a pan just finished, so a click should not also place a tile. */
  panEndedRecently(): boolean;
}

export function attachBoardZoom(
  viewport: HTMLElement,
  pane: HTMLElement,
  onChange?: (scale: number) => void,
): BoardZoom {
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let panEndedAt = 0;

  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStartDistance = 0;
  let pinchStartScale = 1;
  let panning = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startPanX = 0;
  let startPanY = 0;
  let lastTapAt = 0;

  function clamp(): void {
    // Keep the board covering its frame: never let empty space show at an edge.
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const overflowX = width * scale - width;
    const overflowY = height * scale - height;
    panX = Math.min(0, Math.max(-overflowX, panX));
    panY = Math.min(0, Math.max(-overflowY, panY));
  }

  function apply(): void {
    clamp();
    pane.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    viewport.dataset["zoomed"] = scale > 1.01 ? "true" : "false";
    onChange?.(scale);
  }

  /** Zooms about a point in viewport coordinates, so that point stays put. */
  function zoomTo(next: number, originX: number, originY: number): void {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    if (clamped === scale) return;
    const rect = viewport.getBoundingClientRect();
    const x = originX - rect.left;
    const y = originY - rect.top;
    // Keep the board point under (x, y) fixed while the scale changes.
    panX = x - ((x - panX) / scale) * clamped;
    panY = y - ((y - panY) / scale) * clamped;
    scale = clamped;
    if (scale === 1) {
      panX = 0;
      panY = 0;
    }
    apply();
  }

  const centre = (): [number, number] => {
    const rect = viewport.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };

  const distance = (): number => {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  viewport.addEventListener("pointerdown", (event: PointerEvent) => {
    // A tile being dragged from the rack owns its own pointer; ignore it here.
    if ((event.target as HTMLElement).closest("[data-rack-index]")) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 2) {
      panning = false;
      pinchStartDistance = distance();
      pinchStartScale = scale;
      return;
    }
    if (pointers.size === 1) {
      panning = scale > 1.01;
      moved = false;
      startX = event.clientX;
      startY = event.clientY;
      startPanX = panX;
      startPanY = panY;
    }
  });

  viewport.addEventListener("pointermove", (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 2 && pinchStartDistance > 0) {
      event.preventDefault();
      const [a, b] = [...pointers.values()];
      const midX = (a!.x + b!.x) / 2;
      const midY = (a!.y + b!.y) / 2;
      zoomTo((distance() / pinchStartDistance) * pinchStartScale, midX, midY);
      return;
    }

    if (!panning) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < PAN_SLOP) return;
    moved = true;
    event.preventDefault();
    panX = startPanX + dx;
    panY = startPanY + dy;
    apply();
  });

  const endPointer = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStartDistance = 0;
    if (panning && moved) panEndedAt = Date.now();
    if (pointers.size === 0) {
      panning = false;
      moved = false;
    }
  };
  viewport.addEventListener("pointerup", endPointer);
  viewport.addEventListener("pointercancel", endPointer);

  // Double-tap / double-click to zoom in on a spot, again to zoom back out.
  viewport.addEventListener("click", (event) => {
    const now = Date.now();
    const isDouble = now - lastTapAt < 300;
    lastTapAt = now;
    if (!isDouble) return;
    if (scale > 1.01) reset();
    else zoomTo(2.5, event.clientX, event.clientY);
  });

  // Trackpad pinch and ctrl+wheel on a laptop.
  viewport.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomTo(scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12), event.clientX, event.clientY);
    },
    { passive: false },
  );

  function reset(): void {
    scale = 1;
    panX = 0;
    panY = 0;
    apply();
  }

  apply();

  return {
    zoomBy(factor, originX, originY) {
      const [cx, cy] = centre();
      zoomTo(scale * factor, originX ?? cx, originY ?? cy);
    },
    reset,
    panEndedRecently: () => Date.now() - panEndedAt < 250,
  };
}
