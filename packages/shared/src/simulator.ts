// Pure simulator: no Math.random, no Date.now, no I/O. All randomness comes in through `rand`,
// so the same seed gives the same run. The same code runs in the browser (Web Worker) and on the server.

import type { Rand } from "./random.ts";
import type { Machine, MachineState, SpikeKind, Telemetry } from "./types.ts";

/** Probability of moving to each next state, per 1-second tick. Each row sums to 1. */
const TRANSITIONS: Record<MachineState, ReadonlyArray<readonly [MachineState, number]>> = {
  RUNNING: [
    ["RUNNING", 0.97],
    ["IDLE", 0.02],
    ["DOWN", 0.01],
  ],
  IDLE: [
    ["RUNNING", 0.2],
    ["IDLE", 0.8],
  ],
  // DOWN lasts about 4 ticks on average, then the machine needs SETUP before running again.
  DOWN: [
    ["SETUP", 0.25],
    ["DOWN", 0.75],
  ],
  SETUP: [
    ["RUNNING", 0.3],
    ["SETUP", 0.7],
  ],
};

export const REJECT_RATE = 0.02;
/** On average one spike every ~300 running ticks, so the anomaly detector has something to find. */
export const SPIKE_CHANCE = 1 / 300;
const SPIKE_REJECT_RATE = 0.2;
/** Higher than a random spike, so that a planted one is certain to be noticed. */
const PLANTED_REJECT_RATE = 0.5;
const SPIKE_SPEED_FACTOR = 1.4;
const SPEED_NOISE = 0.05; // +/- 5%
/** Rated top speed relative to nominal speed. */
const RATED_SPEED_FACTOR = 1.05;
export const TICK_MS = 1000;

export function nextState(state: MachineState, rand: Rand): MachineState {
  const roll = rand();
  let cumulative = 0;
  for (const [next, p] of TRANSITIONS[state]) {
    cumulative += p;
    if (roll < cumulative) return next;
  }
  return state; // only reached through floating-point rounding
}

export function initialTelemetry(machine: Machine, ts: number): Telemetry {
  return { machineId: machine.id, ts, state: "RUNNING", speed: machine.nominalSpeed, goodCount: 0, rejectCount: 0 };
}

/** `planted` forces an anomaly on this reading (the machine runs, whatever state it was in). */
export function tick(machine: Machine, prev: Telemetry, rand: Rand, planted?: SpikeKind): Telemetry {
  const rolled = nextState(prev.state, rand);
  const state = planted ? "RUNNING" : rolled;
  const ts = prev.ts + TICK_MS;

  if (state !== "RUNNING") {
    return { ...prev, ts, state, speed: 0 };
  }

  const random = rand() < SPIKE_CHANCE ? (rand() < 0.5 ? "speed" : "reject") : undefined;
  const spike = planted ?? random; // a random spike must not interrupt a planted one
  const noise = 1 + (rand() * 2 - 1) * SPEED_NOISE;
  const speedFactor = spike === "speed" ? SPIKE_SPEED_FACTOR : noise;
  const speed = round1(machine.nominalSpeed * speedFactor);

  // Units made this second. Adding rand() before flooring keeps the long-run average exact
  // (e.g. 1.5 units/s gives 1 or 2 units, averaging 1.5).
  const produced = Math.floor(speed / 60 + rand());
  const rejectRate = planted === "reject" ? PLANTED_REJECT_RATE : spike === "reject" ? SPIKE_REJECT_RATE : REJECT_RATE;
  let rejects = 0;
  for (let i = 0; i < produced; i++) {
    if (rand() < rejectRate) rejects++;
  }

  return {
    machineId: machine.id,
    ts,
    state,
    speed,
    goodCount: prev.goodCount + produced - rejects,
    rejectCount: prev.rejectCount + rejects,
  };
}

/** 8 synthetic machines on 2 lines. Names are made up: never use real plant or machine names. */
export function createMachines(): Machine[] {
  const specs: Array<[string, string, number]> = [
    ["Stamping Press A", "L1", 90],
    ["Stamping Press B", "L1", 90],
    ["Weld Cell 1", "L1", 60],
    ["Paint Booth 1", "L1", 75],
    ["CNC Mill 1", "L2", 45],
    ["CNC Mill 2", "L2", 45],
    ["Assembly Robot", "L2", 120],
    ["Packaging Line", "L2", 150],
  ];
  return specs.map(([name, lineId, nominalSpeed], i) => ({
    id: `M-${String(i + 1).padStart(2, "0")}`,
    name,
    lineId,
    nominalSpeed,
    idealCycleS: idealCycleFor(nominalSpeed),
  }));
}

/**
 * The ideal cycle is the machine's best rate, a little faster than its everyday speed. If the two were equal,
 * OEE performance would always read 100% and tell nobody anything.
 */
export function idealCycleFor(nominalSpeed: number): number {
  return Math.round((60 / (nominalSpeed * RATED_SPEED_FACTOR)) * 10_000) / 10_000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
