-- Require a username before a profile can be marked as fully onboarded.
-- Existing completed profiles without usernames are returned to onboarding.
update public.profiles
set onboarding_completed_at = null
where onboarding_completed_at is not null
  and (username is null or btrim(username) = '');

alter table public.profiles
  add constraint profiles_onboarding_requires_username
  check (
    onboarding_completed_at is null
    or (
      username is not null
      and username ~ '^[a-z0-9_]{3,24}$'
    )
  ) not valid;
