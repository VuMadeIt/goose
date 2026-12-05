-- Bottle repository RPCs (W2). Owner: Wajeeh. Do not edit once applied; add a new migration.
-- The server's Postgres BottleRepo (server/bottles/pg-repo.ts) calls only these functions, so the
-- same SQL runs under Supabase (`rpc`) and in-process Postgres tests. Server-only: execute is
-- revoked from anon/authenticated and granted to service_role.

-- Insert; on a duplicate (sender, idempotency key) returns no row so the caller can fetch the winner.
create function public.goose_bottle_insert(
  p_id uuid, p_sender uuid, p_body text, p_audience_spec jsonb, p_discovery_run uuid,
  p_created_at timestamptz, p_released_at timestamptz, p_expires_at timestamptz,
  p_idempotency_key text, p_selected uuid[], p_delivery_count int
) returns setof public.bottles
language sql as $$
  insert into public.bottles (id, sender_id, body, audience_spec, discovery_run_id, created_at, released_at, expires_at,
                              status, idempotency_key, selected_candidate_row_ids, delivery_count)
  values (p_id, p_sender, p_body, p_audience_spec, p_discovery_run, p_created_at, p_released_at, p_expires_at,
          'active', p_idempotency_key, p_selected, p_delivery_count)
  on conflict (sender_id, idempotency_key) do nothing
  returning *;
$$;

create function public.goose_bottle_get(p_id uuid) returns setof public.bottles
language sql stable as $$ select * from public.bottles where id = p_id; $$;

create function public.goose_bottle_by_key(p_sender uuid, p_key text) returns setof public.bottles
language sql stable as $$ select * from public.bottles where sender_id = p_sender and idempotency_key = p_key; $$;

create function public.goose_bottles_of(p_sender uuid) returns setof public.bottles
language sql stable as $$ select * from public.bottles where sender_id = p_sender order by created_at desc limit 200; $$;

create function public.goose_bottles_due(p_now timestamptz) returns setof public.bottles
language sql stable as $$ select * from public.bottles where status = 'active' and expires_at <= p_now limit 500; $$;

create function public.goose_bottle_mark_delivered(p_id uuid, p_at timestamptz, p_count int) returns setof public.bottles
language sql as $$
  update public.bottles set deliveries_created_at = p_at, delivery_count = p_count where id = p_id returning *;
$$;

-- Conditional status change. Only active → expired / withdrawn exist. Revocation of open forward
-- requests and unredeemed links happens in the same transaction. Returns no row if the bottle was
-- no longer in p_from (another writer won), so each bottle.* event is emitted once.
create function public.goose_bottle_transition(p_id uuid, p_from text, p_to text, p_now timestamptz) returns setof public.bottles
language plpgsql as $$
declare r public.bottles;
begin
  if p_from <> 'active' or p_to not in ('expired', 'withdrawn') then
    raise exception 'unsupported bottle transition % -> %', p_from, p_to using errcode = 'check_violation';
  end if;
  update public.bottles
    set status = p_to, withdrawn_at = case when p_to = 'withdrawn' then p_now else withdrawn_at end
    where id = p_id and status = p_from
    returning * into r;
  if not found then return; end if;
  perform public.goose_revoke_bottle_access(p_id, p_now, case when p_to = 'withdrawn' then 'revoked' else 'expired' end);
  if p_to = 'expired' then
    update public.deliveries set status = 'expired'
      where bottle_id = p_id and status in ('pending_forward', 'link_issued', 'sent', 'opened');
  end if;
  return next r;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.goose_bottle_insert(uuid, uuid, text, jsonb, uuid, timestamptz, timestamptz, timestamptz, text, uuid[], int)',
    'public.goose_bottle_get(uuid)', 'public.goose_bottle_by_key(uuid, text)', 'public.goose_bottles_of(uuid)',
    'public.goose_bottles_due(timestamptz)', 'public.goose_bottle_mark_delivered(uuid, timestamptz, int)',
    'public.goose_bottle_transition(uuid, text, text, timestamptz)',
    -- lifecycle functions from 20261205010000
    'public.bottle_is_live(uuid, timestamptz)', 'public.expire_due_bottles(timestamptz)', 'public.withdraw_bottle(uuid, uuid, timestamptz)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;
