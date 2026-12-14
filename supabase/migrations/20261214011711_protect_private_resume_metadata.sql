alter table public.profiles drop column if exists resume_path;
create table if not exists public.member_documents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  resume_path text not null,
  updated_at timestamptz not null default now()
);
alter table public.member_documents enable row level security;
drop policy if exists "Members manage their private resume metadata" on public.member_documents;
create policy "Members manage their private resume metadata" on public.member_documents for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
