// Keeps one room per production line and pushes messages to the sockets in it.
import type { ServerMessage } from "@factorypulse/shared";
import { WebSocket } from "ws";

/** A client this far behind is not keeping up. Dropping it protects the server's memory; it will reconnect. */
const MAX_BUFFERED_BYTES = 1_000_000;

export class LiveHub {
  readonly #rooms = new Map<string, Set<WebSocket>>();

  join(lineId: string, socket: WebSocket): void {
    let room = this.#rooms.get(lineId);
    if (!room) this.#rooms.set(lineId, (room = new Set()));
    room.add(socket);
  }

  leave(socket: WebSocket): void {
    for (const room of this.#rooms.values()) room.delete(socket);
  }

  publish(message: Extract<ServerMessage, { lineId: string }>): void {
    const room = this.#rooms.get(message.lineId);
    if (!room?.size) return;
    const text = JSON.stringify(message); // serialised once, however many clients are listening
    for (const socket of room) {
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) socket.send(text);
    }
  }
}
