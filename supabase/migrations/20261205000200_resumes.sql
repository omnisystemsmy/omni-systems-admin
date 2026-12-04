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
