-- DRAFT for Wajeeh (J2 → migration). Not applied. Proposed name: <ts>_delivery_candidate_check.sql
-- Lets DeliveryService.createDeliveries refuse a release whose selected candidates discovery never
-- saved, before it writes anything (deliveries.candidate_row_id references discovery_candidates).
-- Server-only, like the other goose_* RPCs.

-- Returns the ids from p_ids that have no discovery_candidates row.
create function public.goose_candidate_rows_missing(p_ids uuid[]) returns table (candidate_row_id uuid)
language sql stable as $$
  select t.id from unnest(p_ids) as t(id)
  where not exists (select 1 from public.discovery_candidates c where c.id = t.id);
$$;

revoke all on function public.goose_candidate_rows_missing(uuid[]) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.goose_candidate_rows_missing(uuid[]) to service_role;
  end if;
end $$;
