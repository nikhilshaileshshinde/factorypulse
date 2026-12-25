// Measures a running API: latency of the OEE report and throughput of the live connection.
// Usage: npm run load -w apps/api [-- --url http://127.0.0.1:3000 --clients 200]
import { parseArgs } from "node:util";
import type { ServerMessage } from "@factorypulse/shared";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:3000" },
    clients: { type: "string", default: "200" },
  },
});
const REQUESTS = 300;
const CONCURRENCY = 10;
const LIVE_SECONDS = 10;

const login = await fetch(`${values.url}/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "supervisor@factorypulse.test", password: "factorypulse-demo" }),
});
if (!login.ok) throw new Error(`Login failed: ${login.status}`);
const { accessToken } = (await login.json()) as { accessToken: string };
const headers = { authorization: `Bearer ${accessToken}` };

const percentile = (sorted: readonly number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
const summary = (ms: number[]) => {
  ms.sort((a, b) => a - b);
  return `p50 ${percentile(ms, 0.5).toFixed(0)} ms, p95 ${percentile(ms, 0.95).toFixed(0)} ms, p99 ${percentile(ms, 0.99).toFixed(0)} ms`;
};

// The night shift that began yesterday: a full eight hours of data.
const date = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
for (const concurrency of [1, CONCURRENCY]) {
  const times: number[] = [];
  let left = concurrency === 1 ? REQUESTS / 5 : REQUESTS;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (left-- > 0) {
        const start = performance.now();
        const res = await fetch(`${values.url}/kpi/oee?shiftId=NIGHT&date=${date}`, { headers });
        await res.arrayBuffer();
        if (!res.ok) throw new Error(`/kpi/oee answered ${res.status}`);
        times.push(performance.now() - start);
      }
    }),
  );
  console.log(`GET /kpi/oee, ${times.length} requests, ${concurrency} at a time: ${summary(times)}`);
}

const clients = Number(values.clients);
const delays: number[] = [];
let messages = 0;
let counting = false;
const sockets = await Promise.all(
  Array.from({ length: clients }, async () => {
    const ws = new WebSocket(`${values.url.replace(/^http/, "ws")}/ws`);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error("WebSocket failed"));
    });
    ws.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === "ready") for (const lineId of ["L1", "L2"]) ws.send(JSON.stringify({ type: "subscribe", lineId }));
      if (message.type !== "telemetry" || !counting) return;
      messages++;
      delays.push(Date.now() - message.readings[0]!.ts);
    };
    ws.send(JSON.stringify({ type: "auth", token: accessToken }));
    return ws;
  }),
);
await new Promise((r) => setTimeout(r, 1500));
counting = true;
await new Promise((r) => setTimeout(r, LIVE_SECONDS * 1000));
counting = false;
console.log(`WebSocket, ${clients} clients: ${Math.round(messages / LIVE_SECONDS)} messages/s, from reading to client ${summary(delays)}`);
for (const ws of sockets) ws.close();
