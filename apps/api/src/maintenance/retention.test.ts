import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, demoEmail, type Harness } from "../test/harness.ts";
import { deleteExpired } from "./retention.ts";

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

describe("deleteExpired", () => {
  it("removes old readings and expired tokens, and keeps everything else", async () => {
    const now = new Date("2026-01-10T12:00:00Z");
    const hoursAgo = (n: number) => new Date(now.getTime() - n * 3_600_000);
    const reading = { state: "RUNNING" as const, speed: 1, goodCount: 1, rejectCount: 0 };
    await h.prisma.telemetry.createMany({
      data: ["M-01", "M-08"].flatMap((machineId) => [49, 47].map((n) => ({ ...reading, machineId, ts: hoursAgo(n) }))),
    });
    await h.prisma.downtimeEvent.create({ data: { machineId: "M-01", startTs: hoursAgo(500), endTs: hoursAgo(499) } });
    const { id: userId } = await h.prisma.user.findUniqueOrThrow({ where: { email: demoEmail("ADMIN") } });
    const familyId = crypto.randomUUID();
    await h.prisma.refreshToken.createMany({
      data: [
        { userId, familyId, tokenHash: "old", expiresAt: hoursAgo(1) },
        { userId, familyId, tokenHash: "valid", expiresAt: hoursAgo(-1) },
      ],
    });
    await h.prisma.auditLog.createMany({
      data: [31, 29].map((days) => ({ userId, action: "TEST", entity: "test", entityId: `${days}`, ts: hoursAgo(days * 24) })),
    });

    expect(await deleteExpired(h.prisma, 48, now)).toEqual({ readings: 2, refreshTokens: 1, auditEntries: 1 });
    expect(await h.prisma.auditLog.findMany()).toMatchObject([{ entityId: "29" }]);
    expect((await h.prisma.telemetry.findMany()).every((r) => r.ts > hoursAgo(48))).toBe(true);
    expect(await h.prisma.refreshToken.findMany()).toMatchObject([{ tokenHash: "valid" }]);
    expect(await h.prisma.downtimeEvent.count()).toBe(1);
  });
});
