import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useSession } from "../auth/session";
import { api, refreshSession } from "./client";

const user = { id: "u1", email: "a@b.test", role: "ADMIN" as const, lineId: null };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const unauthorized = () => json(401, { message: "expired" });

/** A fake server: accepts only `validToken`, and hands it out on refresh unless the session is over. */
function fakeServer({ refresh = 200 } = {}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    calls.push(url);
    if (url === "/api/auth/refresh") return refresh === 200 ? json(200, { accessToken: "fresh", user }) : json(refresh, {});
    return new Headers(init.headers).get("Authorization") === "Bearer fresh" ? json(200, { ok: true }) : unauthorized();
  });
  return calls;
}

const ok = z.object({ ok: z.boolean() });

beforeEach(() => useSession.setState({ status: "signedIn", user, accessToken: "stale" }));
afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("refreshes an expired token once and retries, even for parallel requests", async () => {
    const calls = fakeServer();
    const results = await Promise.all([api("/a", ok), api("/b", ok), api("/c", ok)]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(calls.filter((u) => u.endsWith("/refresh"))).toHaveLength(1);
  });

  it("signs out when the refresh token is refused", async () => {
    fakeServer({ refresh: 401 });
    await expect(api("/a", ok)).rejects.toMatchObject({ status: 401 });
    expect(useSession.getState().status).toBe("signedOut");
  });

  it("stays signed in when the server is only temporarily down", async () => {
    fakeServer({ refresh: 502 });
    expect(await refreshSession()).toBe(false);
    expect(useSession.getState().status).toBe("signedIn");
  });

  it("does not try to refresh after a failed login", async () => {
    const calls = fakeServer();
    await expect(api("/auth/login", ok, { method: "POST", body: "{}" })).rejects.toThrow("expired");
    expect(calls).toEqual(["/api/auth/login"]);
  });
});
