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
