import { telemetrySchema } from "@factorypulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { create } from "zustand";
import { api, refreshSession } from "../api/client";
import { useMachineList } from "../api/queries";
import { useSession } from "../auth/session";
import { HISTORY_LIMIT, useMachines } from "../store/machines";
import { startLiveClient, type LiveStatus } from "./liveClient";

export const useLiveStatus = create<{ status: LiveStatus }>()(() => ({ status: "connecting" }));

const WINDOW_MS = HISTORY_LIMIT * 1000;
const telemetryList = telemetrySchema.array();

function socketUrl(): string {
  // In production the page's host cannot forward WebSockets, so the API is addressed directly.
  const configured = import.meta.env["VITE_WS_URL"] as string | undefined;
  return configured || `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`;
}

async function backfill(lastSeen: number | null): Promise<void> {
  const oldest = Date.now() - WINDOW_MS;
  const from = Math.max(lastSeen ?? oldest, oldest);
  // `to` is given explicitly: the API allows one hour, and its clock may be a little ahead of this one.
  const readings = await api(`/telemetry?from=${from}&to=${from + WINDOW_MS}`, telemetryList);
  useMachines.getState().applyBackfill(readings);
}

function lastSeen(): number | null {
  const times = Object.values(useMachines.getState().latest).map((r) => r.ts);
  return times.length > 0 ? Math.max(...times) : null;
}

/** Streams the lines this user may see into the machine store for as long as the component is mounted. */
export function useLiveConnection(): void {
  const { data: machines } = useMachineList();
  const queryClient = useQueryClient();
  // A string, so the effect restarts only when the set of lines really changes.
  const lineKey = [...new Set(machines?.map((m) => m.lineId))].join(",");

  useEffect(() => {
    if (!lineKey) return;
    return startLiveClient({
      url: socketUrl(),
      lineIds: lineKey.split(","),
      getToken: () => useSession.getState().accessToken,
      refreshToken: refreshSession,
      lastSeen,
      backfill,
      onTelemetry: useMachines.getState().applyBatch,
      onAlert: () => void queryClient.invalidateQueries({ queryKey: ["alerts"] }),
      onStatus: (status) => {
        useLiveStatus.setState({ status });
        // Alerts raised while the connection was down were never pushed to us.
        if (status === "live") void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      },
    });
  }, [lineKey, queryClient]);
}
