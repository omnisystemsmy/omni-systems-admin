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
