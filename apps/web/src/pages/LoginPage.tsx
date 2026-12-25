import { sessionSchema } from "@factorypulse/shared";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { api } from "../api/client";
import { useSession } from "../auth/session";

// Public demo accounts on synthetic data, so a visitor can try each role without asking for a password.
const DEMO_PASSWORD = "factorypulse-demo";
const DEMO_ROLES = ["operator", "supervisor", "admin"] as const;

const INPUT = "w-full rounded-md border border-zinc-500/40 bg-transparent px-3 py-2";

export function LoginPage() {
  const signedIn = useSession((s) => s.status === "signedIn");
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (signedIn) return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = JSON.stringify({ email, password });
      useSession.getState().signIn(await api("/auth/login", sessionSchema, { method: "POST", body }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-3xl font-bold">FactoryPulse</h1>
      <p className="mt-1 mb-6 text-sm text-zinc-500">Live production monitoring for a synthetic plant</p>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm">Email</span>
          <input className={INPUT} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm">Password</span>
          <input className={INPUT} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="w-full cursor-pointer rounded-md bg-zinc-900 px-3 py-2 font-semibold text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900">
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      <div className="mt-8 text-sm" role="group" aria-label="Demo accounts">
        <p className="mb-2 text-zinc-500">Fill in a demo account:</p>
        <div className="flex gap-2">
          {DEMO_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              className="cursor-pointer rounded-full border border-zinc-500/40 px-3 py-1 capitalize"
              onClick={() => {
                setEmail(`${role}@factorypulse.test`);
                setPassword(DEMO_PASSWORD);
              }}
            >
              {role}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
