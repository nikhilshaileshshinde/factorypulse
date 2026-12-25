// @vitest-environment jsdom
import type { Alert } from "@factorypulse/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertRow } from "./AlertRow";

const open: Alert = {
  id: "a1",
  machineId: "M-05",
  ts: 0,
  kind: "SPEED_ANOMALY",
  value: 63,
  status: "OPEN",
  ackedBy: null,
  ackedAt: null,
};
afterEach(cleanup);

describe("AlertRow", () => {
  it("shows what happened and lets a supervisor acknowledge it", () => {
    const onAcknowledge = vi.fn();
    render(<AlertRow alert={open} machineName="CNC Mill 1" onAcknowledge={onAcknowledge} />);
    expect(screen.getByText("Unusual speed: 63.0 u/min")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
    expect(onAcknowledge).toHaveBeenCalledWith("a1");
  });

  it("has no button for someone who may not acknowledge", () => {
    render(<AlertRow alert={open} machineName="CNC Mill 1" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows who acknowledged it", () => {
    const acked: Alert = { ...open, kind: "REJECT_ANOMALY", value: 0.25, status: "ACKNOWLEDGED", ackedBy: "s@x.test", ackedAt: 1 };
    render(<AlertRow alert={acked} machineName="CNC Mill 1" onAcknowledge={vi.fn()} />);
    expect(screen.getByText(/Acknowledged by s@x.test/)).toBeTruthy();
    expect(screen.getByText("Too many rejects: 25.0% of the last units")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
