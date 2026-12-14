alter table public.profiles
  add column if not exists headline text,
  add column if not exists location text,
  add column if not exists website_url text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists resume_path text,
  add column if not exists profile_visibility text not null default 'private';

alter table public.profiles drop constraint if exists profiles_profile_visibility_check;
alter table public.profiles add constraint profiles_profile_visibility_check check (profile_visibility in ('private','public'));

create table if not exists public.work_experience (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  company text not null check (length(trim(company)) between 1 and 120),
  role text not null check (length(trim(role)) between 1 and 120),
  description text,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_experience_dates_check check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists work_experience_user_sort_idx on public.work_experience(user_id, sort_order, start_date desc);

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,48}$'),
  title text not null default 'My portfolio',
  introduction text,
  theme text not null default 'editorial',
  layout text not null default 'grid',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolios_theme_check check (theme in ('editorial','minimal','studio','botanical')),
  constraint portfolios_layout_check check (layout in ('grid','case-study','masonry'))
);

create table if not exists public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 140),
  summary text,
  body text,
  cover_image_url text,
  external_url text,
  skills text[] not null default '{}',
  sort_order integer not null default 0,
  featured boolean not null default false,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists portfolio_items_order_idx on public.portfolio_items(portfolio_id, sort_order, created_at desc);

alter table public.work_experience enable row level security;
alter table public.portfolios enable row level security;
alter table public.portfolio_items enable row level security;

drop policy if exists "Members manage their own experience" on public.work_experience;
create policy "Members manage their own experience" on public.work_experience for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Public can view experience on public profiles" on public.work_experience;
create policy "Public can view experience on public profiles" on public.work_experience for select to anon, authenticated using (exists (select 1 from public.profiles p where p.id = work_experience.user_id and p.profile_visibility = 'public'));

drop policy if exists "Owners manage their portfolio" on public.portfolios;
create policy "Owners manage their portfolio" on public.portfolios for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Public can view published portfolios" on public.portfolios;
create policy "Public can view published portfolios" on public.portfolios for select to anon, authenticated using (published = true and exists (select 1 from public.profiles p where p.id = portfolios.user_id and p.profile_visibility = 'public'));

drop policy if exists "Owners manage portfolio items" on public.portfolio_items;
create policy "Owners manage portfolio items" on public.portfolio_items for all to authenticated using (exists (select 1 from public.portfolios p where p.id = portfolio_items.portfolio_id and p.user_id = (select auth.uid()))) with check (exists (select 1 from public.portfolios p where p.id = portfolio_items.portfolio_id and p.user_id = (select auth.uid())));
drop policy if exists "Public can view published portfolio items" on public.portfolio_items;
create policy "Public can view published portfolio items" on public.portfolio_items for select to anon, authenticated using (published = true and exists (select 1 from public.portfolios po join public.profiles pr on pr.id = po.user_id where po.id = portfolio_items.portfolio_id and po.published = true and pr.profile_visibility = 'public'));

drop policy if exists "Public can view public profiles" on public.profiles;
create policy "Public can view public profiles" on public.profiles for select to anon, authenticated using (profile_visibility = 'public');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars','profile-avatars',true,5242880,array['image/jpeg','image/png','image/webp']), ('member-resumes','member-resumes',false,10485760,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members upload their own avatar" on storage.objects;
create policy "Members upload their own avatar" on storage.objects for insert to authenticated with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Members update their own avatar" on storage.objects;
create policy "Members update their own avatar" on storage.objects for update to authenticated using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Members delete their own avatar" on storage.objects;
create policy "Members delete their own avatar" on storage.objects for delete to authenticated using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Anyone can view profile avatars" on storage.objects;
create policy "Anyone can view profile avatars" on storage.objects for select to anon, authenticated using (bucket_id = 'profile-avatars');

drop policy if exists "Members manage their own resumes" on storage.objects;
create policy "Members manage their own resumes" on storage.objects for all to authenticated using (bucket_id = 'member-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'member-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
