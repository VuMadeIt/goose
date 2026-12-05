-- Auth/profile repository RPCs (J1, promoted from server/auth/repo-rpc.draft.sql by Wajeeh).
-- Owner of record: Wajeeh (migrations). Do not edit once applied; add a new migration.
-- Server-only RPCs behind the Postgres repositories in server/profiles/pg-repo.ts and
-- server/auth/pg-guest-repo.ts. Same pattern as 20261205020000_bottle_repo_rpc.sql:
-- execute is revoked from anon/authenticated and granted to service_role.
-- Inserts take a full row as jsonb (jsonb_populate_record), updates take a jsonb patch of
-- whitelisted columns: a key that is present is written (null included), a missing key is kept.

-- ── Schema addition ────────────────────────────────────────────────────────
-- One guest session per verified contact: the same email gets the same guest back.
create unique index guest_sessions_contact on public.guest_sessions (verified_contact_hash);

-- ── Profiles ───────────────────────────────────────────────────────────────
create function public.goose_profiles_get(p_ids uuid[]) returns setof public.profiles
language sql stable as $$ select * from public.profiles where id = any(p_ids); $$;

create function public.goose_profile_by_auth(p_auth uuid) returns setof public.profiles
language sql stable as $$ select * from public.profiles where auth_user_id = p_auth; $$;

-- Returns no row on a duplicate id or auth user, so the caller reports a conflict.
create function public.goose_profile_insert(p_row jsonb) returns setof public.profiles
language sql as $$
  insert into public.profiles select * from jsonb_populate_record(null::public.profiles, p_row)
  on conflict do nothing returning *;
$$;

create function public.goose_profile_update(p_id uuid, p_patch jsonb) returns setof public.profiles
language sql as $$
  update public.profiles set
    display_name     = case when p_patch ? 'display_name' then p_patch->>'display_name' else display_name end,
    bio              = case when p_patch ? 'bio' then p_patch->>'bio' else bio end,
    interests        = case when p_patch ? 'interests' then array(select jsonb_array_elements_text(p_patch->'interests')) else interests end,
    goals            = case when p_patch ? 'goals' then p_patch->>'goals' else goals end,
    instagram_handle = case when p_patch ? 'instagram_handle' then p_patch->>'instagram_handle' else instagram_handle end,
    discoverable     = case when p_patch ? 'discoverable' then (p_patch->>'discoverable')::boolean else discoverable end,
    delivery_opt_in  = case when p_patch ? 'delivery_opt_in' then (p_patch->>'delivery_opt_in')::boolean else delivery_opt_in end,
    updated_at       = now()
  where id = p_id returning *;
$$;

-- ── Friendships (canonical pair: user_a < user_b) ──────────────────────────
create function public.goose_friendship_get(p_id uuid) returns setof public.friendships
language sql stable as $$ select * from public.friendships where id = p_id; $$;

create function public.goose_friendship_pair(p_a uuid, p_b uuid) returns setof public.friendships
language sql stable as $$
  select * from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b);
$$;

create function public.goose_friendship_insert(p_row jsonb) returns setof public.friendships
language sql as $$
  insert into public.friendships select * from jsonb_populate_record(null::public.friendships, p_row)
  on conflict do nothing returning *;
$$;

create function public.goose_friendship_update(p_id uuid, p_patch jsonb) returns setof public.friendships
language sql as $$
  update public.friendships set
    status       = case when p_patch ? 'status' then p_patch->>'status' else status end,
    requested_by = case when p_patch ? 'requested_by' then (p_patch->>'requested_by')::uuid else requested_by end,
    accepted_at  = case when p_patch ? 'accepted_at' then (p_patch->>'accepted_at')::timestamptz else accepted_at end
  where id = p_id returning *;
$$;

create function public.goose_friendships_of(p_profile uuid) returns setof public.friendships
language sql stable as $$
  select * from public.friendships where user_a = p_profile or user_b = p_profile order by created_at limit 1000;
$$;

-- ── Connection invites (single-use codes, hash stored) ─────────────────────
create function public.goose_connection_invite_insert(p_row jsonb) returns setof public.connection_invites
language sql as $$
  insert into public.connection_invites select * from jsonb_populate_record(null::public.connection_invites, p_row) returning *;
$$;

create function public.goose_connection_invite_by_hash(p_hash text) returns setof public.connection_invites
language sql stable as $$ select * from public.connection_invites where code_hash = p_hash; $$;

-- True only for the call that redeemed it.
create function public.goose_connection_invite_redeem(p_id uuid, p_by uuid, p_at timestamptz) returns boolean
language sql as $$
  with r as (
    update public.connection_invites set redeemed_by = p_by, redeemed_at = p_at
    where id = p_id and redeemed_by is null and redeemed_at is null returning 1
  ) select exists (select 1 from r);
$$;

-- ── Blocks and reports ─────────────────────────────────────────────────────
create function public.goose_block(p_blocker uuid, p_blocked uuid) returns void
language sql as $$
  insert into public.blocks (blocker_id, blocked_id) values (p_blocker, p_blocked) on conflict do nothing;
$$;

create function public.goose_unblock(p_blocker uuid, p_blocked uuid) returns void
language sql as $$ delete from public.blocks where blocker_id = p_blocker and blocked_id = p_blocked; $$;

create function public.goose_blocked_either_way(p_a uuid, p_b uuid) returns boolean
language sql stable as $$
  select exists (select 1 from public.blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;

create function public.goose_report_insert(p_row jsonb) returns setof public.reports
language sql as $$
  insert into public.reports select * from jsonb_populate_record(null::public.reports, p_row) returning *;
$$;

-- ── Guest sessions ─────────────────────────────────────────────────────────
create function public.goose_guest_get(p_id uuid) returns setof public.guest_sessions
language sql stable as $$ select * from public.guest_sessions where id = p_id; $$;

create function public.goose_guest_by_contact(p_hash text) returns setof public.guest_sessions
language sql stable as $$ select * from public.guest_sessions where verified_contact_hash = p_hash; $$;

create function public.goose_guests_upgraded_to(p_profile uuid) returns setof public.guest_sessions
language sql stable as $$ select * from public.guest_sessions where upgraded_profile_id = p_profile; $$;

create function public.goose_guest_insert(p_row jsonb) returns setof public.guest_sessions
language sql as $$
  insert into public.guest_sessions select * from jsonb_populate_record(null::public.guest_sessions, p_row)
  on conflict do nothing returning *;
$$;

create function public.goose_guest_update(p_id uuid, p_patch jsonb) returns setof public.guest_sessions
language sql as $$
  update public.guest_sessions set
    verified_at         = case when p_patch ? 'verified_at' then (p_patch->>'verified_at')::timestamptz else verified_at end,
    upgraded_profile_id = case when p_patch ? 'upgraded_profile_id' then (p_patch->>'upgraded_profile_id')::uuid else upgraded_profile_id end
  where id = p_id returning *;
$$;

-- ── Server-only ────────────────────────────────────────────────────────────
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'goose_profiles_get', 'goose_profile_by_auth', 'goose_profile_insert', 'goose_profile_update',
      'goose_friendship_get', 'goose_friendship_pair', 'goose_friendship_insert', 'goose_friendship_update', 'goose_friendships_of',
      'goose_connection_invite_insert', 'goose_connection_invite_by_hash', 'goose_connection_invite_redeem',
      'goose_block', 'goose_unblock', 'goose_blocked_either_way', 'goose_report_insert',
      'goose_guest_get', 'goose_guest_by_contact', 'goose_guests_upgraded_to', 'goose_guest_insert', 'goose_guest_update'
    ])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;
