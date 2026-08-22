import type { ClientMessage, ServerMessage } from "../src/shared/messages.ts";

const SESSION_KEY = "scrabble.session";

export interface StoredSession {
  code: string;
  /** Empty for a spectator, who holds no seat. */
  playerId: string;
  spectator?: boolean;
}

export function saveSession(code: string, playerId: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ code, playerId }));
}

export function saveSpectatorSession(code: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ code, playerId: "", spectator: true }));
}

export function loadSession(): StoredSession | null {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.code) return null;
    if (parsed.spectator) return parsed;
    return parsed.playerId ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

type Handler = (message: ServerMessage) => void;
export type ConnectionStatus = "connecting" | "open" | "closed";

export class GameSocket {
  private socket: WebSocket | null = null;
  private handlers = new Map<string, Handler[]>();
  private statusHandlers: ((status: ConnectionStatus) => void)[] = [];
  private retryDelay = 500;
  private shouldReconnect = true;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private onReopen: (() => void) | null = null;

  /** Called after every successful (re)connection — used to replay `rejoin`. */
  setReopenHandler(handler: () => void): void {
    this.onReopen = handler;
  }

  connect(): Promise<void> {
    this.setStatus("connecting");
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}`);
    this.socket = socket;

    return new Promise((resolve, reject) => {
      socket.addEventListener("open", () => {
        this.retryDelay = 500;
        this.setStatus("open");
        this.onReopen?.();
        resolve();
      });

      socket.addEventListener("message", (event) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        for (const handler of this.handlers.get(message.type) ?? []) {
          handler(message);
        }
      });

      socket.addEventListener("error", () => reject(new Error("Connection failed.")));

      socket.addEventListener("close", () => {
        this.setStatus("closed");
        if (!this.shouldReconnect) return;
        // Back off up to 5s so a downed server does not get hammered. The timer
        // id is kept so close() can cancel a pending retry, and the flag is
        // re-checked on fire in case close() landed after the timer was armed.
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          if (!this.shouldReconnect) return;
          void this.connect().catch(() => {});
        }, this.retryDelay);
        this.retryDelay = Math.min(this.retryDelay * 2, 5000);
      });
    });
  }

  on(type: ServerMessage["type"], handler: Handler): void {
    const existing = this.handlers.get(type) ?? [];
    existing.push(handler);
    this.handlers.set(type, existing);
  }

  onStatusChange(handler: (status: ConnectionStatus) => void): void {
    this.statusHandlers.push(handler);
  }

  /** Returns false if the socket was not open, so callers can tell the user. */
  send(message: ClientMessage): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  close(): void {
    this.shouldReconnect = false;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.socket?.close();
  }

  private setStatus(status: ConnectionStatus): void {
    for (const handler of this.statusHandlers) handler(status);
  }
}
