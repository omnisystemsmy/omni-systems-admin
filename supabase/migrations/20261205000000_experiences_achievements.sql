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
