// @vitest-environment jsdom
import type { User } from "@factorypulse/shared";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { useSession } from "./auth/session";
import { useMachines } from "./store/machines";

const admin: User = { id: "u1", email: "admin@test.test", role: "ADMIN", lineId: null };
const operator: User = { id: "u2", email: "operator@test.test", role: "OPERATOR", lineId: "L1" };
const machine = (id: string, lineId: string) => ({ id, lineId, name: `Machine ${id}`, nominalSpeed: 60, idealCycleS: 1 });

class FakeSocket {
  close() {}
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeSocket);
  // The server decides by token what a user may see, as the real one does.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const isAdmin = new Headers(init.headers).get("Authorization") === "Bearer admin";
    const all = [machine("M-01", "L1"), machine("M-05", "L2")];
    return Response.json(url === "/api/machines" ? (isAdmin ? all : all.slice(0, 1)) : []);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("drops the previous user's data when a refresh returns another user", async () => {
  useSession.getState().signIn({ user: admin, accessToken: "admin" });
  render(<App />);
  expect((await screen.findAllByText(/Machine M-05/)).length).toBeGreaterThan(0);
  useMachines.setState({ latest: { "M-05": { machineId: "M-05", ts: 1, state: "RUNNING", speed: 60, goodCount: 1, rejectCount: 0 } } });

  // Another tab logged in as the operator; both tabs share the refresh cookie.
  act(() => useSession.getState().signIn({ user: operator, accessToken: "operator" }));

  expect((await screen.findAllByText(/Machine M-01/)).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Machine M-05/)).toBeNull();
  expect(useMachines.getState().latest).toEqual({});
});

it("keeps the data when the same user's token is refreshed", async () => {
  useSession.getState().signIn({ user: admin, accessToken: "admin" });
  render(<App />);
  await screen.findAllByText(/Machine M-05/);
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  act(() => useSession.getState().signIn({ user: { ...admin }, accessToken: "admin" }));
  expect(screen.queryAllByText(/Machine M-05/).length).toBeGreaterThan(0);
  expect(fetchSpy).not.toHaveBeenCalled();
});
