-- Restrict checklist writes to the fields exposed by the collaboration UI.
-- Completion identity/timestamps and claims are server-managed.
revoke insert, update on table public.collaboration_checklist_items from authenticated;

grant insert (
  collaboration_id,
  parent_id,
  title,
  sort_order,
  created_by,
  deliverable_id,
  category
) on table public.collaboration_checklist_items to authenticated;

grant update (
  sort_order,
  is_complete,
  category,
  updated_at
) on table public.collaboration_checklist_items to authenticated;

create or replace function private.enforce_checklist_completion_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_complete is distinct from old.is_complete then
    if new.is_complete then
      new.completed_by := auth.uid();
      new.completed_at := pg_catalog.now();
    else
      new.completed_by := null;
      new.completed_at := null;
    end if;
  else
    new.completed_by := old.completed_by;
    new.completed_at := old.completed_at;
  end if;

  new.claimed_by := old.claimed_by;
  new.claimed_at := old.claimed_at;
  new.claim_expires_at := old.claim_expires_at;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.enforce_checklist_completion_metadata()
from public, anon, authenticated, service_role;

drop trigger if exists collaboration_checklist_completion_metadata
on public.collaboration_checklist_items;

create trigger collaboration_checklist_completion_metadata
before update on public.collaboration_checklist_items
for each row
execute function private.enforce_checklist_completion_metadata();