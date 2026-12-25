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

const config = loadConfig();
const prisma = createPrismaClient(config.DATABASE_URL);
const hub = new LiveHub();
const spikes = new SpikeQueue();
const app = await buildApp({ config, prisma, hub, spikes });
// Registered first so it runs last: Fastify calls onClose hooks in reverse order, and the simulator
// must finish its final write before the database connection closes.
app.addHook("onClose", () => prisma.$disconnect());

if (config.SIMULATOR) {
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
  app.addHook("onClose", () => simulator.stop());
  simulator.start();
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
