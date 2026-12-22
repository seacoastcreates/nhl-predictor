import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "./data";

// The morning slate email is double opt-in. A confirmation token is
// "<base64url email>.<expiry day>.<HMAC>", signed with a key derived from the
// Resend API key, so there is no extra secret to manage.

const DAY = 86_400_000;
const VALID_DAYS = 7;

const sign = (payload: string, apiKey: string) =>
  createHmac("sha256", `open-net-subscribe:${apiKey}`).update(payload).digest("base64url");

// The expiry is a whole UTC day, so every token issued for one address on one
// day is identical and Resend's idempotency key stops repeat confirmation emails.
export function createSubscribeToken(email: string, apiKey: string, now = Date.now()) {
  const payload = `${Buffer.from(email).toString("base64url")}.${Math.floor(now / DAY) + VALID_DAYS}`;
  return `${payload}.${sign(payload, apiKey)}`;
}

export function verifySubscribeToken(token: string, apiKey: string, now = Date.now()): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [encoded, expiry, signature] = parts;
  const expected = Buffer.from(sign(`${encoded}.${expiry}`, apiKey));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!/^\d+$/.test(expiry) || Math.floor(now / DAY) > Number(expiry)) return null;
  return Buffer.from(encoded, "base64url").toString();
}

/**
 * Counts this visitor's signups in the last hour and records the new one.
 * Visitors are keyed by a keyed hash of their IP address; the address itself is not stored.
 */
export async function signupAllowed(ip: string, secret: string, limit: number): Promise<boolean> {
  const visitor = createHmac("sha256", `open-net-rate:${secret}`).update(ip).digest("hex");
  await sql`CREATE TABLE IF NOT EXISTS signup_attempts (visitor text NOT NULL, at timestamptz NOT NULL DEFAULT now())`;
  await sql`DELETE FROM signup_attempts WHERE at < now() - interval '1 day'`;
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM signup_attempts WHERE visitor = ${visitor} AND at > now() - interval '1 hour'`;
  if (n >= limit) return false;
  await sql`INSERT INTO signup_attempts (visitor) VALUES (${visitor})`;
  return true;
}

export function slateEmailConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_SLATE_FROM;
  const segmentId = process.env.RESEND_SLATE_SEGMENT_ID;
  return apiKey && from && segmentId ? { apiKey, from, segmentId } : null;
}
