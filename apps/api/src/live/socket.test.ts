import { createMachines, WS_UNAUTHORIZED, type ServerMessage } from "@factorypulse/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { createIngest } from "../ingest/ingest.ts";
import { createHarness, type Harness } from "../test/harness.ts";

let h: Harness;
const open: WebSocket[] = [];
beforeAll(async () => {
  h = await createHarness();
});
afterEach(() => open.splice(0).forEach((s) => s.terminate()));
afterAll(() => h.close());

async function connect() {
  const inbox: ServerMessage[] = [];
  const waiting: Array<(m: ServerMessage) => void> = [];
  const ws = await h.app.injectWS("/ws", undefined, {
    onInit: (s) =>
      s.on("message", (data) => {
        const message = JSON.parse(String(data)) as ServerMessage;
        const next = waiting.shift();
        if (next) next(message);
        else inbox.push(message);
      }),
  });
  open.push(ws as unknown as WebSocket);
  const socket = ws as unknown as WebSocket;
  return {
    inbox,
    closed: new Promise<number>((resolve) => socket.once("close", resolve)),
    send: (message: unknown) => socket.send(JSON.stringify(message)),
    next: () => new Promise<ServerMessage>((r) => (inbox.length ? r(inbox.shift()!) : waiting.push(r))),
  };
}

const token = async (role: "OPERATOR" | "SUPERVISOR") => (await h.as(role)).authorization.slice("Bearer ".length);
const reading = (machineId: string) => ({
  machineId,
  ts: Date.now(),
  state: "RUNNING" as const,
  speed: 60,
  goodCount: 1,
  rejectCount: 0,
});

describe("/ws", () => {
  it("pushes stored telemetry to subscribers of that line only", async () => {
    const client = await connect();
    client.send({ type: "auth", token: await token("SUPERVISOR") });
    expect(await client.next()).toEqual({ type: "ready" });
    client.send({ type: "subscribe", lineId: "L2" });
    expect(await client.next()).toEqual({ type: "subscribed", lineId: "L2" });

    await createIngest({ ...h, machines: createMachines() })([reading("M-01"), reading("M-05")]);
    const message = await client.next();
    expect(message).toMatchObject({ type: "telemetry", lineId: "L2", readings: [{ machineId: "M-05" }] });
    expect(client.inbox).toEqual([]);
  });

  it("does not let an operator subscribe to another line", async () => {
    const client = await connect();
    client.send({ type: "auth", token: await token("OPERATOR") });
    await client.next();
    client.send({ type: "subscribe", lineId: "L2" });
    expect(await client.next()).toMatchObject({ type: "error", message: expect.stringContaining("own line") });
  });

  it("closes the connection on a bad token, or on subscribing without one", async () => {
    const bad = await connect();
    bad.send({ type: "auth", token: "nonsense" });
    expect(await bad.closed).toBe(WS_UNAUTHORIZED);

    const anonymous = await connect();
    anonymous.send({ type: "subscribe", lineId: "L1" });
    expect(await anonymous.closed).toBe(WS_UNAUTHORIZED);
  });

  it("closes the connection when the token expires", async () => {
    const client = await connect();
    const shortLived = h.app.jwt.sign({ sub: "x", role: "ADMIN", lineId: null }, { expiresIn: "1s" });
    client.send({ type: "auth", token: shortLived });
    expect(await client.next()).toEqual({ type: "ready" });
    expect(await client.closed).toBe(WS_UNAUTHORIZED);
  });

  it("answers garbage with an error instead of crashing", async () => {
    const client = await connect();
    client.send("{not json");
    expect(await client.next()).toEqual({ type: "error", message: "Unknown message" });
  });
});
