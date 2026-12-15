create schema if not exists private;

revoke all on schema private from public, anon, authenticated;

create table if not exists private.auth_otp_rate_limits (
  email_hash text primary key
    check (email_hash ~ '^[a-f0-9]{64}$'),
  last_sent_at timestamptz not null
);

revoke all on table private.auth_otp_rate_limits from public, anon, authenticated;
alter table private.auth_otp_rate_limits enable row level security;

create or replace function public.reserve_auth_otp_slot(p_email_hash text)
returns table (
  allowed boolean,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_sent_at timestamptz;
  v_now timestamptz := clock_timestamp();
  v_role text := current_setting('request.jwt.claim.role', true);
  v_retry_after integer;
begin
  if v_role is distinct from 'service_role' then
    raise exception 'Forbidden';
  end if;

  if p_email_hash is null or p_email_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid email hash';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_email_hash, 0)
  );

  select limits.last_sent_at
    into v_last_sent_at
    from private.auth_otp_rate_limits as limits
    where limits.email_hash = p_email_hash
    for update;

  if v_last_sent_at is not null
     and v_last_sent_at > v_now - interval '120 seconds' then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from (v_last_sent_at + interval '120 seconds' - v_now)))::integer
    );
    return query select false, v_retry_after;
    return;
  end if;

  insert into private.auth_otp_rate_limits (email_hash, last_sent_at)
  values (p_email_hash, v_now)
  on conflict (email_hash)
  do update set last_sent_at = excluded.last_sent_at;

  return query select true, 0;
end;
$$;

revoke all on function public.reserve_auth_otp_slot(text) from public, anon, authenticated;
grant execute on function public.reserve_auth_otp_slot(text) to service_role;
