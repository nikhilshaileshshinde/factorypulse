// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Machine, Telemetry } from "@factorypulse/shared";
import { useMachines } from "../store/machines";
import { MachineCard, rejectPct } from "./MachineCard";

const machine: Machine = { id: "M-03", name: "Weld Cell 1", lineId: "L1", nominalSpeed: 60, idealCycleS: 1 };

function reading(overrides: Partial<Telemetry>): Telemetry {
  return { machineId: "M-03", ts: 1000, state: "RUNNING", speed: 61.2, goodCount: 98, rejectCount: 2, ...overrides };
}

describe("MachineCard", () => {
  beforeEach(() => useMachines.setState({ latest: {}, history: {} }));
  afterEach(cleanup);

  it("shows the machine state as text, not only as colour", () => {
    useMachines.getState().applyBatch([reading({ state: "DOWN", speed: 0 })]);
    render(<MachineCard machine={machine} />);
    expect(screen.getByText("DOWN")).toBeTruthy();
  });

  it("shows speed, counts and reject percentage", () => {
    useMachines.getState().applyBatch([reading({})]);
    render(<MachineCard machine={machine} />);
    expect(screen.getByText("61.2")).toBeTruthy();
    expect(screen.getByText("98")).toBeTruthy();
    expect(screen.getByText("2.0")).toBeTruthy(); // 2 rejects of 100 total
  });

  it("shows a waiting state before the first reading arrives", () => {
    render(<MachineCard machine={machine} />);
    expect(screen.getByText("waiting…")).toBeTruthy();
  });
});

describe("rejectPct", () => {
  it("handles zero output without dividing by zero", () => {
    expect(rejectPct({ goodCount: 0, rejectCount: 0 })).toBe("0.0");
  });
});
