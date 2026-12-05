-- Per-table RLS policies (J1, promoted from server/auth/rls-policies.draft.sql by Wajeeh).
-- Defence in depth for direct client reads and Realtime; the server uses the service role.
-- Owner of record: Wajeeh (migrations). Do not edit once applied; add a new migration.
-- Tested against the init migration in server/auth/rls-draft.test.ts (PGlite).
--
-- Model: the Next.js server uses the service role for every write and for anything that
-- needs cross-user joins (journey, discovery, delivery status). These policies are
-- defence in depth for direct client reads and Supabase Realtime subscriptions:
--   - you can read your own friendships, invites, blocks, bottles
--   - recipients can read their in-app deliveries; intermediaries their forward requests
--   - conversation members (incl. a profile a guest upgraded to) can read the conversation
--     and its messages
-- No client writes except blocks and reports. Guests have no Supabase auth: server only.
-- Tables with no policy below stay server-only (deny by default from the init migration).

create or replace function public.current_profile_id() returns uuid
  language sql stable security definer set search_path = public
as $$ select id from public.profiles where auth_user_id = auth.uid() $$;

create or replace function public.is_conversation_member(cid uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.conversations c
    left join public.guest_sessions g on g.id = c.participant_b_guest_id
    where c.id = cid
      and public.current_profile_id() is not null
      and public.current_profile_id() in (c.participant_a_profile_id, c.participant_b_profile_id, g.upgraded_profile_id)
  )
$$;

revoke all on function public.current_profile_id() from public;
revoke all on function public.is_conversation_member(uuid) from public;
grant execute on function public.current_profile_id() to authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;

-- Friends and invites
create policy friendships_member_select on public.friendships for select to authenticated
  using (public.current_profile_id() in (user_a, user_b));
create policy connection_invites_own_select on public.connection_invites for select to authenticated
  using (inviter_id = public.current_profile_id());

-- Blocks and reports (the only direct client writes)
create policy blocks_own_select on public.blocks for select to authenticated
  using (blocker_id = public.current_profile_id());
create policy blocks_own_insert on public.blocks for insert to authenticated
  with check (blocker_id = public.current_profile_id());
create policy blocks_own_delete on public.blocks for delete to authenticated
  using (blocker_id = public.current_profile_id());
create policy reports_own_insert on public.reports for insert to authenticated
  with check (reporter_id = public.current_profile_id());

-- Bottles, deliveries, forward requests
create policy bottles_sender_select on public.bottles for select to authenticated
  using (sender_id = public.current_profile_id());
create policy deliveries_recipient_select on public.deliveries for select to authenticated
  using (recipient_profile_id = public.current_profile_id());
create policy forward_requests_intermediary_select on public.forward_requests for select to authenticated
  using (intermediary_profile_id = public.current_profile_id());

-- Conversations and messages (Realtime reads)
create policy conversations_member_select on public.conversations for select to authenticated
  using (public.is_conversation_member(id));
create policy messages_member_select on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));
