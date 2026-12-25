import type { SpikeKind } from "@factorypulse/shared";

/** Long enough to be seen on the chart; rejects need more readings before the count is convincing. */
const TICKS: Record<SpikeKind, number> = { speed: 5, reject: 30 };

/** Spikes requested through the API and waiting for the simulator's next ticks. */
export class SpikeQueue {
  readonly #pending = new Map<string, { kind: SpikeKind; ticks: number }>();

  plant(machineId: string, kind: SpikeKind): void {
    this.#pending.set(machineId, { kind, ticks: TICKS[kind] });
  }

  /** The spike this machine's next reading should have, if any. */
  take(machineId: string): SpikeKind | undefined {
    const spike = this.#pending.get(machineId);
    if (!spike) return undefined;
    if (--spike.ticks === 0) this.#pending.delete(machineId);
    return spike.kind;
  }
}
