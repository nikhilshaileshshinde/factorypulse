// Refresh tokens: long random strings, stored only as hashes, replaced on every use.
// All tokens descending from one login share a family. A token that was already used showing up again means two
// parties hold it, so the whole family is revoked and both must log in again.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PrismaClient, User } from "../generated/prisma/client.ts";

export const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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
  const rotated = await prisma.$transaction(async (tx) => {
    // "Revoke it if nobody has yet" in one statement: of two simultaneous requests, only one gets count 1.
    const { count } = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) return false;
    await tx.refreshToken.create({ data: next.row });
    return true;
  });

  if (!rotated) {
    await revokeFamily(prisma, current.familyId);
    return null;
  }
  return { token: next.token, user: current.user };
}

export async function revokeByToken(prisma: PrismaClient, presented: string): Promise<void> {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(presented) } });
  if (row) await revokeFamily(prisma, row.familyId);
}

async function revokeFamily(prisma: PrismaClient, familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
}
