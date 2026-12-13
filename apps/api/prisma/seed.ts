// Fills a fresh database with the demo plant and one user per role. Run with `npm run db:seed`.
// Every write is an upsert, so running it again resets the demo rows instead of failing on duplicates.
import { hash } from "argon2";
import { createPrismaClient } from "../src/db.ts";
import { buildSeedData, timeOfDay } from "../src/seed/seedData.ts";

// Public on purpose: these are the demo logins shown in the README, for synthetic data only.
const DEMO_PASSWORD = "factorypulse-demo";

const prisma = createPrismaClient();

async function main(): Promise<void> {
  const data = buildSeedData();

  await prisma.plant.upsert({ where: { id: data.plant.id }, update: data.plant, create: data.plant });

  for (const line of data.lines) {
    await prisma.line.upsert({ where: { id: line.id }, update: line, create: line });
  }

  for (const m of data.machines) {
    const row = { id: m.id, lineId: m.lineId, name: m.name, nominalSpeed: m.nominalSpeed, idealCycleS: m.idealCycleS };
    await prisma.machine.upsert({ where: { id: m.id }, update: row, create: row });
  }

  for (const s of data.shifts) {
    const row = { id: s.id, name: s.name, startTime: timeOfDay(s.start), endTime: timeOfDay(s.end) };
    await prisma.shift.upsert({ where: { id: s.id }, update: row, create: row });
  }

  for (const u of data.users) {
    // argon2id with the library defaults. Hashed per user, so each row gets its own random salt.
    const passwordHash = await hash(DEMO_PASSWORD);
    const row = { email: u.email, role: u.role, lineId: u.lineId, passwordHash };
    await prisma.user.upsert({ where: { email: u.email }, update: row, create: row });
  }

  const [machines, users] = await Promise.all([prisma.machine.count(), prisma.user.count()]);
  console.log(`Seeded: 1 plant, ${data.lines.length} lines, ${machines} machines, ${data.shifts.length} shifts, ${users} users.`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
