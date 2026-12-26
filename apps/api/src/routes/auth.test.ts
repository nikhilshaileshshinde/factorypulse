import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_PASSWORD } from "../seed/seedDatabase.ts";
import { createHarness, demoEmail, type Harness } from "../test/harness.ts";

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

const login = (email: string, password: string) =>
  h.app.inject({ method: "POST", url: "/auth/login", payload: { email, password } });
const post = (url: string, cookie?: string) =>
  h.app.inject({ method: "POST", url, ...(cookie && { cookies: { fp_refresh: cookie } }) });
const cookieOf = (res: Awaited<ReturnType<typeof post>>) => res.cookies.find((c) => c.name === "fp_refresh")!;

describe("login", () => {
  it("returns an access token and sets an httpOnly, SameSite=Strict cookie", async () => {
    const res = await login(demoEmail("SUPERVISOR"), DEMO_PASSWORD);
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ role: "SUPERVISOR", lineId: null });
    expect(res.body).not.toContain("passwordHash");
    expect(cookieOf(res)).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  });

  it("stores only a hash of the refresh token", async () => {
    const { value } = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD));
    expect(await h.prisma.refreshToken.count({ where: { tokenHash: value } })).toBe(0);
  });

  it("answers a wrong password and an unknown email identically with 401", async () => {
    const wrong = await login(demoEmail("ADMIN"), "nope");
    const unknown = await login("nobody@factorypulse.test", "nope");
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json()).toEqual(wrong.json());
  });

  it("limits attempts per minute, and marks the cookie Secure in production", async () => {
    const strict = await createHarness({ LOGIN_RATE_LIMIT: "2", NODE_ENV: "production" });
    const attempt = () =>
      strict.app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: demoEmail("ADMIN"), password: DEMO_PASSWORD },
      });
    expect(cookieOf(await attempt()).secure).toBe(true);
    await attempt();
    expect((await attempt()).statusCode).toBe(429);
    await strict.close();
  });
});

describe("refresh token rotation", () => {
  it("issues a new token on every refresh", async () => {
    const first = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD)).value;
    const res = await post("/auth/refresh", first);
    expect(res.statusCode).toBe(200);
    expect(cookieOf(res).value).not.toBe(first);
  });

  /** Moves every replacement 11 seconds into the past, beyond the time in which a repeat is accepted. */
  const letGraceTimePass = () => h.prisma.$executeRaw`UPDATE refresh_tokens SET revoked_at = revoked_at - interval '11 seconds'`;

  it("revokes the whole family when an already used token comes back", async () => {
    const stolen = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD)).value;
    const current = cookieOf(await post("/auth/refresh", stolen)).value;
    await letGraceTimePass();
    expect((await post("/auth/refresh", stolen)).statusCode).toBe(401);
    expect((await post("/auth/refresh", current)).statusCode).toBe(401);
  });

  it("accepts a token again right after its replacement, because the answer may have been lost", async () => {
    const token = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD)).value;
    const results = await Promise.all([post("/auth/refresh", token), post("/auth/refresh", token)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    for (const r of results) expect((await post("/auth/refresh", cookieOf(r).value)).statusCode).toBe(200);
  });

  it("never accepts a replaced token after a logout, not even right away", async () => {
    const replaced = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD)).value;
    const current = cookieOf(await post("/auth/refresh", replaced)).value;
    await post("/auth/logout", current);
    expect((await post("/auth/refresh", replaced)).statusCode).toBe(401);
  });

  it("limits refreshes per minute", async () => {
    const strict = await createHarness();
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await strict.app.inject({ method: "POST", url: "/auth/refresh" })).statusCode);
    expect(statuses.slice(-2)).toEqual([401, 429]);
    await strict.close();
  });

  it("refuses an expired token and a missing one", async () => {
    const token = cookieOf(await login(demoEmail("OPERATOR"), DEMO_PASSWORD)).value;
    await h.prisma.refreshToken.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await post("/auth/refresh", token)).statusCode).toBe(401);
    expect((await post("/auth/refresh")).statusCode).toBe(401);
  });

  it("logout ends the session and clears the cookie", async () => {
    const token = cookieOf(await login(demoEmail("ADMIN"), DEMO_PASSWORD)).value;
    const res = await post("/auth/logout", token);
    expect(res.statusCode).toBe(204);
    expect(cookieOf(res).value).toBe("");
    expect((await post("/auth/refresh", token)).statusCode).toBe(401);
  });
});

describe("guards", () => {
  const get = async (url: string, role: "OPERATOR" | "SUPERVISOR") =>
    h.app.inject({ url, headers: await h.as(role) });

  it("answers 401 without a token, or with one signed by someone else", async () => {
    expect((await h.app.inject("/machines")).statusCode).toBe(401);
    // Unsigned token ("alg": "none") claiming to be an admin.
    const forged = `${btoa('{"alg":"none"}')}.${btoa('{"sub":"x","role":"ADMIN","lineId":null}')}.`;
    const res = await h.app.inject({ url: "/machines", headers: { authorization: `Bearer ${forged}` } });
    expect(res.statusCode).toBe(401);
  });

  it("limits operators to their own line", async () => {
    const own = (await get("/machines", "OPERATOR")).json();
    expect(new Set(own.map((m: { lineId: string }) => m.lineId))).toEqual(new Set(["L1"]));
    expect((await get("/machines?lineId=L2", "OPERATOR")).statusCode).toBe(403);
    expect((await get("/machines/M-05", "OPERATOR")).statusCode).toBe(403);
    expect((await get(`/telemetry?lineId=L2&from=${Date.now()}`, "OPERATOR")).statusCode).toBe(403);
    expect((await get("/machines?lineId=L2", "SUPERVISOR")).statusCode).toBe(200);
  });
});

describe("POST /alerts/:id/ack", () => {
  const newAlert = async () => {
    await h.prisma.alert.deleteMany(); // only one alert per machine and kind may be open
    return h.prisma.alert.create({ data: { machineId: "M-05", ts: new Date(), kind: "SPEED_ANOMALY", value: 63 } });
  };
  const ack = async (id: string, role: "OPERATOR" | "SUPERVISOR") =>
    h.app.inject({ method: "POST", url: `/alerts/${id}/ack`, headers: await h.as(role) });

  it("refuses an operator with 403 and changes nothing", async () => {
    const { id } = await newAlert();
    expect((await ack(id, "OPERATOR")).statusCode).toBe(403);
    expect((await h.prisma.alert.findUniqueOrThrow({ where: { id } })).status).toBe("OPEN");
  });

  it("lets a supervisor acknowledge once and records who did it", async () => {
    const { id } = await newAlert();
    const res = await ack(id, "SUPERVISOR");
    expect(res.json()).toMatchObject({ status: "ACKNOWLEDGED", ackedBy: demoEmail("SUPERVISOR") });
    const audit = await h.prisma.auditLog.findMany({ where: { entityId: id }, include: { user: true } });
    expect(audit.map((a) => [a.action, a.user.email])).toEqual([["ALERT_ACK", demoEmail("SUPERVISOR")]]);

    expect((await ack(id, "SUPERVISOR")).statusCode).toBe(409);
    expect(await h.prisma.auditLog.count({ where: { entityId: id } })).toBe(1);
  });

  it("answers 404 for an unknown alert", async () => {
    expect((await ack("00000000-0000-4000-8000-000000000000", "SUPERVISOR")).statusCode).toBe(404);
  });
});
