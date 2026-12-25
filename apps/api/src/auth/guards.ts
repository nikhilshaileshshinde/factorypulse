// Who may do what. Every rule is enforced here in the API; the web app only hides what would be refused anyway.
import type { Role } from "@factorypulse/shared";
import type { FastifyRequest } from "fastify";
import { HttpError } from "../errors.ts";

/** What the access token says about its holder. */
export interface AccessClaims {
  sub: string;
  role: Role;
  lineId: string | null;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: AccessClaims;
    user: AccessClaims;
  }
}

/** Hook: 401 unless the request carries a valid access token. Fills `req.user`. */
export async function authenticate(req: FastifyRequest): Promise<void> {
  await req.jwtVerify();
}

/** Hook: 403 unless the user has one of these roles. Runs after `authenticate`. */
export function requireRole(...roles: Role[]) {
  return async (req: FastifyRequest): Promise<void> => {
    if (!roles.includes(req.user.role)) throw new HttpError(403, `Requires role ${roles.join(" or ")}`);
  };
}

/**
 * The line a query must be limited to, or undefined for "all lines".
 * Operators always get their own line and are refused any other.
 */
export function lineScope(user: AccessClaims, requested?: string): string | undefined {
  if (user.role !== "OPERATOR") return requested;
  // An operator without a line sees nothing, rather than everything.
  if (!user.lineId) throw new HttpError(403, "No production line assigned");
  if (requested && requested !== user.lineId) throw new HttpError(403, "Operators can only see their own line");
  return user.lineId;
}
