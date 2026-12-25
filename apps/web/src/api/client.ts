// The only place that talks HTTP. Adds the access token, and when it has expired swaps it for a new one and
// retries, so the rest of the app never has to think about tokens.
import { sessionSchema } from "@factorypulse/shared";
import { useSession } from "../auth/session";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Same origin as the page: Vite proxies /api in development, the web host does in production. */
const BASE = "/api";

/** Any Zod schema. Responses are parsed, so a mismatch fails here and not deep inside a component. */
interface Parser<T> {
  parse(data: unknown): T;
}

function send(path: string, init: RequestInit): Promise<Response> {
  const token = useSession.getState().accessToken;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body) headers.set("Content-Type", "application/json");
  return fetch(BASE + path, { ...init, headers });
}

let refreshing: Promise<boolean> | null = null;

/**
 * Gets a new access token with the refresh cookie. Resolves to false when the session is over.
 * Each refresh token works once, so two refreshes at the same time would look like theft and end the session.
 * Hence one shared promise per tab, and a Web Lock across tabs.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= withLock(async () => {
    const res = await fetch(`${BASE}/auth/refresh`, { method: "POST" });
    if (res.ok) {
      useSession.getState().signIn(sessionSchema.parse(await res.json()));
      return true;
    }
    // Only a clear "no" ends the session. A 502 while the API restarts must not log anyone out.
    if (res.status === 401) useSession.getState().signOut();
    return false;
  }).finally(() => (refreshing = null));
  return refreshing;
}

function withLock(task: () => Promise<boolean>): Promise<boolean> {
  return "locks" in navigator ? navigator.locks.request("fp-refresh", task) : task();
}

export async function api<T>(path: string, schema: Parser<T>, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  // A 401 from login means a wrong password, not an expired token.
  if (res.status === 401 && path !== "/auth/login" && (await refreshSession())) res = await send(path, init);
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return schema.parse(await res.json());
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: unknown };
    if (typeof body.message === "string") return body.message;
  } catch {
    // Not JSON: a proxy error page, for example.
  }
  return res.status >= 500 ? "The server is not reachable right now. Try again in a moment." : `Request failed (${res.status})`;
}

export async function logout(): Promise<void> {
  // Signed out locally even if the request fails: the button must always work.
  await fetch(`${BASE}/auth/logout`, { method: "POST" }).catch(() => undefined);
  useSession.getState().signOut();
}
