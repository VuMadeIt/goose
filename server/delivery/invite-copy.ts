/**
 * Invite copy (spec §14, Options A–D). Pure, safe on server and client.
 * The intermediary pastes one of these into their own DM; Goose never sends it.
 */
export type InviteOption = "A" | "B" | "C" | "D";

export const INVITE_OPTION_LABELS: Record<InviteOption, string> = {
  A: "Default",
  B: "Poetic",
  C: "Clearer",
  D: "In your voice",
};

export function inviteText(option: InviteOption, url: string, forwarderFirstName: string): string {
  const name = forwarderFirstName.trim() || "a friend";
  switch (option) {
    case "A":
      return `A stray goose has come to find you. 🪿\n\nSomeone in your extended circle sent something your way. It might mean nothing, or it might be the start of a great conversation.\n\nOpen it here: ${url}\n\nPassed along by ${name}.`;
    case "B":
      return `A goose drifted through the network and somehow ended up at you. 🪿\n\nThere’s a message waiting if you want to see why.\n\n${url}\n\nPassed along by ${name}.`;
    case "C":
      return `A stray goose has brought you something. 🪿\n\nA friend-of-a-friend thought you might connect with this. Curious?\n\nOpen here: ${url}\n\nPassed along by ${name}.`;
    case "D":
      return `This may sound random, but Goose thought this should reach you. 🪿\n\nIt’s a message that travelled through mutual connections and landed here.\n\n${url}\n\nI said I'd pass it on. — ${name}`;
  }
}

/** Sanitizes user-written text: trims, strips control characters (keeps newlines/tabs), caps length. */
export function cleanText(raw: string, max: number): string {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}
