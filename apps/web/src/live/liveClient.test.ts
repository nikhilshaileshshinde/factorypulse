import { WS_UNAUTHORIZED, type ServerMessage } from "@factorypulse/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backoffMs, startLiveClient, type LiveClientOptions } from "./liveClient";

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: unknown[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  constructor() {
    FakeSocket.all.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close(code = 1000) {
    this.onclose?.({ code });
  }
  receive(message: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  /** Plays the server's side of a successful login and subscription. */
  accept() {
    this.onopen?.();
    this.receive({ type: "ready" });
    this.receive({ type: "subscribed", lineId: "L1" });
  }
}

const statuses: string[] = [];
let options: LiveClientOptions;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  FakeSocket.all = [];
  statuses.length = 0;
  options = {
    url: "ws://test",
    lineIds: ["L1"],
    getToken: () => "token",
    refreshToken: vi.fn(async () => true),
    lastSeen: vi.fn(() => null),
    backfill: vi.fn(async () => undefined),
    onTelemetry: vi.fn(),
    onAlert: vi.fn(),
    onStatus: (s) => statuses.push(s),
  };
  stop = startLiveClient(options);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startLiveClient", () => {
  it("authenticates, subscribes, then backfills", async () => {
    FakeSocket.all[0]!.accept();
    expect(FakeSocket.all[0]!.sent).toEqual([
      { type: "auth", token: "token" },
      { type: "subscribe", lineId: "L1" },
    ]);
    expect(options.backfill).toHaveBeenCalledWith(null);
    expect(statuses).toEqual(["connecting", "live"]);
  });

  it("after a drop, reconnects and backfills from the last reading it had", async () => {
    FakeSocket.all[0]!.accept();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(options.lastSeen).mockReturnValue(5000);
    FakeSocket.all[0]!.close(1006);
    expect(statuses.at(-1)).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1300);
    FakeSocket.all[1]!.accept();
    expect(options.backfill).toHaveBeenLastCalledWith(5000);
    expect(statuses.at(-1)).toBe("live");
  });

  it("remembers where the gap began when a backfill fails", async () => {
    vi.mocked(options.lastSeen).mockReturnValue(5000);
    vi.mocked(options.backfill).mockRejectedValueOnce(new Error("offline"));
    stop();
    stop = startLiveClient(options);
    FakeSocket.all.at(-1)!.accept();
    vi.mocked(options.lastSeen).mockReturnValue(9000); // live readings have moved on since
    await vi.advanceTimersByTimeAsync(1300);
    FakeSocket.all.at(-1)!.accept();
    expect(options.backfill).toHaveBeenLastCalledWith(5000);
  });

  it("gets a new token before reconnecting when the old one expired", async () => {
    FakeSocket.all[0]!.close(WS_UNAUTHORIZED);
    await vi.advanceTimersByTimeAsync(1300);
    expect(options.refreshToken).toHaveBeenCalledOnce();
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("stays disconnected once stopped", async () => {
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});

describe("backoffMs", () => {
  it("doubles up to 30 seconds", () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]);
  });
});
