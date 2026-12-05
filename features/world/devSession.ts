/**
 * Dev only, for now: with nobody signed in, act as the fixture `demo_sender` so the workspace,
 * islands and friends open straight away. The server refuses dev-login in production (404),
 * so this is a no-op there. Add `?signup` to the URL to see the real sign-up form instead.
 */
export const DEV_DEMO_PROFILE = "demo_sender";

/** `force`: switch to the demo user even if someone else is signed in (the fixture-only /dev/world). */
export async function ensureDevDemoSession({ force = false }: { force?: boolean } = {}): Promise<void> {
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("signup")) return;
  const s = await fetch("/api/auth/session", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!s?.devMode) return;
  const isDemo = s.actor?.kind === "profile" && s.actor.profileId === DEV_DEMO_PROFILE;
  if (force ? isDemo : s.actor) return;
  await fetch("/api/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ profileId: DEV_DEMO_PROFILE }),
  }).catch(() => {});
}
