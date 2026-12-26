import { errorSchema, loginSchema, sessionSchema, type Session } from "@factorypulse/shared";
import type { FastifyReply } from "fastify";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { issueRefreshToken, REFRESH_TTL_MS, revokeByToken, rotateRefreshToken } from "../auth/refreshTokens.ts";
import type { Config } from "../config.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient, User } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

const COOKIE = "fp_refresh";
/** Every refresh stores a row, so without a limit a script could fill the database. */
const REFRESHES_PER_MINUTE = 30;

export function authRoutes(app: App, prisma: PrismaClient, config: Config): void {
  const cookieOptions = {
    httpOnly: true, // page scripts cannot read it, so an XSS bug cannot steal it
    secure: config.NODE_ENV === "production", // local development runs on plain http
    sameSite: "strict" as const, // other sites cannot make the browser send it (CSRF)
    path: "/",
  };
  // Verified against when the email is unknown, so both failures take the same time and do not reveal
  // which addresses have an account.
  const dummyHash = hashPassword("no such user");

  function startSession(reply: FastifyReply, user: User, refreshToken: string): Session {
    reply.setCookie(COOKIE, refreshToken, { ...cookieOptions, maxAge: REFRESH_TTL_MS / 1000 });
    const { id, email, role, lineId } = user;
    return { accessToken: app.jwt.sign({ sub: id, role, lineId }), user: { id, email, role, lineId } };
  }

  app.post(
    "/auth/login",
    {
      // argon2 is slow on purpose; without a limit, login would be an easy way to overload the server.
      config: { rateLimit: { max: config.LOGIN_RATE_LIMIT, timeWindow: "1 minute" } },
      schema: {
        tags: ["auth"],
        summary: "Log in. Returns a 15-minute access token and sets the refresh cookie",
        body: loginSchema,
        response: { 200: sessionSchema, 401: errorSchema, 429: errorSchema },
      },
    },
    async (req, reply) => {
      const user = await prisma.user.findUnique({ where: { email: req.body.email } });
      const valid = await verifyPassword(user?.passwordHash ?? (await dummyHash), req.body.password);
      if (!user || !valid) throw new HttpError(401, "Wrong email or password");
      return startSession(reply, user, await issueRefreshToken(prisma, user.id));
    },
  );

  app.post(
    "/auth/refresh",
    {
      config: { rateLimit: { max: REFRESHES_PER_MINUTE, timeWindow: "1 minute" } },
      schema: {
        tags: ["auth"],
        summary: "Swap the refresh cookie for a new one and a new access token",
        response: { 200: sessionSchema, 401: errorSchema, 429: errorSchema },
      },
    },
    async (req, reply) => {
      const presented = req.cookies[COOKIE];
      const rotated = presented ? await rotateRefreshToken(prisma, presented) : null;
      if (!rotated) {
        reply.clearCookie(COOKIE, cookieOptions);
        throw new HttpError(401, "Session expired. Log in again");
      }
      return startSession(reply, rotated.user, rotated.token);
    },
  );

  app.post(
    "/auth/logout",
    { schema: { tags: ["auth"], summary: "End the session", response: { 204: z.null() } } },
    async (req, reply) => {
      const presented = req.cookies[COOKIE];
      if (presented) await revokeByToken(prisma, presented);
      reply.clearCookie(COOKIE, cookieOptions).code(204);
      return null;
    },
  );
}
