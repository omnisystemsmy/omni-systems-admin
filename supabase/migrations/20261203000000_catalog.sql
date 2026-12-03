-- Catalog schema for Yusuf Aiman Hub: resources (products), courses, admin access and storage.
-- Public visitors can only read published rows. Only users listed in admin_users can write.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
-- No policies on purpose: the table is only read through is_admin() below.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users a
    join auth.users u on u.id = a.user_id
    where a.user_id = (select auth.uid())
      and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Resources (ebooks, infographics, cheat sheets)
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 200),
  type text not null default 'Ebook',
  category text not null default 'Ebooks',
  description text not null default '',
  mark text,
  tone text,
  tags text[] not null default '{}',
  cover_url text,
  file_url text,
  file_type text,
  download_name text,
  pages integer check (pages is null or pages > 0),
  price numeric(10, 2) check (price is null or price >= 0),
  currency text not null default 'MYR',
  buy_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_listing_idx on public.products (status, sort_order, created_at);

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Courses
-- ---------------------------------------------------------------------------
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 200),
  level text not null default 'Beginner',
  description text not null default '',
  topics text[] not null default '{}',
  cover_url text,
  price numeric(10, 2) check (price is null or price >= 0),
  currency text not null default 'MYR',
  buy_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists courses_listing_idx on public.courses (status, sort_order, created_at);

drop trigger if exists courses_touch on public.courses;
create trigger courses_touch before update on public.courses
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.courses enable row level security;

grant select on public.products, public.courses to anon, authenticated;
grant insert, update, delete on public.products, public.courses to authenticated;

drop policy if exists "Published products are public" on public.products;
create policy "Published products are public" on public.products
  for select to anon, authenticated
  using (status = 'published' or (select public.is_admin()));

drop policy if exists "Admins insert products" on public.products;
create policy "Admins insert products" on public.products
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "Admins update products" on public.products;
create policy "Admins update products" on public.products
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Admins delete products" on public.products;
create policy "Admins delete products" on public.products
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "Published courses are public" on public.courses;
create policy "Published courses are public" on public.courses
  for select to anon, authenticated
  using (status = 'published' or (select public.is_admin()));

drop policy if exists "Admins insert courses" on public.courses;
create policy "Admins insert courses" on public.courses
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "Admins update courses" on public.courses;
create policy "Admins update courses" on public.courses
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Admins delete courses" on public.courses;
create policy "Admins delete courses" on public.courses
  for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Storage: public buckets for covers and free downloads. Paid files never go here.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('covers', 'covers', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/avif']),
  ('downloads', 'downloads', true, 52428800, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload catalog files" on storage.objects;
create policy "Admins upload catalog files" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('covers', 'downloads') and (select public.is_admin()));

drop policy if exists "Admins update catalog files" on storage.objects;
create policy "Admins update catalog files" on storage.objects
  for update to authenticated
  using (bucket_id in ('covers', 'downloads') and (select public.is_admin()))
  with check (bucket_id in ('covers', 'downloads') and (select public.is_admin()));

drop policy if exists "Admins delete catalog files" on storage.objects;
create policy "Admins delete catalog files" on storage.objects
  for delete to authenticated
  using (bucket_id in ('covers', 'downloads') and (select public.is_admin()));
