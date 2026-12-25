import type { Telemetry } from "@factorypulse/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ApiError } from "./api/client";
import { RequireAuth } from "./auth/RequireAuth";
import { useSession } from "./auth/session";
import { Layout } from "./components/Layout";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { useMachines } from "./store/machines";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Asking again does not change a 4xx answer; a network error or 5xx may pass.
      retry: (failures, error) => failures < 3 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

// The next person to log in on this browser must not see the previous user's data.
useSession.subscribe((state, previous) => {
  if (state.status === "signedOut" && previous.status === "signedIn") {
    queryClient.clear();
    useMachines.getState().reset();
  }
});

export default function App() {
  useEffect(() => {
    const worker = new Worker(new URL("./sim/simulator.worker.ts", import.meta.url), { type: "module" });
    // getState() reads the action without subscribing, so App itself never re-renders on ticks.
    const { applyBatch } = useMachines.getState();
    worker.onmessage = (e: MessageEvent<Telemetry[]>) => applyBatch(e.data);
    return () => worker.terminate();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<DashboardPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
