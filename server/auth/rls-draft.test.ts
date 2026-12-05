/** Applies the init migration plus the J1 RLS draft to PGlite and checks access with distinct accounts. */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
let db: PGlite;
const ids: Record<string, string> = {};

async function asUser(authId: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('test.uid', $1, false)`, [authId ?? ""]);
  await db.exec("set role authenticated");
  try {
    return (await db.query<Record<string, unknown>>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create role authenticated;
    create role anon;
  `);
  const dir = join(root, "supabase", "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
  await db.exec(readFileSync(join(root, "server", "auth", "rls-policies.draft.sql"), "utf8"));
  await db.exec(`grant usage on schema public to authenticated; grant select, insert, update, delete on all tables in schema public to authenticated;`);

  for (const name of ["sender", "recipient", "stranger", "upgraded"]) {
    const auth = crypto.randomUUID();
    await db.query(`insert into auth.users (id) values ($1)`, [auth]);
    const p = await db.query<{ id: string }>(`insert into public.profiles (auth_user_id, display_name) values ($1, $2) returning id`, [auth, name]);
    ids[name] = p.rows[0].id;
    ids[`${name}_auth`] = auth;
  }
  const q = async (sql: string, p: unknown[]) => (await db.query<{ id: string }>(sql, p)).rows[0]?.id;
  const [a, b] = [ids.sender, ids.recipient].sort();
  await db.query(`insert into public.friendships (user_a, user_b, status, requested_by) values ($1, $2, 'accepted', $1)`, [a, b]);
  ids.bottle = await q(`insert into public.bottles (sender_id, body, audience_spec, released_at, expires_at, status, idempotency_key) values ($1, 'hi', '{}', now(), now() + interval '1 day', 'active', 'k') returning id`, [ids.sender]);
  ids.delivery = await q(`insert into public.deliveries (bottle_id, channel, recipient_profile_id, status) values ($1, 'in_app', $2, 'replied') returning id`, [ids.bottle, ids.recipient]);
  ids.conv = await q(`insert into public.conversations (bottle_id, delivery_id, participant_a_profile_id, participant_b_profile_id) values ($1, $2, $3, $4) returning id`, [ids.bottle, ids.delivery, ids.sender, ids.recipient]);
  await db.query(`insert into public.messages (conversation_id, sender_profile_id, body, client_nonce) values ($1, $2, 'hello', 'n1')`, [ids.conv, ids.recipient]);
  // A guest conversation whose guest later upgraded to the "upgraded" profile.
  ids.guest = await q(`insert into public.guest_sessions (verified_contact_hash, verification_method, verified_at, upgraded_profile_id) values ('h', 'email_otp', now(), $1) returning id`, [ids.upgraded]);
  const fr = await q(`insert into public.forward_requests (bottle_id, intermediary_profile_id, token_hash, expires_at) values ($1, $2, 'tok', now() + interval '1 day') returning id`, [ids.bottle, ids.recipient]);
  const d2 = await q(`insert into public.deliveries (bottle_id, channel, recipient_guest_id, forward_request_id, status) values ($1, 'forwarded', $2, $3, 'replied') returning id`, [ids.bottle, ids.guest, fr]);
  ids.guestConv = await q(`insert into public.conversations (bottle_id, delivery_id, participant_a_profile_id, participant_b_guest_id) values ($1, $2, $3, $4) returning id`, [ids.bottle, d2, ids.sender, ids.guest]);
}, 60_000);

describe("RLS draft", () => {
  it("conversation and messages are visible to members only", async () => {
    expect(await asUser(ids.sender_auth, `select id from public.conversations where id = $1`, [ids.conv])).toHaveLength(1);
    expect(await asUser(ids.recipient_auth, `select body from public.messages where conversation_id = $1`, [ids.conv])).toHaveLength(1);
    expect(await asUser(ids.stranger_auth, `select id from public.conversations`)).toHaveLength(0);
    expect(await asUser(ids.stranger_auth, `select id from public.messages`)).toHaveLength(0);
    expect(await asUser(null, `select id from public.messages`)).toHaveLength(0);
  });

  it("a profile a guest upgraded to keeps access to the guest's conversation", async () => {
    expect(await asUser(ids.upgraded_auth, `select id from public.conversations where id = $1`, [ids.guestConv])).toHaveLength(1);
    expect(await asUser(ids.upgraded_auth, `select id from public.conversations where id = $1`, [ids.conv])).toHaveLength(0);
  });

  it("clients cannot write messages directly (server enforces expiry and blocks)", async () => {
    await expect(asUser(ids.recipient_auth, `insert into public.messages (conversation_id, sender_profile_id, body, client_nonce) values ($1, $2, 'x', 'n2')`, [ids.conv, ids.recipient])).rejects.toThrow();
  });

  it("friendships are visible to the two people only", async () => {
    expect(await asUser(ids.sender_auth, `select id from public.friendships`)).toHaveLength(1);
    expect(await asUser(ids.stranger_auth, `select id from public.friendships`)).toHaveLength(0);
  });

  it("deliveries go to the recipient, forward requests to the intermediary, bottles to the sender", async () => {
    expect(await asUser(ids.recipient_auth, `select id from public.deliveries`)).toHaveLength(1);
    expect(await asUser(ids.sender_auth, `select id from public.deliveries`)).toHaveLength(0);
    expect(await asUser(ids.recipient_auth, `select id from public.forward_requests`)).toHaveLength(1);
    expect(await asUser(ids.sender_auth, `select id from public.forward_requests`)).toHaveLength(0);
    expect(await asUser(ids.sender_auth, `select id from public.bottles`)).toHaveLength(1);
    expect(await asUser(ids.recipient_auth, `select id from public.bottles`)).toHaveLength(0);
  });

  it("blocks and reports: only your own", async () => {
    await asUser(ids.sender_auth, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [ids.sender, ids.stranger]);
    await expect(asUser(ids.stranger_auth, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [ids.sender, ids.recipient])).rejects.toThrow();
    expect(await asUser(ids.stranger_auth, `select * from public.blocks`)).toHaveLength(0);
    await expect(asUser(ids.stranger_auth, `insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'profile', $2, 'x')`, [ids.sender, ids.recipient])).rejects.toThrow();
  });

  it("server-only tables stay closed to clients", async () => {
    for (const t of ["guest_sessions", "share_links", "provider_requests", "discovery_runs", "social_edges"]) {
      expect(await asUser(ids.sender_auth, `select * from public.${t}`)).toHaveLength(0);
    }
  });
});
