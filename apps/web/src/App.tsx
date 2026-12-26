import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ApiError } from "./api/client";
import { RequireAuth } from "./auth/RequireAuth";
import { useSession } from "./auth/session";
import { Layout } from "./components/Layout";
import { AlertsPage } from "./pages/AlertsPage";
import { AuditPage } from "./pages/AuditPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DowntimePage } from "./pages/DowntimePage";
import { LoginPage } from "./pages/LoginPage";
import { useMachines } from "./store/machines";

// Loaded on demand: the chart library is larger than the rest of the app together.
const OeePage = lazy(() => import("./pages/OeePage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Asking again does not change a 4xx answer; a network error or 5xx may pass.
      retry: (failures, error) => failures < 3 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

// The next person to log in on this browser must not see the previous user's data. The user can also change without
// a logout: tabs share the refresh cookie, so a login in another tab arrives here with the next refresh.
useSession.subscribe((state, previous) => {
  if (previous.user && state.user?.id !== previous.user.id) {
    queryClient.clear();
    useMachines.getState().reset();
  }
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<DashboardPage />} />
              <Route
                path="oee"
                element={
                  <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
                    <OeePage />
                  </Suspense>
                }
              />
              <Route path="alerts" element={<AlertsPage />} />
              <Route path="audit" element={<AuditPage />} />
              <Route path="downtime" element={<DowntimePage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
