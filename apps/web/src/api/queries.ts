import { downtimeSchema, machineSchema, oeeSchema, oeeTrendSchema, shiftsSchema } from "@factorypulse/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "./client";

const machinesSchema = machineSchema.array();

/** The machines this user may see (operators only get their own line). They never change while the app is open. */
export function useMachineList() {
  return useQuery({ queryKey: ["machines"], queryFn: () => api("/machines", machinesSchema), staleTime: Infinity });
}

/** Which shift a report is about. `lineId` is absent for "all lines". */
export interface ShiftSelection {
  shiftId: string;
  date: string;
  lineId?: string;
}

// OEE moves slowly and costs the database real work, so it is refreshed twice a minute, not every second.
const OEE_REFRESH_MS = 30_000;

export function useShifts() {
  return useQuery({ queryKey: ["shifts"], queryFn: () => api("/shifts", shiftsSchema), staleTime: 60_000 });
}

function useShiftReport<T>(path: string, schema: { parse(data: unknown): T }, selection: ShiftSelection | null) {
  const params = new URLSearchParams({ ...selection }).toString();
  return useQuery({
    queryKey: [path, params],
    queryFn: () => api(`${path}?${params}`, schema),
    enabled: selection !== null,
    staleTime: OEE_REFRESH_MS,
    refetchInterval: OEE_REFRESH_MS,
    placeholderData: keepPreviousData, // keep showing the old numbers while a new selection loads
  });
}

export const useOee = (selection: ShiftSelection | null) => useShiftReport("/kpi/oee", oeeSchema, selection);
export const useOeeTrend = (selection: ShiftSelection | null) => useShiftReport("/kpi/oee/trend", oeeTrendSchema, selection);

const downtimeList = downtimeSchema.array();

/** Stops of the last `hours` hours. */
export function useDowntime(hours: number) {
  return useQuery({
    queryKey: ["downtime", hours],
    queryFn: () => api(`/downtime?from=${Date.now() - hours * 3_600_000}`, downtimeList),
    refetchInterval: 10_000,
  });
}
