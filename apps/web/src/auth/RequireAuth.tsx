import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { refreshSession } from "../api/client";
import { useSession } from "./session";

/** Wraps every page except login. On a fresh page load it first tries to restore the session from the cookie. */
export function RequireAuth() {
  const status = useSession((s) => s.status);
  const location = useLocation();

  useEffect(() => {
    if (status !== "loading") return;
    const attempt = () =>
      refreshSession()
        .catch(() => false)
        .then(() => {
          // Still "loading" means the API did not answer (it may be starting up), so ask again.
          if (useSession.getState().status === "loading") timer = setTimeout(attempt, 2000);
        });
    let timer: ReturnType<typeof setTimeout> | undefined;
    void attempt();
    return () => clearTimeout(timer);
  }, [status]);

  if (status === "loading") return <p className="p-8 text-zinc-500">Connecting…</p>;
  if (status === "signedOut") return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
