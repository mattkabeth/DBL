-- Enforce DBBLE's mandatory email OTP at the database boundary.
-- Supabase signs verified email-code sessions with an "otp" AMR entry.
-- Do not rely on browser localStorage as an authorization signal.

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
    where factor ->> 'method' = 'otp'
  );
$$;

revoke all on function public.has_verified_email_otp() from public, anon;
grant execute on function public.has_verified_email_otp() to authenticated;

do $$
declare
  policy_row record;
  role_list text;
  auth_gate text;
  using_expr text;
  check_expr text;
  create_sql text;
begin
  for policy_row in
    select
      n.nspname as schema_name,
      c.relname as table_name,
      p.polname as policy_name,
      p.polcmd as policy_command,
      p.polpermissive as is_permissive,
      p.polroles as role_oids,
      pg_catalog.pg_get_expr(p.polqual, p.polrelid) as using_expression,
      pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) as check_expression,
      exists (
        select 1 from unnest(p.polroles) as role_oid
        where role_oid = 0
           or role_oid = (select oid from pg_catalog.pg_roles where rolname = 'authenticated')
      ) as applies_to_authenticated,
      exists (
        select 1 from unnest(p.polroles) as role_oid
        where role_oid = 0
           or role_oid = (select oid from pg_catalog.pg_roles where rolname = 'anon')
      ) as applies_to_anon
    from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'storage')
      and c.relkind in ('r', 'p')
      and (
        0 = any(p.polroles)
        or (select oid from pg_catalog.pg_roles where rolname = 'authenticated') = any(p.polroles)
      )
  loop
    select string_agg(
      case when role_oid = 0 then 'public'
           else pg_catalog.quote_ident(r.rolname)
      end,
      ', ' order by case when role_oid = 0 then 'public' else r.rolname end
    )
    into role_list
    from unnest(policy_row.role_oids) as role_oid
    left join pg_catalog.pg_roles r on r.oid = role_oid;

    auth_gate := case
      when policy_row.applies_to_anon
        then '(auth.role() = ''anon'' OR public.has_verified_email_otp())'
      else 'public.has_verified_email_otp()'
    end;

    using_expr := case
      when policy_row.using_expression is null then null
      else '(' || policy_row.using_expression || ') AND ' || auth_gate
    end;
    check_expr := case
      when policy_row.check_expression is null then null
      else '(' || policy_row.check_expression || ') AND ' || auth_gate
    end;

    execute format(
      'drop policy %I on %I.%I',
      policy_row.policy_name,
      policy_row.schema_name,
      policy_row.table_name
    );

    create_sql := format(
      'create policy %I on %I.%I as %s for %s to %s',
      policy_row.policy_name,
      policy_row.schema_name,
      policy_row.table_name,
      case when policy_row.is_permissive then 'permissive' else 'restrictive' end,
      case policy_row.policy_command
        when 'r' then 'select'
        when 'a' then 'insert'
        when 'w' then 'update'
        when 'd' then 'delete'
        else 'all'
      end,
      role_list
    );

    if using_expr is not null then
      create_sql := create_sql || ' using (' || using_expr || ')';
    end if;
    if check_expr is not null then
      create_sql := create_sql || ' with check (' || check_expr || ')';
    end if;

    execute create_sql;
  end loop;
end;
$$;