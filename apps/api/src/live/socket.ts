// GET /ws: authenticate, subscribe to lines, then receive telemetry and alerts.
import { clientMessageSchema, WS_UNAUTHORIZED, type ServerMessage } from "@factorypulse/shared";
import type { WebSocket } from "ws";
import { lineScope, type AccessClaims } from "../auth/guards.ts";
import type { App } from "../types.ts";
import type { LiveHub } from "./hub.ts";

const AUTH_TIMEOUT_MS = 5000;
const PING_INTERVAL_MS = 30_000;

export function liveRoutes(app: App, hub: LiveHub): void {
  app.get("/ws", { websocket: true, schema: { hide: true } }, (socket) => {
    handleConnection(socket, hub, (token) => app.jwt.verify<AccessClaims & { exp: number }>(token));
  });
}

function handleConnection(
  socket: WebSocket,
  hub: LiveHub,
  verify: (token: string) => AccessClaims & { exp: number },
): void {
  const send = (message: ServerMessage) => socket.send(JSON.stringify(message));
  const unauthorized = () => socket.close(WS_UNAUTHORIZED, "unauthorized");

  let user: AccessClaims | undefined;
  // First "log in soon or leave", later "your token has expired".
  let deadline = setTimeout(unauthorized, AUTH_TIMEOUT_MS);

  // A laptop that goes to sleep never says goodbye. Pings find those connections.
  let alive = true;
  socket.on("pong", () => (alive = true));
  const heartbeat = setInterval(() => {
    if (!alive) return socket.terminate();
    alive = false;
    socket.ping();
  }, PING_INTERVAL_MS);

  socket.on("close", () => {
    clearTimeout(deadline);
    clearInterval(heartbeat);
    hub.leave(socket);
  });
  socket.on("error", () => socket.terminate());

  socket.on("message", (data) => {
    const message = clientMessageSchema.safeParse(parseJson(String(data)));
    if (!message.success) return send({ type: "error", message: "Unknown message" });

    if (message.data.type === "auth") {
      try {
        // The token comes as a message, not in the URL, because URLs end up in access logs.
        const claims = verify(message.data.token);
        user = claims;
        clearTimeout(deadline);
        // A connection must not outlive the token that opened it, or a revoked user would keep watching.
        deadline = setTimeout(unauthorized, claims.exp * 1000 - Date.now());
        send({ type: "ready" });
      } catch {
        unauthorized();
      }
      return;
    }

    if (!user) return unauthorized();
    const { lineId } = message.data;
    try {
      lineScope(user, lineId);
    } catch (err) {
      return send({ type: "error", message: (err as Error).message });
    }
    hub.join(lineId, socket);
    send({ type: "subscribed", lineId });
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
