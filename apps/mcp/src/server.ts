// The four tools. No database driver and no process handling here, so tests can run it in memory.
import { getOee, getShiftAt, getShiftWindow, type OeeFigures, type Query } from "@factorypulse/queries";
import { ALERT_STATUSES } from "@factorypulse/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getDowntime, listAlerts, listMachines, type Range } from "./plant.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ALERTS = 100;

/** A message the model can act on, as opposed to an internal failure. */
class ToolError extends Error {}

export interface ServerOptions {
  query: Query;
  timeZone: string;
  now?: () => Date;
}

export function createServer({ query, timeZone, now = () => new Date() }: ServerOptions): McpServer {
  const server = new McpServer(
    { name: "factorypulse", version: "0.1.0" },
    {
      instructions:
        `Read-only data about a synthetic factory. Shift times are in the time zone ${timeZone}. ` +
        "To explain a low OEE, compare availability, performance and quality from get_oee first, then call " +
        "get_downtime with the same from and to.",
    },
  );

  const lineId = z.string().max(20).optional().describe('Production line, e.g. "L1"');
  const machineId = z.string().max(20).optional().describe('Machine, e.g. "M-05"');
  const instant = z.iso.datetime({ offset: true }).optional();
  const annotations = { readOnlyHint: true, openWorldHint: false };

  /** Every answer carries the current time: the model does not know it, and "last night" depends on it. */
  async function answer(work: () => Promise<object>) {
    try {
      const result = { now: now().toISOString(), ...(await work()) };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (err) {
      const known = err instanceof ToolError;
      if (!known) console.error(err); // stderr: stdout belongs to the protocol
      const text = known ? err.message : "The plant database could not answer. Try again, or a shorter time range.";
      return { isError: true, content: [{ type: "text" as const, text }] };
    }
  }

  function range(args: { from?: string | undefined; to?: string | undefined }, defaultDays: number, maxDays: number): Range {
    const to = args.to ? new Date(args.to) : now();
    const from = args.from ? new Date(args.from) : new Date(to.getTime() - defaultDays * DAY_MS);
    const length = to.getTime() - from.getTime();
    if (length <= 0) throw new ToolError("`from` must be before `to`");
    if (length > maxDays * DAY_MS) throw new ToolError(`The range may cover at most ${maxDays} days`);
    return { from, to };
  }

  /** An empty answer for a mistyped ID would read as "nothing happened", so unknown IDs are an error. */
  async function assertKnown(args: { lineId?: string | undefined; machineId?: string | undefined }) {
    const machines = await query<{ id: string; lineId: string }>(
      `SELECT id, line_id AS "lineId" FROM machines ORDER BY id`,
      [],
    );
    const lines = [...new Set(machines.map((m) => m.lineId))];
    if (args.lineId && !lines.includes(args.lineId)) throw new ToolError(`Unknown line. Lines: ${lines.join(", ")}`);
    if (args.machineId && !machines.some((m) => m.id === args.machineId)) {
      throw new ToolError(`Unknown machine. Machines: ${machines.map((m) => m.id).join(", ")}`);
    }
  }

  server.registerTool(
    "list_machines",
    {
      title: "List machines",
      description: "The machines with their line, normal speed and most recent state.",
      inputSchema: { lineId },
      annotations,
    },
    (args) =>
      answer(async () => {
        await assertKnown(args);
        return { machines: await listMachines(query, args.lineId) };
      }),
  );

  server.registerTool(
    "get_oee",
    {
      title: "Get OEE of a shift",
      description:
        "OEE (availability x performance x quality) of one shift: in total and per machine, worst machine first. " +
        "Without a date: the latest time that shift ran, or is running. Without a shift: the one running now.",
      inputSchema: {
        shiftId: z.enum(["MORNING", "AFTERNOON", "NIGHT"]).optional(),
        date: z.iso.date().optional().describe("Date the shift STARTED on, YYYY-MM-DD. Needs shiftId."),
        lineId,
        machineId,
      },
      annotations,
    },
    (args) =>
      answer(async () => {
        await assertKnown(args);
        const shift = await resolveShift(args);
        const { total, machines } = await getOee(query, { ...shift.window, lineId: args.lineId, machineId: args.machineId });
        return {
          shiftId: shift.shiftId,
          date: shift.date,
          from: new Date(shift.window.from).toISOString(),
          to: new Date(shift.window.to).toISOString(),
          stillRunning: shift.window.to > now().getTime(),
          ...(total ? { total: percentages(total) } : { note: "No telemetry was recorded in this shift" }),
          machines: machines
            .sort((a, b) => a.oee - b.oee)
            .map(({ machineId, ...figures }) => ({ machineId, ...percentages(figures) })),
        };
      }),
  );

  async function resolveShift({ shiftId, date }: { shiftId?: string | undefined; date?: string | undefined }) {
    if (!shiftId) {
      if (date) throw new ToolError("Give a shiftId together with the date");
      const current = await getShiftAt(query, { at: now(), timeZone });
      if (!current) throw new ToolError("No shift is running now. Give a shiftId");
      return { ...current, window: (await getShiftWindow(query, { ...current, timeZone }))! };
    }
    // Today's shift if it has begun, otherwise yesterday's.
    const candidates = date ? [date] : [localDate(now()), localDate(new Date(now().getTime() - DAY_MS))];
    for (const day of candidates) {
      const window = await getShiftWindow(query, { shiftId, date: day, timeZone });
      if (window && window.from <= now().getTime()) return { shiftId, date: day, window };
    }
    throw new ToolError("That shift has not started yet");
  }

  /** YYYY-MM-DD in the plant's time zone. The Swedish date format happens to be exactly that. */
  const localDate = (at: Date) => at.toLocaleDateString("sv-SE", { timeZone });

  server.registerTool(
    "get_downtime",
    {
      title: "Get downtime",
      description:
        "Number of stops and minutes of downtime, grouped by reason, machine or line. " +
        "Default range: the last 24 hours; at most 7 days. NOT_LOGGED means nobody entered a reason.",
      inputSchema: {
        from: instant.describe("ISO 8601 with offset, e.g. 2026-01-05T06:00:00Z"),
        to: instant.describe("ISO 8601 with offset. Default: now"),
        lineId,
        machineId,
        groupBy: z.enum(["reason", "machine", "line"]).default("reason"),
      },
      annotations,
    },
    (args) =>
      answer(async () => {
        await assertKnown(args);
        const r = range(args, 1, 7);
        const groups = await getDowntime(query, { ...args, ...r }, args.groupBy);
        return { from: r.from.toISOString(), to: r.to.toISOString(), groupBy: args.groupBy, groups };
      }),
  );

  server.registerTool(
    "list_alerts",
    {
      title: "List alerts",
      description:
        `Anomaly alerts raised in a time range, newest first, at most ${MAX_ALERTS}. ` +
        "SPEED_ANOMALY: value is the speed in units per minute. REJECT_ANOMALY: value is the rejected share (0 to 1). " +
        'Default range: the last 31 days, also the maximum. For "older than an hour", set `to` to one hour ago.',
      inputSchema: {
        status: z.enum(ALERT_STATUSES).optional().describe("Omit for both"),
        from: instant.describe("ISO 8601 with offset"),
        to: instant.describe("ISO 8601 with offset. Default: now"),
        lineId,
        machineId,
      },
      annotations,
    },
    (args) =>
      answer(async () => {
        await assertKnown(args);
        const r = range(args, 31, 31);
        // One more than shown, to know whether something was left out.
        const rows = await listAlerts(query, { ...args, ...r, limit: MAX_ALERTS + 1 });
        return {
          from: r.from.toISOString(),
          to: r.to.toISOString(),
          truncated: rows.length > MAX_ALERTS,
          alerts: rows.slice(0, MAX_ALERTS),
        };
      }),
  );

  return server;
}

/** Percentages with one decimal: easier to quote correctly than 0.8379310344827586. */
function percentages(f: OeeFigures) {
  const pct = (x: number) => Math.round(x * 1000) / 10;
  return {
    oeePct: pct(f.oee),
    availabilityPct: pct(f.availability),
    performancePct: pct(f.performance),
    qualityPct: pct(f.quality),
    goodCount: f.goodCount,
    rejectCount: f.rejectCount,
    monitoredMinutes: Math.round(f.plannedS / 60),
    runningMinutes: Math.round(f.runS / 60),
  };
}
