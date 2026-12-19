-- Prevent self-service account-type changes from altering database authorization.
-- The account type is assigned once from validated signup metadata by the auth trigger.
revoke insert, update on table public.profiles from authenticated;
grant insert (id, display_name) on table public.profiles to authenticated;
grant update (
  display_name,
  username,
  avatar_url,
  bio,
  skills,
  updated_at,
  onboarding_completed_at,
  headline,
  location,
  website_url,
  social_links,
  profile_visibility,
  cover_image_url
) on table public.profiles to authenticated;

create or replace function private.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_type text;
begin
  v_account_type := case
    when new.raw_user_meta_data ->> 'preferred_account_type' = 'Business' then 'Business'
    else 'Talent'
  end;

  insert into public.profiles (id, display_name, account_type)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'New member'
    ),
    v_account_type
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.create_profile_for_new_user()
from public, anon, authenticated, service_role;