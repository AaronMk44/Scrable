import { WebSocketServer, type WebSocket } from "ws";
import type { Server as HttpServer } from "node:http";
import type { RoomRegistry } from "../game/rooms.ts";
import type { Game } from "../game/game.ts";
import type { ClientMessage, ServerMessage } from "../shared/messages.ts";

interface Session {
  code: string | null;
  playerId: string | null;
  /** A spectator watches a game without holding a seat or seeing any rack. */
  spectator: boolean;
}

export function attachSocketServer(
  server: HttpServer,
  registry: RoomRegistry,
): WebSocketServer {
  const wss = new WebSocketServer({ server });
  const sessions = new Map<WebSocket, Session>();

  const send = (socket: WebSocket, message: ServerMessage): void => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };

  const fail = (socket: WebSocket, message: string): void => {
    send(socket, { type: "error", message });
  };

  /** Sends every connected player in `game` their own private view. */
  const broadcast = (game: Game): void => {
    const finished = game.status === "finished";
    for (const [socket, session] of sessions) {
      if (session.code !== game.code) continue;
      if (!session.playerId && !session.spectator) continue;
      send(socket, {
        type: finished ? "gameOver" : "state",
        // A spectator has no player id, so viewFor returns an empty rack and
        // every player as a tile count only. Nobody's letters are exposed.
        view: game.viewFor(session.playerId ?? ""),
      });
    }
  };

  const persist = (game: Game): void => {
    void registry.save(game).catch((error: unknown) => {
      console.warn(`Could not save game ${game.code}:`, error);
    });
  };

  function requireGame(socket: WebSocket, session: Session): Game | null {
    if (!session.code || !session.playerId) {
      fail(socket, "Join a game first.");
      return null;
    }
    const game = registry.get(session.code);
    if (!game) {
      fail(socket, "That game no longer exists.");
      return null;
    }
    return game;
  }

  function handle(socket: WebSocket, session: Session, message: ClientMessage): void {
    switch (message.type) {
      case "create": {
        const game = registry.create();
        const player = game.addPlayer(String(message.name ?? ""));
        session.code = game.code;
        session.playerId = player.id;
        send(socket, {
          type: "joined",
          code: game.code,
          playerId: player.id,
          view: game.viewFor(player.id),
        });
        persist(game);
        return;
      }

      case "join": {
        const game = registry.get(String(message.code ?? ""));
        if (!game) {
          fail(socket, "There is no game with that code.");
          return;
        }
        const player = game.addPlayer(String(message.name ?? ""));
        session.code = game.code;
        session.playerId = player.id;
        send(socket, {
          type: "joined",
          code: game.code,
          playerId: player.id,
          view: game.viewFor(player.id),
        });
        broadcast(game);
        persist(game);
        return;
      }

      case "rejoin": {
        const game = registry.get(String(message.code ?? ""));
        if (!game) {
          fail(socket, "There is no game with that code.");
          return;
        }
        const player = game.players.find((p) => p.id === message.playerId);
        if (!player) {
          fail(socket, "That seat is no longer in this game.");
          return;
        }
        session.code = game.code;
        session.playerId = player.id;
        game.setConnected(player.id, true);
        send(socket, {
          type: "joined",
          code: game.code,
          playerId: player.id,
          view: game.viewFor(player.id),
        });
        broadcast(game);
        return;
      }

      case "watch": {
        const game = registry.get(String(message.code ?? ""));
        if (!game) {
          fail(socket, "There is no game with that code.");
          return;
        }
        session.code = game.code;
        session.playerId = null;
        session.spectator = true;
        send(socket, { type: "watching", code: game.code, view: game.viewFor("") });
        return;
      }

      case "start": {
        const game = requireGame(socket, session);
        if (!game) return;
        if (session.playerId !== game.hostId) {
          fail(socket, "Only the host can start the game.");
          return;
        }
        game.start();
        broadcast(game);
        persist(game);
        return;
      }

      case "place": {
        const game = requireGame(socket, session);
        if (!game) return;
        if (!Array.isArray(message.tiles)) {
          fail(socket, "That move was malformed.");
          return;
        }
        const result = game.applyMove(session.playerId!, message.tiles);
        if (!result.ok) {
          fail(socket, result.reason);
          return;
        }
        broadcast(game);
        persist(game);
        return;
      }

      case "pass": {
        const game = requireGame(socket, session);
        if (!game) return;
        const result = game.pass(session.playerId!);
        if (!result.ok) {
          fail(socket, result.reason);
          return;
        }
        broadcast(game);
        persist(game);
        return;
      }

      case "exchange": {
        const game = requireGame(socket, session);
        if (!game) return;
        if (!Array.isArray(message.letters)) {
          fail(socket, "That exchange was malformed.");
          return;
        }
        const result = game.exchange(session.playerId!, message.letters);
        if (!result.ok) {
          fail(socket, result.reason);
          return;
        }
        broadcast(game);
        persist(game);
        return;
      }

      default:
        fail(socket, "Unknown request.");
    }
  }

  wss.on("connection", (socket: WebSocket) => {
    sessions.set(socket, { code: null, playerId: null, spectator: false });

    socket.on("message", (data) => {
      const session = sessions.get(socket);
      if (!session) return;

      let message: ClientMessage;
      try {
        message = JSON.parse(String(data)) as ClientMessage;
      } catch {
        fail(socket, "Could not read that message.");
        return;
      }

      try {
        handle(socket, session, message);
      } catch (error: unknown) {
        fail(socket, error instanceof Error ? error.message : "Something went wrong.");
      }
    });

    socket.on("close", () => {
      const session = sessions.get(socket);
      sessions.delete(socket);
      if (!session?.code || !session.playerId) return;
      const game = registry.get(session.code);
      if (!game) return;
      // Navigating from the lobby to the game page closes the old socket after
      // the new one has already rejoined. Only mark the seat offline when no
      // other live socket still holds it, or the player flickers as offline.
      const stillHeld = [...sessions.values()].some(
        (other) => other.playerId === session.playerId,
      );
      if (stillHeld) return;
      game.setConnected(session.playerId, false);
      broadcast(game);
    });
  });

  return wss;
}
