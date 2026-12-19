create table if not exists private.declan_tutor_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0)
);

revoke all on table private.declan_tutor_rate_limits from public, anon, authenticated, service_role;
alter table private.declan_tutor_rate_limits enable row level security;

create or replace function private.reserve_declan_tutor_request(p_user_id uuid)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_started_at timestamptz;
  v_request_count integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_user_id is null then
    raise exception 'A user id is required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 17)
  );

  select r.window_started_at, r.request_count
    into v_window_started_at, v_request_count
    from private.declan_tutor_rate_limits r
    where r.user_id = p_user_id
    for update;

  if v_window_started_at is not null
     and v_window_started_at > v_now - interval '60 seconds'
     and v_request_count >= 12 then
    return query select false,
      greatest(1, ceil(extract(epoch from (v_window_started_at + interval '60 seconds' - v_now)))::integer);
    return;
  end if;

  insert into private.declan_tutor_rate_limits (user_id, window_started_at, request_count)
  values (p_user_id, v_now, 1)
  on conflict (user_id) do update
    set window_started_at = case
          when private.declan_tutor_rate_limits.window_started_at <= v_now - interval '60 seconds'
            then v_now
          else private.declan_tutor_rate_limits.window_started_at
        end,
        request_count = case
          when private.declan_tutor_rate_limits.window_started_at <= v_now - interval '60 seconds'
            then 1
          else private.declan_tutor_rate_limits.request_count + 1
        end;

  return query select true, 0;
end;
$$;

revoke all on function private.reserve_declan_tutor_request(uuid)
from public, anon, authenticated;
grant execute on function private.reserve_declan_tutor_request(uuid) to service_role;