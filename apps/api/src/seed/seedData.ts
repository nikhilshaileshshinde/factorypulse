// What the seed puts in the database, as plain data. Kept free of Prisma and I/O so it can be unit-tested.
// All names are synthetic.
import { createMachines, type Machine } from "@factorypulse/shared";

export type SeedRole = "ADMIN" | "SUPERVISOR" | "OPERATOR";

export interface SeedData {
  plant: { id: string; name: string };
  lines: Array<{ id: string; plantId: string; name: string }>;
  machines: Machine[];
  shifts: Array<{ id: string; name: string; start: string; end: string }>;
  users: Array<{ email: string; role: SeedRole; lineId: string | null }>;
}

export function buildSeedData(): SeedData {
  const plant = { id: "P1", name: "FactoryPulse Demo Plant" };
  return {
    plant,
    lines: [
      { id: "L1", plantId: plant.id, name: "Line 1" },
      { id: "L2", plantId: plant.id, name: "Line 2" },
    ],
    // Same machines the simulator ticks, so telemetry machine IDs always exist in this table.
    machines: createMachines(),
    shifts: [
      { id: "MORNING", name: "Morning", start: "06:00", end: "14:00" },
      { id: "AFTERNOON", name: "Afternoon", start: "14:00", end: "22:00" },
      { id: "NIGHT", name: "Night", start: "22:00", end: "06:00" },
    ],
    // .test is a reserved domain, so these addresses can never reach a real inbox.
    users: [
      { email: "admin@factorypulse.test", role: "ADMIN", lineId: null },
      { email: "supervisor@factorypulse.test", role: "SUPERVISOR", lineId: null },
      { email: "operator@factorypulse.test", role: "OPERATOR", lineId: "L1" },
    ],
  };
}

/** "06:00" -> a Date Prisma can store in a Postgres `time` column (only the UTC time part is kept). */
export function timeOfDay(hhmm: string): Date {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) throw new Error(`Invalid time "${hhmm}", expected HH:MM`);
  return new Date(`1970-01-01T${hhmm}:00Z`);
}
