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
