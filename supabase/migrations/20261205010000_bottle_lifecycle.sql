-- Bottle lifecycle (W2, spec §1 and §7). Owner: Wajeeh. Do not edit once applied; add a new migration.
-- Server-time expiry and withdrawal as single transactions, so every lane revokes the same way.
-- All functions are server-only: execute is revoked from anon and authenticated.

-- ── Retry-safe release bookkeeping ─────────────────────────────────────────
alter table public.bottles
  add column deliveries_created_at timestamptz,
  add column delivery_count int not null default 0 check (delivery_count >= 0),
  add column selected_candidate_row_ids uuid[] not null default '{}' check (cardinality(selected_candidate_row_ids) <= 5);

create index bottles_sender_created on public.bottles (sender_id, created_at desc);
create index bottles_active_expiry on public.bottles (expires_at) where status = 'active';
create index forward_requests_bottle on public.forward_requests (bottle_id);
create index share_links_bottle on public.share_links (bottle_id);
create index deliveries_bottle on public.deliveries (bottle_id);

-- ── Links and forward requests never outlive their bottle (clamped on write) ─
create function public.goose_clamp_to_bottle_expiry() returns trigger
language plpgsql as $$
declare b_expires timestamptz;
begin
  select expires_at into b_expires from public.bottles where id = new.bottle_id;
  if b_expires is null then
    raise exception 'bottle % is not released', new.bottle_id using errcode = 'check_violation';
  end if;
  -- Clamp rather than reject: callers often compute "now() + ttl" a moment after the bottle did.
  new.expires_at := least(new.expires_at, b_expires);
  return new;
end $$;

create trigger share_links_within_bottle before insert or update of expires_at on public.share_links
  for each row execute function public.goose_clamp_to_bottle_expiry();
create trigger forward_requests_within_bottle before insert or update of expires_at on public.forward_requests
  for each row execute function public.goose_clamp_to_bottle_expiry();

-- ── Liveness: call inside every redeem and first-reply transaction ─────────
-- Expiry blocks new deliveries and first replies. It never touches existing conversations.
create function public.bottle_is_live(p_bottle uuid, p_now timestamptz default now()) returns boolean
language sql stable as $$
  select exists (
    select 1 from public.bottles
    where id = p_bottle and status = 'active' and expires_at > p_now
  );
$$;

-- Revokes everything that could still start a new delivery or first reply for one bottle.
create function public.goose_revoke_bottle_access(p_bottle uuid, p_now timestamptz, p_forward_status text) returns void
language sql as $$
  update public.forward_requests set status = p_forward_status, decided_at = coalesce(decided_at, p_now)
    where bottle_id = p_bottle and status = 'pending';
  update public.share_links set revoked_at = p_now
    where bottle_id = p_bottle and revoked_at is null and redeemed_at is null;
$$;

-- Flips due active bottles to expired. Returns only the ids this call changed, so the
-- caller emits exactly one bottle.expired per bottle even with concurrent sweeps.
create function public.expire_due_bottles(p_now timestamptz default now())
returns table (bottle_id uuid, sender_id uuid)
language plpgsql as $$
declare r record;
begin
  for r in
    update public.bottles b set status = 'expired'
      where b.status = 'active' and b.expires_at <= p_now
      returning b.id, b.sender_id
  loop
    perform public.goose_revoke_bottle_access(r.id, p_now, 'expired');
    update public.deliveries set status = 'expired'
      where deliveries.bottle_id = r.id and status in ('pending_forward', 'link_issued', 'sent', 'opened');
    bottle_id := r.id;
    sender_id := r.sender_id;
    return next;
  end loop;
end $$;

-- Sender-only withdrawal. Returns true only for the call that actually withdrew it.
create function public.withdraw_bottle(p_bottle uuid, p_sender uuid, p_now timestamptz default now()) returns boolean
language plpgsql as $$
declare changed int;
begin
  update public.bottles set status = 'withdrawn', withdrawn_at = p_now
    where id = p_bottle and sender_id = p_sender and status = 'active' and expires_at > p_now;
  get diagnostics changed = row_count;
  if changed = 0 then return false; end if;
  perform public.goose_revoke_bottle_access(p_bottle, p_now, 'revoked');
  return true;
end $$;

revoke all on function public.goose_clamp_to_bottle_expiry() from public;
revoke all on function public.bottle_is_live(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.goose_revoke_bottle_access(uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function public.expire_due_bottles(timestamptz) from public, anon, authenticated;
revoke all on function public.withdraw_bottle(uuid, uuid, timestamptz) from public, anon, authenticated;
