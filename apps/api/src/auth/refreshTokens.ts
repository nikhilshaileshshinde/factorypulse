// Refresh tokens: long random strings, stored only as hashes, replaced on every use.
// All tokens descending from one login share a family. A token that was already used showing up again means two
// parties hold it, so the whole family is revoked and both must log in again. The first 10 seconds are an exception.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, User } from "../generated/prisma/client.ts";

export const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a replaced token is still accepted. */
const REUSE_GRACE_MS = 10_000;

// SHA-256 is enough here (argon2 is for guessable secrets): 256 random bits cannot be brute-forced.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function newToken(userId: string, familyId: string) {
  const token = randomBytes(32).toString("base64url");
  const row = { userId, familyId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + REFRESH_TTL_MS) };
  return { token, row };
}

/** Starts a new family. Call after a successful login. */
export async function issueRefreshToken(prisma: PrismaClient, userId: string): Promise<string> {
  const { token, row } = newToken(userId, randomUUID());
  await prisma.refreshToken.create({ data: row });
  return token;
}

export async function rotateRefreshToken(
  prisma: PrismaClient,
  presented: string,
): Promise<{ token: string; user: User } | null> {
  const current = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(presented) },
    include: { user: true },
  });
  if (!current || current.expiresAt <= new Date()) return null;

  const next = newToken(current.userId, current.familyId);
  return prisma.$transaction(async (tx) => {
    await lockFamily(tx, current.familyId);
    const { count } = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0 && !(await wasJustReplaced(tx, current.id, current.familyId))) {
      await revokeFamily(tx, current.familyId);
      return null;
    }
    await tx.refreshToken.create({ data: next.row });
    return { token: next.token, user: current.user };
  });
}

/**
 * True when the token was replaced moments ago and its login is still valid. A page reload can lose the answer that
 * carried the new token; without this, the browser's next try would look like theft. A logout revokes the whole
 * family, so afterwards no valid token is left and the old one is refused at once.
 */
async function wasJustReplaced(tx: Prisma.TransactionClient, id: string, familyId: string): Promise<boolean> {
  const now = Date.now();
  const [replaced, stillValid] = [
    await tx.refreshToken.count({ where: { id, revokedAt: { gte: new Date(now - REUSE_GRACE_MS) } } }),
    await tx.refreshToken.count({ where: { familyId, revokedAt: null, expiresAt: { gt: new Date(now) } } }),
  ];
  return replaced > 0 && stillValid > 0;
}

export async function revokeByToken(prisma: PrismaClient, presented: string): Promise<void> {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(presented) } });
  if (!row) return;
  await prisma.$transaction(async (tx) => {
    await lockFamily(tx, row.familyId);
    await revokeFamily(tx, row.familyId);
  });
}

/** One change per family at a time, until the transaction ends. Otherwise a refresh could slip past a logout. */
async function lockFamily(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${familyId}))`;
}

async function revokeFamily(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
  await tx.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
}
