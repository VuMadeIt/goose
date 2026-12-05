-- Delivery/messaging store RPCs and schema additions (J2, promoted from supabase/migrations/20261205040000_delivery_store_rpc.sql by Wajeeh).
-- Owner of record: Wajeeh (migrations). Do not edit once applied; add a new migration.
-- Server-only RPCs behind PgDeliveryStore (server/delivery/pg-store.ts). Same conventions as
-- supabase/migrations/20261205030000_auth_profile_repo_rpc.sql: full-row jsonb inserts, whitelisted jsonb patches,
-- execute revoked from anon/authenticated and granted to service_role.

-- ── Schema additions ───────────────────────────────────────────────────────
-- Suggested recipients shown to the intermediary: [{ "candidateRowId": uuid, "label": text }].
-- Labels are for the intermediary (their own network), never shown to the sender.
alter table public.forward_requests
  add column suggestions jsonb not null default '[]' check (jsonb_typeof(suggestions) = 'array');
-- The intermediary's private note for someone they picked themselves. Never shown to the sender.
alter table public.deliveries
  add column recipient_label text check (length(recipient_label) <= 120);
-- Who closed the conversation (a profile or a guest id). `blocks` only covers profile pairs.
alter table public.conversations
  add column closed_by_participant_id uuid;

-- Per-participant read marker for unread counts. Participant is a profile or guest id.
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  participant_id uuid not null,
  last_read_at timestamptz not null,
  primary key (conversation_id, participant_id)
);
alter table public.conversation_reads enable row level security;

create index deliveries_recipient_profile on public.deliveries (recipient_profile_id) where recipient_profile_id is not null;
create index deliveries_recipient_guest on public.deliveries (recipient_guest_id) where recipient_guest_id is not null;
create index deliveries_forward_request on public.deliveries (forward_request_id) where forward_request_id is not null;
create index forward_requests_intermediary on public.forward_requests (intermediary_profile_id) where intermediary_profile_id is not null;
create index share_links_forward_request on public.share_links (forward_request_id);
create index conversations_participant_a on public.conversations (participant_a_profile_id);
create index conversations_participant_b_profile on public.conversations (participant_b_profile_id) where participant_b_profile_id is not null;
create index conversations_participant_b_guest on public.conversations (participant_b_guest_id) where participant_b_guest_id is not null;

-- ── Deliveries ─────────────────────────────────────────────────────────────
-- Unique (bottle, recipient) / (bottle, candidate) violations surface as 23505 → conflict.
create function public.goose_delivery_insert(p_row jsonb) returns setof public.deliveries
language sql as $$
  insert into public.deliveries select * from jsonb_populate_record(null::public.deliveries, p_row) returning *;
$$;

create function public.goose_delivery_get(p_id uuid) returns setof public.deliveries
language sql stable as $$ select * from public.deliveries where id = p_id; $$;

create function public.goose_delivery_update(p_id uuid, p_patch jsonb) returns setof public.deliveries
language sql as $$
  update public.deliveries set
    status                  = case when p_patch ? 'status' then p_patch->>'status' else status end,
    recipient_profile_id    = case when p_patch ? 'recipient_profile_id' then (p_patch->>'recipient_profile_id')::uuid else recipient_profile_id end,
    recipient_guest_id      = case when p_patch ? 'recipient_guest_id' then (p_patch->>'recipient_guest_id')::uuid else recipient_guest_id end,
    intermediary_profile_id = case when p_patch ? 'intermediary_profile_id' then (p_patch->>'intermediary_profile_id')::uuid else intermediary_profile_id end,
    replied_at              = case when p_patch ? 'replied_at' then (p_patch->>'replied_at')::timestamptz else replied_at end,
    recipient_label         = case when p_patch ? 'recipient_label' then p_patch->>'recipient_label' else recipient_label end
  where id = p_id returning *;
$$;

-- Null filters are ignored. p_recipient_guests matches only non-null guest recipients.
create function public.goose_deliveries_find(p_bottle uuid, p_recipient_profile uuid, p_recipient_guests uuid[], p_forward_request uuid)
returns setof public.deliveries
language sql stable as $$
  select * from public.deliveries
  where (p_bottle is null or bottle_id = p_bottle)
    and (p_recipient_profile is null or recipient_profile_id = p_recipient_profile)
    and (p_recipient_guests is null or recipient_guest_id = any(p_recipient_guests))
    and (p_forward_request is null or forward_request_id = p_forward_request)
  order by created_at, id limit 500;
$$;

-- ── Forward requests ───────────────────────────────────────────────────────
create function public.goose_forward_request_insert(p_row jsonb) returns setof public.forward_requests
language sql as $$
  insert into public.forward_requests select * from jsonb_populate_record(null::public.forward_requests, p_row) returning *;
$$;

create function public.goose_forward_request_get(p_id uuid) returns setof public.forward_requests
language sql stable as $$ select * from public.forward_requests where id = p_id; $$;

create function public.goose_forward_request_by_hash(p_hash text) returns setof public.forward_requests
language sql stable as $$ select * from public.forward_requests where token_hash = p_hash; $$;

create function public.goose_forward_request_update(p_id uuid, p_patch jsonb) returns setof public.forward_requests
language sql as $$
  update public.forward_requests set
    token_hash              = case when p_patch ? 'token_hash' then p_patch->>'token_hash' else token_hash end,
    intermediary_profile_id = case when p_patch ? 'intermediary_profile_id' then (p_patch->>'intermediary_profile_id')::uuid else intermediary_profile_id end,
    status                  = case when p_patch ? 'status' then p_patch->>'status' else status end,
    decided_at              = case when p_patch ? 'decided_at' then (p_patch->>'decided_at')::timestamptz else decided_at end,
    expires_at              = case when p_patch ? 'expires_at' then (p_patch->>'expires_at')::timestamptz else expires_at end,
    suggestions             = case when p_patch ? 'suggestions' then p_patch->'suggestions' else suggestions end
  where id = p_id returning *;
$$;

create function public.goose_forward_requests_find(p_bottle uuid, p_intermediary uuid) returns setof public.forward_requests
language sql stable as $$
  select * from public.forward_requests
  where (p_bottle is null or bottle_id = p_bottle) and (p_intermediary is null or intermediary_profile_id = p_intermediary)
  order by created_at, id limit 500;
$$;

-- ── Share links (single-use recipient invites) ─────────────────────────────
create function public.goose_share_link_insert(p_row jsonb) returns setof public.share_links
language sql as $$
  insert into public.share_links select * from jsonb_populate_record(null::public.share_links, p_row) returning *;
$$;

create function public.goose_share_link_by_hash(p_hash text) returns setof public.share_links
language sql stable as $$ select * from public.share_links where token_hash = p_hash; $$;

create function public.goose_share_links_find(p_bottle uuid, p_forward_request uuid) returns setof public.share_links
language sql stable as $$
  select * from public.share_links
  where (p_bottle is null or bottle_id = p_bottle) and (p_forward_request is null or forward_request_id = p_forward_request)
  order by id limit 500;
$$;

create function public.goose_share_link_revoke(p_id uuid, p_at timestamptz) returns void
language sql as $$ update public.share_links set revoked_at = p_at where id = p_id and revoked_at is null; $$;

-- Atomic claim: locks the row, then checks owner, revocation, expiry and use limit.
-- Returns claimed | already_yours | used_up | revoked | expired | not_found.
create function public.goose_share_link_claim(p_id uuid, p_guest uuid, p_profile uuid, p_now timestamptz) returns text
language plpgsql as $$
declare l public.share_links;
begin
  if num_nonnulls(p_guest, p_profile) <> 1 then
    raise exception 'claim needs exactly one redeemer' using errcode = 'check_violation';
  end if;
  select * into l from public.share_links where id = p_id for update;
  if not found then return 'not_found'; end if;
  if (p_guest is not null and l.redeemed_by_guest_id = p_guest) or (p_profile is not null and l.redeemed_by_profile_id = p_profile) then
    return 'already_yours';
  end if;
  if l.revoked_at is not null then return 'revoked'; end if;
  if p_now >= l.expires_at then return 'expired'; end if;
  if l.use_count >= l.max_uses then return 'used_up'; end if;
  update public.share_links
    set use_count = use_count + 1, redeemed_at = p_now, redeemed_by_guest_id = p_guest, redeemed_by_profile_id = p_profile
    where id = p_id;
  return 'claimed';
end $$;

-- ── Conversations ──────────────────────────────────────────────────────────
-- One conversation per delivery: returns no row if one already exists (caller fetches it).
create function public.goose_conversation_insert(p_row jsonb) returns setof public.conversations
language sql as $$
  insert into public.conversations select * from jsonb_populate_record(null::public.conversations, p_row)
  on conflict (delivery_id) do nothing returning *;
$$;

create function public.goose_conversation_get(p_id uuid) returns setof public.conversations
language sql stable as $$ select * from public.conversations where id = p_id; $$;

create function public.goose_conversation_by_delivery(p_delivery uuid) returns setof public.conversations
language sql stable as $$ select * from public.conversations where delivery_id = p_delivery; $$;

create function public.goose_conversations_for(p_ids uuid[]) returns setof public.conversations
language sql stable as $$
  select * from public.conversations
  where participant_a_profile_id = any(p_ids) or participant_b_profile_id = any(p_ids) or participant_b_guest_id = any(p_ids)
  order by created_at desc limit 500;
$$;

-- First close wins; closing again is a no-op.
create function public.goose_conversation_close(p_id uuid, p_by uuid) returns void
language sql as $$
  update public.conversations set closed_by_participant_id = p_by where id = p_id and closed_by_participant_id is null;
$$;

-- ── Messages ───────────────────────────────────────────────────────────────
-- Idempotent by (conversation, client_nonce): returns no row on a retry (caller fetches it).
create function public.goose_message_insert(p_row jsonb) returns setof public.messages
language sql as $$
  insert into public.messages select * from jsonb_populate_record(null::public.messages, p_row)
  on conflict (conversation_id, client_nonce) do nothing returning *;
$$;

create function public.goose_message_by_nonce(p_conversation uuid, p_nonce text) returns setof public.messages
language sql stable as $$ select * from public.messages where conversation_id = p_conversation and client_nonce = p_nonce; $$;

create function public.goose_messages_of(p_conversation uuid) returns setof public.messages
language sql stable as $$
  select * from public.messages where conversation_id = p_conversation order by created_at, id limit 1000;
$$;

create function public.goose_read_set(p_conversation uuid, p_participant uuid, p_at timestamptz) returns void
language sql as $$
  insert into public.conversation_reads (conversation_id, participant_id, last_read_at) values (p_conversation, p_participant, p_at)
  on conflict (conversation_id, participant_id) do update set last_read_at = excluded.last_read_at;
$$;

create function public.goose_read_get(p_conversation uuid, p_participant uuid) returns timestamptz
language sql stable as $$
  select last_read_at from public.conversation_reads where conversation_id = p_conversation and participant_id = p_participant;
$$;

-- ── Server-only ────────────────────────────────────────────────────────────
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'goose_delivery_insert', 'goose_delivery_get', 'goose_delivery_update', 'goose_deliveries_find',
      'goose_forward_request_insert', 'goose_forward_request_get', 'goose_forward_request_by_hash', 'goose_forward_request_update', 'goose_forward_requests_find',
      'goose_share_link_insert', 'goose_share_link_by_hash', 'goose_share_links_find', 'goose_share_link_revoke', 'goose_share_link_claim',
      'goose_conversation_insert', 'goose_conversation_get', 'goose_conversation_by_delivery', 'goose_conversations_for', 'goose_conversation_close',
      'goose_message_insert', 'goose_message_by_nonce', 'goose_messages_of', 'goose_read_set', 'goose_read_get'
    ])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;
