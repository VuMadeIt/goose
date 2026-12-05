/**
 * Capability tokens and signatures. Raw tokens are shown once (in a link) and
 * only their SHA-256 hash is stored, so a database leak does not leak links.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** 256-bit random, URL-safe. */
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** Six-digit numeric code for human entry (OTP). */
export const newNumericCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export const hmac = (secret: string, value: string) => createHmac("sha256", secret).update(value, "utf8").digest("base64url");

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Normalised contact (email) hashed with a server secret; the raw contact is never stored. */
export const hashContact = (secret: string, contact: string) => hmac(secret, `contact:${contact.trim().toLowerCase()}`);
