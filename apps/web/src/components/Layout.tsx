import { Outlet } from "react-router";
import { logout } from "../api/client";
import { useSession } from "../auth/session";
import { useLiveConnection } from "../live/useLiveConnection";
import { ConnectionBadge } from "./ConnectionBadge";

export function Layout() {
  const user = useSession((s) => s.user);
  useLiveConnection();
  return (
    <div className="mx-auto max-w-330 px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-2xl font-bold">FactoryPulse</h1>
        <ConnectionBadge />
        {user && (
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-zinc-500">
              {user.email} · <span className="capitalize">{user.role.toLowerCase()}</span>
              {user.lineId && ` · Line ${user.lineId.slice(1)}`}
            </span>
            <button type="button" onClick={() => void logout()} className="cursor-pointer rounded-md border border-zinc-500/40 px-3 py-1">
              Log out
            </button>
          </div>
        )}
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
