import Redis from "ioredis";
import { env } from "$env/dynamic/private";
import type { CookieSerializeOptions } from "cookie";

const redis = new Redis(env.REDIS_URL ?? "redis://localhost:6379");

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days, sliding
const KEY_PREFIX = "session:";

export const SESSION_COOKIE: CookieSerializeOptions & { name: string; path: string } = {
  name: "session",
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: env.NODE_ENV === "production",
  maxAge: SESSION_TTL_SECONDS,
};

function key(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}`;
}

/** Creates a new session for the given userId and returns the session ID. */
export async function createSession(userId: string): Promise<string> {
  const sessionId = crypto.randomUUID();
  await redis.set(key(sessionId), userId, "EX", SESSION_TTL_SECONDS);
  return sessionId;
}

/**
 * Retrieves the userId for a session and slides the expiration window.
 * Returns null if the session does not exist or has expired.
 */
export async function getSession(sessionId: string): Promise<string | null> {
  const k = key(sessionId);
  const [[, userId]] = await redis
    .multi()
    .get(k)
    .expire(k, SESSION_TTL_SECONDS)
    .exec() as [[null, string | null], [null, number]];
  return userId;
}

export const ACTIVE_PROFILE_COOKIE = "active-profile";

/** Destroys a session (logout). */
export async function destroySession(sessionId: string): Promise<void> {
  await redis.del(key(sessionId));
}
