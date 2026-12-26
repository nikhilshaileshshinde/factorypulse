// Entry point: wires config, database, API and simulator together, and shuts them down in the right order.
import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createPrismaClient } from "./db.ts";
import { closeInterruptedDowntime } from "./ingest/downtime.ts";
import { createIngest } from "./ingest/ingest.ts";
import { LiveHub } from "./live/hub.ts";
import { deleteExpired, scheduleRetention } from "./maintenance/retention.ts";
import { loadLatestReadings, warmDetector } from "./simulator/resume.ts";
import { createSimulator } from "./simulator/runner.ts";
import { SpikeQueue } from "./simulator/spikes.ts";
import { becomeOnlyWriter } from "./simulator/writer.ts";

const config = loadConfig();
const prisma = createPrismaClient(config.DATABASE_URL);
const hub = new LiveHub();
const spikes = new SpikeQueue();
const app = await buildApp({ config, prisma, hub, spikes });
// Registered first so it runs last: Fastify calls onClose hooks in reverse order, and the simulator
// must finish its final write before the database connection closes.
app.addHook("onClose", () => prisma.$disconnect());

if (config.SIMULATOR) {
  let takenOver = false;
  let stopSimulator = async () => {};
  // Before anything is read: the previous instance may still be writing until this resolves.
  const writer = await becomeOnlyWriter({
    connectionString: config.DATABASE_URL,
    async stopWriting() {
      app.log.warn("A newer instance took over. This one stops simulating.");
      takenOver = true; // in case the simulator below has not started yet
      await stopSimulator();
    },
    onError: (err) => app.log.error({ err }, "writer role"),
  });
  app.addHook("onClose", () => writer.release());
  const machines = await prisma.machine.findMany({ orderBy: { id: "asc" } });
  if (machines.length === 0) app.log.warn("No machines in the database. Run `npm run db:seed` first.");
  await closeInterruptedDowntime(prisma);
  const machineIds = machines.map((m) => m.id);
  const simulator = createSimulator({
    machines,
    resumeFrom: await loadLatestReadings(prisma, machineIds),
    seed: config.SIMULATOR_SEED,
    ingest: createIngest({ prisma, hub, machines, detect: await warmDetector(prisma, machineIds) }),
    spikes,
    onError: (err) => app.log.error({ err }, "ingest failed"),
  });
  stopSimulator = () => simulator.stop();
  app.addHook("onClose", stopSimulator);
  if (!takenOver) simulator.start();
}

const retentionHours = config.TELEMETRY_RETENTION_HOURS;
if (retentionHours) {
  const stopRetention = scheduleRetention(
    async () => app.log.info(await deleteExpired(prisma, retentionHours), "deleted expired data"),
    (err) => app.log.error({ err }, "retention failed"),
  );
  app.addHook("onClose", stopRetention);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: config.HOST, port: config.PORT });
