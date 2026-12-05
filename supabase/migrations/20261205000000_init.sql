-- Goose initial schema (spec §7). Owner: Wajeeh. Do not edit once applied; add a new migration.
-- RLS is enabled on every table with no permissive policies yet: only the server (service role)
-- can read or write. James (J1) proposes per-table policies as a follow-up migration.


-- ── Identity and profiles ──────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  bio text not null default '',
  interests text[] not null default '{}',
  goals text not null default '',
  instagram_handle text,
  discoverable boolean not null default true,
  delivery_opt_in boolean not null default false,
  is_fixture boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  verified_contact_hash text not null,
  verification_method text not null check (verification_method in ('email_otp', 'phone_otp')),
  verified_at timestamptz,
  upgraded_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.connection_invites (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  redeemed_by uuid references public.profiles(id) on delete set null,
  redeemed_at timestamptz
);

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  requested_by uuid not null references public.profiles(id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint friendships_canonical check (user_a < user_b),
  constraint friendships_requester check (requested_by in (user_a, user_b)),
  unique (user_a, user_b)
);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  reason text not null,
  created_at timestamptz not null default now()
);

-- ── External evidence (never accounts) ─────────────────────────────────────
create table public.external_profiles (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('instagram', 'manual_import')),
  external_id text not null,
  username text not null,
  public_bio text,
  interest_tags text[] not null default '{}',
  fetched_at timestamptz not null default now(),
  unique (platform, external_id)
);

create table public.goose_identities (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  external_profile_id uuid not null references public.external_profiles(id) on delete cascade,
  verification_status text not null default 'claimed' check (verification_status in ('claimed', 'verified')),
  primary key (profile_id, external_profile_id)
);

create table public.social_edges (
  platform text not null default 'instagram',
  source_external_id text not null,
  target_external_id text not null,
  relationship_type text not null check (relationship_type in ('follows', 'mutual')),
  provenance text not null check (provenance in ('hikerapi', 'export', 'manual', 'fixture')),
  observed_at timestamptz not null default now(),
  primary key (platform, source_external_id, target_external_id, relationship_type)
);

create table public.provider_cache (
  platform text not null,
  account_id text not null,
  data_type text not null,
  cursor text not null default '',
  payload_summary jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (platform, account_id, data_type, cursor)
);

-- ── Discovery ──────────────────────────────────────────────────────────────
create table public.discovery_runs (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  goal text not null,
  audience_spec jsonb not null,
  source text not null default 'local' check (source in ('local', 'hybrid', 'external', 'fixture')),
  status text not null default 'running' check (status in ('running', 'completed', 'partial', 'empty', 'cancelled', 'failed')),
  strong_match_count int not null default 0,
  fallback_used boolean not null default false,
  explored_intermediaries text[] not null default '{}' check (cardinality(explored_intermediaries) <= 3),
  limitations jsonb not null default '[]',
  usage_summary jsonb not null default '{}',
  deadline_at timestamptz not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.discovery_candidates (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.discovery_runs(id) on delete cascade,
  candidate_profile_id uuid references public.profiles(id) on delete cascade,
  candidate_external_id uuid references public.external_profiles(id) on delete cascade,
  relevance real not null check (relevance between 0 and 1),
  route_strength real not null check (route_strength between 0 and 1),
  confidence real not null check (confidence between 0 and 1),
  is_strong boolean not null default false,
  status text not null default 'suggested' check (status in ('suggested', 'selected', 'excluded')),
  check (num_nonnulls(candidate_profile_id, candidate_external_id) = 1)
);
create unique index discovery_candidates_run_profile on public.discovery_candidates (run_id, candidate_profile_id) where candidate_profile_id is not null;
create unique index discovery_candidates_run_external on public.discovery_candidates (run_id, candidate_external_id) where candidate_external_id is not null;

create table public.candidate_paths (
  id uuid primary key default gen_random_uuid(),
  candidate_row_id uuid not null references public.discovery_candidates(id) on delete cascade,
  intermediary_profile_id uuid references public.profiles(id) on delete cascade,
  intermediary_external_id uuid references public.external_profiles(id) on delete cascade,
  edge_kind text not null check (edge_kind in ('friendship', 'observed_mutual')),
  verified boolean not null default false,
  check (num_nonnulls(intermediary_profile_id, intermediary_external_id) = 1)
);

create table public.candidate_evidence (
  id uuid primary key default gen_random_uuid(),
  candidate_row_id uuid not null references public.discovery_candidates(id) on delete cascade,
  source_type text not null check (source_type in ('profile_interests', 'bio', 'caption', 'linked_page', 'interest_signal', 'fixture')),
  source_ref text not null,
  excerpt_or_summary text not null check (length(excerpt_or_summary) <= 500),
  observed_at timestamptz not null
);

create table public.provider_requests (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.discovery_runs(id) on delete set null,
  worker_id text,
  endpoint text not null,
  status_code int,
  billable boolean not null default true,
  reserved_at timestamptz not null default now(),
  completed_at timestamptz
);
create index provider_requests_run on public.provider_requests (run_id);

create table public.research_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.discovery_runs(id) on delete cascade,
  seq int not null,
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (run_id, seq)
);

-- ── Bottles and delivery ───────────────────────────────────────────────────
create table public.bottles (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  audience_spec jsonb not null,
  discovery_run_id uuid references public.discovery_runs(id) on delete set null,
  created_at timestamptz not null default now(),
  released_at timestamptz,
  expires_at timestamptz,
  withdrawn_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'active', 'expired', 'withdrawn')),
  idempotency_key text not null,
  unique (sender_id, idempotency_key),
  check (status = 'draft' or (released_at is not null and expires_at is not null and expires_at > released_at))
);

create table public.forward_requests (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.bottles(id) on delete cascade,
  intermediary_profile_id uuid references public.profiles(id) on delete cascade,
  intermediary_external_id uuid references public.external_profiles(id) on delete set null,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at timestamptz not null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.bottles(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'forwarded')),
  recipient_profile_id uuid references public.profiles(id) on delete cascade,
  recipient_guest_id uuid references public.guest_sessions(id) on delete cascade,
  intermediary_profile_id uuid references public.profiles(id) on delete set null,
  forward_request_id uuid references public.forward_requests(id) on delete set null,
  candidate_row_id uuid references public.discovery_candidates(id) on delete set null,
  status text not null check (status in ('pending_forward', 'link_issued', 'sent', 'opened', 'replied', 'passed', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  replied_at timestamptz,
  check (num_nonnulls(recipient_profile_id, recipient_guest_id) <= 1),
  check (channel = 'forwarded' or recipient_profile_id is not null),
  check (channel = 'in_app' or forward_request_id is not null)
);
create unique index deliveries_bottle_recipient on public.deliveries (bottle_id, recipient_profile_id) where recipient_profile_id is not null;
create unique index deliveries_bottle_candidate on public.deliveries (bottle_id, candidate_row_id) where candidate_row_id is not null;

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'recipient_invite' check (kind = 'recipient_invite'),
  bottle_id uuid not null references public.bottles(id) on delete cascade,
  delivery_id uuid not null unique references public.deliveries(id) on delete cascade,
  forward_request_id uuid not null references public.forward_requests(id) on delete cascade,
  created_by_profile_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  max_uses int not null default 1 check (max_uses > 0),
  use_count int not null default 0,
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_by_guest_id uuid references public.guest_sessions(id) on delete set null,
  redeemed_by_profile_id uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  check (use_count <= max_uses)
);

-- ── Conversations and journey ──────────────────────────────────────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.bottles(id) on delete cascade,
  delivery_id uuid not null unique references public.deliveries(id) on delete cascade,
  participant_a_profile_id uuid not null references public.profiles(id) on delete cascade,
  participant_b_profile_id uuid references public.profiles(id) on delete cascade,
  participant_b_guest_id uuid references public.guest_sessions(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(participant_b_profile_id, participant_b_guest_id) = 1)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_profile_id uuid references public.profiles(id) on delete set null,
  sender_guest_id uuid references public.guest_sessions(id) on delete set null,
  body text not null check (length(body) between 1 and 4000),
  client_nonce text not null,
  created_at timestamptz not null default now(),
  unique (conversation_id, client_nonce),
  check (num_nonnulls(sender_profile_id, sender_guest_id) = 1)
);
create index messages_conversation_created on public.messages (conversation_id, created_at);

create table public.journey_events (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.bottles(id) on delete cascade,
  seq int not null,
  type text not null,
  actor_visibility text not null default 'anonymous' check (actor_visibility in ('named', 'anonymous')),
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (bottle_id, seq)
);

-- ── Row level security: deny by default ────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'guest_sessions', 'connection_invites', 'friendships', 'blocks', 'reports',
    'external_profiles', 'goose_identities', 'social_edges', 'provider_cache',
    'discovery_runs', 'discovery_candidates', 'candidate_paths', 'candidate_evidence',
    'provider_requests', 'research_events', 'bottles', 'forward_requests', 'deliveries',
    'share_links', 'conversations', 'messages', 'journey_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- A signed-in user may read and update their own profile. Everything else goes through the server.
create policy profiles_self_select on public.profiles for select to authenticated using (auth_user_id = auth.uid());
create policy profiles_self_update on public.profiles for update to authenticated using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());
