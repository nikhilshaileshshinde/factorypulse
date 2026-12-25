// Keeps one WebSocket open: authenticates, subscribes, reconnects with growing pauses, and after every
// (re)connect asks for a backfill of whatever was missed. Knows nothing about React or the stores.
import { serverMessageSchema, WS_UNAUTHORIZED, type Alert, type ClientMessage, type Telemetry } from "@factorypulse/shared";

export type LiveStatus = "connecting" | "live" | "reconnecting";

export interface LiveClientOptions {
  url: string;
  lineIds: readonly string[];
  getToken: () => string | null;
  /** Called when the server rejects the token. */
  refreshToken: () => Promise<unknown>;
  /** Time of the newest reading we hold, or null. */
  lastSeen: () => number | null;
  /** Load everything since `from` (null: whatever a fresh page needs). */
  backfill: (from: number | null) => Promise<void>;
  onTelemetry: (readings: Telemetry[]) => void;
  onAlert: (alert: Alert) => void;
  onStatus: (status: LiveStatus) => void;
}

const MAX_BACKOFF_MS = 30_000;

/** 1 s, 2 s, 4 s ... capped at 30 s. */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
}

/** Connects right away. Returns a function that disconnects for good. */
export function startLiveClient(options: LiveClientOptions): () => void {
  let socket: WebSocket | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;
  // Where the hole in our data starts. Kept until a backfill succeeds: a failed one must not lose the hole.
  let gap: { from: number | null } | null = null;

  function connect(): void {
    gap ??= { from: options.lastSeen() };
    const ws = (socket = new WebSocket(options.url));
    const send = (message: ClientMessage) => ws.send(JSON.stringify(message));
    const pending = new Set(options.lineIds);

    ws.onopen = () => send({ type: "auth", token: options.getToken() ?? "" });
    ws.onmessage = (event: MessageEvent<string>) => {
      if (stopped) return;
      const message = serverMessageSchema.parse(JSON.parse(event.data));
      switch (message.type) {
        case "ready":
          for (const lineId of options.lineIds) send({ type: "subscribe", lineId });
          break;
        case "subscribed":
          pending.delete(message.lineId);
          if (pending.size === 0) void onSubscribed(ws);
          break;
        case "telemetry":
          options.onTelemetry(message.readings);
          break;
        case "alert":
          options.onAlert(message.alert);
          break;
        case "error":
          console.error("Live connection:", message.message);
      }
    };
    ws.onclose = (event) => {
      if (stopped) return;
      options.onStatus("reconnecting");
      const ready = event.code === WS_UNAUTHORIZED ? options.refreshToken().catch(() => undefined) : Promise.resolve();
      // Up to 20% extra, so that after an API restart the clients do not all return in the same instant.
      const wait = backoffMs(attempt++) * (1 + Math.random() * 0.2);
      void ready.then(() => {
        if (!stopped) retryTimer = setTimeout(connect, wait);
      });
    };
  }

  // Subscribe first, backfill second. The other way round would lose what is recorded in between.
  async function onSubscribed(ws: WebSocket): Promise<void> {
    options.onStatus("live");
    try {
      await options.backfill(gap?.from ?? null);
      gap = null;
      attempt = 0;
    } catch {
      ws.close(); // the normal reconnect path tries again, with a pause
    }
  }

  options.onStatus("connecting");
  connect();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    socket?.close();
  };
}
