import { describe, expect, it } from "vitest";
import { createMachines } from "@factorypulse/shared";
import { buildSeedData, timeOfDay } from "./seedData.ts";

describe("buildSeedData", () => {
  const data = buildSeedData();

  it("creates 1 plant, 2 lines and 8 machines", () => {
    expect(data.lines).toHaveLength(2);
    expect(data.machines).toHaveLength(8);
    expect(data.lines.every((l) => l.plantId === data.plant.id)).toBe(true);
  });

  it("uses the simulator's machine IDs, each on a seeded line", () => {
    expect(data.machines.map((m) => m.id)).toEqual(createMachines().map((m) => m.id));
    const lineIds = new Set(data.lines.map((l) => l.id));
    expect(data.machines.every((m) => lineIds.has(m.lineId))).toBe(true);
  });

  it("creates the three shifts that cover the whole day", () => {
    expect(data.shifts.map((s) => `${s.start}-${s.end}`)).toEqual(["06:00-14:00", "14:00-22:00", "22:00-06:00"]);
  });

  it("creates exactly one demo user per role, with only the operator tied to a line", () => {
    expect(data.users.map((u) => u.role).sort()).toEqual(["ADMIN", "OPERATOR", "SUPERVISOR"]);
    expect(data.users.filter((u) => u.lineId !== null).map((u) => u.role)).toEqual(["OPERATOR"]);
    expect(new Set(data.users.map((u) => u.email)).size).toBe(3);
  });
});

describe("timeOfDay", () => {
  it("keeps the wall-clock time in UTC", () => {
    expect(timeOfDay("22:00").toISOString()).toBe("1970-01-01T22:00:00.000Z");
  });

  it("rejects malformed times", () => {
    expect(() => timeOfDay("24:00")).toThrow();
    expect(() => timeOfDay("6:00")).toThrow();
  });
});
