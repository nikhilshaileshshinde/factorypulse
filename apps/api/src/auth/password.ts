// argon2id password hashing with Node's built-in crypto, so there is no native add-on to compile or trust.
// Hashes use the standard PHC string ($argon2id$v=19$m=...,t=...,p=...$salt$hash). The parameters travel with
// each hash, so they can be raised later without breaking existing passwords.
import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

// OWASP's recommended minimum for argon2id: 19 MiB of memory, 2 passes, 1 lane.
const DEFAULTS = { memory: 19_456, passes: 2, parallelism: 1 };
const TAG_LENGTH = 32;

const b64 = (bytes: Buffer) => bytes.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await argon2Async("argon2id", { message: password, nonce, tagLength: TAG_LENGTH, ...DEFAULTS });
  const { memory, passes, parallelism } = DEFAULTS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(nonce)}$${b64(tag)}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export async function verifyPassword(phc: string, password: string): Promise<boolean> {
  const match = PHC.exec(phc);
  if (!match) return false;
  const [, memory, passes, parallelism, salt, hash] = match;
  const expected = Buffer.from(hash!, "base64");
  const actual = await argon2Async("argon2id", {
    message: password,
    nonce: Buffer.from(salt!, "base64"),
    tagLength: expected.length,
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
  });
  // Constant-time comparison: the response time must not reveal how many bytes matched.
  return timingSafeEqual(actual, expected);
}
