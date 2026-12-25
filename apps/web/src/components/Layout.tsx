import { NavLink, Outlet } from "react-router";
import { logout } from "../api/client";
import { useSession } from "../auth/session";
import { useLiveConnection } from "../live/useLiveConnection";
import { ConnectionBadge } from "./ConnectionBadge";

const PAGES = [
  { to: "/", label: "Live" },
  { to: "/oee", label: "OEE" },
  { to: "/downtime", label: "Downtime" },
];

export function Layout() {
  const user = useSession((s) => s.user);
  useLiveConnection();
  return (
    <div className="mx-auto max-w-330 px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-2xl font-bold">FactoryPulse</h1>
        <nav className="flex gap-1" aria-label="Main">
          {PAGES.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className="rounded-md px-3 py-1.5 text-zinc-500 aria-[current=page]:bg-zinc-500/15 aria-[current=page]:font-semibold aria-[current=page]:text-inherit"
            >
              {label}
            </NavLink>
          ))}
        </nav>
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
