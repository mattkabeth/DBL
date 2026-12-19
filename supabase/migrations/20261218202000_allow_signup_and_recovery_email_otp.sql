create or replace function public.has_verified_email_otp()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from pg_catalog.jsonb_array_elements(
      coalesce(auth.jwt() -> 'amr', '[]'::jsonb)
    ) as factor
    where factor ->> 'method' in ('otp', 'email/signup', 'recovery')
  );
$$;

revoke all on function public.has_verified_email_otp() from public, anon;
grant execute on function public.has_verified_email_otp() to authenticated;

select set_config('request.jwt.claims','{"role":"authenticated","amr":[{"method":"email/signup","timestamp":1}]}',true),
       public.has_verified_email_otp() as signup_accepted;
select set_config('request.jwt.claims','{"role":"authenticated","amr":[{"method":"recovery","timestamp":1}]}',true),
       public.has_verified_email_otp() as recovery_accepted;
select set_config('request.jwt.claims','{"role":"authenticated","amr":[{"method":"oauth","timestamp":1}]}',true),
       public.has_verified_email_otp() as oauth_rejected;