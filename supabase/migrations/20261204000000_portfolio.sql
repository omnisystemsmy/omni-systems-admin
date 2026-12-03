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
