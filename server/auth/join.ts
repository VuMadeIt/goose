/**
 * Join by invite (J1 + W2, demo onboarding). Someone scans a friend's invite QR, types a name, their
 * Instagram and a line about themselves, and is in: a profile, signed in on this browser, and
 * friends with the person who invited them (the inviter made the code, the joiner used it: both said yes).
 *
 * No email step, so it is only on where quick login is (GOOSE_QUICK_LOGIN_KEY; the cookie is a
 * quick-login cookie), or in dev. Every account needs an unused invite code, so nobody can join
 * without someone already on Goose inviting them, and one code makes one account.
 */
import { z } from "zod";

/** "@Name", "instagram.com/name", "https://www.instagram.com/name/?hl=en" → "name"; anything else unchanged. */
export function instagramHandleFrom(raw: string | null | undefined): string {
  const s = (raw ?? "").trim();
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i);
  return (m ? m[1] : s).replace(/^@/, "");
}

/** "climbing, film photography; startups\nbeats" → ["climbing", "film photography", "startups", "beats"] (max 10). */
export const interestsFrom = (raw: string) =>
  raw.split(/[,;\n]/).map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 10);

export const JoinInput = z.object({
  code: z.string().trim().min(1).max(200),
  displayName: z.string(),
  instagram: z.string().max(200).default(""),
  bio: z.string().max(280).default(""),
  interests: z.string().max(600).default(""),
});
