-- Omni Systems admin: the whole database in one go, for a NEW, EMPTY Supabase project.
-- Paste into Supabase > SQL Editor and Run once. It is every file in supabase/migrations, in order
-- (generated; edit the migrations, not this file). Seed files are left out on purpose: they hold Yusuf Aiman's content.
--
-- After it runs:
--   1. Authentication > Users > Add user (your email + password, "Auto Confirm User" on).
--   2. Run the last statement at the bottom of this file, with that email, to make the account an admin.


-- ===========================================================================
-- 20261203000000_catalog.sql
-- ===========================================================================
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


-- ===========================================================================
-- 20261203000100_private_is_admin.sql
-- ===========================================================================
-- Move is_admin() out of the exposed API schema (it was callable via /rest/v1/rpc/is_admin).
-- Policies reference the function itself, so they keep working after the move.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

alter function public.is_admin() set schema private;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- The admin dashboard checks access by reading its own row.
drop policy if exists "Users can see their own admin row" on public.admin_users;
create policy "Users can see their own admin row" on public.admin_users
  for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.admin_users to authenticated;


-- ===========================================================================
-- 20261203000200_apps_services.sql
-- ===========================================================================
-- Apps and services, managed from /admin like resources and courses.

-- ---------------------------------------------------------------------------
-- Apps
-- ---------------------------------------------------------------------------
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),
  description text not null default '',
  category text not null default 'Utilities',
  logo_url text,
  availability text not null default 'coming-soon' check (availability in ('coming-soon', 'available')),
  app_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists apps_listing_idx on public.apps (status, sort_order, created_at);
drop trigger if exists apps_touch on public.apps;
create trigger apps_touch before update on public.apps
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Services (divisions stay fixed in code: web, web-applications, desktop, mobile)
-- ---------------------------------------------------------------------------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{2,5}-[0-9]{2,3}$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  division text not null check (division in ('web', 'web-applications', 'desktop', 'mobile')),
  name text not null check (length(name) between 1 and 160),
  short_description text not null default '',
  overview text not null default '',
  capabilities text[] not null default '{}',
  deliverables text[] not null default '{}',
  suitable_for text[] not null default '{}',
  scope_considerations text[] not null default '{}',
  related_services text[] not null default '{}',
  price_from numeric(10, 2) check (price_from is null or price_from >= 0),
  currency text not null default 'MYR',
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists services_listing_idx on public.services (status, sort_order, created_at);
drop trigger if exists services_touch on public.services;
create trigger services_touch before update on public.services
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: public reads published rows, admins write
-- ---------------------------------------------------------------------------
alter table public.apps enable row level security;
alter table public.services enable row level security;

grant select on public.apps, public.services to anon, authenticated;
grant insert, update, delete on public.apps, public.services to authenticated;

drop policy if exists "Published apps are public" on public.apps;
create policy "Published apps are public" on public.apps
  for select to anon, authenticated using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert apps" on public.apps;
create policy "Admins insert apps" on public.apps
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update apps" on public.apps;
create policy "Admins update apps" on public.apps
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete apps" on public.apps;
create policy "Admins delete apps" on public.apps
  for delete to authenticated using ((select private.is_admin()));

drop policy if exists "Published services are public" on public.services;
create policy "Published services are public" on public.services
  for select to anon, authenticated using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert services" on public.services;
create policy "Admins insert services" on public.services
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update services" on public.services;
create policy "Admins update services" on public.services
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete services" on public.services;
create policy "Admins delete services" on public.services
  for delete to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261203000300_service_divisions_and_covers.sql
-- ===========================================================================
-- Service categories become data (so new ones can be created in /admin), and services get a cover image.

create table if not exists public.service_divisions (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null unique check (code ~ '^[A-Z]{2,5}$'),
  name text not null check (length(name) between 1 and 120),
  short_name text not null default '',
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists service_divisions_touch on public.service_divisions;
create trigger service_divisions_touch before update on public.service_divisions
  for each row execute function public.touch_updated_at();

insert into public.service_divisions (id, code, name, short_name, slug, description, sort_order) values
  ('web', 'WEB', 'Website Development', 'Websites', 'website-development', 'Professional websites designed to establish your digital presence, communicate your business and connect with your audience.', 10),
  ('web-applications', 'WAS', 'Web Application and Systems Development', 'Web apps', 'web-applications', 'Custom web applications and business systems designed to manage data, automate workflows and support business operations.', 20),
  ('desktop', 'DSK', 'Desktop Software Development', 'Desktop', 'desktop-software', 'Purpose built desktop applications and computer based software designed for productivity, data processing and specialised workflows.', 30),
  ('mobile', 'MOB', 'Mobile Application Development', 'Mobile', 'mobile-applications', 'Mobile and progressive web applications that connect users, services and business operations across supported devices.', 40)
on conflict (id) do nothing;

-- Services now point at the table instead of a fixed list.
alter table public.services drop constraint if exists services_division_check;
alter table public.services drop constraint if exists services_division_fkey;
alter table public.services add constraint services_division_fkey
  foreign key (division) references public.service_divisions (id) on update cascade on delete restrict;

alter table public.services add column if not exists cover_url text;

alter table public.service_divisions enable row level security;
grant select on public.service_divisions to anon, authenticated;
grant insert, update, delete on public.service_divisions to authenticated;

drop policy if exists "Service categories are public" on public.service_divisions;
create policy "Service categories are public" on public.service_divisions
  for select to anon, authenticated using (true);
drop policy if exists "Admins insert service categories" on public.service_divisions;
create policy "Admins insert service categories" on public.service_divisions
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update service categories" on public.service_divisions;
create policy "Admins update service categories" on public.service_divisions
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete service categories" on public.service_divisions;
create policy "Admins delete service categories" on public.service_divisions
  for delete to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261204000000_portfolio.sql
-- ===========================================================================
-- Portfolio content (yusufaiman.me), managed from the admin: projects, skills and updates.
-- Same rules as the hub tables: anyone can read published rows, only admins (private.is_admin()) can write.

-- ---------------------------------------------------------------------------
-- Projects
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 160),
  category text not null default 'Websites',
  stage text not null default 'Completed' check (stage in ('Completed', 'In development')),
  description text not null default '',
  summary text not null default '',
  technologies text[] not null default '{}',
  cover_url text,
  live_url text,
  details_available boolean not null default false, -- true when the site has a full case study for it
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Skills
-- ---------------------------------------------------------------------------
create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),
  primary_category text not null,
  secondary_categories text[] not null default '{}',
  description text not null default '',
  icon text not null default '', -- icon key on the portfolio (usually the slug); empty means the slug
  verification text not null default 'confirmed' check (verification in ('confirmed', 'project_based', 'needs_verification')),
  related_projects text[] not null default '{}', -- project slugs
  keywords text[] not null default '{}',
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Updates (news, milestones, announcements)
-- ---------------------------------------------------------------------------
create table if not exists public.updates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 200),
  kind text not null default 'News',
  summary text not null default '',
  body text not null default '',
  cover_url text,
  link_url text,
  published_on date not null default current_date,
  tags text[] not null default '{}',
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at triggers, grants and RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['projects', 'skills', 'updates'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s', t);
    execute format('create trigger %1$s_touch before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('grant select on public.%1$s to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%1$s to authenticated', t);
    execute format('drop policy if exists "Published %1$s are public" on public.%1$s', t);
    execute format('create policy "Published %1$s are public" on public.%1$s for select to anon, authenticated using (status = ''published'' or (select private.is_admin()))', t);
    execute format('drop policy if exists "Admins insert %1$s" on public.%1$s', t);
    execute format('create policy "Admins insert %1$s" on public.%1$s for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins update %1$s" on public.%1$s', t);
    execute format('create policy "Admins update %1$s" on public.%1$s for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins delete %1$s" on public.%1$s', t);
    execute format('create policy "Admins delete %1$s" on public.%1$s for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

create index if not exists projects_order_idx on public.projects (sort_order, created_at);
create index if not exists skills_order_idx on public.skills (sort_order, created_at);
create index if not exists updates_published_idx on public.updates (published_on desc);


-- ===========================================================================
-- 20261205000000_experiences_achievements.sql
-- ===========================================================================
-- Portfolio: experience and achievements, managed from the admin like projects and skills.
-- Same rules: anyone can read published rows, only admins (private.is_admin()) can write.

-- ---------------------------------------------------------------------------
-- Experience (roles: professional, leadership, entrepreneurship…)
-- ---------------------------------------------------------------------------
create table if not exists public.experiences (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 160),        -- the role, e.g. "Founder & Software Developer"
  organisation text not null default '',
  category text not null default 'Professional',                       -- a filter on the portfolio
  period text not null default '',                                     -- shown as written, e.g. "2026 — Present"
  is_current boolean not null default false,
  description text not null default '',
  skills text[] not null default '{}',
  logo_url text,
  link_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Achievements (awards, recognitions, milestones)
-- ---------------------------------------------------------------------------
create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 160),
  organisation text not null default '',
  category text not null default 'Academic',
  year text not null default '',
  description text not null default '',
  cover_url text,
  link_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at triggers, grants and RLS (same as the other portfolio tables)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['experiences', 'achievements'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s', t);
    execute format('create trigger %1$s_touch before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('grant select on public.%1$s to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%1$s to authenticated', t);
    execute format('drop policy if exists "Published %1$s are public" on public.%1$s', t);
    execute format('create policy "Published %1$s are public" on public.%1$s for select to anon, authenticated using (status = ''published'' or (select private.is_admin()))', t);
    execute format('drop policy if exists "Admins insert %1$s" on public.%1$s', t);
    execute format('create policy "Admins insert %1$s" on public.%1$s for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins update %1$s" on public.%1$s', t);
    execute format('create policy "Admins update %1$s" on public.%1$s for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins delete %1$s" on public.%1$s', t);
    execute format('create policy "Admins delete %1$s" on public.%1$s for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

create index if not exists experiences_order_idx on public.experiences (sort_order, created_at);
create index if not exists achievements_order_idx on public.achievements (sort_order, created_at);


-- ===========================================================================
-- 20261205000100_about_sections.sql
-- ===========================================================================
-- Portfolio: the About page, one row per section, managed from the admin.
-- Same rules as the other portfolio tables: anyone can read published rows, only admins (private.is_admin()) can write.
--
-- kind      what the section shows
--   hero      title, body (one paragraph), items = stats { title: value, meta: label }
--   text      title, body (paragraphs separated by a blank line)
--   facts     title, items { title: label, text: value }
--   timeline  title, items { meta: period, title, subtitle, text }
--   list      title, optional body, items { title, text }
create table if not exists public.about_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),   -- also the #anchor on the page
  kind text not null default 'text' check (kind in ('hero', 'text', 'facts', 'timeline', 'list')),
  eyebrow text not null default '',                                     -- small label, also the section's tab
  title text not null check (length(title) between 1 and 200),         -- *words* become the italic accent
  body text not null default '',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists about_sections_touch on public.about_sections;
create trigger about_sections_touch before update on public.about_sections for each row execute function public.touch_updated_at();
alter table public.about_sections enable row level security;
grant select on public.about_sections to anon, authenticated;
grant insert, update, delete on public.about_sections to authenticated;

drop policy if exists "Published about_sections are public" on public.about_sections;
create policy "Published about_sections are public" on public.about_sections for select to anon, authenticated
  using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert about_sections" on public.about_sections;
create policy "Admins insert about_sections" on public.about_sections for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update about_sections" on public.about_sections;
create policy "Admins update about_sections" on public.about_sections for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete about_sections" on public.about_sections;
create policy "Admins delete about_sections" on public.about_sections for delete to authenticated using ((select private.is_admin()));

create index if not exists about_sections_order_idx on public.about_sections (sort_order, created_at);


-- ===========================================================================
-- 20261205000200_resumes.sql
-- ===========================================================================
-- Portfolio: resumes built in the admin's Resume builder. /resume shows the featured published one.
-- Same rules as the other portfolio tables: anyone can read published rows, only admins (private.is_admin()) can write.
--
-- Experience, projects, achievements and skills are picked from the site's own tables by slug:
--   experiences, projects  jsonb [{ "slug": "...", "bullets": ["...", ...] }]   (bullets are written for this resume)
--   achievements, skills   text[] of slugs, in the chosen order
--   education              jsonb [{ "meta": period, "title": qualification, "subtitle": institution, "text": details, one per line }]
--   additional             jsonb [{ "title": label, "text": value }]   (languages, interests…)
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 160),          -- internal name, e.g. "Software Developer — October 2026"
  full_name text not null default '',
  headline text not null default '',
  location text not null default '',
  email text not null default '',
  phone text not null default '',
  website text,
  linkedin text,
  github text,
  summary text not null default '',
  experiences jsonb not null default '[]'::jsonb check (jsonb_typeof(experiences) = 'array'),
  projects jsonb not null default '[]'::jsonb check (jsonb_typeof(projects) = 'array'),
  achievements text[] not null default '{}',
  skills text[] not null default '{}',
  education jsonb not null default '[]'::jsonb check (jsonb_typeof(education) = 'array'),
  additional jsonb not null default '[]'::jsonb check (jsonb_typeof(additional) = 'array'),
  pdf_url text,                                                          -- optional uploaded PDF; otherwise the page prints to PDF
  featured boolean not null default false,                               -- the one shown at /resume
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists resumes_touch on public.resumes;
create trigger resumes_touch before update on public.resumes for each row execute function public.touch_updated_at();
alter table public.resumes enable row level security;
grant select on public.resumes to anon, authenticated;
grant insert, update, delete on public.resumes to authenticated;

drop policy if exists "Published resumes are public" on public.resumes;
create policy "Published resumes are public" on public.resumes for select to anon, authenticated
  using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert resumes" on public.resumes;
create policy "Admins insert resumes" on public.resumes for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update resumes" on public.resumes;
create policy "Admins update resumes" on public.resumes for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete resumes" on public.resumes;
create policy "Admins delete resumes" on public.resumes for delete to authenticated using ((select private.is_admin()));

create index if not exists resumes_order_idx on public.resumes (sort_order, created_at);


-- ===========================================================================
-- 20261205000300_skill_logos.sql
-- ===========================================================================
-- Skills can carry an uploaded logo (Storage bucket "covers", folder skills/<slug>).
-- When set, the portfolio shows it instead of the built-in brand icon for the skill's icon key.
alter table public.skills add column if not exists logo_url text;


-- ===========================================================================
-- 20261205000400_project_details.sql
-- ===========================================================================
-- Every project gets its own page on the portfolio. Everything on that page beyond the card lives in details:
--   { year, organisation, role, type, overview, background, challenges[{title,text}], objectives[], solution,
--     features[{title,text}], stack[{title,meta,text}], architectureSummary, architecture[{title,text}],
--     contributions[], process[{title,text}], insights[{title,challenge,approach,solution,learning}],
--     outcomes[], gallery[{image,title,text}], links[{title,url}] }
-- Paragraph fields separate paragraphs with a blank line. The admin requires the core fields before publishing.
alter table public.projects add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.projects drop constraint if exists projects_details_is_object;
alter table public.projects add constraint projects_details_is_object check (jsonb_typeof(details) = 'object');


-- ===========================================================================
-- 20261205000500_hub_events.sql
-- ===========================================================================
-- Visitor activity on the hub, for the admin dashboard: downloads, buy clicks, app opens and WhatsApp enquiries.
-- Anyone may record an event (the hub runs with the publishable key); only admins can read them.
-- No personal data is stored: no IP, no user agent, no user id. Just what was clicked, and when.

create table if not exists public.hub_events (
  id bigint generated always as identity primary key,
  event text not null check (event in ('download', 'buy_click', 'app_open', 'enquiry_click')),
  item_type text check (item_type in ('resource', 'course', 'app', 'service')),
  item_slug text check (char_length(item_slug) <= 200),
  item_title text check (char_length(item_title) <= 200),
  path text check (char_length(path) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists hub_events_created_at_idx on public.hub_events (created_at desc);
create index if not exists hub_events_event_created_at_idx on public.hub_events (event, created_at desc);

alter table public.hub_events enable row level security;

-- Visitors can only add rows, never read, change or delete them. created_at is always the server's time.
revoke all on public.hub_events from anon, authenticated;
grant insert (event, item_type, item_slug, item_title, path) on public.hub_events to anon, authenticated;
grant select, delete on public.hub_events to authenticated;

drop policy if exists "Anyone records hub events" on public.hub_events;
create policy "Anyone records hub events" on public.hub_events for insert to anon, authenticated with check (true);

drop policy if exists "Admins read hub events" on public.hub_events;
create policy "Admins read hub events" on public.hub_events for select to authenticated using ((select private.is_admin()));

drop policy if exists "Admins delete hub events" on public.hub_events;
create policy "Admins delete hub events" on public.hub_events for delete to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261205000600_site_events.sql
-- ===========================================================================
-- Real visitor analytics for both sites, for the admin dashboard.
-- hub_events becomes site_events and also records page views, plus portfolio events
-- (resume downloads, contact form sends, outbound clicks).
-- Still no personal data: no IP, no user agent, no account. A visit carries:
--   - a random session id that lives only in that browser tab (sessionStorage);
--   - the referring domain (first page of a visit only);
--   - a device class (mobile / tablet / desktop).
-- dashboard_stats() does the counting in the database, so the admin loads one small JSON object.

alter table if exists public.hub_events rename to site_events;
alter index if exists public.hub_events_created_at_idx rename to site_events_created_at_idx;
alter index if exists public.hub_events_event_created_at_idx rename to site_events_event_created_at_idx;

alter table public.site_events
  add column if not exists site text not null default 'hub',
  add column if not exists session_id text,
  add column if not exists referrer text,
  add column if not exists device text;

alter table public.site_events drop constraint if exists hub_events_event_check;
alter table public.site_events drop constraint if exists hub_events_item_type_check;
alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events drop constraint if exists site_events_item_type_check;
alter table public.site_events drop constraint if exists site_events_site_check;
alter table public.site_events drop constraint if exists site_events_session_id_check;
alter table public.site_events drop constraint if exists site_events_referrer_check;
alter table public.site_events drop constraint if exists site_events_device_check;

alter table public.site_events
  add constraint site_events_site_check check (site in ('hub', 'portfolio')),
  add constraint site_events_event_check check (event in (
    'page_view', 'download', 'buy_click', 'app_open', 'enquiry_click', 'resume_download', 'contact_submit', 'outbound_click')),
  add constraint site_events_item_type_check check (item_type in ('resource', 'course', 'app', 'service', 'project', 'resume', 'page', 'link')),
  add constraint site_events_session_id_check check (char_length(session_id) <= 64),
  add constraint site_events_referrer_check check (char_length(referrer) <= 200),
  add constraint site_events_device_check check (device in ('mobile', 'tablet', 'desktop'));

create index if not exists site_events_site_created_at_idx on public.site_events (site, created_at desc);

-- Visitors may only add rows, with these columns; created_at is always the server's time.
revoke all on public.site_events from anon, authenticated;
grant insert (site, event, item_type, item_slug, item_title, path, session_id, referrer, device) on public.site_events to anon, authenticated;
grant select, delete on public.site_events to authenticated;

drop policy if exists "Anyone records hub events" on public.site_events;
drop policy if exists "Admins read hub events" on public.site_events;
drop policy if exists "Admins delete hub events" on public.site_events;
drop policy if exists "Anyone records site events" on public.site_events;
drop policy if exists "Admins read site events" on public.site_events;
drop policy if exists "Admins delete site events" on public.site_events;
create policy "Anyone records site events" on public.site_events for insert to anon, authenticated with check (true);
create policy "Admins read site events" on public.site_events for select to authenticated using ((select private.is_admin()));
create policy "Admins delete site events" on public.site_events for delete to authenticated using ((select private.is_admin()));

-- Everything the dashboard shows, for the last `days` days (Malaysia time) and the period before it.
-- security invoker: it runs with the caller's rights, so RLS applies and only admins see anything.
create or replace function public.dashboard_stats(days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  cur as (select e.* from site_events e, bounds b where e.created_at >= b.start_at),
  prev as (select e.* from site_events e, bounds b where e.created_at >= b.prev_at and e.created_at < b.start_at),
  totals as (
    select jsonb_build_object(
      'current', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from cur group by 1) t),
      'previous', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from prev group by 1) t),
      'visitors', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from cur where event = 'page_view' group by 1) t),
      'visitors_previous', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from prev where event = 'page_view' group by 1) t),
      'visitors_all', (select count(distinct session_id) from cur where event = 'page_view'),
      'visitors_all_previous', (select count(distinct session_id) from prev where event = 'page_view')
    ) as j
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day)
    ) order by d.day), '[]') as j
    from days_series d
  ),
  pages as (
    select coalesce(jsonb_agg(t order by t.views desc), '[]') as j from (
      select site, path, count(*) as views, count(distinct session_id) as visitors
      from cur where event = 'page_view' and path is not null
      group by site, path order by count(*) desc limit 10
    ) t
  ),
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select coalesce(nullif(referrer, ''), 'Direct') as source, count(distinct session_id) as visits
      from cur where event = 'page_view'
      group by 1 order by 2 desc limit 7
    ) t
  ),
  devices as (
    select coalesce(jsonb_object_agg(device, c), '{}') as j from (
      select coalesce(device, 'desktop') as device, count(distinct session_id) as c from cur where event = 'page_view' group by 1
    ) t
  ),
  items as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, count(*) as count
      from cur where event <> 'page_view'
      group by site, event, item_type, coalesce(item_title, item_slug) order by count(*) desc limit 10
    ) t
  ),
  recent as (
    select coalesce(jsonb_agg(t order by t.created_at desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, path, device, referrer, created_at
      from site_events order by created_at desc limit 14
    ) t
  ),
  live as (
    select count(distinct session_id) as j from site_events where event = 'page_view' and created_at > now() - interval '30 minutes'
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'daily', (select j from daily),
    'pages', (select j from pages),
    'sources', (select j from sources),
    'devices', (select j from devices),
    'items', (select j from items),
    'recent', (select j from recent),
    'live', (select j from live),
    'all_time', (select count(*) from site_events)
  );
$$;

revoke all on function public.dashboard_stats(integer) from public, anon;
grant execute on function public.dashboard_stats(integer) to authenticated;


-- ===========================================================================
-- 20261205000700_social.sql
-- ===========================================================================
-- Social media: compose once in the admin, schedule, and let Supabase post to
-- Facebook Pages, Instagram, Threads, LinkedIn (profile and Company Page), YouTube and TikTok.
--
--   social_accounts       connected accounts (admins read and remove; only Edge Functions add them)
--   social_tokens         OAuth tokens. No grants for anon / authenticated: only the Edge Functions
--                         (service_role) can read them. Never shown in the admin.
--   social_oauth_states   one-time state values for the OAuth round trip (Edge Functions only)
--   social_posts          one post: text, media, when to publish
--   social_post_targets   one row per account a post goes to, with its own result
--
-- Publishing: pg_cron checks every minute; when something is due it calls the social-publish
-- Edge Function with a secret kept in Vault (name: social_cron_secret). The secret is never in git:
-- see docs/social-setup.md.

-- ---------------------------------------------------------------------------
-- Accounts and tokens
-- ---------------------------------------------------------------------------
create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('facebook', 'instagram', 'threads', 'linkedin', 'linkedin_org', 'youtube', 'tiktok')),
  external_id text not null,
  name text not null default '',
  handle text,
  avatar_url text,
  profile_url text,
  status text not null default 'connected' check (status in ('connected', 'expired', 'error')),
  status_detail text,
  token_expires_at timestamptz,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_id)
);

create table if not exists public.social_tokens (
  account_id uuid primary key references public.social_accounts (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  refresh_expires_at timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

create table if not exists public.social_oauth_states (
  state text primary key,
  provider text not null,
  verifier text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  body text not null default '' check (char_length(body) <= 65000),
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  status text not null default 'draft' check (status in ('draft', 'scheduled')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or scheduled_at is not null)
);

create table if not exists public.social_post_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts (id) on delete cascade,
  account_id uuid references public.social_accounts (id) on delete set null,
  platform text not null,
  body text,                                   -- per-platform text; null = the post's text
  options jsonb not null default '{}'::jsonb,  -- e.g. YouTube title and privacy, TikTok privacy
  status text not null default 'pending' check (status in ('pending', 'running', 'published', 'failed')),
  state jsonb not null default '{}'::jsonb,    -- progress of multi-step uploads (containers, upload ids)
  attempts integer not null default 0,
  next_attempt_at timestamptz,
  locked_until timestamptz,
  external_id text,
  external_url text,
  error text,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (post_id, account_id)
);

create index if not exists social_posts_scheduled_idx on public.social_posts (status, scheduled_at);
create index if not exists social_post_targets_post_idx on public.social_post_targets (post_id);
create index if not exists social_post_targets_due_idx on public.social_post_targets (status, next_attempt_at);

-- updated_at
create or replace function private.social_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists social_accounts_touch on public.social_accounts;
create trigger social_accounts_touch before update on public.social_accounts for each row execute function private.social_touch();
drop trigger if exists social_posts_touch on public.social_posts;
create trigger social_posts_touch before update on public.social_posts for each row execute function private.social_touch();
drop trigger if exists social_post_targets_touch on public.social_post_targets;
create trigger social_post_targets_touch before update on public.social_post_targets for each row execute function private.social_touch();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.social_accounts enable row level security;
alter table public.social_tokens enable row level security;
alter table public.social_oauth_states enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_post_targets enable row level security;

-- Tokens and OAuth states: nobody but service_role (which bypasses RLS) may touch them.
revoke all on public.social_tokens from anon, authenticated;
revoke all on public.social_oauth_states from anon, authenticated;

revoke all on public.social_accounts from anon, authenticated;
grant select, delete on public.social_accounts to authenticated;
grant update (name) on public.social_accounts to authenticated;

revoke all on public.social_posts from anon, authenticated;
grant select, insert, update, delete on public.social_posts to authenticated;

revoke all on public.social_post_targets from anon, authenticated;
grant select, insert, update, delete on public.social_post_targets to authenticated;

drop policy if exists "Admins read social accounts" on public.social_accounts;
drop policy if exists "Admins rename social accounts" on public.social_accounts;
drop policy if exists "Admins remove social accounts" on public.social_accounts;
create policy "Admins read social accounts" on public.social_accounts for select to authenticated using ((select private.is_admin()));
create policy "Admins rename social accounts" on public.social_accounts for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins remove social accounts" on public.social_accounts for delete to authenticated using ((select private.is_admin()));

drop policy if exists "Admins manage social posts" on public.social_posts;
create policy "Admins manage social posts" on public.social_posts for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "Admins manage social targets" on public.social_post_targets;
create policy "Admins manage social targets" on public.social_post_targets for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Work queue: social-publish claims due targets. skip locked lets two runs work side by side.
-- A target left 'running' past locked_until (a crashed run) is picked up again.
-- ---------------------------------------------------------------------------
create or replace function public.social_claim_targets(max_rows integer default 4, only_post uuid default null)
returns setof public.social_post_targets
language sql
volatile
security invoker
set search_path = public
as $$
  update social_post_targets t
  set status = 'running', locked_until = now() + interval '4 minutes'
  where t.id in (
    select t2.id
    from social_post_targets t2
    join social_posts p on p.id = t2.post_id
    where p.status = 'scheduled'
      and p.scheduled_at <= now()
      and (only_post is null or p.id = only_post)
      and (
        (t2.status = 'pending' and (t2.next_attempt_at is null or t2.next_attempt_at <= now()))
        or (t2.status = 'running' and t2.locked_until < now())
      )
    order by p.scheduled_at, t2.id
    limit greatest(1, least(max_rows, 20))
    for update of t2 skip locked
  )
  returning t.*;
$$;

revoke all on function public.social_claim_targets(integer, uuid) from public, anon, authenticated;
grant execute on function public.social_claim_targets(integer, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Media: public bucket (the platforms fetch files by URL), admin-only writes. 50 MB is the free-plan cap.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social', 'social', true, 52428800, array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload social media" on storage.objects;
drop policy if exists "Admins update social media" on storage.objects;
drop policy if exists "Admins delete social media" on storage.objects;
create policy "Admins upload social media" on storage.objects for insert to authenticated
  with check (bucket_id = 'social' and (select private.is_admin()));
create policy "Admins update social media" on storage.objects for update to authenticated
  using (bucket_id = 'social' and (select private.is_admin())) with check (bucket_id = 'social' and (select private.is_admin()));
create policy "Admins delete social media" on storage.objects for delete to authenticated
  using (bucket_id = 'social' and (select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Schedule: every minute, only when something is due (or mid-upload), call social-publish.
-- Daily at 03:00 Malaysia time (19:00 UTC), refresh tokens that expire soon.
-- Until the Vault secret exists, the header is empty and the function refuses the call.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function private.social_call(task text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'social_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(
    url := 'https://vxumpkyafpeazqqextka.supabase.co/functions/v1/social-publish',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := jsonb_build_object('task', task),
    timeout_milliseconds := 5000
  );
end $$;

revoke all on function private.social_call(text) from public, anon, authenticated;

create or replace function private.social_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.social_post_targets t
    join public.social_posts p on p.id = t.post_id
    where p.status = 'scheduled' and p.scheduled_at <= now()
      and ((t.status = 'pending' and (t.next_attempt_at is null or t.next_attempt_at <= now()))
        or (t.status = 'running' and t.locked_until < now()))
  ) then
    perform private.social_call('publish');
  end if;
  delete from public.social_oauth_states where created_at < now() - interval '1 hour';
end $$;

revoke all on function private.social_tick() from public, anon, authenticated;

select cron.schedule('social-publish', '* * * * *', 'select private.social_tick()');
select cron.schedule('social-refresh', '0 19 * * *', $$select private.social_call('refresh')$$);


-- ===========================================================================
-- 20261205000800_social_labels.sql
-- ===========================================================================
-- Social posts: private labels (campaign, client, series…) to sort and filter posts in the admin.
-- They are never sent to the platforms; hashtags stay in the text.
alter table public.social_posts
  add column if not exists labels text[] not null default '{}'::text[];

alter table public.social_posts drop constraint if exists social_posts_labels_check;
alter table public.social_posts
  add constraint social_posts_labels_check check (cardinality(labels) <= 20);

create index if not exists social_posts_labels_idx on public.social_posts using gin (labels);


-- ===========================================================================
-- 20261206000000_blog.sql
-- ===========================================================================
-- Blog: articles written in the admin, published on the portfolio at /blog.
--
-- content is Markdown. Besides the usual syntax it has two blocks the portfolio renders itself:
--   :::product {type="course" slug="intro-to-flutter"} :::     a card for a hub item (resource, course, app, service)
--   :::callout {type="tip"}                                    a highlighted note (tip, note, warning)
--   …markdown…
--   :::
--
-- A post is public when status = 'published' and published_at has passed, so a future published_at schedules it.
-- lang and translation_of are ready for a Malay edition of a post (phase 2); for now everything is 'en'.

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  lang text not null default 'en' check (lang in ('en', 'ms')),
  translation_of uuid references public.blog_posts (id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  excerpt text not null default '' check (length(excerpt) <= 400),
  content text not null default '' check (length(content) <= 300000),
  cover_url text,
  cover_alt text,
  category text not null default 'Guides',
  tags text[] not null default '{}',
  seo_title text check (seo_title is null or length(seo_title) <= 120),
  seo_description text check (seo_description is null or length(seo_description) <= 320),
  focus_keyword text check (focus_keyword is null or length(focus_keyword) <= 100),
  products jsonb not null default '[]'::jsonb check (jsonb_typeof(products) = 'array'),  -- [{ "type": "course", "slug": "…" }] for the closing "Get it" section
  reading_minutes integer not null default 1 check (reading_minutes > 0),
  word_count integer not null default 0 check (word_count >= 0),
  featured boolean not null default false,
  noindex boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lang, slug),
  check (status = 'draft' or published_at is not null)
);

create index if not exists blog_posts_public_idx on public.blog_posts (lang, status, published_at desc);
create index if not exists blog_posts_category_idx on public.blog_posts (category);
create index if not exists blog_posts_tags_idx on public.blog_posts using gin (tags);

drop trigger if exists blog_posts_touch on public.blog_posts;
create trigger blog_posts_touch before update on public.blog_posts
  for each row execute function public.touch_updated_at();

alter table public.blog_posts enable row level security;

revoke all on public.blog_posts from anon, authenticated;
grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;

drop policy if exists "Published posts are public" on public.blog_posts;
create policy "Published posts are public" on public.blog_posts
  for select to anon, authenticated
  using ((status = 'published' and published_at <= now()) or (select private.is_admin()));

drop policy if exists "Admins insert posts" on public.blog_posts;
create policy "Admins insert posts" on public.blog_posts
  for insert to authenticated with check ((select private.is_admin()));

drop policy if exists "Admins update posts" on public.blog_posts;
create policy "Admins update posts" on public.blog_posts
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "Admins delete posts" on public.blog_posts;
create policy "Admins delete posts" on public.blog_posts
  for delete to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261207000000_blog_analytics.sql
-- ===========================================================================
-- Blog analytics: how each article performs, from the first view to a lead on the hub.
--
-- site_events gains:
--   - campaign: "<utm_medium>:<utm_campaign>" from the link a visit arrived by, kept for that tab's visit.
--     Product cards in an article link to the hub with utm_medium=blog and utm_campaign=<slug> (English) or ms/<slug>
--     (Malay), so every hub event in that visit carries "blog:<slug>" or "blog:ms/<slug>".
--   - the event article_read: a reader reached the end of an article (and spent at least 10 seconds on it).
--
-- blog_stats(days, post_id) counts it in the database for the admin's blog pages:
--   views → visitors → read to the end → product clicks (portfolio) → hub visits → leads (hub downloads, buy clicks,
--   app opens and WhatsApp enquiries). With post_id it is one article; without, the whole blog.
-- Articles are matched by their current URL, so changing a slug starts its count again.

alter table public.site_events add column if not exists campaign text;

alter table public.site_events drop constraint if exists site_events_campaign_check;
alter table public.site_events add constraint site_events_campaign_check check (char_length(campaign) <= 150);

alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'page_view', 'download', 'buy_click', 'app_open', 'enquiry_click', 'resume_download', 'contact_submit', 'outbound_click', 'article_read'));

grant insert (campaign) on public.site_events to anon, authenticated;

create index if not exists site_events_campaign_idx on public.site_events (campaign, created_at desc) where campaign is not null;
create index if not exists site_events_site_path_idx on public.site_events (site, path, created_at desc);

-- security invoker: runs with the caller's rights, so RLS applies and only admins see anything.
create or replace function public.blog_stats(days integer default 30, post_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  posts as (
    select
      bp.id,
      case bp.lang when 'ms' then '/ms/blog/' else '/blog/' end || bp.slug as path,
      'blog:' || case bp.lang when 'ms' then 'ms/' else '' end || bp.slug as campaign
    from blog_posts bp
    where blog_stats.post_id is null or bp.id = blog_stats.post_id
  ),
  hits as (
    select ps.id, e.site, e.event, e.session_id, e.referrer, e.item_type, coalesce(e.item_title, e.item_slug) as title,
      e.created_at, e.created_at >= b.start_at as is_cur
    from site_events e
    cross join bounds b
    join posts ps on (e.site = 'portfolio' and e.path = ps.path) or (e.site = 'hub' and e.campaign = ps.campaign)
    where e.created_at >= b.prev_at
  ),
  -- The same six numbers, for any group of hits.
  measured as (
    select id, is_cur,
      count(*) filter (where site = 'portfolio' and event = 'page_view') as views,
      count(distinct session_id) filter (where site = 'portfolio' and event = 'page_view') as visitors,
      count(distinct session_id) filter (where site = 'portfolio' and event = 'article_read') as reads,
      count(*) filter (where site = 'portfolio' and event = 'buy_click') as clicks,
      count(distinct session_id) filter (where site = 'hub') as hub_visits,
      count(*) filter (where site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')) as leads
    from hits
    group by grouping sets ((id, is_cur), (is_cur))
  ),
  totals as (
    select jsonb_build_object(
      'current', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and m.is_cur), '{}'),
      'previous', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and not m.is_cur), '{}')
    ) as j
  ),
  per_post as (
    select coalesce(jsonb_object_agg(m.id, (to_jsonb(m) - 'id' - 'is_cur') || jsonb_build_object(
      'views_previous', coalesce((select p.views from measured p where p.id = m.id and not p.is_cur), 0)
    )), '{}') as j
    from measured m where m.id is not null and m.is_cur
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'views', coalesce(c.views, 0),
      'reads', coalesce(c.reads, 0),
      'clicks', coalesce(c.clicks, 0),
      'leads', coalesce(c.leads, 0)
    ) order by d.day), '[]') as j
    from days_series d
    left join (
      select (created_at at time zone 'Asia/Kuala_Lumpur')::date as day,
        count(*) filter (where site = 'portfolio' and event = 'page_view') as views,
        count(distinct session_id) filter (where site = 'portfolio' and event = 'article_read') as reads,
        count(*) filter (where site = 'portfolio' and event = 'buy_click') as clicks,
        count(*) filter (where site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')) as leads
      from hits where is_cur group by 1
    ) c on c.day = d.day
  ),
  -- One source per visit. The referrer is only recorded on the first page of a visit, so a visit without one came
  -- directly or from another page of the site.
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select source, count(*) as visits from (
        select coalesce(max(nullif(referrer, '')), 'Direct or the site') as source
        from hits where is_cur and site = 'portfolio' and event = 'page_view'
        group by coalesce(session_id, created_at::text)
      ) v
      group by 1 order by 2 desc limit 7
    ) t
  ),
  products as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select item_type, title, count(*) as count
      from hits where is_cur and site = 'portfolio' and event = 'buy_click'
      group by 1, 2 order by 3 desc limit 8
    ) t
  ),
  leads as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select event, item_type, title, count(*) as count
      from hits where is_cur and site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')
      group by 1, 2, 3 order by 4 desc limit 8
    ) t
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'posts', (select j from per_post),
    'daily', (select j from daily),
    'sources', (select j from sources),
    'products', (select j from products),
    'leads', (select j from leads)
  );
$$;

revoke all on function public.blog_stats(integer, uuid) from public, anon;
grant execute on function public.blog_stats(integer, uuid) to authenticated;


-- ===========================================================================
-- 20261208000000_newsletter.sql
-- ===========================================================================
-- Newsletter: readers subscribe from the portfolio blog, with double opt-in.
--
-- 1. The form on yusufaiman.me posts to the portfolio's /api/newsletter, which calls the Edge Function `newsletter`.
-- 2. The function (service role) saves the address as `pending` and emails a confirmation link with the row's token.
-- 3. The link opens yusufaiman.me/newsletter/confirm, which confirms through the function: status becomes `subscribed`.
-- Every email carries an unsubscribe link with the same token (yusufaiman.me/newsletter/unsubscribe).
--
-- The public has no access to this table at all: only the function writes it, and only admins read, change or delete it.
-- Stored per reader: the address, the language they signed up in and the page they were on. No IP, no name.

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  lang text not null default 'en' check (lang in ('en', 'ms')),
  status text not null default 'pending' check (status in ('pending', 'subscribed', 'unsubscribed')),
  source text check (char_length(source) <= 300),
  token uuid not null default gen_random_uuid(),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (email)
);

create unique index if not exists newsletter_subscribers_token_idx on public.newsletter_subscribers (token);
create index if not exists newsletter_subscribers_status_idx on public.newsletter_subscribers (status, created_at desc);

drop trigger if exists newsletter_subscribers_touch on public.newsletter_subscribers;
create trigger newsletter_subscribers_touch before update on public.newsletter_subscribers
  for each row execute function public.touch_updated_at();

alter table public.newsletter_subscribers enable row level security;

revoke all on public.newsletter_subscribers from anon, authenticated;
grant select, update (status, lang, unsubscribed_at), delete on public.newsletter_subscribers to authenticated;

drop policy if exists "Admins read subscribers" on public.newsletter_subscribers;
create policy "Admins read subscribers" on public.newsletter_subscribers for select to authenticated using ((select private.is_admin()));
drop policy if exists "Admins update subscribers" on public.newsletter_subscribers;
create policy "Admins update subscribers" on public.newsletter_subscribers for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete subscribers" on public.newsletter_subscribers;
create policy "Admins delete subscribers" on public.newsletter_subscribers for delete to authenticated using ((select private.is_admin()));

-- A sign-up is also a site event, so the dashboard can show it (no address is stored there).
alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'page_view', 'download', 'buy_click', 'app_open', 'enquiry_click', 'resume_download', 'contact_submit', 'outbound_click', 'article_read',
  'newsletter_signup'));


-- ===========================================================================
-- 20261209000000_newsletter_issues.sql
-- ===========================================================================
-- Newsletter issues: emails written in the admin (Blog → Newsletter) and sent to confirmed subscribers.
--
-- The admin writes an issue (subject, preview text, Markdown body, audience) and saves it here. Sending goes through
-- the Edge Function `newsletter-send` (admins only), which emails every `subscribed` address in the audience through
-- Resend, each with its own unsubscribe link, and records one row per address in `newsletter_deliveries`.
-- The deliveries make sending safe to resume: an address that already got the issue is never emailed twice.

create table if not exists public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '' check (char_length(subject) <= 200),
  preheader text not null default '' check (char_length(preheader) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  audience text not null default 'en' check (audience in ('en', 'ms', 'all')),
  post_id uuid references public.blog_posts (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  recipients integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  last_error text check (char_length(last_error) <= 1000),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists newsletter_issues_updated_idx on public.newsletter_issues (updated_at desc);

drop trigger if exists newsletter_issues_touch on public.newsletter_issues;
create trigger newsletter_issues_touch before update on public.newsletter_issues
  for each row execute function public.touch_updated_at();

alter table public.newsletter_issues enable row level security;

revoke all on public.newsletter_issues from anon, authenticated;
-- Admins write drafts. Status and counts are only changed by the send function (service role).
grant select, delete on public.newsletter_issues to authenticated;
grant insert (subject, preheader, body, audience, post_id) on public.newsletter_issues to authenticated;
grant update (subject, preheader, body, audience, post_id) on public.newsletter_issues to authenticated;

drop policy if exists "Admins read issues" on public.newsletter_issues;
create policy "Admins read issues" on public.newsletter_issues for select to authenticated using ((select private.is_admin()));
drop policy if exists "Admins insert issues" on public.newsletter_issues;
create policy "Admins insert issues" on public.newsletter_issues for insert to authenticated with check ((select private.is_admin()));
-- A sent issue is a record of what went out: it can no longer be edited.
drop policy if exists "Admins update draft issues" on public.newsletter_issues;
create policy "Admins update draft issues" on public.newsletter_issues for update to authenticated
  using ((select private.is_admin()) and status = 'draft') with check ((select private.is_admin()) and status = 'draft');
drop policy if exists "Admins delete issues" on public.newsletter_issues;
create policy "Admins delete issues" on public.newsletter_issues for delete to authenticated using ((select private.is_admin()) and status <> 'sending');

create table if not exists public.newsletter_deliveries (
  issue_id uuid not null references public.newsletter_issues (id) on delete cascade,
  subscriber_id uuid not null references public.newsletter_subscribers (id) on delete cascade,
  status text not null check (status in ('sent', 'failed')),
  provider_id text check (char_length(provider_id) <= 100),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  primary key (issue_id, subscriber_id)
);

create index if not exists newsletter_deliveries_subscriber_idx on public.newsletter_deliveries (subscriber_id);

alter table public.newsletter_deliveries enable row level security;
revoke all on public.newsletter_deliveries from anon, authenticated;
grant select on public.newsletter_deliveries to authenticated;
drop policy if exists "Admins read deliveries" on public.newsletter_deliveries;
create policy "Admins read deliveries" on public.newsletter_deliveries for select to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261210000000_item_seo.sql
-- ===========================================================================
-- SEO for hub items (resources, courses, apps, services) and portfolio projects, like blog articles have.
--   seo_title, seo_description : what Google shows; empty means the item's own title and description.
--   focus_keyword              : the search phrase the page should rank for (the admin scores the page against it).
--   content                    : the long "About" section in Markdown, written in the same editor as articles
--                                (hub items only; projects already have details).
--   faqs                       : [{ "q": "…", "a": "…" }], shown on the page and as FAQ structured data.
--   noindex                    : keep the page out of search results and the sitemap.
-- Plus site_deploys: when the admin saves a live hub item, the Edge Function `site-deploy` rebuilds the hub on
-- Vercel (its HTML is prerendered at build time), at most once a minute.

do $$
declare t text;
begin
  foreach t in array array['products', 'courses', 'apps', 'services', 'projects'] loop
    execute format('alter table public.%I add column if not exists seo_title text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists seo_description text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists focus_keyword text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists faqs jsonb not null default %L::jsonb', t, '[]');
    execute format('alter table public.%I add column if not exists noindex boolean not null default false', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_seo_lengths');
    execute format('alter table public.%I add constraint %I check (length(seo_title) <= 120 and length(seo_description) <= 320 and length(focus_keyword) <= 100)', t, t || '_seo_lengths');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_faqs_is_array');
    execute format('alter table public.%I add constraint %I check (jsonb_typeof(faqs) = %L)', t, t || '_faqs_is_array', 'array');
  end loop;
  foreach t in array array['products', 'courses', 'apps', 'services'] loop
    execute format('alter table public.%I add column if not exists content text not null default %L', t, '');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_content_length');
    execute format('alter table public.%I add constraint %I check (length(content) <= 100000)', t, t || '_content_length');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Rebuild requests (written only by the site-deploy Edge Function with the service role)
-- ---------------------------------------------------------------------------
create table if not exists public.site_deploys (
  site text primary key check (site in ('hub')),
  requested_at timestamptz,
  triggered_at timestamptz,
  last_error text
);

alter table public.site_deploys enable row level security;

drop policy if exists site_deploys_admin_read on public.site_deploys;
create policy site_deploys_admin_read on public.site_deploys for select to authenticated using ((select private.is_admin()));

revoke all on public.site_deploys from anon;
grant select on public.site_deploys to authenticated;

insert into public.site_deploys (site) values ('hub') on conflict (site) do nothing;


-- ===========================================================================
-- 20261211000000_portfolio_seo.sql
-- ===========================================================================
-- SEO for the rest of the portfolio.
-- 1. Experience and achievements get their own pages (/experience/<slug>, /achievements/<slug>) with the same SEO
--    fields as hub items (20261210000000_item_seo.sql): seo_title, seo_description, focus_keyword, content (the page's
--    main text, Markdown), faqs ([{ "q", "a" }]) and noindex.
-- 2. page_seo: one row per main portfolio page (Home, About, Work tabs, Resume, Contact), edited in the admin's
--    Page SEO screen. Empty fields keep the wording in the portfolio's code. content is a short text shown near the
--    end of the page; faqs are shown on the page and sent to Google as FAQ data.

do $$
declare t text;
begin
  foreach t in array array['experiences', 'achievements'] loop
    execute format('alter table public.%I add column if not exists seo_title text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists seo_description text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists focus_keyword text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists content text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists faqs jsonb not null default %L::jsonb', t, '[]');
    execute format('alter table public.%I add column if not exists noindex boolean not null default false', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_seo_lengths');
    execute format('alter table public.%I add constraint %I check (length(seo_title) <= 120 and length(seo_description) <= 320 and length(focus_keyword) <= 100 and length(content) <= 100000)', t, t || '_seo_lengths');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_faqs_is_array');
    execute format('alter table public.%I add constraint %I check (jsonb_typeof(faqs) = %L)', t, t || '_faqs_is_array', 'array');
  end loop;
end $$;

create table if not exists public.page_seo (
  path text primary key check (path in ('/', '/about', '/projects', '/experience', '/skills', '/achievements', '/resume', '/contact')),
  seo_title text not null default '' check (length(seo_title) <= 120),
  seo_description text not null default '' check (length(seo_description) <= 320),
  focus_keyword text not null default '' check (length(focus_keyword) <= 100),
  content text not null default '' check (length(content) <= 100000),
  faqs jsonb not null default '[]'::jsonb check (jsonb_typeof(faqs) = 'array'),
  noindex boolean not null default false,
  updated_at timestamptz not null default now()
);

drop trigger if exists page_seo_touch on public.page_seo;
create trigger page_seo_touch before update on public.page_seo
  for each row execute function public.touch_updated_at();

alter table public.page_seo enable row level security;

grant select on public.page_seo to anon, authenticated;
grant insert, update, delete on public.page_seo to authenticated;

drop policy if exists "Anyone reads page SEO" on public.page_seo;
create policy "Anyone reads page SEO" on public.page_seo for select to anon, authenticated using (true);
drop policy if exists "Admins insert page SEO" on public.page_seo;
create policy "Admins insert page SEO" on public.page_seo for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update page SEO" on public.page_seo;
create policy "Admins update page SEO" on public.page_seo for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete page SEO" on public.page_seo;
create policy "Admins delete page SEO" on public.page_seo for delete to authenticated using ((select private.is_admin()));


-- ===========================================================================
-- 20261212000000_omni_website.sql
-- ===========================================================================
-- The Omni Systems website (omnisystems.my) as a tracked site.
--
-- The website's app/api/track writes rows with site = 'website':
--   page_view, enquiry_click (WhatsApp, phone, email), contact_submit (the contact form was sent)
--   and outbound_click (links to other sites, such as live demos).
-- The hub and portfolio values stay allowed, so older rows and the blog pages keep working.
-- dashboard_stats() is the same as before plus a 'website' count in each day of `daily`.

alter table public.site_events drop constraint if exists site_events_site_check;
alter table public.site_events add constraint site_events_site_check check (site in ('website', 'hub', 'portfolio'));

alter table public.site_events drop constraint if exists site_events_item_type_check;
alter table public.site_events add constraint site_events_item_type_check check (item_type in (
  'resource', 'course', 'app', 'service', 'project', 'resume', 'page', 'link', 'product'));

-- New visits default to the website, not the hub.
alter table public.site_events alter column site set default 'website';

create or replace function public.dashboard_stats(days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  cur as (select e.* from site_events e, bounds b where e.created_at >= b.start_at),
  prev as (select e.* from site_events e, bounds b where e.created_at >= b.prev_at and e.created_at < b.start_at),
  totals as (
    select jsonb_build_object(
      'current', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from cur group by 1) t),
      'previous', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from prev group by 1) t),
      'visitors', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from cur where event = 'page_view' group by 1) t),
      'visitors_previous', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from prev where event = 'page_view' group by 1) t),
      'visitors_all', (select count(distinct session_id) from cur where event = 'page_view'),
      'visitors_all_previous', (select count(distinct session_id) from prev where event = 'page_view')
    ) as j
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day)
    ) order by d.day), '[]') as j
    from days_series d
  ),
  pages as (
    select coalesce(jsonb_agg(t order by t.views desc), '[]') as j from (
      select site, path, count(*) as views, count(distinct session_id) as visitors
      from cur where event = 'page_view' and path is not null
      group by site, path order by count(*) desc limit 10
    ) t
  ),
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select coalesce(nullif(referrer, ''), 'Direct') as source, count(distinct session_id) as visits
      from cur where event = 'page_view'
      group by 1 order by 2 desc limit 7
    ) t
  ),
  devices as (
    select coalesce(jsonb_object_agg(device, c), '{}') as j from (
      select coalesce(device, 'desktop') as device, count(distinct session_id) as c from cur where event = 'page_view' group by 1
    ) t
  ),
  items as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, count(*) as count
      from cur where event <> 'page_view'
      group by site, event, item_type, coalesce(item_title, item_slug) order by count(*) desc limit 10
    ) t
  ),
  recent as (
    select coalesce(jsonb_agg(t order by t.created_at desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, path, device, referrer, created_at
      from site_events order by created_at desc limit 14
    ) t
  ),
  live as (
    select count(distinct session_id) as j from site_events where event = 'page_view' and created_at > now() - interval '30 minutes'
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'daily', (select j from daily),
    'pages', (select j from pages),
    'sources', (select j from sources),
    'devices', (select j from devices),
    'items', (select j from items),
    'recent', (select j from recent),
    'live', (select j from live),
    'all_time', (select count(*) from site_events)
  );
$$;

revoke all on function public.dashboard_stats(integer) from public, anon;
grant execute on function public.dashboard_stats(integer) to authenticated;


-- ===========================================================================
-- 20261213000000_website_content.sql
-- ===========================================================================
-- The Omni Systems website (omnisystems.my) content, managed from the admin's "Website" group.
--
--   web_divisions   service categories (Website Development, Web Applications…): summary, commercial notes,
--                   add-ons and third-party costs shown on every service page of the category
--   web_services    the service catalogue: code, starting price and range, starting scope, cost factors
--   web_products    the product ecosystem: the platforms and the Omni Apps
--   web_projects    the portfolio: client and Omni projects
--   web_about       the About page, one row per section (hero, what we do, principles, team intro)
--   web_team        the people on /about#team
--
-- Same rules as the hub and portfolio tables: anyone can read published rows, only admins (private.is_admin())
-- can write. The website reads published rows when it builds (scripts/pull-content.mjs there); saving a live
-- item in the admin asks site-deploy to rebuild it. Separate from the hub's services and service_divisions.
-- Start the content from the live site with supabase/seed-website.sql.

create table if not exists public.web_divisions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null unique check (code ~ '^[A-Z]{2,5}$'),
  name text not null check (length(name) between 1 and 160),
  tab text not null default '' check (length(tab) <= 40),     -- short name for tabs and crumbs, e.g. "Web Apps"
  hue text not null default 'cyan' check (hue in ('cyan', 'blue', 'yellow', 'red')),   -- one of the logo colours
  summary text not null default '',
  notes text[] not null default '{}',
  addons text[] not null default '{}',
  third_party text[] not null default '{}',
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null unique check (code ~ '^[A-Z]{2,5}-[0-9]{2,3}$'),
  division text not null references public.web_divisions (slug) on update cascade on delete restrict,
  name text not null check (length(name) between 1 and 200),
  price_from integer not null default 0 check (price_from >= 0),
  price_to integer not null default 0 check (price_to >= 0),
  open_ended boolean not null default false,          -- the range has no ceiling: "RM80,000+"
  basis text not null default '',                     -- empty = per project; e.g. "per integration"
  scope text not null default '',                     -- typical starting scope
  factors text not null default '',                   -- main cost factors, one sentence, comma separated
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),
  product_group text not null default 'Omni Apps',    -- "Omni Apps" or a platform group
  category text not null default '',                  -- Omni Apps only: the functional category
  kind text not null default '',                      -- product type, e.g. "Business Operating System"
  positioning text not null default '',
  stage text not null default 'concept' check (stage in (
    'concept', 'planning', 'design', 'development', 'internal-testing', 'beta', 'live', 'maintenance', 'paused', 'retired')),
  stage_confirmed boolean not null default false,
  url text,
  logo_url text,
  shot_url text,                                      -- browser-framed screenshot, 2400×1588
  has_page boolean not null default false,            -- gets a /products/<slug> page
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 160),
  kind text not null default 'client' check (kind in ('client', 'omni')),
  client text not null default '',                    -- registered name, client projects only
  division text not null references public.web_divisions (slug) on update cascade on delete restrict,
  summary text not null default '',
  highlights text[] not null default '{}',
  stack text[] not null default '{}',
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),   -- [{ "href", "label" }]
  image_url text,
  image_alt text not null default '',
  image_width integer check (image_width is null or image_width > 0),
  image_height integer check (image_height is null or image_height > 0),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- slug says which part of the page the row fills; *words* in a title become the italic accent.
--   hero        title, body (the intro paragraph)
--   what-we-do  eyebrow, title, items [{ "meta": tab, "title", "text", "href" }]
--   principles  eyebrow, title, body, items [{ "title", "text" }]
--   team        eyebrow, title, body (the people themselves are web_team)
create table if not exists public.web_about (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('hero', 'what-we-do', 'principles', 'team')),
  eyebrow text not null default '',
  title text not null check (length(title) between 1 and 200),
  body text not null default '',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_team (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),   -- public short name only
  initials text not null default '' check (length(initials) <= 3),
  role text not null default '',
  bio text not null default '',
  photo_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services', 'web_products', 'web_projects', 'web_about', 'web_team'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s', t);
    execute format('create trigger %1$s_touch before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('grant select on public.%1$s to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%1$s to authenticated', t);
    execute format('drop policy if exists "Published %1$s are public" on public.%1$s', t);
    execute format('create policy "Published %1$s are public" on public.%1$s for select to anon, authenticated using (status = ''published'' or (select private.is_admin()))', t);
    execute format('drop policy if exists "Admins insert %1$s" on public.%1$s', t);
    execute format('create policy "Admins insert %1$s" on public.%1$s for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins update %1$s" on public.%1$s', t);
    execute format('create policy "Admins update %1$s" on public.%1$s for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins delete %1$s" on public.%1$s', t);
    execute format('create policy "Admins delete %1$s" on public.%1$s for delete to authenticated using ((select private.is_admin()))', t);
    execute format('create index if not exists %1$s_order_idx on public.%1$s (sort_order, created_at)', t);
  end loop;
end $$;

create index if not exists web_services_division_idx on public.web_services (division, sort_order);
create index if not exists web_projects_division_idx on public.web_projects (division);

-- The website rebuilds through site-deploy too (secret WEBSITE_DEPLOY_HOOK).
alter table public.site_deploys drop constraint if exists site_deploys_site_check;
alter table public.site_deploys add constraint site_deploys_site_check check (site in ('hub', 'website'));
insert into public.site_deploys (site) values ('website') on conflict (site) do nothing;


-- ===========================================================================
-- 20261214000000_website_seo.sql
-- ===========================================================================
-- SEO for every page the admin's Website group controls, like the hub items (20261210000000_item_seo.sql):
--   seo_title, seo_description : what Google shows; empty means the website's own default
--   focus_keyword              : the search phrase the page should rank for (the admin scores the page against it)
--   content                    : an "About this page" section in Markdown, written in the article editor
--   faqs                       : [{ "q": "…", "a": "…" }], shown on the page and sent to Google as FAQ data
--   noindex                    : keep the page out of search results and the sitemap
-- web_about: only the hero row's fields are used; they are the About page's SEO.
-- web_team: each person gets a page at /team/<slug>.

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services', 'web_products', 'web_projects', 'web_about', 'web_team'] loop
    execute format('alter table public.%I add column if not exists seo_title text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists seo_description text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists focus_keyword text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists content text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists faqs jsonb not null default %L::jsonb', t, '[]');
    execute format('alter table public.%I add column if not exists noindex boolean not null default false', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_seo_lengths');
    execute format('alter table public.%I add constraint %I check (length(seo_title) <= 120 and length(seo_description) <= 320 and length(focus_keyword) <= 100 and length(content) <= 100000)', t, t || '_seo_lengths');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_faqs_is_array');
    execute format('alter table public.%I add constraint %I check (jsonb_typeof(faqs) = %L)', t, t || '_faqs_is_array', 'array');
  end loop;
end $$;


-- ===========================================================================
-- 20261215000000_omni_blog.sql
-- ===========================================================================
-- The blog and newsletter move to the Omni Systems website (omnisystems.my/blog and /ms/blog).
--
-- blog_stats(days, post_id) now counts the website's own events (site = 'website'):
--   views, visitors     page_view on the article's URL (/blog/<slug> or /ms/blog/<slug>)
--   reads               article_read: the reader reached the end (and spent at least 10 seconds)
--   clicks              buy_click: a product or service card in the article was clicked
--   hub_visits          visits that went on to a /services or /products page after reading the article
--                       (the key keeps its old name so the admin's Stats screen reads it unchanged)
--   leads               WhatsApp, call or email clicks (enquiry_click) and contact forms sent (contact_submit) in a
--                       visit that opened the article, on the article or after it
-- Articles are matched by their current URL, so changing a slug starts its count again.

create or replace function public.blog_stats(days integer default 30, post_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  posts as (
    select bp.id, case bp.lang when 'ms' then '/ms/blog/' else '/blog/' end || bp.slug as path
    from blog_posts bp
    where blog_stats.post_id is null or bp.id = blog_stats.post_id
  ),
  -- Every visit that opened an article, with the time it first did.
  readers as (
    select ps.id, v.session_id, min(v.created_at) as first_at
    from site_events v
    cross join bounds b
    join posts ps on v.path = ps.path
    where v.site = 'website' and v.event = 'page_view' and v.session_id is not null and v.created_at >= b.prev_at
    group by 1, 2
  ),
  hits as (
    -- Events on the article itself.
    select ps.id, e.event, e.session_id, e.referrer, e.item_type, coalesce(e.item_title, e.item_slug) as title,
      e.created_at, e.created_at >= b.start_at as is_cur, true as on_post
    from site_events e
    cross join bounds b
    join posts ps on e.path = ps.path
    where e.site = 'website' and e.created_at >= b.prev_at
    union all
    -- What the same visit did afterwards elsewhere on the site.
    select r.id, e.event, e.session_id, null, e.item_type, coalesce(e.item_title, e.item_slug), e.created_at,
      e.created_at >= b.start_at, false
    from site_events e
    cross join bounds b
    join readers r on r.session_id = e.session_id and e.created_at > r.first_at
    join posts ps on ps.id = r.id and e.path is distinct from ps.path
    where e.site = 'website' and e.created_at >= b.prev_at
      and (e.event in ('enquiry_click', 'contact_submit')
        or (e.event = 'page_view' and (e.path like '/services%' or e.path like '/products%')))
  ),
  measured as (
    select id, is_cur,
      count(*) filter (where on_post and event = 'page_view') as views,
      count(distinct session_id) filter (where on_post and event = 'page_view') as visitors,
      count(distinct session_id) filter (where on_post and event = 'article_read') as reads,
      count(*) filter (where on_post and event = 'buy_click') as clicks,
      count(distinct session_id) filter (where not on_post and event = 'page_view') as hub_visits,
      count(*) filter (where event in ('enquiry_click', 'contact_submit')) as leads
    from hits
    group by grouping sets ((id, is_cur), (is_cur))
  ),
  totals as (
    select jsonb_build_object(
      'current', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and m.is_cur), '{}'),
      'previous', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and not m.is_cur), '{}')
    ) as j
  ),
  per_post as (
    select coalesce(jsonb_object_agg(m.id, (to_jsonb(m) - 'id' - 'is_cur') || jsonb_build_object(
      'views_previous', coalesce((select p.views from measured p where p.id = m.id and not p.is_cur), 0)
    )), '{}') as j
    from measured m where m.id is not null and m.is_cur
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'views', coalesce(c.views, 0),
      'reads', coalesce(c.reads, 0),
      'clicks', coalesce(c.clicks, 0),
      'leads', coalesce(c.leads, 0)
    ) order by d.day), '[]') as j
    from days_series d
    left join (
      select (created_at at time zone 'Asia/Kuala_Lumpur')::date as day,
        count(*) filter (where on_post and event = 'page_view') as views,
        count(distinct session_id) filter (where on_post and event = 'article_read') as reads,
        count(*) filter (where on_post and event = 'buy_click') as clicks,
        count(*) filter (where event in ('enquiry_click', 'contact_submit')) as leads
      from hits where is_cur group by 1
    ) c on c.day = d.day
  ),
  -- One source per visit. The referrer is only recorded on the first page of a visit, so a visit without one came
  -- directly or from another page of the site.
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select source, count(*) as visits from (
        select coalesce(max(nullif(referrer, '')), 'Direct or the site') as source
        from hits where is_cur and on_post and event = 'page_view'
        group by coalesce(session_id, created_at::text)
      ) v
      group by 1 order by 2 desc limit 7
    ) t
  ),
  products as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select item_type, title, count(*) as count
      from hits where is_cur and on_post and event = 'buy_click'
      group by 1, 2 order by 3 desc limit 8
    ) t
  ),
  leads as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select event, item_type, title, count(*) as count
      from hits where is_cur and event in ('enquiry_click', 'contact_submit')
      group by 1, 2, 3 order by 4 desc limit 8
    ) t
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'posts', (select j from per_post),
    'daily', (select j from daily),
    'sources', (select j from sources),
    'products', (select j from products),
    'leads', (select j from leads)
  );
$$;

revoke all on function public.blog_stats(integer, uuid) from public, anon;
grant execute on function public.blog_stats(integer, uuid) to authenticated;


-- ===========================================================================
-- 20261216000000_website_media_links.sql
-- ===========================================================================
-- More for the website's items (Website group):
--   web_divisions, web_services   cover_url, cover_alt: a cover image (16:9) on the card and the page
--   web_products                  privacy_policy, terms: Markdown, published at /products/<slug>/privacy and /terms
--                                 downloads: [{ "platform", "url" }]: Google Play, App Store, Windows, macOS, Linux, web
--   web_team                      links: [{ "platform", "url" }]: LinkedIn, GitHub, Instagram, X, email, website…
-- Portfolio already has image_url (with its width and height).

alter table public.web_divisions add column if not exists cover_url text;
alter table public.web_divisions add column if not exists cover_alt text not null default '';
alter table public.web_services add column if not exists cover_url text;
alter table public.web_services add column if not exists cover_alt text not null default '';

alter table public.web_products add column if not exists privacy_policy text not null default '';
alter table public.web_products add column if not exists terms text not null default '';
alter table public.web_products add column if not exists downloads jsonb not null default '[]'::jsonb;
alter table public.web_team add column if not exists links jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_products_downloads_array') then
    alter table public.web_products add constraint web_products_downloads_array check (jsonb_typeof(downloads) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'web_team_links_array') then
    alter table public.web_team add constraint web_team_links_array check (jsonb_typeof(links) = 'array');
  end if;
end $$;


-- ===========================================================================
-- Make your account an admin (after you create it in Authentication > Users).
-- Replace the email, then run just this statement.
-- ===========================================================================
-- insert into public.admin_users (user_id)
-- select id from auth.users where email = 'you@example.com'
-- on conflict do nothing;

-- Product images (Website group, web_products):
--   cover_url, cover_alt   a cover image (16:9) for the product's card, with its logo on top
--   screenshots            [{ "url", "alt", "width", "height" }]: the app's interface, shown on its product page
-- logo_url and shot_url stay as they are (shot_url: the browser-framed screenshot platforms already use).

alter table public.web_products add column if not exists cover_url text;
alter table public.web_products add column if not exists cover_alt text not null default '';
alter table public.web_products add column if not exists screenshots jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_products_screenshots_array') then
    alter table public.web_products add constraint web_products_screenshots_array check (jsonb_typeof(screenshots) = 'array');
  end if;
end $$;

-- How a service is delivered (Website group), on service categories and services alike. A service shows its own value,
-- or its category's when it has none, so a whole category can be filled in once.
--   timeline        roughly how long, e.g. "2 to 4 weeks"
--   timeline_note   one line on what the timeline covers
--   deliverables    what the client receives: source code, documents, accounts, training
--   stack           technology slugs from omnisystems.my/technology
--   build_options   [{ "label", "note" }]: the ways it can be built, e.g. custom code, WordPress, PHP

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services'] loop
    execute format('alter table public.%I add column if not exists timeline text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists timeline_note text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists deliverables text[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists stack text[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists build_options jsonb not null default %L::jsonb', t, '[]');
    if not exists (select 1 from pg_constraint where conname = t || '_build_options_array') then
      execute format('alter table public.%I add constraint %I check (jsonb_typeof(build_options) = %L)', t, t || '_build_options_array', 'array');
    end if;
  end loop;
end $$;

-- Dashboard: a 1-day range. dashboard_stats(1) covers today since midnight (Malaysia time) against yesterday, as
-- before, and now also returns `hourly`: page views per hour up to the current hour, for the Traffic chart.
-- The rest of the function is unchanged from 20261212000000_omni_website.sql.

create or replace function public.dashboard_stats(days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  cur as (select e.* from site_events e, bounds b where e.created_at >= b.start_at),
  prev as (select e.* from site_events e, bounds b where e.created_at >= b.prev_at and e.created_at < b.start_at),
  totals as (
    select jsonb_build_object(
      'current', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from cur group by 1) t),
      'previous', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from prev group by 1) t),
      'visitors', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from cur where event = 'page_view' group by 1) t),
      'visitors_previous', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from prev where event = 'page_view' group by 1) t),
      'visitors_all', (select count(distinct session_id) from cur where event = 'page_view'),
      'visitors_all_previous', (select count(distinct session_id) from prev where event = 'page_view')
    ) as j
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day)
    ) order by d.day), '[]') as j
    from days_series d
  ),
  -- The 1-day range is today since midnight (Malaysia time): its chart is per hour, up to the current hour.
  hours_series as (
    select h from bounds b, generate_series(
      date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur'),
      date_trunc('hour', now() at time zone 'Asia/Kuala_Lumpur'),
      interval '1 hour'
    ) h
    where b.n = 1
  ),
  hourly as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', (s.h at time zone 'Asia/Kuala_Lumpur'),
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h)
    ) order by s.h), '[]') as j
    from hours_series s
  ),
  pages as (
    select coalesce(jsonb_agg(t order by t.views desc), '[]') as j from (
      select site, path, count(*) as views, count(distinct session_id) as visitors
      from cur where event = 'page_view' and path is not null
      group by site, path order by count(*) desc limit 10
    ) t
  ),
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select coalesce(nullif(referrer, ''), 'Direct') as source, count(distinct session_id) as visits
      from cur where event = 'page_view'
      group by 1 order by 2 desc limit 7
    ) t
  ),
  devices as (
    select coalesce(jsonb_object_agg(device, c), '{}') as j from (
      select coalesce(device, 'desktop') as device, count(distinct session_id) as c from cur where event = 'page_view' group by 1
    ) t
  ),
  items as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, count(*) as count
      from cur where event <> 'page_view'
      group by site, event, item_type, coalesce(item_title, item_slug) order by count(*) desc limit 10
    ) t
  ),
  recent as (
    select coalesce(jsonb_agg(t order by t.created_at desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, path, device, referrer, created_at
      from site_events order by created_at desc limit 14
    ) t
  ),
  live as (
    select count(distinct session_id) as j from site_events where event = 'page_view' and created_at > now() - interval '30 minutes'
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'daily', (select j from daily),
    'hourly', (select j from hourly),
    'pages', (select j from pages),
    'sources', (select j from sources),
    'devices', (select j from devices),
    'items', (select j from items),
    'recent', (select j from recent),
    'live', (select j from live),
    'all_time', (select count(*) from site_events)
  );
$$;

revoke all on function public.dashboard_stats(integer) from public, anon;
grant execute on function public.dashboard_stats(integer) to authenticated;

-- Where visitors are. The website's /api/track adds a coarse location from Vercel's edge (the visitor's IP is never
-- sent or stored): country (ISO 3166-1, e.g. MY), region (the ISO 3166-2 subdivision code, e.g. 10 = Selangor) and
-- city. dashboard_stats() returns them as `locations`; the rest of the function is unchanged.

alter table public.site_events
  add column if not exists country text,
  add column if not exists region text,
  add column if not exists city text;

alter table public.site_events drop constraint if exists site_events_country_check;
alter table public.site_events drop constraint if exists site_events_region_check;
alter table public.site_events drop constraint if exists site_events_city_check;
alter table public.site_events
  add constraint site_events_country_check check (country ~ '^[A-Z]{2}$'),
  add constraint site_events_region_check check (char_length(region) <= 10),
  add constraint site_events_city_check check (char_length(city) <= 80);

grant insert (country, region, city) on public.site_events to anon, authenticated;

create or replace function public.dashboard_stats(days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  cur as (select e.* from site_events e, bounds b where e.created_at >= b.start_at),
  prev as (select e.* from site_events e, bounds b where e.created_at >= b.prev_at and e.created_at < b.start_at),
  totals as (
    select jsonb_build_object(
      'current', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from cur group by 1) t),
      'previous', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from prev group by 1) t),
      'visitors', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from cur where event = 'page_view' group by 1) t),
      'visitors_previous', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from prev where event = 'page_view' group by 1) t),
      'visitors_all', (select count(distinct session_id) from cur where event = 'page_view'),
      'visitors_all_previous', (select count(distinct session_id) from prev where event = 'page_view')
    ) as j
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day)
    ) order by d.day), '[]') as j
    from days_series d
  ),
  -- The 1-day range is today since midnight (Malaysia time): its chart is per hour, up to the current hour.
  hours_series as (
    select h from bounds b, generate_series(
      date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur'),
      date_trunc('hour', now() at time zone 'Asia/Kuala_Lumpur'),
      interval '1 hour'
    ) h
    where b.n = 1
  ),
  hourly as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', (s.h at time zone 'Asia/Kuala_Lumpur'),
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and date_trunc('hour', created_at at time zone 'Asia/Kuala_Lumpur') = s.h)
    ) order by s.h), '[]') as j
    from hours_series s
  ),
  -- Where visitors are, from the website's coarse location (country, state, city): distinct visits per place.
  locations as (
    select jsonb_build_object(
      'countries', (select coalesce(jsonb_agg(t order by t.visitors desc), '[]') from (
        select country, count(distinct session_id) as visitors from cur where event = 'page_view' and country is not null
        group by country order by 2 desc limit 8) t),
      'regions', (select coalesce(jsonb_agg(t order by t.visitors desc), '[]') from (
        select country, region, count(distinct session_id) as visitors from cur where event = 'page_view' and region is not null
        group by country, region order by 3 desc limit 8) t),
      'cities', (select coalesce(jsonb_agg(t order by t.visitors desc), '[]') from (
        select country, region, city, count(distinct session_id) as visitors from cur where event = 'page_view' and city is not null
        group by country, region, city order by 4 desc limit 10) t),
      'located', (select count(distinct session_id) from cur where event = 'page_view' and country is not null)
    ) as j
  ),
  pages as (
    select coalesce(jsonb_agg(t order by t.views desc), '[]') as j from (
      select site, path, count(*) as views, count(distinct session_id) as visitors
      from cur where event = 'page_view' and path is not null
      group by site, path order by count(*) desc limit 10
    ) t
  ),
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select coalesce(nullif(referrer, ''), 'Direct') as source, count(distinct session_id) as visits
      from cur where event = 'page_view'
      group by 1 order by 2 desc limit 7
    ) t
  ),
  devices as (
    select coalesce(jsonb_object_agg(device, c), '{}') as j from (
      select coalesce(device, 'desktop') as device, count(distinct session_id) as c from cur where event = 'page_view' group by 1
    ) t
  ),
  items as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, count(*) as count
      from cur where event <> 'page_view'
      group by site, event, item_type, coalesce(item_title, item_slug) order by count(*) desc limit 10
    ) t
  ),
  recent as (
    select coalesce(jsonb_agg(t order by t.created_at desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, path, device, referrer, created_at
      from site_events order by created_at desc limit 14
    ) t
  ),
  live as (
    select count(distinct session_id) as j from site_events where event = 'page_view' and created_at > now() - interval '30 minutes'
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'daily', (select j from daily),
    'hourly', (select j from hourly),
    'locations', (select j from locations),
    'pages', (select j from pages),
    'sources', (select j from sources),
    'devices', (select j from devices),
    'items', (select j from items),
    'recent', (select j from recent),
    'live', (select j from live),
    'all_time', (select count(*) from site_events)
  );
$$;

revoke all on function public.dashboard_stats(integer) from public, anon;
grant execute on function public.dashboard_stats(integer) to authenticated;

-- 20261221000000_business_profile.sql
-- Google Business Profile: the one connected Google account and the location the admin manages.
-- Tokens live here, so both tables have RLS on with no policies: only the Edge Functions (service role) read them.
create table if not exists public.gbp_connection (
  id smallint primary key default 1 check (id = 1),
  email text,
  account text,                         -- accounts/123
  account_name text,
  location text,                        -- locations/456
  location_title text,
  location_meta jsonb not null default '{}'::jsonb,
  refresh_token text not null,
  access_token text,
  expires_at timestamptz,
  scope text,
  status text not null default 'connected' check (status in ('connected', 'pending_access', 'choose_location', 'error')),
  status_detail text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gbp_oauth_states (
  state text primary key,
  return_to text not null,
  created_at timestamptz not null default now()
);

alter table public.gbp_connection enable row level security;
alter table public.gbp_oauth_states enable row level security;
revoke all on public.gbp_connection from anon, authenticated;
revoke all on public.gbp_oauth_states from anon, authenticated;
