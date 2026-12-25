// Writes the demo plant and users. Used by the seed command and by the API tests, so both start from the same data.
// Every write is an upsert, so running it again resets the demo rows instead of failing on duplicates.
import { hashPassword } from "../auth/password.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { buildSeedData, timeOfDay } from "./seedData.ts";

// Public on purpose: these are the demo logins shown in the README, for synthetic data only.
export const DEMO_PASSWORD = "factorypulse-demo";

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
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
    // Hashed per user, so each row gets its own random salt.
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const row = { email: u.email, role: u.role, lineId: u.lineId, passwordHash };
    await prisma.user.upsert({ where: { email: u.email }, update: row, create: row });
  }
}
