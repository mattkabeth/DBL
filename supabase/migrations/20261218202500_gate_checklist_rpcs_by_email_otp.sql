create or replace function public.claim_collaboration_checklist_item(p_item_id uuid)
returns public.collaboration_checklist_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.collaboration_checklist_items;
begin
  if auth.uid() is null or not public.has_verified_email_otp() then
    raise exception 'Email verification is required.' using errcode = '42501';
  end if;

  update public.collaboration_checklist_items i
  set claimed_by = auth.uid(),
      claimed_at = coalesce(i.claimed_at, pg_catalog.now()),
      claim_expires_at = pg_catalog.now() + interval '90 seconds',
      updated_at = pg_catalog.now()
  where i.id = p_item_id
    and not i.is_complete
    and exists (
      select 1
      from public.collaboration_members cm
      join public.collaborations c on c.id = cm.collaboration_id
      where cm.collaboration_id = i.collaboration_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
        and c.status = 'active'
    )
    and (i.claimed_by is null or i.claim_expires_at < pg_catalog.now() or i.claimed_by = auth.uid())
  returning i.* into v_item;

  if v_item.id is null then
    raise exception 'This item is already claimed or unavailable.' using errcode = '55P03';
  end if;
  return v_item;
end;
$$;

create or replace function public.release_collaboration_checklist_item(p_item_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null or not public.has_verified_email_otp() then
    raise exception 'Email verification is required.' using errcode = '42501';
  end if;

  update public.collaboration_checklist_items i
  set claimed_by = null,
      claimed_at = null,
      claim_expires_at = null,
      updated_at = pg_catalog.now()
  where i.id = p_item_id
    and i.claimed_by = auth.uid()
    and exists (
      select 1
      from public.collaboration_members cm
      where cm.collaboration_id = i.collaboration_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    );

  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

create or replace function public.renew_collaboration_checklist_claims(p_collaboration_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null or not public.has_verified_email_otp() then
    raise exception 'Email verification is required.' using errcode = '42501';
  end if;

  update public.collaboration_checklist_items i
  set claim_expires_at = pg_catalog.now() + interval '90 seconds',
      updated_at = pg_catalog.now()
  where i.collaboration_id = p_collaboration_id
    and i.claimed_by = auth.uid()
    and not i.is_complete
    and exists (
      select 1
      from public.collaboration_members cm
      join public.collaborations c on c.id = cm.collaboration_id
      where cm.collaboration_id = i.collaboration_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
        and c.status = 'active'
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;